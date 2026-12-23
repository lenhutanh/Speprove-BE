# Admin Payment: Design

> Requirements: [requirements.md](./requirements.md) (AC1 to AC25). Each section says which repository it changes.
> Status: **Approved** (2026-12-23).

---

## 1. Overview

```mermaid
flowchart LR
    P["/admin/payments<br/>tabs and table"] --> D["Payment dialog<br/>details, check again"]
    P --> L["/admin/accounts/[id]<br/>learner page"]
    D --> L
    A["/admin/accounts"] --> L
    L --> T["Credit history"]
    L -->|"search by email"| P
```

1.1. The backend adds four routes to `billing`: the payment list, its counts by status, the check with PayOS, and the ledger of one learner. No model field is added.

1.2. The check reuses the code of the webhook and the job. `settle` is split so that both callers share the part that applies the answer of PayOS; there is no second path that grants credit.

1.3. Alternatives rejected:

- **A page per payment.** Every field is already in the list row and a payment has no children, so a page adds a route and a request for nothing.
- **The ledger inside the payment dialog.** It would show the history of a person under one payment. The dialog links to the learner page instead.
- **`$lookup` from payments to accounts.** One query, but `billing` would read the collection of `account`, which the module rules forbid.

## 2. Backend

### 2.1. Routes

| Method | Path                   | Permission        | Answer                              | AC          |
| :----- | :--------------------- | :---------------- | :---------------------------------- | :---------- |
| GET    | `/payment/all`         | `PAYMENT:LIST`    | Page of `AdminPaymentResponseDto`   | AC1 to AC4  |
| GET    | `/payment/summary`     | `PAYMENT:LIST`    | `PaymentSummaryDto`                 | AC6         |
| POST   | `/payment/:id/recheck` | `PAYMENT:UPDATE`  | `PaymentRecheckDto`, `200`          | AC7 to AC11 |
| GET    | `/credit-log/all`      | `CREDIT_LOG:LIST` | Page of `AdminCreditLogResponseDto` | AC21        |

`/payment/all` and `/payment/summary` are declared before `/payment/:id`, which keeps its behavior (AC5).

### 2.2. Requests

- `GET /payment/all`: `page`, `limit`, `search`, `status`, `from`, `to`. `from` and `to` are ISO date-times with an offset, both included, compared with `createdAt`. `from` after `to` answers `422`. The order is fixed: `createdAt` descending.
- `GET /payment/summary`: the same `search`, `from` and `to`.
- `POST /payment/:id/recheck`: no body.
- `GET /credit-log/all`: the query of `GET /credit-log`, plus `userId` (required).

### 2.3. Answers

```ts
type AdminPaymentResponseDto = {
  id: string
  orderCode: number
  user: { id: string; email: string; fullName: string } | null
  amount: number
  points: number
  method: string
  status: string
  description: string
  externalId: string
  bankReferences: string[]
  createdAt: Date
  expiresAt: Date
  paidAt: Date | null
}

type PaymentSummaryDto = { total: number; pending: number; success: number; canceled: number; expired: number }

type PaymentRecheckDto = {
  payment: AdminPaymentResponseDto
  result: 'settled' | 'closed' | 'unchanged'
  provider: { status: string; amountPaid: number } | null
}
```

`provider` is `null` only for a payment that was already `success`, because PayOS is not called (AC10).

### 2.4. Files

