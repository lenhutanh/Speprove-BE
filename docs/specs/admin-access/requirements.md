# Admin Access: Requirements (Backend)

> Repository: `speprove-be`. The screens of this feature are the separate spec `speprove-fe/docs/specs/admin-access/`, which depends only on the contract of this one.
> Status: **Implemented on `feat/admin-access`; waiting for the owner's manual check ([tasks.md](tasks.md))**.

---

## 1. Goal

Let an authorized admin manage who can do what, from three screens: accounts (list, lock, unlock, move to another group), groups (create, change and delete groups with their permissions) and permissions (create, change and delete permissions and the permission groups that hold them).

## 2. Context

2.1. Accounts belong to one group, and a group holds permissions. The routes of `/account`, `/group`, `/permission` and `/permission-group` are guarded by the codes `ACCOUNT:*`, `GROUP:*`, `PERMISSION:*` and `PERMISSION_GROUP:*`, which the seed gives to the `Admin` group.

2.2. A super admin (`isSuperAdmin`) passes every permission check, and no one can lock, move or delete a super admin. Locking or moving an account revokes its sessions and disconnects its sockets.

2.3. What makes these screens risky, and the rule that answers it:

- An admin can cut off its own access by moving or locking itself (AC2, AC4).
- The sign-up finds the group `User` by its name, and the rules on admins find `Admin` by its name (AC6).
- A permission that a route checks opens that route; without it, only a super admin passes (AC15).
- An admin that can edit groups could give itself or others more than it holds (AC10, AC11).
- Permissions travel in the access token, so a change reaches a member only at its next token (AC8).

## 3. User Stories

- As an admin, I want to see every account with its group and status, so that I know who has access.
- As an admin, I want to lock an account, unlock it, or move it to another group, so that I can control access without the database.
- As an admin, I want to create a group and choose its permissions, so that a new kind of staff gets only what it needs.
- As an admin, I want to create a permission from the screen, so that the web app can gate a new button without a change of the seed.
- As an admin, I want that I cannot cut off my own access by mistake.

## 4. Acceptance Criteria

### 4.1. Accounts

- **AC1.** `GET /account` (`ACCOUNT:LIST`) is paginated, searched by email and name, filtered by `status` and `groupId`, newest first. Each row has `id`, `email`, `fullName`, `avatarUrl`, `status`, `group` (with its permission codes), `isSuperAdmin`, `balance` and `createdAt`. `GET /account/:id` (`ACCOUNT:VIEW`) answers the same fields for one account, or `404`.
- **AC2.** WHEN an admin changes the group of **its own** account THEN `400` and nothing changes. A super admin account (`403`), an unknown account (`404`) and an unknown group (`404`) are refused.
- **AC3.** The accounts screen offers lock, unlock and move, and no delete (D7). `DELETE /account/:id` refuses the own account (`400`) and a super admin (`403`).
- **AC4.** Lock and unlock refuse the own account (`400`) and every super admin account (`403`).
- **AC5.** The accounts screen shows the group filter and offers the move only to an admin that holds `GROUP:LIST`, because both need the list of groups.

### 4.2. Groups

- **AC6.** A system group (`Admin`, `User`) cannot be renamed or deleted; its description can change, and so can the permissions of `User`. Any other group can be created, renamed, changed and, when it has no account, deleted. A name is unique (`409`), and the name of a deleted group is free again.
- **AC7.** `GET /group` and `GET /group/:id` answer each group as `{ id, name, description, isSystem, permissionIds, permissions, memberCount }`, where `permissions` holds the codes and `permissionIds` the ids that a screen sends back. `memberCount` is the number of accounts in the group.
- **AC8.** WHEN the permissions of a group change THEN the members get them when their token is next issued (D4). The screen and the docs say so; no session is revoked.

### 4.3. Who may manage whom (D8)

- **AC9.** WHEN a request changes the permissions of the `Admin` group THEN `400` and nothing changes. `Admin` always holds every permission: the seed gives it all of them, and a permission created on the screen is added to it (AC19).
- **AC10.** WHEN an admin who is not a super admin adds a permission to a group (create or update) THEN every added permission must be one that admin holds, else `403` and nothing changes. A permission the group already had can stay. A super admin is not limited.
- **AC11.** WHEN an admin who is not a super admin changes the group or the status of an account, or deletes it, THEN the account must not belong to the `Admin` group, and, for a move, the new group must hold only permissions that admin holds; else `403` and nothing changes. So only a super admin adds or removes an admin.

### 4.4. Permissions and permission groups (D9)

