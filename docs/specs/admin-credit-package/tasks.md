# Admin Credit Package: Tasks (Backend)

> Implements [requirements.md](./requirements.md) and [design.md](./design.md), in `speprove-be`. The frontend tasks are in `speprove-fe/docs/specs/admin-credit-package/tasks.md` and start after the last task here. Do not commit unless the owner asks.
> The status of a package is its own (`CREDIT_PACKAGE_STATUS`): no task imports `CONTENT_STATUS`.

---

## 1. Setup

- [x] 1.1. Fetch, then create the branch `feat/admin-credit-package` from `feat/pricing` (rebased on the current `origin/main`, with admin vocabulary merged). The branch changes `seed.ts`, the route snapshot, the endpoint index and the billing docs, which pricing also changes, so a branch from `main` would conflict with it. Run `git fetch` and `git status` first

## 2. Backend: model, status, repository

- [x] 2.1. Constants: in `src/modules/billing/package/credit-package.constants.ts` add `CREDIT_PACKAGE_STATUS` (`DRAFT`, `ACTIVE`, `INACTIVE`) and its type, `CREDIT_PACKAGE_NEXT_STATUS`, `CREDIT_BASE_RATE` (100), `CREDIT_PACKAGE_LIMITS` (`AMOUNT_MIN`, `AMOUNT_MAX`, `BONUS_PERCENT_MAX`, `POINTS_MAX`), `CREDIT_PACKAGE_MESSAGES`; add `LIST`, `UPDATE`, `DELETE` to `CREDIT_PACKAGE_PERMISSION` (AC1, AC13)
- [x] 2.2. Model: in `credit-package.model.ts` add `bonusPercent` (integer, 0 to 100, default 0) and `status` (enum, default `DRAFT`), make `amount` a multiple of `CREDIT_BASE_RATE`, remove `isActive` and `SOFT_DELETE_FIELDS`, add the unique index `{ amount: 1 }` and the index `{ status: 1, amount: 1 }`; update `credit-package.type.ts` (AC1, AC9)
- [x] 2.2a. Credit helper: new `credit-package.util.ts` with `computePoints(amount, bonusPercent)` (`floor(amount / CREDIT_BASE_RATE * (100 + bonusPercent) / 100)`) and `credit-package.util.test.ts` (the four seed packages, a bonus of 0, a bonus that is rounded down, the bounds) (AC1)
- [x] 2.3. Status rule: new `credit-package-status.util.ts` with `assertCanChangeStatus(from, to)` (same status returns, a change not in the table throws `BUSINESS_RULE_VIOLATION`), plus `credit-package-status.util.test.ts` covering every pair of statuses (AC6)

## 3. Backend: API

- [x] 3.1. Validation and DTOs: `credit-package.validation.ts` (`createCreditPackageSchema` and `updateCreditPackageSchema` with `amount` (a multiple of `CREDIT_BASE_RATE`) and `bonusPercent`, both `.strict()` so `points` is refused; `updateCreditPackageStatusSchema`; `CREDIT_PACKAGE_LIST` with `pagination: 'none'`, cap 100, ascending `amount`), `credit-package.type.ts`, `credit-package.dto.ts` (`PublicCreditPackageResponseDto`, `AdminCreditPackageResponseDto`), `credit-package.mapper.ts` (`toPublic`, `toAdmin`; no `createdBy` or `updatedBy`) (AC1 to AC5)
- [x] 3.2. Service: in `credit-package.service.ts` write `getList` (public, `ACTIVE` only), `listAll` (admin), `create` (duplicate price, `DRAFT`, `points` from `computePoints`), `update` (`points` from `computePoints` again), `setStatus` (conditional update, one log line), `deleteDraft` (conditional hard delete, `404` or `409`), and change `getDetails` to refuse a package that is not `ACTIVE`; map `isDuplicateKeyError` to `409 DUPLICATE_ENTRY` (AC2 to AC12, AC10)
- [x] 3.3. Controller and routes: `credit-package.controller.ts` and `credit-package.route.ts` with `GET /` (public), `GET /all` (before `/:id`), `POST /`, `PUT /:id`, `PUT /:id/status`, `DELETE /:id`, each behind its permission (AC2 to AC7)
- [x] 3.4. Seed: in `src/scripts/seed.ts` create the permissions `CREDIT_PACKAGE:LIST`, `UPDATE`, `DELETE`, add them to the admin group, and create the four packages as `ACTIVE` (10,000 with 0%, 30,000 with 10%, 50,000 with 15%, 100,000 with 20%; the credit is 100, 330, 575 and 1,200). Do not run `pnpm db:seed` (it wipes the database) (AC13)