| File                                                        | Change                                                                                                                       |
| :---------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| `billing/payment/payment.validation.ts`, `payment.type.ts`  | `PAYMENT_LIST` (`defineList`), the list and summary schemas with the check of the range                                      |
| `billing/payment/payment.dto.ts`, `payment.mapper.ts`       | The three DTOs; `toAdminResponse(payment, user)`                                                                             |
| `billing/payment/payment.repository.ts` and its interface   | `listMatching` and `countByStatus`                                                                                           |
| `billing/payment/payment-admin.service.ts` (new)            | List, summary and recheck. `PaymentService` keeps the learner flow                                                           |
| `billing/payment/payment.service.ts`                        | `settle` split and `recheck(payment)` added (2.6)                                                                            |
| `billing/payment/payment.constants.ts`                      | `SETTLE_SOURCE.ADMIN`                                                                                                        |
| `billing/payment/payment.controller.ts`, `payment.route.ts` | Three handlers and routes                                                                                                    |
| `billing/payment/payment.model.ts`                          | Index `{ createdAt: -1, _id: -1 }` for the list of every learner                                                             |
| `billing/wallet/credit-log.*`                               | `ADMIN_CREDIT_LOG_LIST`, its schema, handler and route. New `credit-log-admin.service.ts` (2.5.5); `getList` does not change |
| `account/account.service.ts`, `account.repository.ts`       | `findSummaries(ids)` and `findIdsBySearch(search)` (2.5)                                                                     |
| `src/scripts/seed.ts`                                       | The two permission groups of 2.8                                                                                             |

### 2.5. Learner of a payment and search

2.5.1. `AccountService.findSummaries(ids)` answers a map of `{ id, email, fullName }`, deleted accounts included. The admin service calls it once per page with the distinct `userId` values, so a page costs one more query. An id that is not found gives `user: null` (AC4). It carries the email, so it is for admin answers only (D7).

2.5.2. `AccountService.findIdsBySearch(search)` answers the ids whose email or name holds the text, deleted accounts included. It reads at most 500 (`MAX_READ`), and answers `400` when it reaches that number (AC3).

2.5.3. The search becomes one condition: `userId` in those ids, or, when the text is a number or holds `SP` followed by a number, `orderCode` equal to that number. The service turns the request into a `PaymentMatch` (ids, order code, dates) and the repository turns that into the filter of both the list and the counts, so they cannot disagree. Only the repository uses Mongoose.

2.5.4. The counts are one aggregate that groups by status, with the filter of 2.5.3; the total is their sum. One read of the matching payments instead of four.

2.5.5. `credit-log-admin.service.ts` (a file of its own, because `account` loads `CreditLogService` through `billing/public.ts`) serves `GET /credit-log/all`. It answers `AdminCreditLogResponseDto`: `CreditLogResponseDto` plus `actor: { id, fullName } | null` (`fullName` is `null` when the account no longer exists) and `orderCode: number | null`. `actor` is read from `createdBy` of the ledger row with `findSummaries`; `orderCode` from the payments whose ids are the `refId` of the top-up rows of the page. That is two more queries for a page, and no new field in the database. `GET /credit-log` of the learner does not carry them.

### 2.6. Check again

```mermaid
sequenceDiagram
    participant FE
    participant A as PaymentAdminService
    participant S as PaymentService
    participant PayOS

    FE->>A: POST /payment/:id/recheck
    A->>A: read the payment (404 if missing)
    alt already success
        A-->>FE: unchanged, provider null
    else
        A->>S: recheck(payment)
        S->>PayOS: getPayment(orderCode)
        S->>S: applyRemote: markPaid, close or nothing
        S-->>A: result, provider status, amountPaid
        A->>A: read the payment again, log the check
        A-->>FE: payment, result, provider
    end
```

- `settle(orderCode, source)` becomes: read the payment, call PayOS, `applyRemote(payment, remote, source)`. Its behavior and its tests do not change. `recheck(payment)` calls PayOS and the same `applyRemote` with the source `admin`.
- `markPaid` is already a conditional update with the ledger row in one transaction, so a check beside the webhook or the job grants once (AC8). The socket event and the notification come from `markPaid` too.
- A `canceled` or `expired` payment that PayOS still reports as unpaid stays as it is: the allowed changes do not include it, and the result is `unchanged`.
- An underpaid transfer is seen from `provider.amountPaid`, which is above 0 and below `payment.amount` (AC9).

### 2.7. Errors

