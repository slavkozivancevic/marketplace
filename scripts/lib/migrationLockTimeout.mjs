/**
 * Deploy migrations that can never freeze the site.
 *
 * An `ALTER TABLE` or a plain `CREATE INDEX` needs a lock that conflicts with
 * ordinary reads and writes. If a long query already holds a lock on that table,
 * the migration waits in the lock queue - and every customer query that arrives
 * after it waits BEHIND the migration, even a plain SELECT. The site is frozen
 * for as long as that first query runs. With `lock_timeout` the migration gives
 * up after a few seconds instead (Postgres error 55P03) and customers notice
 * nothing.
 *
 * The timeout goes on the migration engine's connection URL as libpq `options`,
 * so every migration gets it without anyone remembering a `SET` line in each
 * file. Never put it on the app's URL, where a short lock wait is normal.
 * `lock_timeout` counts only time spent WAITING for a lock: a slow statement
 * that got its lock (a big backfill, Neon waking from idle) is not affected.
 *
 * What happens after a lock timeout, all verified live on 2026-12-05:
 * - A migration that hit it is recorded as failed (P3018), and every later
 *   `migrate deploy` stops with P3009 until it is marked rolled back. The file
 *   ran as one transaction, so nothing of it was applied: it is marked rolled
 *   back and retried.
 * - Prisma's own migration lock (`pg_advisory_lock`) is a lock wait too, so a
 *   second run that overlaps a running one also gets 55P03, without P3018.
 *   Nothing was recorded, so it is simply retried.
 * - `CREATE INDEX CONCURRENTLY` (and every other CONCURRENTLY statement) is the
 *   exception. It cannot run inside a transaction, so a failed one can leave an
 *   INVALID index behind, and it waits for every running transaction, so a
 *   3-second timeout would abort it on any busy table. It also never blocks
 *   reads or writes while it waits, so it does not need the timeout at all: a
 *   deploy whose only pending migrations are CONCURRENTLY ones runs without it,
 *   and a failed one is never marked rolled back.
 * - A file with SQL after its own `COMMIT` keeps what it committed when a later
 *   statement fails, so it is not marked rolled back either - and a unit test
 *   over prisma/migrations (`migrationShapeProblem`) stops such a file in CI.
 *   One `BEGIN ... COMMIT` block that ends the file (Prisma's AlterEnum shape)
 *   is atomic and recovered like any other.
 * - A migration left failed by a run that did not finish (P3009, a killed
 *   step) is marked rolled back and run again when it is atomic.
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const MIGRATION_LOCK_TIMEOUT = "3s";

/** Pauses between attempts: the query holding the lock usually ends within seconds. */
export const LOCK_RETRY_WAITS_MS = [10_000, 20_000];

/**
 * Total time the retries may take. buildspec.yml's `timeout` around the
 * migration step must stay well above this plus one attempt, or the step is
 * killed mid-retry.
 */
export const LOCK_RETRY_BUDGET_MS = 120_000;

/** What one `migrate deploy` (or `migrate resolve`) is assumed to cost at worst. */
export const ESTIMATED_ATTEMPT_MS = 20_000;

/**
 * Parses a database URL, with an error that names the usual cause and never
 * echoes the URL (it carries the password).
 *
 * @param {string} databaseUrl
 * @returns {URL}
 */
export function parseDatabaseUrl(databaseUrl) {
  try {
    return new URL(databaseUrl);
  } catch {
    throw new Error(
      "The database URL is not a valid URL. If the password contains # / ? @ or a space, " +
        "it must be percent-encoded.",
    );
  }
}

/**
 * Returns `databaseUrl` with `-c lock_timeout=<timeout>` added to its
 * `options` parameter, keeping any options the URL already carries.
 *
 * Every other query parameter is kept byte for byte: re-serialising them through
 * URLSearchParams would turn a literal "+" into a space, which libpq does not do.
 * The options value is written with encodeURIComponent, so its space is %20.
 *
 * @param {string} databaseUrl
 * @param {string} [timeout]
 * @returns {string}
 */
