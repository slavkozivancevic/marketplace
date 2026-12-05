import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MIGRATION_LOCK_TIMEOUT,
  argsSharedWithResolve,
  classifyDeployFailure,
  deployMigrations,
  failsAtomically,
  listMigrationNames,
  managesOwnTransaction,
  migrateDeployWithLockRetry,
  migrationShapeProblem,
  pgConfigFor,
  planDeploy,
  readMigrationSql,
  runsConcurrently,
  sqlCode,
  sqlStatements,
  withMigrationLockTimeout,
} from "./migrationLockTimeout.mjs";

// Shape of real `prisma migrate deploy` output (Prisma 7.4.1), captured on a
// live lock-timeout test 2026-12-05.
const LOCK_TIMEOUT_OUTPUT = [
  "Applying migration `20261205000000_add_x`",
  "Error: P3018",
  "",
  "A migration failed to apply. New migrations cannot be applied before the error is recovered from.",
  "",
  "Migration name: 20261205000000_add_x",
  "",
  "Database error code: 55P03",
  "",
  "Database error:",
  "ERROR: canceling statement due to lock timeout",
].join("\r\n");
const OTHER_FAILURE_OUTPUT = LOCK_TIMEOUT_OUTPUT.replace("55P03", "42P07").replace(
  "canceling statement due to lock timeout",
  'relation "x_idx" already exists',
);
// A P3018 whose error is something else, but whose echoed detail mentions 55P03.
const OTHER_FAILURE_MENTIONING_CODE = OTHER_FAILURE_OUTPUT + "\r\nDETAIL: see 55P03 in the docs";
// P3009 as Prisma 7.4.1 printed it on the live test 2026-12-05.
const blockedOutput = (...names: string[]) =>
  [
    "Error: P3009",
    "",
    "migrate found failed migrations in the target database, new migrations will not be applied. " +
      "Read more about how to resolve migration issues in a production database: https://pris.ly/d/migrate-resolve",
    ...names.map((name) => `The \`${name}\` migration started at 2026-12-05 09:53:09.884798 UTC failed`),
  ].join("\r\n");
// A second run that overlaps a running one, cut while waiting for Prisma's
// advisory lock - captured live 2026-12-05, before any migration was applied.
const ENGINE_LOCK_OUTPUT = [
  "6 migrations found in prisma/migrations",
  "",
  "Error: ERROR: canceling statement due to lock timeout",
  "   0: schema_core::state::ApplyMigrations",
  "             at schema-engine\\core\\src\\state.rs:248",
].join("\r\n");

const ALTER = 'ALTER TABLE "t" ADD COLUMN "x" INT;';
const CONCURRENT_INDEX = 'CREATE INDEX CONCURRENTLY "t_x_idx" ON "t"("x");';
// Prisma's AlterEnum output on its own: one block that ends the file.
const ALTER_ENUM = [
  "-- AlterEnum",
  "BEGIN;",
  "CREATE TYPE \"Role_new\" AS ENUM ('A', 'B');",
  'ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");',
  'ALTER TYPE "Role" RENAME TO "Role_old";',
  'ALTER TYPE "Role_new" RENAME TO "Role";',
  'DROP TYPE "Role_old";',
  "COMMIT;",
].join("\n");
// The same block followed by more changes: what runs after COMMIT is a new transaction.
const ALTER_ENUM_THEN_MORE = `${ALTER_ENUM}\n\n-- AlterTable\n${ALTER}`;

const options = (url: string) => new URL(url).searchParams.get("options");

