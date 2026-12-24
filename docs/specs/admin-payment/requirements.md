# Admin Payment: Requirements

> Repositories: `speprove-be` (module `billing`, and a read method of `account`) and `speprove-fe` (`features/billing`, route `/admin/payments`). One spec for both; each criterion is marked [BE] or [FE].
> Status: **Approved** (2026-12-23), after a check against real use. AC22 was removed (D8), and AC23 to AC25 with the learner page (D11); their numbers are not used again.
> The payment flow itself is described in [payment and credit](../../04-business-logic/02-payment-and-credit.md) and the [billing spec](../billing/requirements.md).

---

## 1. Goal

Let an authorized admin see every payment and find the one a learner asks about, and ask PayOS again about a payment that was not credited, so that "I paid but got no credit" is answered without the database.

## 2. Context

2.1. A `Payment` holds the learner, `orderCode`, the package, the `amount` and `points` copied from the package, `status` (`pending`, `success`, `canceled`, `expired`), `expiresAt`, `paidAt`, `bankReferences` and the PayOS link id. The routes today are the webhook, `POST /payment` and `GET /payment/:id`, which answers the owner only. No route lists payments. The menu item "Giao dịch" exists and is disabled.

2.2. `PaymentService.settle` asks PayOS for the state of a payment and applies it. It grants credit at most once: the update names the allowed old statuses, and the ledger row is unique. A `canceled` or `expired` payment that PayOS reports as paid is still credited.

2.3. The reconcile job looks only at `pending` payments, up to 24 hours after their expiry. A payment that is closed, or older than that, is settled only if PayOS calls the webhook again. This is the gap that an admin needs to close by hand.

2.4. The QR code carries the price, so a learner who scans it pays the exact amount. Less can arrive only when the learner types the account number and the amount by hand, which the payment screen allows. PayOS then reports the payment as underpaid, it stays `pending` here and later becomes `expired`, and the amount received is written to the log only.

2.5. `billing` must not read the account model. The email and name of a learner, and a search by them, go through the public service of `account`.

2.6. Every change of a balance has a ledger row (`CreditLog`) with the amount, the balance before and after, and a reference (`payment`, `usage`, `refund`, `manual`). `GET /credit-log` answers the ledger of the signed-in learner only, so an admin cannot see why a balance is what it is. `GET /account/:id` exists (`ACCOUNT:VIEW`) and no screen uses it.

## 3. User Stories

- As an admin, I want to see all payments, newest first, so that I know what is being bought.
- As an admin, I want to find payments by learner, order code, status and date, so that I can answer a learner who asks about a transfer.
- As an admin, I want to ask PayOS again about a payment that is not settled, so that a learner who paid gets the credit.
- As an admin, I want to see how many payments are in each status, so that I can open the ones I need and notice when too many are waiting.
- As an admin, I want to open a learner and see the credit history, so that I can explain a balance.

## 4. Acceptance Criteria

### 4.1. List

- **AC1.** [BE] An admin with `PAYMENT:LIST` gets the payments of every learner, paginated, newest first. Each row has `id`, `orderCode`, `user` (`id`, `email`, `fullName`), `amount`, `points`, `method`, `status`, `createdAt`, `expiresAt`, `paidAt`, `bankReferences`, `description` and the PayOS link id. It has no QR code and no receiving account.
- **AC2.** [BE] The list is filtered by `status` and by a range of the creation date (both ends included, each optional). A range whose start is after its end answers `422`.
- **AC3.** [BE] WHEN `search` is given THEN it matches any part of the order code (the digits alone, or a pasted transfer note that holds `SP` and the digits; an email in the search is not read as a note), or part of the email or name of the learner. A search that matches nothing answers an empty page. A search that matches 500 learners or more answers `400` and asks for a longer one, so that a list or a count is never silently incomplete.
- **AC4.** [BE] WHEN the account of a payment is deleted THEN the payment is still listed. The row carries what is known of the account, and `user` is `null` when nothing is.
- **AC5.** [BE] `GET /payment/:id` does not change: it answers the owner only, and `404` to anyone else, admins included.

### 4.2. Count by status

- **AC6.** [BE] An admin with `PAYMENT:LIST` gets, for the same search and dates as the list, the number of payments in each status and in all. The status filter does not change these numbers.

### 4.3. Check again with PayOS

- **AC7.** [BE] WHEN an admin with `PAYMENT:UPDATE` checks a `pending`, `canceled` or `expired` payment THEN the backend runs the same `settle` as the webhook and the job, and answers the payment after the check, what happened (`settled`, `closed` or `unchanged`), and the status and amount received that PayOS reports.
- **AC8.** [BE] WHEN PayOS reports the payment as paid in full THEN the stored `points` are granted once with their ledger row, and the learner gets the same socket event and notification as for a normal payment. Two checks at once, or a check beside the webhook or the job, grant once.
- **AC9.** [BE] WHEN PayOS reports less than the price THEN nothing is granted and the status does not change; the answer shows the amount received.
- **AC10.** [BE] WHEN the payment is `success` THEN nothing changes and PayOS is not called. An unknown payment answers `404`. WHEN PayOS fails or does not answer in time THEN `502` or `504`, and nothing changes.
- **AC11.** [BE] Each check writes one log line with the admin id, the payment id, the order code and the result.

### 4.4. Screen

