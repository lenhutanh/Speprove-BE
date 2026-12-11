# Billing: Tasks (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md) (AC1 to AC19). Design: [design.md](./design.md).
> Status: **Backend implemented** in four local commits; the frontend commit and the owner checks (M1 to M8) are open.
> Evidence column: **test** means an automated test covers it; **code** means it is proved by running a command; **owner** means the owner checks it by hand.
> Four commits, in this order: spec; tests of the current behavior; structure and dependencies (the tests of commit 2 stay green); behavior changes with their documents. Behavior changes are written test first inside commit 4.

---

## Commit 1: Spec

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 1 | Commit `requirements.md`, `design.md`, `tasks.md`, the note on the error catalog in `backlog.md` and the line of `layout-and-index.md` | | code |

## Commit 2: Tests of the Current Behavior

These tests pass on the code of `main`. A test that records a defect is marked **changes in commit 4** and is rewritten there, test first.

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 2 | A fake payment provider (registered in the container, a payload that changes per test) and the helpers `tests/integration/billing/billing.fixtures.ts` | | test |
| [x] | 3 | `POST /payment`: new payment, a reused pending payment, unknown package `404`, inactive package `400`, invalid `packageId` `422`; `GET /payment/:id`: owner, foreign `403` and missing `404` (**changes in commit 4**), the raw document shape (**changes**) | AC5, AC6 | test |
| [x] | 4 | Webhook through the route: success credits once; bad signature and a failed credit both answer `200` (**changes**); the three existing tests of `tests/integration/billing/balance.test.ts` stay | AC1, AC2 | test |
| [x] | 5 | `GET /credit-package` (raw shape, **changes**), `POST /credit-package` by a user without permission answers `201` (**changes**); `GET /credit-log` shape and order (**changes**) | AC7, AC19 | test |
| [x] | 6 | The ledger row written by the signup gift and by the top up, with type, amount, description, reference type and balances | AC12 | test |
| [x] | 7 | The ledger row written by practice charge, mock charge, mock refund and attempt refund: service level tests in `tests/integration/billing/callers.test.ts` (the other services are stubbed), including a refund that happens once under parallel calls and a charge refused for too little credit | AC12 | test, code |

