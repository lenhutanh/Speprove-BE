# Admin Credit Package: Requirements (Backend)

> Repository: `speprove-be`. The screens of this feature are the separate spec `speprove-fe/docs/specs/admin-credit-package/`; it depends only on the API contract of this spec and, once the work is done, on `docs/08-integration-contracts/03-endpoint-index.md`.
> Status: **Draft** (step 1, revised 2026-12-21: the draft lifecycle of the other content, no name or text, then the spec split in two). Waiting for approval. The decisions D1 to D6 of section 6 are applied; there is no open question.
> The price in credit of one action is the separate spec [pricing](../pricing/requirements.md) and is not touched here.
> The unit is called **credit** in text. The field keeps the name `points` in the model and the API. A package is a price plus a bonus percentage: the credit it gives is the base credit of the price (a fixed rate of 100 VND for 1 credit) plus the bonus percentage of it, rounded down.

---

## 1. Goal

Let an authorized admin manage the credit packages that learners buy (add as a draft, change, activate or pause, delete a draft) through the API, so that no one edits the seed to change the offer. A package is a top-up amount, as in a phone or e-wallet top-up: a price and a bonus percentage, with no name or text.

## 2. Context

2.1. A `CreditPackage` has `amount` (VND, 1,000 to 10,000,000), `points` (1 to 10,000), `isActive` and the soft-delete fields (which nothing uses). The module `billing/package` has two routes only: `POST /credit-package` (`CREDIT_PACKAGE:CREATE`) and the public `GET /credit-package` (active packages by ascending `amount`, at most 50). There is no route to read packages that are off, change a package, turn it on or off, or delete it.

2.1.1. **The other content has a draft lifecycle** (topic, question, voice, forecast): the statuses `DRAFT`, `ACTIVE` and `INACTIVE` (labels "Bản nháp", "Hoạt động", "Tạm dừng"); `DRAFT` goes to `ACTIVE`, `ACTIVE` and `INACTIVE` go to each other, nothing goes back to `DRAFT`; an admin creates a draft; only a draft can be deleted, with a hard delete that is refused with `409` for any other status. A package follows the same rules. Its status is defined in `billing` (`CREDIT_PACKAGE_STATUS`); `billing` does not import the status of `content`.

2.2. A payment copies `amount` and `points` from the package when it is created (`Payment.amount`, `Payment.points`) and keeps `packageId` only as a reference. Settling a payment grants the stored `points`, so changing a package never changes a payment that exists.

2.3. `PaymentService.create` reads the package with `getDetails`, which refuses a package that is missing (`NOT_FOUND`) or off (`BUSINESS_RULE_VIOLATION`) **before** it looks for an open payment of the same package. A learner who has a pending payment for a package that an admin then pauses cannot re-open that QR; a payment already made still settles. A draft was never for sale, so no payment can point at it.

2.4. Permissions are listed per module in `*.constants.ts` and created by `seed.ts`. Only `CREDIT_PACKAGE:CREATE` exists today. In this codebase `LIST` guards the admin list `GET /<resource>/all` ([security](../../03-architecture/01-security-and-rbac.md) 2.2); here such a route is needed, because the admin must see the packages that are off.

## 3. User Stories

- As an admin, I want to see every package, in every status, with how many times it was bought, so that I can decide what to keep, change or hide.
- As an admin, I want to add a package as a draft, change its price or its bonus percentage, and activate it when it is ready, so that I can adjust the offer without a deploy.
- As an admin, I want to pause and activate a package, and delete a draft I do not need, so that I can hide an offer without losing the payment history.
- As a learner, I want to be offered only the packages that are for sale, so that I never pick one that is refused.

## 4. Acceptance Criteria

### 4.1. The package

