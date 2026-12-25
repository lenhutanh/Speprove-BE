# Endpoint Index

Every HTTP route of the backend, generated from the `*.route.ts` files of the branch this document ships with. The conventions (envelope, status codes, pagination) are in [01-api-conventions.md](./01-api-conventions.md); error codes are in [02-error-codes.md](./02-error-codes.md). All paths are under `/api/v1`.

## 1. How to Read It

| Column     | Meaning                                                                                                                                                     |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth       | `public`: no token needed. `optional`: a token is read when present and the answer may differ for a signed-in user. `required`: a valid access token        |
| Permission | The permission code that `hasPermission` checks ([security and RBAC](../03-architecture/01-security-and-rbac.md)). `-` means the route checks no permission |
| Limit      | The rate limit as `limit, windowMs, action, strict`                                                                                                         |
| Gap        | `yes` marks a route that changes or lists data and has no permission check (security document 3.2)                                                          |

1.1. A route with Auth `required` and Permission `-` is available to every signed-in user; the service then restricts it to the user's own resources where that applies.
1.2. A permission check that exists in the code but is commented out is not shown, because it does not run.
1.3. This index is updated in the same change that adds, removes or protects a route.

## 2. Routes

### 2.1. `/account`

| Method | Path                      | Auth     | Permission            | Limit | Gap |
| :----- | :------------------------ | :------- | :-------------------- | :---- | :-- |
| GET    | `/account`                | required | ACCOUNT:LIST          | -     |     |
| GET    | `/account/stats`          | required | ACCOUNT:LIST          | -     |     |
| GET    | `/account/me`             | required | -                     | -     |     |
| PUT    | `/account/update-profile` | required | -                     | -     |     |
| PUT    | `/account/select-voice`   | required | -                     | -     |     |
| GET    | `/account/:id`            | required | ACCOUNT:VIEW          | -     |     |
| DELETE | `/account/:id`            | required | ACCOUNT:DELETE        | -     |     |
| PATCH  | `/account/:id/status`     | required | ACCOUNT:UPDATE_STATUS | -     |     |
| PATCH  | `/account/:id/group`      | required | ACCOUNT:ASSIGN_GROUP  | -     |     |

### 2.2. `/attempt`

| Method | Path                        | Auth     | Permission   | Limit | Gap |
| :----- | :-------------------------- | :------- | :----------- | :---- | :-- |
| POST   | `/attempt`                  | required | -            | -     |     |
| GET    | `/attempt`                  | required | -            | -     |     |
| GET    | `/attempt/stats`            | required | ATTEMPT:LIST | -     |     |
| GET    | `/attempt/stats/content`    | required | ATTEMPT:LIST | -     |     |
| GET    | `/attempt/stats/overview`   | required | ATTEMPT:LIST | -     |     |
| GET    | `/attempt/leaderboard`      | public   | -            | -     |     |
| GET    | `/attempt/practice-summary` | required | -            | -     |     |
| PUT    | `/attempt/:id/share`        | required | -            | -     |     |
| GET    | `/attempt/:id/word-audio`   | required | -            | -     |     |
| GET    | `/attempt/:id`              | required | -            | -     |     |

### 2.3. `/auth`

