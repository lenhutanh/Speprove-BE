# Notification: Design (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md).
> Status: **Implemented**. Section 4 of the design lists what changed after review.

---

## 1. Approach

1.1. **Module structure & `public.ts` boundary (`src/modules/notification/`):**

- `notification.constants.ts`: `NOTIFICATION_TYPE`, `NOTIFICATION_REF_TYPE`, `DEVICE_PLATFORM`, `NOTIFICATION_JOB_NAME`, `SOCKET_NOTIFICATION_EVENTS`, `NOTIFICATION_TTL_DAYS = 90`, `NOTIFICATION_WORKER_CONCURRENCY = 10`, `NOTIFICATION_RESILIENCE`.
- `notification.model.ts`, `notification.repository.interface.ts`, `notification.repository.ts`, `notification.mapper.ts`, `notification.dto.ts`, `notification.validation.ts`, `notification.controller.ts`, `notification.route.ts`.
- `device-token/`: `device-token.model.ts`, `device-token.repository.interface.ts`, `device-token.repository.ts`, `device-token.dto.ts`, `device-token.validation.ts`.
- `channels/email/brevo-mail.provider.ts`, `channels/in-app/in-app.channel.ts`, `channels/push/fcm-push.provider.ts`.
- `templates/mail-templates.ts`, `jobs/notification.producer.ts`, `jobs/notification.consumer.ts`.
- `notification.service.ts` + `notification.di.ts` + `public.ts`.
- Update `auth.service.ts` and `auth-password.service.ts` to call `NotificationService.sendOtp(email, otp)` via `~/modules/notification/public`.

1.2. **Queue & Worker (`notification-queue`):**

