# Admin Access: Design (Backend)

> Repository: `speprove-be`. The screens are designed in `speprove-fe/docs/specs/admin-access/design.md`, on the contract of section 2.5.
> Requirements: [requirements.md](requirements.md). Tasks: [tasks.md](tasks.md).

---

## 1. Overview

1. **Accounts and groups are safe to manage from a screen**: no self move, no rename of a system group, and an admin manages only what is below it.
2. **The contract is enough for the screens**: groups carry ids, a system flag and a member count; permissions are mapped, never raw documents.
3. **Permissions are data**: the seed gives the first ones and the screen manages all of them. A permission that a route checks keeps its code and cannot be deleted.

`GroupResponseDto.permissions` stays a list of codes and the ids are a second field, because `GET /account/me` carries the same DTO and the web app reads `user.group.permissions` from it. Turning `permissions` into `{ id, code }` would change the profile for a need of two screens.

## 2. Backend (`speprove-be`, `src/modules/account/`)

### 2.1. Account (AC1 to AC5)

| Part                    | Behaviour                                                                                                                                                                                                          |
| :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account.repository.ts` | `listWithGroup` and `findByIdWithDetails` populate the group with its permission codes and the avatar. Mongoose reads each populated path once for the page, so the number of queries does not grow with the rows. |
| `account.service.ts`    | `updateGroup`, `updateStatus` and `remove` take the `Actor` and refuse the own account with `400` before any read.                                                                                                 |

### 2.2. Who may manage whom (AC9 to AC11)

`Actor` (`core/security/token-payload.type.ts`) is the id, the permissions and the super admin flag of the token; the controllers pass `req.user`.

| Part                             | Rule                                                                                                                          |
| :------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `GroupService.update`            | Different `permissionIds` for `Admin` answer `400` (AC9). An added permission must be held by the actor, else `403` (AC10).   |
| `GroupService.create`            | Every permission must be held by the actor, else `403` (AC10).                                                                |
| `GroupService.ensureCanAssign`   | `403` when the target group holds a permission the actor lacks (AC11). `Admin` holds all of them, so the same rule covers it. |
| `AccountService.ensureCanManage` | `403` when the target account belongs to `Admin` (AC11). Used by `updateStatus`, `updateGroup` and `remove`.                  |

A super admin passes every `403` of this table; the `400` on `Admin` holds for everyone.

### 2.3. Group (AC6, AC7, AC8)

| Part               | Behaviour                                                                                                                                                                                                                                                                                                      |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `group.dto.ts`     | `GroupResponseDto`: `id`, `name`, `description`, `isSystem`, `permissionIds`, `permissions` (codes). `GroupWithMemberCountDto` adds `memberCount` and is answered by the `/group` routes only.                                                                                                                 |
| `group.mapper.ts`  | `isSystem` is `SYSTEM_GROUP_NAMES.includes(name)`.                                                                                                                                                                                                                                                             |
| `group.service.ts` | `getList` reads the groups and `AccountRepository.countByGroupIds` once (one aggregate, not one count per group). `update` refuses a new name for a system group with `400`. `remove` refuses a system group (`400`) and a group with accounts (`409`), then deletes the document, so the unique name is free. |

### 2.4. Permission and permission group (AC12 to AC19)

| Part                        | Behaviour                                                                                                                                                                                                                              |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Models                      | `Permission` and `PermissionGroup` hold data only; whether a permission is in use is computed, not stored.                                                                                                                             |
| `PermissionService.getList` | The permissions and the permission groups, joined in memory by `permissionGroupId`, and one aggregate for `groupCount` (three queries).                                                                                                |
| `PermissionService.create`  | The permission group must exist (`404`) and code and name must be free (`409`). In one transaction it creates the permission and calls `GroupService.grantToAdmin` (AC19).                                                             |
| `PermissionService.update`  | Any field. The code of a permission in use answers `409`; a change to a code that a route checks answers `403` unless the actor is a super admin (AC15).                                                                               |
| `PermissionService.remove`  | A permission in use answers `409`. In one transaction it deletes the permission and calls `GroupService.pullPermission`, which returns the number of groups that held it (AC18). A token keeps the code until it is issued again (D4). |
| `PermissionGroupService`    | `getList` reads the groups and all permissions and joins them in memory. `create` and `update` check the name. `remove` answers `409` while `PermissionService.countByGroup` is not zero (AC16).                                       |
| `groupCount`                | `GroupRepository.countByPermission` counts the groups of every permission with one aggregate, so the list does not query per permission.                                                                                               |

**In use (AC13).** `authMiddleware.hasPermission(code)` runs when a route is declared, and passes its codes to `core/security/route-permission.registry.ts`, a set that lives as long as the process. `isRoutePermission(code)` reads it. No list is kept by hand, so a route that is added, renamed or removed changes the answer at the next start.

**Renaming a code in the program.** Deploy the route with the new code; the old permission is then not in use. A super admin changes its code on the screen, and the groups that held it hold the new code from their next token. Between the two steps only a super admin passes that route.

The code matches `^[A-Z][A-Z0-9_]*:[A-Z][A-Z0-9_]*$`. Responses are built field by field in the mappers: they expose `id` and none of `_id`, `__v`, `deletedAt`, `deletedBy` or `permissionGroupId`.

### 2.5. Contract summary

| Route                          | Permission                | Answer                         |
| :----------------------------- | :------------------------ | :----------------------------- |
| `GET /account`                 | `ACCOUNT:LIST`            | page of `AccountResponseDto`   |
| `GET /account/:id`             | `ACCOUNT:VIEW`            | `AccountResponseDto`           |
| `PATCH /account/:id/status`    | `ACCOUNT:UPDATE_STATUS`   | `AccountResponseDto`           |
| `PATCH /account/:id/group`     | `ACCOUNT:ASSIGN_GROUP`    | `AccountResponseDto`           |
| `DELETE /account/:id`          | `ACCOUNT:DELETE`          | no data                        |
| `GET /group`                   | `GROUP:LIST`              | `GroupWithMemberCountDto[]`    |
| `GET /group/:id`               | `GROUP:VIEW`              | `GroupWithMemberCountDto`      |
| `POST /group`                  | `GROUP:CREATE`            | `GroupWithMemberCountDto`      |
| `PUT /group/:id`               | `GROUP:UPDATE`            | `GroupWithMemberCountDto`      |
| `DELETE /group/:id`            | `GROUP:DELETE`            | no data                        |
| `GET /permission`              | `PERMISSION:LIST`         | `PermissionResponseDto[]`      |
| `POST /permission`             | `PERMISSION:CREATE`       | `PermissionResponseDto`        |
| `PUT /permission/:id`          | `PERMISSION:UPDATE`       | `PermissionResponseDto`        |
| `DELETE /permission/:id`       | `PERMISSION:DELETE`       | `{ removedFromGroups }`        |
| `GET /permission-group`        | `PERMISSION_GROUP:LIST`   | `PermissionGroupResponseDto[]` |
| `POST /permission-group`       | `PERMISSION_GROUP:CREATE` | `PermissionGroupResponseDto`   |
| `PUT /permission-group/:id`    | `PERMISSION_GROUP:UPDATE` | `PermissionGroupResponseDto`   |
| `DELETE /permission-group/:id` | `PERMISSION_GROUP:DELETE` | no data                        |

### 2.6. Permission catalog (AC20 to AC22)

One array at the top of `src/scripts/seed.ts`: each entry is a permission group and its permissions (`code`, `name`, `description`). The seed gives all of them to `Admin`. Routes name the code as a string literal.

| Resource           | Codes                                                     | What they cover                                                                                                       |
| :----------------- | :-------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| `ACCOUNT`          | `LIST`, `VIEW`, `UPDATE_STATUS`, `ASSIGN_GROUP`, `DELETE` | one code per route                                                                                                    |
| `GROUP`            | `LIST`, `VIEW`, `CREATE`, `UPDATE`, `DELETE`              | one code per route                                                                                                    |
| `PERMISSION`       | `LIST`, `CREATE`, `UPDATE`, `DELETE`                      | one code per route                                                                                                    |
| `PERMISSION_GROUP` | `LIST`, `CREATE`, `UPDATE`, `DELETE`                      | one code per route                                                                                                    |
| `FORECAST`         | `LIST`, `CREATE`, `UPDATE`, `DELETE`                      | `CREATE`: create and import. `UPDATE`: update, status, topics and questions of the forecast                           |
| `TOPIC`            | `LIST`, `VIEW`, `CREATE`, `UPDATE`, `DELETE`              | `CREATE`: create and import. `UPDATE`: update and status                                                              |
| `QUESTION`         | `LIST`, `VIEW`, `CREATE`, `UPDATE`, `DELETE`              | `CREATE`: create and import. `UPDATE`: update, status and activating drafts                                           |
| `VOCABULARY`       | `LIST`, `VIEW`, `CREATE`, `UPDATE`, `DELETE`              | `VIEW`: a word and its questions (the second also needs `QUESTION:LIST`). `UPDATE`: update, status and question links |
| `VOICE`            | `LIST`, `CREATE`, `UPDATE`, `DELETE`                      | `UPDATE`: update, status and the default voice                                                                        |
| `CREDIT_PACKAGE`   | `LIST`, `CREATE`, `UPDATE`, `DELETE`                      | `UPDATE`: update and status                                                                                           |
| `PRICING`          | `UPDATE`                                                  | the price of an action                                                                                                |

`FORECAST`, `VOICE` and `CREDIT_PACKAGE` have no `VIEW`: learners read the forecast detail too, and the other two have no detail route. Learner routes (own attempts, mock tests, wallet, payment, voice room, notification) and public reads need no permission.

### 2.7. A database that has data (AC24)

`db:seed` wipes the collections, so it only fills a new database. When a route starts to check a new code, the code is added to the seed for new databases, and a super admin creates the permission on the screen for a database that has data. It then goes to `Admin` (AC19), whose members get it with their next token.

### 2.8. Tests

`tests/integration/account/account.test.ts` (accounts, who may manage whom), `group.test.ts` (groups) and `permission.test.ts` (permissions, permission groups, the grant to `Admin`). The `403` test of each `DELETE` and `VIEW` code is in `tests/integration/content/`. `route-inventory.txt` and the response-shape snapshot hold the routes and shapes.

## 3. Documents

[Endpoint index](../../08-integration-contracts/03-endpoint-index.md), [security and RBAC](../../03-architecture/01-security-and-rbac.md), [data dictionary](../../03-architecture/06-data-dictionary.md) and [requirements](../../01-introduction/02-requirements.md) (AC-15.7 to AC-15.11).

## 4. Error Handling and Edge Cases

| Case                                                           | Behaviour                                                                                                                                     |
| :------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| Move or lock the own account                                   | `400`; the FE does not offer it                                                                                                               |
| Lock or move a super admin                                     | `403`; the FE does not offer it                                                                                                               |
| Lock or move a member of `Admin`, or move someone into `Admin` | `403` unless super admin; the FE hides the menu and disables the group                                                                        |
| Rename `Admin` or `User`                                       | `400`; the FE makes the field read only                                                                                                       |
| Change the permissions of `Admin`                              | `400`; the FE shows the boxes ticked and disabled                                                                                             |
| Add a permission the actor lacks to a group                    | `403`; the FE disables the box                                                                                                                |
| Delete a group with members                                    | `409`; the FE disables the item and shows the count                                                                                           |
| Two admins edit the same group                                 | the last write wins (the full `permissionIds` list replaces the old one)                                                                      |
| A permission id is unknown                                     | `404`, nothing saved                                                                                                                          |
| An admin removes a permission it uses from its own group       | allowed for a custom group; it holds until its token is issued again. `Admin` cannot lose a permission, and the super admin is never affected |
| Change the code of a permission in use, or delete it           | `409`; the FE makes the code read only and disables the delete                                                                                |
| A route checks a code that has no permission in the database   | only a super admin passes; creating the permission on the screen gives it to `Admin`                                                          |
| `GET /permission` is empty                                     | the group dialog shows an empty state in the permissions area                                                                                 |

## 5. Risks

- **A new code without its permission.** Until the permission is created in a database that has data, only a super admin passes the route (2.7).
- **Mistyped code.** With no constants on the BE, a wrong code in a route makes it unreachable for everyone but the super admin. The `403` tests name each code, so a typo fails a test.