| Method | Path                           | Auth     | Permission | Limit                                  | Gap |
| :----- | :----------------------------- | :------- | :--------- | :------------------------------------- | :-- |
| POST   | `/auth/login`                  | public   | -          | 3, 10000, 'auth:login', true           |     |
| POST   | `/auth/register`               | public   | -          | -                                      |     |
| POST   | `/auth/resend-otp`             | public   | -          | `RESEND_OTP_IP`, `RESEND_OTP_EMAIL`    |     |
| POST   | `/auth/verify-register`        | public   | -          | -                                      |     |
| POST   | `/auth/refresh`                | public   | -          | 10, 10000, 'auth:refresh'              |     |
| POST   | `/auth/logout`                 | optional | -          | -                                      |     |
| POST   | `/auth/forgot-password`        | public   | -          | -                                      |     |
| POST   | `/auth/verify-forgot-password` | public   | -          | -                                      |     |
| POST   | `/auth/reset-password`         | public   | -          | -                                      |     |
| GET    | `/auth/google`                 | public   | -          | -                                      |     |
| GET    | `/auth/google/callback`        | public   | -          | -                                      |     |
| POST   | `/auth/google/mobile`          | public   | -          | `GOOGLE_MOBILE`                        |     |
| PUT    | `/auth/change-password`        | required | -          | -                                      |     |
| PUT    | `/auth/set-password`           | required | -          | -                                      |     |
| POST   | `/auth/change-email`           | required | -          | `CHANGE_EMAIL`, `CHANGE_EMAIL_ADDRESS` |     |
| POST   | `/auth/verify-change-email`    | required | -          | `VERIFY_CHANGE_EMAIL`                  |     |
| POST   | `/auth/socket-ticket`          | required | -          | -                                      |     |

### 2.4. `/credit-log`

| Method | Path              | Auth     | Permission      | Limit | Gap |
| :----- | :---------------- | :------- | :-------------- | :---- | :-- |
| GET    | `/credit-log`     | required | -               | -     |     |
| GET    | `/credit-log/all` | required | CREDIT_LOG:LIST | -     |     |

### 2.5. `/credit-package`

| Method | Path                         | Auth     | Permission            | Limit | Gap |
| :----- | :--------------------------- | :------- | :-------------------- | :---- | :-- |
| POST   | `/credit-package`            | required | CREDIT_PACKAGE:CREATE | -     |     |
| GET    | `/credit-package`            | public   | -                     | -     |     |
| GET    | `/credit-package/all`        | required | CREDIT_PACKAGE:LIST   | -     |     |
| PUT    | `/credit-package/:id`        | required | CREDIT_PACKAGE:UPDATE | -     |     |
| PUT    | `/credit-package/:id/status` | required | CREDIT_PACKAGE:UPDATE | -     |     |
| DELETE | `/credit-package/:id`        | required | CREDIT_PACKAGE:DELETE | -     |     |

### 2.6. `/file`

| Method | Path                 | Auth     | Permission | Limit | Gap |
| :----- | :------------------- | :------- | :--------- | :---- | :-- |
| POST   | `/file/uploads`      | required | -          | -     |     |
| POST   | `/file/:id/complete` | required | -          | -     |     |
| GET    | `/file/:id`          | required | -          | -     |     |

### 2.7. `/forecast-question`

| Method | Path                                 | Auth     | Permission                                 | Limit | Gap |
| :----- | :----------------------------------- | :------- | :----------------------------------------- | :---- | :-- |
| GET    | `/forecast-question`                 | optional | - (a `DRAFT` forecast needs FORECAST:LIST) | -     |     |
| GET    | `/forecast-question/:id`             | optional | - (a `DRAFT` forecast needs FORECAST:LIST) | -     |     |
| POST   | `/forecast-question/import`          | required | FORECAST:UPDATE                            | -     |     |
| DELETE | `/forecast-question/:id`             | required | FORECAST:UPDATE                            | -     |     |
| DELETE | `/forecast-question/topic-links/:id` | required | FORECAST:UPDATE                            | -     |     |

2.7.1. The two `DELETE` routes take the id of a link and remove links only: the topic, cue card or question stays in the bank and in the other forecasts. `topic-links/:id` takes the id of `GET /forecast-topic` and removes the topic with its Part 1 questions. `:id` takes the id of `GET /forecast-question`; a cue card goes with its Part 3 questions, any other question alone. Both answer `{ removedQuestions }`, `404` for a link that is not there, and `400` when a `PUBLISHED` forecast would keep no question. Any status is allowed.
2.7.2. For a caller with `FORECAST:LIST`, `GET /forecast-question?part=2` also gives the `difficulty` of each cue card and filters by `difficulty`. For any other caller the filter is ignored and the field is left out.