- **AC1.** A package has `amount` (VND), `bonusPercent` (a whole percentage of the base credit, 0 to 100) and `status` (`DRAFT`, `ACTIVE` or `INACTIVE`, replacing `isActive`), and the credit it gives, `points`, which the backend computes as `floor(amount / CREDIT_BASE_RATE * (100 + bonusPercent) / 100)` when the package is created or changed and stores (`CREDIT_BASE_RATE` is 100 VND for 1 credit, one constant of `billing`; D7). `amount` is a multiple of 100, so the base credit is an integer; the bonus is rounded down to a whole credit. The bounds: `amount` 1,000 to 10,000,000 and a multiple of 100, `bonusPercent` 0 to 100, and a total `points` of 1 to 200,000. A package has no name and no description. The model refuses a value out of bounds as well as the request. The soft-delete fields are removed from the model: no package is deleted softly.

### 4.2. Reading

- **AC2.** `GET /credit-package/all` needs `CREDIT_PACKAGE:LIST` and answers every package in every status by ascending `amount`, as `{ id, amount, bonusPercent, points, status, updatedAt }`. `401` without a login, `403` without the permission.
- **AC3.** The public `GET /credit-package` stays public and lists `ACTIVE` packages only, by ascending `amount`, as `{ id, amount, bonusPercent, points }` (no `status`: it is always `ACTIVE`; no `isActive`): no `updatedAt`, no admin id.

### 4.3. Changing (admin)

- **AC4.** `POST /credit-package` (`CREDIT_PACKAGE:CREATE`) takes `amount` and `bonusPercent`, creates a package with status `DRAFT` (D1), with `points` computed (AC1), and answers it. `422` for a value out of bounds, an `amount` that is not a multiple of 100, not an integer, or a field that is not listed.
- **AC5.** `PUT /credit-package/:id` (`CREDIT_PACKAGE:UPDATE`) changes `amount` and `bonusPercent` (both sent, no other field: `422`) and computes `points` again. `404` for an unknown package. It is allowed in every status. The change applies to payments created afterwards; a payment that exists is not changed (2.2).
- **AC6.** `PUT /credit-package/:id/status` (`CREDIT_PACKAGE:UPDATE`) takes `{ status }`, which is `ACTIVE` or `INACTIVE`. `DRAFT` goes to `ACTIVE`; `ACTIVE` and `INACTIVE` go to each other; `DRAFT` to `INACTIVE` answers `400` and changes nothing; the status the package already has answers `200` and changes nothing, as for the other content. `404` for an unknown package; `422` for any other target, `DRAFT` included (nothing goes back to `DRAFT`).
- **AC7.** `DELETE /credit-package/:id` (`CREDIT_PACKAGE:DELETE`) deletes a package for good, only when its status is `DRAFT`, in one conditional delete (D2). A package that is `ACTIVE` or `INACTIVE` is refused with `409` and stays; `404` for an unknown package. No payment can point at a draft (2.3).
- **AC8.** WHEN a package already has payments THEN it can still be changed and paused (D5) but not deleted, since it is not a draft; the payments stay and still settle.
- **AC9.** WHEN another package, in any status, has the same `amount` THEN create and update are refused with `409` (`DUPLICATE_ENTRY`) and nothing is written (D3). A draft that is deleted frees its price. The rule is also held by the database (a unique index on `amount`), so two requests at the same time cannot both succeed.
- **AC10.** Every change records who and when (`updatedBy`, `updatedAt` of the base schema) and writes one log line with the admin id, the package id and the fields changed.

### 4.4. Effect on learners

- **AC11.** WHEN a package is not `ACTIVE` THEN `POST /payment` for it is refused as it is today (2.3), and the public list does not show it.
- **AC12.** WHEN a pending payment exists for a package that is then changed or paused, and the learner pays it, THEN the payment settles and grants the credit it stored when it was created.

### 4.5. Data

- **AC13.** `seed.ts` creates the permissions `CREDIT_PACKAGE:LIST`, `CREDIT_PACKAGE:UPDATE` and `CREDIT_PACKAGE:DELETE` next to the existing one, adds them to the admin group, and creates the four seed packages as `ACTIVE`: 10,000 with a bonus of 0% (100 credit), 30,000 with 10% (330), 50,000 with 15% (575) and 100,000 with 20% (1,200). There is no migration script: the data is wiped and seeded again.

