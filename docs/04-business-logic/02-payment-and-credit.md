# Payment & Credit Flow

> Learners buy credit packages through PayOS (QR bank transfer). Credit is added when PayOS confirms the payment, by the webhook or, if the webhook is lost, by a background job. Credit is deducted for practice and mock tests, and refunded when scoring fails. The rules and the reasons are in the [billing spec](../specs/billing/design.md).

## Data model

| Collection        | Role                                                                                                                                                                                                       |
| :---------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PricingRule`     | The points charged for one action, unique by `(type, part)`: `PRACTICE` parts 1 to 3, `MOCK` parts 1 to 3 and `MOCK` with `part` `null` for a whole mock test. Changed by an admin with `PUT /pricing/:id` |
| `CreditPackage`   | A package for sale: `amount` (VND, 1,000 to 10,000,000, a multiple of 100), `bonusPercent` (0 to 100), `points` (the credit, derived from the two), `status`                                               |
| `Payment`         | One payment: `orderCode` (unique), `status`, `expiresAt`, QR details, `paidAt`, `bankReferences` (set when paid)                                                                                           |
| `Account.balance` | The current credit balance. Changes only through `AccountService.adjustBalance`, called by `WalletService`                                                                                                 |
| `CreditLog`       | The ledger. Each change records `type` (`plus`/`minus`), `amount`, `balanceBefore`/`balanceAfter`, `refType` (`payment` / `usage` / `refund` / `manual` / `reward`) and `refId`                            |

**Rule:** every change to `balance` writes a `CreditLog` **in the same transaction**, through `WalletService` (`charge`, `grant`, `refund`). No other code changes a balance.

**Unique indexes:** one pending payment per user, package and method; one `bankReferences` value per payment; one ledger row per `(userId, refType, refId, type)` when `refId` exists. The database refuses a second credit or a second refund even if the code is wrong.

## Payment statuses

| Status     | Meaning                                                                                 |
| :--------- | :-------------------------------------------------------------------------------------- |
| `pending`  | The link is open                                                                        |
| `success`  | PayOS reports it paid for at least the stored amount; credit granted once               |
| `canceled` | PayOS reports `CANCELLED` or `FAILED`                                                   |
| `expired`  | PayOS reports `EXPIRED`, or the payment was pending more than 24 hours after its expiry |

Allowed changes: `pending` to any other status; `canceled` and `expired` to `success` (a late payment is credited); `success` never changes. Each change is a conditional update that names the allowed old statuses, so two writers cannot both win.

## Buying credits

```mermaid
sequenceDiagram
    participant FE
    participant API as PaymentService
    participant PayOS
    participant Job as Reconcile job (60 s)

    FE->>API: POST /api/v1/payment (packageId, method)
    API->>PayOS: createPaymentLink(orderCode, amount, expiredAt = now + 15 min)
    API-->>FE: 201 payment (QR, account number, expiresAt)
    Note over FE: User makes the bank transfer
    PayOS->>API: POST /api/v1/payment/webhook/payos
    API->>API: verify signature (400 if bad)
    API->>PayOS: getPayment(orderCode)
    API->>API: Transaction: pending to success + grant points + ledger row
    API-->>FE: socket payment:updated {paymentId, status}
    Job->>API: pending payments older than 30 s: same settle
