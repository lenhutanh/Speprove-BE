# Queues and Realtime

How work that takes seconds runs outside the HTTP request, and how the result reaches the browser. The scoring stages and their statuses are in [AI scoring](../04-business-logic/01-ai-scoring.md); this document is about the mechanism.

## 1. Overview

```mermaid
flowchart LR
    API["API request"] --> P["Producer"]
    P --> Q[("Redis: BullMQ queue")]
    Q --> W["Worker (consumer)"]
    W --> S["Service stage"]
    S --> E["SocketService.emit"]
    E --> B["Browser (Socket.io)"]
```

1.1. The API process, the workers and the Socket.io server run **in one Node process** (`src/index.ts`). Redis holds only the queues.
1.2. A request that starts long work saves its state in MongoDB, publishes a job and returns. The client learns the progress through a socket event or by reading the resource.

## 2. Queues and Jobs

| Queue | Jobs (`JOB_NAME`) | Does |
| :--- | :--- | :--- |
| `notification-queue` | `notification:send-otp`, `notification:send-push` | Sends OTP/notification emails through Brevo or SMTP (`MAIL_PROVIDER`) and push notifications through FCM (`concurrency: 10`) |
| `billing-queue` | `billing:reconcile-payments` | Repeating job (every 60 s, `upsertJobScheduler`) that settles pending payments whose webhook did not come and closes abandoned ones |
| `staff-alert-queue` | `staff-alert:check` | Repeating job (every 5 minutes, `upsertJobScheduler`) that looks for work that waits for staff and notifies them (section 7.4) |
| `learning-path:remind` | 1 attempt; cron `0 * * * *` in `Asia/Ho_Chi_Minh`, scheduler id `path-reminder` | `PathReminderProducer.schedule()` at start |
| `learning-path-queue` | `learning-path:remind` | Repeating job (every full hour in Vietnam, `upsertJobScheduler`) that reminds learners of their path (section 7.5) |
| `speaking-queue` | `scoring:attempt` | The whole scoring run of one attempt (stages ASR, AZURE, JUDGE inside one job) |
| `practice-queue` | `practice:aggregate-mock-test`, `practice:reconcile` | Mock test aggregation; the repeating reconciler (every `RECONCILE_INTERVAL_MS`, `upsertJobScheduler`) |

2.1. Queue names are constants in `src/core/queue/queue.constants.ts`. Module-specific job names live in their module constants (for example `NOTIFICATION_JOB_NAME` in `src/modules/notification/notification.constants.ts`). Do not write a queue or job name as a string elsewhere.
2.2. A **producer** is the only code that adds jobs: `BaseProducer` (`src/core/queue/base.producer.ts`) and its subclasses `ScoringProducer` (`src/modules/assessment/jobs/`), `PracticeProducer` (`src/modules/practice/jobs/`), `PaymentReconcileProducer` (`src/modules/billing/payment/`), and `NotificationProducer` (`src/modules/notification/jobs/`).
2.3. A **consumer** (`BaseConsumer` in `src/core/queue/`; `ScoringConsumer` in `src/modules/assessment/jobs/`, `PracticeConsumer` in `src/modules/practice/jobs/`, `NotificationConsumer` in `src/modules/notification/jobs/`) extends `BaseConsumer`, which creates the BullMQ `Worker`, logs start, completion and failure, and runs each job inside the request id carried in the job data, so logs of one request and its jobs share an id.
2.4. The scoring job payload type is in `src/modules/assessment/jobs/scoring-job.type.ts`. A custom job id cannot contain `:`, so the scoring job id is `${attemptId}-${runs}`. BullMQ allows one worker per queue name, which is why the practice jobs have their own queue.

## 3. Job Options

3.1. Options come from three levels; the most specific wins: the job options a producer passes, then `BaseProducer.defaultOptions`, then the queue's `defaultJobOptions` in `QueueRegistry`. Today every job gets the producer defaults, so the queue defaults are only a fallback.

| Setting | Value | Where |
| :--- | :--- | :--- |
| Default attempts and backoff | 3 attempts, exponential backoff starting at 2000 ms | `BaseProducer.defaultOptions` |
| Completed jobs | removed | `BaseProducer.defaultOptions` (`removeOnComplete: true`) |
| Failed jobs | kept | `BaseProducer.defaultOptions` (`removeOnFail: false`) |
| `scoring:attempt` | `SCORING_JOB_ATTEMPTS` attempts (one plus one retry per stage), exponential backoff from the `BaseProducer` defaults; `StageRunner` throws `StageRetryError` for a retryable code on a stage's first try; worker concurrency and limiter from `SCORING_CONCURRENCY`, `SCORING_RATE_MAX` | `ScoringProducer`, `ScoringConsumer.startScoring()` |
| `practice:aggregate-mock-test` | id `aggregate-<mockTestId>` | `PracticeProducer` |
| `practice:reconcile` | 1 attempt, scheduler id `practice-reconcile` | `PracticeProducer.scheduleReconcile()` at start |
| `billing:reconcile-payments` | 1 attempt (the next run is the retry); every 60 s | `PaymentReconcileProducer.schedule()` at start |
| `staff-alert:check` | 1 attempt (the next run is the retry); every 5 minutes, scheduler id `staff-alert-check` | `StaffAlertProducer.schedule()` at start |
| `notification:send-otp` | 5 attempts, exponential backoff (5000 ms), priority 1; removed on failure because it holds the code | `NotificationProducer` |
| `notification:send-push` | 5 attempts, exponential backoff (5000 ms), priority 5; the last 500 failed jobs are kept; `UnrecoverableError` skips retries on permanent 4xx / dead FCM tokens | `NotificationProducer`, `NotificationConsumer` |
| Queue fallback | 5 attempts, backoff 2000 ms, keep the last 100 completed and 500 failed | `QueueRegistry` |
| Worker concurrency | 1 by default; `NotificationConsumer` overrides to 10 | `BaseConsumer`, `NotificationConsumer` |