- **AC12.** [FE] "Giao dịch" in the menu is enabled for `PAYMENT:LIST` and opens `/admin/payments`. Without the permission the item is hidden and the page is refused, as for the other admin screens.
- **AC13.** [FE] The table shows order code (as in the transfer note, "SP…"), account, amount in VND, credit, creation date and status. The creation dates are one control: its placeholder is "Từ ngày – đến ngày", it opens a calendar to choose the first and the last day, and it shows the chosen range. Search, filters and page are held in the address. Loading, empty, empty after a filter, a search that is too broad, and error with a retry each have their own state.
- **AC14.** [FE] The status filter is a select above the table, each status with its number of AC6, such as "Đang chờ (3)". The numbers follow the search and the dates.
- **AC15.** [FE] The order code opens a detail dialog with every field of AC1; the transfer note, the bank references and the PayOS link id can be copied. The account is plain text: there is no page to open (D11).
- **AC16.** [FE] "Kiểm tra lại" is offered only with `PAYMENT:UPDATE` and only on a payment that is not `success`, with a sentence that says what it does. It is disabled while it runs. The result is told in words, in a coloured alert in the place of that sentence: credit granted, closed, not paid yet, or underpaid with the amount received against the price. The list and the counts are then refreshed.

### 4.5. Ledger of a learner

- **AC21.** [BE] An admin with `CREDIT_LOG:LIST` gets the ledger of one learner, paginated, newest first, with the same search and filters as the learner's own list. Each row also says who caused it (`actor`: the account, or `null` for the system) and, for a top-up, the order code of its payment. The learner must be named: there is no list of every learner's ledger. `GET /credit-log` does not change.

### 4.6. Permissions and quality

- **AC17.** [BE] The resource of a code is the name of its model: `PAYMENT` for `Payment`, `CREDIT_LOG` for `CreditLog`. As for the other resources, each has its own permission group in the seed: "Quản lý Giao dịch" with `PAYMENT:LIST` and `PAYMENT:UPDATE`, and "Quản lý Lịch sử credit" with `CREDIT_LOG:LIST`. A database that already has data gets them from the "Quyền hạn" screen, not from `db:seed`, which wipes the database. [FE] The codes are in `src/constants/permission.ts`.
- **AC18.** [BE] Each new route answers `401` without a token and `403` without its permission.
- **AC19.** [BE] Integration tests cover AC1 to AC10, AC18 and AC21 with the fake payment provider. [FE] Component tests cover AC12 to AC16.
- **AC20.** [BE] The endpoint index, the security doc, the data dictionary (if an index is added), the payment document and `layout-and-index.md` describe the result.

## 5. Out of Scope

- Marking a payment as paid by hand: credit from a payment always comes from what PayOS reports.
- Adding or removing credit by hand, with a reason (D6).
- A list of payments for the learner. The learner has the transfer note in the bank app, and AC3 finds the payment from it.
- Refunding money, and completing or returning an underpaid transfer. The admin sees the amount and handles it outside the system.
- Canceling a pending payment, or changing its amount or package.
- One ledger list of all learners together, and a link from a ledger row to the practice attempt or mock test it paid for.
- Charts, revenue per package, comparison of periods: a later dashboard.
- Export to CSV or Excel.
- Any change to how a learner pays, to the webhook or to the job.

## 6. Decisions

- **D1 (Q1).** An admin can check a payment again with PayOS. It closes the gap of 2.3 and adds no new way to grant credit.
- **D2 (Q2).** The screen shows counts by status, in the status filter, and no money total. Revenue needs a clear period and a comparison, and here it would change with every search, so it belongs to the dashboard. The counts were tabs until 2026-12-24; every admin list now has its filters in one row.
- **D3 (Q3).** The date filter uses the creation date, because every payment has one. Cost: a payment created before midnight and paid after it counts for the day before. `paidAt` would not be better: it is the time the backend granted the credit, so a payment checked days later would count for the wrong day. The statement of PayOS stays the source for accounting.
- **D4 (Q4).** No export to CSV now.
- **D5.** Replaced by D11.
- **D6.** No manual change of credit in this feature. Real shops have one, for a goodwill gift or a mistake, but it creates credit from nothing, so it needs its own permission, a required reason and a record of who did it. It is a separate spec. Until then an underpaid transfer is returned by bank transfer, outside the system.
- **D7.** `GET /account/:id` answers the email, the balance, the status and the group, so it stays behind `ACCOUNT:VIEW` and is never opened to learners. A public profile (friends, community) would be a separate feature with its own route, its own DTO that lists only public fields (name, avatar and what the learner agrees to show), and its own page outside `/admin`.
- **D8.** The amount received is not stored, and there is no filter for underpaid payments. The QR code fixes the amount (2.4), so the case is rare; the check with PayOS (AC9) shows the amount received when a learner asks.
- **D9.** The screen does not name PayOS: the button is "Kiểm tra lại", the messages say "cổng thanh toán", and the link id is labelled "Mã cổng thanh toán". Another provider can be added without a change of the texts. The code and the logs keep the name.
- **D10.** Every credit can be traced: how much and when (the ledger row, never changed or deleted by the code), for what (the payment, its order code and bank references) and by whom (`createdBy` of the ledger row, which the repository already fills: the admin for a check, `null` for the webhook and the job). A check asks for no reason, because the proof is the answer of the payment provider, not the word of the admin.
- **D11.** The learner page (`/admin/accounts/[id]`) was removed on 2026-12-23. The owner found it nearly empty, and the payment screen answers what is needed. `GET /credit-log/all` (AC21) stays in the backend without a screen; every change of a balance is still written to the ledger (D10).
