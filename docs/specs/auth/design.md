# Auth: Design (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md).
> Status: **Step 2: Design (draft, waiting for the owner's approval)**.

---

## 1. Approach

1.1. **Shared validation parity:** Fix `requiredString` in `core/utils/validators.util.ts` so trimming runs before `.min(min)` when `trim = true`. Cap `PASSWORD_RULE` / `passwordSchema` at 72 UTF-8 bytes to match `bcrypt`'s input limit.
1.2. **Unified rate limiting & lockout:**
   - Extend `RateLimiterService.isAllowedStrict` to return `pttl` directly from the Lua script (avoiding an extra Redis round-trip when blocked).
   - Extend `rateLimitMiddleware` to accept an optional `keyBuilder?: (req: Request) => string` so auth routes can limit by `IP` and/or normalized `email`.
   - Centralize `AUTH_RATE_LIMITS`, `LOGIN_LOCKOUT`, and `OTP_POLICY` in `auth.constants.ts`.
   - Add per-email login lockout (Redis counter + lock TTL) checked before `bcrypt.compare` so brute-force across rotating IPs is blocked without burning CPU.
   - Add OTP attempt tracking (`OTP_POLICY.MAX_ATTEMPTS`), invalidating the OTP on excess wrong tries, and `POST /api/v1/auth/resend-otp` with Redis cooldown returning `{ cooldownSeconds }` (and `429` + `Retry-After` / `cooldownSeconds` if called early).
1.3. **Cohesive service split (3 services):**
   - `AuthService`: login (with lockout), register + verifyRegister + resendOtp, refreshToken rotation/reuse handling, logout, generateSocketTicket, `issueAuthTokens`, `revokeUserSessions`.
   - `AuthPasswordService`: forgotPassword, verifyForgotPassword, resetPassword, changePassword, setPassword (returning `400 BAD_REQUEST` if password already exists).
   - `AuthOAuthService`: getGoogleLoginUrl, handleGoogleCallback (web), loginWithGoogleMobile (`POST /auth/google/mobile` verifying `idToken` via `GoogleService.verifyIdToken`).
   - Keep `GoogleService`, `OtpService`, `SessionService`, and `AccountProviderService` intact.
1.4. **Session revocation -> Socket event + disconnect:**
   - Add `disconnectUser(userId, event, payload)` (or `emitToUserAndDisconnect`) on `SocketService`.
   - When `AuthService.revokeUserSessions(userId, reason)` runs (password change, session replaced, admin account lock, admin group change), revoke DB session, emit `auth:session-revoked` with `{ reason }` to room `user:${userId}`, and disconnect active sockets for that user.
   - Expose `AuthService` (or session-revocation interface) via `src/modules/auth/public.ts` so `AccountService.updateStatus` (when locking) and `AccountService.updateGroup` trigger it without circular module coupling.

## 2. Constants & Error Codes

* **`auth.constants.ts`**:
  * `AUTH_RATE_LIMITS`: per-route `{ limit, windowMs, isStrict: true }` for `LOGIN`, `REGISTER`, `VERIFY_OTP`, `RESEND_OTP`, `FORGOT_PASSWORD`, `RESET_PASSWORD`, `REFRESH`.
  * `LOGIN_LOCKOUT = { MAX_ATTEMPTS: 5, LOCK_DURATION_SECONDS: 900 }`.
  * `OTP_POLICY = { MAX_ATTEMPTS: 5, COOLDOWN_SECONDS: 60, MAX_RESENDS_PER_HOUR: 5 }`.
  * `OTP_TYPE = { REGISTER: 'REGISTER', FORGOT_PASSWORD: 'FORGOT_PASSWORD' } as const`.
  * `SOCKET_AUTH_EVENTS = { SESSION_REVOKED: 'auth:session-revoked' } as const`.

## 3. Endpoints & Contracts

| Method & Path | Rate Limit | Request | Response |
| :--- | :--- | :--- | :--- |
| `POST /api/v1/auth/register` | IP + email `STRICT` | `{ email, fullName, password, confirmPassword }` | `{ cooldownSeconds }` |
| `POST /api/v1/auth/forgot-password` | IP + email `STRICT` | `{ email }` | `{ cooldownSeconds }` |
| `POST /api/v1/auth/resend-otp` | IP + email `STRICT` | `{ email, type: 'REGISTER' \| 'FORGOT_PASSWORD' }` | `{ cooldownSeconds }` (or `429` with `cooldownSeconds` & `Retry-After`) |
| `POST /api/v1/auth/verify-register` | IP + email `STRICT` | `{ email, otp }` | `200` (invalidates OTP after `MAX_ATTEMPTS`) |
| `POST /api/v1/auth/verify-forgot-password` | IP + email `STRICT` | `{ email, otp }` | `{ resetToken }` (invalidates OTP after `MAX_ATTEMPTS`) |
| `POST /api/v1/auth/reset-password` | IP `STRICT` | `{ resetToken, newPassword, confirmPassword }` | `200` + revokes sessions |
| `POST /api/v1/auth/login` | IP `STRICT` + email lockout | `{ email, password }` | cookies (web) / tokens (mobile) |
| `POST /api/v1/auth/google/mobile` | IP `STRICT` | `{ idToken }` | `{ accessToken, refreshToken, refreshTokenExpiresAt }` |
