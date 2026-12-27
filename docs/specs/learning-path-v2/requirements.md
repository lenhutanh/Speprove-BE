# Learning Path v2: Requirements (Backend and Frontend)

> Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**). AC numbers are shared by both repos and are new to this spec.
> Status: **Approved** by the owner (step 1, 2026-12-25), with the proposals of section 9. **Amended on 2026-12-27**, before any release: the size and the split of a stage, reviews for every schedule, the choice of topics and cue cards, the required Mini test and the opening of the milestone test (section 10). Approved by the owner on 2026-12-27. Coded on 2026-12-27 as part 7 of [tasks.md](./tasks.md).
> Changes the shipped feature described in [learning-path](../learning-path/requirements.md), called "v1" below. A rule of v1 that section 5 does not list stays as it is.

---

## 1. Goal

Make the learning path feel like one connected plan: each stage has one theme (or two or three neighbouring ones) across the three parts, a size that follows from short formulas, time to review and, from band 7.0, one more session on the weak part. It ends with a short test, and never treats a word list as an exercise. Levels are confirmed by a full test, and what a test has measured is never lost.

## 2. Context

### 2.1. Problems of v1

2.1.1. Topics are picked one by one, so the Part 1 questions, the cue card and the Part 3 questions of a week are not related. The Part 3 block even avoids the cue card of the Part 2 block of the same week.
2.1.2. The weak part changes little. In a simulation of 15 schedules (3 to 7 days, 3 paces), 9 split the parts evenly whatever the scores, and the other 6 gave the weak part one more block at most.
2.1.3. The focus takes the weakest criterion first, then the part that is lowest in that criterion, so it can name a part that is not the weakest.
2.1.4. The `VOCAB` task only shows suggested words. It is not practice.
2.1.5. The milestone test has 6 questions, too few to confirm a band.
2.1.6. A learner can set a band below the one a test measured.
2.1.7. The notice about an unreachable target appears only after the path is saved.

### 2.2. Terms

| Term (English, UI text) | Meaning                                                                                                                                           |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| Milestone, "Mốc"        | A step of +0.5 band. Ends with the milestone test                                                                                                 |
| Stage, "Chặng"          | Learning sessions, review sessions and a Mini test (AC7). Called "step" in v1. Counts finished sessions, not dates, and goes on across milestones |
| Learning session        | A session with new questions of one part                                                                                                          |
| Practice time           | The minutes of new questions that a stage gives to a part (AC8)                                                                                   |
| Theme, "Chủ đề"         | A broad subject (Family, Environment) that groups Part 1 topics and cue cards                                                                     |
| Session, "Buổi"         | The work of one study day: up to 15, 30 or 45 minutes by the pace                                                                                 |
| Mini test               | The last session of a stage: 6 questions the learner has already answered                                                                         |
| Latest score            | The score of the newest scored answer to a question. A question counts once, however often it was repeated                                        |
| Measured band           | The highest band of the completed placement and milestone tests                                                                                   |
| Learning band           | The band the path is built for: difficulty, milestones. Called "level" in v1                                                                      |

### 2.3. How a score is built

IELTS scores four criteria. Every other number comes from them:

1. Each answer has 4 criterion scores.
2. **Per part**, each criterion is the average of the latest scores of the questions of that part. At the end of a stage the Mini test counts for 30% of it (AC10).
3. **Part score** = average of the 4 criteria of that part. It decides how many sessions each part gets.
4. **Criterion score** = average of the 3 parts, each part counting the same. It decides the advice.
5. **Band** = average of the 4 criterion scores of a test, rounded to 0.5. Only a test gives one.

Part and criterion scores are never rounded in a calculation.

### 2.4. Guide, not gate

The path suggests; the learner decides. The questions, repeats, review sessions and the time of a milestone test can all be changed or skipped (AC16, AC27, AC48, AC53). Only seven things are fixed, because the plan, the scores or the credits depend on them: the order of themes (AC4), the Mini test (AC23), a session opens after the one before it is done (AC13), no study past the current week (AC18), the lower limit of the band (AC34), a band rises only by a test, and the limits on rewards (AC41).

### 2.5. Planning values