### 2.8. `/forecast-topic`

| Method | Path                  | Auth     | Permission                                 | Limit | Gap |
| :----- | :-------------------- | :------- | :----------------------------------------- | :---- | :-- |
| GET    | `/forecast-topic`     | optional | - (a `DRAFT` forecast needs FORECAST:LIST) | -     |     |
| GET    | `/forecast-topic/:id` | optional | - (a `DRAFT` forecast needs FORECAST:LIST) | -     |     |

2.8.1. For a caller with `FORECAST:LIST`, `GET /forecast-topic` also gives `difficulty` and `questionCount` (the questions of the topic in this forecast) and filters by `difficulty`.

### 2.9. `/forecast`

| Method | Path                          | Auth     | Permission                        | Limit | Gap |
| :----- | :---------------------------- | :------- | :-------------------------------- | :---- | :-- |
| POST   | `/forecast`                   | required | FORECAST:CREATE                   | -     |     |
| GET    | `/forecast`                   | optional | -                                 | -     |     |
| GET    | `/forecast/all`               | required | FORECAST:LIST                     | -     |     |
| GET    | `/forecast/period-status`     | required | FORECAST:LIST                     | -     |     |
| POST   | `/forecast/import`            | required | FORECAST:CREATE                   | -     |     |
| GET    | `/forecast/:id`               | optional | - (a `DRAFT` needs FORECAST:LIST) | -     |     |
| PUT    | `/forecast/:id`               | required | FORECAST:UPDATE                   | -     |     |
| DELETE | `/forecast/:id`               | required | FORECAST:DELETE                   | -     |     |
| PUT    | `/forecast/:id/status`        | required | FORECAST:UPDATE                   | -     |     |
| POST   | `/forecast/:id/import-topics` | required | FORECAST:UPDATE                   | -     |     |

2.9.1. `GET /forecast/all`, and `GET /forecast/:id` for a caller with `FORECAST:LIST`, give `content: { topics, cueCards, emptyTopics, emptyCueCards }`. An empty topic has no question in the forecast, an empty cue card no Part 3 question.
2.9.2. `POST /forecast/import` creates the forecast of the quarter or adds to it. What is already in the forecast stays as it is, and new items go after the last one of their topic or cue card.

### 2.10. `/group`

| Method | Path         | Auth     | Permission   | Limit | Gap |
| :----- | :----------- | :------- | :----------- | :---- | :-- |
| GET    | `/group`     | required | GROUP:LIST   | -     |     |
| POST   | `/group`     | required | GROUP:CREATE | -     |     |
| GET    | `/group/:id` | required | GROUP:VIEW   | -     |     |
| PUT    | `/group/:id` | required | GROUP:UPDATE | -     |     |
| DELETE | `/group/:id` | required | GROUP:DELETE | -     |     |

### 2.11. `/notification`

| Method | Path                         | Auth     | Permission | Limit | Gap |
| :----- | :--------------------------- | :------- | :--------- | :---- | :-- |
| GET    | `/notification`              | required | -          | -     |     |
| GET    | `/notification/unread-count` | required | -          | -     |     |
| PATCH  | `/notification/:id/read`     | required | -          | -     |     |
| PATCH  | `/notification/read-all`     | required | -          | -     |     |
| POST   | `/notification/device-token` | required | -          | -     |     |
| DELETE | `/notification/device-token` | required | -          | -     |     |

### 2.12. `/payment`

| Method | Path                     | Auth     | Permission     | Limit | Gap |
| :----- | :----------------------- | :------- | :------------- | :---- | :-- |
| POST   | `/payment/webhook/payos` | public   | -              | -     |     |
| POST   | `/payment`               | required | -              | -     |     |
| GET    | `/payment/all`           | required | PAYMENT:LIST   | -     |     |
| GET    | `/payment/summary`       | required | PAYMENT:LIST   | -     |     |
| GET    | `/payment/stats`         | required | PAYMENT:LIST   | -     |     |
| POST   | `/payment/:id/recheck`   | required | PAYMENT:UPDATE | -     |     |
| GET    | `/payment/:id`           | required | -              | -     |     |

