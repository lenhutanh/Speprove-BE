# Learner Redesign: Requirements (Backend and Frontend)

> Repositories: `speprove-fe` (**[FE]**, most of the work) and `speprove-be` (**[BE]**).
> Status: **Approved** by the owner on 2026-12-24, together with the screen designs (light and dark, desktop and phone, guest and learner). The admin screens are redesigned later, in their own spec.

---

## 1. Goal

A signed-in learner works in an application of their own, not on the marketing site: a sidebar on desktop, a bottom bar on phones, one look for scores, credits, players, recorders and messages. Guests can still read the public content and see what the product does.

## 2. User Stories

- **US1.** As a learner, I want to reach my path, practice, mock tests and rooms from one place, so that I do not search for them.
- **US2.** As a learner, I want to see which questions I have practiced and my best band, so that I choose another one or try again.
- **US3.** As a learner, I want to invite a friend to a private room with a link, so that nobody types a PIN.
- **US4.** As a learner, I want to change my email and to present myself to other learners.
- **US5.** As a guest, I want to read the question sets before I create an account.

## 3. Acceptance Criteria

### 3.1. Frame

- **AC1.** [FE] A signed-in learner gets a sidebar (from 768 px) with the pages, the credits with "Top up", and an account row at its bottom edge. Below 768 px there is a top bar (credits, notifications, account) and a bottom bar with the main pages. A guest gets the public header and, on phones, a bottom bar.
- **AC2.** [FE] The account menu holds Account, Dark theme, Sign out, and "Admin pages" for an account with an admin permission. A guest finds the theme button in the header.
- **AC3.** [FE] The frame is chosen on the server from the session cookie, so a page does not jump when the profile arrives.
- **AC4.** [FE] Practice, the mock test room and a voice room fill the screen and have their own top bar with a way out, without the sidebar.

### 3.2. Common Look

- **AC5.** [FE] A band is always a bold coloured number without a background: green from 6.0, amber from 5.0, red below 5.0. Only its size changes.
- **AC6.** [FE] A credit amount is a number with a coin; screen readers read "credits".
- **AC7.** [FE] Two to four sections are equal tabs without dragging; more sections are a list. Loading, empty, error and result messages are centred and offer one next step.
- **AC8.** [FE] One audio player, one recorder and one microphone and speaker test serve every screen.
- **AC9.** [FE] Every screen works in light and dark, at 390 px, with a keyboard and a screen reader; targets are at least 44 px on learner screens.

### 3.3. Practice

- **AC10.** [FE] `/forecast` lists the sets by quarter; a set shows Part 1 topics and cue cards with their questions, a search and "Only questions not practiced".
- **AC11.** [BE] A signed-in learner gets, for the topics and questions of a set, the number of their scored practice answers and the best band. A guest gets neither.
- **AC12.** [FE] A practiced question shows "Best 5.5" and a pale "Practice again"; one not practiced shows "Practice".
- **AC13.** [FE] Playing back an answer lights and enlarges the word being heard. The vocabulary is laid out like a dictionary: word, level, type, IPA, meaning, example.
- **AC14.** [FE] An entry of the leaderboard opens the player, the four scores and the transcript.
- **AC15.** [BE] [FE] The notes of a Part 2 answer in a mock test are saved while the learner types, on the server, and are shown again after a reload and in the result.

### 3.4. Mock Test

- **AC16.** [FE] Before the test, the learner checks the speaker and the microphone in one place. The result shows the overall band, four plain cards for the criteria, then the answers by part.

### 3.5. Voice Rooms

- **AC17.** [BE] [FE] A private room has an invite link instead of a PIN. The host sees the link, and can make a new one, which ends the old one. A person with a valid link joins without typing anything. A private room is not in the list, except for its host, who sees it with a lock.
- **AC18.** [BE] A person removed by the host cannot come back to that room.
- **AC19.** [FE] Pressing a person on the stage opens what can be done with them: mute, make host, remove (host), see their introduction (everyone). No extra "more" button.
- **AC20.** [FE] The chat shows avatars, groups messages of one person and has an emoji picker that uses the emoji of the device.
- **AC21.** [FE] The host pins and unpins a question, chosen by part like the question sets, with its vocabulary.
- **AC22.** [FE] The room uses the microphone and speaker chosen in the settings.

### 3.6. Account

- **AC23.** [BE] [FE] The profile has an introduction, an occupation and up to three interests, which other learners see in a room. It opens as a read view with "Edit".
- **AC24.** [BE] [FE] The email can be changed in two steps: the password (or a recent sign-in for a Google-only account) and a code sent to the new address. The session stays valid.
- **AC25.** [FE] The account has seven sections: profile, credit history, mock test history, notifications, voice, microphone and speaker, password.

### 3.7. Public Pages

- **AC26.** [FE] The landing page presents the path, scoring, question sets, mock tests, rooms and prices. Sign-in, sign-up, code, password and error pages share one centred layout.

## 4. Out of Scope

- The admin redesign, a native mobile app, new payment methods.
- Moving the text to other languages: the product has one locale (`vi`).
