# Auth: Tasks (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md) (AC1–AC7). Design: [design.md](./design.md).
> Status: **Step 2: Design (draft, waiting for the owner's approval)**.

---

| Done | # | Task | AC |
| :--- | :--- | :--- | :--- |
| [x] | 1 | Write `requirements.md`, `design.md`, and `tasks.md` under `docs/specs/auth/` | |
| [x] | 2 | Fix `requiredString` (trim before min) and `passwordSchema` (72 UTF-8 byte limit) in `core/utils/validators.util.ts` | AC1 |
| [x] | 3 | Optimize `RateLimiterService.isAllowedStrict` (return `pttl` in Lua), add `keyBuilder` to `rateLimitMiddleware`, and define `AUTH_RATE_LIMITS`, `LOGIN_LOCKOUT`, `OTP_POLICY`, `OTP_TYPE` in `auth.constants.ts` | AC2, AC3 |
| [x] | 4 | Upgrade `OtpService` (`maxAttempts`, Redis cooldown, normalized email) and add `POST /api/v1/auth/resend-otp` + `{ cooldownSeconds }` responses on `/register` & `/forgot-password` | AC1, AC3 |
| [x] | 5 | Add per-email login lockout (before `bcrypt.compare`), attach `STRICT` rate limits to all auth routes, and fix `setPassword` `400` error | AC2 |
| [x] | 6 | Split `AuthService` into `AuthService`, `AuthPasswordService`, `AuthOAuthService`; expose `verifyIdToken` in `GoogleService` and add `POST /api/v1/auth/google/mobile` | AC5, AC6 |
| [x] | 7 | Add `SocketService` user-disconnect helper, emit `auth:session-revoked` + disconnect on session revocation, create `src/modules/auth/public.ts`, and wire `AccountService.updateStatus` (lock) & `updateGroup` | AC4, AC6 |
| [x] | 8 | Add unit & API tests for validation, IP+email rate limits, login lockout, OTP `maxAttempts`/cooldown/`resend-otp`, `google/mobile`, and session revocation socket/API; run `eslint`, `tsc`, `build`, `depcruise`, `vitest` | AC1–AC7 |