### 2.13. `/permission-group`

| Method | Path                    | Auth     | Permission              | Limit | Gap |
| :----- | :---------------------- | :------- | :---------------------- | :---- | :-- |
| GET    | `/permission-group`     | required | PERMISSION_GROUP:LIST   | -     |     |
| POST   | `/permission-group`     | required | PERMISSION_GROUP:CREATE | -     |     |
| PUT    | `/permission-group/:id` | required | PERMISSION_GROUP:UPDATE | -     |     |
| DELETE | `/permission-group/:id` | required | PERMISSION_GROUP:DELETE | -     |     |

### 2.14. `/permission`

| Method | Path              | Auth     | Permission        | Limit | Gap |
| :----- | :---------------- | :------- | :---------------- | :---- | :-- |
| GET    | `/permission`     | required | PERMISSION:LIST   | -     |     |
| POST   | `/permission`     | required | PERMISSION:CREATE | -     |     |
| PUT    | `/permission/:id` | required | PERMISSION:UPDATE | -     |     |
| DELETE | `/permission/:id` | required | PERMISSION:DELETE | -     |     |

### 2.15. `/question`

| Method | Path                        | Auth     | Permission      | Limit                               | Gap |
| :----- | :-------------------------- | :------- | :-------------- | :---------------------------------- | :-- |
| POST   | `/question`                 | required | QUESTION:CREATE | -                                   |     |
| GET    | `/question`                 | required | QUESTION:LIST   | -                                   |     |
| POST   | `/question/import`          | required | QUESTION:CREATE | 10, 60000, 'question-import', false |     |
| PUT    | `/question/activate-drafts` | required | QUESTION:UPDATE | -                                   |     |
| GET    | `/question/:id`             | required | QUESTION:VIEW   | -                                   |     |
| GET    | `/question/:id/audio`       | public   | -               | -                                   |     |
| PUT    | `/question/:id`             | required | QUESTION:UPDATE | -                                   |     |
| PUT    | `/question/:id/status`      | required | QUESTION:UPDATE | -                                   |     |
| DELETE | `/question/:id`             | required | QUESTION:DELETE | -                                   |     |

2.15.1. `GET /question/:id` answers one question in the same shape as a list item (`404` for a missing id). `GET /question` answers each Part 1 question with `topicName` and each Part 3 question with `parentContent`, read for the whole page in a fixed number of queries. `POST /question/import` takes `{ part: 1, topicId, contents }`, `{ part: 3, parentId, contents }` (`contents`: 1 to 100 texts of 1 to 1000 characters, none repeated after normalisation) or `{ part: 2, cueCards: [{ content, category, difficulty?, bulletPoints? }] }` and answers `201` with `{ created, reused }`. A text that already exists in the topic or cue card (or a cue card that exists) is reused and keeps its status and fields; the others are created as `DRAFT`; the list is written in one transaction. A missing topic or cue card answers `404`, a draft topic, a Part 3 parent that is not a Part 2 question and a repeated text answer `422`, and more than 10 imports a minute per account answer `429`.

2.15.2. A question made from the admin screens starts as `DRAFT`; one made by the forecast import is `ACTIVE`. `PUT /question/:id/status` takes `ACTIVE` or `INACTIVE`: a draft goes to `ACTIVE`, an active one to `INACTIVE` and back; any other change answers `400`. `DELETE /question/:id` removes a draft only (`409` for the other statuses and for a cue card that still has Part 3 questions; `404` for a missing id). A Part 1 question cannot be added to a draft topic (`400`). `PUT /question/:id` also takes `topicId` (Part 1) or `parentId` (Part 3) and moves the question there; a question that is in a forecast answers `400`, because its links would no longer fit, and a target that already has the same text `409`. `PUT /question/activate-drafts` takes `{ part: 1, topicId }` or `{ part: 3, parentId }`, activates only the drafts of that parent and answers `{ activated }`. A draft is never linked to a forecast or a word, and its audio is not served.

