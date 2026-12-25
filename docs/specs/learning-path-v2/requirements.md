# Learning Path v2: Requirements (Backend and Frontend)

> Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**). AC numbers are shared by both repos and are new to this spec.
> Status: **Approved** by the owner (step 1, 2026-12-25), with the proposals of section 9.
> Changes the shipped feature described in [learning-path](../learning-path/requirements.md), called "v1" below. A rule of v1 that section 5 does not list stays as it is.

---

## 1. Goal

Make the learning path feel like one connected plan: each stage of about two weeks has one theme (or two or three neighbouring ones) across the three parts, gives more sessions to the part the learner is weak at, ends with a short review test, and never treats a word list as an exercise. Levels are confirmed by a full test, and what a test has measured is never lost.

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

| Term (English, UI text) | Meaning                                                                                                                           |
| :---------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| Milestone, "Mốc"        | A step of +0.5 band. Ends with the milestone test                                                                                 |
| Stage, "Chặng"          | `study days x 2` sessions, about 2 weeks. Called "step" in v1. Counts finished sessions, not dates, and goes on across milestones |
| Theme, "Chủ đề"         | A broad subject (Family, Environment) that groups Part 1 topics and cue cards                                                     |
| Session, "Buổi"         | The work of one study day: 15, 30 or 45 minutes by the pace                                                                       |
| Mini test               | The last session of a stage: 6 questions the learner has already answered                                                         |
| Latest score            | The score of the newest scored answer to a question. A question counts once, however often it was repeated                        |
| Measured band           | The highest band of the completed placement and milestone tests                                                                   |
| Learning band           | The band the path is built for: difficulty, milestones. Called "level" in v1                                                      |

### 2.3. How a score is built

IELTS scores four criteria. Every other number comes from them:

1. Each answer has 4 criterion scores.
2. **Per part**, each criterion is the average of the latest scores of the questions of that part. At the end of a stage the Mini test counts for 30% of it (AC10).
3. **Part score** = average of the 4 criteria of that part. It decides how many sessions each part gets.
4. **Criterion score** = average of the 3 parts, each part counting the same. It decides the advice.
5. **Band** = average of the 4 criterion scores of a test, rounded to 0.5. Only a test gives one.

Part and criterion scores are never rounded in a calculation.

### 2.4. Guide, not gate

The path suggests; the learner decides. The questions, repeats, review sessions, the Mini test and the time of a milestone test can all be changed or skipped (AC16, AC23, AC27, AC48, AC49). Only six things are fixed, because the plan, the scores or the credits depend on them: the order of themes (AC4), a session opens after the one before it is done (AC13), no study past the current week (AC18), the lower limit of the band (AC34), a band rises only by a test, and the limits on rewards (AC41).

### 2.5. Planning values

Every number of section 4 (shares, k, questions per session, minimums, prices of a new try) is a default kept in one place in the backend, to be tuned after user testing without changing the rules. Minutes are estimates that include preparing and reading the result: Part 1 question 4, cue card 10, Part 3 question 5; below band 5.0 they are multiplied by 1.25. They were not measured with learners.

### 2.6. The first themes

