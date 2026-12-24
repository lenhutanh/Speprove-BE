# Admin Dashboard and Learning Analytics: Design

> Requirements: [requirements.md](./requirements.md). Status: **Approved** (2026-12-23).
> [BE] is `speprove-be`, [FE] is `speprove-fe`.

---

## 1. Overview

```mermaid
flowchart LR
  subgraph FE
    D["/admin<br/>Dashboard"]
    L["/admin/analytics<br/>Phân tích học tập"]
  end
  D --> P["GET /payment/stats"]
  D --> A["GET /account/stats"]
  D --> T["GET /attempt/stats"]
  L --> O["GET /attempt/stats/overview"]
  L --> C["GET /attempt/stats/content"]
  L --> M["GET /mock-test/stats"]
  C --> U["content: names, published units"]
```

1.1. Each module answers the numbers of its own collection, with the permission of its own model. The page puts them together. There is no `analytics` module in the backend: it would have to read the collections of four modules, which the module rules forbid.

1.2. No new collection, view, package or cache. Two indexes are added.

1.3. Alternatives considered:

- **One endpoint for the whole dashboard.** One request, but one permission check cannot fit four resources, and one slow or failed number would hold back the rest (AC4, AC5).
- **One read for all three parts.** Changing the part would need no request. Measured with 981,271 attempts, it takes 0.57 s for 30 days against 0.31 s for one part, and up to 2.2 s against 1.6 s for 90 days. One part at a time is chosen.
- **An index on `createdAt` alone.** Slower than no index for the dashboard (D6 of the requirements).

## 2. Backend

### 2.1. Endpoints

| Method and path               | Permission      | Answers                                                                                         | Reads |
| :---------------------------- | :-------------- | :---------------------------------------------------------------------------------------------- | :---- |
| `GET /payment/stats`          | `PAYMENT:LIST`  | Revenue, by day, overdue payments (AC6, AC7, AC8)                                               | 2     |
| `GET /account/stats`          | `ACCOUNT:LIST`  | New accounts (AC6)                                                                              | 1     |
| `GET /forecast/period-status` | `FORECAST:LIST` | Whether the published forecast is up to date (AC26)                                             | 1     |
| `GET /attempt/stats`          | `ATTEMPT:LIST`  | Learners, return rate, answers by day, failed attempts (AC6, AC7, AC8)                          | 3     |
| `GET /attempt/stats/overview` | `ATTEMPT:LIST`  | Forecast list, learner levels, and overall + 4 criteria vs previous forecast (AC10, AC13, AC14) | 2     |
| `GET /attempt/stats/content`  | `ATTEMPT:LIST`  | Units and coverage of one part in the chosen forecast (AC11, AC12)                              | 5     |
| `GET /mock-test/stats`        | `ATTEMPT:LIST`  | Mock test results by type in the chosen forecast (AC15)                                         | 2     |

"Reads" is the fixed number of database commands of the request, without the sign-in check (AC17). Each route is declared before `/:id` of its router.

### 2.2. Requests

Dashboard routes (`GET /payment/stats`, `GET /account/stats`, `GET /attempt/stats`) take `days`: `7`, `30` or `90`, default `30`; another value is refused by the validation. Analytics routes (`GET /attempt/stats/overview`, `GET /mock-test/stats`, `GET /attempt/stats/content`) take optional `forecastId` (defaulting to the latest `PUBLISHED` forecast), and `GET /attempt/stats/content` also requires `part` (`1`, `2`, `3`).

### 2.3. Answers