export function withMigrationLockTimeout(databaseUrl, timeout = MIGRATION_LOCK_TIMEOUT) {
  const url = parseDatabaseUrl(databaseUrl);
  const flag = `-c lock_timeout=${timeout}`;
  const pairs = url.search.slice(1).split("&").filter(Boolean);
  /** @param {string} pair */
  const isOptions = (pair) => pair.split("=")[0] === "options";
  // Every `options` pair is kept, in order, so none of their settings is lost.
  const existing = pairs
    .filter((pair) => isOptions(pair) && pair.includes("="))
    .map((pair) => decodeURIComponent(pair.slice(pair.indexOf("=") + 1)))
    .filter(Boolean);
  const options = [...existing, flag].join(" ");
  url.search = [...pairs.filter((pair) => !isOptions(pair)), `options=${encodeURIComponent(options)}`].join("&");
  return url.toString();
}

/**
 * The SQL with comments, string literals, quoted identifiers and dollar-quoted
 * bodies (function and DO blocks) blanked out, in one left-to-right pass, so a
 * keyword check sees only statement code. A string becomes `''` and a quoted
 * identifier `""`, so the statement around them keeps its shape.
 *
 * @param {string} sql
 * @returns {string}
 */
export function sqlCode(sql) {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "-" && next === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += " ";
    } else if (ch === "/" && next === "*") {
      // Postgres block comments nest.
      let depth = 0;
      do {
        if (sql[i] === "/" && sql[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (sql[i] === "*" && sql[i + 1] === "/") {
          depth--;
          i += 2;
        } else i++;
      } while (depth > 0 && i < sql.length);
      out += " ";
    } else if (ch === "'") {
      const backslashEscapes = /[eE]/.test(sql[i - 1] ?? "") && !/[\w$]/.test(sql[i - 2] ?? "");
      i++;
      while (i < sql.length) {
        if (backslashEscapes && sql[i] === "\\") i += 2;
        else if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") break;
        else i++;
      }
      i++;
      out += "''";
    } else if (ch === '"') {
      i++;
      while (i < sql.length) {
        if (sql[i] === '"' && sql[i + 1] === '"') i += 2;
        else if (sql[i] === '"') break;
        else i++;
      }
      i++;
      out += '""';
    } else if (ch === "$" && !/[\w$]/.test(sql[i - 1] ?? "")) {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length);
        i = end === -1 ? sql.length : end + tag[0].length;
        out += " $$ ";
      } else {
        out += ch;
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/**
 * True when the SQL runs a statement that cannot run inside a transaction
 * because it is CONCURRENTLY: CREATE [UNIQUE] INDEX, DROP INDEX, REINDEX,
 * DETACH PARTITION. `REFRESH MATERIALIZED VIEW CONCURRENTLY` does run inside a
 * transaction and does not count; neither does the word in a comment, a string
 * or an identifier.
 *
 * @param {string} sql
 * @returns {boolean}
 */
export function runsConcurrently(sql) {
  const code = statementCode(sql);
  return (
    /\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY\b/i.test(code) ||
    /\bDROP\s+INDEX\s+CONCURRENTLY\b/i.test(code) ||
    /\bREINDEX\b[^;]*?\bCONCURRENTLY\b/i.test(code) ||
    /\bDETACH\s+PARTITION\b[^;]*?\bCONCURRENTLY\b/i.test(code)
  );
}

/**
 * `sqlCode`, with SQL-standard function bodies (`BEGIN ATOMIC ... END`) blanked
 * too: their inner `;` and `END` are not statements of the file. A `CASE ...
 * END` inside such a body is matched, so it does not end the body early.
 *
 * @param {string} sql
 * @returns {string}
 */
export function statementCode(sql) {
  const code = sqlCode(sql);
  const atomic = /\bBEGIN\s+ATOMIC\b/gi;
  let out = "";
  let last = 0;
  let match;
  while ((match = atomic.exec(code))) {
    out += `${code.slice(last, match.index)} `;
    const words = /\b(CASE|END)\b/gi;
    words.lastIndex = atomic.lastIndex;
    let depth = 0;
    let end = code.length;
    let word;
    while ((word = words.exec(code))) {
      if (word[1].toUpperCase() === "CASE") depth++;
      else if (depth > 0) depth--;
      else {
        end = words.lastIndex;
        break;
      }
    }
    last = end;
    atomic.lastIndex = end;
  }
  return out + code.slice(last);
}

/**
 * The file's top-level statements, as code (see `statementCode`), trimmed.
 *
 * @param {string} sql
 * @returns {string[]}
 */
export function sqlStatements(sql) {
  return statementCode(sql)
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

/**
 * @param {string} statement
 * @returns {"begin" | "commit" | "other" | null} null when it is not transaction control
 */
function transactionControl(statement) {
  if (/^(?:BEGIN|START\s+TRANSACTION)\b/i.test(statement)) return "begin";
  if (/^(?:COMMIT|END)\b/i.test(statement) && !/^COMMIT\s+PREPARED\b/i.test(statement)) return "commit";
  if (/^(?:ROLLBACK|ABORT|SAVEPOINT|RELEASE|PREPARE\s+TRANSACTION|COMMIT\s+PREPARED)\b/i.test(statement)) {
    return "other";
  }
  return null;
}

/**
 * True when the file controls transactions itself (`BEGIN; ... COMMIT;`, as
 * Prisma generates for some enum changes). A `BEGIN ... END` inside a DO block
 * or function body does not count.
 *
 * @param {string} sql
 * @returns {boolean}
 */
export function managesOwnTransaction(sql) {
  return sqlStatements(sql).some((statement) => transactionControl(statement) !== null);
}

/**
 * True when a failed run of this file is known to have left nothing behind.
 *
 * Prisma sends a file as one multi-statement query. Measured on Postgres 17
 * (2026-12-05): with no transaction control it runs as one implicit
 * transaction; statements before a `BEGIN` join that block and roll back with
 * it; but everything after a `COMMIT` is a new transaction, so a failure there
 * keeps what was committed. So a file is atomic when it has no transaction
 * control at all, or exactly one `BEGIN ... COMMIT` whose COMMIT is the last
 * statement - Prisma's AlterEnum shape. Never one that runs CONCURRENTLY.
 *
 * @param {string} sql
 * @returns {boolean}
 */
export function failsAtomically(sql) {
  if (runsConcurrently(sql)) return false;
  const statements = sqlStatements(sql);
  const control = statements
    .map((statement, index) => ({ kind: transactionControl(statement), index }))
    .filter((entry) => entry.kind !== null);
  if (control.length === 0) return true;
  return (
    control.length === 2 &&
    control[0].kind === "begin" &&
    control[1].kind === "commit" &&
    control[1].index === statements.length - 1
  );
}

/**
 * Why this migration file cannot be deployed safely, or null when it can.
 * Guarded by a unit test over every file in prisma/migrations, so a file of the
 * wrong shape fails CI instead of a deploy.
 *
 * @param {string} sql
 * @returns {string | null}
 */
export function migrationShapeProblem(sql) {
  if (runsConcurrently(sql)) {
    return sqlStatements(sql).length === 1
      ? null
      : "a CONCURRENTLY statement must be the only statement in its file (Postgres refuses it inside a transaction)";
  }
  if (!failsAtomically(sql)) {
    return (
      "it commits part of itself before a later statement (SQL after its COMMIT, or several transaction " +
      "blocks), so a failure halfway leaves it half applied - split it: keep the BEGIN ... COMMIT block in " +
      "this migration and move the statements after the COMMIT into a new migration"
    );
  }
  return null;
}

/**
 * Names of the migration folders that hold a migration.sql, in apply order.
 *
 * @param {string} migrationsDir
 * @returns {string[]}
 */
export function listMigrationNames(migrationsDir) {
  return readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(migrationsDir, entry.name, "migration.sql")))
    .map((entry) => entry.name)
    .sort();
}

/**
 * @param {string} migrationsDir
 * @param {string} name
 * @returns {string | null} null when the file cannot be read
 */
export function readMigrationSql(migrationsDir, name) {
  try {
    return readFileSync(join(migrationsDir, name, "migration.sql"), "utf8");
  } catch {
    return null;
  }
}

/**
 * node-postgres settings for the URL Prisma uses, built from the parts pg
 * understands only: Prisma-only parameters (`schema`, `sslaccept`, `pgbouncer`,
 * `connection_limit`, ...) never reach it. TLS follows Prisma: with `sslmode`
 * set (and not `disable`) the connection is encrypted, and the certificate is
 * verified only for `verify-ca` / `verify-full` or `sslaccept=strict`, exactly
 * where Prisma verifies it - so this lookup connects wherever Prisma does.
 *
 * @param {string} databaseUrl
 * @returns {{ config: import("pg").ClientConfig, schema: string }}
 */
export function pgConfigFor(databaseUrl) {
  const url = parseDatabaseUrl(databaseUrl);
  const param = (/** @type {string} */ name) => url.searchParams.get(name);
  const sslmode = param("sslmode");
  const verify = sslmode === "verify-ca" || sslmode === "verify-full" || param("sslaccept") === "strict";
  return {
    schema: param("schema") || "public",
    config: {
      host: decodeURIComponent(url.hostname),
      port: url.port ? Number(url.port) : 5432,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)) || undefined,
      ssl: sslmode && sslmode !== "disable" ? { rejectUnauthorized: verify } : false,
      // Neon can take several seconds to wake; never wait forever.
      connectionTimeoutMillis: 30_000,
      query_timeout: 30_000,
    },
  };
}