### 4.6. Quality

- **AC14.** Integration tests cover AC1 to AC12, including: the list shows a draft and a paused package and the public list does not, each transition and each refused transition, an update does not change a payment that exists, a pending payment of a changed or paused package still settles, a duplicate price (also two requests at once), the price of a deleted draft can be used again, delete of an `ACTIVE` and an `INACTIVE` package (`409`), delete of a draft that two requests send at once, `401`, `403`, `404`, `422`.
- **AC15.** The endpoint index, the route snapshot, the data dictionary, `02-payment-and-credit.md`, `01-security-and-rbac.md` and `layout-and-index.md` are updated. `pnpm check` shows no new error against `main`.

## 5. Out of Scope

- The price in credit of one answer or one mock test: [pricing](../pricing/requirements.md).
- A name, a description, a "popular" label, an icon or a display order for a package (the list is ordered by price), and any translation of them. A phone or e-wallet top-up shows the amounts only; a label can be added later as one field.
- A rate of exchange between VND and credit that the admin can edit or that is stored in the database: it is the constant `CREDIT_BASE_RATE` (D7). The rate also prices every action (pricing), so it is not changed from a screen.
- Revenue and the number of purchases per package, a payment list and filters: they belong to the admin payments screen (menu item "Giao dịch") and a later dashboard.
- A history table of package changes: only `updatedBy`, `updatedAt` and the log line.
- Discounts, coupons, a package that starts or ends at a given time, a package for one learner or one group, a limit of purchases per learner, a limit on the number of packages.
- Subscriptions and credit that expires.
- A change of the payment flow, PayOS, or of how an open payment of a paused package is reopened (2.3).
- Deleting a package that is `ACTIVE` or `INACTIVE`, and a soft delete: a package that was for sale stays so that the payments keep a package to point at; it is paused instead. Restoring a deleted draft.
- The screens: the spec `speprove-fe/docs/specs/admin-credit-package/`.

## 6. Decisions

Decided with the owner; any of them can still be changed.

- **D1. A package follows the draft lifecycle** of topic, question and voice (2.1.1, AC4, AC6): it is created as a draft, the admin checks it, then activates it. Cost: the status replaces `isActive`, so the public DTO and the learner types change, and the test that expects an active package after `POST` changes. The data is wiped and seeded again, so there is no migration.
- **D2. Only a draft can be deleted, for good** (AC7), as for the other content. A draft was never for sale, so nothing points at it; a package that was for sale is paused, never deleted. Cost: a paused package stays in the list for good.
- **D3. No two packages with the same price** (AC9): two identical prices mean nothing to a learner. The check covers every status, since a draft can be activated. Cost: two packages with the same price and different credit cannot exist.
- **D4. Pausing the last `ACTIVE` package is allowed.** A block in the backend would also stop an admin who replaces all packages in one session; the screen warns instead.
- **D5. A package that has payments can still be changed and paused** (AC8), because a payment keeps its own `amount` and `points`.
- **D6. A package has no name and no description.** It is a top-up amount, like a phone or e-wallet top-up, and its price is unique, so the price names it. A name or a label can be added later as one optional field.
- **D7. A fixed rate and a bonus percentage per package** (AC1). One constant says that 1 credit is 100 VND; a package adds a bonus percentage on top. The bonus is a real field, so the screens can say "+10%" and no package can give less than the base. Cost: a stored `points` that is derived (the payment flow reads it unchanged), computed in one place when a package is written, and a rule of rounding (down). If the constant changes later, packages must be written again. Alternatives rejected: the admin types the credit freely (no rate to compare with, two packages can disagree about what a dong is worth) and the admin types the bonus as a number of credit (exact, but a number that means little to a learner and does not scale with the price).

## 7. Numbering

The first version of this spec had one numbering for both repos. The backend criteria keep AC1 to AC12; the old AC20, AC21 and AC23 (backend part) are now AC13, AC14 and AC15. The old AC13 to AC19, AC22, AC23 (frontend part) and AC24 are in the frontend spec.