## Commit 3: Structure and Dependencies (behavior unchanged)

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 8 | `AccountService.adjustBalance(userId, delta, session)` replaces `addBalance` and `deductBalance` (the conditional update stays for a negative delta); a test that 100 parallel negative adjustments never make the balance negative | AC8 | test |
| [x] | 9 | `wallet/pricing.constants.ts` (`PRICES`, billing's own action names) and `WalletService.quote`, which throws for an unknown action; the callers map their mode to an action | AC10 | test |
| [x] | 10 | `WalletService` with `charge`, `refund` (the amount is `quote(fallbackAction)` as today), `grant`; typed ledger input without `Math.abs`; a ledger row and a balance change in one transaction | AC6, AC8 | test |
| [x] | 11 | Move the six callers to `WalletService`, one change each, ledger rows unchanged: `account.service` (the account is created with `balance: 0` and `grant` adds the gift), `payment.service` (top up), `attempt.service` (practice charge), `speaking-session.service` (mock charge and refund), `speaking-analysis.service` (attempt refund) | AC11, AC12 | test, code |
| [x] | 12 | `billing/public.ts` and `billing.di.ts` (`registerBillingModule` replaces the three `.di` files); the other modules import only `~/modules/billing/public`; `billing` imports only `account` and `core` | AC11, AC16 | code |
| [x] | 13 | Names: `CreditLogKind`, `CreditPackageService.getList`, the folders and files of design section 3; typed credit-log mapper; `any` removed from the module | AC16 | code |
| [x] | 14 | Dead fields (`provider`, `webhookVerified`, `webhookReceivedAt`, `retryCount`) removed from the schema and the writes, the duplicate `orderCode` index removed, `timestamps` on `Payment`; the registry takes `PaymentProviderType` and throws an `AppError` | AC16 | code |
| [x] | 15 | Gate of the commit: the tests of commit 2 are green without change, `tsc`, lint (fewer warnings in the module), build, `pnpm deps` (billing imports only `account`) | AC16, AC17 | code |

## Commit 4: Behavior Changes (test first, each with its test)

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 16 | Provider interface (design section 7): `verifyWebhook`, `getPayment`, the expiry passed to PayOS, `PAYOS_TIMEOUT_MS`, the duration of each call logged; unit tests of the status mapping of design 5.1 and of the errors (`502`, `504`) | AC2, AC4 | test |
| [x] | 17 | Statuses `pending`, `success`, `canceled`, `expired`; one function for the allowed changes | AC2, AC3 | test |
| [x] | 18 | `PaymentService.settle(orderCode, source)`: the PayOS call before and outside the transaction; one transaction for the payment, the balance and the ledger row; 20 parallel settles credit once; webhook and job at the same time credit once; a closed payment that PayOS reports paid is credited | AC2, AC3 | test |
| [x] | 19 | Webhook route: `400` for a bad signature, `500` when settle throws, `200` otherwise (including an unknown order and the sample of `confirm-webhook`) | AC1 | test |
| [x] | 20 | Create payment: order code from the clock and an in-process counter (no retry on a duplicate order code: the counter makes one impossible inside a process and PayOS refuses a repeated code before the insert); the link is created with the expiry; unique partial index of one pending payment per user, package and method; the loser of a race returns the winner; `201` new and `200` reused; an old pending payment is settled and closed before a new one | AC5, AC13 | test |
| [x] | 21 | `GET /payment/:id`: mapped, `404` for a foreign or missing payment, read only; field `expiresAt` (C11) in the model, the mapper, the indexes | AC6 | test |
| [x] | 22 | The job: `BILLING` queue and `billing:reconcile-payments` in `queue.constants`, producer, consumer, scheduler registered at start (`upsertJobScheduler`, 60 s) in `main/workers.ts`; `reconcilePending` with the filters, the cap of 20, the time budget of 45 s and the closing of payments older than 24 h; tests with a fake provider and a fake clock, including an error and a timeout of the provider | AC4 | test |
| [x] | 23 | Socket: `payment:updated` to `user:<id>` after the commit, only by the writer that changed the status; the event name in `payment.constants.ts` | AC15 | test |
| [x] | 24 | Packages: the permission `CREDIT_PACKAGE:CREATE` on the route, the bounds in the validation and the schema, the mapper (`id`, `amount`, `points`, `isActive`), the seed | AC7 | test |
| [x] | 25 | Wallet: `refund` finds the charge row and returns the charged amount, with the fallback and its warning for charges written before the change; practice charge written with the attempt id as `refId` (the attempt is created first, the charge next, in one transaction) | AC9, AC12 | test |
| [x] | 26 | Unique indexes: ledger `(userId, refType, refId, type)` and payment `bankReferences`, both partial; a test that a second row is refused | AC13 | test |
| [x] | 27 | `GET /credit-log`: `data` as the array and `meta`, `sortOrder` honoured | AC19 | test |
| [x] | 28 | Error codes of the module (design section 11) with the matching statuses; a test of the main pairs | AC16 | test |
| [x] | 29 | Scripts: `pnpm billing:check` (read only: duplicates for each unique index, balance against ledger sum, `success` payments without exactly one ledger row) with a test on prepared data; `pnpm billing:migrate` (idempotent: renames `expiredAt` to `expiresAt`, adds the permission and attaches it to the admin group) | AC13, AC14 | test, code |
| [x] | 30 | Structured logs of design section 10 (webhook, settle, closing, PayOS call, run) | AC4 | test |
| [x] | 31 | Documents of design section 16 and the debt register; the queue document gets the new queue, job and event; the configuration reference gets `PAYOS_TIMEOUT_MS`; the testing strategy gets the rule of the tag `[ACn]` and the file names of design section 13 are aligned with the real files | AC18 | code |
| [x] | 32 | Gates: lint (fewer warnings in the module, none added elsewhere), `pnpm build`, `tsc` with `--noUnusedLocals`, `pnpm test:coverage` (`billing` at least 80 percent of lines), `pnpm deps` | AC17 | code |

## Frontend (`speprove-fe`, one commit, made after the backend is ready; released with it)

| Done | # | Task | Change | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [ ] | F1 | `qr-modal.tsx`: remove `refetchInterval: 2000`; read the payment when the modal opens and when the socket reconnects; read it again when `payment:updated` arrives | C8 | owner |
| [ ] | F2 | Types: `CreditPackage` uses `id` and drops `label`, `badge`, `isHighlighted`; `PaymentResponse` uses `expiresAt`; the places that read `_id` and `expiredAt` follow | C9, C11 | code |
| [ ] | F3 | Credit history: read the list from `data` and the pagination from `meta` | C10 | owner |
| [ ] | F4 | `lint` and `build` of the frontend pass | | code |

## Checks of the Owner (before the merge)

| # | Check | What to send back |
| :--- | :--- | :--- |
| M1 | Run `pnpm billing:check` on each environment (local, staging, production) | The output |
| M2 | The four checks of requirements section 7 on the PayOS sandbox | What PayOS did for each (a webhook or not, the status, the link after its expiry, the limit of the description) |
| M3 | Create a payment, pay it, see the points once and the modal close on its own (socket) | The log lines `payment settled` and the balance |
| M4 | Pay, then close the page before the webhook can be used (or point the webhook to a dead address for the test) | The log line `payment settled` with `source: job`, and the time it took |
| M5 | Cancel the payment on the PayOS page; let another expire | The status of each after about 90 seconds |
| M6 | Pay after the link expiry (if the sandbox accepts it) | Whether the points arrived once |
| M7 | One practice attempt, one mock test, one forced scoring failure after the retries | The credit history before and after; the refund appears once |
| M8 | Run `pnpm billing:migrate` on each environment (after reading it), then deploy the backend and the frontend together; confirm the webhook URL in the PayOS dashboard | The result of the dashboard check |

## Traceability: Acceptance Criteria to Tests

Rule: the title of every test of the billing module starts with the criteria it proves, for example `[AC9, AC12] mock refund: ...`. A test of billing without a tag is not accepted. A test marked "changes in commit 4" in its title records today's behavior and is rewritten there.

| AC | What it proves | Guarded today (commit 2) | To write (commit) | Test file |
| :--- | :--- | :--- | :--- | :--- |
| AC1 | Webhook answers | 4 tests (the `200` for a bad signature and a failed credit record defects) | 4 | `billing/payment-settle` |
| AC2 | Settle credits once | credit once, replay, amount that differs | 4 (parallel, webhook and job together) | `billing/payment-settle` |
| AC3 | Late payment is credited | 1 test (records the defect) | 4 | `billing/payment-settle` |
| AC4 | The job | none | done in 4: `billing-reconcile`, `billing-jobs`, `payos-provider`, the log tests | `billing/reconcile`, `payment-reconcile.producer`, `payment-reconcile.consumer`, `payos.provider` |
| AC5 | Create payment | 5 tests | 4 (new order code, expiry passed, unique pending, `200` on reuse) | `billing/payment` |
| AC6 | Payment details | 3 tests (raw shape, `403`, write on read) | 4 | `billing/payment` |
| AC7 | Packages | 4 tests (no permission needed, raw shape) | 4 | `billing/package` |
| AC8 | Charge | refusal for too little credit; the existing 5 parallel deductions; **commit 3: charge, refusal, 100 parallel, one transaction** | done in 3 | `billing/wallet`, `billing/balance` |
| AC9 | Refund once, the charged amount | mock and attempt refund once; **commit 3: grant, refund row** | 4 (the charged amount, the fallback) | `billing/callers`, `billing/wallet` |
| AC10 | `quote` throws for an unknown action | **commit 3: every price, the error for an unknown action** | done in 3 | `billing/wallet` |
| AC11 | One path to the ledger | **commit 3: no file outside `billing` calls `addBalance`, `deductBalance` or the ledger service (grep); `pnpm deps` lists no import of billing outside `public.ts` except `main/`** | done in 3 | command output |
| AC12 | The ledger rows of the six callers | 6 tests | stay green in 3; the `refId` of the practice charge changes in 4 | `billing/callers` |
| AC13 | Unique indexes | the parallel create records the defect | 4 | `billing/payment-settle`, `billing/wallet` |
| AC14 | Consistency script | none | done in 4 | `billing-scripts` |
| AC15 | Socket event after the commit | none | 4 | `billing/payment-settle` |
| AC16 | Cleanup | **commit 3: dead fields, duplicate index, names, typed ledger input and mapper; `any` is left only in the PayOS adapter (commit 4)** | 3, 4 | command output |
| AC17 | Gates | coverage of billing 92 percent after commit 3 and 94 percent after commit 4; lint warnings 203 to 194; boundary warnings 62 to 48 | 3 and 4 | command output |
| AC18 | Documents | none | done in 4 | review |
| AC19 | Credit history | 4 tests (nested envelope, `sortOrder` ignored) | 4 | `billing/package` |

Reporting commands:

- Tests of one criterion: `grep -rn "\[AC12" tests`; run them: `pnpm vitest run -t "AC12"`.
- Every billing test with its title: `pnpm vitest run tests/integration/billing --reporter=verbose`.
- A file for the report: `pnpm vitest run --reporter=json --outputFile=report.json` (the file is not committed).
- Coverage: `pnpm test:coverage` (summary in the terminal, the detail in `coverage/`).

## Notes

- Commit 3 added a cycle that `pnpm deps` reports: `account` calls `WalletService.grant` for the signup gift and `WalletService` calls `AccountService.adjustBalance`. It is known and temporary (requirements 2.2.1: the gift moves into `auth` in the account and auth ticket). Both ends of the cycle are injected with `delay`.

- A task is done when its evidence exists. The order of commits 3 and 4 is not exchanged.
- The first run of `pnpm billing:check` comes before the unique indexes are built; if it reports a duplicate, the owner decides what to do with it first.
- Out of scope (requirements section 6) stays out: the `wallets` collection, the refund of unretried attempts, a second provider, an outbox, the error catalog.