- Replace `QUEUE_NAME.MAIL` with `QUEUE_NAME.NOTIFICATION = 'notification-queue'` in `src/core/queue/queue.constants.ts` (and remove `JOB_NAME.MAIL`), moving `NOTIFICATION_JOB_NAME` (`SEND_OTP`, `SEND_EMAIL`, `SEND_PUSH`) into `src/modules/notification/notification.constants.ts`.
- `SEND_OTP` uses `priority: 1` (highest); `SEND_EMAIL` and `SEND_PUSH` default to `priority: 5`.
- `NotificationConsumer` starts with `{ concurrency: 10 }` (overriding `BaseConsumer`'s default `1`) so external I/O calls never serialize behind a slow request.
- Failed jobs stay in BullMQ's Failed Set (`removeOnFail: { count: 500 }`), visible and retryable in Bull Board (`/admin/queues`) — no separate DLQ queue needed.

1.3. **Notification persistence, idempotency, and In-App Socket:**

- `NotificationService.notifyUser(input)` runs best-effort (`try/catch`, logs error without throwing into caller transactions/webhooks):
  1.  If `idempotencyKey` is provided and already exists, return early without creating a duplicate record or re-emitting/re-pushing (handle Mongo `11000` duplicate key gracefully).
  2.  Persist `Notification` document (`userId`, `type`, `title`, `body`, optional `refType`/`refId`, `readAt: null`, `idempotencyKey?`).
  3.  Emit `notification:new` to `user:${userId}` via `InAppChannel` (`SocketService`).
  4.  Enqueue `SEND_PUSH` job with `{ userId, notificationId, type, title, body, refType, refId }` (only when `push !== false`).
- `NotificationService.sendOtp(email, otp)` renders `registerOtpTemplate` internally and enqueues `SEND_OTP` (throws if enqueue fails so auth knows OTP delivery could not be queued).

1.4. **Device Tokens & FCM Push (`firebase-admin`):**

- `POST /api/v1/notification/device-token` (`{ token, platform: 'ANDROID' | 'WEB', deviceId? }`):
  - If `deviceId` is provided: upsert by `{ userId, deviceId }` (and clear any stale row holding the same `token` for another user/device first) so FCM token rotation overwrites the device's previous token immediately.
  - Otherwise: upsert by `token` (reassigning `userId` on account switch) and refresh `lastActiveAt`.
- `DELETE /api/v1/notification/device-token` (`{ token }`): delete matching `{ userId, token }` for the authenticated user on logout.
- `FcmPushProvider`:
  - Lazily initializes `firebase-admin` app only when `FIREBASE.PROJECT_ID`, `FIREBASE.CLIENT_EMAIL`, and `FIREBASE.PRIVATE_KEY` are configured in `env.config.ts`; otherwise acts as a safe no-op.
  - Formats `notification: { title, body }`, `data: { type, notificationId, ...(refType && { refType }), ...(refId && { refId }) }`, plus `android` / `webpush` platform options.
  - `NotificationConsumer` removes tokens returning `messaging/registration-token-not-registered` or `messaging/invalid-registration-token` from `device_tokens`.

1.5. **Resilience (Timeout, Retry Classification, Circuit Breaker via `cockatiel`):**

- Add `ResilienceClient`, `ResilienceRegistry` (`@singleton()`), and `provider-errors.util.ts` under `src/core/resilience/` using `cockatiel` (`timeout`, `circuitBreaker`, `ConsecutiveBreaker(5)`, `halfOpenAfter: 30_000`, `handleWhen`, `wrap`; BullMQ owns job retries, so `maxRetries` defaults to `0`):
  - Explicit timeout (`10_000ms` default, configurable via `NOTIFICATION_PROVIDER_TIMEOUT_MS`) wrapping `BrevoMailProvider.send` and `FcmPushProvider.sendMulticast`.
  - Isolated `cockatiel` circuit breaker per external provider (`Brevo`, `FCM`): opens after `5` consecutive transient failures for `30_000ms`, throwing `BrokenCircuitError` while open and probing `1` request in half-open state.
  - In `NotificationConsumer`: permanent errors (`4xx` excluding `429`, bad payload/recipient, dead FCM tokens) throw BullMQ `UnrecoverableError` to stop retries immediately; transient errors (timeout, network, `429`, `5xx`, `BrokenCircuitError`) bubble to BullMQ exponential backoff (`attempts: 3`, `delay: 2000`; align `SEND_OTP` retries/circuit cooldown so transient outages don't exhaust OTP retries prematurely).

1.6. **Initial producer integration (`billing/payment`):**

- On confirmed payment success in `PaymentService`, call `NotificationService.notifyUser` via `~/modules/notification/public` with `type: NOTIFICATION_TYPE.PAYMENT_SUCCEEDED`, `refType: NOTIFICATION_REF_TYPE.PAYMENT`, `refId: payment.id`, and `idempotencyKey: \`payment-succeeded:${payment.id}\``(one-way dependency`billing -> notification`; `notification` stays free of dependencies on other modules).

---

## 2. Constants & Error Codes

- **`notification.constants.ts`**:
  - `NOTIFICATION_TYPE`: `{ PAYMENT_SUCCEEDED: 'payment_succeeded', MOCK_TEST_COMPLETED: 'mock_test_completed', ASSESSMENT_FAILED_REFUNDED: 'assessment_failed_refunded', SYSTEM_ANNOUNCEMENT: 'system_announcement' } as const`
  - `NOTIFICATION_REF_TYPE`: `{ PAYMENT: 'payment', MOCK_TEST: 'mock_test', ATTEMPT: 'attempt', SYSTEM: 'system' } as const`
  - `DEVICE_PLATFORM`: `{ ANDROID: 'ANDROID', WEB: 'WEB' } as const`
  - `SOCKET_NOTIFICATION_EVENTS`: `{ NEW: 'notification:new' } as const`
  - `NOTIFICATION_TTL_SECONDS`: `90 * 24 * 60 * 60`
  - `NOTIFICATION_WORKER_CONCURRENCY`: `10`
- **Error codes:** Reuse `ERROR_CODES.NOT_FOUND` (`RES_001`, also used when `:id` belongs to another user to prevent IDOR/enumeration), `ERROR_CODES.VALIDATION_ERROR` (`REQ_001`), and `bullmq.UnrecoverableError` in consumer. No new `ERROR_CODES` entries needed.

---

## 3. Endpoints & Contracts

All routes mounted at `/api/v1/notification` and protected by `authMiddleware`:

| Method & Path                              | Request                                                                                   | Response                                                                                                              |
| :----------------------------------------- | :---------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/notification`                 | Query: `page?`, `limit?`, `unreadOnly?` (`'true' \| 'false'` coerced to `boolean` in Zod) | Paginated `{ items: NotificationDto[], pagination }`                                                                  |
| `GET /api/v1/notification/unread-count`    | —                                                                                         | `{ count: number }`                                                                                                   |
| `PATCH /api/v1/notification/:id/read`      | Param: `id` (ObjectId)                                                                    | Updated `NotificationDto` (scoped to `{ _id: id, userId }`; `404 NOT_FOUND` on missing/other-user ID to prevent IDOR) |
| `PATCH /api/v1/notification/read-all`      | —                                                                                         | `{ modifiedCount: number }`                                                                                           |
| `POST /api/v1/notification/device-token`   | Body: `{ token, platform: 'ANDROID' \| 'WEB', deviceId? }`                                | `200` `{ registered: true }`                                                                                          |
| `DELETE /api/v1/notification/device-token` | Body: `{ token }`                                                                         | `200` `{ removed: true }`                                                                                             |

---

## 4. Amendments after review

These replace the statements above where they differ.

4.1. The resilience code is in `src/core/resilience/` (`ResilienceRegistry`, `ResilienceClient`), not in `channels/`. `cockatiel` provides timeout and circuit breaker; BullMQ owns retries.
4.2. An open circuit delays the job (`moveToDelayed` + `DelayedError`) without using an attempt, for at most 5 minutes after creation.
4.3. All notification jobs use 5 attempts with exponential backoff from 5000 ms. An OTP job is removed once it finishes, successful or not; other failed jobs are kept up to 500.
4.4. FCM reports errors per token. A batch where every token fails temporarily counts against the circuit; otherwise only the temporarily failed tokens are retried.
4.5. 408 and 429 are temporary; other 4xx are permanent. The status is also read from `httpResponse` (Firebase).
4.7. A user has one session, so creating or revoking a session removes all device tokens of the user. A client registers its token again after each login.
4.8. Push targets Firebase Installation IDs (`fids`), because registration tokens are deprecated. The device token endpoints take `{ fid, platform, deviceId? }` (POST) and `{ fid }` (DELETE). A user keeps at most 10 devices.
4.9. `@getbrevo/brevo` is 6.x with `maxRetries: 0`; the timeout policy passes its `AbortSignal` to the request. `ResilienceClient` has no retry stage.
4.10. Layout follows the coding standards instead of section 1.1: providers and their interfaces are in `adapters/` (replacing `channels/`), `device-token/` has its own service, controller and route (`DeviceTokenService` is exported by `public.ts`), job data types are in `jobs/notification-job.type.ts`, and the socket event is emitted by `NotificationService`.
4.11. File names follow `<name>.<role>.ts`: `resilience.client.ts` (role `client` added to the coding standards), `provider-error.util.ts`, `mail-template.builder.ts`. The kind of a notification is `NOTIFICATION_KIND` / `NotificationKind`; the stored field stays `type`, and `NotificationType` is only the document type.
4.12. Queueing a notification gives up after 2000 ms, because BullMQ holds `add()` while Redis is unreachable. Both notification models are listed in `src/scripts/sync-indexes.ts`.
4.13. Replaces the `adapters/` part of 4.10: the layout is `channels/email/`, `channels/push/` and `channels/in-app/` (`InAppChannel` emits the socket event), as in section 4.7 of the architecture refactor design.
4.17. Billing calls `notifyPaymentSucceeded`; the text of a notification belongs to `notification` (`templates/notification-template.builder.ts`). It is English only: a client that translates uses `type`.
4.18. Decided against, as not worth their cost today: re-queueing a lost push (the inbox still holds the notification), filtering devices by session age, rate limits on the notification routes, and the unused `SEND_EMAIL` job. Sections 1.2 and 1.3 are read without them.
4.19. Staff alerts (AC9 to AC12) are found by a repeating job in a module of its own, `staff-alert`. `notification` cannot look up the staff itself: `account` already depends on `auth`, and `auth` on `notification`. Raising the alerts where they happen was rejected for the same reason, and because two of them (an overdue payment, a quarter without a set) are not events: nothing happens at that moment.
4.20. The row of failed scorings needs no stored state: its key is the id of the first failure after the last scored answer, which stays the same until scoring works again.
4.21. An underpaid payment is announced only after it expired, because until then the learner can still transfer the rest. `Payment.amountPaid` keeps what PayOS reported.
4.22. The learner texts say "credit", as the interface does.
4.23. A payment alert also carries `refCode` (`SP<orderCode>`), in the record, the socket event and the push data. The payment list searches by order code, not by id, so a click can open the right order without a new endpoint.
