# Learning Path: Requirements (Backend and Frontend)

> Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**). This file holds the API contract and the screen rules; AC numbers are shared by both repos.
> Status: **Approved** (steps 1 and 2, 2026-12-23), with the decisions of section 7. This version replaces the earlier ones of the same day.
> Amended on 2026-12-24, after the owner approved the screen designs (Q14): 2.1.3, 2.2.6, AC3, AC14, AC21, AC26, AC45, AC47, Q9.
> **Partly replaced by [learning-path-v2](../learning-path-v2/requirements.md)** (2026-12-25): stages with themes, the Mini test, review sessions, paid milestone tests, the measured band and the check of the exam date. Where the two differ, the second version counts; its section on the changes of v1 lists the AC numbers.

---

## 1. Goal

A learner answers a short survey after creating an account and says where they stand: they enter their Speaking band, take a free placement test, or let the first answers show it. The system then builds a personal path, by week and by day, toward the band they want. The path shows one session at a time, follows the real scores of the learner, can be changed at any time, and is measured with a milestone test, so that the learner always knows what to do next and is not overwhelmed.

## 2. Context

### 2.1. Current State

2.1.1. After `POST /auth/verify-register` the learner is sent to `/login`, signs in again and lands on the marketing home page. Nothing tells them what to do first.
2.1.2. A new account has 50 credits today (`FREE_SIGNUP_BALANCE`); this spec raises it to 100 (AC42). A full mock test has 14 questions and costs 100 (seed price), so a new learner cannot measure their level with it and still practice.
2.1.3. `Account.targetBand` and `Account.examDate` exist ([profile-fields](../profile-fields/requirements.md)) and are only shown on the profile page. That spec left their use in exam picking out of scope; this spec adds it and moves their editing to the learning path page (AC26).
2.1.4. A completed mock test result offers no next exercise. The endpoints under `/attempt/stats` and `/mock-test/stats` need `ATTEMPT:LIST`, so a learner has no view of their own progress.
2.1.5. `MockTestService` already picks random questions from the active forecast, stores snapshots, resumes an open session, scores and aggregates by criterion and by part.
2.1.6. `Question` and `Topic` have no difficulty.
2.1.7. `WalletService.refund` writes a ledger row of 0 points when it finds no charge, and `RefundService` then sends a "refunded" notification. A free test that fails would trigger both.

### 2.2. Decisions Already Made

2.2.1. The placement test has the same structure for everyone and is **not** picked by band: IELTS Speaking has one test format, and equal tests can be compared later.
2.2.2. The path is built by rules, not written by an LLM. The same input gives the same kind of path, and each choice can be explained to the learner.
2.2.3. Scores are estimates by AI. The product never promises a band.
2.2.4. A higher band takes longer to reach. The length of a milestone comes from **study hours**, not from a fixed number of weeks:

- **Base:** the [guided learning hours of Cambridge English](https://support.cambridgeenglish.org/hc/en-gb/articles/202838506-Guided-learning-hours) (cumulative: B1 350 to 400, B2 500 to 600, C1 700 to 800, C2 1,000 to 1,200) and the [IELTS and CEFR mapping](https://ielts.org/organisations/ielts-for-organisations/compare-ielts/ielts-and-the-cefr) (B2 from 5.5, C1 from 7.0, C2 from 8.5).
- **Calculation:** the hours between the middles of two levels (175, 200, 350), divided by 3 half-band steps, then by 4 because Speaking is one of four skills: about 15, 17 and 30 hours per half band.
- **Limits:** Cambridge does not split its hours by skill, so the quarter is an assumption. The Cambridge page blocks automated reading; its figures were taken from search results and must be checked in a browser before they are quoted elsewhere. Real progress can be slower: in [Kang et al. (2021)](https://ielts.org/cdn/Research/investigation-of-relationships-between-learner-background-linguistic-progression-and-score-gain-kang-et-al-2021.pdf), 52 learners gained 0.3 band overall and 0.125 in Speaking (not significant) after 12 weeks. The lengths are a planning estimate, never a promise.

2.2.5. The content model stays as it is. A forecast holds two kinds of unit: a **topic** with its Part 1 questions, and a **cue card** (the Part 2 question) with its Part 3 questions. A cue card remains a `Question` of part 2, because a learner answers it: attempts, vocabulary, audio and forecast links all point to a `questionId`. A separate `CueCard` model was rejected for this reason in [question-bank](../question-bank/design.md), clause 1.2. The difficulty belongs to the unit (AC27), and the learning path reads units only through `ContentUnitService`, so it does not depend on how they are stored.

2.2.6. Long plans discourage learners. The main page shows today's session and a road of 2 weeks. The road of the whole plan, with its weeks, is one press away (AC21, AC46), and the weeks of the first half band also stand beside each pace, because they help to choose one (AC3).

### 2.3. Terms

| Term           | Meaning                                                                                                                                                                                     |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Placement test | The free test that estimates the level: 3 Part 1 questions of one topic, 1 cue card, 2 Part 3 questions of that cue card                                                                    |
| Milestone test | A later free test with the same structure, which decides whether the learner moves to the next milestone                                                                                    |
| Level sample   | 3 Part 1 answers, 1 cue card and 1 Part 3 answer, all scored in the last 30 days: the least needed to estimate a level without the placement test                                           |
| Starter week   | The temporary first week of a learner whose level is unknown. Its sessions collect the level sample                                                                                         |
| Level          | The Speaking band the path starts from: entered by the learner, or measured by the placement test, the level sample or a milestone test                                                     |
| Milestone      | A step of +0.5 band between the current level and the target                                                                                                                                |
| Path week      | 7 days counted from the day the path starts, in Vietnam time                                                                                                                                |
| Pace           | How long one session is: `LIGHT` 15 minutes, `NORMAL` 30, `FAST` 45. One pace for all study days, chosen by the learner. It is the length of a session, not the difficulty of its questions |
| Session        | The work of one study day, made of blocks of about 15 minutes: 1, 2 or 3 blocks by the pace                                                                                                 |
| Step           | A small goal: the sessions of 2 weeks (2 x study days). It counts finished sessions, not dates, and goes on across weeks and milestones, so a missed day delays it and never fails it       |
| Task           | `ANSWER` (record an answer), `REDO` (answer the same question again after reading its result), `VOCAB` (review the words of a question), `MOCK` (take a mock test of a given type)          |

### 2.4. Flow

```mermaid
flowchart TD
    A[Create account, signed in, 100 credits] --> B[Survey, 5 screens with defaults]
    B --> C{Knows the Speaking band?}
    C -->|yes, enters it| E[Level is known]
    C -->|no| D{Free placement test}
    D -->|takes it| E
    D -->|later| F[Starter week: 5 scored answers]
    F --> E
    E --> G[Path: milestones of +0.5 band]
    G --> H[Week: one session per study day]
    H -->|sessions of 2 weeks| R2[+20 credits]
    H --> J{Milestone test open?}
    J -->|no| K[Next week, built from the latest scores]
    K --> H
    J -->|yes| L[Milestone test, free, no deadline]
    L -->|below the milestone| K
    L -->|reached| M[+50 credits]
    M --> N{Target reached?}
    N -->|no| G
    N -->|yes| O[Congratulation, suggest a higher target, weeks go on]
```

## 3. User Stories

- **US1.** As a new learner, I want to say which band I need, when I take the exam, on which days I can study and for how long, so that the path fits my life.
- **US2.** As a learner who does not know their band, I want a short free test, so that I know where I start.
- **US8.** As a learner who already has an IELTS Speaking band, I want to enter it, so that I do not have to take a test.
- **US3.** As a learner, I want to see only today's session and this week's progress, so that I am not overwhelmed.
- **US4.** As a learner, I want the path to follow my latest scores, so that I work on what holds me back.
- **US5.** As a learner, I want to see my progress and the weeks I finished, so that I stay motivated.
- **US6.** As a learner, I want a small reward when I keep going, so that I have a reason to come back.
- **US7.** As an administrator, I want to set how hard a topic or a cue card is, so that beginners get suitable exercises.

## 4. Acceptance Criteria

### 4.1. Sign-up and Survey

- **AC1.** [BE] WHEN `POST /auth/verify-register` succeeds, THEN it creates the account and signs the learner in, with the same cookies and session rules as `POST /auth/login`.
- **AC2.** [FE] The survey is part of creating an account and cannot be skipped. WHEN a signed-in learner has not answered it, THEN it opens before any other page, for a new account (OTP or Google) and once for an existing learner. WHEN the learner closes the page before the end, THEN it opens again on the next visit. After it, the learner goes to the page they wanted. An account that has any admin permission never sees it. The sign-in, payment and public API routes are not blocked.
- **AC3.** [FE] The survey has 5 screens, one question each, with a progress bar and a back button. Every question has a default already chosen, so a learner can press "Continue" through all of them:

  | Screen                          | Values                                   | Default                                                                            |
  | :------------------------------ | :--------------------------------------- | :--------------------------------------------------------------------------------- |
  | Do you know your Speaking band? | No, or a band from 1.0 to 9.0 (step 0.5) | No                                                                                 |
  | Target band                     | 4.0 to 9.0 (step 0.5)                    | The value of the profile; else the entered band + 1.0, within 4.0 to 9.0; else 6.5 |
  | Exam date                       | "Not decided yet", or a date from today  | The value of the profile when it is not in the past; else "Not decided yet"        |
  | Study days                      | 3 to 7 weekdays                          | Monday, Wednesday, Friday                                                          |
  | Pace                            | `LIGHT`, `NORMAL`, `FAST`                | `NORMAL`                                                                           |

  The target screen says that it can be changed at any time. The pace screen shows, for each pace, the minutes of a session, the weeks for the first half band and the expected credits per week (AC47).

- **AC4.** [BE] The survey is saved on the server in one request, at the end. Target band and exam date are the existing account fields with their existing rules. WHEN a value is invalid, THEN `422` and nothing is saved.
- **AC5.** [FE] WHEN the level is known after the survey (entered, or from recent answers by AC37), THEN the learning path opens. WHEN not, THEN one screen offers the free placement test as the main button and "Later" as the second one. "Later" opens the starter week.
- **AC37.** [BE] WHEN the survey is saved without a band and no placement test is completed, THEN the learner has a starter week: the level sample spread over their study days, `MEDIUM` content, normal prices (45 credits at the seed prices, within the signup gift). The pace does not change it. WHEN the level sample is complete, THEN the level is computed from it with the same rule as a test, and the real path replaces the starter week without any action of the learner. Answers recorded outside the starter week count too, so an existing learner with a complete sample gets the real path right after the survey.
- **AC38.** [FE] The starter week is labelled as temporary, shows how many answers are still needed ("3 of 5"), shows no milestones, and offers the two faster ways: the free placement test, or entering the band.
- **AC48.** [BE] A learner can enter or change their Speaking band at any time. The path is then built again from that band (AC26). An entered band gives no reward. WHEN the learner has no scored answer yet, THEN the weak criterion is unknown and the week trains the three parts equally.
- **AC49.** [BE] WHEN the band was entered, at least 10 answers were scored since, and their average (last 10) is 1.0 band or more away from it, THEN the page suggests the measured value. The learner decides; the level never changes by itself.

### 4.2. Placement Test

- **AC6.** [BE] WHEN a learner starts the placement test, THEN a test with the structure of 2.3 is created from the active forecast. It prefers `MEDIUM` content (AC27) and uses any difficulty when there is not enough of it. No credit is charged and no ledger row is written.
- **AC7.** [BE] A learner has at most one completed placement test, taken instead of entering a band or later to check it; its result replaces the level, higher or lower. WHEN one is open, THEN starting again returns the open one, so a learner never has two. `409` WHEN one is completed, WHEN the level already comes from a milestone test, or WHEN 3 tests did not count because they had no words (AC10). A test that failed because of the system is not limited.
- **AC8.** [FE] The placement test uses the existing mock test room, with a microphone check before it and a notice that it is free and takes about 7 minutes.
- **AC9.** [BE] WHEN the scoring of a placement or milestone test fails, THEN the learner can take it again for free, no ledger row is written and no "refunded" notification is sent.
- **AC10.** [BE] WHEN at least half of the answers of a placement test contain no words, THEN it does not count as completed, the level does not change, and the learner is asked to take it again.
- **AC11.** [FE] The result shows the overall level as a half-band range that contains the unrounded average (for example "5.0–5.5"), the four criteria, the strongest and the weakest criterion, the distance to the target, and the text that this is an AI estimate. Its main button opens the learning path.

### 4.3. Building the Path

- **AC12.** [BE] WHEN the survey is saved and the level is known, from the entered band, the placement test or the level sample (AC37), THEN one path is created. Two events at the same time create one path.
- **AC13.** [BE] The path holds the milestones from the current level to the target, one per 0.5 band. Each milestone needs a number of Speaking hours (2.2.4). Its planned length is those hours divided by the hours per week of the learner (study days x minutes of the pace), rounded up, and at least 4 weeks:

  | Starts from   | Hours | 3 days `LIGHT` | 3 days `NORMAL` | 3 days `FAST` |
  | :------------ | :---- | :------------- | :-------------- | :------------ |
  | 5.0 and below | 15    | 20 weeks       | 10 weeks        | 7 weeks       |
  | 5.5 to 6.5    | 17    | 23 weeks       | 12 weeks        | 8 weeks       |
  | 7.0 and above | 30    | 40 weeks       | 20 weeks        | 14 weeks      |

  The wait before a new test after a lower result is half of the planned length, rounded up, and at least 4 weeks. A learner who reaches the band earlier moves on earlier (AC39). WHEN the target is not above the current level, THEN the path has one maintenance milestone without a test and suggests a higher target.

- **AC14.** [BE] WHEN the exam date leaves less time than the milestones need, THEN the path keeps only the milestones that fit (at least one), is marked as tight, and names the milestone that fits before the exam. [FE] The page says so plainly and links to the change of the goal (AC26).
- **AC15.** [BE] Only the current week has detailed sessions. Later weeks show their milestone only, because their content depends on future scores.
- **AC16.** [BE] Each week has one session per study day, a focus criterion and a focus part. Each session has as many blocks as the pace (2.3) and at least one scored task (`ANSWER`, `REDO` or `MOCK`). The focus is the lowest average of the learner's last 10 scored answers, the placement test included. The same focus criterion is not used more than 2 weeks in a row while another criterion is also below the target.
- **AC17.** [BE] The focus criterion decides the tasks:

  | Focus         | Tasks                                                                   |
  | :------------ | :---------------------------------------------------------------------- |
  | Fluency       | `ANSWER`, then `REDO` of the same question with fewer pauses            |
  | Lexical       | `VOCAB` of a question, then `ANSWER` that question                      |
  | Grammar       | `ANSWER`, then `REDO` using the corrections of the result               |
  | Pronunciation | `ANSWER`, then `REDO` after listening to the words marked in the result |

  A Part 2 block has one `ANSWER` and no `REDO`, because the answer alone fills the block and costs 20 credits.

- **AC18.** [BE] Questions come from the active forecast. A topic or cue card the learner has not practiced comes first. Difficulty follows the current level: below 5.0 `EASY`; 5.0 to 6.0 `EASY` and `MEDIUM`; above 6.0 `MEDIUM` and `HARD`. WHEN there is not enough content, THEN the nearest difficulty is used.
- **AC19.** [BE] WHEN 30 days or less are left before the exam, THEN difficulty is ignored, the sessions cover topics not practiced yet across the three parts, and each week has one `MOCK` task.
- **AC20.** [BE] WHEN the first week of the real path is built, THEN its total price is not above the balance of the learner, as long as the balance pays for one Part 1 question per session. At the seed prices a new learner who entered a band or took the test can do a full `NORMAL` week of 3 sessions (100 credits).

### 4.4. Following the Path

- **AC21.** [FE] The learning path page shows four things: the **road** of the current step, today's session, the week and the goal.
  - The road has one stop per session of the step (done, next, later with its day) and ends at the reward ("+20"). A red pin marks where the learner stands. A second tab, "Whole journey", shows the milestones from the current level to the target with their planned weeks and rewards.
  - Today's session shows its tasks, minutes and price in credits, one start button, and the reason for the focus in one sentence.
  - The week shows the study days with their state, and says that a missed session waits until Sunday.
  - The goal shows the target, the current level and the exam date, with one button to change them (AC26).
  - Three notices are always visible when they apply: a tight exam date (AC14), an open milestone test (AC40) and the suggestion of AC49.
  - On a phone the road fills the page and today's session is a bar at the bottom that opens its tasks.
  - WHEN a learner signs in and has no `returnUrl`, THEN this page opens.
- **AC22.** [BE] WHEN an answer to the question of an `ANSWER` or `REDO` task, or a mock test of the type of a `MOCK` task, is submitted after the task became available and is scored, THEN the task is done without any action of the learner. A failed scoring does not complete a task. A `VOCAB` task is marked by the learner.
- **AC23.** [BE] WHEN a study day is missed, THEN its session stays next in line for the rest of that week. Only one session is shown at a time, and sessions left at the end of the week are dropped, not added to the next week.
- **AC24.** [BE] WHEN a week ends, THEN the next one is built from the latest scores (AC16 to AC19). A learner who comes back after several weeks gets one new week, not the weeks they missed.
- **AC25.** [BE] The milestone test opens in the last planned week of the milestone, WHEN at least half of the planned study time of the milestone is done. A finished session counts with the minutes of its pace. The time needed is fixed when the milestone starts and changes only with the study days and the pace. WHEN it is not reached in time, THEN the milestone goes on week by week and the test opens as soon as it is reached.
- **AC39.** [BE] The milestone test opens early WHEN the average of the last 10 scored answers of the milestone reaches its band and at least 4 weeks have passed since the last test, or since the path started when there was no test.
- **AC40.** [BE] An open milestone test has no deadline: not taking it is never a failed test, the weekly sessions go on, and a test that was interrupted can be resumed. [FE] The page shows the open test above today's session, and the learner takes it when they want.
- **AC41.** [BE] WHEN the result is at or above the milestone, THEN the path moves to the first milestone above the result. WHEN it is lower, THEN the learner stays in the milestone and never goes down; a new test opens after the wait of AC13, counted from the day the test was taken, when half of the study time planned for that wait is done, or early by AC39. WHEN the target is reached, THEN the path is completed and a higher target is suggested.
- **AC26.** [BE] WHEN the learner changes the band, the target, the exam date, the study days or the pace, THEN the path is computed again **from the current level**, which is the last one entered or measured. Practice inside an unfinished milestone does not count as a reached band. What stays: passed milestones, scores, finished weeks, credits, the step, and the study time already done in the current milestone when that milestone is still in the path. What is built again: the remaining milestones, their length, the opening of the test, and the sessions of this week that have no finished task. WHEN the exam date has passed, THEN the path pauses and asks for a new date. [FE] All of them are changed in one place, on the learning path page, and no longer on the profile page. The form shows the weeks to the target and to the next milestone and the expected credits per week before the learner saves.
- **AC46.** [BE] WHEN the sessions of a step are done (2.3), THEN the learner gets 20 credits, once for that step, and the next step starts. A step has no test and no deadline. The sessions of the starter week count.
- **AC47.** [BE] The expected credits per week and the planned weeks of each pace and number of study days come from the server, from the current prices and the same rules that build the path, so a screen never shows a figure the path does not follow.

### 4.5. Difficulty of Content

- **AC27.** [BE] Each content unit (2.2.5), a `Topic` or a cue card, has a `difficulty`: `EASY`, `MEDIUM` or `HARD`. A Part 1 question takes the difficulty of its topic and a Part 3 question that of its cue card. Content without a value counts as `MEDIUM`, so existing data needs no migration.
- **AC28.** [BE] [FE] An administrator can set the difficulty when creating, editing and importing topics and cue cards, and filter the admin lists by it. The existing permissions apply.
- **AC29.** The difficulty is never used in scoring and is never shown to a learner as a band.

### 4.6. Progress

- **AC30.** [BE] [FE] The learner sees their own progress: the band of the placement and milestone tests over time, the average of each criterion by week and over their last 10 scored answers, and speech rate and pauses per minute by week. WHEN there is too little data for a figure, THEN the screen says so and shows no zero.
- **AC31.** [FE] WHEN a `REDO` is scored, THEN the learner sees the first and the new result of that question side by side.
- **AC50.** [BE] [FE] The learner sees the history of their path: the weeks, newest first, each with its sessions (done, started or missed), their tasks and results. A result opens the existing detail of that answer. The history of a question shows every practice answer to it, recorded inside or outside the path.

### 4.7. Rewards

- **AC42.** [BE] WHEN an account is created, by OTP or by Google, THEN it gets 100 credits instead of 50, recorded in the ledger as today. Existing accounts get nothing more.
- **AC43.** [BE] WHEN a milestone test moves the path forward, THEN the learner gets 50 credits: once per test, also when the result passes several milestones, and once per band value for the whole life of the account, also when the path is built again.
- **AC44.** [BE] A reward is a ledger row with its own reason, written in the same transaction as the balance. Two events at the same time give one reward. Every reward needs scored answers; there is none for signing in or for a full calendar week.
- **AC45.** [FE] The page shows the next reward before it is earned and a message when one is given. WHEN a milestone is passed, THEN a congratulation screen shows the old and the new band, the weeks and sessions it took, the criterion that grew most and the reward. WHEN it is the target, THEN the screen suggests a higher one.

### 4.8. Quality

- **AC32.** [BE] Every learning path endpoint needs a signed-in learner and acts on that learner's data only. `401` without a session; a task of another learner answers `404`.
- **AC33.** [BE] Building a path or a week calls no external service (LLM, speech, payment).
- **AC34.** [BE] [FE] Tests cover each rule of 4.1 to 4.7, including: a failed free test, a silent test, an entered band, no band and no test (starter week), a tight exam date, a missed week, a changed pace and a changed target in the middle of a milestone, two parallel starts, an early milestone test, each reward asked twice, and a learner without credits.
- **AC35.** [BE] Existing practice, mock test prices, results, history and statistics keep working, with or without a path. Each answer has a kind (`PRACTICE`, `MOCK_TEST`, `LEVEL_TEST`), so placement and milestone tests are not counted as mock tests in the admin statistics.
- **AC36.** The documents that this feature makes wrong (requirements, scoring flow, payment and credit, endpoint index, data dictionary, index) are updated in the same change.

## 5. API Contract (Outline)

Request and response shapes are fixed in `design.md`.

| Method and path                        | Purpose                                                                   | Main errors         |
| :------------------------------------- | :------------------------------------------------------------------------ | :------------------ |
| `POST /auth/verify-register`           | Changed: also signs in (AC1)                                              | as today            |
| `GET /learning-path/me`                | State, path, current week, today's session                                | `401`               |
| `PUT /learning-path/goal`              | Save the survey or change the band, target, exam date, study days or pace | `401`, `422`        |
| `GET /learning-path/pace-options`      | Minutes, planned weeks and expected credits of each pace (AC47)           | `401`               |
| `POST /learning-path/test`             | Start or resume the placement or milestone test                           | `401`, `409`        |
| `PUT /learning-path/task/:id/complete` | Mark a `VOCAB` task as done                                               | `401`, `404`, `409` |
| `GET /learning-path/progress`          | Figures of AC30                                                           | `401`               |
| `GET /learning-path/week`              | Weeks of the path, newest first, in pages (AC50)                          | `401`               |
| `GET /account/me`                      | Changed: also returns `onboardedAt` (AC2)                                 | as today            |
| Admin topic and question routes        | Changed: accept and return `difficulty`                                   | as today            |

## 6. Out of Scope

- Reminders by email or push, streaks and badges.
- Booking a date for a test: an open test has no deadline (AC40).
- Lessons, videos or exercises that are not speaking questions, vocabulary or mock tests.
- A path written by an LLM, or a predicted band or date.
- Android screens. The rules live in the backend, so the app can use the same API later.
- Random questions suggested every day: today's session is the suggestion, and everyone has one after the survey.
- Rewards for signing in or for inviting friends.
- Admin figures about the learning path (how many learners have one, how far they are). The data is stored, so they can be added later.
- Voice rooms as a task of the path.
- A difficulty filter on the learner's forecast pages.
- Moving cue cards to their own collection (2.2.5).

## 7. Owner's Decisions (2026-12-23)

- **Q1. Onboarding:** the survey is required, in the style of a step-by-step setup with every answer preselected (AC2, AC3). The placement test is not (AC5).
- **Q2. Price of the tests:** the placement and milestone tests are free (AC6, AC25). At the seed practice prices the six answers are worth 55 credits.
- **Q3. Price of the daily sessions:** the learner pays the normal prices, shown before each session (AC20, AC21). The price of each part does not change.
- **Q4. Length of a milestone:** computed from study hours (15, 17 and 30 hours per half band) and the hours per week of the learner (AC13).
- **Q5. Difficulty:** three levels set by an administrator on topics and cue cards (AC27, AC28). Cue cards stay in `Question` (2.2.5).
- **Q6. When to test:** once per milestone, not every 4 weeks. Open from the last week without a deadline, early for a fast learner (AC25, AC39 to AC41). Needed by everyone, also by a learner who entered a band.
- **Q7. Credits given:** 100 for a new account, 20 for each step of 2 weeks, 50 for a passed milestone (AC42, AC43, AC46). No reward for the first session or per calendar week.
- **Q8. Study time:** the learner chooses study days and one pace for all of them (15, 30 or 45 minutes), not hours per week. Default `NORMAL` (AC3).
- **Q9. Not discouraging:** the page shows today, the week and a 2-week road. The long plan is shown on request (AC21, AC46).
- **Q10. Level:** a learner who knows their band enters it and takes no placement test; the others take the test or let 5 scored answers show it (AC5, AC37, AC48). The learner can change it at any time.
- **Q11. Changing the goal:** the path is computed again from the current level, not from daily scores; finished work stays (AC26).
- **Q12. Answers:** one `Attempt` collection for practice inside and outside the path, with an enum for the kind of answer instead of a flag (AC35). Free practice stays as it is.
- **Q13. History:** the finished weeks of the path can be read again (AC50).
- **Q14. Screens (2026-12-24):** the screens follow the approved designs: light and dark, desktop and phone, with a sidebar for a signed-in learner. The sidebar and the redesign of the existing screens are a separate spec, [learner-redesign](../learner-redesign/requirements.md).