/**
 * @typedef {{ applied: string[], empty: boolean }} DatabaseState
 */

/**
 * What the database already holds: the migrations it has applied, and whether
 * its schema is empty - no table at all besides `_prisma_migrations`. "Empty"
 * is judged from the tables, not from the history, so a live database whose
 * history cannot be found still counts as live.
 *
 * @param {string} databaseUrl
 * @returns {Promise<DatabaseState>}
 */
export async function fetchDatabaseState(databaseUrl) {
  const { config, schema } = pgConfigFor(databaseUrl);
  const { default: pg } = await import("pg");
  const client = new pg.Client(config);
  await client.connect();
  try {
    const { rows } = await client.query(
      `SELECT
         (SELECT count(*) FROM information_schema.tables
           WHERE table_schema = $1 AND table_name <> '_prisma_migrations')::int AS tables,
         to_regclass(format('%I._prisma_migrations', $1::text)) IS NOT NULL AS has_history`,
      [schema],
    );
    const empty = rows[0].tables === 0;
    if (!rows[0].has_history) return { applied: [], empty };
    const history = await client.query(
      `SELECT migration_name FROM "${schema.replaceAll('"', '""')}"._prisma_migrations
       WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`,
    );
    return { applied: history.rows.map((row) => row.migration_name), empty };
  } finally {
    await client.end();
  }
}