## 4. Backend: tests

- [x] 4.1. Update `tests/integration/billing/package.test.ts` and its helper (`createPackage` with a `status`): fixtures use `status`, the public list returns `{ id, amount, points }` for `ACTIVE` packages only (AC3, AC14)
- [x] 4.2. Add integration tests (same file or `package-admin.test.ts`) for: the admin list shows a draft and a paused package ; create makes a draft; the duplicate price on create and on update (`409`); two creates of one price at the same time; each allowed and refused transition and the same status (`200`); two status changes at once; update in every status; delete of a draft, delete of an `ACTIVE` and an `INACTIVE` package (`409`), delete of a missing one (`404`), the price of a deleted draft used again; delete and activate at the same time; `401` and `403` per route (AC2 to AC10, AC14)
- [x] 4.3. Add payment tests: a draft and a paused package are refused by `POST /payment`; an open payment of a package that is then paused cannot be re-opened but still settles with the stored points; changing the price does not change an existing payment (AC11, AC12, AC14)
- [x] 4.4. Update the route snapshot `tests/integration/main/__snapshots__/route-inventory.txt` (`GET /api/v1/credit-package/all`, `PUT /api/v1/credit-package/:id`, `PUT /api/v1/credit-package/:id/status`, `DELETE /api/v1/credit-package/:id`) (AC14)

## 5. Backend: docs

- [x] 5.1. Update `docs/08-integration-contracts/03-endpoint-index.md` (the four new routes, the new public shape, the route count 103 to 107), `docs/03-architecture/06-data-dictionary.md` (`CreditPackage` with `status`, no `isActive`, the unique index), `docs/04-business-logic/02-payment-and-credit.md` (the lifecycle, a package that is not `ACTIVE` is refused, the snapshot), `docs/03-architecture/01-security-and-rbac.md` (the new permissions), `docs/01-introduction/02-requirements.md` and `docs/layout-and-index.md` (a row for this spec) (AC15)
- [x] 5.2. Run the backend checks: `pnpm test`, `pnpm build`, `pnpm lint`, Prettier on the touched `.ts` files. Compare with the baseline of `feat/pricing` on the current `main` (811 tests passed and 1 skipped, 85 lint warnings, 0 errors, 3 known `tsc` errors in test files) and report any difference

## 6. Verification

- [ ] 6.1. Manual check by the owner on a database that is seeded again (or a database where the new permissions and packages are added by hand): call the routes of AC2 to AC7 with an admin token and with a token without the permission; try a duplicate price, a delete of an `ACTIVE` package and an invalid transition
- [ ] 6.2. Final summary: each AC1 to AC15 mapped to what was done, and anything left over

---

## Acceptance Criteria Coverage

| AC         | Tasks                   |
| :--------- | :---------------------- |
| AC1, AC9   | 2.1, 2.2, 3.1, 3.2, 4.2 |
| AC2, AC3   | 3.1, 3.2, 3.3, 4.1, 4.2 |
| AC4 to AC8 | 2.3, 3.2, 3.3, 4.2      |
| AC10       | 3.2                     |
| AC11, AC12 | 3.2, 4.3                |
| AC13       | 2.1, 3.4                |
| AC14       | 4.1 to 4.4              |
| AC15       | 5.1, 5.2                |
