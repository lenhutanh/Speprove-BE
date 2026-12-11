# Billing: Design (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md) (approved 2026-11-28). Parent design: [architecture refactor](../architecture-refactor/design.md), section 4.3.
> Status: **Step 2: Design (draft, waiting for the owner's approval)**. Tasks are written after this step is approved.

---

## 1. Approach

1.1. Read every file of the module and of its callers (done, section 2). Each finding has an id (`B1`...), evidence, a severity and a proposal; the owner approves or rejects each one (requirements 2.2.7).
1.2. The branch has four commits: this spec; tests of the current behavior; structure and dependencies (behavior unchanged, the tests of commit 2 stay green); behavior changes with their documents (section 12).
1.3. Layout of the move is kept: `payment/`, `package/`, `wallet/`, plus a new `jobs/`.
1.4. The money rules were first tried on a throw-away test on 2026-11-28 (in-memory MongoDB with a replica set): 20 parallel settles credited once; settle running against 60 charges of the same account left balance equal to the ledger sum and raised no error (the driver retries a write conflict); a partial unique index let one of 4 parallel pending payments in; a unique ledger index kept one of 3 refund rows.

## 2. Review of the Current Code

Severity: **High** means money or access can be lost or abused; **Medium** wrong behavior or a hidden defect; **Low** naming, dead code, style. Lines are those of `main` (merge of pull request #67).

### 2.1. Money and Access

| ID | Finding | Evidence | Severity | Proposal |
| :--- | :--- | :--- | :--- | :--- |
| B1 | **Anyone signed in can create a credit package** and the values have no upper bound: a package of 1,000 VND for 1,000,000,000 points was created and bought in a test (balance 1,000,000,000) | `package/credit-package.route.ts:13`, `credit-package.validation.ts` | **High** | Permission `CREDIT_PACKAGE:CREATE`, seed, bounds in validation and schema (C4, section 9) |
| B2 | **A late payment is lost.** The adapter does not pass `expiredAt` to PayOS, so the link has an expiry of its own; our payment expires after 15 minutes, and a payment marked `EXPIRED` is ignored by the webhook. Test: details after the expiry, then a successful webhook: `200`, balance `0`, payment `expired` | `adapters/payos.provider.ts:24`, `payment.service.ts:10,53,89,147` | **High** | Pass the expiry; settle credits a payment closed as `canceled` or `expired` when PayOS says `PAID` (C6) |
| B3 | The webhook controller answers `200` to everything: a bad signature and a failed credit look the same. Test: a webhook whose crediting fails answers `200`, the payment stays `pending`, the ledger has no row | `payment.controller.ts:17` | **High** | `400` / `500` / `200` (C1); and the job as the real safety net, because PayOS does not state that it retries |
| B4 | Six hand-written copies of "change the balance and write the ledger" in five services; each builds `balanceBefore` and `balanceAfter` by arithmetic | `account.service.ts:67`, `payment.service.ts:119`, `attempt.service.ts:82`, `speaking-session.service.ts:120,383`, `speaking-analysis.service.ts:448` | **High** (cost of change) | `WalletService` (section 6) |
| B5 | `calculateCreditCost` returns `0` for any unknown action, so a mistyped mode gives the service for free; a refund of a mock attempt is computed with it and is `0` | `wallet/credit.util.ts:16` | Medium | `quote` throws for an unknown action (AC10); refund returns the amount that was charged (AC9) |
| B6 | The practice charge writes `refId = forecastQuestion.id`, so the charge cannot be tied to its attempt, and the refund (which uses the attempt id) cannot be tied to the charge | `attempt.service.ts:94` | Medium | `refId` is the attempt id (C5) |
| B7 | Three parallel `POST /payment` made three payments and three PayOS links (check, then act; no lock, no unique index) | `payment.service.ts:38,55,64` | Medium | Partial unique index for one pending payment per user, package and method; the loser reads the winner (AC5, AC13) |
| B8 | The PayOS link is created before the payment is stored; if the insert loses the race or fails, a link exists without a record | `payment.service.ts:55-64` | Low | Accepted: the link is never shown, so nobody can pay it, and it expires by itself (the expiry is now passed to PayOS) |
| B9 | The ledger has no uniqueness at database level: nothing prevents two rows for the same charge or refund | `wallet/credit-log.model.ts` | Medium | Unique partial index `(userId, refType, refId, type)` where `refId` exists (AC13) |
| B10 | A payment is credited by comparing the amount of the webhook with the order: the webhook carries the amount of one bank transaction (its payload has `reference` and a counter account), and PayOS has `UNDERPAID`, `amountPaid` and `transactions`. Paid in two transfers, the order is never credited | `payment.service.ts:91`, SDK `webhook.d.ts` | Medium (rare: the QR locks the amount) | Settle asks PayOS for `PAID` and the paid amount (section 5) |

### 2.2. Wrong or Inconsistent Behavior

| ID | Finding | Evidence | Severity | Proposal |
| :--- | :--- | :--- | :--- | :--- |
| B11 | `GET /payment/:id` returns the raw document (`_id`, `userId`, `webhookVerified`, `retryCount`, `__v`) while `POST /payment` returns the mapped one | `payment.service.ts:143-152`, `payment.controller.ts:27` | Medium | Mapped (C2) |
| B12 | A foreign payment answers `403`, a missing one `404`: the answers tell whether an id exists | `payment.service.ts:146` | Low | `404` for both (C3) |
| B13 | `getDetails` writes: it marks a payment `EXPIRED` when someone reads it; no job does it, so a payment nobody reads stays `PENDING` | `payment.service.ts:147-150` | Medium | Reading never writes; the job closes payments (AC4, AC6) |
| B14 | `if (account)` after `addBalance` is always true (the service throws when the account is missing) | `payment.service.ts:118` | Low | Removed with the wallet |
| B15 | The provider maps every code except `'00'` to `FAILED`; `CANCELED` is declared and never set; the frontend handles `canceled` and `expired` and not `failed`. PayOS documents a webhook only for a success | `adapters/payos.provider.ts:49`, `payment.constants.ts:19` | Medium | Four statuses: `pending`, `success`, `canceled`, `expired`; the adapter normalizes the PayOS statuses (section 5.1) |
| B16 | The payment provider registry throws a plain `Error` (answered as `500`) and takes the provider name as `string` | `adapters/payment-provider.registry.ts:15` | Low | `AppError` with an error code; the `PaymentProviderType` type |
| B17 | The adapter swallows the real cause of a bad webhook and casts the payload to `any` | `adapters/payos.provider.ts:44-56` | Low | Keep the `400`; log the cause; typed |
| B18 | `NormalizedWebhookData.raw` is returned and never stored; `CreatePaymentLinkResult.paymentUrl` and `.amount` are returned and never used | `payment.type.ts:16,30` | Low | Remove them (the new adapter interface, section 7) |
| B19 | All five `AppError` of the module have no `errorCode`, so a `404` or `400` is answered with `SYS_001` | grep in `billing/` | Medium | Every error of billing carries an `ERROR_CODES` code and the matching status (section 11); the catalog of codes is a later ticket |

### 2.3. Naming, Types and Dead Code

| ID | Finding | Evidence | Severity | Proposal |
| :--- | :--- | :--- | :--- | :--- |
| B20 | `CreditLogService.create(data: any, session: any)` mutates its argument and hides a sign error with `Math.abs` | `wallet/credit-log.service.ts:19` | Medium | Typed input; the amount must be positive; no mutation |
| B21 | `credit-log.mapper.ts` takes `domain: any` | `wallet/credit-log.mapper.ts:8` | Low | Typed |
| B22 | Misleading names: `CreditLogTypeType`; `credit.util.ts` is the price list; `CREDIT_COST` sits in `credit-log.constants.ts` and imports the vocabulary of `practice` | `wallet/` | Low | Section 3 |
| B23 | `Payment` has unused fields: `webhookVerified` (written `true`, never read), `retryCount`, `webhookReceivedAt`, and `provider`, which is always derived from `method` | `payment.model.ts:25,27`, `payment.service.ts:103` | Low | Removed from the schema and the writes (old documents keep them; nothing reads them) |
| B24 | Duplicate index on `orderCode` (`unique: true` and `index({ orderCode: 1 })`): Mongoose warns at every start and `syncIndexes` fails | `payment.model.ts:6,33` | Low | Keep the unique field only |
| B25 | `Payment` has a manual `createdAt` and no `updatedAt` | `payment.model.ts:30` | Low | `timestamps`; the ledger keeps only `createdAt` (append only) |
| B26 | `GET /credit-log` sorts only descending whatever `sortOrder` says, and answers a nested `data.data` + `data.pagination` instead of the `data` + `meta` envelope of the other lists | `wallet/credit-log.service.ts:31`, `credit-log.controller.ts:13` | Low | Honour `sortOrder` (default descending); the envelope of `ResponseTransformer.paginate` (C10) |
| B27 | Packages are returned as raw documents (`_id`, `deletedAt`, `updatedAt`, `__v`); `getAll` instead of `getList`; the frontend type has `label`, `badge`, `isHighlighted` that have no data | `package/credit-package.service.ts`, `credit-package.controller.ts:16` | Low | Mapper and `id` (C9); `getList` |
| B28 | `orderCode = Date.now() * 100 + random(100)` can collide inside one millisecond; and there is no way to deactivate or edit a package by API | `payment.service.ts:154`, `package/` | Low | A counter instead of the random number, with a retry on a duplicate; the API for editing stays out of scope (no admin screen) |

### 2.4. What Is Good and Stays

- The balance is changed only by `$inc` (no read then write) and a charge is a conditional update (`balance >= amount`).
- A refund of an attempt or of a session is a conditional update on `refundedAt: null`, so it happens once.
- The credit and the payment status change in one transaction.
- The webhook signature is verified by the PayOS SDK.
- A price snapshot is stored in the payment (`amount`, `points`), so a package change does not affect an open payment.

## 3. Structure and Names After the Change

```
billing/
  public.ts                     the only entry for other modules
  billing.di.ts                 registerBillingModule (replaces the three .di files)
  package/    credit-package.{controller,dto,mapper,model,repository,repository.interface,route,service,type,validation}.ts
  payment/    payment.{constants,controller,dto,mapper,model,repository,repository.interface,route,service,type,validation}.ts
              adapters/ payos.provider.ts, payment.provider.interface.ts
  jobs/       payment-reconcile.producer.ts, payment-reconcile.consumer.ts
  wallet/     wallet.service.ts, pricing.constants.ts
              credit-log.{constants,controller,dto,mapper,model,repository,repository.interface,route,service,type,validation}.ts
```

| Now | After | Reason |
| :--- | :--- | :--- |
| `wallet/credit.util.ts` (`calculateCreditCost`) | `wallet/pricing.constants.ts` (`PRICES`) and `WalletService.quote` | It is the price list |
| `CREDIT_COST` in `credit-log.constants.ts` | `PRICES`, keyed by billing's own action names (`PRACTICE_PART_1`, `MOCK_PART_1`, `FULL_TEST`...) | `billing` no longer imports the vocabulary of `practice`; the callers map their mode to an action |
| `CreditLogTypeType` | `CreditLogKind` | Stuttering |
| `CreditPackageService.getAll` | `getList` | The verbs of the other modules: `getList`, `getDetails`, `create` |
| `payment.di.ts`, `credit-package.di.ts`, `credit-log.di.ts` | `billing.di.ts` | One registration per module |
| (new) `WalletService`, `public.ts`, `jobs/` | | Section 6, section 5.4 |
| `CREDIT_LOG_REF_TYPE`, `CREDIT_LOG_TYPE`, `PAYMENT_PROVIDER` | unchanged | Used in stored data |

`public.ts` exports `WalletService`, the type of the action names, and nothing else. `billing` imports only `account` (`AccountService.adjustBalance`) and `core`; it no longer imports `practice`.

## 4. Data Model Changes

| Collection | Change | Why |
| :--- | :--- | :--- |
| `payments` | Rename `expiredAt` to `expiresAt` (a time in the future; the adapter still passes it to PayOS as `expiredAt`); remove `provider`, `webhookVerified`, `webhookReceivedAt`, `retryCount`; `timestamps`; the status is one of `pending`, `success`, `canceled`, `expired`; add `bankReferences` (string array, **no default**, set only when the payment succeeds) | B15, B23, B25 |
| `payments` indexes | `orderCode` unique (declared once); `(userId, createdAt: -1)`; `(status, expiresAt)`; **unique partial** `(userId, packageId, method)` where `status = pending`; **unique partial** `bankReferences` where the field exists | B7, B24, AC13 (an empty array is not stored, because MongoDB would index it as one key and break the unique index) |
| `creditlogs` | Unique partial `(userId, refType, refId, type)` where `refId` exists | B9, AC13 |
| `creditpackages` | `amount` and `points` integers with `min` and `max` in the schema | B1, AC7 |
| `accounts` | No schema change. `balance` has no `min`: Mongoose update validators do not run for `$inc`, so the conditional update `balance >= amount` stays the guard | |

No collection is added. The signup gift has no `refId`, so the unique ledger index does not apply to it.

## 5. The Payment Flow

### 5.1. Statuses and the PayOS Mapping

| PayOS (SDK 2.0.6) | Adapter (normalized) | Payment status |
| :--- | :--- | :--- |
| `PAID` | `paid` | `success` (only when the paid amount covers the stored amount) |
| `PENDING`, `PROCESSING`, `UNDERPAID` | `pending` | `pending` |
| `CANCELLED`, `FAILED` | `canceled` | `canceled` |
| `EXPIRED` | `expired` | `expired` |

Allowed changes (a small constant and one function, not a state machine class): `pending` to `success`, `canceled` or `expired`; `canceled` and `expired` to `success` (a late payment); `success` never changes. A change is always a conditional update that names the allowed old statuses, so two writers cannot both win.

### 5.2. Settle

`PaymentService.settle(orderCode, source)` where `source` is `webhook` or `job` (it is only logged):

1. Read the payment by order code; unknown: return `unknown`; `success`: return `unchanged`.
2. Ask the provider: `getPayment(orderCode)` returns the normalized status, `amount`, `amountPaid` and the bank `references`.
3. `paid` and `amountPaid >= payment.amount`: one transaction: conditional update of the payment to `success` (`paidAt`, `bankReferences`), `WalletService.grant` of the stored points (ledger row, `refType payment`, `refId` the payment id). If the conditional update matches nothing, another settle won: return `unchanged`.
4. `canceled` or `expired`: conditional update from `pending` only.
5. Anything else: change nothing.
6. After the transaction commits and the status changed: emit `payment:updated` (section 5.5) and log.

**Rule:** the call to PayOS (step 2) is made before and outside the transaction (step 3). The driver retries a transaction after a write conflict, and a retry must never call the network again. The transaction stays short: the payment, the balance and one ledger row.

A provider error or a timeout throws; the caller (the webhook answers `500`, the job goes on) leaves the payment unchanged.

### 5.3. Webhook

`POST /payment/webhook/payos` (the path stays: it is registered with PayOS). The adapter verifies the signature (`400` when it fails) and returns the order code; the controller calls `settle(orderCode, 'webhook')`. The amount of the webhook is not used for the decision. Answers: `400` bad signature, `500` when settle throws, `200` otherwise (settled, unchanged, unknown order, and the sample sent by `confirm-webhook`). The design does not depend on PayOS sending the webhook again.

### 5.4. The Job

- Queue `billing-queue` (new name in `QUEUE_NAME`), job `billing:reconcile-payments`, repeated every **60 seconds** with `upsertJobScheduler` (BullMQ 5.81, already installed; the id keeps a restart from duplicating it). Consumer `PaymentReconcileConsumer` on the `BaseConsumer` pattern; `attempts: 1` (the next run is the retry); small `removeOnComplete` and `removeOnFail` counts.
- Each run: (a) `pending` payments created more than **30 seconds** ago and whose `expiresAt` is within the last **24 hours**, oldest first, at most **20**: call `settle(orderCode, 'job')` one after the other, and stop when the run has lasted **45 seconds** (the rest waits for the next run); (b) `pending` payments whose `expiresAt` is older than 24 hours: one `updateMany` to `expired`, no PayOS call.
- Cost: query (a) uses the index `(status, expiresAt)` (measured 1.2 ms on 200,000 payments, 20 rows). With no pending payment there is no PayOS call. The calls are I/O on the network and do not use the CPU of the process.
- Log one line per run: `scanned`, `settled`, `closed`, `errors`, `durationMs`.

### 5.5. Create, Read and the Socket

- **Create** (`POST /payment`, body `packageId`, `method`): read the package (`404` unknown, `400` inactive); find a pending payment of the user for the package and method: still valid: return it (`200`); past its expiry: `settle` once and close it as `expired` if it is still pending (the unique index would block a new one); then take a new `orderCode` (`Date.now() * 100` plus an in-process counter modulo 100; the counter makes a repeat impossible inside a process and PayOS refuses a repeated code before the insert, so there is no retry), create the link **with the expiry** (the adapter passes it to PayOS as `expiredAt`), insert the payment (`201`). If the insert loses a race (duplicate key of the unique partial index), read the winner and return it (`200`).
- **Read** (`GET /payment/:id`): mapped payment of the owner, `404` otherwise; reads only the database.
- **Socket:** `PaymentService` emits `payment:updated` with `{ paymentId, status }` to `user:<id>` through `SocketService`, after the commit. The event name lives in `payment.constants.ts` (the module that sends it owns it). Losing the event loses no state.

## 6. The Wallet API

```ts
// billing/public.ts: WalletService
charge({ userId, action, refType, refId, description, descriptionKey?, descriptionMetadata?, session? }): Promise<void>
refund({ userId, refId, description, ..., fallbackAction?, session? }): Promise<void>   // the charged amount, once
grant({ userId, points, refType?, refId?, description, ..., session? }): Promise<void>
quote(action): number                                                                    // throws for an unknown action
// the fields of a ledger row are written flat; refType is 'usage' | 'payment' | 'refund' | 'manual' and refId an ObjectId
```

6.1. `charge` runs `AccountService.adjustBalance(userId, -points, session)` (a conditional update) and writes the ledger row in the same transaction, passed in or opened by the wallet. `INSUFFICIENT_BALANCE` (`400`) when the balance is too low.
6.2. `refund` finds the charge row (`type minus`, same `ref`), writes the opposite row (`refType refund`, same `refId`) with **the amount of the charge**, and adjusts the balance; the unique ledger index makes a second refund impossible. The callers keep their `refundedAt` flags. **Transition rule:** a charge written before this change has `refId` = the question id and is not found by the attempt id; for those the caller passes `fallbackAction` and the wallet refunds `quote(fallbackAction)` and logs a warning. The rule is removed after the attempts of that day are closed.
6.3. `grant` is used by `settle` (top up) and by the signup gift. The signup creates the account with `balance: 0` and calls `grant`; the final balance and the ledger row are the same as before (type, amount, description, no `refId`).
6.4. The ledger row keeps today's fields (`type`, `amount`, `description`, `descriptionKey`, `descriptionMetadata`, `refType`, `refId`, `balanceBefore`, `balanceAfter`), so the credit history screen is unchanged.
6.5. `AccountService.adjustBalance(userId, delta, session)` replaces `addBalance` and `deductBalance`; the repository keeps the conditional update for a negative delta. This is the only change in `account` besides the signup call.
6.6. The charge of a practice attempt now needs the attempt id: the attempt is created first and charged next, in the same transaction (a failed charge aborts both), so the `refId` is the attempt id (C5).

## 7. The Payment Provider Interface

```ts
interface IPaymentProvider {
  createPaymentLink(params: CreatePaymentLinkParams): Promise<CreatePaymentLinkResult>   // passes expiredAt
  verifyWebhook(payload: unknown): Promise<{ orderCode: number }>                       // signature; AppError 400
  getPayment(orderCode: number): Promise<ProviderPayment>                               // normalized, section 5.1
}
type ProviderPayment = { status: 'pending' | 'paid' | 'canceled' | 'expired'; amount: number; amountPaid: number; references: string[] }
```

7.1. The PayOS adapter is the only place that knows the PayOS names and statuses. A PayOS error becomes `EXTERNAL_SERVICE_ERROR` (`502`) and a timeout `SERVICE_TIMEOUT` (`504`).
7.2. The client gets its own timeout `PAYOS_TIMEOUT_MS` (default 5,000 ms) instead of the global `HTTP_TIMEOUT_MS` (30,000), so a slow PayOS does not hold a request or a job (decision D4). The duration of every PayOS call is logged, so the value can be tuned on the sandbox.
7.3. The description sent to PayOS is short; the limit (9 characters for a bank account not linked through payOS) is checked on the sandbox (requirements, section 7).
7.4. `PaymentService` receives one `IPaymentProvider` through the token `BILLING_TOKENS.IPaymentProvider` (registered as `PayOSProvider` in `billing.di.ts`). The payment method is what the user chooses (`bank_transfer`); PayOS is only how that method is served, so there is no provider name, no method-to-provider table and no registry while there is one provider. When a second method arrives (`momo`, `zalopay`: each wallet is its own method), a registry that maps a method to its provider is added then, and the interface does not change.

## 8. The API After the Change

| Route | Change | Status codes |
| :--- | :--- | :--- |
| `GET /credit-package` | Mapped (`id`, `amount`, `points`, `isActive`) (C9) | `200` |
| `POST /credit-package` | Permission `CREDIT_PACKAGE:CREATE`, bounds, mapped (C4, C9) | `201`, `403`, `422` |
| `POST /payment` | New order code; link with the expiry; one pending per user, package and method; the field is `expiresAt` (C11) | `201` new, `200` reused; `404`, `400`, `422`, `502`, `504` |
| `GET /payment/:id` | Mapped, read only, `404` for a foreign or missing payment; the field is `expiresAt` (C2, C3, C11) | `200`, `404` |
| `POST /payment/webhook/payos` | Path unchanged; `400` / `500` / `200` (C1) | |
| `GET /credit-log` | `data` array and `meta` as the other lists (C10); honours `sortOrder` | `200` |
| Socket `payment:updated` (C8) | `{ paymentId, status }` to `user:<id>` | |

C10 (new): `GET /credit-log` returns `data: [...]` and `meta: { page, limit, total, ... }` through `ResponseTransformer.paginate`, like `GET /forecast`; today it nests `data.data` and `data.pagination`. The frontend credit history reads the new shape in the same frontend change as C8 and C9.

## 9. Credit Packages

9.1. `amount` an integer from 1,000 to **10,000,000** VND; `points` an integer from 1 to **10,000** (decision D1). The bounds are in the validation (`422`) and in the schema.
9.2. The permission `CREDIT_PACKAGE:CREATE` follows the pattern of `seed.ts` (a permission group `CREDIT_PACKAGE` with the permission); `pnpm billing:migrate` adds it to an existing database and attaches it to the admin group (reviewed by the owner before it is run).
9.3. `GET` stays public and lists only active packages in ascending price. No edit or deactivate route (out of scope).

## 10. Logging

Structured lines through `logger`, with fields and without payloads, signatures or personal data:

| Event | Level | Fields |
| :--- | :--- | :--- |
| webhook received | info | `orderCode` |
| bad signature | warn | no payload |
| payment settled or closed | info | `orderCode`, `paymentId`, `from`, `to`, `source` |
| settle error | error | `orderCode`, the cause |
| amount not covered | warn | `orderCode`, `amount`, `amountPaid` |
| reconcile run | info | `scanned`, `settled`, `closed`, `errors`, `durationMs` |
| PayOS call | info | `orderCode`, `operation`, `durationMs` |
| legacy refund fallback (6.2) | warn | `refId`, `action` |

## 11. Errors of the Module

Every `AppError` of billing passes an `ERROR_CODES` code with the matching status (the catalog of code and status is a later ticket, row 17 of the backlog):

| Case | Status | Code |
| :--- | :--- | :--- |
| package or payment not found | `404` | `NOT_FOUND` |
| package inactive | `400` | `BUSINESS_RULE_VIOLATION` |
| not enough credit | `400` | `INSUFFICIENT_BALANCE` |
| bad webhook signature | `400` | `BAD_REQUEST` |
| unknown provider | `500` | `INTERNAL_SERVER_ERROR` |
| PayOS fails or times out | `502`, `504` | `EXTERNAL_SERVICE_ERROR`, `SERVICE_TIMEOUT` |

The `403` of the package route comes from the shared `hasPermission`, which answers `SYS_001` until the conventions ticket; the status is right and the test checks the status.

## 12. Commits and Scripts

| # | Commit | Content |
| :--- | :--- | :--- |
| 1 | `docs(billing): spec` | requirements, design, tasks |
| 2 | `test(billing): current behavior` | tests of the top up, the ledger rows of the six callers (recorded for AC12), the three existing tests kept |
| 3 | `refactor(billing): structure and dependencies` | `WalletService`, `public.ts`, `billing.di.ts`, the six callers, `adjustBalance`, names, mappers, `any` removed, dead fields and the duplicate index removed, package mapper (C9 shape), error codes (section 11) |
| 4 | `fix(billing): payment and package behavior` | the adapter interface, settle, webhook, job, statuses, indexes, permission and bounds, refund by the charged amount, the transition rule, socket, C10, scripts, documents |

Scripts (read only unless said): `pnpm billing:check` prints duplicates for each future unique index and the accounts whose balance differs from the sum of their ledger, and the `success` payments without exactly one ledger row (AC13, AC14); `pnpm billing:migrate` (idempotent, reviewed by the owner) renames `expiredAt` to `expiresAt` in the payments and adds the permission (section 9.2). The owner runs the first on each environment before the indexes are built.

## 13. Tests (map to the acceptance criteria)

`tests/integration/billing/package.test.ts` (AC7), `tests/integration/billing/payment.test.ts` (AC5, AC6) and `tests/integration/billing/payment-settle.test.ts` (AC1, AC2, AC3, AC13, AC15), `tests/integration/billing/reconcile.test.ts` (AC4, with a fake provider and a fake clock), `tests/integration/billing/wallet.test.ts` (AC8 to AC10, 100 parallel charges, the refund, the unique index), `tests/integration/billing/callers.test.ts` (AC12), `billing-credit-log.test.ts` (C10, `sortOrder`), `src/modules/billing/payment/adapters/payos.provider.test.ts` (the mapping of section 5.1, the errors of 7.1). A fake provider is registered under `BILLING_TOKENS.IPaymentProvider`. Coverage of `billing` at least 80 percent of lines (AC17).

## 14. Alternatives Considered

| Option | Why not |
| :--- | :--- |
| Decide a payment by the amount of the webhook | The webhook amount is the amount of one transfer; settle asks PayOS |
| Poll from the page or ask PayOS when the page reads the payment | Two more paths for one fallback; the socket plus the job is enough |
| `setInterval` in the process for the job | Runs once per instance and cannot be seen; the project already has BullMQ |
| Three or five statuses | Three would call a cancel `expired`; `failed` cannot be observed and the frontend does not handle it |
| A `wallets` collection now | Moves money data and every reader of `balance`; deferred (decision of 2026-11-26) |
| Outbox or saga | One database and one transaction today; revisit when `billing` has its own database |
| An error catalog now | It touches the 173 call sites of the project; a later ticket |
| `min` on `balance` | Update validators do not run for `$inc` |
| Keep the name `expiredAt` | A past tense for a future time; one script and one frontend field fix it |

## 15. Migration, Risks and Decisions

| Risk | Mitigation |
| :--- | :--- |
| A unique index fails on existing duplicates | `pnpm billing:check` first; the owner decides what to do with a duplicate |
| The permission is missing in a deployed database | The seed for a new one; `billing:migrate` for an existing one; until then the route answers `403` for everyone, which is safe |
| **C9 and C10 change the shape of two responses** (`_id` to `id`, the list envelope) | The backend and the frontend change must be released together (the frontend branch is ready before the backend merge), or the package screen and the credit history break between the two deploys (decision D7) |
| Old pending payments (created before the change) have no unique-partial conflict, but a user can have two pending ones | The index build fails if duplicates exist; the script reports them first |
| More than 20 payments stay pending for long | The oldest are read first; the cap and the interval are constants to tune |
| The first PayOS answers differ from the documents | The four checks of requirements section 7 on the sandbox, before the merge |

Decisions for the owner:

| # | Decision | Proposal |
| :--- | :--- | :--- |
| D1 | Bounds of a package | `amount` 1,000 to 10,000,000 VND; `points` 1 to 10,000 |
| D2 | Job: interval, minimum age of a payment, cap, window, time budget of a run | 60 s, 30 s, 20, 24 h, 45 s (**decided**) |
| D3 | Legacy refund fallback (6.2) | Keep it until the attempts of the deploy day are closed |
| D4 | New environment variable `PAYOS_TIMEOUT_MS` | Default 5,000 ms (**decided**, tuned on the sandbox) |
| D5 | `POST /payment` answers `200` when it returns an open payment, `201` when it creates one | Yes |
| D6 | Name of the expiry field | **Rename `expiredAt` to `expiresAt`** (decided): `billing:migrate` renames it in the payments, the response and the frontend type use the new name (C11) |
| D7 | Release order of the backend and the frontend change | Merge both on the same day, the frontend branch first ready |

## 16. Documents Affected

`04-business-logic/02-payment-and-credit.md`, `08-integration-contracts/02-error-codes.md` (known deviations), `08-integration-contracts/01-api-conventions.md` (the list envelope), `08-integration-contracts/03-endpoint-index.md`, `03-architecture/01-security-and-rbac.md` (gaps), `03-architecture/03-data-persistence.md` and `06-data-dictionary.md`, `03-architecture/05-queues-and-realtime.md` (the new queue, job and event), `09-operations/01-configuration-reference.md` (`PAYOS_TIMEOUT_MS`), `plan/technical-debt.md`, `plan/backlog.md` (the error catalog item in row 17), `06-testing/02-test-plan.md`.