- **AC12.** `GET /permission` (`PERMISSION:LIST`) answers `{ id, code, name, description, inUse, groupCount, group: { id, name } }`, with no admin account ids and no database fields. It feeds the permission cards of the group dialog.
- **AC13.** A permission is **in use** when a route of the running program checks its code. The program knows this from its own routes, so nothing is stored. Every permission is answered with `inUse` and with `groupCount`, the number of groups that hold it. It makes no difference whether the seed or an admin created the permission.
- **AC14.** `GET /permission-group` (`PERMISSION_GROUP:LIST`) answers each permission group as `{ id, name, permissions }`, where `permissions` is a list of `{ id, code, name, description, inUse, groupCount }`, so one call fills the whole screen. `POST` (`CREATE`), `PUT /:id` (`UPDATE`, the name) and `DELETE /:id` (`DELETE`) manage them. A name is unique (`409`).
- **AC15.** WHEN a request changes the code of a permission in use, or deletes it, THEN `409` and nothing changes; its name, description and permission group can change. The code of a permission that is not in use can change, and every group that holds the permission keeps it. Only a super admin can change it to a code that a route checks (`403`), because the groups gain access to that route.
- **AC16.** WHEN a permission group that still holds a permission is deleted THEN `409`; its permissions are moved or deleted first.
- **AC17.** `POST /permission` (`PERMISSION:CREATE`) creates a permission from `{ code, name, description, permissionGroupId }`. The code is upper case `RESOURCE:ACTION` (letters, digits and `_`, one `:`). The code and the name are unique (`409`). `PUT /permission/:id` (`UPDATE`) changes any of these fields, the code within AC15.
- **AC18.** WHEN a permission is deleted (`PERMISSION:DELETE`) THEN it is removed from every group that holds it, in one transaction. The confirm says how many groups hold it, and the answer says how many lost it.
- **AC19.** WHEN a permission is created THEN it is added to the `Admin` group in the same transaction, and to no other group. Its admins hold it from their next token and can then give it to other groups (AC10). A permission that is not in use has no effect on the API; on the web app it can gate a button. The screen says so.

### 4.5. Permission catalog

- **AC20.** The permissions that a new database starts with (code, name, description, permission group) are listed once, in `src/scripts/seed.ts`. No module exports a permission definition, and a route names its code as a string literal (D5).
- **AC21.** A different kind of action has its own permission and similar actions share one (D6). The catalog is in design 2.6: a delete checks `DELETE`, the detail of a topic, a question and a word checks `VIEW`, and status changes, links and the default voice stay under `UPDATE`, imports under `CREATE`.
- **AC22.** The seed lists only codes that a route checks.
- **AC23.** On the web app the gates (menu, page guard, row menu, buttons) use the code of their own action, taken from `src/constants/permission.ts`.
- **AC24.** A database that already has data gets a new permission from the "Quyền hạn" screen, never from `db:seed`, which wipes the database.

### 4.6. Quality

- **AC25.** Each route answers `401` without a token and `403` without its permission. Integration tests cover the behaviour of the API and component tests cover the screens.
- **AC26.** The endpoint index, the security doc, the data dictionary and the requirements document describe the result.

## 5. Out of Scope

- Creating an account for someone (an admin account is a user moved to the `Admin` group), resetting a password, and editing the profile of another account.
- Changing the balance of an account (only the wallet changes it).
- A "last admin" rule: the super admin passes every check, so the system cannot lock itself out.
- Roles per resource, audit screens, and a history of who changed what.
- Revoking the sessions of every member of a group when its permissions change (D4).

## 6. Decisions

- **D1. One spec for accounts, groups and permissions.** The screen that moves an account needs the list of groups, and the screen that edits a group needs the list of permissions.
- **D2. `Admin` is locked, `User` is not.** `Admin` always holds every permission, so no admin can remove the permission that lets the group edit groups. The name of both system groups is fixed and neither can be deleted. The permissions of `User` are editable.
- **D3. `Admin` receives a new permission when it is created.** Its permissions cannot be edited (D2), so this is the only way its admins can hold it and pass it on. The cost: every admin has it, without a choice.
- **D4. No session is revoked when a group changes its permissions.** Revoking the sessions of `User` would sign every learner out. The cost is a delay of at most the life of an access token before a removed permission stops working.
- **D5. Permissions are data, not constants of the modules.** The seed saves the owner from typing the first ones. A permission is checked in one or two routes, so a constant adds a name to learn and no safety; the web app keeps one file because a mistyped code there hides a button without any error.
- **D6. A permission per kind of action, not per route.** List, view, create (with import), update (with status, link, default) and delete are the actions.
- **D7. No delete of an account on the screen.** A lock does the same for the person (signed out at once, cannot sign in) and can be undone; a delete keeps the email taken, does not revoke the sessions and cannot be undone from the screen.
- **D8. An admin manages only what is below it.** As in Slack or GitHub, the owner (super admin) manages the admins, and an admin cannot touch an admin or the owner. A group has no rank, so the rule is by permissions. Two members of a custom group can still lock each other; accepted for the size of the team.
- **D9. A permission is locked by its use, not by its origin.** Deleting a code that a route checks would take that route away from everyone but the super admin, so it is refused while the route exists. When the program stops checking a code, the permission is unlocked by itself: an admin renames it to the new code or deletes it on the screen, and the database is never edited by hand.
- **D10. A deleted group, permission group or permission leaves the database.** There is no hidden or draft state: to stop using a permission, an admin unticks it in the groups. Nothing refers to a deleted row (a group with accounts, a permission group with permissions and a permission in use cannot be deleted), and its unique name or code can be used again.
