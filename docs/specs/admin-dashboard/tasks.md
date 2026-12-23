# Admin Dashboard and Learning Analytics: Tasks

> Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Status: **Step 4: Implementation**, approved 2026-12-23.
> Branch `feat/admin-dashboard` in both repositories, from `feat/admin-payment` until that is merged. Do not commit unless the owner asks. The dashboard comes first, then the analytics page.

---

## 1. Backend: base (`speprove-be`)

- [x] 1.1. `core/utils/period.util.ts` and `core/utils/slow-read.util.ts` with their unit tests; `statsQuerySchema` in `base.validation.ts` (AC1, AC2, AC20)
- [x] 1.2. The two indexes of design 2.7 in `attempt.model.ts` and `payment.model.ts` (AC19)
- [x] 1.3. `ATTEMPT:LIST` with its group in `src/scripts/seed.ts` (AC21)

## 2. Backend: dashboard

- [x] 2.1. `GET /payment/stats`: `payment-stats.service.ts`, repository, DTO, route (AC6, AC7, AC8)
- [x] 2.2. `GET /account/stats`: `account-stats.service.ts`, repository, DTO, route (AC6)
- [x] 2.3. `GET /attempt/stats`: `attempt-stats.service.ts`, repository, DTO, route (AC6, AC7, AC8)
- [x] 2.4. Integration tests of 2.1 to 2.3, with the count of commands (AC2, AC3, AC17, AC21, AC23)

## 3. Frontend: dashboard (`speprove-fe`)

- [x] 3.1. `ATTEMPT.LIST`, the types, requests and hooks of the three routes, `use-analytics-params.ts`, `analytics.util.ts`, with their tests (AC1, AC3, AC5, AC18)
- [x] 3.2. `stats-toolbar.tsx`, `stats-block.tsx`, `stat-card.tsx` (AC4, AC6)
- [x] 3.3. `trend-card.tsx`, `daily-chart.tsx`, `attention-card.tsx`, `dashboard-view.tsx`, the page, the welcome without permissions (AC5 to AC8, AC22, AC24)
- [x] 3.4. `dashboard-view.test.tsx` (AC23)
- [x] 3.5. `recent-payments.tsx`; "Cần chú ý" beside the chart (AC25)
- [x] 3.6. `GET /forecast/period-status` with its tests; its line in "Cần chú ý"; the numbers are read again after a change (AC8, AC26, AC27)
- [x] 3.7. Clean-up of the dashboard code: `fillDays` and `countIf` instead of two copies, limits and statuses as constants, one number format (`formatNumber`, `formatVnd`) for the billing and account screens, `trend-card.tsx` out of `dashboard-view.tsx`
- [x] 3.8. The documents of 6.3 for the dashboard routes, indexes and permission

## 4. Backend: analytics

- [x] 4.1. `Attempt.forecastId` (with index) and `content/unit/content-unit.service.ts` (`resolveForecastScope`, `listUnits`, `findNames`) (AC9, AC10, AC11, AC12)
- [x] 4.2. `GET /attempt/stats/overview?forecastId` (6 band levels + overall and 4 criteria vs previous forecast) (AC10, AC13, AC14)
- [x] 4.3. `GET /attempt/stats/content?forecastId&part` (lowest with weakest criterion, most used, least used with forecast coverage) (AC11, AC12)
- [x] 4.4. `GET /mock-test/stats?forecastId` with `(forecastId, deletedAt)` index (AC15)
- [x] 4.5. Integration tests of 4.1 to 4.4, with the count of commands; `route-inventory.txt` with the new routes (AC17, AC21, AC23)

## 5. Frontend: analytics

- [x] 5.1. Types, requests, hooks, and practice `forecastId` submission; the menu item and the page (AC9, AC22)
- [x] 5.2. `level-chart.tsx`, `criteria-strip.tsx`, `content-section.tsx` (AC10, AC13, AC14)
- [x] 5.3. `unit-ranking.tsx` for the three separate lists, with delta, weakest criterion, and links (AC11, AC12, AC16)
- [x] 5.4. `mock-result-table.tsx` (test counts with colored shares), `analytics-view.tsx` (3-tier Forecast layout) (AC9, AC15)
- [x] 5.5. `analytics-view.test.tsx` (AC23)

## 6. Verification

- [x] 6.1. Lint, type-check, format, tests, `pnpm deps` and build of both repositories, with no new error or warning
- [x] 6.2. The benchmark on about a million generated attempts, on a database of its own that is deleted after it: AC19 with the final code, alone and beside submits and reads of learners
- [x] 6.3. Documents of the analytics page: endpoint index, security doc, data dictionary (indexes), `layout-and-index.md` of both repositories
- [x] 6.4. The code `ATTEMPT:LIST` matches in the seed, the routes and the frontend
- [ ] 6.5. Owner: create `ATTEMPT:LIST` on the "Quyền hạn" screen, then check both pages in the browser, light and dark, narrow and wide, with and without the permissions
- [ ] 6.6. Final summary mapped to the acceptance criteria