/**
 * @typedef {(
 *   | { kind: "locked", pending: string[] }
 *   | { kind: "fresh", pending: string[] }
 *   | { kind: "concurrently", pending: string[] }
 *   | { kind: "refuse", pending: string[], concurrently: string[] }
 * )} DeployPlan
 */

/**
 * Decides how a deploy runs:
 * - "locked": with lock_timeout - the normal case, including nothing pending.
 * - "fresh": the schema has no table yet, so nothing serves traffic from it;
 *   without lock_timeout (a CONCURRENTLY file may be among the migrations).
 * - "concurrently": every pending migration runs CONCURRENTLY; without lock_timeout.
 * - "refuse": a CONCURRENTLY migration is pending next to ordinary ones. Running
 *   without the timeout would leave the ordinary ones unprotected, and with it
 *   the CONCURRENTLY one would fail: it has to deploy on its own.
 *
 * @param {{ migrationNames: string[], appliedNames: string[], databaseEmpty: boolean, readSql: (name: string) => string | null }} input
 * @returns {DeployPlan}
 */
export function planDeploy({ migrationNames, appliedNames, databaseEmpty, readSql }) {
  const applied = new Set(appliedNames);
  const pending = migrationNames.filter((name) => !applied.has(name));
  if (databaseEmpty) return { kind: "fresh", pending };
  const concurrently = pending.filter((name) => runsConcurrently(readSql(name) ?? ""));
  if (concurrently.length === 0) return { kind: "locked", pending };
  if (concurrently.length === pending.length) return { kind: "concurrently", pending };
  return { kind: "refuse", pending, concurrently };
}

