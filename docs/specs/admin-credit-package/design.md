# Admin Credit Package: Design (Backend)

> Implements [requirements.md](./requirements.md). Repository: `speprove-be`. The screens are in `speprove-fe/docs/specs/admin-credit-package/`.
> Status: **Draft** (step 2, 2026-12-21). Waiting for approval.
> The status of a package is **its own**: `CREDIT_PACKAGE_STATUS` in `billing`. Nothing imports the status of `content` (`CONTENT_STATUS`). The values and the transition rules are the same on purpose (requirements 2.1.1), the code is separate so that `billing` and `content` stay independent modules.

---

## 1. Overview

The module `billing/package` gets a status (`DRAFT`, `ACTIVE`, `INACTIVE`), a unique price, and five routes (admin list, update, status, delete of a draft, plus the existing create and the public list reworked). A package has no name and no description (requirements D6): the price names it.

Alternatives considered:

- **Soft delete of any package:** rejected. The draft lifecycle gives a safe hard delete (a draft was never for sale, so no payment points at it) and keeps a package that was for sale forever (requirements D2). The soft-delete fields leave the model.
- **A shared status with `content`:** rejected by the owner and by the module rule: `billing` would import `content` internals.
- **A purchase count per package in the admin list:** rejected. Nothing needs it to run; it belongs to a dashboard (requirements, out of scope), and it would add a query on the payments and a method on `IPaymentRepository`.
- **The admin types the credit freely** (the first version of this spec): rejected (requirements D7). There is no rate to compare with, so two packages can disagree about what a dong is worth, and the screens cannot say that a package gives a bonus.
- **A name and a description per package:** rejected (requirements D6). A phone or e-wallet top-up shows amounts only, and the price is unique. Texts kept in `vi.json` and matched by price would break as soon as a price changes.

## 2. Backend Changes

### 2.1. Files

All under `src/modules/billing/package/` unless stated.

| File                                                      | Change                                                                                                                                                                                                                                                                                                              |
| :-------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `credit-package.constants.ts`                             | Add `CREDIT_PACKAGE_STATUS`, `CREDIT_PACKAGE_NEXT_STATUS`, `CREDIT_BASE_RATE` (100, VND for 1 credit), `CREDIT_PACKAGE_LIMITS` (`AMOUNT_MIN` 1,000, `AMOUNT_MAX` 10,000,000, `BONUS_PERCENT_MAX` 100, `POINTS_MAX` 200,000), `CREDIT_PACKAGE_MESSAGES`; `CREDIT_PACKAGE_PERMISSION` gets `LIST`, `UPDATE`, `DELETE` |
| `credit-package.model.ts`                                 | Add `bonusPercent` and `status`; drop `isActive` and `SOFT_DELETE_FIELDS`; unique index on `amount`                                                                                                                                                                                                                 |
| `credit-package-status.util.ts` (new)                     | `assertCanChangeStatus(from, to)` over `CREDIT_PACKAGE_NEXT_STATUS`                                                                                                                                                                                                                                                 |
| `credit-package.util.ts` (new)                            | `computePoints(amount, bonusPercent)` (2.2)                                                                                                                                                                                                                                                                         |
| `credit-package.validation.ts`                            | `createCreditPackageSchema`, `updateCreditPackageSchema` (same two fields), `updateCreditPackageStatusSchema`, `CREDIT_PACKAGE_LIST`                                                                                                                                                                                |
| `credit-package.dto.ts`, `credit-package.mapper.ts`       | `PublicCreditPackageResponseDto`, `AdminCreditPackageResponseDto`; `toPublic`, `toAdmin`                                                                                                                                                                                                                            |
| `credit-package.service.ts`                               | `getList` (public), `listAll` (admin), `create`, `update`, `setStatus`, `deleteDraft`, `getDetails`                                                                                                                                                                                                                 |
| `credit-package.controller.ts`, `credit-package.route.ts` | The routes of 2.5                                                                                                                                                                                                                                                                                                   |
| `../payment/payment.service.ts`                           | No change: it calls `getDetails`, whose rule changes (2.4)                                                                                                                                                                                                                                                          |
| `src/scripts/seed.ts`                                     | Permissions and the four packages (3)                                                                                                                                                                                                                                                                               |

The soft-delete fields were never read for packages, so removing them changes no behaviour; `BaseRepository` detects soft delete from the schema, so the model change is enough.

### 2.2. Model (AC1, AC9)

`CreditPackage`, from `createBaseSchema` (it gives `createdBy`, `updatedBy`, `createdAt`, `updatedAt`):