describe("withMigrationLockTimeout", () => {
  it("adds lock_timeout as libpq options, encoded with %20 not +", () => {
    const url = withMigrationLockTimeout("postgresql://u:p@db.example.com/app?sslmode=require");
    expect(options(url)).toBe(`-c lock_timeout=${MIGRATION_LOCK_TIMEOUT}`);
    expect(url).toContain("options=-c%20lock_timeout%3D3s");
  });

  it("keeps every other parameter and the credentials byte for byte", () => {
    const url = withMigrationLockTimeout(
      "postgresql://user:p%40ss@db.example.com:5432/app?sslmode=require&channel_binding=require&app=a+b",
    );
    expect(url).toBe(
      "postgresql://user:p%40ss@db.example.com:5432/app?sslmode=require&channel_binding=require&app=a+b" +
        "&options=-c%20lock_timeout%3D3s",
    );
  });

  it("appends to options the URL already carries instead of replacing them", () => {
    const url = withMigrationLockTimeout("postgresql://u:p@db.example.com/app?options=endpoint%3Dep-abc");
    expect(options(url)).toBe("endpoint=ep-abc -c lock_timeout=3s");
  });

  it("keeps the settings of every options parameter, in order", () => {
    const url = withMigrationLockTimeout(
      "postgresql://u:p@h/app?options=-c%20search_path%3Dapp&sslmode=require&options=-c%20statement_timeout%3D0",
    );
    expect(options(url)).toBe("-c search_path=app -c statement_timeout=0 -c lock_timeout=3s");
    expect(new URL(url).searchParams.getAll("options")).toHaveLength(1);
  });

  it("works on a URL with no query string", () => {
    expect(options(withMigrationLockTimeout("postgresql://u:p@localhost/app", "5s"))).toBe("-c lock_timeout=5s");
  });

  it("explains an invalid URL without echoing it", () => {
    const secret = "not a url secret-password";
    expect(() => withMigrationLockTimeout(secret)).toThrow(/percent-encoded/);
    expect(() => withMigrationLockTimeout(secret)).not.toThrow(/secret-password/);
  });
});

describe("pgConfigFor", () => {
  it("passes pg only what it understands, decoded", () => {
    const { config, schema } = pgConfigFor(
      "postgresql://us%40r:p%23ss@db.example.com:6543/my%20db?schema=app&sslaccept=accept_invalid_certs" +
        "&pgbouncer=true&connection_limit=1&sslmode=require&channel_binding=require",
    );
    expect(schema).toBe("app");
    expect(config).toEqual({
      host: "db.example.com",
      port: 6543,
      user: "us@r",
      password: "p#ss",
      database: "my db",
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 30_000,
      query_timeout: 30_000,
    });
  });

  it("verifies the certificate exactly where Prisma does", () => {
    const ssl = (query: string) => pgConfigFor(`postgresql://u:p@h/app${query}`).config.ssl;
    expect(ssl("")).toBe(false);
    expect(ssl("?sslmode=disable")).toBe(false);
    expect(ssl("?sslmode=require")).toEqual({ rejectUnauthorized: false });
    expect(ssl("?sslmode=require&sslaccept=strict")).toEqual({ rejectUnauthorized: true });
    expect(ssl("?sslmode=verify-full")).toEqual({ rejectUnauthorized: true });
    expect(pgConfigFor("postgresql://u:p@h/app").schema).toBe("public");
    expect(pgConfigFor("postgresql://u:p@h/app").config.port).toBe(5432);
  });
});

describe("classifyDeployFailure", () => {
  it("names the migration on a P3018 whose database error code is 55P03", () => {
    expect(classifyDeployFailure(LOCK_TIMEOUT_OUTPUT)).toEqual({ kind: "migration", name: "20261205000000_add_x" });
  });

  it("reads a lock timeout before any migration ran as an engine lock wait", () => {
    expect(classifyDeployFailure(ENGINE_LOCK_OUTPUT)).toEqual({ kind: "engine" });
  });

  it("names the one migration a P3009 reports as failed", () => {
    expect(classifyDeployFailure(blockedOutput("20000101000001_alter_t"))).toEqual({
      kind: "blocked",
      name: "20000101000001_alter_t",
    });
  });

  it("returns null for any other failure", () => {
    expect(classifyDeployFailure(OTHER_FAILURE_OUTPUT)).toBeNull();
    expect(classifyDeployFailure(OTHER_FAILURE_MENTIONING_CODE)).toBeNull();
    expect(classifyDeployFailure(blockedOutput("a", "b"))).toBeNull();
    expect(classifyDeployFailure("Error: P3009\r\nmigrate found failed migrations")).toBeNull();
    expect(classifyDeployFailure("")).toBeNull();
  });
});

