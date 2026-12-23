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
- [x] 3.2. [FE] Question sets, set page, search and filter (AC10, AC12). `test`: `set-list-view.test.tsx`, `set-view.test.tsx`
- [x] 3.3. [FE] Player, recorder, practice screen, vocabulary, my answers, leaderboard (AC8, AC12 to AC14). `test`: `audio-player.test.tsx`, `question-practice.test.tsx`
- [x] 3.4. [FE] Answer detail (AC13). `test`: `answer-page.test.tsx`, `answer-marks.test.ts`

## 4. `feat/mock-test-redesign` (BE, FE)

- [x] 4.1. [BE] Notes of a Part 2 question (AC15). `test`: `mock-test-flow.test.ts`
- [x] 4.2. [FE] List, speaker and microphone check, room, result (AC8, AC15, AC16)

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
- 9.6. A set is titled by its quarter ("Quý 3, 2026"). The name, picture and description that administrators enter are no longer shown to learners. All sets are on one page, newest first, without the filters by year.
- 9.7. The pages of a topic, a cue card and a category redirect to the set page, which holds the choice, the search and the filters in its address.
- 9.8. A scored answer has its own page, `/forecast/:set/practice/:question/answer/:attempt`. It compares with the scored answer just before it, also outside the learning path. The diary and the mock test result show the same parts in place.
- 9.9. The bottom of the practice page shows one thing at a time. After sending, the learner stays on the question and sees the three steps, then the band and the way to the result.
- 9.10. The learner can stop a recording before 10 seconds; it is then not sent and nothing is charged. Before, the stop button was locked.
- 9.11. Missing credits are told before the recording when the balance is known, and again if the server refuses.
- 9.12. Only answers from band 6.0 can be put on the leaderboard, because it lists bands 6 to 8. The backend still accepts any answer.
- 9.13. The AI assistant tab, which was switched off, is removed from the code.
- 9.14. A vocabulary task of the learning path shows the button to finish it in place of the recorder.
- 9.15. The check of the speaker and the microphone is shown again after a reload. It also gives the browser the press it needs before it plays a sound.
- 9.16. The full test is chosen first on the page that starts a mock test; there is no dialog between that page and the room.
- 9.17. An answer under 10 seconds can be stopped in the room. It is not sent, and the learner is told why and speaks again.
- 9.18. When the voice of the examiner cannot be played, the room says so with a button to listen; it never records for a question that was not heard. A cue card goes on, because its text is on the screen.
- 9.19. Without network the room waits and sends the answer by itself. There is no button to connect again.
- 9.20. The note of a cue card can only be read while the learner speaks.
- 9.21. The room has no dialog for a short balance: the test is paid when it is created.
- 9.22. The result no longer shows the name of the examiner's voice. An answer opens in the dialog that the diary uses.
- 9.23. The list of microphones starts with "Micro mặc định", which follows the computer.
