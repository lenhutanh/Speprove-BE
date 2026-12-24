# Admin Dashboard and Learning Analytics: Requirements

> Repositories: `speprove-be` (modules `billing`, `account`, `practice`, `content`) and `speprove-fe` (routes `/admin` and `/admin/analytics`). One spec for both; each criterion is marked [BE] or [FE].
> Status: **Approved** (2026-12-23).
> Depends on `admin-payment`, which must be merged first (the payment filters, the columns and the dialog of a payment).

---

## 1. Goal

Give an admin two pages. **Dashboard** answers "how is the system doing, and what needs me now?". **Phân tích học tập** answers "which content should we improve?". Every number is shown next to something it can be compared with, and leads to a decision.

## 2. Context

2.1. `/admin` is a placeholder with one card. Every other menu item has a real screen.

2.2. An `Attempt` is one answer. `mockTestId` is `null` for practice and set for a mock test. `forecastId` links the attempt to the forecast it was practiced or tested in (copied from `MockTest.forecastId` for mock tests, sent by the practice screen for practice). It holds the learner, `part`, a snapshot of the question (topic, cue card, parent), `status` and, when scored, the overall band and the four criteria.

2.3. In practice the learner chooses the question. In a mock test the learner chooses the type (Part 1, 2, 3 or full test) and the questions are drawn at random. So popularity of content can be read from practice only, and popularity of a part from both.

2.4. Only Part 1 questions must have a topic. A Part 2 question is a cue card, and a Part 3 question belongs to one.

2.5. A mock test that is left open never ends by itself: it stays `NOT_STARTED` or `IN_PROGRESS`.

2.6. A failed attempt is refunded by the system, so it needs no refund by hand. Many of them mean that a scoring provider has a problem.

## 3. Terms

| Term                         | Meaning                                                                               |
| :--------------------------- | :------------------------------------------------------------------------------------ |
| Period                       | The last 7, 30 or 90 days in Vietnam time, today included                             |
| Previous period              | The same number of days, just before the period                                       |
| Learner (Người học)          | An account with at least one attempt in the period, practice or mock test             |
| Return rate (Tỷ lệ quay lại) | Of the learners of the previous period, the share who are learners of this period too |
| Content unit                 | Part 1: the topic. Part 2: the cue card. Part 3: the cue card its question belongs to |
| Abandoned (Bỏ dở)            | A mock test not submitted 24 hours after it was created                               |
| Overdue payment              | A payment still `pending` more than one hour after it expired                         |

## 4. User Stories

- As an admin, I want to see revenue, new accounts, learners and the return rate against the previous period, so that I notice a change early.
- As an admin, I want to see what is stuck, so that I can act on it at once.
- As a content editor, I want to see which topics and cue cards are used most, used least and scored lowest, so that I know what to write or fix next.
- As a content editor, I want to see the level and the weakest skill of learners, so that new content fits them.
- As an admin, I want to see which mock tests are abandoned, so that I can review their length and experience.

## 5. Acceptance Criteria

### 5.1. Both pages

- **AC1.** [FE] On Dashboard, the period is 7, 30 or 90 days, 30 by default, and is held in the address; any other value falls back to 30. On Phân tích học tập, the scope is a published or archived forecast (defaulting to the latest published forecast) and is held in the address.
- **AC2.** [BE] A day starts and ends at midnight in Vietnam time, for the edges of a period and for the days of the chart.
- **AC3.** [BE][FE] The backend answers the value of the period and of the previous one, and the page shows the change: in percent for amounts and counts, in points for the return rate. WHEN the previous value is 0 THEN there is no change, not an infinite one.
- **AC4.** [FE] Each block has its own loading, empty and error state with a retry. A block that fails does not hide the others.
- **AC5.** [FE] A block the admin has no permission for is not shown and its data is not requested.

### 5.2. Dashboard