```ts
type Compared = { current: number; previous: number }

type PaymentStatsDto = { revenue: Compared; days: { date: string; amount: number }[]; overdue: number }

type AccountStatsDto = { created: Compared }

type AttemptStatsDto = {
  learners: Compared
  returnRate: { current: number | null; previous: number | null }
  days: { date: string; practice: number; mock: number }[]
  failed: number
}

type ForecastOptionDto = { id: string; quarter: number; year: number; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' }

type ForecastRefDto = { id: string; quarter: number; year: number }

type ComparedBandDto = { current: number | null; previous: number | null }

type LearnerOverviewDto = {
  forecasts: ForecastOptionDto[]
  forecast: ForecastRefDto | null
  previous: ForecastRefDto | null
  levels: { level: 'below_4' | '4_to_4_5' | '5_to_5_5' | '6_to_6_5' | '7_to_7_5' | 'from_8'; learners: number }[]
  average: ComparedBandDto
  criteria: Record<'fluency' | 'pronunciation' | 'lexical' | 'grammar', ComparedBandDto>
}

type WeakestCriterionDto = { criterion: 'fluency' | 'pronunciation' | 'lexical' | 'grammar'; band: number }

type ContentUnitDto = {
  id: string
  name: string | null
  attempts: number
  scored: number
  band: number | null
  weakest: WeakestCriterionDto | null
}

type PartCoverageDto = { total: number; practiced: number }

type ContentStatsDto = {
  coverage: PartCoverageDto | null
  mostUsed: ContentUnitDto[]
  leastUsed: ContentUnitDto[]
  lowest: ContentUnitDto[]
  average: number | null
}

type ForecastPeriodStatusDto = {
  status: 'CURRENT' | 'OUTDATED' | 'MISSING'
  current: { quarter: number; year: number }
  published: { quarter: number; year: number } | null
}

type MockTestStatsDto = {
  type: string
  tests: number
  completed: number
  abandoned: number
  failed: number
  averageBand: number | null
}[]
```

`date` is `YYYY-MM-DD` in Vietnam time, one entry for each day of the period, zeros included. `returnRate` is a share from 0 to 1. `mostUsed`, `leastUsed`, and `coverage` reflect practice attempts (where learners choose the unit), while `lowest`, `average`, `levels`, and `criteria` include both practice and mock attempts of the chosen forecast. A criterion is `null` when no answer has it, as `average` is: an answer can be scored without a pronunciation band. `GET /mock-test/stats` always answers the four types, with zeros; `averageBand` is the average of the completed tests that have a band.

### 2.4. Period

`core/utils/period.util.ts` holds the only code that knows about days:

- `periodOf(days, now)` answers `from`, `previousFrom` and `beforePreviousFrom`, all at midnight in Vietnam time. The period is `days` calendar days with today as the last.
- `fillDays(period, rows, emptyOn)` answers one row for every day of the period, so a day without data is still answered. Both charts use it.
- `VIETNAM_TIME_ZONE` is used by `$dateToString`, through `vietnamDay` in `core/persistence/aggregation.util.ts`, so the database and the code cut days at the same moment (AC2). `countIf`, the conditional count of the pipelines, is in the same file.

### 2.5. Reads

2.5.1. **Revenue.** One aggregate on `success` payments with `paidAt` from `previousFrom`, grouped by day. The service sums the days of each period.

2.5.2. **New accounts.** One aggregate on `createdAt` from `previousFrom`, grouped by period. Deleted accounts are not counted.

2.5.3. **Learners and return rate.** One aggregate on attempts from `beforePreviousFrom`: first by `userId`, with one flag for each of the three periods, then by the flags. The learners of a period, and those who came back, are sums of these few rows. The third period is needed to compare the return rate itself.

2.5.4. **Answers by day**: one aggregate by day and by `mockTestId` being set. **Failed attempts**: one count on `status` and `updatedAt`, which has an index.

2.5.5. **Overview.** `ContentUnitService.resolveForecastScope` lists `PUBLISHED` and `ARCHIVED` forecasts (sorted by `year DESC, quarter DESC`) to resolve `current` and `previous`. One `$facet` aggregate on attempts matching `{ forecastId: { $in: [current, previous] } }` computes both the learner level distribution of `current` (averaged per learner and rounded to the nearest 0.5) and the overall + 4 criteria averages of `current` and `previous`.