```

- `POST /payment` answers `201` for a new payment and `200` when it returns the open payment of the same package and method (valid for at least 3 more minutes). An older pending payment is settled and closed first.
- `orderCode = Date.now() * 100 + counter` (the counter is per process, modulo 100).
- `returnUrl` and `cancelUrl` are `${APP_URL}/payment/result` and `/payment/cancel`.
- `GET /payment/:id` reads the database only and answers `404` for a foreign or missing payment.

## Settle

`PaymentService.settle(orderCode, source)`, with `source` `webhook`, `job` or `create` (only logged). A check by an admin (`source` `admin`) runs steps 2 to 5 on a payment it has already read:

1. Read the payment; unknown order returns `unknown`, a `success` payment returns `unchanged`.
2. Ask PayOS (`getPayment`) **before and outside** the transaction, so a transaction retry never calls the network.
3. `paid` and `amountPaid >= amount`: one transaction updates the payment to `success` and grants the stored points with a ledger row. A second settle finds nothing to update and changes nothing.
4. `canceled` or `expired`: conditional update.
   Whatever the status, an `amountPaid` above 0 and below `amount` is kept on the payment. Once the payment has expired, staff are notified about it ([queues](../03-architecture/05-queues-and-realtime.md), section 7.4).
5. After the commit the user gets the socket event `payment:updated`; losing the event loses no state.

The amount of the webhook is not used: it is the amount of one bank transfer.

## Webhook answers

`POST /payment/webhook/payos`: `400` for a bad signature, `500` (or the status of the PayOS error, `502` / `504`) when settle fails, `200` otherwise, including an unknown order and the sample of the PayOS dashboard. The design does not depend on PayOS sending the webhook again.

## The job

Queue `billing-queue`, job `billing:reconcile-payments`, repeated every 60 seconds by `upsertJobScheduler`. Each run reads at most 20 pending payments, oldest first, created more than 30 seconds ago and expired less than 24 hours ago, and settles them one after the other until 45 seconds have passed. Pending payments expired more than 24 hours ago are closed as `expired` without calling PayOS. With no pending payment there is no PayOS call. One log line per run: `scanned`, `settled`, `closed`, `errors`, `durationMs`.

## Admin: payments and credit history

| Route                       | Permission        | Does                                                                                                                                                                   |
| :-------------------------- | :---------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /payment/all`          | `PAYMENT:LIST`    | Payments of every learner, newest first. `search` (order code, a pasted transfer note with `SP…`, or part of an email or name), `status`, `from`, `to` (creation date) |
| `GET /payment/summary`      | `PAYMENT:LIST`    | The number of payments in each status, for the same search and dates                                                                                                   |
| `POST /payment/:id/recheck` | `PAYMENT:UPDATE`  | Asks PayOS about a payment again                                                                                                                                       |
| `GET /credit-log/all`       | `CREDIT_LOG:LIST` | The ledger of one learner (`userId` is required), with who caused each row and the order code of a top-up                                                              |

- The check is for a payment that the webhook missed and the job no longer reads: closed, or more than 24 hours past its expiry. It grants credit only when PayOS reports the full amount, through the same update as the webhook, so it cannot grant twice. A `success` payment is answered without a call to PayOS.
- The answer holds the payment, `result` (`settled`, `closed`, `unchanged`) and what PayOS reports (`status`, `amountPaid`), so an underpaid transfer can be explained.
- **Audit:** the ledger row of a grant has `createdBy`: the admin after a check, `null` after the webhook or the job. A check that grants nothing is only in the server log.

## Deducting credits

| When                                                                       | Where                    | Cost                                                                                   |
| :------------------------------------------------------------------------- | :----------------------- | :------------------------------------------------------------------------------------- |
| Creating a practice attempt                                                | `AttemptService.submit`  | The `PRACTICE` rule of the question's part (seed: P1 5, P2 20, P3 10)                  |
| Creating a mock test                                                       | `MockTestService.create` | The `MOCK` rule of the test type (seed: P1 40, P2 20, P3 50, whole test 100)           |
| A milestone test taken again in the same stage after one that did not pass | `PathTestService.start`  | The `MOCK` rule of the whole test; `descriptionKey` `credit_log.milestone_test_deduct` |

- The attempt is created first and charged next in the same transaction, so the ledger row points to the attempt (`refId` = attempt id). A failed charge removes both.
- Attempts inside a mock test are **not** charged again, since the test was already charged.
- `WalletService.charge` reads the current price from `PricingService` and fails with `INSUFFICIENT_BALANCE` (400) when the balance is too low. A missing rule fails the charge with a server error (`SYS_001`): the service is never given for free and no price is kept in the code. The database must be seeded with the 7 rules.
- Prices are read on every charge (no server cache), so a change by an admin is used by the next charge on every instance. The ledger row keeps the amount charged, and a refund returns that amount whatever the price is now.
- `GET /pricing` publishes the 7 rules and the learner screens read their prices from it; no price is written in the frontend.

## Refunds

