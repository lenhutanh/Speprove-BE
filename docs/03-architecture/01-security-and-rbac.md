# Security and Role-Based Access

Who may do what, how that is stored, and how the code checks it. How a user proves who they are is in [authentication](./02-authentication.md).

## 1. Model

```mermaid
erDiagram
    ACCOUNT }o--|| GROUP : "belongs to"
    GROUP }o--o{ PERMISSION : "grants"
    PERMISSION }o--|| PERMISSION_GROUP : "is listed under"
```

1.1. An **account** belongs to exactly one **group** (`Account.groupId`). Two groups belong to the system, `Admin` and `User` (`SYSTEM_GROUP_NAMES`): they cannot be renamed or deleted, and the sign-up puts every new account in `User`. A group that has accounts cannot be deleted either.
1.2. A group holds a list of **permissions** (`Group.permissionIds`). A permission has a `name`, a `description` and a unique `code`.
1.3. A **permission group** only organizes permissions for display and administration (`Permission.permissionGroupId`). It grants nothing by itself.
1.4. `Account.isSuperAdmin` passes every `hasPermission` check, and such an account cannot be locked, moved to another group or deleted. For any other account, access is decided only by the permissions of its group. An admin cannot move its own account to another group.

## 2. Permission Codes

2.1. Format: `RESOURCE:ACTION`, upper case, for example `ACCOUNT:VIEW`, `FORECAST:CREATE`, `TOPIC:DELETE`.
2.2. `RESOURCE` is the model the route works on (`ACCOUNT`, `GROUP`, `PERMISSION`, `FORECAST`, `THEME`, `TOPIC`, `PAYMENT`, `CREDIT_LOG`, `ATTEMPT`, ...), and each resource has its own permission group in the seed. The basic actions are:

| Action | Meaning |
| :--- | :--- |
| `VIEW` | Read one record by id (where an admin detail page exists) |
| `LIST` | The admin list (`GET /<resource>/all`), every status included, and the numbers over it (`GET /<resource>/stats`) |
| `CREATE` | Create a record, one or many (an import is a create) |
| `UPDATE` | Change a record, including its status, its links and the default choice |
| `DELETE` | Delete a record |

2.3. An action that does not fit a basic one, because it needs its own control, gets its own code named after that action, for example `ACCOUNT:UPDATE_STATUS` and `ACCOUNT:ASSIGN_GROUP`. Add one only when a route needs it.
2.4. At sign-in and at each refresh, the account's permission codes are read from its group and placed in the access token payload (`permissions: string[]`). A change to a group takes effect when the user's token is next issued.
2.5. `authMiddleware.hasPermission` accepts a third part (`RESOURCE:ACTION:SCOPE`, where a user code with `ALL` satisfies any scope), but no code uses it. New codes do not add a scope.
2.6. A permission is one kind of action, not one route: the routes that do the same kind of action share its code. A delete has its own code, so that a group can be allowed to edit and not to delete.
2.7. The **permissions are data**. The seed (`src/scripts/seed.ts`) gives the first ones, and the "Quyền hạn" screen creates, edits and deletes them with `PERMISSION:*`, and their permission groups with `PERMISSION_GROUP:*`. A module declares no permission and a route names its code as a string. Creating one adds it to the `Admin` group; deleting one removes it from every group. A permission group that holds permissions cannot be deleted.
2.8. A permission is **in use** when a route of the running program checks its code (`core/security/route-permission.registry.ts` collects the codes as the routes are declared). While it is in use, its code cannot change and it cannot be deleted (`409`). When no route checks the code any more, both are allowed on the screen. Only a super admin can change a code to one that a route checks. A permission that is not in use only gates the web app.
2.9. An admin manages only what is below it. The permissions of the `Admin` group cannot be edited (`400`), so `Admin` always holds every permission. Unless the actor is a super admin, these answer `403`: adding a permission the actor lacks to a group, changing the status or the group of a member of `Admin` or deleting it, and moving anyone into a group that holds a permission the actor lacks. So only a super admin moves someone into `Admin`.

## 3. How a Route Is Protected

| Middleware | Effect |
| :--- | :--- |
| `authMiddleware.isAuthorized` | Requires a valid access token; sets `req.user`. Missing token: `401` |
| `authMiddleware.isAuthorizedOptional` | Sets `req.user` when a valid token is present; lets a guest through |
| `authMiddleware.hasPermission('A:B[:C]' or ['...'])` | Requires **every** listed permission in `req.user.permissions`. Missing: `403` |

3.1. Order in a route: rate limit, `isAuthorized`, `hasPermission`, `validateMiddleware`, handler.
3.2. A route that changes data, or that lists the data of other users, has a `hasPermission` check. A route that is meant to be public or to belong to the signed-in user says so in a comment.
3.3. **Ownership** (a user reading only their own attempt, payment or file) is checked in the service against `req.user.id`, not by a permission. The target answer for a resource of another user is `404`, so a caller cannot learn which ids exist.

## 4. Known Gaps

These are true on the branch this document ships with. A change that fixes one removes it from this list.

4.1. Some services answer `403` for another user's resource instead of `404` (finding F6).
4.2. A denied permission answers `403` with the generic code `SYS_001` ([error codes](../08-integration-contracts/02-error-codes.md), section 4).

## 5. Web Security Controls in Place

| Control | Where |
| :--- | :--- |
| Security headers | `helmet()` in `src/main/app.ts`, applied before every route including the probes |
| CORS | `src/config/cors.config.ts`: only origins in `CORS_ORIGINS`, credentials allowed; requests with no origin (same-origin navigation, server-to-server, OAuth redirects) pass |
| Cookies | `httpOnly`; `secure` and `sameSite=none` in production, `sameSite=lax` otherwise; the refresh cookie is limited to `/api/v1/auth` |
| Passwords | Hashed with bcrypt behind `IPasswordHasher`; the password field is `select: false` |
| Input validation | Zod on every route that takes input ([validation](./04-validation.md)) |
| Rate limiting | Redis-backed; applied today to login and refresh |
| Upload checks | Size limit and MIME type and extension allow-list per purpose when the upload starts, and a check of the file bytes (magic bytes) when it completes (`src/modules/file/file.service.ts`, rules in `file.constants.ts`, bytes in `validation/file-signature.detector.ts`). The check reads the first 8192 bytes and compares the type the library names with the list of the declared type, so a `SPEAKING_AUDIO` WAV (named `audio/vnd.wave` by `file-type`) passes only as `audio/wav`; the rest of the file is not scanned |
| Payment webhook | Signature verified with the PayOS checksum key; PayOS is asked for the status and the paid amount before credit is granted ([payment and credit](../04-business-logic/02-payment-and-credit.md)) |
| Secrets | Only in environment variables; a secret scan (gitleaks) runs in CI |
| Logs | Request id on every line; known sensitive keys are redacted |

## 6. Not Yet Covered

6.1. No CSRF defence beyond CORS and `sameSite`; the cookie policy is to be decided (finding F12).
6.2. Only login and refresh are rate limited. Registration, OTP, upload, attempt creation and payment creation are not.
6.3. A user has one session at a time ([authentication](./02-authentication.md), section 4).
6.4. The invite code of a private voice room is random (128 bits) and is stored as it is, because the host reads it again; it is compared by hash and goes only to the host.
