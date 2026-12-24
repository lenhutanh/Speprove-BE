# Notification: Requirements (Backend)

> Repository: `speprove-be`. Branch: `refactor/notification` (to be branched from `refactor/auth`; hybrid scope: module/queue refactor + in-app/FCM push feature).
> Status: **Implemented**. Section 4 of the design lists what changed after review.

---

## 1. Goal

Refactor `src/modules/notification/` into a clean multi-channel notification module with a `public.ts` boundary, persist important user notifications in MongoDB with read/unread APIs and real-time Socket.io delivery, support push notifications via Firebase Cloud Messaging (FCM) for `ANDROID` and `WEB` clients, and enforce production resilience (timeouts, retry classification, bounded concurrency, circuit breaking, and non-blocking fallback).

## 2. Context

### 2.1. Current State

2.1.1. `src/modules/notification/` currently only wraps Brevo email sending (`mail.di.ts`, `mail.service.ts`, `mail.service.interface.ts`, `adapters/brevo-mail.provider.ts`, `jobs/mail.producer.ts`, `jobs/mail.consumer.ts`, `templates/mail-templates.ts`).
2.1.2. There is no `src/modules/notification/public.ts`. `auth.service.ts` and `auth-password.service.ts` import `MailProducer` and `registerOtpTemplate` directly instead of calling a module facade.
2.1.3. `QUEUE_NAME.MAIL` (`'mail-queue'`) in `src/core/queue/queue.constants.ts` is named after email only, whereas other queues are named by module (`SPEAKING`, `BILLING`).
2.1.4. `BrevoMailProvider` has no request timeout, and `BaseConsumer` defaults to `concurrency: 1`, which would serialize all I/O-bound email/push jobs behind a single slow provider call.
2.1.5. There is no persistent notification history (`Notification` model/APIs), no in-app notification socket event, and no FCM device token registry or push provider.
2.1.6. Real-time UI progress/room events (speaking attempt stages, voice room chat/state, QR modal updates) already use `SocketService` directly and must stay ephemeral (neither persisted to `notifications` nor pushed via FCM).

### 2.2. Decisions

2.2.1. **Single module queue (`notification-queue`) with bounded concurrency.** Rename `QUEUE_NAME.MAIL` to `QUEUE_NAME.NOTIFICATION` (`'notification-queue'`) in `src/core/queue/queue.constants.ts` and define `JOB_NAME.NOTIFICATION` (`SEND_OTP`, `SEND_PUSH`) in `src/modules/notification/notification.constants.ts` (keeping business job names out of `core/`). Keep `SEND_OTP` at priority `1` so transactional OTPs are never starved. Start `NotificationConsumer` with explicit I/O concurrency (`10`) instead of `BaseConsumer`'s default `1`.
2.2.2. **Clean module boundary (`public.ts`).** Expose `NotificationService` (`sendOtp`, `notifyUser`) and notification constants/types via `src/modules/notification/public.ts`. Update `auth` to call `NotificationService.sendOtp(email, otp)` so email template rendering and queueing remain internal to `notification`.
2.2.3. **Minimal, production-justified data models (built on `createBaseSchema`).**

- `Notification` (`notifications` collection):
  - `userId` (`ObjectId`, ref `Account`, required)
  - `type` (`NOTIFICATION_TYPE` enum: `'payment_succeeded' | 'mock_test_completed' | 'assessment_failed_refunded' | 'system_announcement'`, required)
  - `title` (`string`, required) and `body` (`string`, required) — matches FCM/Web Push terminology 1-to-1
  - `refType` (`NOTIFICATION_REF_TYPE` domain enum: `'payment' | 'mock_test' | 'attempt' | 'system'`, optional) and `refId` (`ObjectId`, optional) — flat top-level fields (matching `CreditLog`) for type-safe deep-linking and FCM `data` serialization without `Mixed`
  - `readAt` (`Date | null`, default `null`)
  - `idempotencyKey` (`string`, optional, unique sparse) — prevents duplicate records/pushes on retries
  - Indexes: `{ userId: 1, createdAt: -1 }`, `{ userId: 1, readAt: 1 }`, TTL index on `createdAt` (90 days).
