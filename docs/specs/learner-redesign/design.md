# Learner Redesign: Design (Backend and Frontend)

> Implements [requirements.md](./requirements.md). Status: **Approved** (2026-12-24). Tasks: [tasks.md](./tasks.md).

---

## 1. Frontend Base

### 1.1. Routes

The learner routes move into two route groups, so the frame is mounted once and stays while the learner moves between pages. The URLs do not change.

| Group                    | Layout                               | Pages                                                                               |
| :----------------------- | :----------------------------------- | :---------------------------------------------------------------------------------- |
| `src/app/[locale]/(app)` | `AppShell`: sidebar or public header | question sets, mock test list and result, room list, top up, account, learning path |
| `(workspace)`            | full screen, own top bar             | practice, mock test room, voice room                                                |
| `(home)`, `(auth)`       | public header                        | landing, sign-in and the other account pages                                        |

The `(app)` layout reads the session cookie on the server (AC3). These pages are therefore rendered per request; the landing page stays static.

### 1.2. Tokens

`src/app/globals.css` holds the palette of the designs: `primary` (emerald), `mint`, `sun`, `rose`, `band-high/mid/low`, `coin`, `pin` and the colours of the road. `text-primary` and `border-primary` use a lighter green in the dark theme, because the button green is too dark for text there.

### 1.3. Shared Components

| Component                                                           | Use                                                                  |
| :------------------------------------------------------------------ | :------------------------------------------------------------------- |
| `layout/app-shell`, `learner-sidebar`, `bottom-nav`, `account-menu` | The frame (AC1, AC2). The pages are listed once, in `learner-nav.ts` |
| `shared/credit`                                                     | AC6                                                                  |
| `shared/band-score`                                                 | AC5                                                                  |
| `ui/tabs`, variant `segmented`                                      | AC7                                                                  |
| `shared/user-avatar`                                                | Picture or initials, was repeated in seven files                     |
| `shared/result-message`                                             | Centred message of a result, an error or an empty page (AC7)         |
| `shared/audio-player`, `shared/recorder`, `shared/sound-check`      | AC8, AC16                                                            |
| `shared/workspace-bar`                                              | Top bar of the full screens (AC4)                                    |

Texts of the new screens are written in the component, as in the admin and account screens; the product has one locale.

## 2. Backend

| Area         | Change                                                                                                                                                                                                                      |
| :----------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `practice`   | Practice summary per question for the caller (AC11): count of scored practice answers and best band, read in one aggregation for the questions of the page. Notes of a mock test question (AC15)                            |
| `voice-room` | `inviteCode` replaces the PIN (AC17): random, 128 bits, visible to the host only, compared by hash; a new code ends the old one. `removedUserIds` stops a return (AC18), `memberIds` lets people come back without the link |
| `account`    | `bio`, `occupation`, `interests` (AC23)                                                                                                                                                                                     |
| `auth`       | Change of email (AC24). `refresh` finds the account by the id of the token instead of its email, because the token still holds the old address                                                                              |

### 2.1. Practice Summary

`GET /attempt/practice-summary?forecastId` answers the counts and best bands of a whole set for the caller (AC11). It is an endpoint of `practice`, not a field of the lists of `content`: `practice` already depends on `content`, so the other direction would close a cycle, and the lists stay the same for guests and learners. The page joins the two by `questionId` and by the id of the topic or cue card. One request serves the whole page, also the filter "Only questions not practiced".

### 2.2. Notes of a Cue Card

`PUT /mock-test/:id/note` keeps the note on the item of the test (`items[].note`, up to 2000 characters), only for a Part 2 item of an open test of the caller. `current-question` gives it back after a reload and the details of the test give it to the result page. The page saves shortly after the last key and once more before the answer is sent.

### 2.3. Private Rooms and Removed People

The code is stored as it is, because the host must be able to copy the link again; it opens one room for a few hours. `joinRoom` checks in this order: removed, invited, full. Everyone who joins is kept in `memberIds`, so a dropped connection, a new link or a room that turns private does not lock out the people inside. A removal also ends the socket events of that person, and the webhook of LiveKit removes them again when they come back with an old token. The lobby hears nothing about a private room but its id.

The details of the other areas are added here with their delivery.

## 3. Deliveries

Stacked branches, each usable alone: `feat/learner-shell`, then (after the two branches of the learning path) `feat/practice-redesign`, `feat/mock-test-redesign`, `feat/voice-room-redesign`, `feat/account-redesign`, `feat/public-pages-redesign`.
