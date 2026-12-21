# Pricing: Design (Backend and Frontend)

> Implements [requirements.md](./requirements.md). Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**).
> Status: **Draft** (step 2, revised after the security review, 2026-12-21). Waiting for approval.
> Decided with the owner: no `PRICING:LIST` (6.1) and no audit fields in the public response (2.5, section 7). The owner also decided there is no migration: the data will be wiped and seeded again, so the rules and the permission come from `seed.ts` only (section 3).

---

## 1. Overview

A new `pricing` sub-folder of the `billing` module holds a `PricingRule` collection (7 fixed rows, key `(type, part)`). `WalletService.charge` asks `PricingService` for the price instead of reading the `PRICES` constant. `GET /pricing` publishes the list; `PUT /pricing/:id` lets an admin change `points`. The frontend reads the list once through one query and every screen looks a price up by `(type, part)`; no price is added to a question or mock test response and none stays in the frontend code.

Alternatives considered:

- **One settings document** holding all prices as an object: simpler to read, but no unique key, no per-row `updatedBy`, and a new action means a schema change. Rejected.
- **A price field on each question** (or a price in the mock test response): puts `billing` data into `content` and `practice` responses and lets two questions disagree. Rejected (requirements 4.2, AC7).
- **A server cache (in process or Redis):** extra state, stale prices across instances and a reset in every test, to save one indexed read of 7 rows per submitted answer. Rejected (Q2).

## 2. Backend Changes [BE]

### 2.1. Module layout

New folder `src/modules/billing/pricing/`, next to `package/`, `payment/` and `wallet/`:

| File                                                                                                        | Content                                                                                                                                                                                                                                                             |
| :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pricing.constants.ts`                                                                                      | `PRICING_TYPE` (`PRACTICE`, `MOCK`), `PRICING_PART_MIN/MAX` (1, 3), `PRICING_LIMITS` (`POINTS_MIN` 1, `POINTS_MAX` 1000), `PRICING_SEED` (the 7 rows of requirements 2.1.1 in the fixed order of AC6, replacing `PRICES`), `PRICING_PERMISSION` (`GROUP`, `UPDATE`) |
| `pricing.model.ts`                                                                                          | `PricingRule` schema                                                                                                                                                                                                                                                |
| `pricing.type.ts`                                                                                           | `PricingKey = { type: PricingType; part: number \| null }`, `UpdatePricingBodyType`                                                                                                                                                                                 |
| `pricing.repository.interface.ts`, `pricing.repository.ts`                                                  | `IBaseRepository<PricingRuleType>`; token `BILLING_TOKENS.IPricingRuleRepository`, registered in `billing.di.ts`                                                                                                                                                    |
| `pricing.service.ts`                                                                                        | `getList`, `quote`, `update`                                                                                                                                                                                                                                        |
| `pricing.controller.ts`, `pricing.route.ts`, `pricing.validation.ts`, `pricing.dto.ts`, `pricing.mapper.ts` | as the `package` folder                                                                                                                                                                                                                                             |

`src/modules/billing/wallet/pricing.constants.ts` is deleted. `billing/public.ts` drops `PRICING_ACTION` and `PricingAction` and exports `PRICING_TYPE` and the type `PricingKey`. The route is mounted in `src/main/routes.ts` as `router.use('/pricing', pricingRoutes)`.

### 2.2. Model (AC1)

`PricingRule`, from `createBaseSchema` (it already has `createdBy`, `updatedBy`, timestamps; no soft delete because a rule is never deleted):

| Field    | Definition                                                                                                                                           |
| :------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`   | String, enum `PRICING_TYPE`, required                                                                                                                |
| `part`   | Number, integer, 1 to 3, `default: null` (stored as `null`, never missing)                                                                           |
| `points` | Number, required, integer, `min` and `max` from `PRICING_LIMITS` (the same bounds as the request schema, so a write that skips Zod is still refused) |

- Index: `{ type: 1, part: 1 }` unique. Because `part` is always stored (`null` or a number) the whole-test rule is one row per `type`.
- Schema validator: `type = PRACTICE` requires a `part` from 1 to 3. `part = null` is accepted only for `MOCK`.
- **Audit:** `createdBy` and `updatedBy` (and `createdAt`, `updatedAt`) come from the base schema; `BaseRepository` sets them from the request context on every create and update (`base.repository.ts:226-238`), so the row always says who changed the price last and when. The log line of 2.3 keeps the old and the new value. There is no history table (requirements 5).
- The index is built with the collection, as for the other models; `pnpm db:sync-indexes` applies if auto index is off.

### 2.3. Service (AC2, AC3, AC5, AC6, AC9)

`PricingService` (singleton, depends on `IPricingRuleRepository`):

