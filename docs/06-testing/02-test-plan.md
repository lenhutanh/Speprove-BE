# Test Plan

What is tested, at which level, by which test, and what must be added. The user stories and acceptance criteria (AC) are in [the requirements](../01-introduction/02-requirements.md); the way tests are written is in [the testing strategy](./01-testing-strategy.md).

## 1. Objectives

1.1. Every acceptance criterion has at least one automated test or a written manual check.
1.2. The flows that move money, scores or access (credit, payment, authentication, permissions, scoring) have negative and edge cases, not only the success path.
1.3. A regression is caught before merge: CI runs the whole suite on every pull request.

## 2. Levels and Tools

| Level | Repository and folder | Tool | Scope |
| :--- | :--- | :--- | :--- |
| Unit | next to the file it tests in `speprove-be/src` | Vitest | Pure logic and small classes with fakes |
| Integration | `speprove-be/tests/integration/<module>` | Vitest, supertest, in-memory MongoDB replica set | The Express app or a module's service with the real DI container; cache, rate limiter, queues and providers faked |
| Deployed API | `speprove-testing/automation/api` | Playwright API tests | Register, login, attempt, file and practice against a running system |
| End to end | `speprove-testing/automation/e2e` | Playwright with page objects | Register, login and practice in a browser |
| Load | later, `speprove-be/tests/load` | k6 | Concurrent scoring and payment webhooks against the API of a deployed system |

2.1. A criterion is proved at the lowest level that can prove it. A browser test is used only for what a lower level cannot show.

## 3. Entry and Exit Criteria

| | Criteria |
| :--- | :--- |
| Entry (start testing a change) | The change builds, lints, and its acceptance criteria are written |
| Exit (merge) | `pnpm lint`, `pnpm build` and `pnpm test` pass in CI; the change has tests for its criteria; no open defect of severity critical or blocker is introduced |
| Release to staging | The merged `main` is green and the deploy health check passes |

## 4. Traceability

`Existing` is a test that exists today. `To add` is the test that closes the gap; its folder is `speprove-be/tests/integration/<module>` unless stated.