| Field          | Definition                                                                       |
| :------------- | :------------------------------------------------------------------------------- |
| `amount`       | Number, required, integer, 1,000 to 10,000,000, a multiple of `CREDIT_BASE_RATE` |
| `bonusPercent` | Number, required, integer, 0 to `BONUS_PERCENT_MAX`, default 0                   |
| `points`       | Number, required, integer, 1 to `POINTS_MAX`; **derived**, see 2.2a              |
| `status`       | String, enum `CREDIT_PACKAGE_STATUS`, required, default `DRAFT`                  |

`points` is the credit the package gives and is the field that the payment flow already reads (`creditPackage.points`), so `PaymentService` does not change. It is written by the package service and by nothing else: `points = Math.floor(amount * (100 + bonusPercent) / (CREDIT_BASE_RATE * 100))`, computed by one helper `computePoints(amount, bonusPercent)` in `credit-package.util.ts` (new) when a package is created or updated. A request never sends `points`. The base credit is an integer because `amount` is a multiple of 100; the bonus is rounded down to a whole credit (for 30,000 with 10%: 300 + 30 = 330).

- Index `{ amount: 1 }` **unique**. Every status counts, because a draft can become `ACTIVE`; deleting a draft frees its price. An existing database needs `pnpm db:sync-indexes`; the planned wipe and seed builds the collection with it.
- A second index `{ status: 1, amount: 1 }` serves the public list.

### 2.3. Status (AC6)

```
DRAFT     -> ACTIVE
ACTIVE    -> INACTIVE
INACTIVE  -> ACTIVE
```

`CREDIT_PACKAGE_NEXT_STATUS` holds this table. `assertCanChangeStatus(from, to)` returns when `from === to` (nothing changes, `200`) and throws `BUSINESS_RULE_VIOLATION` (`400`) when `to` is not in the table, as `assertCanChangeStatus` of `content` does; it is a small copy in `billing` (requirements, decision 1).

`CreditPackageService.setStatus(id, status)`:

1. `findById`; `404 NOT_FOUND` when missing.
2. `assertCanChangeStatus(current, status)`; the same status returns the package as it is.
3. `updateOne({ _id: id, status: current }, { status })`. A `null` result means another admin changed it between the read and the write: answer `BUSINESS_RULE_VIOLATION` (`400`), so two admins never overwrite each other.
4. One `logger.info` with the actor, the package id, `from` and `to`.

### 2.4. Service rules (AC3 to AC12)

- `getList()` (public): `listAll(CREDIT_PACKAGE_LIST, {}, { status: ACTIVE })`, mapped with `toPublic`.
- `listAll()` (admin): `listAll(CREDIT_PACKAGE_LIST)`, mapped with `toAdmin`. `CREDIT_PACKAGE_LIST` is `pagination: 'none'`, `cap: 100`, sorted by `amount` ascending. The cap is 100, as for the voice list; a shop has a handful of packages, so there is no limit on creating them.
- `create(data)` (AC4, AC9): the price is checked with `findOne({ amount })` for a clear `409 DUPLICATE_ENTRY` message; the write sets `status: DRAFT` and `points: computePoints(amount, bonusPercent)`. The unique index is the guard against two requests at once: a `isDuplicateKeyError` from the write is mapped to the same `409`.
- `update(id, data)` (AC5, AC9): `findById` (`404`), a price check that ignores the package itself, `updateById` with `amount`, `bonusPercent` and the `points` computed again, the same duplicate-key mapping, one log line. It is allowed in every status.
- `deleteDraft(id)` (AC7): `hardDeleteMany({ _id: id, status: DRAFT })`; when it deletes nothing, `findById` answers `404` for a missing package and otherwise `409 CONFLICT` (`Only a draft can be deleted`). One conditional delete, so a package that is activated at the same moment is never deleted.
- `getDetails(id)` (used by `PaymentService.create`): `404` for a missing package, `BUSINESS_RULE_VIOLATION` for a package that is not `ACTIVE` (the check was `isActive`) (AC11).
- Log line of a change (AC10): `logger.info('[CreditPackage] changed', { actorId, id, fields })` where `fields` is the list of field names that changed.

### 2.5. Endpoints

| Method and path                  | Auth                    | Request                    | Response                                                                         |
| :------------------------------- | :---------------------- | :------------------------- | :------------------------------------------------------------------------------- |
| `GET /credit-package`            | none                    | none                       | `200` active packages by ascending price, `{ id, amount, bonusPercent, points }` |
| `GET /credit-package/all`        | `CREDIT_PACKAGE:LIST`   | none                       | `200` every package, `{ id, amount, bonusPercent, points, status, updatedAt }`   |
| `POST /credit-package`           | `CREDIT_PACKAGE:CREATE` | `{ amount, bonusPercent }` | `201` the package (admin shape, `DRAFT`); `409`, `422`                           |
| `PUT /credit-package/:id`        | `CREDIT_PACKAGE:UPDATE` | `{ amount, bonusPercent }` | `200` the package; `404`, `409`, `422`                                           |
| `PUT /credit-package/:id/status` | `CREDIT_PACKAGE:UPDATE` | `{ status }`               | `200` the package; `400`, `404`, `422`                                           |
| `DELETE /credit-package/:id`     | `CREDIT_PACKAGE:DELETE` | none                       | `200` with no data; `404`, `409`                                                 |