### 2.16. `/mock-test`

| Method | Path                              | Auth     | Permission   | Limit | Gap |
| :----- | :-------------------------------- | :------- | :----------- | :---- | :-- |
| POST   | `/mock-test`                      | required | -            | -     |     |
| GET    | `/mock-test`                      | required | -            | -     |     |
| GET    | `/mock-test/active-session`       | required | -            | -     |     |
| GET    | `/mock-test/:id/current-question` | required | -            | -     |     |
| GET    | `/mock-test/:id`                  | required | -            | -     |     |
| PUT    | `/mock-test/:id/note`             | required | -            | -     |     |
| GET    | `/mock-test/stats`                | required | ATTEMPT:LIST | -     |     |

2.16.1. `POST /attempt` takes `{ questionId, audioFileId, mockTestId? }` and an optional `Idempotency-Key` header (1 to 128 characters). A repeated key of the same user returns the first attempt, charges nothing and queues nothing. For a mock test the answer must be the next item (`400` otherwise, `403` for another user's test). `GET /attempt` lists practice attempts only (`mockTestId: null`). `GET /attempt/leaderboard` is grouped by `questionId` (`404` when the question is hidden). `GET /attempt/practice-summary?forecastId` answers `{ total, practiced, units: [{ unitId, total, practiced }], questions: [{ questionId, attempts, best }] }` for the set: only scored practice answers of the caller count, and `questions` holds only the practiced ones. `POST /attempt/:id/rescore` and `POST /mock-test/:id/rescore` re-run a `FAILED` attempt or test from the failed stage, once; any other state answers `400`, another user's resource `403`. The flow is in [AI scoring](../04-business-logic/01-ai-scoring.md).

2.16.2. `PUT /mock-test/:id/note` takes `{ questionId, note }` (up to 2000 characters) for a cue card of the caller's open test, answered or not, and answers no data (`400` for another part or a test that was sent, `403` for another user's test). `current-question` gives the `note` of a Part 2 question, and `GET /mock-test/:id` gives it with its item.

### 2.17. `/topic`

| Method | Path                | Auth     | Permission   | Limit                            | Gap |
| :----- | :------------------ | :------- | :----------- | :------------------------------- | :-- |
| POST   | `/topic`            | required | TOPIC:CREATE | -                                |     |
| GET    | `/topic`            | required | TOPIC:LIST   | -                                |     |
| POST   | `/topic/import`     | required | TOPIC:CREATE | 10, 60000, 'topic-import', false |     |
| GET    | `/topic/:id`        | required | TOPIC:VIEW   | -                                |     |
| PUT    | `/topic/:id`        | required | TOPIC:UPDATE | -                                |     |
| PUT    | `/topic/:id/status` | required | TOPIC:UPDATE | -                                |     |
| DELETE | `/topic/:id`        | required | TOPIC:DELETE | -                                |     |

2.17.1. A topic made from the admin screens starts as `DRAFT`. `PUT /topic/:id/status` takes `ACTIVE` or `INACTIVE` with the same transitions as a question. `DELETE /topic/:id` removes a draft only (`409` otherwise). `GET /topic` gives the `questionCount` of each topic: its active questions, the ones a forecast can use. `POST /topic/import` takes `{ names, difficulty? }` (one difficulty for the new topics of the list; 1 to 100 names of 1 to 150 characters, none repeated after the slug is made), reuses a topic that exists and keeps its status, creates the others as drafts in one transaction and answers `201` with `{ created, reused }`; more than 10 imports a minute per account answer `429`. A draft topic is never linked to a forecast.
2.17.2. Topics and cue cards have a `difficulty` (`EASY`, `MEDIUM`, `HARD`), optional in every create, update and import, `part1[]` and `part23[]` of `POST /forecast/import` included; the default is `MEDIUM`. An import never changes the difficulty of content that exists. `GET /topic` and `GET /question` filter by `difficulty`; on `GET /question` the filter finds cue cards only. Learner routes do not return it.
2.17.3. Topics and cue cards also have a `theme` (`{ id, name }` or `null`) in the admin answers. Create and update take `themeId` (an id, or `null` to take it away; one that does not exist answers `400`). The imports take the slug instead: `theme` for the whole list in `POST /topic/import`, and for each cue card or topic in `POST /question/import` and `POST /forecast/import`; an unknown slug refuses the import with `422`, and content that exists keeps its theme. `GET /topic` and `GET /question` filter by `themeId`, an id or `none`; on `GET /question` the filter finds cue cards only.

