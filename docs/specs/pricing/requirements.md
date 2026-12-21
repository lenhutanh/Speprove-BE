# Pricing: Requirements (Backend and Frontend)

> Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**). This file holds the API contract and the screen rules; AC numbers are shared by both repos. Each AC is tagged with the repo (**[BE]**, **[FE]**) and the actor it serves (system, learner, admin). The folder is `pricing` (not `admin-pricing`) because the feature serves learners and admins.
> Status: **Approved** (step 1, 2026-12-21), with the answers to Q1 to Q4 as written below.
> Credit packages (`CreditPackage`) are a separate spec and are not touched here.

---

## 1. Goal

Move the price in points of each paid action from constants in the code to the database, so that an authorized admin can change it from a screen, and so that the learner screens always show the same price that the wallet charges.

## 2. Context

2.1. `billing/wallet/pricing.constants.ts` holds `PRICES` for 7 string actions: `PRACTICE_PART_1` 5, `PRACTICE_PART_2` 20, `PRACTICE_PART_3` 10, `MOCK_PART_1` 40, `MOCK_PART_2` 20, `MOCK_PART_3` 50, `FULL_TEST` 100. Only `WalletService.quote()` reads it, and `charge()` calls `quote()`.

2.1.1. In this spec a price is identified by `type` (`PRACTICE` or `MOCK`) and `part` (1, 2, 3, or `null` for a whole mock test). `FULL_TEST` is `MOCK` with `part = null`.

2.2. Callers: `AttemptService.submit` (practice, through `PRACTICE_PRICING_ACTION` in `attempt.constants.ts`) and `MockTestService.create` (through `MOCK_TEST_PRICING_ACTION` in `mock-test.constants.ts`). Both pass a `PricingAction` string and never a number. The practice map goes away when the caller passes `{ type: PRACTICE, part }`; the mock test map stays and turns a test type into `{ type: MOCK, part }`.

2.3. The frontend repeats the practice prices by hand in `practice-left.tsx` (`PRACTICE_PRICING`: 1 → 5, 2 → 20, 3 → 10). A change in the backend would show a wrong price to the learner.

2.4. A refund returns the amount found in the ledger row of the charge (`WalletService.refund`), not the current price, so a price change between the charge and the refund cannot change the refund.

2.5. Permissions are listed per module in `*.constants.ts` (for example `CREDIT_PACKAGE_PERMISSION`) and attached to the admin group by `pnpm billing:migrate` or the seed.

## 3. User Stories

- As an admin, I want to see the price of every paid action and change it, so that I can adjust the pricing without a deploy.
- As a learner, I want the price shown on a question or a mock test to be the price that is charged, so that I am not surprised by my balance.
- As a developer, I want one source of truth for prices, so that the backend and the frontend cannot disagree.

## 4. Acceptance Criteria

### 4.1. Storage and Charging (system)

- **AC1.** [BE] The price of each paid action is stored in a `PricingRule` document with `type` (`PRACTICE` or `MOCK`), `part` (1, 2, 3 or `null`), `points` (integer, 1 to 1000, see Q1) and `updatedBy`. The pair `(type, part)` is unique (one compound unique index; `null` counts as a value, so there is one whole-test rule). `PRACTICE` requires `part` 1 to 3; `null` is valid only for `MOCK`. The 7 rules of 2.1.1 are the only valid rules. `type` and `part` never change after creation; only `points` does.
- **AC2.** [BE] WHEN a practice attempt or a mock test is charged, THEN the amount is the current `points` of its `(type, part)`. `WalletService.charge` takes `{ type, part }` instead of a string action. WHEN no rule exists, THEN the charge fails with a server error (`INTERNAL_SERVER_ERROR`) and nothing is charged, as `quote` does today for an unknown action.
- **AC3.** [BE] WHEN a price is changed, THEN a charge made after the change uses the new price; a charge already written, a refund and a refund of a charge made at the old price keep their amounts (2.4).
- **AC4.** [BE] The price is never `0`: the ledger refuses a zero amount and the charge path stays as it is (Q1).
- **AC5.** [BE] A price change is used by the next charge on every instance: the backend keeps no price cache.

### 4.2. Reading Prices (learner)