- `getList(): Promise<PricingRuleDto[]>`: reads all rules, sorts them in the order of `PRICING_SEED`, maps to the DTO. Does not add a missing rule: if the seed was not run the list is shorter than 7.
- `quote(key: PricingKey): Promise<number>`: reads the rule by `(type, part)` with one indexed query. A missing rule throws `AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'No price for <type> <part>')`, as `quote` does today.
- `update(id, points): Promise<PricingRuleDto>`: `findById` (`404` `NOT_FOUND` when missing), `updateById(id, { points })`, one `logger.info` with the actor, `type`, `part`, old and new `points`.
- **No server cache** (Q2): the collection has 7 rows with a unique index, a charge happens once per submitted answer, and the frontend caches the list per browser. Every read goes to the database, so a change is seen by every instance at once (AC5). The read goes through the repository, so it takes the active transaction session when called inside one.

### 2.4. Wallet and callers (AC2, AC13)

- `WalletService.quote(key: PricingKey)` becomes async and delegates to `PricingService.quote`. `charge` takes `pricing: PricingKey` instead of `action`, and awaits `quote` before `apply`. `WalletService` gets `PricingService` injected (same module, no cycle: `PricingService` imports nothing from `wallet`).
- `AttemptService.submit`: `pricing: { type: PRICING_TYPE.PRACTICE, part: target.question.part }`. `PRACTICE_PRICING_ACTION` in `attempt.constants.ts` is deleted, and so is its type-only import and cycle comment.
- `MockTestService.create`: `pricing: MOCK_TEST_PRICING_KEY[data.type]`. `MOCK_TEST_PRICING_ACTION` in `mock-test.constants.ts` becomes `MOCK_TEST_PRICING_KEY: Record<string, PricingKey>` (`mock_p1` → `{ MOCK, 1 }`, `mock_p2` → `{ MOCK, 2 }`, `mock_p3` → `{ MOCK, 3 }`, `full_test` → `{ MOCK, null }`). This map stays because the mock test type is a string of its own; the practice map goes away because the part is the key. Requirements 2.2 says both maps go; that sentence is corrected in step 3 (requirements are not otherwise changed).
- `refund` is not touched: it reads the amount of the charge row (requirements 2.4).
- The charge still runs inside the caller's transaction. The price is read before `apply`, so a price change that lands between the read and the commit charges the old price once, which is the same as a charge made a moment earlier.

### 2.5. Endpoints (AC6, AC9)

| Method and path    | Auth                       | Request                                   | Response                                                                                                                                                                                     |
| :----------------- | :------------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /pricing`     | none                       | none                                      | `200` array of `{ id, type, part, points }` in the fixed order. The DTO has **no** audit field (`createdBy`, `updatedBy`, dates): the route is public and `updatedBy` is an admin account id |
| `PUT /pricing/:id` | login and `PRICING:UPDATE` | params `id` (ObjectId); body `{ points }` | `200` the updated rule; `401`, `403`, `404`, `422`                                                                                                                                           |

- `updatePricingSchema`: `params.id` is `objectIdSchema`; `body` is `z.object({ points: z.number().int().min(1).max(1000) }).strict()` so another field answers `422` (AC9). `createBodySchema` strips unknown fields, so it is not used here.
- No `POST` and no `DELETE` (requirements 5).
- `GET /pricing` is one read of 7 rows. It has no rate limit beyond the global one.

### 2.6. Permissions (AC9, AC12)

`PRICING_PERMISSION = { GROUP: { name: 'Quản lý Bảng giá', ... }, UPDATE: { name: 'Cập nhật Bảng giá', code: 'PRICING:UPDATE', ... } }` in the style of `CREDIT_PACKAGE_PERMISSION`. See 6.1 for why there is no `LIST`.

## 3. Seed [BE] (AC12)

There is no migration and no new script: the owner wipes the data and seeds again, so `src/scripts/seed.ts` is the only source of the rules.

- `seed.ts` creates the 7 `PricingRule` rows from `PRICING_SEED`, the `PermissionGroup` and the `Permission` of `PRICING_PERMISSION` (in the style of the credit package block), and adds the permission to the admin group's `permissionIds`.
- The test harness (`tests/support`) wipes every collection between tests, so it gets a `seedPricing()` helper that inserts `PRICING_SEED`, called by `practice-harness.ts` and `billing.fixtures.ts`.
- Requirements AC12 is read as "the seed creates the 7 rules and the permission" (the part about `billing:migrate`, never overwriting and running twice, no longer applies).

## 4. Frontend Changes [FE]

All new files in `src/features/billing/` unless stated. The chain follows the project: `api` → `query` → `type` → `schema`.

| File                   | Content                                                                                                                                                                                                                                                                                           |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pricing.type.ts`      | `PricingRule { id, type, part: number \| null, points }`, `PricingType`                                                                                                                                                                                                                           |
| `pricing.constants.ts` | `PRICING_TYPE`, `PRICING_LIMITS`, `PRICING_PERMISSION`, Vietnamese labels (`PRICING_TYPE_LABEL`: "Luyện tập", "Mock test"; part label "Part n" and "Cả bài")                                                                                                                                      |
| `pricing.api.ts`       | `getAll: GET /v1/pricing`; `update(id, body): PUT /v1/pricing/:id`                                                                                                                                                                                                                                |
| `pricing.query.ts`     | `pricingKeys`, `usePricingQuery()` with the default `staleTime` of 30 s (not the 5 minutes of `voice`: a price that is shown must stay close to the price that is charged, section 7), `useUpdatePricingMutation()` that invalidates `pricingKeys.all` (so the learner query refreshes too, AC11) |
| `pricing.schema.ts`    | `updatePricingSchema`: `points` integer from 1 to 1000 (AC11)                                                                                                                                                                                                                                     |
| `pricing.util.ts`      | `findPoints(rules, type, part): number \| undefined` (an unloaded list or a missing rule gives `undefined`, AC8)                                                                                                                                                                                  |

