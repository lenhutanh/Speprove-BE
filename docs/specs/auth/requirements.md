# Auth: Requirements (Backend)

> Repository: `speprove-be`. Branch: `refactor/auth`, based on `refactor/account`.
> Frontend counterpart: `speprove-fe` (`refactor/auth`).
> Status: **Step 1: Requirements (draft, waiting for the owner's approval)**. Design is written only after this step is approved.

---

## 1. Goal

Harden and clean up `auth` (and its shared validation/rate-limit primitives): fix whitespace/bcrypt validation gaps, enforce symmetric IP + email rate limiting and login/OTP lockout policies, add OTP resend with server-tracked Redis cooldown, emit and disconnect user sockets on session revocation, support mobile Google Sign-In (`idToken`), split `AuthService` into cohesive services, and expose `src/modules/auth/public.ts`.

## 2. Context

### 2.1. Current State

2.1.1. `validators.util.ts` applies `.min(min).max(max)` before `.transform((s) => s.trim())` in `requiredString`, allowing whitespace-only strings (`'   '`) to pass validation and become `''`. `PASSWORD_RULE` allows up to `256` characters, whereas `bcrypt` truncates passwords beyond `72` bytes.
2.1.2. `rateLimitMiddleware` only keys by `req.user.id || req.ip`, and only `/login` and `/refresh` are rate-limited in `auth.route.ts`. `/register`, `/verify-register`, `/forgot-password`, `/verify-forgot-password`, and `/reset-password` have no rate limit, and rotating IPs can target a single `email` without hitting any limit or lockout.
2.1.3. OTP verification (`otp.service.ts`) does not track failed attempts (`maxAttempts`), and there is no dedicated `resendOtp` endpoint with server-side cooldown. Redis keys for `register` / `forgot-password` / `otp` do not consistently normalize `email` (`toLowerCase().trim()`).
2.1.4. `AuthService` (`auth.service.ts`, 475 lines) combines login/session/token rotation, registration/OTP, password reset/change/set, Google OAuth, and socket ticket generation in one class. `setPassword` throws `INTERNAL_SERVER_ERROR` (500) instead of `BAD_REQUEST` (400) when the account already has a password.
2.1.5. When a session is revoked (password changed, admin locks account, admin reassigns group, or session replaced), active Socket.io connections for that user are neither notified nor disconnected, and `account` lock/group-change does not revoke active sessions.
2.1.6. Google OAuth (`GET /google`, `GET /google/callback`) only serves the web cookie + redirect flow. `GoogleService.verifyIdToken` already exists (private) but there is no `POST /auth/google/mobile` endpoint for native mobile clients.
2.1.7. `auth` has no `public.ts` barrel yet (`.dependency-cruiser.cjs` rule `cross-module-import`).

### 2.2. Decisions

2.2.1. **Shared validation fixes.** Fix `requiredString` to trim before `.min(min)` when `trim = true`, and cap `PASSWORD_RULE` / `passwordSchema` at 72 bytes (UTF-8 byte length check or max 72) to match `bcrypt`.
2.2.2. **Unified rate-limit & lockout rules (`auth.constants.ts`).** Extend `rateLimitMiddleware` to support custom `keyBuilder`s (`ip`, `email`, `userId`). Define `AUTH_RATE_LIMITS`, `LOGIN_LOCKOUT`, and `OTP_POLICY` in `auth.constants.ts`, covering all sensitive auth routes (`/login`, `/register`, `/verify-register`, `/resend-otp`, `/forgot-password`, `/verify-forgot-password`, `/reset-password`, `/refresh`).
2.2.3. **IP + email protection & login lockout.** Failed password attempts increment a per-email counter in Redis; reaching `maxAttempts` (e.g., 5) locks login for that email for `lockDurationSeconds` (e.g., 15 minutes) regardless of IP rotation, and resets on successful login.
2.2.4. **OTP `maxAttempts` & `resendOtp` with Redis cooldown (`cooldownSeconds`).** Store OTP attempt count in Redis; exceeding `maxAttempts` (e.g., 5) invalidates the OTP. Add `POST /api/v1/auth/resend-otp` (for `REGISTER` and `FORGOT_PASSWORD` flows) enforcing a Redis TTL cooldown and returning `cooldownSeconds` (integer seconds, avoiding client clock skew); early retries return `429` with `Retry-After` / `cooldownSeconds`.
2.2.5. **Session revocation -> Socket notification + disconnect.** When a user's session is revoked (`PASSWORD_CHANGED`, `ACCOUNT_LOCKED`, `GROUP_CHANGED`, `SESSION_REPLACED`), emit `auth:session-revoked` (with `reason`) to room `user:${userId}` and disconnect that user's active sockets. Expose session revocation through `src/modules/auth/public.ts` so `AccountService.updateStatus` (when locking) and `AccountService.updateGroup` revoke active sessions cleanly.
2.2.6. **Google Mobile endpoint.** Add `POST /api/v1/auth/google/mobile` accepting `{ idToken }`, verifying it via `GoogleService.verifyIdToken`, and returning JSON `{ accessToken, refreshToken, refreshTokenExpiresAt }` using the same account/provider linking flow as web OAuth.
2.2.7. **Cohesive service split (not over-split).** Split `AuthService` into 3 focused services (`AuthService` for login/register/refresh/logout/socket-ticket, `AuthPasswordService` for forgot/verify/reset/change/set password, `AuthOAuthService` for Google web & mobile), while keeping `GoogleService`, `OtpService`, `SessionService`, and `AccountProviderService` as-is. Fix `setPassword` already-has-password error to `BAD_REQUEST` (400).
2.2.8. **No social-provider unlink feature.** Keep `AccountProvider` as link/lookup only; unlinking social providers is out of scope.

### 2.3. Changes That Reach the Client (to be approved)

| # | Change | Why |
| :--- | :--- | :--- |
| C1 | `POST /api/v1/auth/register` and `POST /api/v1/auth/forgot-password` return `{ cooldownSeconds }` (and `429` with `cooldownSeconds` / `Retry-After` when in cooldown) | Allows FE/mobile to render an accurate countdown without relying on client clock (`Date`) |
| C2 | Add `POST /api/v1/auth/resend-otp` (`{ email, type: 'REGISTER' \| 'FORGOT_PASSWORD' }`) returning `{ cooldownSeconds }` | Enables users to resend OTP with server-enforced Redis cooldown |
| C3 | Login lockout (`429` / `ACCOUNT_LOCKED` or dedicated lockout error with `retryAfterSeconds`) after N failed password attempts on an email; OTP invalidated after N wrong attempts | Prevents brute-force across rotating IPs |
| C4 | Add `POST /api/v1/auth/google/mobile` (`{ idToken }`) returning `{ accessToken, refreshToken, refreshTokenExpiresAt }` | Enables native mobile Google Sign-In |
| C5 | Socket event `auth:session-revoked` emitted to `user:${userId}` before socket disconnect on session revocation | Lets connected clients immediately log out and stop reconnecting |
| C6 | `setPassword` returns `400` instead of `500` when account already has a password; `requiredString` rejects whitespace-only strings; password capped at 72 bytes | Fixes validation and error-status bugs |

## 3. Acceptance Criteria

- **AC1.** Validation: `requiredString` rejects `'   '`; `passwordSchema` rejects passwords exceeding 72 UTF-8 bytes; `email` is normalized (`toLowerCase().trim()`) across all Redis keys in `auth`.
- **AC2.** Rate limits & Lockout: All auth endpoints (`/login`, `/register`, `/verify-register`, `/resend-otp`, `/forgot-password`, `/verify-forgot-password`, `/reset-password`, `/refresh`) enforce unified rules from `auth.constants.ts`. Failed logins lock the target email after `LOGIN_LOCKOUT.MAX_ATTEMPTS` regardless of IP.
- **AC3.** OTP Lifecycle: Wrong OTP attempts increment counter and invalidate OTP at `OTP_POLICY.MAX_ATTEMPTS`. `POST /auth/resend-otp` enforces Redis cooldown, returns `{ cooldownSeconds }`, and rejects early requests with `429` + `Retry-After`.
- **AC4.** Session Revocation & Socket: Password change, admin account lock, admin group change, and session replacement revoke sessions, emit `auth:session-revoked` to `user:${userId}`, and disconnect active sockets for that user.
- **AC5.** Google Mobile & OAuth: `POST /api/v1/auth/google/mobile` verifies `idToken`, creates/links `Account` + `AccountProvider`, and returns `{ accessToken, refreshToken, refreshTokenExpiresAt }`.
- **AC6.** Structure & Boundaries: `AuthService` is cleanly split into `AuthService`, `AuthPasswordService`, and `AuthOAuthService`; `src/modules/auth/public.ts` exists and `depcruise` reports no new `cross-module-import` warnings for `auth`.
- **AC7.** Quality gates: `eslint`, `tsc && tsc-alias`, `depcruise`, and `vitest run` pass.

## 4. Out of Scope

- Social provider unlinking API/UI.
- Multi-device concurrent sessions (system keeps single-session replacement `SESSION_REPLACED`).
- Cloudflare Turnstile integration (external edge/UI feature, tracked separately if needed).
