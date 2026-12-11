# Account: Tasks (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md) (AC1 to AC7). Design: [design.md](./design.md).
> Status: **Step 2: Ready for implementation**.

---

## Stage 1: Spec

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 1 | Write `requirements.md`, `design.md`, and `tasks.md` under `docs/specs/account/` | | code |

## Stage 2: Constants, Models & Schema/Validation Parity

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 2 | Define `ACCOUNT_STATUS`, `ACCOUNT_ADMIN_MUTABLE_STATUS`, `ACCOUNT_LIMITS` in `account.constants.ts`; `GROUP_LIMITS`, `SYSTEM_GROUP_NAMES` in `group.constants.ts` (remove `ACCOUNT_KIND` and `GROUP_KIND`); `PERMISSION_LIMITS` in `permission.constants.ts`; `PERMISSION_GROUP_LIMITS` in `permission-group.constants.ts` | AC1 | code |
| [x] | 3 | Update `account.model.ts` (drop `username`, `kind`; `fullName` required + bounds; `email` trim+lowercase; `status` enum `ACCOUNT_STATUS`), `group.model.ts` (drop `kind`; add bounds + trim), `permission.model.ts` (`pCode` -> `code` uppercase+trim+bounds), `permission-group.model.ts` (bounds + trim) | AC1 | code |
| [x] | 4 | Align `account.validation.ts`, `group.validation.ts`, `permission.validation.ts`, `permission-group.validation.ts` with schema constants; add `updateAccountStatusSchema` and `updateAccountGroupSchema`; remove `permissionResSchema` dead code from `permission.type.ts`; move `UpdateProfileBodyType` to `account.type.ts` | AC1, AC2 | code |

## Stage 3: Repositories, Services & RBAC Integrity

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 5 | Consolidate `AccountRepository` finder methods onto `BaseRepository` with `GROUP_WITH_PERMISSIONS` preset | AC2, AC6 | code |
| [x] | 6 | Update `AccountMapper` & `GroupMapper` (drop `username`, `kind`; map `code`), and `AccountService` (remove `+password` from `getById`, add `findAuthAccountByEmail` / `getAuthAccountById`, `updatePassword(userId, hash)`, `create({ email, fullName, password? })`, admin `updateStatus`, `updateGroup`, `remove` with self/`isSuperAdmin` guards, standardized CRUD names) | AC1, AC2, AC5, AC7 | test, code |
| [x] | 7 | Keep `GroupService`, `PermissionService`, `PermissionGroupService` independent; standardize names (`create`, `getList`, `getById`, `update`, `remove`) + referential integrity & system group guards | AC6, AC7 | test, code |

## Stage 4: Routes, `isSuperAdmin` & Caller Updates

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 8 | Update `account.route.ts` (`ACCOUNT:LIST` + `GET /:id`, `PATCH /:id/status`, `PATCH /:id/group`, `DELETE /:id`), `group.route.ts` (add `GET /` with `GROUP:LIST`), `permission.route.ts` (`PERMISSION:LIST`), `permission-group.route.ts` (add `GET /` with `PERMISSION_GROUP:LIST`) and controllers | AC4, AC5 | test |
| [x] | 9 | Update `TokenPayload` & `AuthMiddleware.hasPermission` to support `isSuperAdmin` bypass; update `auth` (`registerSchema` required `fullName`, Google `payload.name`, `code`, `ACCOUNT_STATUS`, `updatePassword(userId)`), `voice-room` (`fullName`), `credit-package.constants.ts` (`code`), `seed.ts` | AC1, AC3, AC7 | test, code |

## Stage 5: Tests & Quality Gates

| Done | # | Task | AC | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| [x] | 10 | Update existing test fixtures (`tests/integration/account/account.test.ts`, `tests/integration/auth/login.test.ts`, `tests/integration/main/response-shape.test.ts`, `tests/integration/billing/callers.test.ts`, `tests/integration/billing/billing.fixtures.ts`, `persistence/*.test.ts`, `perf/*.test.ts`) to remove `username`, `GROUP_KIND` and add required `fullName` | AC7 | test |
| [x] | 11 | Add API & unit tests covering `isSuperAdmin` bypass, `GET /group` & `GET /permission-group`, admin `account` endpoints + self/`isSuperAdmin` guards, RBAC referential integrity (`Group`, `Permission`, `PermissionGroup`), and `ACCOUNT_STATUS` / validation parity | AC1–AC6 | test |
| [x] | 12 | Run full quality gates (`eslint`, `tsc --noEmit`, `build`, `depcruise`, `vitest run`) and mark tasks complete | AC7 | code |
