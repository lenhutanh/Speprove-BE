# Testing Strategy

How `speprove-be` is tested, what a change must add, and how a test traces back to a requirement. The end-to-end and API tests that run against a deployed system live in the separate `speprove-testing` repository.

## 1. Principles

1.1. **Test the behavior a client sees.** An API test sends an HTTP request to the real app and checks the status, the `errorCode` and the stored data. It survives a rename, a split or a move, which is why most tests are of this kind.
1.2. **Write the test first.** Add the test, see it fail for the right reason, change the code, see it pass. A test that never failed proves nothing.
1.3. **A bug fix starts with a test that reproduces the bug.** It stays as the regression test.
1.4. **A refactor starts with tests of the current behavior** of the code it touches, so the change can be shown not to alter it.
1.5. **Cover the negative and the edge case**, not only the happy path: missing permission, another user's resource, duplicate request, concurrent request, empty list, expired or already-processed state.
1.6. **Tests never reach a real database or a third-party service.** `vitest.config.mts` sets a throw-away environment and does not read `.env`.

## 2. Layers

| Layer | Folder | What it checks | Speed |
| :--- | :--- | :--- | :--- |
| Unit | next to the file it tests in `src` (`x.ts` and `x.test.ts`) | One function or class with its collaborators faked (shutdown sequence, Redis factory, LiveKit timeout, log sanitizing) | Milliseconds |
| Integration | `tests/integration/<module>/` | One module with its real database: the Express app through `supertest`, or the service when the behavior has no route (a service another module calls, a job), on an in-memory MongoDB replica set: status, error code, stored data, transactions | Seconds |
| Integration of the shared data layer | `tests/integration/persistence/` | The code of `src/core/persistence` and `src/config/mongodb.config.ts` against the same in-memory MongoDB, without HTTP | Seconds |
| Benchmark | `tests/benchmark/` | Query counts, query plans and timings of the main screens on the in-memory MongoDB; skipped unless `PERF_REPORT` names the report file (`PERF_REPORT=<path> pnpm test:benchmark`). It measures, it does not load the system | Seconds |
| End to end and API on a deployed system | `speprove-testing` (Playwright) | Whole flows in a browser through FE, BE and database, and the public API: register, login, practice, upload | Minutes |
| Load | later, `tests/load/` | k6 scripts that send many concurrent requests to the API of a deployed system (staging), not through a browser: the scoring flow and payment webhooks | Minutes |

Nothing in this repository is an end to end test: the integration tests build the app in memory with faked queues and providers. Load tests live with the API they load, so a change of a route changes its script in the same pull request; they need a deployed system and run with k6, not Vitest (their files end in `.load.js`, which the Vitest projects do not match).

## 3. Harness

3.1. Runner: Vitest with SWC (the decorator metadata that `tsyringe` needs). The alias `~` points to `src`.
3.1.1. `vitest.config.mts` declares one project per folder: `unit` runs `src/**/*.test.ts` without MongoDB; `integration` runs `tests/integration/**/*.test.ts` and `benchmark` runs `tests/benchmark/**/*.test.ts`, both after downloading the MongoDB binary once (`tests/support/global-setup.ts`). All load `reflect-metadata` (`setupFiles`), which the `tsyringe` container needs.
3.1.2. `tsconfig.build.json` leaves `*.test.ts` out of `pnpm build`, so no test reaches `dist/` or the image. Coverage leaves them out too.
3.2. `tests/support/mongo.ts` starts, resets and stops an in-memory MongoDB replica set (transactions need a replica set).
3.3. `tests/support/test-container.ts` (`setupTestContainer`) builds the real DI container and replaces what must not be real: the cache (`MemoryCache`), the rate limiter (allows all) and the queue factory (jobs are accepted and dropped).
3.4. `tests/support/tokens.ts` signs test access tokens for a user with chosen permissions.
3.5. The first `pnpm test` downloads a MongoDB binary of several hundred megabytes; later runs reuse it. Set `MONGOMS_DOWNLOAD_DIR` to choose where it goes.

## 4. Writing a Test