#### 2.17.4. `/theme`

| Method | Path                | Auth     | Permission   | Limit | Gap |
| :----- | :------------------ | :------- | :----------- | :---- | :-- |
| GET    | `/theme`            | required | THEME:LIST   | -     |     |
| POST   | `/theme`            | required | THEME:CREATE | -     |     |
| PUT    | `/theme/order`      | required | THEME:UPDATE | -     |     |
| PUT    | `/theme/:id`        | required | THEME:UPDATE | -     |     |
| PUT    | `/theme/:id/status` | required | THEME:UPDATE | -     |     |

`GET /theme` answers `{ forecastId, themes, withoutTheme: { topics, cueCards } }`. Each theme has `id`, `name`, `slug`, `order`, `status`, `counts` (`part1`, `cueCards` and `part3` of the published forecast, each by difficulty) and `isEnough` (8 Part 1 questions, 2 cue cards and 5 Part 3 questions, what a default stage takes). Without a published forecast `forecastId` is `null` and every count is 0. `POST` and `PUT /theme/:id` take `{ name }`; a new theme is active and last, and a name that is taken answers `409`. `PUT /theme/order` takes `{ ids }` with every theme once and answers `409` when the list is not the current one. No route deletes a theme.

### 2.18. `/vocabulary`

| Method | Path                                    | Auth     | Permission                     | Limit                     | Gap |
| :----- | :-------------------------------------- | :------- | :----------------------------- | :------------------------ | :-- |
| GET    | `/vocabulary`                           | public   | -                              | -                         |     |
| POST   | `/vocabulary`                           | required | VOCABULARY:CREATE              | -                         |     |
| GET    | `/vocabulary/all`                       | required | VOCABULARY:LIST                | -                         |     |
| GET    | `/vocabulary/:id/audio`                 | public   | -                              | -                         |     |
| PUT    | `/vocabulary/:id`                       | required | VOCABULARY:UPDATE              | -                         |     |
| DELETE | `/vocabulary/:id`                       | required | VOCABULARY:DELETE              | -                         |     |
| PUT    | `/vocabulary/:id/status`                | required | VOCABULARY:UPDATE              | -                         |     |
| GET    | `/vocabulary/:id`                       | required | VOCABULARY:VIEW                | -                         |     |
| GET    | `/vocabulary/:id/questions`             | required | VOCABULARY:VIEW, QUESTION:LIST | -                         |     |
| DELETE | `/vocabulary/:id/questions/:questionId` | required | VOCABULARY:UPDATE              | -                         |     |
| GET    | `/vocabulary/counts`                    | required | VOCABULARY:LIST                | -                         |     |
| POST   | `/vocabulary/links`                     | required | VOCABULARY:UPDATE              | -                         |     |
| POST   | `/vocabulary/import`                    | required | VOCABULARY:CREATE              | 10 per minute per account |     |

### 2.19. `/voice-room`