Every number of section 4 (practice times, minutes per question, questions per session, the share of reviews, the gap of a weak part, prices of a new try) is a default kept in one place in the backend, to be tuned after user testing without changing the rules. The minutes per question are 4 for a Part 1 question, 10 for a cue card and 5 for a Part 3 question; they include preparing and reading the result and were not measured with learners. IELTS sets three parts, four criteria with equal weight and about the same time for each part; the other numbers are choices of the product, and no text calls them an IELTS standard.

### 2.6. The first themes

IELTS publishes no list of subjects. The owner chose the subjects and the order of the 20 topic units of [Cambridge Vocabulary for IELTS](https://assets.cambridge.org/97805217/09750/frontmatter/9780521709750_frontmatter.pdf) (contents and map of the book). The product uses its own names, not the unit titles of the book, and does not mention Cambridge.

1 Family and friends, 2 Body and mind, 3 Health and food, 4 Lifestyle and leisure, 5 Study, 6 Language and communication, 7 Travel, 8 Time and history, 9 Nature, 10 Space and science, 11 Buildings and homes, 12 Technology, 13 The modern world, 14 City life, 15 Environment, 16 Energy, 17 Business and work, 18 Law, 19 Media, 20 Arts.

In a trial with the Q3 content (112 units, difficulty ignored), 9 themes fill a stage of 30-minute sessions alone, and Energy has no content. With the rule of AC5 all themes make 12 such stages, which use about 44% of the Part 1 questions, 55% of the cue cards and 24% of the Part 3 questions. A stage does not have to use up its theme.

## 3. User Stories

- **US1.** As a learner, I want the questions of a stage to share a theme, so that ideas and words from one session help me in the next.
- **US2.** As a learner, I want more sessions on the part I am weak at, so that the path fits me.
- **US3.** As a learner, I want to review what I learned at the end of a stage, so that I remember it and see what improved.
- **US4.** As a learner, I want to repeat any question as often as I like, so that I decide when it is good enough.
- **US5.** As a learner who improves fast, I want to take the milestone test early, so that I do not wait for a date.
- **US6.** As a learner who did not pass, I want to try again soon, so that one bad day does not stop me.
- **US7.** As a learner, I want to know before I save that my target does not fit my exam date, so that I can choose with open eyes.
- **US8.** As an administrator, I want to group topics and cue cards into ordered themes, so that the path can use them.

## 4. Acceptance Criteria

### 4.1. Themes

- **AC1.** [BE] A `Theme` has a name, an order and a status (active or hidden). A Part 1 topic and a cue card each belong to one theme or to none. A Part 3 question follows its cue card. Vocabulary stays linked to questions only.
- **AC2.** [BE] [FE] An administrator can create, rename, order and hide themes, and set the theme of a topic or a cue card when creating, editing and importing it. The admin lists can be filtered by theme, also by "no theme". A theme used by a stage is hidden, never deleted.
- **AC3.** [BE] [FE] The admin theme list shows, for the active forecast, how many Part 1 questions, cue cards and Part 3 questions each theme has by difficulty, and warns WHEN a theme cannot fill a default stage (30 minutes, from band 5.0) or content has no theme.
- **AC4.** [BE] Themes have one fixed order, set by the administrator and the same for every learner. The first list is the 20 subjects of section 2.6. WHEN a stage starts, THEN it gets the first theme in the order that the learner has not learned yet, and keeps it until it ends. After the last theme the order starts again, with questions not practiced yet first. A change of the order applies from the next stage.
- **AC5.** [BE] WHEN a theme does not have enough suitable questions the learner has not practiced, THEN the stage also takes the theme after it, and so on until it is full, at most 3 themes (design 2.4.3). All of them count as learned, and the next stage starts after the last one. A theme without any content is passed over until it has some. WHEN no theme can be used, THEN topics and cue cards are picked one by one as in v1, so the path works before the content is grouped.
- **AC6.** [FE] The learner does not choose or change themes, and the survey does not ask about them. The page shows the theme of the current stage, or its two or three themes.

### 4.2. Stage and Sessions

- **AC7.** [BE] A stage is its learning sessions, its review sessions and one Mini test at the end. The numbers are computed when the stage starts and never written down as a table in the code:

  - `learning sessions of a part = ceil(practice time / (questions per session x minutes per question))`, with AC8, AC12 and 2.5.
  - `reviews = max(1, round(learning sessions / 4))`, a half rounded up. Review number `i` comes after learning session number `floor(i x learning sessions / reviews)`, so they are spread evenly and the last one is right before the Mini test.

  The study days do not change the size, only the time: `weeks = total sessions / study days`. There is no limit on sessions with new questions a week.

- **AC8.** [BE] The learning band when the stage starts decides the practice time, the move to the weak part and the difficulty (AC14), with one set of ranges:

  |                                        | Below 5.0            | 5.0 to 6.5            | From 7.0              |
  | :------------------------------------- | :------------------- | :-------------------- | :-------------------- |
  | Aim                                    | Build the base       | Train all parts       | Work on the weak part |
  | Practice time, Part 1 / 2 / 3          | 45 / 20 / 15 minutes | 30 / 30 / 30 minutes  | 30 / 30 / 30 minutes  |
  | A session moves to the weak part (AC9) | No                   | One (when gap >= 1.0) | One (when gap >= 0.5) |

  The equal time follows IELTS, which gives each part about the same time and rates the average performance across all parts ([band descriptors](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-band-descriptors.pdf)). Below 5.0 Part 1 gets about half: the same document says that a band 4 speaker has enough vocabulary for familiar topics only. The formulas of AC7 give:

  | Band      | Pace | Part 1 / 2 / 3 | Learning | Reviews, after learning session | Total |
  | :-------- | :--- | :------------- | :------- | :------------------------------ | :---- |
  | Below 5.0 | 15   | 6 / 2 / 2      | 10       | 3, after 3, 6 and 10            | 14    |
  | Below 5.0 | 30   | 4 / 2 / 1      | 7        | 2, after 3 and 7                | 10    |
  | Below 5.0 | 45   | 3 / 2 / 1      | 6        | 2, after 3 and 6                | 9     |
  | From 5.0  | 15   | 3 / 3 / 3      | 9        | 2, after 4 and 9                | 12    |
  | From 5.0  | 30   | 2 / 3 / 2      | 7        | 2, after 3 and 7                | 10    |
  | From 5.0  | 45   | 2 / 3 / 2      | 7        | 2, after 3 and 7                | 10    |

- **AC9.** [BE] WHEN the learning band is 5.0 to 6.5 and the highest part score is at least 1.0 above the lowest, OR the learning band is 7.0 or more and the gap is at least 0.5, THEN one learning session moves from the strongest part to the weakest, and the total stays the same. On a tie the weakest is Part 2, then Part 3, then Part 1, and the strongest is Part 1, then Part 3, then Part 2. Every stage starts again from AC7, so moves never add up. Separate Part 3 has at most one session more than Part 2, because it continues a cue card: WHEN a move would break this, THEN the session comes from Part 1 instead. This happens only at the 15-minute pace with Part 3 the weakest and Part 2 the strongest, and gives 2 / 3 / 4.

  Example at 30 or 45 minutes: Part 1 weak and Part 3 strong 3 / 3 / 1, Part 2 weak and Part 1 strong 1 / 4 / 2, Part 3 weak and Part 1 strong 1 / 3 / 3.

- **AC10.** [BE] At the end of a stage each criterion of each part gets a **stage score** = 70% practice + 30% Mini test, and the part scores of AC9 are built from these stage scores (2.3). Practice = the average of the latest scores, before the Mini test, of the questions answered during the stage, inside or outside the path. WHEN a part has fewer than 2 such questions, THEN older ones are added. Earlier stages do not count otherwise. An answer without words does not count. With 30%, one answer of the Mini test that is 1.0 too low moves a part score by 0.3 at most, which is below the 0.5 of AC9.
- **AC11.** [BE] In the first stage AC9 uses the scores of the placement test or the starter answers. WHEN the learner only entered a band and a part has no score, THEN no session moves. The learner is not asked which part is weak and cannot choose it.
- **AC12.** [BE] A session trains one part. New questions per session:

  | Session | 15 minutes           | 30 minutes           | 45 minutes           |
  | :------ | :------------------- | :------------------- | :------------------- |
  | Part 1  | 3 (2 below band 5.0) | 4 (3 below band 5.0) | 5 (4 below band 5.0) |
  | Part 2  | 1 cue card           | 1 cue card           | 1 cue card           |
  | Part 3  | 2                    | 3                    | 4                    |

- **AC13.** [BE] The parts alternate: the first session is Part 1, then two learning sessions of the same part follow each other only WHEN no other part can come next. A Part 3 session comes after at least one Part 2 session. A session opens only WHEN the one before it is done. Inside the theme each part has one rule:

  - **Part 1 finishes.** WHEN the topic of the last Part 1 session of the stage has questions not answered yet, THEN the next Part 1 session starts with them and fills up from another topic of the theme.
  - **Part 2 starts new.** Each session has a cue card not spoken in this stage.
  - **Part 3 follows.** A session takes the questions of the newest cue card spoken in the stage that no Part 3 session has continued yet. WHEN it has too few, or every card was continued, THEN the other cards spoken in the stage follow, the newest first, then another cue card of the theme. The path does not come back for questions that are left over.

- **AC14.** [BE] Difficulty follows the learning band, with the ranges of AC8 (below 5.0 easy; 5.0 to 6.5 easy and medium; from 7.0 medium and hard). Questions not practiced yet come first, then those practiced longest ago.
- **AC15.** [BE] A session with new questions is done WHEN each of its questions has one scored answer with words. Nothing has to be repeated. No score is required. The time left in a session is for repeats.
- **AC16.** [BE] [FE] The learner can repeat any question, during a session or later, without a limit and at the normal price, which is shown before each answer. The latest score counts, never an average. After each scored answer of a session the result shows one of two things. Score **below** the learning band: one thing to improve, "Nói lại" with its price, and "Câu tiếp theo". Score **at or above** it: a short praise and "Câu tiếp theo". This is part of the page, not a notification, and blocks nothing. The thing to improve is the comment of the judge on the weak criterion of the stage, or on the lowest criterion of the answer WHEN there is none. A repeat shows the last and the new result side by side. The path page has the same two ways on for every scored question of the open and the finished sessions of the stage: "Nói lại" with its price below the learning band, else "Xem lại".
- **AC52.** [BE] [FE] The path page has a list "Nên ôn" for every schedule: the questions answered since the running stage started, in any of its weeks, whose latest score is below the learning band and that are due. A question leaves the list when its latest score reaches the band or when the stage ends; a new stage starts with an empty list. The learner can still repeat an older question from the forecast (AC16). A question is due 1 day after it was spoken on a first day, 3 days after a second day and 7 days after a third or later day, counting the days of this stage (spaced repetition with growing intervals; several answers on one day count as one). The one that is overdue for longest comes first, then the lower score. So a question that was not reviewed yet comes before one that was, and nobody sees the same question every day. The dates are computed from the saved answers, nothing is stored. The page shows the first 3, each with its latest score and one thing to improve, and a link to all. It shows no count of overdue questions and no red. A question opens the practice page, with the last result and the suggested words above the recorder; opening it is free, a scored answer has the normal price.
- **AC53.** [BE] [FE] A review session is a session of the stage that suggests the first questions of that list: 3 without a cue card at the 15-minute pace, else 4 with one cue card at most. The learner repeats any of them, in any order. "Xong buổi ôn" closes the session after any number of repeats, also none, and opens the next one. WHEN fewer questions are in the list, THEN only those are shown. WHEN there are none, THEN the page says so and offers to rest, or to repeat the questions of this stage not spoken for longest. Neither skipping nor closing it early counts as a missed session (AC51).
- **AC48.** [BE] [FE] The questions of a session stand under the topic of Part 1 or the cue card of Part 3 that they belong to. The learner cannot swap a question: the real test has no such choice, avoiding hard questions would make the score of a part wrong, and the questions of a session belong together (AC13). Only a question that an administrator hides is replaced. (Owner, 2026-12-27: this takes the place of the free swap.)
- **AC17.** [BE] The path creates no `VOCAB` and no `REDO` task any more. [FE] The suggested words stay with each question on the practice page.
- **AC18.** [BE] A week holds the next unfinished sessions of the stage, one per study day. The learner can do them ahead of their day within the week, one after the other (AC13), never those of the next week. A missed session is not lost: it comes first in the next week, and the stage takes longer.
- **AC19.** [BE] WHEN a stage ends inside a week, THEN the study days left in that week belong to the next stage, which is built when the Mini test has been scored.
- **AC20.** [BE] The plan of a stage is fixed when it starts. WHEN the study days, the pace or the band change during a stage, THEN it keeps its number of sessions and its split. Sessions not started get the questions per session of the new pace and the difficulty of the new band; the size and the split change from the next stage.
- **AC21.** [BE] The content and the price of a week do not depend on the learner's balance.

### 4.3. Mini Test

- **AC22.** [BE] The Mini test has 3 Part 1 questions, 1 cue card and 2 Part 3 questions, picked at random from what the learner answered in this stage, those not spoken for longest first, whatever their scores: a test made of the weakest questions would measure too low. Repairing weak questions is the task of the list of AC52. WHEN there are not enough Part 3 questions, THEN it takes one the learner has not answered from the same cue card.
- **AC23.** [BE] It is free, once per stage, opens when the other sessions of the stage are done, and has no deadline. It is **required**: the next stage starts only after it is scored. It has no pass or fail and never changes the learning band or the measured band. Its scores count for 30% of the stage (AC10) and become the latest scores of its questions.
- **AC24.** [BE] WHEN it is scored, THEN the stage ends and the next one is built from the stage scores (AC10). The condition for an early milestone test (AC27) is checked at once, and the page offers the test WHEN it is met.
- **AC54.** [BE] WHEN at least half of its answers contain no words, OR any part of the Mini test has no answer with words, THEN the Mini test does not count: it gives no reward and no report, and the learner takes it again.
- **AC49.** [BE] [FE] Only a review session can be closed without an answer (AC53). A request to close the session of a Mini test by hand gives `409`, and the page has no button for it.
- **AC25.** [FE] The result is the report of the stage, which only the Mini test opens: for each part the practice score and the Mini test score, the criterion that grew most, the one that still needs work, the reward, and the button to the next stage. It also says in one sentence what the next stage works on: the weak part, and the weak criterion ("Chặng này tập trung Part 2, chú ý ngữ pháp"). WHEN no session moves, which is always so below 7.0, THEN it names no weak part as the focus of the stage: it says that the stage builds the base with Part 1 (below 5.0) or trains the three parts evenly. It lists no questions to repeat: that is the task of the review sessions (AC52, AC53).

### 4.4. Milestone Test

- **AC26.** [BE] The milestone test has the size of a full test: 9 Part 1 questions, 1 cue card, 4 Part 3 questions. It prefers questions the learner has not practiced from the themes learned in the milestone, then not practiced from other themes.
- **AC27.** [BE] It is offered early WHEN at least one stage was finished since the path started or since the last milestone test and its score (average of its three part scores, AC10, not rounded up) reaches the milestone; OR normally WHEN the learner reaches the final planned week of the milestone with at least half of its planned minutes studied. An offer that was not used stays open until the test is taken or the milestone changes, also after a weaker stage. It is never forced on the learner.
- **AC28.** [BE] The first test of a milestone is free. WHEN the result is not above the learning band, THEN the learner keeps the band and goes on, and can take a new test with new questions: in the same stage for the price of a full mock test (100 credits today), or for free once one more stage finishes. This replaces the wait of v1.
- **AC29.** [FE] After such a result the screen shows the band, the weakest part and what is missing. "Học tiếp" is the main button and the paid test, with its price, the second one.
- **AC30.** [BE] WHEN the result is above the learning band, THEN the path moves to the first milestone above the result. The number of sessions and the split of the running stage stay, also WHEN the new band has another level (AC8); only sessions not started get questions of the new difficulty. A passed milestone has no second test.
- **AC31.** [BE] WHEN a milestone test is completed during a stage of which at least one session is done, THEN the Mini test of that stage counts as done. It gives the reward of the Mini test, and its scores take the place of the 30% (AC10).
- **AC32.** [BE] A started milestone test can be resumed for 24 hours. After that it starts again with new questions, at no cost, and does not count as a try. Leaving a test to look up its questions therefore gives nothing.
- **AC33.** [BE] WHEN the scoring of an answer fails in a placement, Mini or milestone test, THEN the test keeps its questions and only that answer is recorded again, at no cost. It never counts as an attempt.

### 4.5. Bands

- **AC34.** [BE] The measured band only rises. The learner can set the learning band to any value at or above it, up and down; a lower value gives `422`. Without a completed test there is no lower limit. Starter answers, practice and Mini tests do not set it.
- **AC35.** [BE] WHEN a milestone test measures a band above the measured band but not above the learning band, THEN the measured band rises, the learning band stays, and the page suggests the measured one. The suggestion of v1 stays, but from the latest scores of 10 questions instead of 10 answers, and is never below the measured band.
- **AC36.** [FE] The page shows the learning band, the score of the newest finished stage with one decimal (the number that opens the test in AC27), and the next milestone with what is missing. Before the first stage ends it shows the practice average instead, labelled as practice. WHEN the learning band differs from the measured band, THEN both are shown.

### 4.6. Goal and Exam Date

- **AC37.** [BE] [FE] WHEN the target does not fit the exam date, THEN the last survey screen and the goal form say so before saving, with the band that can be reached. The figure comes from the server. The buttons are "Đặt mục tiêu X" (main), change the pace, and keep the target. The calendar blocks nothing and the target never changes by itself. The notice on the path page gets the same main button.
- **AC38.** [FE] WHEN not even half a band fits, THEN the text says that the time left suits preparing at the current band, and offers no lower target.
- **AC39.** [FE] The survey and the goal form show minutes and weeks for each pace, and no credits per week. The price of each session is still shown before it starts.
- **AC50.** [FE] Choosing 6 or 7 days with 45 minutes shows a note that the schedule is dense and that 1 or 2 days of rest help. It blocks nothing.
- **AC51.** [BE] [FE] WHEN a stage ends in which at least 3 planned sessions were missed on their day and not done in that week, THEN the page asks once whether the schedule is too dense, with a button for one study day less (not below 3) and a button to keep it.
- **AC40.** Study days stay 3 to 7. With 2 days a stage would take 5 to 7 weeks, too long without a new measure.

### 4.7. Rewards

- **AC41.** [BE] A stage gives 20 credits: 10 WHEN its sessions with new questions are done, and 10 more WHEN its Mini test is completed, whatever the score. A passed milestone test gives 50 credits for each milestone passed that was never rewarded on this account, at most 100 per test, also for a paid test.

### 4.8. Screens

- **AC42.** [FE] The road of the stage names both levels ("Chặng 2, đang tới mốc 5.5") and the theme, marks the Mini test as its last stop, and shows the reward. The "Whole journey" tab stays.

### 4.9. Encouragement and Reminders

- **AC55.** [BE] [FE] **On the page.** The path page shows at most one encouraging line: the number shown by AC36 is at most 0.3 below the milestone ("Điểm chặng của bạn đang 5.3, gần mốc 5.5 rồi!"), else one session is left in the stage. It speaks of that number and never promises a band, because only a test gives one. These lines are not sent as a notification. The result page keeps its comparison with the last answer, and the milestone and stage messages of v1 stay.
- **AC56.** [BE] **Reminders** are a push notification, for learners who turned push on, and an entry in the bell for everyone. At most one is sent a day, at the hour the learner chose, and none on a day the learner already practiced. WHEN several fit, THEN the first of this list is sent: 30 or 7 days before the exam (suggests a mock test), a milestone test has opened, a longer break (AC57), a session is planned today ("Hôm nay có buổi Part 2, khoảng 30 phút").
- **AC57.** [BE] WHEN 3 days have passed since the last answer and at least one study day among them was missed, THEN one reminder says that the session is waiting; WHEN 7 days have passed, THEN a second one. After the first one the daily session reminders stop, and after the second one all reminders stop until the learner practices again.
- **AC58.** [BE] [FE] Reminders are on by default, at 19:00 Vietnam time. The learner can turn them off or choose a full hour from 6:00 to 22:00, on the notification page.
- **AC59.** [FE] A reminder opens the path page. The texts do not blame, do not threaten and count no streak of days.

### 4.10. Existing Learners and Quality

- **AC43.** [BE] A learner in the middle of a v1 step finishes it by the old size; the next stage follows this spec. Their measured band comes from the tests they completed. Finished weeks with `VOCAB` and `REDO` tasks can still be read, and an open one no longer blocks its session.
- **AC60.** [BE] The amendment of 2026-12-27 needs no new field, collection, index or migration. A stage that is already planned keeps its plan and its number of sessions; a stage finished without a Mini test has no stage score and offers no milestone test.
- **AC44.** [BE] The sessions of the starter week do not count in the first stage. This changes v1, AC46.
- **AC45.** [BE] Two events at the same time create one stage, one Mini test, one charge and one reward. Building a stage calls no external service.
- **AC46.** [BE] [FE] Tests cover each rule of 4.1 to 4.9, including every row of AC8, each pair of weakest and strongest part at each pace, the bands 4.5, 5.0, 6.5 and 7.0, a gap just below and at 0.5, a band that crosses a range during a stage, a cue card with one Part 3 question, the due day after one, two and three days of practice and after several answers on one day, a theme that is too small, no theme at all, a missed week, a changed pace, a result between the measured and the learning band, and a paid test that fails to be scored.
- **AC47.** The documents that this feature makes wrong are updated in the same change, with a note in the v1 spec that points here.

## 5. What Changes in v1

| v1              | Change                                                                                        |
| :-------------- | :-------------------------------------------------------------------------------------------- |
| AC3, AC26, AC47 | No credits per week; the check of AC37; a lower limit for the band (AC34)                     |
| AC9, AC10       | A failed answer is recorded again instead of a new test (AC33)                                |
| AC16, AC17      | Replaced by 4.2                                                                               |
| AC18            | Theme first (AC4, AC5), then the v1 rules                                                     |
| AC19            | Depends on Q1                                                                                 |
| AC20            | Removed (AC21)                                                                                |
| AC22            | `REDO` and `VOCAB` no longer created; an answer without words does not complete a task        |
| AC23, AC24      | A missed session moves to the next week instead of being dropped (AC18)                       |
| AC39, AC41      | Opened by the stage score instead of the planned time; the wait is replaced by AC28           |
| AC40            | Stays for a test that was not started; a started one gets new questions after 24 hours (AC32) |
| AC43, AC46      | Up to 100 credits per test (AC41); starter sessions do not count (AC44)                       |

## 6. API Contract (Outline)

Shapes are fixed in `design.md`.

| Method and path                          | Change                                                                                                                                                       |
| :--------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /learning-path/me`                  | Stage with theme, split and focus (part and criterion); measured band; practice average; Mini and milestone test with price                                  |
| `PUT /learning-path/goal`                | `422` for a band below the measured one                                                                                                                      |
| Close a review session                   | New action (AC53)                                                                                                                                            |
| `GET /learning-path/pace-options`        | Accepts the exam date; returns the reachable band; no credits                                                                                                |
| `POST /learning-path/test`               | Also starts the Mini test and a paid milestone test (charged in the same transaction; the existing `INSUFFICIENT_BALANCE` error when the balance is too low) |
| `PUT /learning-path/task/:id/complete`   | Removed when the FE no longer calls it                                                                                                                       |
| Admin routes of themes                   | New                                                                                                                                                          |
| Admin topic and question routes, imports | Accept, return and filter by theme                                                                                                                           |

## 7. Out of Scope

- Vocabulary exercises. A vocabulary session may come later.
- Letting the learner choose the part or the theme to work on.
- A path or theme written by an LLM at run time.
- Changing the number of questions from the time a learner really took.
- Lowering the measured band after a long break.
- Several accounts by one person to collect the signup gift: a matter of sign-up, not of the path.
- Changing practice prices or the hours per half band.
- Android screens. Android receives the reminders by the push channel it already uses.
- Reminders by email, streaks and badges.

## 8. Decisions of the Owner (2026-12-25)

- Encouragement on the page and reminders by notification are part of this feature (AC55 to AC59). v1 had left reminders out.
- Sessions are done in order: the next one opens when the one before is done (AC13).
- Review is suggested, never required: one list and review sessions for every schedule (AC7, AC52, AC53).
- One session trains one part; a Part 2 session is one cue card alone at every pace (AC12, changed on 2026-12-27).
- No vocabulary task; no required repeats; the newest score counts (AC10, AC15 to AC17).
- Themes follow the 20 subjects of the Cambridge vocabulary book in a fixed order (2.6, AC4); a small theme is joined with the next one (AC5). Three band ranges (AC8, changed on 2026-12-27): more Part 1 below 5.0, even training from 5.0 to 6.5, one session to the weak part from 7.0.
- Mini test at the end of each stage with learned questions, required since 2026-12-27 (AC23); the milestone test is a full test (AC22, AC26).
- A test result is a lower limit for the band (AC34).
- The first milestone test is free, a new try can be paid (AC28). Several milestones passed give several rewards (AC41).
- No study past the current week (AC18). No credits per week when choosing a pace (AC39).
- The Mini test is free because scoring now runs mainly on Gemini and the self-hosted pronunciation analyzer. By the cost figures of [evidence-based-scoring](../evidence-based-scoring/requirements.md) it costs about 500 to 850 VND; with Azure and Groq about 3,500 to 3,800 VND, which would make the lightest schedule lose money. The providers of the production server must be checked before release.

## 9. Open Questions

- **Q1. Last 30 days before the exam.** v1 puts one mock test in every week, which costs credits. Proposal: at the end of a stage the learner chooses between the free Mini test and a full mock test at the normal price, with the mock test recommended. Topics not practiced yet come before the theme.
- **Q2. Grouping the Q3 content** (47 topics, 65 cue cards) into the themes of 2.6. Proposal: Claude proposes the theme and the difficulty of each in one file, and marks Part 3 questions that do not belong to their cue card (at least three cards of Q3 have some); the owner reviews it, then it is imported and can be changed in the admin pages at any time. The path works without it (AC5), but has no themes until then.
- **Q3. Preparation for Part 2.** The mock test room gives 1 minute and a note; the practice page gives neither. Proposal: add both to the practice page in this feature, as a help the learner can skip and start speaking at once.

## 10. Amendment of 2026-12-27

The first version was hard to explain: the size of a stage depended on the study days, only 6 and 7 days had reviews, and the split had three levels with two roundings. The owner chose simpler rules, with a formula for each number and without a change of the schema.

| Topic                 | First version                                | Now                                                                                                |
| :-------------------- | :------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| Size of a stage       | `study days x 2`                             | Computed from practice time and pace (AC7, AC8)                                                    |
| Reviews               | 1 or 3, for 6 and 7 days only                | One for four learning sessions, every schedule (AC7)                                               |
| Move to the weak part | From 5.0, up to `round(N / 4)` sessions      | One session: from 5.0 when gap >= 1.0, from 7.0 when gap >= 0.5 (AC9)                              |
| Difficulty            | Changes at 5.0 and above 6.0                 | Changes at 5.0 and at 7.0 (AC14)                                                                   |
| Part 2 session        | Cue card with 0 to 2 Part 3 questions        | One cue card (AC12)                                                                                |
| Choice of questions   | Any topic; the card with most questions left | Part 1 finishes, Part 2 starts new, Part 3 follows (AC13)                                          |
| Suggestion to repeat  | One a day                                    | After each answer below the band (AC16)                                                            |
| Order of the reviews  | Lowest score first                           | Spaced repetition: 1, 3, 7 days, longest overdue first, only questions of the running stage (AC52) |
| Mini test             | Can be skipped                               | Required (AC23, AC49)                                                                              |
| Milestone test        | By time or by practice average               | Early by stage score or normally at milestone schedule; free again after 1 more stage (AC27, AC28) |

Known trade-offs: from 5.0 to 6.5, probably most learners, every stage has the same split, so the personal part is the review, the thing to improve and the difficulty. With 3 days a week a stage takes 3 to 5 weeks. A 45-minute Part 2 session holds about 10 minutes of new work, so the page says "up to 45 minutes".

**Decided by the owner on 2026-12-27:** the milestone test opens by the score of a stage only (AC27), and reviews take questions of the running stage only, by spaced repetition after 1, 3 and 7 days (AC52, AC53). The intervals are starting values.

**Open for the owner:**

- **Q4. Content.** `part3ToCheck` in the themes file of Q3 names 9 cue cards whose Part 3 questions may not fit. AC13 makes them more visible, so the owner should review them before the release.
