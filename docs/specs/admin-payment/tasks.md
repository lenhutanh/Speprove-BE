# Admin Payment: Tasks

> Branch `feat/admin-payment` in `speprove-be` and `speprove-fe`. Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Status: **Code complete** (2026-12-23). Left for the owner: 3.3 and 3.4.
> Do not commit unless the owner asks. The backend tasks come first; the frontend depends on their contract.

---

## 1. Backend (`speprove-be`)

- [x] 1.1. Split `settle` into the read, the PayOS call and `applyRemote`, in `payment.service.ts`. No behavior change: `payment-settle.test.ts` and `reconcile.test.ts` stay green without an edit (AC8)
- [x] 1.2. `AccountService.findSummaries` and `findIdsBySearch`, with their repository methods; tests with a deleted account and the limit of 500 (AC3, AC4)
- [x] 1.3. `GET /payment/all`: `PAYMENT_LIST`, the check of the range, `AdminPaymentResponseDto` and its mapper, `payment-admin.service.ts`, controller, route before `/:id`, the index on `createdAt` (AC1 to AC5)
- [x] 1.4. `GET /payment/summary`: the counts by status, with the filter of the list (AC6)
- [x] 1.5. `POST /payment/:id/recheck`: `PaymentService.recheck`, `SETTLE_SOURCE.ADMIN`, `PaymentRecheckDto`, the log line (AC7 to AC11)
- [x] 1.6. `GET /credit-log/all`: `ADMIN_CREDIT_LOG_LIST`, `credit-log-admin.service.ts` with `actor` and `orderCode`, controller, route (AC21)
- [x] 1.7. The two permission groups and three codes of design 2.8 in `src/scripts/seed.ts`, the same strings in the routes (AC17, AC18)
- [x] 1.8. Integration tests of design section 6 in `tests/integration/billing/`, `route-inventory.txt` (AC18, AC19). The shape of the admin answers is checked in these tests, not in the response-shape snapshot
- [x] 1.9. Documents: endpoint index, security doc, data dictionary (index), payment document, `layout-and-index.md` (AC20)

## 2. Frontend (`speprove-fe`)

- [x] 2.1. `PAYMENT.LIST`, `PAYMENT.UPDATE` and `CREDIT_LOG.LIST` in `src/constants/permission.ts`, identical to the backend codes; "Giao dịch" enabled in `admin-nav.ts` (AC12, AC17). The address of the learner page is built from `route.adminAccounts`, as the other detail pages do
- [x] 2.2. Types, requests and hooks of the payment list, the summary, the check and the admin ledger, in `src/features/billing/` (AC13, AC14, AC16, AC24)
- [x] 2.3. `use-payment-filters.ts` with its test: filters in the address, a day to its start and end (AC13)
- [x] 2.4. Giao dịch screen: status tabs with counts, filter bar, columns, list view, page (AC12 to AC14)
- [x] 2.5. Payment dialog: fields, copy, link to the learner, the check and its results (AC15, AC16)
- [x] 2.6. Credit ledger table with search and the filter by kind (AC24)
- [x] 2.7. Learner page with the credit history and "Xem giao dịch", and "Xem chi tiết" in the accounts screen (AC23, AC25)
- [x] 2.8. Component tests of design section 6 (AC19)
- [x] 2.9. After the owner's review (2026-12-23): the two dates are one control (AC13); the learner page, its credit history and the links to it are removed (D11), which undoes 2.6, 2.7 and the link of 2.5

## 3. Verification

- [x] 3.1. Lint, type-check, format, tests, `pnpm deps` and build of both repositories, with no new error or warning against `main`
- [x] 3.2. The codes match: every new code of the seed is checked by a route and is in the web constants, and the reverse
- [ ] 3.3. The database in use holds the three permissions, created by the owner on the "Quyền hạn" screen (AC17)
- [ ] 3.4. Manual check by the owner in the browser: light and dark, narrow and wide, as a super admin, an admin and an account without the permissions; one real payment checked again with PayOS
- [x] 3.5. Final summary mapped to the acceptance criteria, and what is left over
