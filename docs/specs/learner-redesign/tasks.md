# Learner Redesign: Tasks

> Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Status: **Step 4: Implementation**, approved 2026-12-24 as one run without stops. Local commits; the owner pushes.

---

## 1. `feat/learner-shell` (FE)

- [x] 1.1. Route groups `(app)` and `(workspace)` (AC3, AC4)
- [x] 1.2. Tokens, button and tab variants (AC5, AC7)
- [x] 1.3. Credit, band score, avatar, result message (AC5 to AC7)
- [x] 1.4. Sidebar, bottom bar, account menu, public header (AC1, AC2)

## 2. `feat/learning-path-core`, `feat/learning-path-milestones`

See [learning-path/tasks.md](../learning-path/tasks.md).

## 3. `feat/practice-redesign` (BE, FE)

- [x] 3.1. [BE] Practice summary of the caller on topics and questions (AC11). `test`: `tests/integration/practice/practice-summary.test.ts`
- [ ] 3.2. [FE] Question sets, set page, search and filter (AC10, AC12)
- [ ] 3.3. [FE] Player, recorder, practice screen, vocabulary, my answers, leaderboard (AC8, AC12 to AC14)
- [ ] 3.4. [FE] Answer detail (AC13)

## 4. `feat/mock-test-redesign` (BE, FE)

- [ ] 4.1. [BE] Notes of a Part 2 question (AC15)
- [ ] 4.2. [FE] List, speaker and microphone check, room, result (AC8, AC15, AC16)

## 5. `feat/voice-room-redesign` (BE, FE)

- [ ] 5.1. [BE] Invite link, no return after a removal (AC17, AC18)
- [ ] 5.2. [FE] Room list, create, invite (AC17)
- [ ] 5.3. [FE] Stage, person actions, chat with emoji, pinned question, devices (AC19 to AC22)

## 6. `feat/account-redesign` (BE, FE)

- [ ] 6.1. [BE] Profile fields; change of email; refresh by id (AC23, AC24)
- [ ] 6.2. [FE] Seven sections, read view and edit, change of email, top up (AC23 to AC25)

## 7. `feat/public-pages-redesign` (FE)

- [ ] 7.1. Landing, sign-in pages, error pages (AC26)

## 8. Gates of Every Branch

- [ ] 8.1. BE: `pnpm check`, `pnpm test`, `pnpm build`. FE: `pnpm lint`, `pnpm type-check`, `pnpm test:run`, `pnpm build`
- [ ] 8.2. `manual`, by the owner: every screen in light and dark, desktop and phone

## 9. Decisions Made During the Run

Listed here for the owner to confirm.

- 9.1. The pages of the learner frame are rendered per request instead of being static, because the server must know whether the visitor is signed in. The landing and sign-in pages stay static.
- 9.2. The theme menu of a learner has two values, light and dark. "Follow the system" stays for guests and administrators.
- 9.3. New screens hold their Vietnamese text in the component, as the admin and account screens do, instead of `vi.json`.
- 9.4. The admin pages take the new colours too, because they share the palette. Their layout does not change.
- 9.5. The Geist font was declared but never applied; it is now, with Vietnamese letters.
