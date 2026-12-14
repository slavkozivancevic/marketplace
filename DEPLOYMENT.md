# CI/CD & Deployment strategy

The single source of truth for how the marketplace platform is built, released,
and deployed. Decisions here are locked; open items are called out per phase.

---

## 1. The platform (services)

Polyrepo - each service is its own GitHub repo and its own deployable unit.

| Repo | Runtime | Deploy (IaC) | State |
|---|---|---|---|
| `marketplace` | Next.js 16 (this repo) | SST + OpenNext -> Lambda@CloudFront | app |
| `marketplace-notifications` | Lambda (SES/SNS/SQS) | SST | live |
| `marketplace-messaging` | Lambda service | SST | live |
| `marketplace-conversation-search` | Lambda + DynamoDB | SST | live |
| `marketplace-showcase` | static portfolio | GitHub Pages | live |

Services stay decoupled at runtime and discover each other through **SSM
Parameter Store** (e.g. notifications publishes its SNS topic ARN to SSM;
marketplace reads it). No hardcoded cross-service endpoints.

### Repo strategy - polyrepo + reusable workflows

Kept as separate repos (independent release cadence, no migration cost). Shared
consistency comes from a **reusable GitHub Actions workflow** referenced by every
repo, rather than a monorepo. A future Turborepo monorepo is possible but not
required and is out of scope now.

---

## 2. Tooling split: GitHub Actions (CI) + AWS-native (CD)

- **CI = GitHub Actions.** Fast quality gate on every PR/push. No cloud
  credentials needed. (Done - `.github/workflows/ci.yml`.)