2.5.6. **Content of a part.** One single-group aggregate on `{ forecastId, part }`, grouped by unit. It answers for each unit the practice attempts, the scored attempts, and the sums of the band and the four criteria. There are as many rows as units, some hundreds at most, so the service sorts them, takes the averages, picks the weakest criterion per unit when distinct, and picks five of each list. No second read is needed for the average of the part.

2.5.7. **Names.** The ids of the chosen units are read once, together, through `ContentUnitService` (2.6). `name` is `null` when the unit is gone.

2.5.8. **Least used and forecast coverage.** The active units of the chosen forecast come from `ContentUnitService.listUnits(forecastId, part)`; a unit without practice attempts counts 0, and `coverage.practiced` counts forecast units with at least one practice attempt. No analyzable forecast gives `coverage: null` and empty lists, not an error.

2.5.9. **Mock tests.** One aggregate on `{ forecastId }` grouped by `type`. Abandoned is `NOT_STARTED` or `IN_PROGRESS` and created more than 24 hours ago. `PROCESSING` and younger open tests are in `tests` only.

2.5.10. **Forecast.** `ForecastService.getPeriodStatus` uses the same read as `getCurrentActiveForecast`, which mock tests use, so the two cannot disagree. The current quarter comes from the date in Vietnam and `MONTHS_PER_QUARTER`, which also gives `validFrom` and `validTo`.

2.5.11. The pipelines are in the repositories. The limits are constants of their module (`*.constants.ts`): 5 rows, 10 scored attempts, 24 hours, one hour (`OVERDUE_AFTER_MS`).

### 2.6. `content`

`content/unit/content-unit.service.ts`, exported by `content/public.ts`:

- `resolveForecastScope(forecastId?)`: lists `PUBLISHED` and `ARCHIVED` forecasts (1 read) and returns `{ forecasts, current, previous }`.
- `findNames(part, ids)`: a map of id to name, one read. Topics for Part 1, cue cards for Parts 2 and 3.
- `listUnits(forecastId, part)`: `{ id, name }` of the active units linked to `forecastId`, two reads. For Part 3 it lists the cue cards that have a Part 3 question.

### 2.7. Indexes

| Collection  | Index                                                                                   | Why                                                |
| :---------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------- |
| `attempts`  | `{ createdAt: 1, userId: 1, mockTestId: 1, part: 1, status: 1, 'summary.overall': 1 }`  | Dashboard learners and days from the index alone   |
| `attempts`  | `{ forecastId: 1, userId: 1, mockTestId: 1, part: 1, status: 1, 'summary.overall': 1 }` | Forecast overview and content reads scoped cleanly |
| `mocktests` | `{ forecastId: 1, deletedAt: 1 }`                                                       | Mock test results scoped by forecast               |
| `payments`  | `{ status: 1, paidAt: 1, amount: 1 }`                                                   | Revenue from the index alone: 0.42 s to 0.11 s     |

`accounts` and `mocktests` get none: with 100,000 documents each, an index on `createdAt` made no read faster. The index of `attempts` takes about 40 MB for a million attempts and is written with each answer; the submits in the trial were measured with it.

### 2.8. Slow reads

`core/utils/slow-read.util.ts`: `watchSlow(name, scope, read)` runs the read and writes a warning when it takes more than 1 second (7 and 30 days) or 2 seconds (90 days and `'forecast'`), with the name, scope and time (AC20). Each service method wraps its reads in it once.

### 2.9. Permission

| Model     | Group in the seed          | Code           | Name                  |
| :-------- | :------------------------- | :------------- | :-------------------- |
| `Attempt` | Quản lý Lượt trả lời (new) | `ATTEMPT:LIST` | Thống kê lượt trả lời |

`/mock-test/stats` uses the same code: a mock test is read here only as a group of attempts, and the page needs both or neither. A database in use gets the code on the "Quyền hạn" screen.

### 2.10. Files