3.2. A job that throws is retried with backoff, except the scoring job, which never throws for a stage failure: it reports it to the listener. What happens on a failure is in the [AI scoring flow](../04-business-logic/01-ai-scoring.md).
3.3. A job must be **idempotent**: it can run twice. Work that charges, refunds or changes a score checks the stored state first: the refund of an attempt is a conditional update on `refundedAt: null`, so a second run refunds nothing.
3.4. External provider calls inside workers (such as email and FCM push in `NotificationConsumer`) are wrapped by `ResilienceRegistry` / `ResilienceClient` (`src/core/resilience/`, built on `cockatiel`) for per-provider timeouts and circuit breaking; BullMQ itself owns job retries (`attempts` + exponential backoff) so worker slots are never blocked during retry delays. While a circuit is open, `NotificationConsumer` delays the job without using an attempt, for at most 5 minutes after the job was created. A push retry targets only the devices that failed with a temporary FCM error.

## 4. Realtime with Socket.io

4.1. `SocketService` wraps the Socket.io server, created once from the HTTP server with the same CORS options.
4.2. **Handshake:** the client first calls `POST /auth/socket-ticket` (signed in) and passes the ticket in `socket.handshake.auth.ticket`. `socketAuthMiddleware` (`src/modules/auth/socket-auth.middleware.ts`, plugged in by `src/main/socket.ts`) looks the ticket up in Redis, deletes it (single use) and stores the user id on the socket. No ticket or an unknown ticket refuses the connection.
4.3. **Rooms:** on connect the socket joins `user:<userId>`. `SocketService.emit(userId, event, data)` sends to that room, so every tab of the user receives it.
4.4. Scoring events (`SOCKET_EVENTS` in `src/modules/practice/practice.constants.ts`; `Notifier` is the only sender):

| Event | Constant | Meaning |
| :--- | :--- | :--- |
| `attempt:updated` | `SOCKET_EVENTS.ATTEMPT_UPDATED` | One attempt changed stage or status |
| `mock-test:updated` | `SOCKET_EVENTS.MOCK_TEST_UPDATED` | A mock test changed status or got its score |

4.5. Voice-room events (`VOICE_ROOM_SOCKET_EVENTS` in `voice-room.constants.ts`) cover the lobby, joining and leaving a room, chat messages, member changes and room updates. A client sends `lobby:join`, `lobby:leave`, `room:join`, `room:leave` and `chat:send`; the server broadcasts the rest to the lobby or the room. A socket gets into a room only when its user may be there (`VoiceRoomService.canListen`), and a removed person leaves it at once. Lobby events carry only the id: the client reads the list again.
4.6. Notification event: `notification:new` (`SOCKET_NOTIFICATION_EVENTS.NEW` in `notification.constants.ts`) is emitted to `user:<userId>` when a persistent notification is created.
4.7. An event carries the minimum the client needs to update the screen (ids, status, stage), not whole documents.

## 5. Monitoring

5.1. Bull Board (`@bull-board`) is mounted at `/admin/queues` by `setupBullBoard`, **only when `NODE_ENV` is not `production`**, and the route has no authentication in code. Do not expose a development instance to a network you do not control.
5.2. Queue and worker log lines carry the queue name, job name and id.

## 6. Startup and Shutdown

6.1. Startup order (`src/index.ts`): MongoDB, queues, workers, the Express app (with Bull Board outside production), the HTTP server, Socket.io. Shutdown (`src/core/lifecycle/shutdown.ts`): Socket.io closes first (open connections would keep the HTTP server open), the HTTP server stops accepting and drains, then workers stop, then the queues, then MongoDB. The whole sequence is bounded by `SHUTDOWN_TIMEOUT_MS`; after that the process exits with code 1.
6.2. A repeated signal during shutdown is ignored; a fatal error exits with code 1.

## 7. Known Limits

7.1. `SocketService.emit` does nothing when the Socket.io server does not exist in the current process. Workers therefore cannot run in a separate process yet: they would lose every progress event. Splitting them needs the Socket.io Redis adapter or `redis-emitter` first.
7.2. The scoring queue runs with concurrency 1 by default (`SCORING_CONCURRENCY`), so a long job delays the others (finding F10).
7.3. A scoring job that is lost (Redis flushed, process killed) is found by the reconciler after `RECONCILE_PENDING_AFTER_MS`; a job that never finishes is failed and refunded by the reconciler after `RECONCILE_SCORING_AFTER_MS`. The learner gets a notification; staff get one when failures come in a row (7.4).
7.4. `StaffAlertService` (`src/modules/staff-alert/`) reads `billing`, `practice`, `content` and `account` through their `public.ts`, and no module imports it. It notifies every active account that holds the permission of the area (and the super admin) about: a payment pending more than 1 hour after its expiry, an expired payment for which PayOS received less than the price, 5 failed scorings in a row (the answers of one mock test count once), and a running quarter without a published set. The idempotency key is `<alert>:<id>:<userId>`, so a run every 5 minutes tells each person once, and a person who gets the permission later is told on the next run.
7.5. `PathReminderService` (`src/modules/learning-path/`) reads, in pages, the paths whose learner wants a reminder at this hour, and skips closed accounts and learners who already answered today. It brings the path up to date, `pickReminder` (`rules/reminder.util.ts`) gives one reminder or nothing, and the idempotency key `path-reminder:<userId>:<date>` keeps it to one a day. An error of one learner is logged and does not stop the others. An hour in which the process was down is not made up for.