describe("sqlCode", () => {
  it("blanks comments, strings, quoted identifiers and dollar-quoted bodies", () => {
    const code = sqlCode(
      "SELECT 'it''s' , E'a\\'b', \"we\"\"ird\" -- note\n/* outer /* nested */ still */ FROM t; DO $x$ BEGIN END $x$;",
    );
    expect(code).not.toMatch(/it|a\\|we|note|nested|still|BEGIN/);
    expect(code).toMatch(/SELECT\s+''\s*,\s*E''\s*,\s*""\s+FROM t; DO\s+\$\$\s*;/);
  });

  it("does not let a /* inside a -- comment swallow real code", () => {
    expect(sqlCode("-- see /*\nCREATE INDEX x ON t(a);\n-- */")).toMatch(/CREATE INDEX x ON t\(a\);/);
  });
});

describe("sqlStatements", () => {
  it("splits top-level statements, keeping a BEGIN ATOMIC body (with its CASE ... END) whole", () => {
    const sql = [
      "CREATE FUNCTION f(x int) RETURNS int LANGUAGE sql",
      "BEGIN ATOMIC",
      "  SELECT CASE WHEN x > 0 THEN 1 ELSE 0 END;",
      "  SELECT 2;",
      "END;",
      ALTER,
    ].join("\n");
    const statements = sqlStatements(sql);
    expect(statements).toHaveLength(2);
    expect(statements[0]).toMatch(/^CREATE FUNCTION f/);
    expect(statements[1]).toMatch(/^ALTER TABLE/);
  });
});

describe("runsConcurrently", () => {
  it("finds every statement that cannot run in a transaction, in any case", () => {
    expect(runsConcurrently('CREATE INDEX CONCURRENTLY "Order_x_idx" ON "Order"("x");')).toBe(true);
    expect(runsConcurrently('create unique index concurrently "u" on "t"("x");')).toBe(true);
    expect(runsConcurrently('DROP INDEX CONCURRENTLY "Order_x_idx";')).toBe(true);
    expect(runsConcurrently('REINDEX (VERBOSE) INDEX CONCURRENTLY "Order_x_idx";')).toBe(true);
    expect(runsConcurrently('ALTER TABLE "p" DETACH PARTITION "p1" CONCURRENTLY;')).toBe(true);
    expect(runsConcurrently(`-- see /*\n${CONCURRENT_INDEX}\n-- */`)).toBe(true);
  });

  it("ignores the word in comments, strings, identifiers, function bodies and other words", () => {
    expect(runsConcurrently('-- not CONCURRENTLY yet\nCREATE INDEX "a" ON "t"("x");')).toBe(false);
    expect(runsConcurrently(`/* CONCURRENTLY\n later */ ${ALTER}`)).toBe(false);
    expect(runsConcurrently('ALTER TABLE "t" ADD COLUMN "nonconcurrently" INT;')).toBe(false);
    expect(runsConcurrently(`UPDATE "p" SET "d" = 'Handles orders concurrently';`)).toBe(false);
    expect(runsConcurrently('ALTER TABLE "t" ADD COLUMN "concurrently" INT;')).toBe(false);
    expect(runsConcurrently("DO $$ BEGIN EXECUTE 'CREATE INDEX CONCURRENTLY i ON t(x)'; END $$;")).toBe(false);
  });

  it("does not count REFRESH MATERIALIZED VIEW CONCURRENTLY, which runs in a transaction", () => {
    expect(runsConcurrently('REFRESH MATERIALIZED VIEW CONCURRENTLY "stats";')).toBe(false);
  });
});