| File                                                                                | Change                          |
| :---------------------------------------------------------------------------------- | :------------------------------ |
| `core/utils/period.util.ts`, `core/utils/slow-read.util.ts` (new)                   | 2.4, 2.8, each with a unit test |
| `core/persistence/base.validation.ts`                                               | `statsQuerySchema` for `days`   |
| `billing/payment/payment-stats.service.ts` (new)                                    | `GET /payment/stats`            |
| `account/account-stats.service.ts` (new)                                            | `GET /account/stats`            |
| `practice/attempt/attempt-stats.service.ts` (new)                                   | The three routes of attempts    |
| `practice/mock-test/mock-test-stats.service.ts` (new)                               | `GET /mock-test/stats`          |
| `content/unit/content-unit.service.ts` (new), `content/public.ts`                   | 2.6                             |
| Repository, interface, DTO, type, validation, controller and route of these modules | The reads and the routes        |
| `payment.model.ts`, `attempt.model.ts`                                              | 2.7                             |
| `core/persistence/aggregation.util.ts` (new)                                        | 2.4                             |
| `content/forecast/` constants, util, DTO, service, controller, route                | `GET /forecast/period-status`   |
| `scripts/seed.ts`                                                                   | 2.9                             |

## 3. Frontend

### 3.1. Pages

| Route              | Guard              | Content           |
| :----------------- | :----------------- | :---------------- |
| `/admin`           | None (every admin) | Dashboard         |
| `/admin/analytics` | `ATTEMPT:LIST`     | Phân tích học tập |

3.1.1. **Dashboard.** The header with the period, the time of the last read and "Làm mới". Then the four cards, the chart with "Cần chú ý" beside it, and "Giao dịch gần đây", which reuses `GET /payment/all`, the columns and the dialog of the payment screen (AC25). A card is a `Card` with the label, the number and a `Badge` with the change, as in `dashboard-01`, without its gradient and footer text.

| Block                                                                | Permission     |
| :------------------------------------------------------------------- | :------------- |
| Doanh thu, its chart, overdue and recent payments                    | `PAYMENT:LIST` |
| Tài khoản mới                                                        | `ACCOUNT:LIST` |
| Người học, Tỷ lệ quay lại, the answers of the chart, failed attempts | `ATTEMPT:LIST` |

The chart starts on revenue, or on answers without `PAYMENT:LIST`; the switch is hidden when only one is allowed.

3.1.2. **Phân tích học tập.** Single-screen 3-tier layout scoped by a Forecast selector in the header (`forecast` and `part` held in the address).

- **Tier 1 (2 columns):** `Trình độ người học` (6-bucket `BarChart` with overall band average and delta vs previous quarter) beside `Kết quả thi thử` (4-type table by test count with colored completion/abandon/failure shares).
- **Tier 2 (Full width):** `4 tiêu chí chấm điểm` rendered as a 4-axis `RadarChart` (current forecast overlaid against the previous quarter) beside a 4-row numeric breakdown with deltas and the weakest criterion highlighted.
- **Tier 3 (Per-part content):** Compact `Part 1 | Part 2 | Part 3` toggle beside the heading, followed by 3 side-by-side ranking cards (`Điểm thấp nhất` with delta and weakest criterion, `Luyện nhiều nhất`, and `Luyện ít nhất` with forecast coverage).

3.1.3. **Colors and motion.** Practice and mock test use two chart tokens of the theme, with a legend and a tooltip, so color is never the only sign. Practice takes another token in dark mode, because the blue one has too little contrast there (2.6 to 1). The chart is the smooth area of `dashboard-01`, with its animation, and two changes: the areas are not stacked, because the top line of a stack is the total and lay on the practice line on a day without mock tests; and the curve is `monotone`, because `natural` dips below 0 between days with few answers. An increase is green and a decrease red, always with an arrow and a sign.

### 3.2. Files