A refund happens automatically, in the same transaction that marks a practice attempt or a mock test `FAILED` (`RefundService`). There is no re-score and no 24 hour wait. Details are in the [AI scoring flow](./01-ai-scoring.md#5-failures-retries-and-refunds).

- The `refundedAt` flag on Attempt or MockTest, combined with a `refundedAt: null` condition in the update, prevents refunding twice; the unique ledger index is the second guard.
- `WalletService.refund` finds the charge row (same user, `refType usage`, same `refId`) and writes a `plus` row with `refType: refund` and **the amount that was charged**. A charge written before the change (its `refId` is the question id) has no row for the attempt id: the caller passes `fallbackAction` and the wallet refunds the current price and logs a warning.
- A failed attempt of a mock test writes no row: its session was charged and is refunded as a whole.

## Rewards

The learning path gives credit back. A reward is a `plus` row with `refType: reward`, written by `WalletService.grant` in the transaction that saves the path.

| Reward                                                     | Credit                        | `refId`                     | `descriptionKey`              |
| :--------------------------------------------------------- | :---------------------------- | :-------------------------- | :---------------------------- |
| The last session with new questions of a stage is done     | 10                            | id of the stage             | `credit_log.step_reward`      |
| The Mini test of a stage, or the test that takes its place | 10                            | `testRewardId` of the stage | `credit_log.mini_test_reward` |
| A milestone test reaches bands not rewarded before         | 50 for each band, at most 100 | id of the test              | `credit_log.milestone_reward` |

- Two requests at the same time give one reward: the path is saved under a revision check first, and the unique ledger index is the second guard.
- Every session with new questions holds scored answers, so a reward always needs answers the learner paid for.
- A stage that was started in the first version of the path has no Mini test. It pays 20 at once, with its last session.
- A milestone test that passes several bands at once writes one row. A band is paid once per learner, also after the level went down and up again; a band above the limit of 100 counts as paid.
- Placement test and Mini test are free, and so is the first milestone test (opened early by a qualifying stage score or normally at the milestone schedule) and one again after another finished stage. A paid milestone test is charged in the transaction that creates it, and only at the price the learner accepted (`acceptedPoints`, else `409`). It is never refunded because it cannot be lost: a failed answer is recorded again, and a test that ran out of time or had no words can be taken again without paying (`paidTryLeft`).

## Packages

The rate is a constant, `CREDIT_BASE_RATE`: 100 VND for 1 credit. A package adds a bonus percentage on top, and the service stores the total as `points = floor(amount / 100 * (100 + bonusPercent) / 100)`. A payment copies `amount` and `points` when it is created, so a later change of a package never changes a payment that exists, and a pending payment of a package that was changed or paused still grants the credit it stored.

A package has its own status, `CREDIT_PACKAGE_STATUS`: `DRAFT` (new, not for sale), `ACTIVE` (for sale) and `INACTIVE` (paused). `DRAFT` goes to `ACTIVE`; `ACTIVE` and `INACTIVE` go to each other; nothing goes back to `DRAFT`. `POST /payment` refuses a package that is not `ACTIVE` (`400`).

| Route                            | Permission              | Does                                                                             |
| :------------------------------- | :---------------------- | :------------------------------------------------------------------------------- |
| `GET /credit-package`            | public                  | `ACTIVE` packages by ascending price, `{ id, amount, bonusPercent, points }`     |
| `GET /credit-package/all`        | `CREDIT_PACKAGE:LIST`   | every package with `status` and `updatedAt`                                      |
| `POST /credit-package`           | `CREDIT_PACKAGE:CREATE` | creates a `DRAFT` from `{ amount, bonusPercent }`; `409` for a price that exists |
| `PUT /credit-package/:id`        | `CREDIT_PACKAGE:UPDATE` | changes `amount` and `bonusPercent` in any status                                |
| `PUT /credit-package/:id/status` | `CREDIT_PACKAGE:UPDATE` | `{ status }`: `ACTIVE` or `INACTIVE`                                             |
| `DELETE /credit-package/:id`     | `CREDIT_PACKAGE:DELETE` | deletes a `DRAFT` for good; `409` for another status                             |

## Scripts

| Command              | What it does                                                                                                                                                                                                                                                            |
| :------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm billing:check` | Read only. Prints the duplicates that would stop each unique index, the accounts whose balance differs from the sum of their ledger, and the `success` payments without exactly one ledger row. Exit code 1 when anything is found. Run it before the indexes are built |

## Related code

- `src/modules/billing/payment/`: `payment.service.ts`, `adapters/payos.provider.ts` (the only place that knows PayOS statuses; its own timeout `PAYOS_TIMEOUT_MS`), `payment.constants.ts`.
- `src/modules/billing/jobs/`: the producer that schedules the job and the consumer.
- `src/modules/billing/package/`, `src/modules/billing/pricing/` (`pricing.service.ts`, `pricing.model.ts`), `src/modules/billing/wallet/` (`wallet.service.ts`, `ledger-note.util.ts`); other modules import only `billing/public.ts`.
- `src/modules/account/account.service.ts`: `adjustBalance`.
- `src/modules/learning-path/path-sync.service.ts`: the rewards.
- Env: `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, `PAYOS_TIMEOUT_MS`, `APP_URL`.

## See also

- [Billing spec](../specs/billing/design.md)
- [AI scoring flow](./01-ai-scoring.md)
- [Architecture overview](../01-introduction/01-system-overview.md)