describe("failsAtomically", () => {
  // Each case matches what Postgres 17 did with the same shape, measured 2026-12-05.
  it("holds for a file without transaction control", () => {
    expect(failsAtomically(`${ALTER}\nALTER TABLE "u" ADD COLUMN "y" INT;`)).toBe(true);
    expect(managesOwnTransaction(ALTER)).toBe(false);
  });

  it("holds for one BEGIN ... COMMIT block that ends the file, with or without statements before it", () => {
    expect(failsAtomically(ALTER_ENUM)).toBe(true);
    expect(managesOwnTransaction(ALTER_ENUM)).toBe(true);
    expect(failsAtomically(`${ALTER}\n${ALTER_ENUM}`)).toBe(true);
    expect(failsAtomically(`START TRANSACTION;\n${ALTER}\nEND;`)).toBe(true);
  });

  it("does not hold once SQL follows a COMMIT, for several blocks, or for other transaction control", () => {
    expect(failsAtomically(ALTER_ENUM_THEN_MORE)).toBe(false);
    expect(failsAtomically(`${ALTER_ENUM}\n${ALTER_ENUM}`)).toBe(false);
    expect(failsAtomically(`BEGIN;\n${ALTER}\nROLLBACK;`)).toBe(false);
    expect(failsAtomically(`BEGIN;\n${ALTER}\nSAVEPOINT s;\nCOMMIT;`)).toBe(false);
    expect(failsAtomically(`${ALTER}\nCOMMIT;`)).toBe(false);
    expect(failsAtomically(CONCURRENT_INDEX)).toBe(false);
  });

  it("is not fooled by BEGIN/END of DO blocks, function bodies or strings", () => {
    const doBlock = 'DO $$\nBEGIN\n  UPDATE "t" SET "x" = 1;\nEND $$;';
    const fn = "CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS $$\nBEGIN\n  RETURN NEW;\nEND;\n$$;";
    const atomicFn = "CREATE FUNCTION g() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; END;";
    for (const sql of [doBlock, fn, atomicFn, `UPDATE "t" SET "note" = 'begin; commit;';`]) {
      expect(managesOwnTransaction(`${sql}\n${ALTER}`)).toBe(false);
      expect(failsAtomically(`${sql}\n${ALTER}`)).toBe(true);
    }
  });
});

describe("migrationShapeProblem", () => {
  it("accepts atomic files and a lone CONCURRENTLY statement", () => {
    expect(migrationShapeProblem(ALTER)).toBeNull();
    expect(migrationShapeProblem(ALTER_ENUM)).toBeNull();
    expect(migrationShapeProblem(`-- CreateIndex\n${CONCURRENT_INDEX}\n`)).toBeNull();
  });

  it("explains a CONCURRENTLY statement with company, and SQL after a COMMIT", () => {
    expect(migrationShapeProblem(`${ALTER}\n${CONCURRENT_INDEX}`)).toMatch(/only statement in its file/);
    expect(migrationShapeProblem(ALTER_ENUM_THEN_MORE)).toMatch(/split it/);
  });
});

describe("the repo's own migrations", () => {
  const dir = join(process.cwd(), "prisma", "migrations");
  const names = listMigrationNames(dir);

  it("are listed in apply order, folders only", () => {
    expect(names).toContain("20261116224806_remove_redundant_indexes");
    expect(names).toEqual([...names].sort());
    expect(names).not.toContain("migration_lock.toml");
  });

  it("can each be deployed safely - one transaction, or a lone CONCURRENTLY statement", () => {
    const problems = names
      .map((name) => ({ name, problem: migrationShapeProblem(readMigrationSql(dir, name) ?? "") }))
      .filter((entry) => entry.problem !== null);
    expect(problems).toEqual([]);
  });
});

describe("argsSharedWithResolve", () => {
  it("keeps only --schema and --config, in both spellings", () => {
    expect(argsSharedWithResolve(["--config", "a.ts", "--skip-x", "--schema=s.prisma", "--other", "v"])).toEqual([
      "--config",
      "a.ts",
      "--schema=s.prisma",
    ]);
    expect(argsSharedWithResolve([])).toEqual([]);
  });
});

