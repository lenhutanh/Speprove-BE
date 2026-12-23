# Profile fields: requirements

Status: implemented on `feat/profile-fields` (2026-12-23).
Repos: BE (`speprove-be`, module `account`) and FE (`speprove-fe`, `features/account`).

## 1. Goal

The profile page holds only an avatar and a name. Add three optional fields a learner may fill in: phone number, target band and exam date. They are stored on the account and edited on the profile page.

## 2. User stories

2.1. As a learner, I want to save my phone number so that the platform can reach me later (for example for support).
2.2. As a learner, I want to save my target band so that my goal is visible on my profile.
2.3. As a learner, I want to save my exam date so that I see how much time I have left.

## 3. Acceptance criteria

BE (`PUT /account/update-profile`, `GET /account/me`):

- AC1. WHEN `GET /account/me` is called THEN the response carries `phone`, `targetBand` and `examDate`, each `null` when never set.
- AC2. WHEN `update-profile` receives a valid `phone` THEN it is saved. A phone is 8 to 15 digits, with an optional leading `+`; spaces are trimmed. WHEN it is invalid THEN `422`.
- AC3. WHEN `update-profile` receives `targetBand` THEN it must be a number from 4 to 9 in steps of 0.5, otherwise `422`.
- AC4. WHEN `update-profile` receives `examDate` THEN it must be an ISO date (`YYYY-MM-DD`) that is today or later (Vietnam time), otherwise `422`.
- AC5. WHEN a field is sent as `null` THEN it is cleared. WHEN a field is not sent THEN it is unchanged.
- AC6. The three fields never appear in the admin account list filters, and are returned to the owner only through `/account/me` and the admin account list DTO unchanged (same `AccountResponseDto`).

FE (profile tab):

- AC7. WHEN the profile page opens THEN it shows inputs for phone, target band (select, 4.0 to 9.0) and exam date (date picker), filled with the saved values.
- AC8. WHEN the user saves THEN only changed fields are sent, and the success toast and cache refresh work as for the name today.
- AC9. WHEN a value is invalid THEN the field shows the message and nothing is sent.
- AC10. WHEN an exam date is set THEN the page shows the days left ("Còn N ngày"), and nothing when the date has passed.

## 4. Out of scope

- Verifying the phone number (no SMS or OTP).
- Using target band or exam date in exam picking, scoring or notifications.
- Changing the email (it stays read-only).
- Login method, current level.
- Admin editing of these fields.

## 5. Decisions

- Phone accepts international format (8–15 digits, optional leading `+`, spaces stripped).
- Exam date rejects past dates (`< today` in Vietnam time) on update.
- Profile tab shows the countdown badge (`Còn N ngày`, or `Thi hôm nay` on exam day) and hides it when the date has passed; admin account page hides the IELTS goal section (`showStudyGoal={false}`).