/**
 * Reads why `prisma migrate deploy` failed, when there is something to do about it:
 * - `{ kind: "migration", name }` - a migration was cut by the lock timeout
 *   (P3018 with exactly `Database error code: 55P03`) and is now recorded as failed.
 * - `{ kind: "engine" }` - a lock timeout before any migration ran (no P3018),
 *   such as waiting for Prisma's advisory lock held by another run.
 * - `{ kind: "blocked", name }` - P3009: exactly one migration is recorded as
 *   failed by an earlier run that did not finish (killed mid-step, say). Prisma
 *   reports this only after taking its advisory lock, so no run is still at it.
 * - null - any other failure, which stays a failure for a person to read.
 *
 * @param {string} output
 * @returns {{ kind: "migration", name: string } | { kind: "engine" } | { kind: "blocked", name: string } | null}
 */
export function classifyDeployFailure(output) {
  if (/\bP3018\b/.test(output)) {
    if (!/^Database error code:\s*55P03\s*$/m.test(output)) return null;
    const match = output.match(/^Migration name:\s*(\S+)\s*$/m);
    return match ? { kind: "migration", name: match[1] } : null;
  }
  if (/\bP3009\b/.test(output)) {
    const failed = [...output.matchAll(/The `([^`]+)` migration started at .* failed/g)];
    return failed.length === 1 ? { kind: "blocked", name: failed[0][1] } : null;
  }
  return /\b55P03\b|canceling statement due to lock timeout/i.test(output) ? { kind: "engine" } : null;
}

/**
 * @typedef {{ status: number, output: string }} PrismaRun
 * @typedef {(args: string[], env: NodeJS.ProcessEnv) => Promise<PrismaRun>} RunPrisma
 */

/** @type {Set<import("node:child_process").ChildProcess>} */
const runningPrisma = new Set();

/**
 * Stops the prisma steps that are running now - for a second Ctrl+C, when the
 * person at the terminal really wants out. Prisma runs in a process group of
 * its own (see `runPrismaTee`), so it would not hear the terminal's signal.
 */
export function stopRunningPrisma() {
  for (const child of runningPrisma) {
    try {
      if (process.platform === "win32" || child.pid === undefined) child.kill();
      else process.kill(-child.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
}

/**
 * Runs `npx prisma <args>`, streaming its output to this process while keeping
 * a copy to read. Always settles: a child that cannot even start resolves with
 * status 1 and the reason as its output.
 *
 * @type {RunPrisma}
 */
function runPrismaTee(args, env) {
  return new Promise((resolve) => {
    let output = "";
    let settled = false;
    /** @param {number} status */
    const finish = (status) => {
      runningPrisma.delete(child);
      if (settled) return;
      settled = true;
      resolve({ status, output });
    };
    const child = spawn("npx", ["prisma", ...args], {
      shell: process.platform === "win32",
      // GNU `timeout` (buildspec) and Ctrl+C signal the whole process group.
      // Its own group keeps prisma out of that, so a SIGTERM never cuts a
      // migration in half: this process waits for it and cleans up after it.
      // Not on Windows, where `detached` opens a new console window and
      // process groups do not work this way.
      detached: process.platform !== "win32",
      env,
      // stdin ignored: a process outside the terminal's foreground group that
      // reads the terminal is stopped (SIGTTIN); `migrate deploy` asks nothing.
      stdio: ["ignore", "pipe", "pipe"],
    });
    runningPrisma.add(child);
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (text) => {
      output += text;
      process.stdout.write(text);
    });
    child.stderr?.on("data", (text) => {
      output += text;
      process.stderr.write(text);
    });
    child.on("error", (err) => {
      output += `\n${String(err)}`;
      process.stderr.write(`Could not run prisma: ${String(err)}\n`);
      finish(1);
    });
    child.on("close", (status) => finish(status ?? 1));
  });
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
function sleepUnlessAborted(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    }
  });
}

/**
 * The arguments of `migrate deploy` that `migrate resolve` also takes
 * (`--schema`, `--config`, in either `--flag value` or `--flag=value` form).
 * Anything else is deploy-only and would make the resolve fail, leaving the
 * migration recorded as failed.
 *
 * @param {string[]} extraArgs
 * @returns {string[]}
 */
export function argsSharedWithResolve(extraArgs) {
  const shared = ["--schema", "--config"];
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < extraArgs.length; i++) {
    const arg = extraArgs[i];
    if (shared.includes(arg) && i + 1 < extraArgs.length) {
      out.push(arg, extraArgs[i + 1]);
      i++;
    } else if (shared.some((flag) => arg.startsWith(`${flag}=`))) {
      out.push(arg);
    }
  }
  return out;
}

/**
 * Runs `prisma migrate deploy` and recovers what is safe to recover:
 * - a migration cut by the lock timeout is marked rolled back, then retried;
 * - a lock timeout before any migration ran is retried as it is;
 * - a migration recorded as failed by an earlier run that did not finish
 *   (P3009 - killed mid-step, for instance) is marked rolled back and run
 *   again, once.
 * Marking a migration rolled back happens only when its file fails atomically
 * (`failsAtomically`): then a failed run left nothing behind. A file that runs
 * CONCURRENTLY, commits part of itself, or cannot be read may have applied
 * part of itself, and is left for a person.
 *
 * Retries stop when `waitsMs` runs out, when the resolve plus the next attempt
 * would overrun `budgetMs`, or when `signal` aborts (SIGTERM). A migration
 * marked failed is marked rolled back even then, so the next deploy is never
 * stopped by P3009. No `migrate deploy` starts once `signal` has aborted (only
 * that cleaning-up resolve may still run), and a step already running is
 * always awaited. The resolve runs with `resolveEnv` - the URL without the
 * lock timeout - so waiting for a lock can never make the clean-up itself fail.
 *
 * Resolves to the exit status to use.
 *
 * @param {{
 *   env: NodeJS.ProcessEnv,
 *   resolveEnv?: NodeJS.ProcessEnv,
 *   extraArgs?: string[],
 *   migrationsDir?: string,
 *   waitsMs?: number[],
 *   budgetMs?: number,
 *   estimatedAttemptMs?: number,
 *   signal?: AbortSignal,
 *   now?: () => number,
 *   readSql?: (name: string) => string | null,
 *   runPrisma?: RunPrisma,
 *   sleep?: (ms: number, signal?: AbortSignal) => Promise<void>,
 *   log?: (message: string) => void,
 * }} options
 * @returns {Promise<number>}
 */
export async function migrateDeployWithLockRetry({
  env,
  resolveEnv = env,
  extraArgs = [],
  migrationsDir = "prisma/migrations",
  waitsMs = LOCK_RETRY_WAITS_MS,
  budgetMs = LOCK_RETRY_BUDGET_MS,
  estimatedAttemptMs = ESTIMATED_ATTEMPT_MS,
  signal,
  now = Date.now,
  readSql = (name) => readMigrationSql(migrationsDir, name),
  runPrisma = runPrismaTee,
  sleep = sleepUnlessAborted,
  log = console.log,
}) {
  const started = now();
  const resolveArgs = argsSharedWithResolve(extraArgs);
  /** @param {string} name */
  const markRolledBack = (name) =>
    runPrisma(["migrate", "resolve", "--rolled-back", name, ...resolveArgs], resolveEnv);
  /**
   * @param {string} name
   * @param {string | null} sql
   * @param {string} what
   */
  const leaveForPerson = (name, sql, what) => {
    const why =
      sql === null
        ? "its migration.sql could not be read"
        : runsConcurrently(sql)
          ? "it runs CONCURRENTLY, outside a transaction"
          : "it commits part of itself (SQL after its COMMIT)";
    log(
      `\nMigration ${name} ${what}, but ${why}, so part of it may have been applied. ` +
        "It is left recorded as failed for a person:\n" +
        "  1. undo what it applied - for CONCURRENTLY, drop the INVALID index it left " +
        "(SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid);\n" +
        `  2. mark it rolled back: migrate resolve --rolled-back ${name}\n` +
        "  3. deploy again.",
    );
  };
  /** @type {string | false} the migration recovered from P3009, if any */
  let recoveredBlocked = false;
  for (let attempt = 0; ; ) {
    if (signal?.aborted) {
      log(`Stopped on request before ${attempt === 0 ? "running" : "retrying"} migrate deploy.`);
      return 1;
    }
    const deploy = await runPrisma(["migrate", "deploy", ...extraArgs], env);
    if (deploy.status === 0) return 0;

    const failure = classifyDeployFailure(deploy.output);
    if (!failure) {
      if (recoveredBlocked && /\bP3018\b/.test(deploy.output)) {
        log(
          `\nThe rerun of ${recoveredBlocked} failed. If the error says something already exists, the earlier ` +
            "run had committed the migration before it was cut off - the server finished it, Prisma never " +
            "recorded it. Check the schema; if the migration is fully there, record it as applied: " +
            `migrate resolve --applied ${recoveredBlocked}`,
        );
      }
      return deploy.status;
    }

    if (failure.kind === "blocked") {
      // Once only: if it fails again, the next failure is read on its own.
      if (recoveredBlocked) return deploy.status;
      const sql = readSql(failure.name);
      if (sql === null || !failsAtomically(sql)) {
        leaveForPerson(failure.name, sql, "is recorded as failed by an earlier run");
        return deploy.status;
      }
      log(
        `\nMigration ${failure.name} is recorded as failed by an earlier run that did not finish. It runs as ` +
          "one transaction, so it was applied completely or not at all: marking it rolled back and running " +
          "it again (if it was in fact applied, the rerun fails and says what to do).",
      );
      const resolved = await markRolledBack(failure.name);
      if (resolved.status !== 0) return resolved.status;
      recoveredBlocked = failure.name;
      continue;
    }

    if (failure.kind === "migration") {
      const sql = readSql(failure.name);
      if (sql === null || !failsAtomically(sql)) {
        leaveForPerson(failure.name, sql, "hit the lock timeout (55P03)");
        return deploy.status;
      }
    }

    // Counted ahead: the resolve that follows, then the next attempt.
    const wait = waitsMs[attempt];
    attempt++;
    const giveUp =
      wait === undefined ||
      Boolean(signal?.aborted) ||
      now() - started + wait + 2 * estimatedAttemptMs > budgetMs;
    const next = giveUp ? "" : ` Retrying in ${wait / 1000}s.`;
    if (failure.kind === "migration") {
      log(
        `\nMigration ${failure.name} could not get its lock within ${MIGRATION_LOCK_TIMEOUT} (55P03): ` +
          "a long query holds it. It ran as one transaction, so nothing of it was applied. " +
          `Marking it rolled back${giveUp ? " so the next deploy can run it." : "."}${next}`,
      );
      const resolved = await markRolledBack(failure.name);
      if (resolved.status !== 0) return resolved.status;
    } else {
      log(
        `\nPrisma could not get a lock within ${MIGRATION_LOCK_TIMEOUT} (55P03) before applying anything - ` +
          `most likely another migration run holds Prisma's migration lock. Nothing was recorded.${next}`,
      );
    }
    if (giveUp) {
      log(
        signal?.aborted
          ? "Stopped on request. Nothing is left recorded as failed; re-run the deploy."
          : `Gave up after ${attempt} attempt(s). Re-run the deploy once the long query or the other run has finished.`,
      );
      return deploy.status;
    }
    await sleep(wait, signal);
    if (signal?.aborted) {
      log("Stopped on request. Nothing is left recorded as failed; re-run the deploy.");
      return deploy.status;
    }
  }
}