| File                                                                                                                                                            | Change                                                                                                          |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `app/[locale]/admin/page.tsx`, `app/[locale]/admin/analytics/page.tsx`                                                                                          | The two pages                                                                                                   |
| `admin/_components/admin-nav.ts`, `routes/index.ts`, `constants/permission.ts`                                                                                  | The menu item, `adminAnalytics`, `ATTEMPT.LIST`                                                                 |
| `features/analytics/analytics.{type,api,query,constants}.ts`                                                                                                    | Types, requests, hooks, labels                                                                                  |
| `features/analytics/hooks/use-analytics-params.ts`                                                                                                              | `days` (Dashboard), `forecast` and `part` (Analytics) in the address (AC1, AC9)                                 |
| `features/analytics/analytics.util.ts`                                                                                                                          | The change of AC3                                                                                               |
| `features/analytics/components/dashboard-view.tsx`, `stat-card.tsx`, `trend-card.tsx`, `daily-chart.tsx`, `attention-card.tsx`, `recent-payments.tsx`           | Dashboard                                                                                                       |
| `features/forecast/forecast.{api,queries,types,constants}.ts`                                                                                                   | The period status and its hook                                                                                  |
| `utils/number.util.ts`                                                                                                                                          | `formatNumber` and `formatVnd`, used by the billing and account screens too                                     |
| `features/analytics/components/analytics-view.tsx`, `level-chart.tsx`, `mock-result-table.tsx`, `content-section.tsx`, `criteria-strip.tsx`, `unit-ranking.tsx` | Phân tích học tập                                                                                               |
| `features/analytics/components/stats-toolbar.tsx`, `stats-block.tsx`                                                                                            | Shared by both pages: the period, the time and "Làm mới"; a card with its loading, empty and error states (AC4) |

Reused: `Card`, `Badge`, `ChartContainer`, `Select`, `ToggleGroup`, `Skeleton`, `PageHeader`, `ErrorState`, `EmptyState`, `DataTable`, `HasPermission`, `PermissionGuard`. `unit-ranking.tsx` serves the three lists, where a whole row opens its unit; `level-chart.tsx` renders the 6-bucket learner distribution; and `criteria-strip.tsx` renders the 4 criteria compared against the previous forecast. The feature is a folder of its own because the pages join billing, accounts and practice.

### 3.3. Data

- The hooks keep a result for 10 minutes and do not read again on focus (AC18). "Làm mới" invalidates the keys of the feature, of the admin payments and of the forecast lists.
- A hook is off without its permission (AC5).
- The keys of the payment stats and of the period status are under the keys that the payment and forecast screens already invalidate, so a change there reads them again (AC27).
- The overdue payments link to `/admin/payments?status=pending`. A unit links to `/admin/topics/:id` or `/admin/questions/:id`.

## 4. Edge Cases

- **Today is not over.** The period holds a part of today, the previous one only full days, so a change read in the morning is a little low. The tooltip of the change says that today is included.
- **No data at all**: numbers are 0, the return rate is "-", and the lists show their empty state.
- **A topic was renamed**: the list shows its name of today.
- **An old attempt without a topic or a parent in its snapshot** is left out of the lists and stays in the criteria and the counts.
- **The same learner in practice and mock tests** is one learner on the dashboard.
- **A read passes the time limit** (10 seconds): the block shows its error, the others stay.

## 5. Risks and Migration

- Building the index of `attempts` reads the whole collection once. It took 2.7 seconds together with the other indexes in the trial; on the server it is run at a quiet hour.
- The code depends on `admin-payment` (`ErrorState`, the status filter in the address). The branch starts from `feat/admin-payment` until that is merged.
- The backend is deployed before the frontend.

## 6. Tests

- [BE] Unit: `period.util` (both sides of midnight in Vietnam, the end of a month and of a year), `slow-read.util`.
- [BE] Integration, against known data: each number of 2.3, each edge of section 4, `401`, `403`, a wrong `days`. The commands of each route are counted with a small and a ten times larger data set, and the count is the same (AC17).
- [BE] `tests/benchmark`: the reads of the real repositories on generated data, for AC19. It is not part of the normal test run.
- [FE] `dashboard-view.test.tsx`, `analytics-view.test.tsx`: states, permissions, tabs, switches, links. `use-analytics-params.test.ts` and `analytics.util.test.ts`.