- `DeviceToken` (`device_tokens` collection):
  - `userId` (`ObjectId`, ref `Account`, required)
  - `fid` (`string`, Firebase Installation ID, required, unique)
  - `platform` (`DEVICE_PLATFORM`: `'ANDROID' | 'WEB'`, required) — needed to build platform-specific FCM payloads
  - `deviceId` (`string`, optional) — enables overwriting stale tokens on the same device during FCM token rotation
  - `lastActiveAt` (`Date`, default `Date.now`) — supports pruning abandoned tokens
  - Indexes: `{ userId: 1 }`, `{ fid: 1 }` (`unique: true`), `{ userId: 1, deviceId: 1 }` (`unique: true`, partial filter when `deviceId` exists).
    2.2.4. **Selective notification scope (no spam).** Persist + Socket + FCM Push are only triggered for meaningful outcomes. Ephemeral UI events (attempt progress stages, voice-room chat/presence, QR modal updates) and OTP emails are not stored in `notifications`.
    2.2.5. **In-app Socket delivery.** When `NotificationService.notifyUser` persists a notification, it emits `notification:new` to `user:${userId}` via `SocketService` (best-effort, non-blocking).
    2.2.6. **FCM Push (`firebase-admin`) with graceful degradation.**
- `DeviceToken` registration upserts by `(userId, deviceId)` when `deviceId` is provided or by `fid` otherwise (reassigning `userId` if a device switches accounts), and supports removal on logout (`DELETE /api/v1/notification/device-token`).
- `FcmPushProvider` uses `firebase-admin` (`sendEachForMulticast`). Firebase credentials in `env.config.ts` are optional: when unconfigured (local dev/CI/test), `FcmPushProvider` acts as a safe no-op without throwing.
  2.2.7. **Production Resilience (equivalent to Resilience4j patterns).**