IELTS publishes no list of subjects. The owner chose the subjects and the order of the 20 topic units of [Cambridge Vocabulary for IELTS](https://assets.cambridge.org/97805217/09750/frontmatter/9780521709750_frontmatter.pdf) (contents and map of the book). The product uses its own names, not the unit titles of the book, and does not mention Cambridge.

1 Family and friends, 2 Body and mind, 3 Health and food, 4 Lifestyle and leisure, 5 Study, 6 Language and communication, 7 Travel, 8 Time and history, 9 Nature, 10 Space and science, 11 Buildings and homes, 12 Technology, 13 The modern world, 14 City life, 15 Environment, 16 Energy, 17 Business and work, 18 Law, 19 Media, 20 Arts.

In a trial with the Q3 content (112 units, difficulty ignored), 12 themes fill a default stage alone, and Energy has no content. With the rule of AC5 the 20 themes make 13 stages for 3 days of 30 minutes, 10 for 5 days of 30 minutes and 8 for 7 days of 45 minutes.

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
- **AC3.** [BE] [FE] The admin theme list shows, for the active forecast, how many Part 1 questions, cue cards and Part 3 questions each theme has by difficulty, and warns WHEN a theme cannot fill a default stage (3 days, 30 minutes) or content has no theme.
- **AC4.** [BE] Themes have one fixed order, set by the administrator and the same for every learner. The first list is the 20 subjects of section 2.6. WHEN a stage starts, THEN it gets the first theme in the order that the learner has not learned yet, and keeps it until it ends. After the last theme the order starts again, with questions not practiced yet first. A change of the order applies from the next stage.
- **AC5.** [BE] WHEN a theme does not have enough suitable questions the learner has not practiced, THEN the stage also takes the theme after it, and so on until it is full, at most 3 themes (design 2.4.3). All of them count as learned, and the next stage starts after the last one. A theme without any content is passed over until it has some. WHEN no theme can be used, THEN topics and cue cards are picked one by one as in v1, so the path works before the content is grouped.
- **AC6.** [FE] The learner does not choose or change themes, and the survey does not ask about them. The page shows the theme of the current stage, or its two or three themes.

### 4.2. Stage and Sessions

- **AC7.** [BE] A stage has S = study days x 2 sessions. The last one is the Mini test. A week has at most 5 sessions with new questions, so N = min(S - 1, 10). The other sessions are light review sessions without new questions (AC53). With 6 days the light session ends the first week; with 7 days the light sessions are the 4th and the 7th of the first week and the 4th of the second.
- **AC8.** [BE] The split of the N sessions between Part 1, Part 2 and separate Part 3 has three levels, by the learning band when the stage starts. They use the same limits as the difficulty (AC14):

  | Level      | Learning band | Split                                                                                                                        |
  | :--------- | :------------ | :--------------------------------------------------------------------------------------------------------------------------- |
  | Foundation | below 5.0     | Fixed: half Part 1 (rounded up), the rest shared by Part 2 and separate Part 3, Part 2 first. The weak part moves no session |
  | Gradual    | 5.0 to 6.0    | Equal, then at most 1 session moves to the weak part                                                                         |
  | Full       | 6.5 and above | Equal, then all k sessions of AC9 move                                                                                       |

  Equal means N / 3 each; the first extra session goes to Part 2 and the second to Part 1, because a Part 2 session already holds Part 3 questions at 30 and 45 minutes. Every stage starts again from this split, so changes never add up. The equal split follows IELTS, which rates the average performance across all parts ([band descriptors](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-band-descriptors.pdf)). The Foundation split is a choice of the product: the same document says that a band 4 speaker has enough vocabulary for familiar topics only.

- **AC9.** [BE] G = the highest minus the lowest part score. WHEN G is 0.5 or more, THEN k = min(ceil(G x N / 5), round(N / 4)) sessions move to the weakest part, at most 1 at the Gradual level. They come from the strongest part, then from the middle one. At least 1 session of Part 1 and 2 of Part 2 stay, and 1 of separate Part 3 at the 15-minute pace. No part gets more than half of the N sessions (rounded up). Separate Part 3 has at most one session more than Part 2, so that enough cue cards were spoken: a move that breaks this limit takes its session from the next part instead, and WHEN Part 3 is the weak part, a session taken from Part 1 then goes to Part 2. On a tie the weakest is Part 2, then Part 3, then Part 1.

  Every schedule day by day is in [schedules.md](./schedules.md). Example for G = 1.0, 30 or 45 minutes (Part 1 / Part 2 / separate Part 3). The strongest part is Part 3 when Part 1 is weak, else Part 1:

  | Days | S   | Foundation | Equal | Gradual: Part 1 weak | Part 2 weak | Part 3 weak | Full: Part 1 weak | Part 2 weak | Part 3 weak |
  | :--- | :-- | :--------- | :---- | :------------------- | :---------- | :---------- | :---------------- | :---------- | :---------- |
  | 3    | 6   | 3/1/1      | 2/2/1 | 3/2/0                | 1/3/1       | 1/2/2       | 3/2/0             | 1/3/1       | 1/2/2       |
  | 4    | 8   | 4/2/1      | 2/3/2 | 3/3/1                | 1/4/2       | 1/3/3       | 4/3/0             | 1/4/2       | 1/3/3       |
  | 5    | 10  | 5/2/2      | 3/3/3 | 4/3/2                | 2/4/3       | 2/3/4       | 5/3/1             | 1/5/3       | 1/4/4       |
  | 6    | 12  | 5/3/2      | 3/4/3 | 4/4/2                | 2/5/3       | 2/4/4       | 5/4/1             | 2/5/3       | 1/4/5       |
  | 7    | 14  | 5/3/2      | 3/4/3 | 4/4/2                | 2/5/3       | 2/4/4       | 5/4/1             | 2/5/3       | 1/4/5       |

- **AC10.** [BE] At the end of a stage each criterion of each part gets a **stage score** = 70% practice + 30% Mini test, and the part scores of AC9 are built from these stage scores (2.3). Practice = the average of the latest scores, before the Mini test, of the questions answered during the stage, inside or outside the path. WHEN a part has fewer than 2 such questions, THEN older ones are added. WHEN the Mini test was skipped or does not count (AC54), THEN practice is 100%. An answer without words does not count. With 30%, one answer of the Mini test that is 1.0 too low moves a part score by 0.3 at most, which is below the 0.5 of AC9.
- **AC11.** [BE] In the first stage the scores come from the placement test or the starter answers, and k is at most 1 at every level. WHEN the learner only entered a band and has no scored answer, THEN no session moves. The learner is not asked which part is weak and cannot choose it.
- **AC12.** [BE] A session trains one part. New questions per session:

  | Session         | 15 minutes           | 30 minutes                     | 45 minutes                      |
  | :-------------- | :------------------- | :----------------------------- | :------------------------------ |
  | Part 1          | 3 (2 below band 5.0) | 4 (3 below band 5.0)           | 5 (4 below band 5.0)            |
  | Part 2          | 1 cue card           | 1 cue card + 1 Part 3 question | 1 cue card + 2 Part 3 questions |
  | Separate Part 3 | 2                    | 3                              | 4                               |

- **AC13.** [BE] The parts alternate: the first session is Part 1, then two sessions of the same part follow each other only WHEN no other part can come next. A separate Part 3 session comes after at least one Part 2 session. The Mini test is last. Inside a part, easier questions come first. A session opens only WHEN the one before it is done. A Part 1 session may use more than one topic of the theme. The Part 3 questions of a Part 2 session belong to its cue card. A separate Part 3 session uses the cue cards already spoken in the stage; WHEN they have no question left, THEN it uses another cue card of the theme.
- **AC14.** [BE] Difficulty follows the learning band as in v1 (below 5.0 easy; 5.0 to 6.0 easy and medium; above 6.0 medium and hard). Questions not practiced yet come first, then those practiced longest ago.
- **AC15.** [BE] A session with new questions is done WHEN each of its questions has one scored answer with words. Nothing has to be repeated. The counts of AC12 leave time to repeat each question about once in a session of 30 or 45 minutes (by the estimates of 2.5).
- **AC16.** [FE] The learner can repeat any question, during a session or later, without a limit and at the normal price, which is shown before each answer. After a session the page suggests, and never requires, one question of the session to repeat: the lowest one in the weak criterion. A repeat shows the last and the new result side by side.
- **AC52.** [BE] [FE] The path page has a list "Nên ôn" for every schedule: the learned questions whose latest score is below the learning band, the lowest first, then the one not spoken for longest. A question leaves the list when its latest score reaches the band, and stays in it across stages until then. A question spoken today enters the list the next day. The page shows the first 3, each with its latest score and one thing to improve, and a link to all. It shows no count of overdue questions and no red. A question opens the practice page, with the last result and the suggested words above the recorder; opening it is free, a scored answer has the normal price.
- **AC53.** [BE] [FE] A review session is a session of the stage that suggests the first questions of that list: 3 without a cue card at the 15-minute pace, else 4 with one cue card at most. The learner repeats any of them, in any order. "Xong buổi ôn" closes the session after any number of repeats, also none, and opens the next one. WHEN fewer questions are in the list, THEN only those are shown. WHEN there are none, THEN the page says so and offers to rest, or to repeat the learned questions not spoken for longest. Neither skipping nor closing it early counts as a missed session (AC51).
- **AC48.** [BE] [FE] The learner can swap a question they have not answered for another one of the same part and theme, while there is one left. Swapping again goes on to the next one, until all of them were shown. Swapping a cue card also swaps its Part 3 questions. It is free and has no other limit.
- **AC17.** [BE] The path creates no `VOCAB` and no `REDO` task any more. [FE] The suggested words stay with each question on the practice page.
- **AC18.** [BE] A week holds the next unfinished sessions of the stage, one per study day. The learner can do them ahead of their day within the week, one after the other (AC13), never those of the next week. A missed session is not lost: it comes first in the next week, and the stage takes longer.
- **AC19.** [BE] WHEN a stage ends inside a week, THEN the study days left in that week belong to the next stage, which is built when the Mini test has been scored or skipped.
- **AC20.** [BE] WHEN the study days or the pace change during a stage, THEN the stage keeps its number of sessions and its split. A new pace changes the questions of sessions not started; new study days change the size of the next stage.
- **AC21.** [BE] The content and the price of a week do not depend on the learner's balance.

### 4.3. Mini Test

- **AC22.** [BE] The Mini test has 3 Part 1 questions, 1 cue card and 2 Part 3 questions, picked at random from what the learner answered in this stage, those not spoken for longest first, whatever their scores: a test made of the weakest questions would measure too low. Repairing weak questions is the task of the list of AC52. WHEN there are not enough Part 3 questions, THEN it takes one the learner has not answered from the same cue card.
- **AC23.** [BE] It is free, once per stage, opens when the other sessions of the stage are done, and has no deadline. It is recommended, not required (AC49). It has no pass or fail and never changes the learning band or the measured band. Its scores count for 30% of the stage (AC10) and become the latest scores of its questions for the list of AC52.
- **AC24.** [BE] WHEN it is scored, THEN the stage ends and the next one is built from the stage scores (AC10). The condition for an early milestone test (AC27) is checked at once, and the page offers the test WHEN it is met.
- **AC54.** [BE] WHEN at least half of its answers contain no words, THEN the Mini test does not count: it gives no reward and no report, and the learner can take it again or skip it.
- **AC49.** [BE] [FE] The learner can skip the Mini test, as well as a review session (AC53); the next session then opens. A stage whose Mini test was skipped ends without the report and without the second reward (AC41).
- **AC25.** [FE] The result is the report of the stage, which only the Mini test opens: for each part the practice score and the Mini test score, the criterion that grew most, the one that still needs work, the reward, and the button to the next stage. It also says in one sentence what the next stage works on: the weak part, and the weak criterion ("Chặng này tập trung Part 2, chú ý ngữ pháp"). At the Foundation level, or WHEN no session moves, THEN it names no weak part as the focus of the stage: it says that the stage builds the base with Part 1, or trains the three parts equally, and suggests which weak questions to repeat.

### 4.4. Milestone Test

- **AC26.** [BE] The milestone test has the size of a full test: 9 Part 1 questions, 1 cue card, 4 Part 3 questions. It prefers questions the learner has not practiced from the themes learned in the milestone, then not practiced from other themes.
- **AC27.** [BE] It opens as in v1 (last planned week, half of the study time done), or early WHEN at least one stage was finished since the path started or since the last milestone test, and the average of the three part scores (at least 2 questions each, latest scores) reaches the milestone. The early rule is checked after each session. An open test that was not started has no deadline.
- **AC28.** [BE] The first test of a milestone is free. WHEN the result is not above the learning band, THEN the learner keeps the band and goes on, and can take a new test with new questions: at any time for the price of a full mock test (100 credits today), or for free after finishing one more stage. This replaces the wait of v1.
- **AC29.** [FE] After such a result the screen shows the band, the weakest part and what is missing. "Học tiếp" is the main button and the paid test, with its price, the second one.
- **AC30.** [BE] WHEN the result is above the learning band, THEN the path moves to the first milestone above the result. The number of sessions and the split of the running stage stay, also WHEN the new band has another level (AC8); only sessions not started get questions of the new difficulty. A passed milestone has no second test.
- **AC31.** [BE] WHEN a milestone test is completed during a stage of which at least one session is done, THEN the Mini test of that stage counts as done. It gives the reward of the Mini test, and its scores take the place of the 30% (AC10).
- **AC32.** [BE] A started milestone test can be resumed for 24 hours. After that it starts again with new questions, at no cost, and does not count as a try. Leaving a test to look up its questions therefore gives nothing.
- **AC33.** [BE] WHEN the scoring of an answer fails in a placement, Mini or milestone test, THEN the test keeps its questions and only that answer is recorded again, at no cost. It never counts as an attempt.

### 4.5. Bands

- **AC34.** [BE] The measured band only rises. The learner can set the learning band to any value at or above it, up and down; a lower value gives `422`. Without a completed test there is no lower limit. Starter answers, practice and Mini tests do not set it.
- **AC35.** [BE] WHEN a milestone test measures a band above the measured band but not above the learning band, THEN the measured band rises, the learning band stays, and the page suggests the measured one. The suggestion of v1 stays, but from the latest scores of 10 questions instead of 10 answers, and is never below the measured band.
- **AC36.** [FE] The page shows the learning band, the practice average with one decimal, labelled as practice (the average of the part scores from the latest score of each question, the same number that opens the test early in AC27), and the next milestone. WHEN the learning band differs from the measured band, THEN both are shown.

### 4.6. Goal and Exam Date

- **AC37.** [BE] [FE] WHEN the target does not fit the exam date, THEN the last survey screen and the goal form say so before saving, with the band that can be reached. The figure comes from the server. The buttons are "Đặt mục tiêu X" (main), change the pace, and keep the target. The calendar blocks nothing and the target never changes by itself. The notice on the path page gets the same main button.
- **AC38.** [FE] WHEN not even half a band fits, THEN the text says that the time left suits preparing at the current band, and offers no lower target.
- **AC39.** [FE] The survey and the goal form show minutes and weeks for each pace, and no credits per week. The price of each session is still shown before it starts.
- **AC50.** [FE] Choosing 6 or 7 days with 45 minutes shows a note that the schedule is dense and that 1 or 2 days of rest help. It blocks nothing.
- **AC51.** [BE] [FE] WHEN a stage ends in which at least 3 planned sessions were missed on their day and not done in that week, THEN the page asks once whether the schedule is too dense, with a button for one study day less (not below 3) and a button to keep it.
- **AC40.** Study days stay 3 to 7. With 2 days a stage would have 3 learning sessions, one per part, and nothing could move to the weak part.

### 4.7. Rewards

- **AC41.** [BE] A stage gives 20 credits: 10 WHEN its sessions with new questions are done, and 10 more WHEN its Mini test is completed, whatever the score. A passed milestone test gives 50 credits for each milestone passed that was never rewarded on this account, at most 100 per test, also for a paid test.

### 4.8. Screens

- **AC42.** [FE] The road of the stage names both levels ("Chặng 2, đang tới mốc 5.5") and the theme, marks the Mini test as its last stop, and shows the reward. The "Whole journey" tab stays.

### 4.9. Encouragement and Reminders

- **AC55.** [BE] [FE] **On the page.** The path page shows at most one encouraging line: the practice average is at most 0.3 below the milestone ("Điểm luyện của bạn đang 5.3, gần mốc 5.5 rồi!"), else one session is left in the stage. It speaks of the practice average and never promises a band, because only a test gives one. These lines are not sent as a notification. The result page keeps its comparison with the last answer, and the milestone and stage messages of v1 stay.
- **AC56.** [BE] **Reminders** are a push notification, for learners who turned push on, and an entry in the bell for everyone. At most one is sent a day, at the hour the learner chose, and none on a day the learner already practiced. WHEN several fit, THEN the first of this list is sent: 30 or 7 days before the exam (suggests a mock test), a milestone test has opened, a longer break (AC57), a session is planned today ("Hôm nay có buổi Part 2, khoảng 30 phút").
- **AC57.** [BE] WHEN 3 days have passed since the last answer and at least one study day among them was missed, THEN one reminder says that the session is waiting; WHEN 7 days have passed, THEN a second one. After the first one the daily session reminders stop, and after the second one all reminders stop until the learner practices again.
- **AC58.** [BE] [FE] Reminders are on by default, at 19:00 Vietnam time. The learner can turn them off or choose a full hour from 6:00 to 22:00, on the notification page.
- **AC59.** [FE] A reminder opens the path page. The texts do not blame, do not threaten and count no streak of days.

### 4.10. Existing Learners and Quality

- **AC43.** [BE] A learner in the middle of a v1 step finishes it by the old size; the next stage follows this spec. Their measured band comes from the tests they completed. Finished weeks with `VOCAB` and `REDO` tasks can still be read, and an open one no longer blocks its session.
- **AC44.** [BE] The sessions of the starter week do not count in the first stage. This changes v1, AC46.
- **AC45.** [BE] Two events at the same time create one stage, one Mini test, one charge and one reward. Building a stage calls no external service.
- **AC46.** [BE] [FE] Tests cover each rule of 4.1 to 4.9, including every row and limit of AC8 and AC9 at the three levels, all part scores from 4.0 to 8.0 in steps of 0.5, a band that crosses a level during a stage, a theme that is too small, no theme at all, a missed week, a changed pace, a result between the measured and the learning band, and a paid test that fails to be scored.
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
| AC39, AC41      | Early opening after one stage instead of 4 weeks; the wait is replaced by AC28                |
| AC40            | Stays for a test that was not started; a started one gets new questions after 24 hours (AC32) |
| AC43, AC46      | Up to 100 credits per test (AC41); starter sessions do not count (AC44)                       |

## 6. API Contract (Outline)

Shapes are fixed in `design.md`.

| Method and path                          | Change                                                                                                                                                       |
| :--------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /learning-path/me`                  | Stage with theme, split and focus (part and criterion); measured band; practice average; Mini and milestone test with price                                  |
| `PUT /learning-path/goal`                | `422` for a band below the measured one                                                                                                                      |
| Swap a question, skip the Mini test      | New actions (AC48, AC49)                                                                                                                                     |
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
- Review is suggested, never required: one list for every schedule, and light sessions for 6 and 7 days (AC52, AC53).
- One session trains one part; Part 2 goes with 0, 1 or 2 Part 3 questions by the pace (AC12).
- No vocabulary task; no required repeats; the newest score counts (AC10, AC15 to AC17).
- Themes follow the 20 subjects of the Cambridge vocabulary book in a fixed order (2.6, AC4); a small theme is joined with the next one (AC5). Part shares follow the scores automatically (AC9, AC11), with three levels: more Part 1 below 5.0, a gradual change from 5.0, the full change from 6.5 (AC8).
- Mini test at the end of each stage with learned questions; the milestone test is a full test (AC22, AC26).
- A test result is a lower limit for the band (AC34).
- The first milestone test is free, a new try can be paid (AC28). Several milestones passed give several rewards (AC41).
- No study past the current week (AC18). No credits per week when choosing a pace (AC39).
- The Mini test is free because scoring now runs mainly on Gemini and the self-hosted pronunciation analyzer. By the cost figures of [evidence-based-scoring](../evidence-based-scoring/requirements.md) it costs about 500 to 850 VND; with Azure and Groq about 3,500 to 3,800 VND, which would make the lightest schedule lose money. The providers of the production server must be checked before release.

## 9. Open Questions

- **Q1. Last 30 days before the exam.** v1 puts one mock test in every week, which costs credits. Proposal: at the end of a stage the learner chooses between the free Mini test and a full mock test at the normal price, with the mock test recommended. Topics not practiced yet come before the theme.
- **Q2. Grouping the Q3 content** (47 topics, 65 cue cards) into the themes of 2.6. Proposal: Claude proposes the theme and the difficulty of each in one file, and marks Part 3 questions that do not belong to their cue card (at least three cards of Q3 have some); the owner reviews it, then it is imported and can be changed in the admin pages at any time. The path works without it (AC5), but has no themes until then.
- **Q3. Preparation for Part 2.** The mock test room gives 1 minute and a note; the practice page gives neither. Proposal: add both to the practice page in this feature, as a help the learner can skip and start speaking at once.
