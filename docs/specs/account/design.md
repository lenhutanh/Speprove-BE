# Account: Design (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md).
> Status: **Step 2: Design (draft, waiting for the owner's approval)**.

---

## 1. Approach

1.1. Keep `account`, `group`, `permission`, and `permission-group` as independent sub-modules (each keeps its own controller, service, repository, validation, model, and routes).
1.2. Extract shared CRUD lookup/conflict helpers (`ensureUniqueField`, `findOrThrow`, `updateOrThrow`, `softDeleteOrThrow`) so `GroupService`, `PermissionService`, and `PermissionGroupService` stay concise without being merged.
1.3. Define explicit constants for each model (`ACCOUNT_STATUS`, field limits, `GROUP_NAME`, RBAC permission codes) so Mongoose schemas and Zod validations share one source of truth for shared fields.
1.4. Refactor in safe stages: baseline/tests -> structural cleanup & naming -> behavior changes (schema parity, `isSuperAdmin`, referential integrity, admin endpoints) -> caller/seed updates -> quality gates.

## 2. Review of the Current Code

| ID | Finding | Evidence | Severity | Proposal |
| :--- | :--- | :--- | :--- | :--- |
| A1 | `username` (`required, unique`) generated via `email.split('@')[0]` causes `E11000` collisions and is only used as a display fallback | `account.model.ts:8`, `account.service.ts:52` | **High** | Remove `username`; make `fullName` required on `Account`, `createUser`, and `POST /auth/register` |
| A2 | `Account.kind` (`ACCOUNT_KIND`) and `Group.kind` (`GROUP_KIND`) are never used in any authorization logic; `group.validation.ts` marks `kind` optional while `group.model.ts` requires it (500 on missing `kind`) | `account.model.ts:19`, `group.model.ts:8`, `group.validation.ts:9` | **Medium** | Remove `Account.kind`, `ACCOUNT_KIND`, `Group.kind`, `GROUP_KIND` |
| A3 | `Account` uses generic `STATUS` bag instead of its own status enum; `email` lacks `trim: true` | `account.model.ts:3,9,20` | **Medium** | Define `ACCOUNT_STATUS` in `account.constants.ts` with Mongoose `enum` + Zod parity; add `trim: true` on `email` |
| A4 | `AccountService` imports `UpdateProfileBodyType` from `../auth/auth.type`, always selects `+password` in `getById`, and updates password by `email` | `account.service.ts:14,31,121` | **Medium** | Move `UpdateProfileBodyType` to `account.type.ts`; remove `+password` from `getById`; add internal auth lookup methods and `updatePassword(userId, hash)` |
| A5 | `AccountRepository` defines 4 overlapping finder methods instead of reusing `BaseRepository` | `account.repository.ts:23-45` | **Low** | Consolidate onto `BaseRepository.findOne`/`findById` with `GROUP_WITH_PERMISSIONS` preset |
| A6 | `isSuperAdmin` is not checked in `AuthMiddleware.hasPermission` | `auth.middleware.ts:41-60` | **High** | Include `isSuperAdmin` in JWT payload / `req.user`; bypass permission check when `isSuperAdmin === true` |
| A7 | `Permission` uses `pCode` without `uppercase: true`, has unused `permissionResSchema`, and mixes 2-level (`GROUP:CREATE`) with 3-level (`ACCOUNT:VIEW:ALL`) codes | `permission.model.ts:8`, `permission.type.ts:7-15`, `account.route.ts:14` | **Medium** | Rename `pCode` -> `code` (`uppercase: true, trim: true`), remove `permissionResSchema`, standardize RBAC codes to 2-level (`LIST`, `VIEW`, `CREATE`, `UPDATE`, `DELETE`) |
| A8 | `group.route.ts` and `permission-group.route.ts` lack `GET /` list endpoints | `group.route.ts`, `permission-group.route.ts` | **Medium** | Add `GET /` with `GROUP:LIST` and `PERMISSION_GROUP:LIST` |
| A9 | Missing RBAC referential integrity & system group protection on create/update/delete | `group.service.ts`, `permission.service.ts`, `permission-group.service.ts` | **Medium** | Validate `permissionIds` & `permissionGroupId`; block deleting system groups or groups/permission-groups in use; pull deleted permission IDs from `Group.permissionIds` |
| A10 | Missing admin endpoints for account detail, lock/unlock, group assignment, and soft delete | `account.route.ts` | **Medium** | Add `GET /:id`, `PATCH /:id/status`, `PATCH /:id/group`, `DELETE /:id` with self and `isSuperAdmin` guards |
| A11 | Inconsistent CRUD method names (`createNew`, `getDetails`, `createUser`) and duplicated error checks across RBAC services | `group.service.ts`, `permission.service.ts`, `permission-group.service.ts` | **Low** | Standardize to `create`, `getList`, `getById`, `update`, `remove` with shared CRUD helper |

## 3. Constants & Schema/Validation Parity

Every model defines its own status/limit constants so Mongoose schemas and Zod validations enforce the exact same formatting and bounds on shared fields:

* **`account.constants.ts`**:
  * `ACCOUNT_STATUS = { ACTIVE: 'ACTIVE', LOCKED: 'LOCKED' } as const` (Mongoose `type: String, enum: Object.values(ACCOUNT_STATUS)`, matching Zod `z.enum` in `updateAccountStatusSchema` and `ACCOUNT_LIST` string filter).
  * `ACCOUNT_LIMITS = { FULL_NAME_MIN: 1, FULL_NAME_MAX: 56 } as const` (shared by `Account.fullName` schema and `updateProfileSchema` / `registerSchema`).
  * `FREE_SIGNUP_BALANCE = 50`.
* **`group.constants.ts`**:
  * `GROUP_NAME = { ADMIN: 'Admin', USER: 'User' } as const` and `SYSTEM_GROUP_NAMES = [GROUP_NAME.ADMIN, GROUP_NAME.USER]`.
  * `GROUP_LIMITS = { NAME_MIN: 3, NAME_MAX: 50, DESCRIPTION_MAX: 255 } as const` (shared by `Group` schema and `createGroupSchema` / `updateGroupSchema`).
* **`permission.constants.ts`**:
  * `PERMISSION_LIMITS = { NAME_MIN: 3, NAME_MAX: 50, CODE_MIN: 2, CODE_MAX: 50, DESCRIPTION_MAX: 255 } as const` (shared by `Permission` schema and `createPermissionSchema` / `updatePermissionSchema`; `code` enforces `trim` + `uppercase`).
* **`permission-group.constants.ts`**:
  * `PERMISSION_GROUP_LIMITS = { NAME_MIN: 3, NAME_MAX: 50 } as const`.

## 4. Architecture & Boundaries

* **No reverse import**: `account` imports zero files from `auth`. `UpdateProfileBodyType` lives in `account.type.ts`.
* **Repositories encapsulate all Mongoose details**: `AccountRepository` (`listWithGroup`, `findByIdWithDetails`, `findByIdForMe`, `findByEmail`, `findAuthByEmail`, `findAuthById`, `adjustBalance`, `getBalance`), `GroupRepository` (`findAllWithPermissions`, `findByIdWithPermissions`, `createWithPermissions`, `updateWithPermissions`, `findByName`, `pullPermission`), `PermissionRepository` (`findDuplicate`, `countExistingIds`), and `PermissionGroupRepository` (`findByName`) encapsulate all `populate`, `select`, `$ne`, `$or`, `$in`, `$pull`, and `$inc` queries so services remain free of Mongoose query syntax.
* **`AccountService`**:
  * General methods (`getList`, `getById`, `getMe`, `updateProfile`, `updateSelectedVoice`, `updateStatus`, `updateGroup`, `remove`) never select `+password`.
  * Dedicated auth-facing methods (`findAuthAccountByEmail`, `getAuthAccountById`, `updatePassword(userId, hashedPassword)`, `create({ email, fullName, password? })`) handle credentialed lookups/writes cleanly.
* **Shared RBAC CRUD helper** (`modules/account/shared/rbac-crud.helper.ts`): Provides small reusable functions (`findEntityOrThrow`, `ensureNoDuplicate`, `updateEntityOrThrow`, `softDeleteEntityOrThrow`) used by `GroupService`, `PermissionService`, and `PermissionGroupService` while keeping each module independent.

## 5. `isSuperAdmin` Enforcement & Admin Account Endpoints

* **Token & Middleware**: `TokenPayload` includes `isSuperAdmin?: boolean`. `AuthService` embeds `isSuperAdmin: !!account.isSuperAdmin` when issuing access/refresh tokens. `AuthMiddleware.hasPermission` returns `next()` immediately if `req.user?.isSuperAdmin === true`.
* **New Admin Endpoints in `account.route.ts`**:
  * `GET /api/v1/account` (`ACCOUNT:LIST`) — existing list endpoint with updated permission code.
  * `GET /api/v1/account/:id` (`ACCOUNT:VIEW`) — returns mapped `AccountResponseDto`.
  * `PATCH /api/v1/account/:id/status` (`ACCOUNT:UPDATE_STATUS`) — updates `status` (`ACTIVE` | `LOCKED`). Rejects `400` if `targetId === req.user.id`; rejects `403` if target account has `isSuperAdmin === true`.
  * `PATCH /api/v1/account/:id/group` (`ACCOUNT:ASSIGN_GROUP`) — verifies target `Group` exists (`404` if not), rejects `403` if target account has `isSuperAdmin === true`, updates `groupId`.
  * `DELETE /api/v1/account/:id` (`ACCOUNT:DELETE`) — soft-deletes account. Rejects `400` if `targetId === req.user.id`; rejects `403` if target account has `isSuperAdmin === true`.

## 6. RBAC Referential Integrity & 2-Level Permission Codes

* **2-level codes**: Standardize `account` (`LIST`, `VIEW`, `UPDATE_STATUS`, `ASSIGN_GROUP`, `DELETE` — dropping unused `ACCOUNT:CREATE`) and `group`, `permission`, `permission-group` (`LIST`, `VIEW`, `CREATE`, `UPDATE`, `DELETE`) in routes and `seed.ts`.
* **`GroupService`**:
  * `create` / `update`: if `permissionIds?.length`, verify all IDs exist in `Permission` (`404` if any missing).
  * `remove`: reject `400` if group is a system group (`Admin`, `User`); reject `409` if any active `Account` references `groupId`.
* **`PermissionService`**:
  * `create` / `update`: verify `permissionGroupId` exists in `PermissionGroup` (`404` if missing).
  * `remove`: soft-delete permission and `$pull` its ID from all `Group.permissionIds`.
* **`PermissionGroupService`**:
  * `remove`: reject `409` if any active `Permission` references `permissionGroupId`.

## 7. Callers & Migration Impact

Minimal updates outside `account` strictly required by `Account` / `Permission` schema changes:
* `auth`: `registerSchema` requires `fullName`; `AuthService.register`/`verifyRegister`/`loginWithGoogle` pass `fullName`; `issueAuthTokens`/`refreshToken` map `p.code` and include `isSuperAdmin`; `AuthMiddleware.hasPermission` checks `isSuperAdmin`; `AuthService` uses `ACCOUNT_STATUS` and `updatePassword(userId, ...)`.
* `voice-room`: `voice-room.service.ts` and `voice-room.mapper.ts` select and display `fullName` instead of `fullName || username`.
* `billing`: `credit-package.constants.ts` and `seed.ts` use `code` instead of `pCode` on `Permission` definitions.
* `scripts/seed.ts` & `tests/`: remove `username`, `ACCOUNT_KIND`, `GROUP_KIND`; update `pCode` -> `code` and `*:VIEW:ALL` -> `*:LIST` in account/RBAC tests.