describe("planDeploy", () => {
  const sql: Record<string, string> = { a: ALTER, b: ALTER, c: CONCURRENT_INDEX, d: CONCURRENT_INDEX };
  const readSql = (name: string) => sql[name] ?? null;
  const plan = (migrationNames: string[], appliedNames: string[], databaseEmpty = false) =>
    planDeploy({ migrationNames, appliedNames, databaseEmpty, readSql });

  it("locks a normal deploy, and one with nothing pending", () => {
    expect(plan(["a", "b"], ["a"])).toEqual({ kind: "locked", pending: ["b"] });
    expect(plan(["a", "b"], ["a", "b"])).toEqual({ kind: "locked", pending: [] });
  });

  it("treats an empty schema as fresh, CONCURRENTLY files included", () => {
    expect(plan(["a", "b", "c"], [], true)).toEqual({ kind: "fresh", pending: ["a", "b", "c"] });
  });

  it("does not treat a live schema as fresh just because no history was found", () => {
    expect(plan(["a", "b"], [], false)).toEqual({ kind: "locked", pending: ["a", "b"] });
  });

  it("runs CONCURRENTLY migrations without the timeout when they are all that is pending", () => {
    expect(plan(["a", "c"], ["a"])).toEqual({ kind: "concurrently", pending: ["c"] });
    expect(plan(["a", "c", "d"], ["a"])).toEqual({ kind: "concurrently", pending: ["c", "d"] });
  });

  it("refuses a CONCURRENTLY migration pending next to an ordinary one", () => {
    expect(plan(["a", "b", "c"], ["a"])).toEqual({ kind: "refuse", pending: ["b", "c"], concurrently: ["c"] });
  });
});