| Case                                                     | Answer                                                                   |
| :------------------------------------------------------- | :----------------------------------------------------------------------- |
| Unknown payment                                          | `404` `NOT_FOUND`                                                        |
| Search matches 500 learners or more                      | `400` `BAD_REQUEST`                                                      |
| Bad range, bad id, `userId` missing on `/credit-log/all` | `422`                                                                    |
| PayOS fails, PayOS too slow                              | `502` `EXTERNAL_SERVICE_ERROR`, `504` `SERVICE_TIMEOUT`; nothing changes |

### 2.8. Permissions

The resource of a code is the name of its model, and each resource has its own permission group (AC17). The same strings are used in the seed, in `hasPermission` and in `src/constants/permission.ts`.

| Model       | Permission group           | Code                    | Name                     | Guards                                     |
| :---------- | :------------------------- | :---------------------- | :----------------------- | :----------------------------------------- |
| `Payment`   | Quản lý Giao dịch          | `PAYMENT:LIST`          | Danh sách Giao dịch      | `GET /payment/all`, `GET /payment/summary` |
| `Payment`   | Quản lý Giao dịch          | `PAYMENT:UPDATE`        | Kiểm tra lại Giao dịch   | `POST /payment/:id/recheck`                |
| `CreditLog` | Quản lý Lịch sử credit     | `CREDIT_LOG:LIST`       | Danh sách Lịch sử credit | `GET /credit-log/all`                      |
| `Account`   | Quản lý tài khoản (exists) | `ACCOUNT:VIEW` (exists) | Chi tiết tài khoản       | `GET /account/:id`, the learner page       |

There is no `PAYMENT:VIEW`: no route would check it, and the seed lists only codes that a route checks.

## 3. Frontend

### 3.1. Screens

| Route                  | Permission     | Screen                                                                |
| :--------------------- | :------------- | :-------------------------------------------------------------------- |
| `/admin/payments`      | `PAYMENT:LIST` | Status tabs with counts, filters, table, detail dialog (AC12 to AC16) |
| `/admin/accounts/[id]` | `ACCOUNT:VIEW` | Learner header and credit history (AC23 to AC25)                      |

3.1.1. **Giao dịch.** The status tabs with their counts, then the filter bar: search, from and to. The dates use the native date input through `Input`, since the project has no calendar component and two dates do not justify one. Columns: order code, learner, amount, credit, status, created, "Ghi nhận lúc". On a narrow screen the two dates and the credit are hidden; the dialog has them.

3.1.2. **Payment dialog.** Opens from "Xem chi tiết" in the row menu and from the order code. It shows the fields in groups (payment, learner, bank), the copy buttons, the link to the learner, and the button "Kiểm tra lại". The result is a line inside the dialog, so it stays readable:

| Result                                    | Text                                                  |
| :---------------------------------------- | :---------------------------------------------------- |
| `settled`                                 | Đã cộng {points} credit cho tài khoản                 |
| `closed`                                  | Giao dịch đã hủy hoặc hết hạn, đã cập nhật trạng thái |
| `unchanged`, `amountPaid` is 0            | Cổng thanh toán chưa ghi nhận tiền cho giao dịch này  |
| `unchanged`, `amountPaid` below the price | Chuyển thiếu: đã nhận {amountPaid} / {amount}         |
| `unchanged`, payment is `success`         | Giao dịch đã được cộng credit trước đó                |
| `502`, `504`                              | Không kết nối được cổng thanh toán, thử lại sau       |

3.1.3. **Learner page.** The header shows the avatar, name, email, group, status, balance and join date, and "Xem giao dịch". Below it is the credit history, with "Thực hiện bởi" and the order code of a top-up, whose search, filter and page are held in the address.

### 3.2. Files