**Learner screens (AC7, AC8):**

- `features/practice/components/practice/practice-left.tsx`: delete `PRACTICE_PRICING`; the badge uses `usePricingQuery` and `findPoints(data, 'PRACTICE', question.part)`; no badge while it is `undefined`.
- `features/practice/components/mock-test/mock-test.tsx`: the `cost` and the balance check use `findPoints` with a map from the mock test type to `(type, part)`. While the price is unknown the start button is disabled and shows no price. `MOCK_TEST_PRICING` is deleted from `mock-test.constants.ts`. The map from `mock_p1` to `(MOCK, 1)` lives in `mock-test.constants.ts` beside `MOCK_TEST_TYPE`.

**Admin screen (AC10, AC11):**

- `src/routes/index.ts`: `adminPricing: '/admin/pricing'`.
- `app/[locale]/admin/_components/admin-nav.ts`: a new item "Bảng giá" (icon `Tag`) in "Tài chính & Vận hành", permission `PRICING_PERMISSION.UPDATE` (6.1). The other three items of that group stay `disabled`.
- `app/[locale]/admin/pricing/page.tsx`: `PermissionGuard` around `PricingListView`.
- `components/admin/pricing-list-view.tsx`: `PageHeader`, then two sections side by side (one under the other on a narrow screen), "Luyện tập" and "Mock test", each a shared `DataTable` without pagination (7 rows in all) with the columns `#`, the part, the price (the logo icon and the number, as the learner badges) and an icon button to edit, shown with `PRICING:UPDATE`. The "Mock test" table ends with the "Cả bài" row. The two middle columns have the same width so that both tables line up. The table shows its own skeleton and empty state; an error state with a retry replaces both tables. Texts that name the unit say "credit".
- `components/admin/pricing-edit-dialog.tsx`: a dialog like `voice-form-dialog.tsx` with one numeric field, the schema above, a pending state, and the server error shown with the dialog kept open. It sends `{ points }` only when the value changed.
- Tests next to each file; `src/testing/handlers/billing.ts` and `src/testing/fixtures/billing.ts` get the `GET` and `PUT /pricing` handlers and a 7-rule fixture.

## 5. Data Flow

```mermaid
sequenceDiagram
    participant Admin
    participant FE
    participant API as PricingService
    participant DB as PricingRule
    participant W as WalletService

    Admin->>FE: edit "PRACTICE part 2" to 25
    FE->>API: PUT /pricing/:id { points: 25 }
    API->>DB: updateById (updatedBy = admin)
    API->>API: log old and new
    API-->>FE: 200 rule
    FE->>FE: invalidate pricingKeys.all (learner screens refetch)

    Note over FE,W: a learner submits an answer
    FE->>FE: badge shows findPoints(list, PRACTICE, 2)
    FE->>W: POST /attempt
    W->>API: quote({ PRACTICE, 2 })
    API->>DB: read the rule
    W->>W: charge 25, one ledger row (in the attempt transaction)
```

## 6. Decisions to Confirm

6.1. **No `PRICING:LIST` (decided).** In this codebase `LIST` guards the admin list `GET /<resource>/all` ([security](../../03-architecture/01-security-and-rbac.md) 2.2); pricing has no such route, because the public list already holds everything the admin page shows. A `LIST` permission would enforce nothing on the server. One permission `PRICING:UPDATE` gates the nav item, the page and the `PUT`. Requirements AC10, AC12 and Q4 are corrected to match. Cost: nobody can open the page read-only. If audit fields must ever be shown, add an admin route `GET /pricing/all` with `PRICING:LIST` then.

