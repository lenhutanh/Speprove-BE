# Billing: Requirements (Backend)

> Repository: `speprove-be`. Branch: `refactor/billing`, based on `main` (merge of pull request #67). Frontend: changes made afterwards in a frontend commit: `qr-modal.tsx` (C8), the package type (C9), the credit history (C10) and the field `expiresAt` (C11). The backend is made correct first; the frontend follows.
> Part of: step R4 of the [architecture refactor design](../architecture-refactor/design.md), section 4.3; board row 13 of [the backlog](../../plan/backlog.md).
> Status: **Step 1: Requirements (draft, waiting for the owner's approval)**. The design (review of the code, findings B1 to B28) is written only after this step is approved.

---

## 1. Goal

Make `billing` the one correct place where money and credit are handled: payments with PayOS, credit packages, the ledger, the prices, and **one wallet API** that every other module uses to charge, refund and grant credit. A payment that is paid must be credited exactly once and never lost; a payment that is not paid must end in a closed state. The module must stay light, small, named for what it does, free of dead code, and covered by tests that prove the money rules.

## 2. Context

### 2.1. Current State

2.1.1. `billing` has 37 files and 844 lines in three folders: `payment/` (PayOS), `package/` (credit packages) and `wallet/` (the credit log, the prices). There is no wallet: the balance lives on `Account` and is changed through `AccountService.addBalance` and `deductBalance`.
2.1.2. A charge, a refund or a grant plus its ledger row is written by hand in **six places** of five services: `account.service` (signup gift), `payment.service` (top up), `attempt.service` (practice charge), `speaking-session.service` (mock charge and mock refund), `speaking-analysis.service` (attempt refund).
2.1.3. Tests cover three behaviors: parallel charges never go below zero, a successful webhook credits once, a webhook with a different amount credits nothing.
2.1.4. Defects proved by a test run on 2026-11-28 (HTTP, in-memory MongoDB, fake provider): (a) a signed-in user without any permission creates a package (`201`) of 1,000 VND for 1,000,000,000 points and buys it; (b) a successful webhook for a payment that was already marked `EXPIRED` answers `200` and credits nothing; (c) a webhook whose crediting fails answers `200` and the payment stays `PENDING`; (d) three parallel `POST /payment` create three payments; (e) the payment of another user answers `403` and a missing one `404`; (f) `calculateCreditCost` returns `0` for an unknown action.
2.1.5. What PayOS documents (official pages and `@payos/node` 2.0.6): the webhook carries `code`, `desc`, `success`, `data`, `signature` and a `2XX` answer confirms it; **nothing is stated** about when it is sent besides a success, about retries, or about a payment after the link expiry. The link has fixed amount and description (the QR is dynamic and the amount is locked; there is no update call). `GET /v2/payment-requests/{orderCode}` returns `status`, `amountPaid`, `amountRemaining`, `transactions`. The link statuses are `PENDING`, `PROCESSING`, `UNDERPAID`, `PAID`, `CANCELLED`, `EXPIRED`, `FAILED`. The adapter of this project does not pass `expiredAt` when it creates the link.

### 2.2. Decisions

2.2.1. **`WalletService` now, a `wallets` collection later** (decided 2026-11-26): `billing` exposes `charge`, `refund`, `grant`, `getBalance` and `quote`; the balance stays on `account` and `billing` changes it through `account.adjustBalance`. The signup gift moves into `auth` in the account and auth ticket; until then `account` calls `billing.grant`.
2.2.2. **The refactor covers the logic of the module, not only its structure** (decided 2026-11-28). Order inside the ticket: tests of the current behavior, then restructuring, then behavior changes (test first, one commit each), then cleanup and documents.
2.2.3. **A paid payment is decided by PayOS, not by the webhook alone.** One function settles an order: it asks PayOS for the order and credits only when the status is `PAID` and the paid amount covers the amount stored in the payment. The webhook and the job both call it.
2.2.4. **One main path and one fallback.** Main: webhook, settle, socket event. Fallback: one background job over the pending payments. No polling, no "ask PayOS when the page is read", no cancel endpoint.
2.2.5. **Light.** No new runtime dependency, no new collection, no event bus; idle cost near zero (section 5).
2.2.6. `billing` keeps the API paths and response shapes used by the frontend, except the changes listed in 2.3 and accepted by the owner. `billing` gets a `public.ts` and its only outgoing import is `account`.
2.2.7. The review findings (design, section 2) are approved or rejected one by one by the owner before the code changes; a rejected finding is recorded in the debt register.

### 2.3. Changes That Reach the Client (to be approved)

| # | Change | Why |
| :--- | :--- | :--- |
| C1 | `POST /payment/webhook/payos` answers `400` for an invalid signature, `500` when processing fails, `200` otherwise (processed, already processed, unknown order, and the sample sent by `confirm-webhook`) | Today it answers `200` for everything. The answer is not used as the safety net: PayOS does not state that it retries, so the job is |
| C2 | `GET /payment/:id` returns the mapped payment (the `id` the frontend type expects, no internal fields) and **only reads**: it no longer changes the status | Today it returns the raw document and marks the payment `EXPIRED` when someone reads it |
| C3 | `GET /payment/:id` of another user's payment answers `404`, not `403` | Anti-enumeration |
| C4 | `POST /credit-package` needs the permission `CREDIT_PACKAGE:CREATE`, and `amount` and `points` have an upper bound | Today any signed-in user creates a package (finding 2.1.4a) |
| C5 | The ledger row of a practice charge points to the attempt (`refId` is the attempt id), not to the question | The credit history screen shows only the description, so the screen does not change |
| C6 | A payment link is created with the expiry of the payment (`expiredAt`), and a payment closed as `canceled` or `expired` is still credited if PayOS says it is paid | Today the link has an expiry of its own and a late payment is taken by the bank and never credited (2.1.4b) |
| C7 | The payment statuses are `pending`, `success`, `canceled`, `expired`; `failed` is removed | `failed` cannot be observed and the frontend does not handle it (no payment has been written with `canceled` today, so existing data keeps its meaning) |
| C8 | New socket event `payment:updated` to the room of the user; the payment modal stops polling every 2 seconds, reads the payment once when it opens and when the socket reconnects, and reads it again when the event arrives | Fewer requests; the state stays in the database, the event only says "read again" |
| C9 | `GET /credit-package` and `POST /credit-package` return the mapped package: `id` (not `_id`), `amount`, `points`, `isActive`; no `deletedAt`, `updatedAt` or `__v` | Same shape rule as the payment and the ledger, which already return `id`. The frontend type `CreditPackage` changes `_id` to `id` and drops `label`, `badge` and `isHighlighted`, which have no data and no use |
| C10 | `GET /credit-log` returns `data` as the array and `meta` for the pagination, like the other lists (`ResponseTransformer.paginate`); it honours `sortOrder` | Today it nests `data.data` and `data.pagination` (added after the approval of this step, to confirm) |
| C11 | The payment field `expiredAt` is named `expiresAt` in the database, the response and the frontend type | It is a time in the future; a script renames it (added after the approval of this step, to confirm) |

## 3. User Stories

3.1. As a **learner**, I want the credit I pay for to arrive exactly once, even when I pay late, close the page or the webhook is lost, so that I never lose money.
3.2. As a **learner**, I want a failed scoring to refund exactly what I was charged, once.
3.3. As an **administrator**, I want only an authorized account to create credit packages, and a limit on what a package can hold, so that nobody can create a cheap package with a huge number of points.
3.4. As a **developer**, I want one wallet API, so that I never write a balance change and a ledger row by hand.
3.5. As the **owner**, I want a read-only check that every balance equals the sum of its ledger, so that I can show that the money is consistent.

## 4. Acceptance Criteria

- **AC1.** Webhook (C1): an invalid signature answers `400` and credits nothing; a processing error answers `500` and leaves the payment `pending`; an unknown order answers `200`; the same successful webhook twice credits once. *Evidence: test with a fake provider.*
- **AC2.** Settle: a payment is credited only when PayOS reports `PAID` and the paid amount covers the stored amount; in one transaction the payment becomes `success`, the balance grows and one ledger row is written; the webhook and the job running at the same time credit once; a payment already `success` is not changed. *Evidence: test, including 20 parallel calls.*
- **AC3.** Late payment (C6): a payment closed as `canceled` or `expired` that PayOS reports `PAID` becomes `success` and is credited once. *Evidence: test.*
- **AC4.** Job: it reads only the `pending` payments that are more than 30 seconds old and whose `expiresAt` is within the last 24 hours, oldest first, at most 20 per run, stops after 45 seconds, and for each calls settle; PayOS `CANCELLED` or `FAILED` closes the payment as `canceled`, `EXPIRED` as `expired`, any other status leaves it `pending`; a `pending` payment older than 24 hours becomes `expired` without a call; a PayOS error or timeout leaves the payment unchanged for the next run; the job runs every 60 seconds with BullMQ. *Evidence: test with a fake provider and a fake clock.*
- **AC5.** Create payment: the order code is new and never reused; the provider receives the expiry of the payment (C6); two or more parallel requests for the same user, package and method give one pending payment and one PayOS link; an unknown package answers `404`, an inactive one `400`. *Evidence: test with a fake provider.*
- **AC6.** Payment details (C2, C3): the owner gets the mapped payment with `id` and `expiresAt`; another user and a missing payment both answer `404`; reading never changes the status and never calls PayOS. *Evidence: test.*
- **AC7.** Packages (C4): creating a package without the permission answers `403`; with it `201`; a value above the bound answers `422`; listing is public and returns only active packages in ascending price; each package has the shape of C9 and no internal field; the bounds hold in the validation and in the schema. *Evidence: test.*
- **AC8.** `WalletService.charge`: with enough balance it lowers the balance and writes one ledger row (`balanceBefore`, `balanceAfter`); with too little it answers `400 INSUFFICIENT_BALANCE`, changes nothing and writes nothing; 100 parallel charges never make the balance negative. *Evidence: test.*
- **AC9.** `WalletService.refund` returns exactly the amount that was charged (kept with the charge, not recomputed from the current price), once: a second refund of the same charge changes nothing. `grant` adds credit with its ledger row. `getBalance` returns the balance. *Evidence: test.*
- **AC10.** `WalletService.quote` returns the price of an action and **throws for an unknown action**. *Evidence: test.*
- **AC11.** One path: no file outside `billing` writes a ledger row or calls `addBalance` or `deductBalance`; the six places of 2.1.2 use `WalletService`. *Evidence: grep and `pnpm deps`.*
- **AC12.** Callers keep their behavior: the ledger rows written by signup, top up, practice charge, mock charge, mock refund and attempt refund have the same type, amount, description, reference type and balances as before, except `refId` of the practice charge (C5). *Evidence: tests for signup and top up; for the others a recorded before and after comparison and the owner's manual check.*
- **AC13.** Idempotency in the database: unique index on `(userId, refType, refId, type)` of the ledger for rows with a reference; unique index on the bank transaction reference of a payment; unique index of one `pending` payment for each user, package and method. Each index is created only after a read-only script has shown that the data of the environment has no duplicate. *Evidence: test and the script output.*
- **AC14.** Consistency check: a read-only script prints every account whose balance differs from the sum of its ledger rows, and every `success` payment without exactly one ledger row. *Evidence: test of the script on prepared data and its output on each environment.*
- **AC15.** Socket (C8): every change of payment status emits `payment:updated` to `user:<id>` after the transaction commits; losing the event loses no state, because reading the payment returns the truth. *Evidence: test of the emit after commit; the frontend reads the payment on open, on reconnect and on the event.*
- **AC16.** Cleanup: no `any` in the module; no unused field is written by the code (`webhookVerified`, `retryCount` removed from the schema and the writes); no duplicate index (`orderCode`); `method` and `provider` are not stored twice without a reason; names that stutter or mislead are renamed (design, section 3); `billing/public.ts` exists and `billing` imports only `account`. *Evidence: grep, lint, `pnpm deps`.*
- **AC17.** Gates: `pnpm lint` shows fewer warnings than before for the module and none added elsewhere; `pnpm build`, `tsc`, `pnpm test:coverage` and `pnpm deps` pass; the coverage of `billing` is at least 80 percent of lines. *Evidence: command output.*
- **AC19.** Credit history (C10): `GET /credit-log` answers `data` as the array and `meta` with the pagination; `sortOrder` is honoured (default descending). *Evidence: test.*
- **AC18.** Documents: the payment and credit flow, the error codes (known deviations 4.2 and 4.3 as far as they concern billing), the security gaps, the endpoint index (`POST /credit-package` and the webhook), the data dictionary, the queue document (the new queue and job) and the debt register match the code. *Evidence: grep and review.*

## 5. Non-Functional Criteria

- A charge, a refund and a settle are each a single MongoDB transaction with their ledger row.
- No new runtime dependency and no new collection.
- Idle cost near zero: the job reads the pending payments with the existing index `(status, expiredAt)` (measured: 1.2 ms on 200,000 payments) and **calls PayOS only when a payment is pending**.
- Calls to PayOS are bounded: at most one per webhook, at most 20 per job run, each with a short timeout of its own (5 seconds); a `429` or an error is retried at the next run.
- `GET /payment/:id` reads only the database.
- No API path changes; the response shapes change only as listed in 2.3.

## 6. Out of Scope

- The `wallets` collection and moving `balance` out of `account` (later, when `billing` has its own database); moving the signup gift into `auth` (the account and auth ticket).
- Refund of attempts that failed and were never retried (a job of the practice and assessment ticket).
- A second payment method or provider (the provider is injected by one token; a registry from method to provider is added with the second one); an outbox or a saga (one database and one transaction today).
- Under, over and manual payments, and refunds or clawbacks to customers: a payment that PayOS does not report `PAID` for is not credited, and a reversal is handled by hand with a manual ledger row. The consistency script (AC14) shows the cases.
- Payouts, invoices, a payment history screen, and any frontend change other than C8 and C9.
- A package name or label, and creating, editing or deactivating a package other than the existing create and list (no admin screen needs them yet); a new field is an additive change when a screen needs it.

## 7. To Check on the PayOS Sandbox (owner; the documents do not say)

7.1. Whether a webhook is sent for anything other than a payment that succeeds, and what `status` an order has after a payment of a wrong amount.
7.2. Whether a link accepts money after its `expiredAt`.
7.3. The real limit of `description` for the payment channel of the project (the documents state 9 characters for a bank account not linked through payOS).
7.4. Whether PayOS sends a webhook again after a `5xx` answer (the design does not depend on it).