- Order in the router: `/all` before `/:id`. `401` and `403` as for every admin route (security 3.1).
- Bodies are `.strict()`, as in pricing: another field answers `422`.
- `id` is validated with `objectIdSchema`.
- The admin shape holds `updatedAt` and **no** `createdBy` or `updatedBy`: those are admin account ids.
- Two DTOs and two mapper methods keep the public and the admin shapes apart; the service never returns the entity.

### 2.6. Permissions and seed (AC13)

`CREDIT_PACKAGE_PERMISSION` gets `LIST` (`CREDIT_PACKAGE:LIST`), `UPDATE` and `DELETE` beside `CREATE`, the group name stays. `seed.ts` inserts the three new permissions, adds them to the admin group, and creates the four packages as `ACTIVE`:

| Price   | Bonus percent | Credit (`points`) |
| :------ | :------------ | :---------------- |
| 10,000  | 0             | 100               |
| 30,000  | 10            | 330               |
| 50,000  | 15            | 575               |
| 100,000 | 20            | 1,200             |

The test helper gets a `createPackage` that sets a `status`.

## 3. Data Flow

```mermaid
sequenceDiagram
    participant Admin
    participant FE as Admin screen
    participant API as CreditPackageService
    participant DB as CreditPackage
    participant Pay as PaymentRepository

    Admin->>FE: add 30,000 d, bonus 10%
    FE->>API: POST /credit-package
    API->>DB: findOne amount, create status DRAFT
    API-->>FE: 201 draft
    Admin->>FE: Kích hoạt
    FE->>API: PUT /credit-package/:id/status { ACTIVE }
    API->>DB: updateOne where status = DRAFT
    API-->>FE: 200
    FE->>FE: invalidate admin list and public list
    Note over FE,DB: learner: GET /credit-package lists ACTIVE only, with price, bonus percent and credit
    Admin->>FE: open the list
    FE->>API: GET /credit-package/all
    API->>DB: listAll
    API-->>FE: packages with status
```

## 4. Error Handling and Edge Cases

| Case                                                                          | Answer                                                                                                    |
| :---------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| Duplicate price on create or update, or two requests at once                  | `409 DUPLICATE_ENTRY`; the unique index decides a race                                                    |
| Delete a package that is not a draft                                          | `409 CONFLICT`, the package stays                                                                         |
| Delete a draft that is activated in the same moment                           | The conditional delete removes nothing; the answer is `409`                                               |
| A transition that is not allowed (`DRAFT` to `INACTIVE`, anything to `DRAFT`) | `400 BUSINESS_RULE_VIOLATION`, nothing changes                                                            |
| The same status again                                                         | `200`, nothing changes                                                                                    |
| Two admins change the status at once                                          | One wins; the other gets `400` from the conditional update                                                |
| Update the price of a package that has payments                               | Allowed; the payments keep their own amount and points (AC8, AC12)                                        |
| A learner has a pending payment for a package that is then paused             | The payment settles when paid and grants the stored points; the QR cannot be re-opened (requirements 2.3) |
| The last `ACTIVE` package is paused                                           | The public list is empty; the payment screen shows its existing empty state                               |

## 5. Risks and Migration

- **No migration:** the data is wiped and seeded again (owner). `isActive` and the soft-delete fields disappear; the seed creates `status`. Any other database must be wiped or converted by hand: a package without `status` would not be `ACTIVE` and would not be sold.
- **Public DTO change:** `isActive` leaves `GET /credit-package`; `tests/integration/billing/package.test.ts` changes in the same work. The frontend (payment screen and landing page) reads this route and changes in its own spec; until it does, its types still expect `isActive`.
- **The unique price** needs the index: run `pnpm db:sync-indexes` on a database that is not rebuilt. Without it the application check still refuses a duplicate, but two requests at once could both succeed.
- **No audit table:** `updatedBy`, `updatedAt` and the log line only (requirements 5).

## 6. Acceptance Criteria Map

| AC         | Part                                |
| :--------- | :---------------------------------- |
| AC1, AC9   | 2.2 model and indexes, 2.4 `create` |
| AC2, AC3   | 2.4 lists, 2.5, 2.1 mapper          |
| AC4 to AC8 | 2.3, 2.4, 2.5                       |
| AC10       | 2.4 log line                        |
| AC11, AC12 | 2.4 `getDetails`, section 4         |
| AC13       | 2.6                                 |
| AC14, AC15 | tasks (step 3)                      |
