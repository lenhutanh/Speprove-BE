# Voice List Filter: Requirements

> Repository: `speprove-be`. Branch: `feat/voice-list-filter`, from `main`.
> Frontend: `speprove-fe/docs/specs/admin-voice/` (AC4, AC5) uses this contract.
> Status: **Approved** 2026-12-17 (the owner approved the brief in chat).

---

## 1. Goal

Let the admin voice list be searched and filtered on the server, by name or voice code, by accent (`locale`) and by `gender`, with the same list framework the other lists use.

## 2. Context

2.1. `GET /voice/all` (`VOICE:LIST`) answers every voice of the catalog (`pagination: 'none'`, cap 100) and takes no query.

2.2. `defineList` already declares `searchable` and `filters` for any list. `BaseRepository.list` applies them through `listFilter`, but `BaseRepository.listAll` (the lists with no pagination) takes no query, so a catalog list cannot be searched or filtered.

2.3. `listAll` has four callers: `PermissionService`, `CreditPackageService` and `VoiceService` (three calls).

## 3. Acceptance Criteria

- **AC1.** WHEN `GET /voice/all` carries `search` THEN it answers the voices whose `name` or `voiceCode` contains the text, ignoring case, taking the text literally (a `.` is not a wildcard). A blank `search` filters nothing.
- **AC2.** WHEN it carries `locale` THEN it answers the voices of that accent; WHEN it carries `gender` (`FEMALE` or `MALE`) THEN it answers the voices of that gender. The three parameters combine with AND.
- **AC3.** WHEN `gender` is not `FEMALE` or `MALE`, or `locale` is longer than `VOICE_LIMITS.LOCALE_MAX` THEN the answer is `422`. A key the list does not declare is dropped.
- **AC4.** WHEN no parameter is sent THEN the answer is what it is today: every voice, ordered by name.
- **AC5.** The learner lists (`GET /voice`, `GET /voice/default`) and `GET /voice/engine-voices` do not change; the voice list is still capped at 100.
- **AC6.** `BaseRepository.listAll` takes the query of the list as `list` does, applies its search and filters in one place (`listFilter`), and refuses a key that is not a filter of the list. Its existing callers behave as before.
- **AC7.** The endpoint index and the API conventions describe the new parameters. `pnpm test`, `pnpm build` and `pnpm check` show no new failure.

## 4. Out of Scope

4.1. Sorting, paging or a `status` filter of the admin voice list.

4.2. Any change to the TTS module, the engine voice list or the voice model.

4.3. Filtering the lists of other modules that use `listAll` (permissions, credit packages).