- **AC6.** [BE][FE] Four cards: revenue (the sum of `success` payments by `paidAt`), new accounts, learners, return rate. Each shows one number and its change in words ("Tăng 12%", "Giảm 3 điểm", "Như cũ"). The return rate shows "Chưa có" when the previous period has no learner.
- **AC7.** [FE] One bar chart by day, switched between revenue and answers, with the highest day named. Answers are practice and mock tests together; the split is in the tooltip of a day and in a sentence under the chart. A day without data is shown as 0.
- **AC8.** [BE][FE] "Việc cần xem" is the list of the bell: the overdue payments now, which open the payment screen on the pending status, and the failed attempts of the period. A line shows only when there is something to look at; otherwise the card says that nothing waits.
- **AC26.** [BE][FE] With `FORECAST:LIST`, "Việc cần xem" also has a line when no `PUBLISHED` forecast is of the current quarter in Vietnam time or later. It names the quarter that waits and the one learners use, and opens the forecast screen. A quarter is 4 months, as on the forecast form.
- **AC27.** [FE] After a payment is checked again, or a forecast changes, the dashboard reads their numbers again without waiting for the 10 minutes of AC18.

- **AC25.** [FE] With `PAYMENT:LIST`, "Giao dịch mới nhất" lists the 5 newest payments, whatever the period is, with the columns and the detail dialog of the payment screen, and links to that screen.

### 5.3. Phân tích học tập

- **AC9.** [FE] The page analyzes one forecast at a time (defaulting to the latest `PUBLISHED` forecast, selectable among `PUBLISHED` and `ARCHIVED` forecasts) with `forecast` and `part` (`1`, `2`, `3`) held in the address.
- **AC10.** [BE][FE] Every block on the page scopes its data to the chosen forecast, and average scores (overall band and the four criteria) are compared against the previous published/archived forecast quarter when one exists.
- **AC11.** [BE][FE] For the chosen part, one table shows 5 content units in the order chosen in a select: lowest average first (default), most used first (by practice attempts), or least used first (units linked to the chosen forecast, including those with 0 attempts). Each row has the attempts, the weakest criterion and the average. A sentence gives the forecast coverage (`practiced/total`). The order is held in the address.
- **AC12.** [BE][FE] A unit needs at least 10 scored attempts to be in the order "lowest first"; WHEN no unit has them THEN the block says there is not enough data.
- **AC13.** [BE][FE] A card shows the average of the four criteria across the chosen forecast as bars coloured by band, each with its change against the previous forecast quarter.
- **AC14.** [BE][FE] A bar chart shows the number of learners in the chosen forecast at each level across both practice and mock tests: `< 4.0`, `4.0 – 4.5`, `5.0 – 5.5`, `6.0 – 6.5`, `7.0 – 7.5`, and `Từ 8.0`, with the forecast average band and its change against the previous quarter in the description. A learner is counted once, by their average band rounded to the nearest 0.5.
- **AC15.** [BE][FE] A table shows for each mock test type in the chosen forecast the number of tests, the numbers of completed, abandoned and failed, and the average band of the completed tests. A test that is still open within 24 hours, or is being scored, is counted only in the number of tests.
- **AC16.** [FE] The name of a content unit opens its page: the topic, or the cue card. Without the permission of that page it is plain text.

### 5.4. Speed and safety

- **AC17.** [BE] No N+1: the number of database reads of a request is fixed. It does not grow with the number of days, learners, topics or rows, and a test checks it.
- **AC18.** [BE] The numbers are computed in the database and are not kept in Redis (D7). A read that passes the time limit of the database is stopped, and its block shows the error state. [FE] The browser keeps a result for 10 minutes, so changing the tab, the part or the page does not ask again. Each page shows when its numbers were read and has a button to read them again.
- **AC19.** [BE] With about 1,000,000 attempts, the reads of a page take less than 1 second for 30 days and less than 2 seconds for 90 days. While they run, 95% of submits and reads of learners stay below 100 ms. This is measured again with the final code.
- **AC20.** [BE] A computation slower than AC19 writes a warning to the log, with the block, the period and the time.

### 5.5. Permissions and quality