describe("migrateDeployWithLockRetry", () => {
  type Result = { status: number; output: string };
  function harness(
    deployResults: Result[],
    {
      resolveStatus = 0,
      sqlFor = (): string | null => ALTER,
      clock = [] as number[],
      abortDuringSleep = false,
      abortedFromStart = false,
      extraArgs = ["--config", "x"],
    } = {},
  ) {
    const calls: string[] = [];
    const resolveUrls: string[] = [];
    const slept: number[] = [];
    const logs: string[] = [];
    const controller = new AbortController();
    if (abortedFromStart) controller.abort();
    const times = [...clock];
    const run = migrateDeployWithLockRetry({
      env: { ...process.env, DATABASE_URL: "with-timeout" },
      resolveEnv: { ...process.env, DATABASE_URL: "without-timeout" },
      extraArgs,
      waitsMs: [10, 20],
      budgetMs: 1000,
      estimatedAttemptMs: 100,
      signal: controller.signal,
      now: () => (times.length > 1 ? (times.shift() as number) : (times[0] ?? 0)),
      readSql: sqlFor,
      runPrisma: async (args, env) => {
        calls.push(args.join(" "));
        if (args[1] === "resolve") {
          resolveUrls.push(env.DATABASE_URL ?? "");
          return { status: resolveStatus, output: "" };
        }
        return deployResults.shift() ?? { status: 0, output: "" };
      },
      sleep: async (ms) => {
        slept.push(ms);
        if (abortDuringSleep) controller.abort();
      },
      log: (message) => logs.push(message),
    });
    return { run, calls, resolveUrls, slept, logs };
  }
  const lockFail = { status: 1, output: LOCK_TIMEOUT_OUTPUT };
  const engineFail = { status: 1, output: ENGINE_LOCK_OUTPUT };
  const blocked = { status: 1, output: blockedOutput("20261205000000_add_x") };
  const ok = { status: 0, output: "" };
  const deployCall = "migrate deploy --config x";
  const resolveCall = "migrate resolve --rolled-back 20261205000000_add_x --config x";

  it("runs once when the deploy succeeds", async () => {
    const h = harness([ok]);
    expect(await h.run).toBe(0);
    expect(h.calls).toEqual([deployCall]);
  });

  it("marks a lock-timeout failure rolled back - without the timeout - and retries until it applies", async () => {
    const h = harness([lockFail, ok]);
    expect(await h.run).toBe(0);
    expect(h.calls).toEqual([deployCall, resolveCall, deployCall]);
    expect(h.resolveUrls).toEqual(["without-timeout"]);
    expect(h.slept).toEqual([10]);
  });

  it("recovers Prisma's AlterEnum block like any atomic file", async () => {
    const h = harness([lockFail, ok], { sqlFor: () => ALTER_ENUM });
    expect(await h.run).toBe(0);
    expect(h.calls).toEqual([deployCall, resolveCall, deployCall]);
  });

  it("gives up after the last pause, leaving it rolled back for the next deploy", async () => {
    const h = harness([lockFail, lockFail, lockFail]);
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall, resolveCall, deployCall, resolveCall, deployCall, resolveCall]);
    expect(h.slept).toEqual([10, 20]);
    expect(h.logs.at(-1)).toMatch(/Gave up after 3 attempt/);
  });

  it("stops retrying when the resolve and next attempt would overrun the budget, still rolling back", async () => {
    // started at 0; after the first failure it is already 950 of a 1000 budget.
    const h = harness([lockFail], { clock: [0, 950] });
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall, resolveCall]);
    expect(h.slept).toEqual([]);
  });

  it("stops after the pause when aborted (SIGTERM), with nothing left failed", async () => {
    const h = harness([lockFail, lockFail], { abortDuringSleep: true });
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall, resolveCall]);
    expect(h.logs.at(-1)).toMatch(/Stopped on request/);
  });

  it("starts nothing when already stopped (SIGTERM before the first run)", async () => {
    const h = harness([lockFail], { abortedFromStart: true });
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([]);
  });

  it("retries an engine lock wait without resolving anything", async () => {
    const h = harness([engineFail, ok]);
    expect(await h.run).toBe(0);
    expect(h.calls).toEqual([deployCall, deployCall]);
  });

  it("recovers an atomic migration left failed by an earlier run (P3009), once", async () => {
    const h = harness([blocked, ok]);
    expect(await h.run).toBe(0);
    expect(h.calls).toEqual([deployCall, resolveCall, deployCall]);
    expect(h.resolveUrls).toEqual(["without-timeout"]);
    expect(h.slept).toEqual([]);

    const again = harness([blocked, blocked]);
    expect(await again.run).toBe(1);
    expect(again.calls).toEqual([deployCall, resolveCall, deployCall]);
  });

  it("recovers from P3009 and then still retries a lock timeout on the rerun", async () => {
    const h = harness([blocked, lockFail, ok]);
    expect(await h.run).toBe(0);
    expect(h.calls).toEqual([deployCall, resolveCall, deployCall, resolveCall, deployCall]);
    expect(h.slept).toEqual([10]);
  });

  it("tells how to record it as applied when the recovered rerun finds it already there", async () => {
    const h = harness([blocked, { status: 1, output: OTHER_FAILURE_OUTPUT }]);
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall, resolveCall, deployCall]);
    expect(h.logs.at(-1)).toMatch(/migrate resolve --applied 20261205000000_add_x/);
  });

  it("leaves a P3009 of a non-atomic migration for a person", async () => {
    const h = harness([blocked], { sqlFor: () => ALTER_ENUM_THEN_MORE });
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall]);
    expect(h.logs.join("\n")).toMatch(/recorded as failed by an earlier run/);
  });

  it("never marks a CONCURRENTLY migration rolled back", async () => {
    const h = harness([lockFail], { sqlFor: () => CONCURRENT_INDEX });
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall]);
    expect(h.logs.join("\n")).toMatch(/INVALID index/);
  });

  it("never marks a migration with SQL after its COMMIT rolled back", async () => {
    const h = harness([lockFail], { sqlFor: () => ALTER_ENUM_THEN_MORE });
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall]);
    expect(h.logs.join("\n")).toMatch(/after its COMMIT/);
  });

  it("never marks a migration rolled back when its file cannot be read", async () => {
    const h = harness([lockFail], { sqlFor: () => null });
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall]);
  });

  it("passes only the arguments resolve also takes to the resolve step", async () => {
    const h = harness([lockFail, ok], { extraArgs: ["--config", "x", "--deploy-only"] });
    expect(await h.run).toBe(0);
    expect(h.calls).toEqual([
      "migrate deploy --config x --deploy-only",
      resolveCall,
      "migrate deploy --config x --deploy-only",
    ]);
  });

  it("never touches any other failure", async () => {
    const h = harness([{ status: 1, output: OTHER_FAILURE_OUTPUT }]);
    expect(await h.run).toBe(1);
    expect(h.calls).toEqual([deployCall]);
  });

  it("stops if marking it rolled back fails", async () => {
    const h = harness([lockFail], { resolveStatus: 2 });
    expect(await h.run).toBe(2);
    expect(h.calls).toEqual([deployCall, resolveCall]);
    expect(h.slept).toEqual([]);
  });
});