| File                                                                                                     | Change                                                                                                                |
| :------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| `src/constants/permission.ts`                                                                            | `PAYMENT.LIST`, `PAYMENT.UPDATE`, `CREDIT_LOG.LIST`                                                                   |
| `admin/_components/admin-nav.ts`                                                                         | "Giao dịch" enabled with its permission                                                                               |
| `app/[locale]/admin/payments/page.tsx`, `app/[locale]/admin/accounts/[id]/page.tsx`                      | New pages with `PermissionGuard`                                                                                      |
| `features/billing/payment.{type,api,query}.ts`                                                           | `AdminPayment`, summary and recheck types; list, summary and recheck requests; the hooks                              |
| `features/billing/credit-log.{type,api,query}.ts`                                                        | The admin list                                                                                                        |
| `features/billing/hooks/use-payment-filters.ts`                                                          | Filters held in the address; turns the two days into the start and the end of the day in the time zone of the browser |
| `features/billing/components/admin/payment-{list-view,columns,filter-bar,status-tabs,detail-dialog}.tsx` | The payment screen.                                                                                                   |
| `features/billing/components/admin/credit-log-{list-view,columns}.tsx`                                   | The credit history                                                                                                    |
| `features/account/components/admin/account-detail-view.tsx`                                              | The learner page                                                                                                      |
| `features/account/components/admin/account-columns.tsx`                                                  | "Xem chi tiết" in the row menu (`ACCOUNT:VIEW`)                                                                       |

Reused: `DataTable`, `FilterBar`, `RowActions`, `StatusBadge` (it has the four payment statuses), `PageHeader`, `EmptyState`, `Dialog`, `useBreadcrumbLabel`. Shared and used by more than one screen: `ErrorState` (error with a retry), `InfoRow` (taken out of the QR dialog of the learner), and `AccountLink` with `AccountIdentity` in `features/account/components/admin/account-link.tsx` (the name of an account, a link with `ACCOUNT:VIEW`). The screens say "Tài khoản", never "Học viên". The learner's own `CreditLogTab` does not change: it is a list of cards with translated texts, the admin view is a table.

### 3.3. Data

- After a check, the payment list, the summary, the ledger and the account of the learner are invalidated.

## 4. Edge Cases

- **An admin without `ACCOUNT:VIEW`** still sees the name and email in the payment table, since a payment means little without its learner; the name is then plain text, not a link.
- **An admin's own learner page** opens like any other; it only reads.
- **A deleted learner**: the payment shows the name, and the learner page answers not found, because `GET /account/:id` hides deleted accounts.
- **The payment changes while the dialog is open** (webhook or job): the check answers the new state, and the dialog shows the payment of the answer.
- **Two admins check at once**: one gets `settled`, the other `unchanged` with a `success` payment.

## 5. Risks and Migration

- `settle` is the code that grants credit. The split is done first, with the tests of `payment-settle.test.ts` and `reconcile.test.ts` green and unchanged, before anything new uses it.
- One new index on `payments`, built by the usual index sync. No data changes.
- A database that has data needs the two permission groups and the three permissions of 2.8 created on the "Quyền hạn" screen, with the exact codes. `Admin` receives them at once, and its admins hold them from their next token. Until then only a super admin sees the screens.
- Deploy the backend before the frontend: the screens need the new routes.

## 6. Tests

- [BE] `tests/integration/billing/payment-admin.test.ts`: list, filters, each kind of search, the 500 limit, a deleted account, the summary against the list, `401`, `403`, `404`, `422`; recheck for paid, underpaid, canceled, still pending, already `success` (PayOS not called), PayOS error and timeout, and a check beside a webhook.
- [BE] The ledger route: one learner only, `userId` required, `orderCode`, `actor` is the admin after a check and `null` after a webhook or the job, `401`, `403`. The route snapshot is updated.
- [FE] `payment-list-view.test.tsx` (the dialog included), `account-detail-view.test.tsx`, `admin-nav.test.ts`: states, permissions, each result of 3.1.2, the learner page; `use-payment-filters.test.ts` for the days.