- **AC21.** [BE] Revenue and overdue payments need `PAYMENT:LIST`. New accounts need `ACCOUNT:LIST`. The warning about the forecast needs `FORECAST:LIST`. Every number from attempts and mock tests needs `ATTEMPT:LIST`, a new code in its own group "Quản lý Lượt trả lời" in the seed, named after the model as the other codes are. Each route answers `401` without a token and `403` without its permission.
- **AC22.** [FE] The menu item "Phân tích học tập" is under "Tổng quan" and needs `ATTEMPT:LIST`. "Dashboard" stays open to every admin; WHEN an admin has none of the permissions of AC21 THEN it shows a short welcome instead of empty space.
- **AC23.** [BE] Integration tests cover each number against known data, both sides of midnight in Vietnam, and AC17 and AC21. [FE] Component tests cover the states, the permissions, the tabs and the switches.
- **AC24.** [FE] The pages use the shared parts of the admin pages (`docs/04-ui-and-design-system/01-components-and-shadcn.md` of the frontend, section 4). No package is added. They work in light and dark, narrow and wide.

## 6. Out of Scope

- A list of attempts, a ranking by single question, minutes spoken.
- Revenue by package, a funnel from sign-up to payment, progress of one learner, a free date range, export.
- A summary table filled at night (D6), a database for reports, a shared data cache (D7).

## 7. Decisions

- **D1.** Two pages, not one with tabs: they have different readers and permissions. A content editor sees the analytics without the revenue.
- **D2.** Revenue is counted on `paidAt`, the day the money was recorded, while the payment list filters by creation date. The two can differ for a payment made around midnight or settled late. The statement of the bank stays the source for accounting.
- **D3.** At most two charts, the days and the parts. The rest are numbers and short tables, which are read faster.
- **D4.** Content rankings count practice attempts directly, reflecting actual practice frequency and simplifying the aggregation to a single group stage.
- **D5.** Lowest score means the lowest average band. It is not the same as least used.
- **D6.** No extra table or view now. A trial on 2026-12-23 with generated data (981,271 attempts, 100,000 mock tests, 200,000 payments, MongoDB 8.2, 1 GB cache, development machine) gave, for a page:

| Index on `attempts`                | 30 days      | 90 days      |
| :--------------------------------- | :----------- | :----------- |
| As today                           | 0.8 to 4.9 s | 0.9 to 4.5 s |
| `createdAt` only                   | 0.6 to 2.6 s | 2.0 to 4.7 s |
| `createdAt` and the counted fields | 0.3 to 0.5 s | 0.6 to 1.4 s |

An index on the date alone made the dashboard slower than no index, so the design must use one that holds the counted fields. With the final code and 1,000,000 generated attempts (2026-12-23, same machine), the dashboard takes 0.2 s for 30 days and 0.65 s for 90, "Luyện tập" 0.5 s and 1.4 s, "Thi thử" 0.3 s and 1.0 s. While both tabs of the analytics run for 90 days without a pause, 95% of submits take up to 6 ms and of reads of the history up to 13 ms. In the trial, with all three pages running without a pause, 95% of the submits of learners took up to 26 ms and of their reads up to 30 ms. A summary table (one row for each learner, day and content unit) is the next step when the warning of AC20 repeats; it can be filled from the existing data, so waiting loses nothing.

- **D7.** No Redis cache in this feature. Redis holds only short-lived sign-in data and the job queues today; there is no cache of data read from the database, with its rules for keys, expiry, clearing and a Redis failure. The trial shows that the pages are fast enough without one. A shared cache is a feature of its own, and data that every learner reads (prices, credit packages, the published forecast) would gain more from it than two admin pages.

- **D8.** The 5 newest payments are back on the dashboard. They were left out because the payment screen has them, but the owner found the page too empty without a table (2026-12-23).

## 8. Open Questions

None. The points to check on approval are the terms of section 3 (24 hours, one hour), the minimum of 10 attempts, the levels of AC14, and the new code `ATTEMPT:LIST`.