describe("deployMigrations", () => {
  const sql: Record<string, string> = { a: ALTER, b: ALTER, c: CONCURRENT_INDEX };
  const DATABASE_URL = "postgresql://u:p@db.example.com/app?sslmode=require";
  async function run(
    names: string[],
    state: { applied: string[]; empty: boolean } | Error,
    { abortWhileLookingUp = false } = {},
  ) {
    const deployUrls: string[] = [];
    const resolveUrls: string[] = [];
    const logs: string[] = [];
    const controller = new AbortController();
    const status = await deployMigrations({
      databaseUrl: DATABASE_URL,
      signal: controller.signal,
      listNames: () => names,
      fetchState: async () => {
        if (abortWhileLookingUp) controller.abort();
        if (state instanceof Error) throw state;
        return state;
      },
      // Any other name (the one in LOCK_TIMEOUT_OUTPUT) is an ordinary ALTER.
      readSql: (name) => sql[name] ?? ALTER,
      log: (message) => logs.push(message),
      retry: {
        waitsMs: [1],
        sleep: async () => {},
        runPrisma: async (args, env) => {
          (args[1] === "resolve" ? resolveUrls : deployUrls).push(env.DATABASE_URL ?? "");
          // First deploy hits the lock timeout, then everything succeeds.
          return args[1] === "deploy" && deployUrls.length === 1 && names.includes("lock")
            ? { status: 1, output: LOCK_TIMEOUT_OUTPUT }
            : { status: 0, output: "" };
        },
      },
    });
    return { status, deployUrls, resolveUrls, logs };
  }

  it("deploys an ordinary migration with the lock timeout, and resolves without it", async () => {
    const r = await run(["a", "b", "lock"], { applied: ["a"], empty: false });
    expect(r.status).toBe(0);
    expect(options(r.deployUrls[0])).toBe("-c lock_timeout=3s");
    expect(r.resolveUrls).toEqual([DATABASE_URL]);
  });

  it("deploys a lone CONCURRENTLY migration, and an empty schema, without it", async () => {
    for (const r of [
      await run(["a", "c"], { applied: ["a"], empty: false }),
      await run(["a", "b", "c"], { applied: [], empty: true }),
    ]) {
      expect(r.status).toBe(0);
      expect(options(r.deployUrls[0])).toBeNull();
    }
  });

  it("falls back to the timeout when the state lookup fails", async () => {
    const r = await run(["a", "c"], new Error("connect ETIMEDOUT"));
    expect(r.status).toBe(0);
    expect(options(r.deployUrls[0])).toBe("-c lock_timeout=3s");
    expect(r.logs[0]).toMatch(/Could not read the database's migration state \(connect ETIMEDOUT\)/);
  });

  it("starts nothing when SIGTERM arrives during the state lookup", async () => {
    const r = await run(["a", "b"], { applied: ["a"], empty: false }, { abortWhileLookingUp: true });
    expect(r.status).toBe(1);
    expect(r.deployUrls).toEqual([]);
  });

  it("refuses a CONCURRENTLY migration pending next to an ordinary one, running nothing", async () => {
    const r = await run(["a", "b", "c"], { applied: ["a"], empty: false });
    expect(r.status).toBe(1);
    expect(r.deployUrls).toEqual([]);
    expect(r.logs.join("\n")).toMatch(/must deploy on its own/);
  });
});