- **AC6.** [BE] `GET /pricing` is public and answers the 7 rules as `{ id, type, part, points }` (no audit field, the route is public), in a fixed order: `PRACTICE` parts 1 to 3, then `MOCK` parts 1 to 3, then `MOCK` with `part = null`. It answers the same 7 rules even before an admin has changed anything (the seed of AC12).
- **AC7.** [FE] The prices are read once as one list and shared by every learner screen through one query; no price is added to a question or mock test response. The learner screens that show a price (the points badge of a practice question, which looks up `PRACTICE` and the part of the question; the mock test entries, where a price is shown) read it from `GET /pricing`. No price is written in the frontend code.
- **AC8.** [FE] WHEN the prices are loading or the request failed, THEN a learner screen shows no price and does not show `0`.

### 4.3. Admin Screen (admin)

- **AC9.** [BE] `PUT /pricing/:id` changes the `points` of one rule; the body holds only `points`. It needs `PRICING:UPDATE`. Errors: `401` without a login, `403` without the permission, `404` for an unknown rule, `422` for a `points` that is not an integer from 1 to 1000 or a body with another field. The answer is the updated rule. One log line with the admin id, the rule (`type`, `part`), the old and the new price.
- **AC10.** [FE] The page `/admin/pricing` (nav item "Bảng giá", group "Tài chính & Vận hành") lists the 7 rules in two tables side by side, `PRACTICE` ("Luyện tập") with parts 1 to 3 and `MOCK` ("Mock test") with parts 1 to 3 and a last row "Cả bài". Each table is the shared `DataTable` with the columns `#`, the part, the price (the logo icon and the number) and an icon button to edit. There is no hint about the sum of the parts (Q3). It needs `PRICING:UPDATE` (the page only edits; the list it shows is the public `GET /pricing`). There is no `PRICING:LIST`.
- **AC11.** [FE] WHEN the admin edits a price, THEN the form validates an integer from 1 to 1000, sends only the changed rule, and on success the list shows the new price and the learner price queries refresh. A failed request keeps the form open with the error.

### 4.4. Data and Migration (system)

- **AC12.** [BE] `pnpm billing:migrate` creates the 7 rules from the values of 2.1 when they are missing (matched by `(type, part)`), never overwrites an existing price, and is safe to run twice. The seed (`seed.ts`) creates the 7 rules and the permission `PRICING:UPDATE` and attaches it to the admin group. There is no migration script: the data is wiped and seeded again.
- **AC13.** [BE] `PRICES` and every other price constant are removed from the code. The seed values (`PRICING_SEED`) are read only by `seed.ts`, the test helper and the list order, never by a charge, and there is no fallback when a rule is missing.

### 4.5. Quality

- **AC14.** [BE] Unit and integration tests cover AC1 to AC6, AC9 and AC12, including: a price change between two charges, a refund after a price change, a missing rule, the `(type, part)` rules of AC1 (`PRACTICE` with `null` refused, a duplicate refused), `401`, `403`, `404`, `422`.
- **AC15.** [FE] Tests cover the price query, the admin page states (loading, error, list, edit, no permission) and that the practice badge uses the API price (AC7, AC8, AC10, AC11).
- **AC16.** The endpoint index, the data dictionary, `02-payment-and-credit.md` and `layout-and-index.md` are updated. `pnpm check` (BE) and `pnpm lint`, `pnpm type-check` (FE) show no new errors against `main`.

## 5. Out of Scope

- Adding or deleting a rule, and a switch to turn an action off: the 7 rules are a fixed catalog that matches the places that charge, and the admin changes only `points`. A deleted rule would make every charge of that action fail.
- Credit packages (the amounts a learner buys): a separate spec.
- A price history table or an audit screen: only the log line of AC9.
- A price that starts at a future time, per-user or per-plan prices, discounts, promotions.
- Subscriptions or expiry of points.
- Changing what the signup gift is or how a refund is computed.
- Translating labels beyond Vietnamese (the admin screen is Vietnamese only today).

## 6. Open Questions

Each question has the recommended answer already applied in the criteria above. Change it by replying; nothing else depends on it.

- **Q1. A price of 0.** Applied: **minimum 1** (AC1, AC4, AC9, AC11). A free action would need a special case in `charge` (no ledger row) and in the attempt and mock test flows. The cost is that no action can be free.
- **Q2. Where to cache.** Applied: **no backend cache** (AC5). The table has 7 rows and a charge happens once per answer; only the frontend caches the list (query `staleTime` 30 s). Redis is not used.
- **Q3. Whole mock test and the sum of parts.** Applied: all 7 rules are editable; the admin page shows no hint about the sum of the parts, and the backend enforces no relation between the parts and the whole test (AC10).
- **Q4. Who may see the page.** Applied: new permissions `PRICING:UPDATE` only, attached to the admin group (AC10, AC12). `LIST` is dropped: it guards an admin list route in this codebase and pricing has none.
