# Admin Access: Tasks

> Branch `feat/admin-access` in `speprove-be` and `speprove-fe`. Requirements: [requirements.md](requirements.md). Design: [design.md](design.md).
> Do not commit unless the owner asks.

---

## 1. Backend (`speprove-be`)

- [x] 1.1. Permission catalog in `src/scripts/seed.ts`, given to `Admin`; no `*_PERMISSION` object in a module; every `hasPermission` takes a string literal, with `DELETE` and `VIEW` on the routes of design 2.6 (AC20 to AC22)
- [x] 1.2. Accounts: the list answers the avatar and the permission codes of the group; the own account cannot be moved (AC1 to AC4)
- [x] 1.3. Groups: `isSystem`, `permissionIds` and `memberCount`; a system group keeps its name; a deleted group frees its name (AC6, AC7)
- [x] 1.4. Who may manage whom: `Actor` in the group and account services (AC9 to AC11)
- [x] 1.5. Permissions and permission groups: mapped lists, create, update and delete, the lock of a permission in use, the grant to `Admin` (AC12 to AC19)
- [x] 1.6. Integration tests, `route-inventory.txt` and the response-shape snapshot (AC25)
- [x] 1.7. Documents of design section 3 (AC26)

## 2. Frontend (`speprove-fe`)

- [x] 2.1. `src/constants/permission.ts`; every gate uses the code of its own action (AC23)
- [x] 2.2. Types, schemas, calls and query hooks in `src/features/account/`
- [x] 2.3. Tài khoản screen, with the group filter and the move behind `GROUP:LIST` (AC1 to AC5, AC11)
- [x] 2.4. Nhóm quyền screen (AC6, AC7, AC8, AC9, AC10)
- [x] 2.5. Quyền hạn screen (AC12 to AC19)
- [x] 2.6. Nav: "Tài khoản", "Nhóm quyền" and "Quyền hạn"
- [x] 2.7. Schema and screen tests, and `docs/specs/admin-access/design.md`

## 3. Verification

- [ ] 3.1. Lint, type-check, format, tests and build of both repositories
- [x] 3.2. The database in use holds every permission of the seed, and `Admin` holds all of them (AC24)
- [ ] 3.3. Manual check by the owner of the acceptance criteria in the browser, after signing in again
- [ ] 3.4. Final summary mapped to the acceptance criteria, and what is left over