/**
 * The deploy migration step: plans the run (see `planDeploy`), then runs
 * `migrateDeployWithLockRetry` with or without the lock timeout.
 *
 * @param {{
 *   databaseUrl: string,
 *   migrationsDir?: string,
 *   extraArgs?: string[],
 *   env?: NodeJS.ProcessEnv,
 *   signal?: AbortSignal,
 *   log?: (message: string) => void,
 *   listNames?: (migrationsDir: string) => string[],
 *   fetchState?: (databaseUrl: string) => Promise<DatabaseState>,
 *   readSql?: (name: string) => string | null,
 *   retry?: Partial<Parameters<typeof migrateDeployWithLockRetry>[0]>,
 * }} options
 * @returns {Promise<number>}
 */
export async function deployMigrations({
  databaseUrl,
  migrationsDir = "prisma/migrations",
  extraArgs = [],
  env = process.env,
  signal,
  log = console.log,
  listNames = listMigrationNames,
  fetchState = fetchDatabaseState,
  readSql = (name) => readMigrationSql(migrationsDir, name),
  retry = {},
}) {
  parseDatabaseUrl(databaseUrl);
  const migrationNames = listNames(migrationsDir);
  /** @type {DeployPlan} */
  let plan;
  try {
    const state = await fetchState(databaseUrl);
    plan = planDeploy({ migrationNames, appliedNames: state.applied, databaseEmpty: state.empty, readSql });
  } catch (err) {
    // The lookup only refines the plan. Without it, deploy with the timeout:
    // the safe default - at worst a CONCURRENTLY file then fails and is left
    // for a person, never rolled back automatically.
    log(
      `Could not read the database's migration state (${err instanceof Error ? err.message : String(err)}). ` +
        "Deploying with lock_timeout, the safe default.",
    );
    plan = { kind: "locked", pending: migrationNames };
  }

  // The lookup above can take seconds (Neon waking up): a SIGTERM meanwhile
  // must not start a migration that the follow-up SIGKILL would cut in half.
  if (signal?.aborted) {
    log("Stopped on request before running migrate deploy. Nothing was applied.");
    return 1;
  }
  if (plan.kind === "refuse") {
    const ordinary = plan.pending.filter((name) => !plan.concurrently.includes(name));
    log(
      `Not deploying: ${plan.concurrently.join(", ")} runs CONCURRENTLY and is pending together with ` +
        `${ordinary.join(", ")}. A CONCURRENTLY migration must deploy on its own - it has to run without ` +
        "lock_timeout, which would leave the others unprotected. Deploy the others first, then it. " +
        "Nothing was applied.",
    );
    return 1;
  }
  if (plan.kind === "fresh") {
    log("Fresh database (no table yet): running without lock_timeout, nothing serves traffic from it.");
  }
  if (plan.kind === "concurrently") {
    log(
      `Pending ${plan.pending.join(", ")} run(s) CONCURRENTLY: running without lock_timeout. CONCURRENTLY never ` +
        "blocks reads or writes while it waits, and a timeout would abort it and leave an INVALID index.",
    );
  }

  const url = plan.kind === "locked" ? withMigrationLockTimeout(databaseUrl) : databaseUrl;
  return migrateDeployWithLockRetry({
    env: { ...env, DATABASE_URL: url },
    resolveEnv: { ...env, DATABASE_URL: databaseUrl },
    extraArgs,
    migrationsDir,
    readSql,
    signal,
    log,
    ...retry,
  });
}