- **Timeouts:** Enforce explicit timeouts on `BrevoMailProvider` and `FcmPushProvider` calls (configurable via env, e.g. `10_000ms`) so hung external sockets never exhaust worker slots.
- **Retry classification (`UnrecoverableError`):** Permanent errors (`4xx` excluding `429`, bad payload, invalid/unregistered FCM tokens) throw BullMQ `UnrecoverableError` (and delete dead FCM tokens from `device_tokens`) instead of retrying; transient errors (timeout, `429`, `5xx`, and `cockatiel`'s `BrokenCircuitError`) retry with exponential backoff.
- **Circuit breaker (`cockatiel`):** Protect external providers (`Brevo`, `FCM`) with `cockatiel` (`timeout` + `circuitBreaker` with `ConsecutiveBreaker(5)`, `halfOpenAfter: 30_000ms`, and `handleWhen` filtering transient errors) so an external outage fails fast instead of piling up hung requests.
- **Non-blocking fallback (`notifyUser`):** `notifyUser` (called from business flows like `billing/payment` webhook) catches and logs persistence/enqueue failures so notification issues never crash the server or fail/roll back a completed payment or webhook response. (`sendOtp` still throws on enqueue failure so the caller knows OTP delivery failed.)
  2.2.8. **Wire initial producer integration.** Connect `NotificationService.notifyUser` on confirmed payment success (`billing/payment`) as the end-to-end production trigger; `assessment`/`practice` triggers will plug into `public.ts` during their own refactor ticket.

### 2.3. Changes That Reach the Client (to be approved)

| #   | Change                                                                                                                                                       | Why                                                                                   |
| :-- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| C1  | Add `GET /api/v1/notification` (paginated list, optional `unreadOnly` filter)                                                                                | Lets web and Android clients display notification history                             |
| C2  | Add `GET /api/v1/notification/unread-count`                                                                                                                  | Lets clients render the unread badge count cheaply                                    |
| C3  | Add `PATCH /api/v1/notification/:id/read` and `PATCH /api/v1/notification/read-all`                                                                          | Lets users mark one or all notifications as read                                      |
| C4  | Add `POST /api/v1/notification/device-token` (`{ fid, platform: 'ANDROID' \| 'WEB', deviceId? }`) and `DELETE /api/v1/notification/device-token` (`{ fid }`) | Lets Android/web clients register, rotate, and revoke FCM push tokens on login/logout |
| C5  | Emit Socket.io event `notification:new` to `user:${userId}` when a notification is created                                                                   | Delivers real-time in-app notifications to connected clients                          |

## 3. Acceptance Criteria

- **AC1.** Refactor & Boundaries: `src/modules/notification/public.ts` exists; `auth` calls `NotificationService.sendOtp(email, otp)` instead of importing `MailProducer` or `mail-templates`; `depcruise` reports zero `cross-module-import` warnings for `notification`.
- **AC2.** Queue & OTP Continuity: `QUEUE_NAME.NOTIFICATION` (`notification-queue`) handles `SEND_OTP` (priority `1`) and `SEND_PUSH` with bounded concurrency (`10`); existing OTP email flow works identically.
- **AC3.** Notification Persistence & Idempotency: `NotificationService.notifyUser` persists the record (`title`, `body`, optional `refType`/`refId`), enforces `idempotencyKey` uniqueness (duplicate key does not create a second record or duplicate push), emits `notification:new` via `SocketService`, and degrades gracefully without throwing into caller business flows.
- **AC4.** Notification APIs & Anti-IDOR Ownership: `GET /notification`, `GET /notification/unread-count`, `PATCH /notification/:id/read`, and `PATCH /notification/read-all` require authentication, scope queries/updates to `req.user.id` (returning `404 NOT_FOUND` on `:id` when missing or owned by another user to prevent IDOR/enumeration), and follow `core-persistence` pagination and response conventions.
- **AC5.** Device Tokens & FCM Push: `POST /notification/device-token` validates `platform` (`ANDROID` | `WEB`) and upserts cleanly (handling `deviceId` rotation and account switch); `DELETE /notification/device-token` removes the token for the current user. `SEND_PUSH` delivers via `FcmPushProvider`, deletes unregistered/invalid tokens from DB without retrying, and no-ops safely when Firebase env vars are absent.
- **AC6.** Resilience: External provider calls enforce explicit timeouts, classify permanent vs transient errors via `UnrecoverableError`, and trip a circuit breaker on repeated transient outages without crashing the API or worker process.
- **AC7.** Quality Gates: `pnpm lint`, `pnpm build`, `pnpm deps`, and `pnpm test` pass.
- **AC8.** WHEN a level test (placement or milestone) is scored or its scoring fails, THEN the learner is notified in words of its own; a failed one says that it can be taken again for free.
- **AC9.** WHEN a payment is still pending 1 hour after its expiry, or has expired while PayOS received less than the price, THEN every active account with `PAYMENT:LIST` is notified, with the order code, the learner and the money.
- **AC10.** WHEN 5 scorings fail in a row, THEN every active account with `ATTEMPT:LIST` is notified once for that row; the answers of one mock test count once, and a scored answer ends the row.
- **AC11.** WHEN the running quarter has no published set, THEN every active account with `FORECAST:LIST` is notified once per quarter.
- **AC12.** A staff alert is checked every 5 minutes; a failing check does not stop the others, and nobody gets the same alert twice.

## 4. Out of Scope

- Frontend UI components (notification bell/list on `speprove-fe`).
- Cross-process Socket.io emitter (`@socket.io/redis-emitter` for `ROLE=worker`, tracked separately).
- Per-user notification preference settings and admin broadcast APIs (`system_announcement` stays unused).
- A notification for a scored practice answer: there are many a day, and the open page already gets the socket event.
