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

- [x] 5.1. [BE] Invite link, no return after a removal (AC17, AC18)
- [x] 5.2. [FE] Room list, create, invite (AC17)
- [x] 5.3. [FE] Stage, person actions, chat with emoji, pinned question, devices (AC19 to AC22)

## 6. `feat/account-redesign` (BE, FE)

- [x] 6.1. [BE] Profile fields; change of email; refresh by id (AC23, AC24)
- [x] 6.2. [FE] Seven sections, read view and edit, change of email, top up (AC23 to AC25)

## 7. `feat/public-pages-redesign` (FE)

- [x] 7.1. Landing, sign-in pages, error pages (AC26)

## 8. Gates of Every Branch

- [x] 8.1. BE: `pnpm check`, `pnpm test`, `pnpm build`. FE: `pnpm lint`, `pnpm type-check`, `pnpm test:run`, `pnpm build`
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
- 9.24. A private room is hidden from the list, as the drawing says. Only its host sees it there, with a lock.
- 9.25. A person who was let in once may come back without the link, also after the link changed. A removed person never.
- 9.26. Only the host of a private room can invite, because only the host gets the code. In a public room everyone shares the plain address.
- 9.27. A card in the list shows the avatar of the host only: the list API does not name the other people.
- 9.28. The form for a new room is a page of its own, `/voice-rooms/new`. A guest does not see its button, as drawn.
- 9.29. A host who is alone can only end the room. With other people there, the host picks the next host or ends it.
- 9.30. Two messages were added that are not drawn: a private room opened without a link, and a room taken over by another tab or device, with a button to take it back.
- 9.31. The question on the stage keeps the button that reads it out, and a person who turned off the sound of the room keeps the small mark: both exist today and are missing in the drawing.
- 9.32. In this branch only the host can press a person. Introductions, open to everyone, and the choice of the speaker (AC19, AC22) need the fields of task 6.1 and come with task 6.2.
- 9.33. The names of the emoji are loaded from the public CDN of Emojibase when the picker opens for the first time. The emoji themselves are drawn by the device.
- 9.34. On phones a toast now appears above the bar at the bottom, on every page.
- 9.35. An introduction has at most 150 characters, as drawn. It is readable only by people let into the same room, through its own endpoint.
- 9.36. A "recent sign-in" is one of the last 15 minutes; renewing the session does not count. Setting a first password asks for it too: without this, a stolen session of a Google-only account could set a password and then pass the check of the email change.
- 9.37. The mail with the code is in Vietnamese, with the right time (3 minutes) and brand. No notice is sent to the old address.
- 9.38. The search box of the credit history is gone, as drawn. The filter "Thưởng" is not drawn and stays, because rewards are new.
- 9.39. Push can be turned off again in the account. The choice belongs to one browser. A browser that blocks messages gets a hint.
- 9.40. Notifications keep the relative time ("5 phút trước") that exists today; the drawing has dates. The menu of the bell has the same rows.
- 9.41. The payment is in the address, so it is still there after a visit to the bank app or a reload. Money that arrives after the code expired still turns the page into "đã vào tài khoản".
- 9.42. The drawing promises support for a late payment, but the product has no contact. The button shows only when `NEXT_PUBLIC_SUPPORT_URL` is set; the text says that late credits come by themselves, which the backend does.
- 9.43. The first package with a bonus is chosen at the start. The sentence on how long the credits last needs a goal and shows only for a learner who has one.
- 9.44. On phones the QR code can be sent to the bank app through the share sheet of the device ("Lưu mã, mở app ngân hàng").
- 9.45. Volume and speaker are hidden on phones, which have their own buttons. The choice of a speaker shows only where the browser supports it.
- 9.46. Between phone and desktop width the account opens with the list of sections, like on a phone. The address `?tab=set-password` is gone: the section "Mật khẩu" shows the right form.
- 9.47. The admin pages for account and notifications show the new shared views until the admin redesign.
- 9.48. The link colour `text-primary-ink` did not exist, so a few links and icons of earlier branches were black. They now use `text-primary`.
- 9.49. The landing page shows the red pin on every width instead of the drawn label "Bạn ở đây", and its text about private rooms names the invite link instead of the PIN.
- 9.50. The prices on the landing page come from the API, so a change in the admin pages shows there at once.
- 9.51. A signed-in visitor of the landing page gets a button to the path instead of the sign-up button.
- 9.52. The header links have "Bảng giá" for everybody. The footer has no links to a guide, terms or privacy page, because those pages do not exist yet. "Liên hệ" shows only with `NEXT_PUBLIC_SUPPORT_URL`.
- 9.53. The sign-in pages have no header, as drawn, so they have no theme button either. An error stands above the form instead of in a toast, and a button shows its own spinner instead of covering the page.
- 9.54. Two old faults of the sign-up page are fixed: the Google button did nothing, and an email with a plus sign broke the code page.
- 9.55. The error page shows an error code only. The technical message goes to the log.
- 9.56. When the session ends on a private page, the page asks for a new sign-in and comes back to the same address. Without a network the offline page shows instead. Both wait for the learner; nothing redirects by itself.
- 9.57. The 404 page leads a learner to the path and a guest to the landing page.
- 9.58. Unused texts of `vi.json`, two unused pictures and the store of the old full-page loading are removed.
- 9.59. Task 8.1: every check passes except the Prettier part of `pnpm check`, which reports 56 older files. Reformatting them would hide the real changes of these branches, so they stay as they are.
