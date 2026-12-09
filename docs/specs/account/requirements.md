# Account: Requirements (Backend)

> Repository: `speprove-be`. Branch: `refactor/account`, based on `refactor/billing`. Frontend follow-up (dropping `username`/`kind`, requiring `fullName` on register, admin screens) is tracked separately after backend approval.
> Status: **Step 1: Requirements (draft, waiting for the owner's approval)**. The design is written only after this step is approved.

---

## 1. Goal

Make `account` (along with its independent RBAC sub-modules `group`, `permission`, and `permission-group`) clean, consistent, and self-contained: remove redundant fields (`username`, `Account.kind`, `Group.kind`), rename `Permission.pCode` to `code`, make `fullName` required, cut the reverse dependency on `auth`, eliminate duplicated repository/service boilerplate and dead code, enforce `isSuperAdmin`, add referential integrity checks and missing list/admin endpoints, and cover all rules with tests.

## 2. Context

### 2.1. Current State

2.1.1. `Account` (`account.model.ts`) defines `username: { required: true, unique: true }` populated via `email.split('@')[0]` in `AccountService.createUser`, risking `E11000` collisions across domains. Across BE (`voice-room`) and FE (`account-dropdown`, `mobile-menu`), `username` is only a fallback display label (`fullName || username`). `email` has `lowercase: true` but misses `trim: true`.
2.1.2. Both `Account` and `Group` define `kind` (`ACCOUNT_KIND`, `GROUP_KIND`). Neither is ever checked in authorization or business logic; they overlap with `Group` (`permissionIds`) and `isSuperAdmin`. Additionally, `group.validation.ts` marks `kind` optional while `group.model.ts` marks it `required: true`.
2.1.3. `Permission` (`permission.model.ts`) names the permission identifier `pCode` (without `uppercase: true`) and has unused `permissionResSchema` dead code in `permission.type.ts`. Permission codes mix 2-level (`GROUP:CREATE`) and 3-level (`ACCOUNT:VIEW:ALL`, `VOICE:ACTIVATE:PENDING`) formats.
2.1.4. `AccountService` imports `UpdateProfileBodyType` from `../auth/auth.type` (reverse dependency into `auth`), always loads `+password` in `getById`, and updates passwords by `email` instead of `userId`.
2.1.5. `AccountRepository` defines four overlapping finder methods (`findByEmail`, `findByEmailForLogin`, `findByEmailForToken`, `getAccountWithPermissions`) instead of reusing `BaseRepository` with preset query options.
2.1.6. `GroupService`, `PermissionService`, and `PermissionGroupService` duplicate identical CRUD boilerplate (`createNew`, `getDetails`, `update`, `remove`) and lack referential integrity checks (validating `permissionIds`/`permissionGroupId` existence, blocking deletion of system groups or groups/permission-groups in use, cleaning up `Group.permissionIds` on permission deletion).
2.1.7. `group.route.ts` and `permission-group.route.ts` have no `GET /` list endpoint. `account.route.ts` has no admin endpoints for viewing a single account, locking/unlocking status, changing group, or soft-deleting an account.
2.1.8. `AuthMiddleware.hasPermission` does not check `isSuperAdmin`, leaving `isSuperAdmin` non-functional when a new permission is added without updating the Admin group.

### 2.2. Decisions

2.2.1. **Refactor `account` before `auth`.** Session management, token rotation, OTP, and OAuth changes belong to the upcoming `refactor/auth` ticket. Only minimal interface touchpoints in `auth` (requiring `fullName` at registration, passing Google `payload.name`, including `isSuperAdmin` in JWT/middleware) are updated here.
2.2.2. **Remove `username`, `Account.kind`, and `Group.kind`; make `fullName` required.** `email` (`lowercase: true, trim: true`) is the sole login identifier. `fullName` (`required: true, trim: true`) is required on `Account`, `AccountService.createUser`, and `POST /auth/register` (no `email.split('@')[0]` fallback). Google login populates `fullName` from `payload.name` (using `'Learner'` only if Google omits `name`). `GROUP_NAME` (`ADMIN`, `USER`) stays; `ACCOUNT_KIND` and `GROUP_KIND` are removed (including test fixtures).
2.2.3. **Rename `Permission.pCode` to `code` and standardize on 2-level `RESOURCE:ACTION` codes.** `Permission.code` uses `{ type: String, required: true, unique: true, trim: true, uppercase: true }`. RBAC codes in `account` / `group` / `permission` / `permission-group` standardize to `LIST`, `VIEW`, `CREATE`, `UPDATE`, `DELETE` (e.g., `ACCOUNT:LIST`, `GROUP:LIST`). `description` fields add `trim: true`. Unused `permissionResSchema` is removed.
2.2.4. **Keep `Group`, `Permission`, and `PermissionGroup` as independent modules.** Each keeps its own controller, service, repository, and routes. Shared CRUD helpers extract repeated lookup/conflict boilerplate without merging the modules.
2.2.5. **Enforce `isSuperAdmin` and protect system resources.** `isSuperAdmin` is carried in the access token / `req.user` so `AuthMiddleware.hasPermission` bypasses permission checks for super admins. Admin account mutations protect `isSuperAdmin` accounts (and the acting admin's own account) from lock, group change, or deletion. System groups (`GROUP_NAME.ADMIN`, `GROUP_NAME.USER`) cannot be deleted.
2.2.6. **Clean boundaries & naming.** `UpdateProfileBodyType` moves to `account.type.ts`. General `AccountService.getById` no longer selects `+password`; dedicated internal methods serve `auth` (`findAuthAccountByEmail`, `getAuthAccountById`, `updatePassword(userId, hash)`). CRUD method names are standardized (`create`, `getList`, `getById`, `update`, `remove`). `Account` defines its own string enum `ACCOUNT_STATUS = { ACTIVE: 'ACTIVE', LOCKED: 'LOCKED' }` in `account.constants.ts` (enforced on Mongoose schema and Zod validation; soft-deleted accounts use `deletedAt`) instead of the generic numeric `STATUS` bag. All Mongoose query operators and `populate`/`select` options stay encapsulated inside repositories.
2.2.7. **No direct balance mutation API.** `balance` stays on `Account` and continues to be mutated only via `WalletService` / `adjustBalance`.

### 2.3. Changes That Reach the Client (to be approved)

| # | Change | Why |
| :--- | :--- | :--- |
| C1 | `AccountResponseDto` drops `username` and `kind`; `GroupResponseDto` drops `kind`; `fullName` is required (`POST /auth/register` requires `fullName`) | Eliminates `username` collision bugs and unused `kind` fields; ensures every account has a display name |
| C2 | `Permission` uses `code` instead of `pCode`; RBAC list permission codes standardize to 2-level `RESOURCE:ACTION` (`ACCOUNT:LIST`, `GROUP:LIST`, `PERMISSION:LIST`, `PERMISSION_GROUP:LIST`) | Clearer field naming and consistent 2-level permission convention |
| C3 | Add `GET /api/v1/group` (`GROUP:LIST`) and `GET /api/v1/permission-group` (`PERMISSION_GROUP:LIST`) | Admin UI needs list endpoints to render role and permission-group management |
| C4 | Add admin account endpoints: `GET /api/v1/account/:id` (`ACCOUNT:VIEW`), `PATCH /api/v1/account/:id/status` (`ACCOUNT:UPDATE_STATUS`), `PATCH /api/v1/account/:id/group` (`ACCOUNT:ASSIGN_GROUP`), `DELETE /api/v1/account/:id` (`ACCOUNT:DELETE`) | Enables full admin user management with least-privilege permissions and `isSuperAdmin`/self safeguards |
| C5 | RBAC referential integrity & system group guards on create/update/delete of `Group`, `Permission`, and `PermissionGroup` | Prevents dangling references, orphaned records, and accidental deletion of default roles |

## 3. User Stories

3.1. As a **learner**, I want to provide my `fullName` at registration (or have it imported from Google), so that my name displays cleanly in voice rooms and headers without exposing my email or hitting `username` conflicts.
3.2. As an **administrator**, I want list endpoints for groups and permission groups, plus detail/status/group/delete endpoints for accounts, so that I can manage users and roles from the admin panel.
3.3. As an **administrator**, I want the system to block invalid permission/group references and unsafe deletions, so that RBAC data stays consistent.
3.4. As a **super admin**, I want `isSuperAdmin` to bypass permission checks and be protected from accidental lock/demotion/deletion by other admins.
3.5. As a **developer**, I want `account` to have clean models, repositories, no circular imports from `auth`, and consistent method names.

## 4. Acceptance Criteria

- **AC1.** Schema & DTO (C1, C2): `Account` has no `username` or `kind` field, `email` has `trim: true, lowercase: true`, and `fullName` is required. `Group` has no `kind` field. `Permission` uses `code` (`trim: true, uppercase: true`) instead of `pCode`. `AccountResponseDto` and `GroupResponseDto` omit `username` and `kind`. `POST /auth/register` requires `fullName`; Google login sets `fullName` from `payload.name` (no `email.split('@')[0]` fallback). *Evidence: schema check and integration tests.*
- **AC2.** Clean `account` boundaries: `account` has zero imports from `auth`; `AccountService.getById` does not return `password`; `updatePassword` accepts `userId`; redundant `findByEmail*` repository methods are consolidated onto `BaseRepository` options; unused `permissionResSchema` is removed. *Evidence: grep, `tsc`, `pnpm deps`.*
- **AC3.** `isSuperAdmin` enforcement: `hasPermission` allows `isSuperAdmin === true` regardless of `permissions` array; normal users without the required permission still receive `403`. *Evidence: unit/API test.*
- **AC4.** Missing RBAC list endpoints & 2-level codes (C2, C3): `GET /api/v1/account` (`ACCOUNT:LIST`), `GET /api/v1/group` (`GROUP:LIST`), `GET /api/v1/permission` (`PERMISSION:LIST`), and `GET /api/v1/permission-group` (`PERMISSION_GROUP:LIST`) return `200` for authorized callers and `403` without permission. *Evidence: API test.*
- **AC5.** Admin account endpoints (C4):
  - `GET /api/v1/account/:id` returns mapped account (`404` if missing, `403` without `ACCOUNT:VIEW`).
  - `PATCH /api/v1/account/:id/status` (`ACCOUNT:UPDATE_STATUS`) toggles `ACTIVE` / `LOCKED` (`400`/`403` when targeting self or `isSuperAdmin`).
  - `PATCH /api/v1/account/:id/group` (`ACCOUNT:ASSIGN_GROUP`) updates `groupId` after verifying the target `Group` exists (`404` if group missing, `400`/`403` when targeting `isSuperAdmin`).
  - `DELETE /api/v1/account/:id` soft-deletes the account (`400`/`403` when targeting self or `isSuperAdmin`).
  *Evidence: API tests.*
- **AC6.** RBAC referential integrity (C5):
  - Creating/updating a `Group` with non-existent `permissionIds` fails (`404`/`400`); deleting a `Group` still assigned to any active `Account` or deleting a system group (`Admin`, `User`) is rejected (`409`/`400`).
  - Creating/updating a `Permission` with non-existent `permissionGroupId` fails (`404`); deleting a `Permission` removes its ID from all `Group.permissionIds`.
  - Deleting a `PermissionGroup` that still has active `Permission` records is rejected (`409`).
  *Evidence: API tests.*
- **AC7.** Standardized naming & seed: CRUD methods across `account`, `group`, `permission`, `permission-group` follow consistent naming (`create`, `getList`, `getById`, `update`, `remove`); `seed.ts` and existing callers (`voice-room`, `auth`, `credit-package.constants`, `tests`) are updated so all suites pass. *Evidence: `pnpm test`, `pnpm build`, `pnpm lint`.*

## 5. Non-Functional Criteria

- No new runtime dependencies or new database collections.
- **Schema & Validation parity**: For shared fields (excluding request-only fields like `confirmPassword` or system-managed fields like `balance`), formatting (`trim`, `lowercase`, `uppercase`), min/max lengths, and enum/status bounds match between Mongoose schemas and Zod validation.
- `Account` list and profile queries remain lean and do not expose `password`.
- All quality gates (`pnpm lint`, `tsc`, `pnpm build`, `pnpm deps`, `pnpm test`) pass after changes.

## 6. Out of Scope

- Auth session architecture (single-device enforcement, refresh token rotation tests, Redis revocation, OTP `resendOtp` / `maxAttempts` / rate-limiting, OAuth PKCE / strategy refactor) — deferred to `refactor/auth`.
- Moving `balance` out of `Account` to a dedicated `wallets` collection.
- Frontend UI updates (tracked in `speprove-fe` after backend approval).