| Method | Path                                   | Auth     | Permission | Limit | Gap |
| :----- | :------------------------------------- | :------- | :--------- | :---- | :-- |
| POST   | `/voice-room/webhook`                  | public   | -          | -     |     |
| GET    | `/voice-room`                          | optional | -          | -     |     |
| POST   | `/voice-room`                          | required | -          | -     |     |
| GET    | `/voice-room/:id`                      | optional | -          | -     |     |
| DELETE | `/voice-room/:id`                      | required | -          | -     |     |
| PATCH  | `/voice-room/:id`                      | required | -          | -     |     |
| POST   | `/voice-room/:id/join`                 | required | -          | -     |     |
| POST   | `/voice-room/:id/leave`                | required | -          | -     |     |
| GET    | `/voice-room/:id/participants/:userId` | required | -          | -     |     |
| POST   | `/voice-room/:id/invite-code`          | required | -          | -     |     |
| PUT    | `/voice-room/:id/pin-question`         | required | -          | -     |     |
| DELETE | `/voice-room/:id/pin-question`         | required | -          | -     |     |
| POST   | `/voice-room/:id/transfer-host`        | required | -          | -     |     |
| POST   | `/voice-room/:id/mute-participant`     | required | -          | -     |     |
| POST   | `/voice-room/:id/unmute-participant`   | required | -          | -     |     |
| POST   | `/voice-room/:id/kick-participant`     | required | -          | -     |     |

2.19.1. A private room has an `inviteCode` (128 random bits), returned only to its host by the create, read and update routes. `POST /voice-room/:id/invite-code` makes a new one, which ends the old one. `POST /voice-room/:id/join` takes `{ inviteCode? }`; it answers `BUS_006` (full), `BUS_007` (removed by the host) or `BUS_008` (no valid invite). A person who was let in once comes back without the code.
2.19.2. The list shows a private room only to its host; reading one answers `404` to a person who was not let in. A removed person cannot join, read the room or receive its socket events.
2.19.3. `GET /voice-room/:id/participants/:userId` returns the introduction of a person (`bio`, `occupation`, `interests`). It answers `404` unless both people were let into the room.

### 2.20. `/voice`

| Method | Path                      | Auth     | Permission   | Limit | Gap |
| :----- | :------------------------ | :------- | :----------- | :---- | :-- |
| GET    | `/voice`                  | public   | -            | -     |     |
| POST   | `/voice`                  | required | VOICE:CREATE | -     |     |
| GET    | `/voice/default`          | public   | -            | -     |     |
| GET    | `/voice/all`              | required | VOICE:LIST   | -     |     |
| GET    | `/voice/engine-voices`    | required | VOICE:LIST   | -     |     |
| PUT    | `/voice/:id`              | required | VOICE:UPDATE | -     |     |
| DELETE | `/voice/:id`              | required | VOICE:DELETE | -     |     |
| PUT    | `/voice/:id/status`       | required | VOICE:UPDATE | -     |     |
| PUT    | `/voice/:id/default`      | required | VOICE:UPDATE | -     |     |
| GET    | `/voice/:id/sample-audio` | public   | -            | -     |     |

2.20.1. The public routes list active voices only, as `{ id, name, voiceCode, gender, locale, isDefault }`; `gender` is `'FEMALE'` or `'MALE'`. `GET /voice/all` adds `status` (`'ACTIVE'` or `'INACTIVE'`), `speed`, `pitch`, `createdAt` and `updatedAt`, for every voice; it takes the optional query `search` (the text in `name` or `voiceCode`, ignoring case), `locale` (an accent such as `en-US`) and `gender` (`FEMALE` or `MALE`), combined with AND, and answers `422` for a `gender` or a `locale` out of bounds. `GET /voice/engine-voices` answers the engine's English voices as `{ voiceCode, name, gender, locale, localeName, inCatalog }`. `POST /voice` takes `{ voiceCode, name?, speed?, pitch? }` (`gender` and `locale` come from the engine) and creates the voice off; `PUT /voice/:id` takes `name`, `speed` and `pitch`; `PUT /voice/:id/status` takes `{ status }`. Audio requested with a voice that is off or unknown is generated in the default voice. `GET /voice/:id/sample-audio` answers `{ audioUrl }` for any voice, on or off, and is how a voice is heard. `DELETE /voice/:id` deletes a draft voice only.

### 2.21. `/pricing`