| User story | Existing | To add | Priority |
| :--- | :--- | :--- | :--- |
| US-01 Register | Playwright register spec (`speprove-testing`); `tests/integration/auth/security.test.ts` (right OTP, session, free credits) | `auth-register.test.ts`: existing email 409, OTP right, wrong, expired, free credits and credit log (AC-01.1 to 01.5) | High |
| US-02 Sign in | `tests/integration/auth/login.test.ts` (3 cases) | `auth-session.test.ts`: locked account, refresh rotation, token reuse revokes the session, logout (AC-02.4 to 02.7); the limiter is tested with the real limiter and a fake Redis | High |
| US-03 Google sign-in | none | `auth-google.test.ts` with a fake Google service: bad state, unverified email, first sign-in creates the account | Medium |
| US-04 Password | none | `auth-password.test.ts`: forgot and reset flow, change password | Medium |
| US-05 Browse | none | `content.test.ts`: list, filter, search, 404 | Medium |
| US-06 Question audio | `src/modules/tts/tts.service.test.ts`, `src/modules/tts/adapters/edge-tts.provider.test.ts`, `tests/integration/tts/generated-audio.test.ts` (fake provider: generated once, reused, race, lazy voice samples, SYS_004 and open circuit) | none | Low |
| US-07 Practice | `tests/integration/practice/scoring-flow.test.ts` (stages, pinned bands, no-words path, retries), `tests/integration/practice/failure-and-refund.test.ts` (final failure with immediate refund, rollback, parallel failures, no score after failure, idempotent submit, reconciler), `src/modules/assessment/pipeline/*.test.ts`, `tests/integration/billing/balance.test.ts`, `tests/integration/billing/wallet.test.ts`, `tests/integration/billing/callers.test.ts` (charge, refund once, parallel) | `practice-attempt.test.ts`: charge, insufficient balance, stage progression with fake providers, retry, refund once, submit twice | **Critical** |
| US-08 Mock test | `src/modules/practice/mock-test/mock-test.service.test.ts` (current question audio, TTS failure degrades to null) | `tests/integration/practice/mock-test-flow.test.ts`: snapshot items, charge once, answer order, band and notification once, stop at the first failed answer, whole-test refund once, late results and late answers, reconciler | **Critical** |
| US-09 Result | none | `attempt-result.test.ts`: scores returned, another user's attempt refused, word audio owner only | High |
| US-10 Share and leaderboard | none | `attempt-share.test.ts`: owner only, `DONE` only, leaderboard limited to public `DONE` attempts | Medium |
| US-11 Profile | none | `account-profile.test.ts`: allowed fields only; upload rules in `file-upload.test.ts` | Medium |
| US-12 Credit history | none | `credit-log.test.ts`: own rows only, balance arithmetic of each row | High |
| US-13 Payment | `tests/integration/billing/payment.test.ts`, `tests/integration/billing/payment-settle.test.ts`, `tests/integration/billing/reconcile.test.ts`, `tests/integration/billing/package.test.ts`, `src/modules/billing/payment/adapters/payos.provider.test.ts` | End-to-end payment on the PayOS sandbox (`speprove-testing`) | **Critical** |
| US-14 Voice rooms | none | `voice-room.test.ts`: list, create, join, PIN, host-only actions with a fake LiveKit | Medium |
| US-15 Administration | `tests/integration/main/http-basics.test.ts` (403 without permission); voice catalog: `tests/integration/content/voice.test.ts` (admin flow, `401`/`403`/own permission/super admin on every voice admin route, learner fallback to the default voice, one query per resolution), `src/modules/content/voice/voice.service.test.ts`, `voice.validation.test.ts` (model and Zod give the same verdict), `voice.mapper.test.ts` | `permissions.test.ts`: walks every route of the [endpoint index](../08-integration-contracts/03-endpoint-index.md) and checks `403` without the listed permission and `401` without a token | **Critical** |
| US-16 Operation | `tests/integration/main/http-basics.test.ts`, `src/core/lifecycle/shutdown.test.ts`, `tests/integration/persistence/mongodb.config.test.ts`, `src/core/logging/sanitize.test.ts` | none | Done |

4.1. **Critical** rows are done first: they protect money, scores and access.
4.2. The route-walking test in `permissions.test.ts` reads the route list from the Express router, so a new route without a check fails the test.
4.3. The `speprove-testing` specs run against a deployed environment and supplement, not replace, the backend tests.

## 5. Test Data

5.1. Each test creates the accounts, groups and payments it needs (see `createAccount` in `tests/integration/billing/billing.fixtures.ts`) and does not depend on another test.
5.2. Third-party providers (Groq, Azure, PayOS, Brevo, object storage, LiveKit, Google) are faked behind their interfaces. No test calls a real provider.
5.3. The seed script is never run by a test.

## 6. Coverage

6.1. Target: line coverage of the core modules (credit, payment, authentication, scoring) of at least 50 percent, 70 percent as a stretch. CI publishes the report.
6.2. Measured on 2026-11-26: 22.03 percent of the lines of `src/`, about 20.4 percent for the core modules (payment 51.2, credit-log 51.4, auth 23.4, account 38.7, attempt 8.6, speaking-session 11.8). The detail is in [the baseline](../plan/baseline-2026-11-22.md).

## 7. Defects

7.1. A defect is a GitHub issue with a severity label: `critical` (money, data loss or security), `major` (a feature does not work), `minor` (cosmetic or workaround exists).
7.2. Life cycle: opened, confirmed with steps to reproduce, fixed in a pull request that links the issue, verified by a regression test that fails before the fix, closed.
7.3. A fixed defect always leaves a test behind ([testing strategy](./01-testing-strategy.md), section 1.3).
7.4. Known defects that are not fixed yet are listed in the [technical debt register](../plan/technical-debt.md).

## 8. Reporting

8.1. CI reports pass or fail and the coverage number on every pull request.
8.2. At the end of a phase the number of acceptance criteria with a test is recounted from [the requirements](../01-introduction/02-requirements.md), section 5.
