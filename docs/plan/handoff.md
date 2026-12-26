# Handoff (2026-11-26)

## 1. Purpose

State of the work for whoever continues it, for example on another machine or in a new Claude Code session. The earlier chat history and the memory of the assistant are not available there: this file, [backlog.md](./backlog.md) and the specs are the source of truth. Delete this file when the branches below are merged.

## 2. Read in This Order

2.1. `AGENTS.md` (commands, architecture, modularity rules, workflow).
2.2. [backlog.md](./backlog.md): the progress board (order and status of every ticket).
2.3. This file: the state of the branches, what waits for the owner, the next step.
2.4. The spec of the current ticket (`tasks.md` first): [specs/core-persistence](../specs/core-persistence/) until it is merged, then the next row of the board.
2.5. [docs-update-guidelines.md](../docs-update-guidelines.md) before writing any document.

## 3. Working Agreement with the Owner

3.1. **Ask before changing.** Show the brief (what changes, in which files, how it is checked) and wait for an explicit "duyệt" or "làm đi". A question, a comment or an ambiguous reply is not approval. Reading, `grep`, `tsc --noEmit` and running tests are fine before approval; edits, commits, installs and branch switches are not.
3.2. **Spec-driven.** A feature or a change with design decisions has a spec (`requirements.md`, `design.md`, `tasks.md`) approved before code; small and mechanical tickets have a task list with acceptance criteria approved in chat. Write the test first and see it fail, then the fix.
3.3. **One decision at a time.** The owner gets lost when many threads are open. Keep answers short and finish one ticket before the next.
3.4. **Commits stay local.** The owner pushes and opens the pull requests. Do not rewrite history (no rebase, no amend) without asking; prefer a new commit or a merge. Do not use `--no-verify`.
3.5. **Only what is needed.** No over-engineering, no document written before its ticket, no redundant comments (only comments that explain a non-obvious reason), no unrelated reformatting.
3.6. **Never read `.env`, never run `pnpm db:seed`** (it deletes data in whatever database `.env` points to), never touch the cloud databases or run a delete command whose target you have not inspected.
3.7. **Language.** Documents and specs in English; chat with the owner in Vietnamese. Commits follow Conventional Commits with a scope and carry no attribution trailer (the owner's rule: no `Co-Authored-By` or `Generated with` line in a commit or a pull request).
3.8. **Docs follow code.** A statement is corrected by the pull request that makes it wrong, and every new document is registered in `layout-and-index.md`.

## 4. State of the Repositories

**Update of 2026-12-27 (both repositories):** `feat/path-rules` sits on top of `feat/path-reminders`, local only. It holds the simpler rules of the learning path (part 7 of the [tasks](../specs/learning-path-v2/tasks.md), section 10 of the [design](../specs/learning-path-v2/design.md)): the size of a stage by formula, reviews by spaced repetition inside the stage, a required Mini test, and a milestone test that only the score of a stage opens. No data has to be migrated. Release it together with `feat/path-stages`, `feat/path-tests` and `feat/path-goal`, backend and frontend at the same time.

**Update of 2026-12-25 (both repositories):** the branches of the notes below are merged. Version 2 of the learning path ([spec](../specs/learning-path-v2/)) is done in six local branches that sit on top of each other, with the same names in both repositories and not pushed: `feat/path-themes`, `feat/path-stages`, `feat/path-tests`, `feat/path-goal`, `feat/path-extras`, `feat/path-reminders`. The first one can go live alone. The next three are released together, backend and frontend at the same time: the old pages cannot show a review or a Mini test, `PUT /learning-path/task/:id/complete` is gone, and a mock test has the new status `RETRY`. A path is converted when its learner opens it and cannot be converted back, so `learning_paths` and `learning_weeks` need a backup first. The release steps of the owner are in section 16 of the [tasks](../specs/learning-path-v2/tasks.md); the small decisions of the work are in the notes of each part in the [design](../specs/learning-path-v2/design.md).

**Third update of 2026-12-24 (both repositories):** `feat/staff-notification` sits on top of `feat/admin-finance` in both repositories, local only: real notifications for staff (module `staff-alert`), corrected learner notifications, the icons of the sidebars and the guard of the guest pages. Merge the backend first. No data has to be migrated.

**Second update of 2026-12-24 (both repositories):** the learner branches below are merged. The redesign of the admin pages is done in local branches that sit on top of each other, not pushed. Order in the frontend: `fix/workspace-landing`, `feat/admin-shell`, `feat/admin-content`, `feat/admin-people`, `feat/admin-finance`; in the backend: `feat/admin-content`, `feat/admin-finance`. Merge and deploy the backend first: the pages for a published set and the average band of the mock tests need it. The shared parts and rules of the admin pages are in `docs/04-ui-and-design-system/01-components-and-shadcn.md` of the frontend, section 4.

**Update of 2026-12-24 (both repositories):** the learning path and the new learner screens are done in local branches that sit on top of each other. Open and merge the pull requests in this order: `feat/learning-path`, `feat/learner-shell` (FE only), `feat/learning-path-core`, `feat/learning-path-milestones`, `feat/practice-redesign`, `feat/mock-test-redesign`, `feat/voice-room-redesign`, `feat/account-redesign`, `feat/public-pages-redesign` (FE only). The two halves of `feat/learning-path` and of `feat/voice-room-redesign` must be deployed together. The decisions made during the work are in section 13 of the [learning-path tasks](../specs/learning-path/tasks.md) and section 9 of the [learner-redesign tasks](../specs/learner-redesign/tasks.md); the admin screens are not redesigned yet.

**Update of 2026-12-13 (backend):** `feat/voice-catalog` is based on `main` (with `refactor/tts`, pull request #84) and is not committed yet. Spec: [content-voice](../specs/content-voice/) (tasks 1 to 26 and 28 done; 28 amends it: voice lists carry no sample URL and a sample is served on play, for a voice on or off). `pnpm test` passes (63 files, 1 skipped) and `pnpm build` passes; `tsc` reports one error that is already on `main` (`payos.provider.test.ts`), and `pnpm check` fails on about 60 files outside the branch that `main` already fails. Task 26 done on 2026-12-13: the conversion script ran on the `speprove` database (Atlas), 2 voices converted, and only the `Voice` indexes were synced. The full `pnpm db:sync-indexes` was not run: it also changes the indexes of other collections (`generatedaudios` included, see 8.6). Open: the owner's manual check (task 27), the commit, and the frontend: its spec is `speprove-fe/docs/specs/content-voice/`; it is implemented and uncommitted on the FE branch `feat/voice-catalog`, waiting for the owner's browser check (FE task 8). Backend and frontend merge together. Decided not to do now: a separate `errorCode` for the two default-voice refusals (`OPERATION_NOT_ALLOWED` instead of `BAD_REQUEST`) and field `errors` on the duplicate and not-offered refusals. On a disk with little free space the integration tests fail with `available disk space ... less than required minimum`: each in-memory MongoDB needs 500 MB free in the temporary folder, so run `TMPDIR=<folder on a larger disk> pnpm test`.

**Update of 2026-12-07 (backend):** `refactor/core-persistence` is based on `main` (merge of pull request #67) and holds four local commits: spec, tests and harness, runner and id shape, base schema and lists. Its scope was cut on 2026-12-07; what moved is in row 11b of the board. The next step is the owner's review of its numbers (T5.1 of its tasks), then `refactor/billing` is brought onto it.

**Update of 2026-11-28 (backend):** `origin/main` contains the CI, quality-gate and Dependabot work (pull requests up to #65). `refactor/module-layout` (3 commits on `origin/main`) and `refactor/billing` (the same commits plus the billing spec) are local and not pushed. The owner has checked startup, shutdown, `/health`, `/ready`, login and one socket connection with the ticket; one practice is not checked yet. The table below is the state of 2026-11-26 and is older than this note.

State checked on 2026-11-26. In the backend the four branches of section 4.1 are pushed to `origin`, but **no pull request is open and nothing is merged**; `docs/reference-docs` exists only locally. In the frontend `chore/upgrade-deps` is pushed and `docs/project-docs` is local only. `main` of the local clones is behind `origin/main` (BE by 2 commits, FE by 3): run `git fetch` first.

### 4.1. Backend (`speprove-be`)

| Branch | Based on | Commits | Content |
| :--- | :--- | :--- | :--- |
| `chore/upgrade-deps` | `origin/main` | 2 | Dependency vulnerabilities, Node 24, Docker port, `.env.example` |
| `docs/project-docs` | `chore/upgrade-deps` | 10 | Documentation layout and rules, `AGENTS.md`, `CLAUDE.md`, the specs, this handoff, the board |
| `feat/app-foundation` | `docs/project-docs` | 8 | `feat(app): add createApp` (runtime foundation), `test: add vitest` (tests and CI), then fixes: health behind helmet, Redis log context, LiveKit timeout, shutdown (extracted, then fixed), Docker port |
| `chore/remove-dead-code` | `feat/app-foundation` | 6 | Unused code, `redis`, event bus, Swagger, commented-out code |
| `docs/reference-docs` | `chore/remove-dead-code` | local only | Reference documents (coding standards, layers and modules, API conventions, error codes, testing, requirements, NFRs, diagrams, endpoint index, test plan, technical debt, CI/CD, setup, configuration, security, authentication, persistence, validation, queues, data dictionary); `AGENTS.md` table of documents; decisions in the refactor design (voice in `content`, `WalletService` before `wallets`, sub-folders per entity) |

4.1.1. The first four branches form **one straight line**, and `docs/reference-docs` sits on top of the last one, in this order: each contains all the commits of the previous ones, so `chore/remove-dead-code` contains everything. The history was made linear with a rebase on 2026-11-25; the tips before it are kept as `backup/linear-feat-app-foundation`, `backup/linear-remove-dead-code` and `backup/linear-docs-project-docs`. `feat/app-foundation` therefore has `AGENTS.md` and the documentation tasks of its spec can be done there.
4.1.2. Old local branches kept as reference or backup: `feature/friend`, `feature/chat`, `feature/call` (single commits from July, no frontend), `feature/refactor-prisma`, `backup/app-foundation-before-squash`, `backup/wip-chat-friend`, `anh_dev`, `dev`, `list`, `ls`.
4.1.3. The commits are named in the documents by their subject, not by their hash, because the hashes of the rebased branches change.

### 4.2. Frontend (`speprove-fe`)

| Branch | Based on | Commits | Content |
| :--- | :--- | :--- | :--- |
| `chore/upgrade-deps` | `origin/main` | 2 | Dependency vulnerabilities, Next.js 16.4.6, Node 24; lint reports no longer tracked |
| `docs/project-docs` | `chore/upgrade-deps` | 2 | `CLAUDE.md`, docs index and overview, relative UI guidelines link |

4.2.1. The two frontend branches also form a straight line (rebased on 2026-11-25; the previous tip of the docs branch is kept as `backup/linear-docs-project-docs`).
4.2.2. Uncommitted: `src/messages/vi.d.json.ts` (474 lines changed, generated by next-intl, not understood yet; do not commit it blindly).
4.2.3. On the Windows machine the frontend folder holds an NTFS entry whose name is the absolute Windows path of the frontend folder itself (with real backslashes and a colon). **Never delete it by that name: the path resolves to the repository itself.** It breaks `pnpm lint` (ESLint ENOENT), hangs `next build` and makes VS Code's `rg` spin. It is not in git and disappears with a fresh clone.

### 4.3. Push Order

4.3.1. In each repository push the branches of the line: `chore/upgrade-deps`, then `docs/project-docs`, then (BE only) `feat/app-foundation`, then `chore/remove-dead-code`, then `docs/reference-docs`.
4.3.2. Open one pull request per branch, **chained**: the base of each pull request is the previous branch of the line (the first one targets `main`), so that it shows only its own commits. Merge from the bottom with merge commits, not squash: a squash gives the following branches different commits and they would show duplicates. After the first merge GitHub moves the base of the next pull request to `main`.
4.3.3. The last branch is the complete state: test it once there (`pnpm test`, `pnpm lint`, `pnpm build`, then the manual checks of section 6) before merging anything.

## 5. Verified Numbers (BE, branch `chore/remove-dead-code`, 2026-11-25)

| Check | Result |
| :--- | :--- |
| `pnpm test` | 26 of 26 pass in 8 files (the `mongo-ping` test is flaky under parallel load) |
| `pnpm lint` | 0 errors, 211 warnings |
| `pnpm build` | exit code 0 |
| `tsc --noEmit --noUnusedLocals --noUnusedParameters` | 0 errors (19 before) |
| `pnpm audit --audit-level=high` | no high or critical; 1 moderate |
| FE `pnpm audit`, `pnpm type-check` | 0 vulnerabilities, 0 errors |
| Manual, owner, cloud Mongo and Redis | `/health` and `/ready` answer 200 with the helmet headers; `SIGINT` exits with code 0 |

Not verified: FE `pnpm build` and `pnpm lint` (blocked by the stray folder), the Docker image build, the CI workflow on GitHub (never run), the app running with the upgraded dependencies.

## 6. Waiting for the Owner

### 6.1. Manual Checks

6.1.1. Shutdown with a connected client (`app-foundation` task 3c.6): `pnpm build`, `node dist/index.js`, connect a Socket.io client (open the frontend), Ctrl+C; it finishes in about one second and `$LASTEXITCODE` is `0`.
6.1.2. `chore/remove-dead-code`: start the app, `/health` answers 200, log in, make one practice attempt.

### 6.2. Decisions

6.2.1. `app-foundation` task 11 (stop Redis, `/ready` answers 503): proposed to drop, the cloud Redis cannot be stopped and an automated test covers it.
6.2.2. `/health` and `/ready` are open in production, and `/ready` shows the state of Mongo and Redis and pings them on every call. Options: keep, rate limit `/ready`, or restrict it at the proxy (decided in the CI/CD ticket).
6.2.3. The unused `AUTHOR` setting in `env.config.ts` (it only served Swagger).
6.2.4. Date of the defense (not given; the backlog assumed 2 to 3 weeks from 2026-11-22).
6.2.5. Decided 2026-11-26: a `WalletService` over `account.balance` now; the `wallets` collection later, when `billing` gets its own database (refactor design, section 4.3).

## 7. Next Step

7.1. Order of work agreed on 2026-11-26. **Refactor is a must, not optional.** If time runs out, cut friend, chat, call and the scope of scoring v2 first.
7.2. Settle the open branches: reinstall `node_modules` on Linux (`pnpm install --frozen-lockfile`), run `pnpm test`, `pnpm build`, `pnpm lint` and record the numbers; the owner runs the manual checks of 6.1, opens the chained pull requests and merges from the bottom.
7.3. Gates and safety net: measure the baseline (duplication, lint, tests, coverage); CI quality gates (coverage, frontend CI, Dependabot, static analysis, image scan); staging with automatic deploy, health check and rollback (`ci-cd-staging`; ask the owner where staging runs, which registry, which secrets and which trigger, then write its spec).
7.4. Refactor, one ticket per step, each leaving the system working. `module-layout` is done locally on one branch, `refactor/module-layout`, in three commits (only moves, renames and imports; see its [tasks](../specs/module-layout/tasks.md)); open: push, one pull request, CI, the owner's manual check of one practice, merge; the next tickets are the modules, bottom of the dependency graph first, starting with `billing`, each with its `public.ts`: then `file`, `notification`, `tts`, `account`, `auth`, `content`, `assessment`, `practice`, `voice-room`, then conventions, cache and metrics. The ten modules and the order are in the [refactor design](../specs/architecture-refactor/design.md). Tests are written inside each ticket: tests of the current behavior first, then the change, then tests of any intended change of behavior.
7.4.1. `refactor/practice-assessment` (row 14): the backend is done locally on its branch (new `assessment` module, one `Attempt` model with a question snapshot, `MockTest` rename, classified failures, final failures refunded in the same transaction (no re-score), early stop of a mock test, reconciler, notifier and two persistent notifications; spec in [practice-assessment](../specs/practice-assessment/)). Left: the frontend (tasks 47 to 52; send the file list to the owner first), the final verification, and the owner's manual check after `pnpm db:seed` and a flush of the BullMQ keys of the Redis prefix (the assistant never runs these). Run `pnpm db:sync-indexes`, because the `Attempt` and `MockTest` indexes changed.
7.5. Fixes that ride with the refactor: webhook and HTTP errors, route permissions, a single credit path, a scoring retry policy (retry only transient errors), safe upload and enqueue, a reconciler for refunds. They are listed with their impact in the [technical debt register](./technical-debt.md).
7.6. Last: edge cases of the demo path, a k6 load test on staging with fake providers, then scoring pipeline v2 (its design is rewritten first), then friend, chat, call.
7.7. The owner handles, in parallel: the product commitment, the AI usage log, the survey, and recruiting people for user testing.

## 8. Known Leftovers

8.1. The three outdated statements of `AGENTS.md` (no test runner, the event bus, Swagger) are corrected in `docs/reference-docs`; they stay wrong on the branches below it until that branch is merged.
8.2. The routes of `account`, `forecast` and `group` have `hasPermission` checks commented out (finding F13); they are handled by `fix/route-permissions` and the `account-auth` refactor.
8.3. The payment webhook returns 200 for every error, including a bad signature (finding F2); handled by `fix/webhook-and-http-errors` and the `billing` refactor.
8.4. `ROLE=worker` (a separate worker process) is blocked: `SocketService.emit` does nothing without the in-process Socket.io server.
8.5. The scoring pipeline design (`specs/scoring-pipeline-v2/design.md`) still describes a trained model; the decision of 2026-11-20 is that an LLM scores each criterion from measured evidence, with no training.
8.6. After `refactor/tts` is deployed, run `pnpm db:sync-indexes` on each database: the `generatedaudios` indexes changed (unique `cacheKey` only). Old rows use an older key and are never hit; they need no migration.

## 9. Setting Up on Linux

9.1. Do not copy the folders or `node_modules` from Windows (native packages differ, and the frontend folder holds the stray entry). Push the branches and `git clone` both repositories into the Linux filesystem.
9.2. Node 24 (`.nvmrc`). Backend pnpm `10.26.2` (`packageManager`); the frontend has no `packageManager` field and was installed here with pnpm 12, so use the version that matches its `pnpm-lock.yaml`.
9.3. In each repository: `pnpm install --frozen-lockfile`.
9.4. Create `.env` by hand from `.env.example` (never commit it); the owner's development setup uses cloud MongoDB and Redis.
9.5. The first `pnpm test` downloads a MongoDB binary of about 780 MB (set `MONGOMS_DOWNLOAD_DIR` if the disk is small); later runs reuse it.
9.6. `gh auth login` to open pull requests. Keep `core.autocrlf` as `false`.
9.7. Use relative paths in commands and documents. A Windows absolute path written from Linux creates a folder with backslashes in its name (the likely origin of the stray entry).
9.8. Docker is needed only to build the images; the CI workflow (`.github/workflows/ci.yml` on `feat/app-foundation`) has never run.