- **CD = AWS CodePipeline -> CodeBuild -> CodeDeploy.** The deploy path lives in
  AWS: CodeBuild runs the build + `sst deploy`; CodeDeploy shifts Lambda traffic
  with canary + automatic rollback. (Provisioned in phase #31.)
- **IaC = SST** under the hood for every service (already the standard for the
  Lambda services); CodeBuild simply runs `sst deploy --stage <stage>`.

Why this split: GitHub Actions gives the best PR DX for gating; AWS-native CD is
the deliberate learning goal and keeps deploy mechanics (traffic shifting,
alarms, rollback) where the infrastructure lives. It also stays within free
tiers (see Cost).

> Not chosen: pure GitHub-Actions deploy (would skip the AWS pipeline learning);
> pure AWS-native CI (worse PR DX, redundant with SST).

---

## 3. Environments

SST **stages** are the environment boundary - one AWS footprint per stage.

| Stage | When | Trigger | Data |
|---|---|---|---|
| `dev` | local development | `sst dev` | personal / seed |
| `pr-<n>` | per open PR (**preview**) | PR opened/updated | ephemeral, seeded |
| `staging` | integration/pre-prod | merge to `main` | staging DB |
| `production` | live | GitHub Release tag + **manual approval** | prod DB |

- **PR preview**: an ephemeral stage deployed per PR and **torn down on close**
  (`sst remove`), so reviewers get a real URL. CI status + preview URL post back
  to the PR.
- **Promotion is by commit SHA**, not rebuild: the same commit that passed
  staging is what deploys to production (build-once semantics via the pinned
  source revision).

---

## 4. Pipeline flow (end to end)

```
 PR opened ─▶ GitHub Actions CI (lint, typecheck, unit, integration w/ Postgres)
           └▶ CodePipeline: deploy ephemeral pr-<n> stage ─▶ smoke/e2e on preview
                                                            └▶ comment URL on PR

 merge to main ─▶ release-please updates the Release PR (changelog)
               └▶ CodePipeline (staging): CodeBuild `sst deploy --stage staging`
                                        └▶ e2e/smoke against staging

 merge Release PR ─▶ tag vX.Y.Z + GitHub Release
                  └▶ CodePipeline (production): manual approval gate
                                              └▶ CodeBuild `sst deploy --stage production`
                                              └▶ CodeDeploy canary shift + alarm rollback
```

CI (GitHub) is the merge gate. CD (AWS) owns everything from source-on-branch to
live traffic.

---

## 5. Deploy safety - the serverless "blue/green"

Classic blue/green (two parallel fleets) is an EC2/ECS pattern. On Lambda the
equivalent - and what we use - is **alias-based traffic shifting**:

- Every deploy publishes an **immutable Lambda version**; a stable **alias**
  (e.g. `live`) points at it.
- **CodeDeploy** shifts traffic to the new version **canary** (e.g. 10% for
  N minutes, then 100%) or linearly.
- **CloudWatch alarms** (error rate, p95 latency, 5xx - wired via the #23
  observability logs/metrics) are attached to the deployment. A breach triggers
  **automatic rollback** to the previous version. Rollback is instant (repoint
  the alias) with no cold redeploy.
- CloudFront in front of the app gives the same instant-rollback property for the
  web tier.

Result: bad deploys self-heal, and manual rollback is one alias flip.

---

## 6. Release management

- **Trunk-based**: short-lived branches -> PR -> squash-merge to `main`.
- **Conventional Commits** (`feat:`, `fix:`, `perf:`, `refactor:`, `chore:`...)
  drive changelog + semver. release-please reads the **commit message on
  `main`**, not the PR title directly - since we squash-merge with the default
  squash message set to the PR title, the PR title is what ends up as that
  commit message. This requires two repo settings (Settings -> General ->
  Pull Requests): only "Allow squash merging" enabled (merge commit / rebase
  merging off, so nothing bypasses the squash step), and default squash commit
  message = "Pull request title".
- **`pr-title.yml`** enforces Conventional Commits on the PR title so a
  malformed title can't reach `main` as the squash message. It also **rewrites
  common aliases** (`feature` -> `feat`, `bugfix`/`hotfix` -> `fix`,
  `documentation` -> `docs`, ...) through the API before validating - tolerating
  the alias in the check alone would still put `feature:` on `main`, where
  release-please doesn't recognize it and would silently skip the bump. It runs
  on the `edited` event (unlike `ci.yml`) so fixing the title re-runs the check;
  it is a **required status check** (section 6a).
- **Which types bump the version**: plain semver, no pre-1.0 exception - `feat`
  -> minor, `fix`/`perf` -> patch, any type with `!` (e.g. `feat!:`) -> major.
  The first breaking change therefore takes us from `0.x` to `1.0.0`, which is
  the intended signal. `!` is the only breaking marker available to us: the
  squash message is the PR title alone, so a `BREAKING CHANGE:` footer never
  reaches the commit body. Breaking changes get their own
  `⚠ BREAKING CHANGES` section at the top of the release notes.
  Every other type - `build`, `ci`, `chore`, `docs`, `test`, `style`,
  `refactor` - falls through to a **patch**.
- **"Appears in the notes" and "triggers a release" are the same switch.**
  release-please skips a release only when the generated changelog body is
  empty (`changelogEmpty()` in its `base.ts`), and anything not `feat` and not
  breaking resolves to `PatchVersionUpdate`. So a type marked `hidden` never
  releases *and* never shows up; a visible type always does both. There is no
  config that yields "visible in the notes but not releasable". We chose
  **visible**: all maintenance types share the **Build & Maintenance** section
  (`changelog-sections` in `release-please-config.json`).
- **The Release PR is a proposal, not a release.** Nothing is versioned or
  tagged until *you* merge it. A maintenance-only run does open a Release PR
  (e.g. `0.2.1` after a lone `ci:` commit) - leave it sitting. When the next
  `feat` lands, release-please retitles that same PR (`0.3.0`) and folds the
  maintenance entries into it. Merge Release PRs when you actually want a
  release; a dangling one costs nothing.
- **App version in the UI**: `src/lib/version.ts` exports `APP_VERSION`, shown in
  the site footer. release-please rewrites its `x-release-please-version` line
  in the same commit that bumps `package.json` (via `extra-files`), so the
  footer always matches the released tag. Note that `main` carries the *last
  released* version until the Release PR merges, so staging shows the previous
  `vX.Y.Z` while it already contains newer commits.
- **release-please** (`.github/workflows/release-please.yml`) maintains a
  rolling Release PR from these commits; merging that PR (a manual, explicit
  action) bumps the version, writes `CHANGELOG.md`, tags `vX.Y.Z`, and cuts a
  GitHub Release. It never merges itself.
- The **tag/Release is the production trigger**. Staging deploys continuously
  from `main` on every merge, regardless of commit type; production is an
  explicit, approved release.

> **TODO (pipeline refinement, do on AWS).** The current `infra/cicd.cfn.yml` is
> a **single** pipeline `main -> staging -> manual approval -> production`, so a
> `main` push (after approval) is what reaches prod. The target model above is
> **tag-triggered prod**: split production into its own pipeline whose source is
> the `vX.Y.Z` tag / GitHub Release (staging stays continuous from `main`).
> Deliberately kept as one simpler pipeline for now; wire the split when the
> pipeline is live on AWS.

---

## 6a. Repo settings this depends on

The workflows above only hold if GitHub is configured to match. These are
one-time settings in the repo, not code:

**Settings -> General -> Pull Requests**

- Allow squash merging **on**, with *Default commit message* = **Pull request
  title**. This is the link that makes the PR title become the `main` commit
  message release-please reads.
- Allow merge commits **off**, Allow rebase merging **off** - otherwise a merge
  can bypass the squash step and land raw branch commits on `main`.
- Automatically delete head branches **on**.

**Settings -> Rules -> Rulesets**, one ruleset targeting `main`:

- Require a pull request before merging (0 required approvals - solo repo).
- Require status checks to pass, listing exactly:
  `PR title`, `quality / Lint, typecheck & unit tests`, `Integration tests`,
  `E2E tests`.
- Block force pushes.

This is what makes "red checks -> no merge -> no staging deploy" true: the
staging pipeline's source is `main`, and `main` is only reachable through a
green PR.

> The `E2E tests` check needs the repo secrets `CLERK_SECRET_KEY` and
> `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (see `ci.yml`). If they are missing the
> job fails and blocks *every* merge, so verify them before enabling the
> ruleset.

**Gotcha - Release PRs need workflow approval.** Settings -> Actions -> General
defaults to *Require approval for first-time contributors*, and
`github-actions[bot]` never stops counting as one: squash-merging its Release PR
attributes the commit to the human who merged, so the bot still has no commit of
its own. Every Release PR therefore opens with "N workflows awaiting approval"
and its required checks sit at "Expected - waiting for status to be reported"
until someone clicks **Approve workflows to run** - and release-please re-syncs
that PR on every merge to `main`, so the click recurs.

Fixed by handing release-please a **fine-grained PAT** instead
(`token: ${{ secrets.RELEASE_PLEASE_TOKEN }}` in `release-please.yml`), scoped
to this repo with `Contents`, `Pull requests` and `Issues` all Read and write
(`Issues` because release-please manages the `autorelease: *` labels, and labels
go through the Issues API). GitHub checks both the PR author *and the actor of
the event*, and the PAT makes the owner the actor - so the checks run unattended
even on a Release PR the bot opened earlier, whose author can never change. A
GitHub App was considered and rejected: its bot identity is just as new as
`github-actions[bot]` and would likely hit the same gate.

> The token is deliberately issued with **no expiration**, so there is no silent
> lapse to plan around - had it expired, release-please would simply stop
> producing Release PRs with no error anywhere. The trade-off is a standing
> credential: it is scoped to this repo with three permissions and nothing
> revokes it on its own, so revoke and re-issue it (Developer settings ->
> Fine-grained tokens) if it is ever exposed.

Expect this in every repo where the ruleset is rolled out.

---

## 7. Secrets, identity & config

- **No long-lived AWS keys.** CodeBuild assumes an IAM role; GitHub->AWS actions
  (preview/teardown) use **GitHub OIDC** federation to a scoped IAM role. (SST's
  own state/deploy perms are scoped per stage.)
- **App config/secrets** live in **SSM Parameter Store** (SecureString) per
  stage - the pattern the Lambda services already use. Nothing secret in the
  repo; `.env*` is gitignored, `.env.test.example` documents shape only.
- **Least privilege**: each stage's deploy role is limited to that stage's
  resources.

---

## 8. Multi-service rollout

1. Author one **reusable CI workflow** (in this repo or a shared `.github` repo);
   each service repo references it with its own matrix (Node version, whether it
   needs a Postgres service, etc.).
2. Each service repo gets its own CodePipeline (source = its GitHub branch).
3. Deploy order is not orchestrated centrally - SSM discovery makes services
   tolerant of each other's deploy timing (a consumer reads the latest published
   ARN/URL). A platform-wide "release" is coordinated tags across repos.

---

## 9. Cost posture ($0 until traffic)

- **GitHub Actions**: free minutes on public/most private repos.
- **CodePipeline**: 1 free active pipeline/month; keep the pipeline count lean
  (staging+prod as stages of one pipeline where possible).
- **CodeBuild**: free-tier build minutes (`general1.small`).
- **CodeDeploy for Lambda**: free.
- **SST/Lambda/CloudFront/RDS**: pay-per-use / free-tier; standing cost stays ~$0
  until real traffic. RDS storage **encryption at rest** is a free checkbox (see
  ROADMAP #22).

---

## 10. Status

- [x] **CI (GitHub Actions)** - `ci.yml`: lint, typecheck, unit, integration
      (ephemeral Postgres service). Runs on PR + `main`.
- [x] **Release automation** - `release-please` (Conventional Commits -> Release
      PR -> tag -> GitHub Release).
- [x] **Reusable CI workflow** (`reusable-ci.yml`) + rolled out: `marketplace`
      (quality via reusable + own integration job), `marketplace-notifications`,
      `marketplace-messaging`, `marketplace-conversation-search` each call it. Every
      service now has Vitest + unit **and** handler tests (notifications 14,
      messaging 8, conversation-search 9) + `typecheck`/`test` scripts. Handler
      tests mock the AWS SDK via `aws-sdk-client-mock` (no network/containers);
      real AWS wiring is validated by stage smoke tests in phase #31.
      `marketplace-showcase` is a static site (no build/package.json): it gets its
      own minimal `ci.yml` - a dependency-free asset check (`scripts/check-assets.sh`,
      every local `src`/`href` in `index.html` must resolve) + a non-blocking
      external-link check (lychee). No release-please/versioning (no consumer,
      no semver value); deploy stays on GitHub Pages.
      NOTE: the cross-repo `uses:` resolves once this repo's reusable workflow is
      pushed to `main` on GitHub.
- [~] **SST/OpenNext for the `marketplace` app** - `sst.config.ts` authored
      (Nextjs/OpenNext site, media bucket, secrets, cross-service SSM discovery,
      stages, region `eu-central-1`) + `buildspec.yml` for CodeBuild. Type-checked
      against generated SST platform types. Siblings publish their consumer URLs to
      SSM (`HTTP_API_URL`, `SEARCH_API_URL`) so the app discovers them; the app
      publishes its own URL back into the notifications/search namespaces. Not yet
      deployed - see Bootstrap (section 11) for the manual AWS steps.
- [~] **AWS OIDC provider + scoped deploy IAM roles** - authored in
      `infra/cicd.cfn.yml` (OIDC provider + repo-scoped preview-deploy role). Not
      deployed; see Bootstrap step 9.
- [~] **CodePipeline + CodeBuild** - authored in `infra/cicd.cfn.yml` (CodeBuild
      runs `buildspec.yml`; pipeline Source -> staging -> manual approval ->
      production). **CodeDeploy canary** left as a deploy-time decision (sst deploy
      already shifts traffic) - see `infra/README.md`.
- [~] **PR preview** ephemeral stages + teardown - `preview.yml` /
      `preview-teardown.yml` (OIDC assume-role -> `sst deploy` / `sst remove`).
- [ ] **CloudWatch alarms** feeding deploy rollback (with #23B sinks, phase #31).

---

## 11. Bootstrap - manual AWS steps (one-time)

The `sst.config.ts` + `buildspec.yml` are authored but nothing is deployed. These
are the manual steps to light up a stage (do `staging` first, then `production`).
All resources live in **`eu-central-1`**.

> **Full click-by-click runbook: [`infra/AWS-SETUP.md`](infra/AWS-SETUP.md).**
> The list below is the summary; the runbook has the exact commands, the
> service-by-service order, and the shared-key pairings.

1. **AWS account + local creds.** An admin AWS profile for the first `sst deploy`
   (the pipeline later uses an assumed role instead).
2. **Decide the database** (drives `DatabaseUrl`):
   - external managed Postgres (e.g. Neon free tier) - `$0`, fastest, OR
   - AWS RDS Postgres (free tier first year) / Aurora Serverless v2 - enables the
     "RDS encryption at rest" checkbox (ROADMAP #22). Turn on storage encryption.
3. **Deploy the sibling services first** (they publish the SSM params the app
   reads). In each of `marketplace-messaging`, `marketplace-notifications`,
   `marketplace-conversation-search`: set their secrets (`sst secret set ...` -
   e.g. `INTERNAL_API_KEY`) and `sst deploy --stage staging`. This creates
   `/marketplace-*/staging/{HTTP_API_URL,SEARCH_API_URL,SNS_TOPIC_ARN,...}`.
4. **Set the app secrets** (per stage), for every `sst.Secret` in `sst.config.ts`:
   `DatabaseUrl, ClerkSecretKey, ClerkWebhookSecret, StripeSecretKey,
   StripeWebhookSecret, ChatInternalApiKey, ConversationSearchApiKey,
   NotificationsApiKey, AnthropicApiKey` -
   `npx sst secret set DatabaseUrl "<url>" --stage staging` (repeat per secret).
   The `*ApiKey` values must match the ones the siblings expect.
5. **First app deploy:** `npx sst deploy --stage staging`. This provisions the
   media bucket + Nextjs site and writes the app URL back into the
   notifications/search namespaces (callback loop).
6. **Run migrations** against the stage DB - automatic on every pipeline
   deploy via `scripts/migrate-stage.mjs` (see `buildspec.yml`). For a manual
   run: `npm run db:migrate:stage -- --stage staging`. (Do NOT use
   `sst shell -- prisma migrate deploy` - SST doesn't expose linked secrets as
   raw env vars, so that silently no-ops or hits your local DB instead.)
7. **Fix the AWS credential chain in the app** (`TODO(aws)` in `sst.config.ts`):
   the S3/SNS/SSM clients must use the default provider chain on Lambda (role temp
   creds carry a session token) rather than explicit static keys.
8. **Domain** (when ready, ROADMAP #31): map the domain in `sst.config.ts`
   (`domain:` per stage) and set `APP_URL`; this flows into canonical/hreflang/OG.
9. **CI/CD pipeline** - authored in [`infra/cicd.cfn.yml`](infra/cicd.cfn.yml)
   (see [`infra/README.md`](infra/README.md)). Create a GitHub CodeConnections
   connection, deploy the stack (`aws cloudformation deploy ... marketplace-cicd`),
   then set the `PreviewDeployRoleArn` output as the `AWS_PREVIEW_ROLE_ARN` repo
   variable so `preview.yml` can assume it. CodeDeploy canary + CloudWatch-alarm
   rollback is a deploy-time decision (see `infra/README.md`).

---

## 12. Production activation checklist (test/dev -> live)

Things that run in test/mock/sandbox mode and must be flipped for real production
traffic. Staging deliberately stays in test mode; this is what changes for prod.

| Item | Current (staging) | Action to go live |
|---|---|---|
| **Stripe Connect mock** | On the deployed Lambda `NODE_ENV=production`, so `MOCK_CONNECT` defaults to **false**. We force it on via `MOCK_STRIPE_CONNECT="true"` so seller onboarding/payouts are simulated (no real transfers). | Set `MOCK_STRIPE_CONNECT="false"` once Stripe Connect is live (needs an EU IBAN + activated account). Until then keep it `"true"` on **every** stage. |
| **Stripe keys** | Test keys. Card checkout runs in Stripe test mode. | Set live `StripeSecretKey` + `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` per stage. **COD works without Stripe**, so a COD-only launch is possible meanwhile. |
| **Stripe webhook** | Points at the staging URL (test mode signing secret). | Create a live-mode webhook at `<prod-url>/api/webhooks/stripe`, set `StripeWebhookSecret`. |
| **Clerk** | Dev instance (`pk_test_`). | Create a Clerk **production instance** (requires a domain + DNS records), set live keys + `ClerkWebhookSecret` for the prod webhook `<prod-url>/api/webhooks/clerk`. |
| **SES** | AWS account in the **sandbox** - can only email verified addresses. | Request **SES production access** so real customers receive email. |
| **AI review moderation** | `ANTHROPIC_API_KEY` unset -> reviews stay PENDING (manual moderation). | Optional: set `AnthropicApiKey` to enable auto-moderation. |
| **CORS** | `allowOrigins: ["*"]` on the messaging API + S3 bucket. | Lock to the real domain (ROADMAP #21) once the domain exists. |
| **Domain / APP_URL** | Auto CloudFront URL per stage. | Register a domain; map `domain:` in `sst.config.ts` (prod = apex, staging = subdomain); `APP_URL` follows -> canonical/hreflang/OG/sitemap. |
| **Product search** | Postgres `searchText` (in-DB, no external index). | Nothing - works out of the box, no ngrok dependency. |

---

## 13. Restoring the database

There are no dumps to restore from. The database is a Neon project, and Neon
keeps the write-ahead log for a **restore window**, so any moment inside that
window can be opened again as a branch. That is the whole backup story: nothing
else copies the data anywhere.

| | |
|---|---|
| **Restore window** | **6 hours** on the Free plan (checked 2026-12-14); paid plans allow up to 7 or 30 days. Shown in the console under Postgres database -> Backup & Restore, "Restore from history". A mistake noticed the next morning is past it. |
| **RPO** (data lost) | Seconds. Any moment inside the window can be opened. |
| **RTO** (time to fix) | Measured in the drill below. |

### Before anything else: what time is T?

T is the last moment the data was still right, a minute or so before the bad
write. To find the bad write, the audit log has it: `AuditLog` rows carry the
action, the entity id and `createdAt`.

The database clock is **UTC** and every `DateTime` column holds UTC (see
CLAUDE.md, "Prisma Studio shows the wrong clock"). The Neon console's time
picker does not: it shows the browser's zone and says so under the field
(`Europe/Belgrade, GMT+01:00`). Write T down in both, for example
`14:05 Europe/Belgrade = 13:05 UTC` in winter (GMT+01:00) and `12:05 UTC` in
summer (GMT+02:00).

The project has one branch, named `production`, and it is the database the
**staging** stage runs on. Every step below touches live staging data.

### Where things are in the Neon console

Project `marketplace`, branch `production`, left menu:

- **Postgres database -> Backup & Restore**: the "Restore from history" box.
  *Source branch* is fixed to `production`; *Point in time* is the date and time
  of T in the browser's zone. **Preview data** opens the database as it was at T
  for reading; **Restore** rewinds the whole branch to T (see "When a full reset
  is the right call" - not the default). Below it, "Create snapshot" keeps a
  manual copy to restore from later.
- **Postgres database -> SQL Editor**: runs SQL against the branch picked at the
  top of the editor.
- **Branches**: every branch, with storage and compute used. The Free plan allows
  10 branches per project.

### Default path: read the rows at T, write back only what was lost

Never reset the branch to fix a few rows. Orders, payments and sign-ups written
after T are real, and a reset throws them away.

1. **Open T for reading.** Postgres database -> Backup & Restore -> *Point in
   time* = T (browser zone) -> **Preview data**. Do not press **Restore**.
2. **Have the past generate the repair.** In the query that opens on T, select
   the lost rows as `INSERT` statements, parents first. For a deleted tag:
   ```sql
   WITH lost AS (
     SELECT "tagId" AS id FROM "TagTranslation"
     WHERE locale = 'en' AND name = '<the tag''s English name>'
   )
   SELECT 1 AS step, format(
     'INSERT INTO "Tag" (id, "createdAt", "updatedAt") VALUES (%L, %L, %L);',
     t.id, t."createdAt", t."updatedAt") AS sql
   FROM "Tag" t JOIN lost USING (id)
   UNION ALL
   SELECT 2, format(
     'INSERT INTO "TagTranslation" (id, "tagId", locale, name, slug) VALUES (%L, %L, %L, %L, %L);',
     tr.id, tr."tagId", tr.locale, tr.name, tr.slug)
   FROM "TagTranslation" tr JOIN lost ON tr."tagId" = lost.id
   ORDER BY step;
   ```
   A delete takes its cascades with it (see CLAUDE.md, "Deletes with
   dependents"), so add one `UNION ALL` block per child table that lost rows.
   Name the columns as they are NOW, not at T, if a migration ran in between.
3. **Write them back.** Postgres database -> SQL Editor, branch `production`.
   Paste the generated `sql` column between `BEGIN;` and `COMMIT;` and run it.
   Ids are kept, so links, audit entries and the URL all point at the row again.
   Inserting a `Product` or `ProductVariant` row fires the
   `*_sync_effective_price_insert` trigger, which writes a new `PricePoint` row
   itself, so do not also copy that row's `PricePoint` rows.
4. **Make the site show it.** Every read is cached with `cacheLife("max")`, which
   never expires on its own, and nothing outside the app clears it. Open the
   restored record in the admin, change one field, save, change it back and
   save again: each save invalidates its cache tags like any edit. Do not
   count on a deploy to clear it.
5. **Check it** (below), then write down the time from "noticed" to "visible
   again" - that is the RTO.

For more rows than a query result can show, create a branch at T instead
(Branches -> Create branch, data from a past point in time), `\copy` the rows out
of it and into `production` with `psql`, parents first and in one transaction,
then delete that branch.

### When a full reset is the right call

**Restore** on the Backup & Restore page rewinds `production` itself to T. Neon
keeps the pre-restore state as a backup branch, so it can be undone, but
everything written after T is gone from the live database. Use it only when the
damage is everywhere and nothing after T is worth keeping: a migration or script
that rewrote a whole table, with no orders in between. If there were orders
after T, copy them back from the backup branch with the steps above, in the
other direction, and delete the backup branch when done.

The connection strings do not change with a restore, so no `DatabaseUrl` secret
needs updating. `_prisma_migrations` is restored with the rest: a migration
applied after T runs again on the next deploy, which is right, because its
schema change is gone too.

### What a database restore does not bring back

- **Stripe.** Charges, refunds and transfers happen in Stripe and stay there. A
  restore can leave an order unpaid in the database that Stripe has charged, or
  the other way round. Compare Stripe's payments since T against `Order`
  (Stripe dashboard -> Payments, filtered by date) and fix each difference by
  hand. Webhooks delivered after T are not re-sent; Stripe can resend a given
  event from the dashboard (Developers -> Events).
- **Clerk.** Users and organization members created after T exist in Clerk but
  not in the database, and Clerk does not replay its webhooks. Re-sync them
  (Clerk dashboard -> Webhooks -> the endpoint -> resend the attempt).
- **Media.** Product images and videos live in S3, not in the database. A
  restored product row points at its S3 keys; if the objects were deleted too,
  they are gone (the bucket has no versioning).
- **The other services.** Messaging and conversation search keep their data in
  DynamoDB, outside this restore. Notifications already sent are sent.

### Cost

Nothing here is billed on the Free plan: there is no card on the account, and a
Free project that runs out of its monthly allowance is suspended, never charged.
Preview data and a restore branch run on compute, which counts against the 100
CU-hours a month (the console shows the month's total on Branches) and suspends
itself after 5 minutes idle; a drill uses a few minutes of it. A branch at T
takes no storage until something is written to it.

### Drill

A dry run of the default path on staging, with a throwaway tag. A tag carries
nothing: deleting one removes only its own rows and its links to products, and
this one has none. Never touch real staging data to practise.

1. **Create the tag.** `https://marketverseapp.com/sr/admin/tags/new`, signed in
   as a platform admin. English name `Restore drill`, Srpski `Vezba vracanja`,
   Deutsch `Wiederherstellungsprobe`, Espanol `Simulacro de restauracion`, every
   slug left automatic. **Create**. The list shows the tag.
2. **Note T.** Wait two minutes, then write down the current time in both zones
   (for example `14:05 Europe/Belgrade = 13:05 UTC`). T is this moment: the tag
   exists, nothing has happened to it yet.
3. **Lose it.** Wait another minute, then delete the tag from the list (the
   trash icon on its row, confirm in the dialog). Note the time: the RTO clock
   starts here.
4. **Confirm it is gone.** SQL Editor, branch `production`:
   ```sql
   SELECT count(*) FROM "TagTranslation" WHERE name = 'Restore drill';
   ```
   returns `0`.
5. **Read T.** Backup & Restore -> *Point in time* = T from step 2 (Belgrade
   time) -> **Preview data**. Run the query from step 2 of the default path with
   `'Restore drill'` as the name. It returns 5 rows: one `INSERT INTO "Tag"` and
   four `INSERT INTO "TagTranslation"` (en, sr, de, es). If it returns none, T
   is before step 1 or after step 3.
6. **Write it back.** SQL Editor, branch `production`: `BEGIN;`, the 5 lines,
   `COMMIT;`. Run.
7. **Verify in the database.** The query from step 4 returns `1`, and
   ```sql
   SELECT tr.locale, tr.name, tr.slug, t."createdAt"
   FROM "TagTranslation" tr JOIN "Tag" t ON t.id = tr."tagId"
   WHERE tr."tagId" = (SELECT "tagId" FROM "TagTranslation" WHERE name = 'Restore drill')
   ORDER BY tr.locale;
   ```
   returns the four names with the ORIGINAL `createdAt` from step 1, not now.
8. **Verify in the app.** The tag list may still not show it: that is the cache,
   and the point of step 4 of the default path. Open
   `/sr/admin/tags/<id>/edit` (the id from step 7), change the Srpski name to
   `Vezba vracanja 2`, save, change it back, save. The list now shows the tag
   with all four names. Stop the RTO clock.
9. **Clean up.** Delete the tag again from the list, the normal way. The audit
   log keeps `tag.created`, `tag.deleted`, two `tag.updated` and a second
   `tag.deleted` - the honest history of the drill.
10. **Log it** in the table below.

| Date | Restore window | Rows | RTO | Notes |
|---|---|---|---|---|
| - | - | - | - | not yet run |