## 7. Error Handling and Edge Cases

- **No rule for a charge** (the database was not seeded): `INTERNAL_SERVER_ERROR`, nothing charged, one error log. The attempt creation rolls back with the transaction (AC2).
- **`GET /pricing` before the seed:** answers fewer than 7 rules; the frontend shows no price for the missing ones (AC8).
- **Price changes while a learner has the page open:** the badge can show the old price for about 30 seconds (the frontend `staleTime`); the charge always uses the current server price (AC3). The screens refetch on mount and on window focus, and the ledger shows the amount charged. See section 7 for what is not done.
- **Two admins save at once:** the last write wins; both are logged with the old and new value.
- **Refund after a change:** unchanged, it refunds the amount of the charge row (AC3).
- **Two instances:** with no server cache, every instance charges the new price at once; the ledger records the amount actually charged.
- **A stale frontend with the old `MOCK_TEST_PRICING`:** removed with this change; there is no second copy.

## 7. Security Review

| Concern                           | Control                                                                                                                                                                                                                                                                                                                                                                                           |
| :-------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who may change a price            | `isAuthorized` then `hasPermission('PRICING:UPDATE')` on `PUT` (`401`, `403`); the frontend guard is only a convenience. Order as in security 3.1. A super admin passes every permission check by code (`AuthMiddleware.hasPermission`), and permission changes reach a user only when the token is next issued (security 2.4): both are existing behaviour                                       |
| A price is money                  | The bounds (1 to 1000) are in Zod and in the schema; every change writes `updatedBy` (from the request context, never from the body) and a log line with the old and the new value. This is an audit of who and when, not a history table                                                                                                                                                         |
| Mass assignment and injection     | `.strict()` body with one `number().int()` field (an object such as `{ "$gt": 0 }` fails the type), `objectIdSchema` on `:id`, no field named `type`, `part` or `updatedBy` can be sent                                                                                                                                                                                                           |
| Information exposure              | The public DTO holds `id`, `type`, `part`, `points` only. No admin id leaks. The prices themselves are public by design (the landing page already lists packages)                                                                                                                                                                                                                                 |
| Abuse of the public read          | One read of 7 rows by index; the frontend caches the list per browser, and the global limit applies                                                                                                                                                                                                                                                                                               |
| Failing closed                    | A missing rule makes the charge fail; it never charges 0 or serves for free                                                                                                                                                                                                                                                                                                                       |
| Shown price against charged price | The charge uses the server price, and the shown price can be stale for about 30 seconds after a change. A learner could be charged more than the badge said. Not done: sending the expected price with the request and refusing a mismatch. Reason: it changes the attempt and mock test requests for a rare, short window, and the ledger shows the amount charged. Raise it if the council asks |
| Rate limit of `PUT`               | Only login and refresh are limited today (security 6.2); an admin route behind a permission is not added to the list here                                                                                                                                                                                                                                                                         |
| Logs                              | The log line carries the actor id, the rule and two numbers; no personal data                                                                                                                                                                                                                                                                                                                     |

Finding for the owner, outside this spec: `01-security-and-rbac.md` 1.4 says no check reads `isSuperAdmin`, but `AuthMiddleware.hasPermission` returns early for a super admin.

## 8. Risks and Migration

- **Seed before use:** a database that was not seeded with the 7 rules fails every charge. The wipe and seed the owner plans covers it; any other environment must be seeded before the new backend serves traffic. The frontend can deploy before or after, since `GET /pricing` returns the same values as the old constants.
- **`WalletService.quote` becomes async:** its callers and `tests/integration/billing/wallet.test.ts` change; the compiler finds any caller left behind.
- **Tests that charge:** every integration test that submits an attempt or creates a mock test needs the 7 rules; the harness helper (section 3) covers them, and one test fails fast if it is forgotten.
- **No audit table:** the price history is only in the log line; a price changed by mistake is fixed by another `PUT`.

## 9. Acceptance Criteria Map

| AC             | Part                                       |
| :------------- | :----------------------------------------- |
| AC1            | 2.2 model and unique index                 |
| AC2, AC3, AC13 | 2.3, 2.4                                   |
| AC4            | `POINTS_MIN` 1 in 2.1 and the schema       |
| AC5            | 2.3 no server cache                        |
| AC6            | 2.5 `GET /pricing`                         |
| AC7, AC8       | 4 learner screens and `findPoints`         |
| AC9            | 2.5, 2.6                                   |
| AC10, AC11     | 4 admin screen, `useUpdatePricingMutation` |
| AC12           | 3 and 6.1                                  |
| AC14, AC15     | tasks (step 3)                             |
| AC16           | documents named in tasks (step 3)          |