4.1. Where a test goes and what it is named:
4.1.1. A unit test sits next to the one file it tests and takes its name: `s3-storage.provider.ts` and `s3-storage.provider.test.ts`. It tests that file only; two files get two test files. A middleware tested through a small Express app built in the test is still a unit test, because it needs no database. When a unit test grows too long, the file it tests is usually too large.
4.1.2. An integration test lives in the folder of its module, `tests/integration/<module>/`, and is named after the flow it checks, not after a source file, because one flow crosses the route, the service and the repository: `tests/integration/file/upload.test.ts`, `tests/integration/billing/payment-settle.test.ts`. A test of the whole app (`createApp`: probes, headers, the route list, response shapes) goes in `tests/integration/main/`.
4.1.3. Split an integration file by flow when its groups need different setups or it grows past a few hundred lines. Data builders shared by the files of one module go in `tests/integration/<module>/<name>.fixtures.ts`; builders shared by several modules go in `tests/support/`.
4.1.4. A test of the shared data layer goes in `tests/integration/persistence/` and takes the name of the file it tests, as a unit test does: `base.repository.test.ts`, `base.schema.test.ts`, `list.test.ts`, `transaction-runner.service.test.ts`, `mongodb.config.test.ts`. It stays out of `src` because it needs MongoDB and uses models of modules, which `src/core` must not import. Its test-only model is `list-item.fixtures.ts`.
4.1.5. `tests/` holds only folders, each a Vitest project or its harness: `integration/`, `benchmark/`, `load/` (later) and `support/`. `support/` is the harness that every kind of test shares and holds no test: the in-memory MongoDB, the test container, the access tokens and the global setup of the Vitest config.
4.1.6. The layering rules of ESLint for Mongoose imports do not apply to test files; the module boundaries of `pnpm deps` do.
4.2. Name each case as a sentence about behavior: `returns 401 when the token is missing`.
4.3. Build only the data the case needs. Do not depend on the order of tests or on a shared record.
4.4. Assert the status and the `errorCode` of an error, not the message text.
4.5. A concurrency case runs the operation in parallel (`Promise.all`) and checks the invariant afterwards (balance never negative, one ledger row per charge).
4.6. Third-party providers are faked behind their interface. A fake is registered once per file because singletons keep their first dependency.
4.7. A defect found before its fix is proved by a test written with `it.fails`: it passes while the defect is there, and the fixing commit changes it to `it`. Run it once as a plain `it` to check that it fails for the reason of the defect, not for a typo. The spec, not the test name, says which defect it proves.
4.8. Exception to 4.3 and 4.4: a characterization snapshot (`tests/integration/main/response-shape.test.ts`) records whole answers, the message included, from one shared data set that its cases only read. Its purpose is to show that a refactor changes no answer; a change of a snapshot is reviewed, never accepted with `-u` alone.

## 5. What Must Be Tested

| Area | Must have |
| :--- | :--- |
| Credit and payment | Parallel charge, double refund, balance never negative, webhook with bad signature, wrong amount, duplicate and non-pending payment |
| Authentication | Login, wrong password, locked or unverified account, refresh, token reuse, OTP expiry and lockout |
| Authorization | Every route that needs a permission answers `403` without it; another user's resource answers the agreed status |
| Scoring | Band aggregation including half-band rounding; a failed stage refunds once |
| A new endpoint | A success case, a validation failure, an unauthorized case and a forbidden case |

## 6. Traceability

6.1. Every acceptance criterion in a spec (`AC1`, `AC2`, ...) names the test that proves it in the **Evidence** column of `tasks.md` (for example `test: tests/integration/billing/balance.test.ts`). A criterion proved only by reading code says `code`; one with no proof says `none`.
6.2. The title of a test starts with the criteria it proves, for example `[AC9, AC12] mock refund: ...`, so `grep -rn "\[AC12" src tests` and `pnpm vitest run -t "AC12"` find the tests of one criterion. A test of a module that follows this rule (`billing`) without a tag is not accepted. The spec keeps the table of criteria and test files.
6.3. Defects are tracked as GitHub issues with a severity label. A fixed defect links the commit and the regression test.

## 7. Coverage

7.1. Coverage is measured on the core modules (credit, payment, auth, scoring) and reported by CI. The targets and the current number are in [the baseline](../plan/baseline-2026-11-22.md).
7.2. Coverage finds untested code; it is not a goal by itself. A test written only to raise the number is not accepted.

## 8. Running

```bash
pnpm test              # all tests once
pnpm test:unit         # the unit tests in src, without MongoDB (seconds)
pnpm test:integration  # the tests in tests/integration, with the in-memory MongoDB
PERF_REPORT=<path> pnpm test:benchmark  # query counts and plans of the main screens, written to <path>
pnpm test:watch        # re-run on change
pnpm test:coverage     # tests plus a coverage report in coverage/ (git ignores it)
pnpm test -- tests/integration/billing/balance.test.ts   # one file
```

8.1. A flaky test is a defect: find the cause. A test that fails only under load (the `pingDB` test did) is isolated, not retried until green.
8.2. The CI workflow (`.github/workflows/ci.yml`) runs lint, build, test, dependency audit and secret scan on every pull request.