| Method | Path           | Auth     | Permission     | Limit | Gap |
| :----- | :------------- | :------- | :------------- | :---- | :-- |
| GET    | `/pricing`     | public   | -              | -     |     |
| PUT    | `/pricing/:id` | required | PRICING:UPDATE | -     |     |

2.21.1. `GET /pricing` answers the 7 price rules as `{ id, type, part, points }` in a fixed order: `PRACTICE` parts 1 to 3, `MOCK` parts 1 to 3, then `MOCK` with `part` `null` (a whole mock test). It has no audit field. `PUT /pricing/:id` takes `{ points }` only (an integer from 1 to 1000; any other field answers `422`) and answers the rule; an unknown id answers `404`. No route creates or deletes a rule.

### 2.22. `/learning-path`

| Method | Path                                | Auth     | Permission | Limit | Gap |
| :----- | :---------------------------------- | :------- | :--------- | :---- | :-- |
| GET    | `/learning-path/me`                 | required | -          | -     |     |
| PUT    | `/learning-path/goal`               | required | -          | -     |     |
| GET    | `/learning-path/pace-options`       | required | -          | -     |     |
| GET    | `/learning-path/progress`           | required | -          | -     |     |
| GET    | `/learning-path/week`               | required | -          | -     |     |
| POST   | `/learning-path/test`               | required | -          | -     |     |
| PUT    | `/learning-path/session/:id/finish` | required | -          | -     |     |
| PUT    | `/learning-path/task/:id/swap`      | required | -          | -     |     |
| PUT    | `/learning-path/reminder`           | required | -          | -     |     |
| GET    | `/learning-path/review`             | required | -          | -     |     |
| GET    | `/learning-path/report/:testId`     | required | -          | -     |     |

2.22.1. Every route acts on the path of the caller. `GET /learning-path/me` brings the path up to date first, so reading it may close a session, pay a reward, end a stage or build a new week; `stage` is `SURVEY` until the survey is saved. `PUT /learning-path/goal` takes `{ targetBand, examDate, studyDays, pace, speakingBand? }`: it is the survey and every later change; without `speakingBand` the level stays. A `speakingBand` below the measured band answers `422`. `POST /learning-path/test` takes `{ kind?, acceptedPoints? }` (`placement`, `milestone` or `mini`; 0 points when missing) and answers `{ mockTestId }`, the open test of that kind when there is one; `409` when that test is not open or costs something else than `acceptedPoints`. `GET /learning-path/report/:testId` is the report of the stage that this test closed, `404` when there is none. `PUT /learning-path/session/:id/finish` closes the open review session, after any number of repeats, or skips the Mini test; `409` for a session with new questions and for one that is not open. `PUT /learning-path/task/:id/swap` puts another question of the same part, theme and difficulty in place of one that is open and not answered; a cue card takes its open Part 3 questions along; `409` when it was answered or no other one is left. `GET /learning-path/pace-options` takes `from`, `target` and `examDate` (all optional) and gives, for each pace and 3 to 7 study days, the weeks, whether the target fits before the exam (`fits`, `null` when the band or the target is not known) and the band that does (`reachableBand`). `GET /learning-path/review` is a page (`page`, `limit`) of the learned questions whose newest score is below the learning band, the lowest first. `GET /learning-path/progress` gives the tests that counted and the averages of the last 12 weeks; `GET /learning-path/week` is a page (`page`, `limit`) of the weeks, newest first. The fields are in the [design](../specs/learning-path-v2/design.md#27-api).

## 3. Outside `/api/v1`

| Method | Path            | Purpose                                              |
| :----- | :-------------- | :--------------------------------------------------- |
| GET    | `/health`       | Liveness                                             |
| GET    | `/ready`        | Readiness (MongoDB, Redis)                           |
| GET    | `/admin/queues` | Bull Board, only when `NODE_ENV` is not `production` |

## 4. Counts

151 routes: 23 public, 8 optional, 120 require a token; 76 check a permission; none is marked as a gap.
