# Audio quality gate: requirements

Ticket `feat/audio-quality-gate` (backlog row 21, first of the scoring pipeline specs). Stage S1 of [scoring-pipeline-v2](../scoring-pipeline-v2/design.md), decision D6. Scope: `speprove-be` (the gate in the `assessment` module, its adapter to `speprove-analyzer`, the integration in `practice`) and the `POST /v1/vad` route in `speprove-analyzer` (built on `chore/scaffold`). The FE change is listed at the end and waits for approval.

## 1. Goal

Reject an answer that certainly cannot be scored (no speech, unreadable file) before the learner is charged and before any provider is called, using Silero VAD. This closes technical debt 3.7: today such a file is charged, sent to Groq and Azure, fails, and is refunded, and each repeat costs provider calls.

## 2. User stories

- As a learner, I want a silent or broken recording to be refused at once, with the reason, so that I can record again and I am not charged.
- As the owner, I want files that cannot be scored to stop before the provider calls, so that they cost nothing.
- As a developer, I want the analyzer behind a provider interface in `assessment`, so that `practice` knows nothing of the transport and the next analysis stages (speech features, pronunciation) reuse the same adapter.
- As an operator, I want a gate that never blocks learners when the analyzer is down, and a log that shows how often it was bypassed, so that I can see when it stops protecting.

## 3. Acceptance criteria

Criteria AC1 to AC10 are the behaviour in `speprove-be`; AC11 to AC17 are the behaviour of `speprove-analyzer` and of the contract between the two.

| # | WHEN | THEN |
| :--- | :--- | :--- |
| AC1 | A practice answer is submitted and the audio has speech of at least the minimum length | The gate passes, the learner is charged and the attempt is created `PENDING` as today. |
| AC2 | The audio has less speech than the minimum (silence, noise, only breath) | `POST /attempt` fails with `400` and `errorCode` `BUS_004` (`NO_SPEECH_DETECTED`). No attempt is created, nothing is charged, no job is queued. |
| AC3 | The audio cannot be read (corrupt, zero length, undecodable) | The same refusal with `errorCode` `BUS_005` (`UNREADABLE_AUDIO`). |
| AC4 | The answer belongs to a mock test and the gate refuses it | The mock test does not advance, no answer is recorded, the learner can answer the same question again. The test price was paid at its start and is not charged again. |
| AC5 | The same `Idempotency-Key` is sent again | An existing attempt is returned as today, before the gate runs. A refused answer left no record, so the retry runs the gate again. |
| AC6 | The gate itself breaks (analyzer down, timeout, open circuit, `401`, `403`, `5xx`, an answer the adapter cannot read) | The answer is accepted (fail open). The failure is logged at `warn` with the file id and the cause, counted in a log field that can be filtered (`gateBypassed: true`), and never shown as a learner error. |
| AC7 | The audio is borderline (very little speech but above the minimum) | The answer is accepted. It is not refused and not flagged in this ticket (see out of scope). |
| AC8 | The gate decides | It records the measured numbers in the log (speech seconds, total seconds, decision, reason, time taken) and no audio bytes. |
| AC9 | The limits are read | They come from one `AUDIO_GATE_LIMITS` constant, not from literals in the service. |
| AC10 | `pnpm check`, `pnpm deps`, the tests run | They pass. The gate is covered with a short speech file, a silent file, a noise file and a broken file. |
| AC11 | `speprove-be` calls `POST /v1/vad` with a valid token (scope `vad`) and audio in any format of `SPEAKING_AUDIO` | `200` with `speechSeconds`, `totalSeconds` and `durationMs`. The analyzer returns numbers and no decision. |
| AC12 | The body is empty, corrupt or cannot be decoded, or its real type (read from the content, never from `Content-Type`) is not an accepted audio type | `422` with the analyzer code `AUD_001`, and the `errorCode`, not the status, is what the BE adapter maps to `BUS_005`. |
| AC13 | The decoded audio is longer than `MAX_AUDIO_DURATION_SECONDS` | `422` with the analyzer code `AUD_002` (the BE side of this case is open question 8). |
| AC14 | The analyzer decodes an audio | The decoder runs as a child process with no shell, no network protocol, a hard timeout and a cap on the size of its output; no audio is written to disk; nothing of the audio is logged. |
| AC15 | The analyzer has not finished loading the model, or is shutting down | `GET /ready` answers `503` with the `model` check down; it answers `200` only after the model is loaded and one inference has run. |
| AC16 | The token lacks the scope `vad`, or the audio is above `MAX_BODY_BYTES` | `403` and `413` as in the scaffold, and the audio is not decoded. |
| AC17 | `speprove-be` signs a token for the analyzer | The token has the header `alg: ES256`, `typ: at+jwt`, `kid`, and the claims `iss`, `aud`, `iat`, `exp` (60 s after `iat`), `jti` and `scope: vad` that the analyzer requires; a test in the BE checks the shape, and a test in the analyzer accepts a token of that shape. |

## 4. Out of scope

- Flagging borderline audio ("estimated" band), SNR and clipping checks: they need data to tune and belong to `speech-features`, a route of the same analyzer.
- The content gate S3 (language, word count) after ASR.
- A rate limit on `POST /attempt` (debt 3.7, separate ticket).
- Speech features and GOP pronunciation in `speprove-analyzer` (separate tickets).
- Any change to scoring stages ASR, AZURE, JUDGE.
- TLS or mTLS between the BE and the analyzer, and the deploy network: ticket `ci-cd-staging`.

## 5. Facts that shape the decisions

- `SPEAKING_AUDIO` accepts webm, mp3, mp4/m4a, ogg and wav (`file.constants.ts`); the browser recorder sends WAV, 16 kHz, mono. The BE has no ffmpeg and no ONNX runtime today.
- `AttemptService.submit` already reads the file through `fileService.getAudioForOwner` (a signed URL) before the transaction, so the gate has a natural place right after it.
- A mock test is charged once in `MockTestService` when it starts; an answer is only recorded in `submit`.
- Silero VAD takes 16 kHz audio in 512-sample (32 ms) chunks and the model is about 2 MB. Sources: the PyPI page of `silero-vad` and the model mirrors found on 2026-12-18.
- The popular Node wrapper `@ricky0123/vad-node` is no longer supported (its maintainer's notice), so the model runs in the analyzer, in Python.
- `scoring-pipeline-v2` calls this gate stage S1 of the scoring pipeline, and `assessment` already holds the adapters of the other audio providers (`adapters/stt`, `adapters/speech-assessment`, `adapters/audio-url`) and the `ports/` folder; `practice` already imports `AssessmentService` through `assessment/public.ts` and `assessment` imports nothing from `practice`.
- BE conventions: a business refusal answers `400` (as `BUS_003` `INSUFFICIENT_BALANCE`); `422` is for request validation; the client branches on `errorCode`, not on `message` (`api-conventions` 2.3.1).
- The analyzer error body has the fields of the BE error body, and the analyzer scope per route is the name of the route (`/v1/vad` and scope `vad`).

## 6. Open questions

Decided (2026-12-18):

1. **Where does Silero run?** In `speprove-analyzer` (Python), called by the BE with a signed ES256 token.
9. **Which BE module owns the gate?** `assessment`: provider interface in `ports/`, adapter in `adapters/audio-analysis/`, a service that applies the limits, all exported through `assessment/public.ts`; `practice` calls the service and turns a refusal into the error. The adapter is shared by the next analyzer routes.
10. **Error codes.** Two codes in the `BUS_` group, `BUS_004` and `BUS_005`, status `400`, one per reason, because the client branches on `errorCode` and shows a different text for each reason. The analyzer has its own domain codes `AUD_001` and `AUD_002`, and the BE maps by `errorCode`.

Recommended, waiting for your confirmation:

2. **Formats.** Decode all `SPEAKING_AUDIO` formats in the analyzer with a bounded `ffmpeg` (one decoding path); the alternative is WAV only, other formats pass unchecked.
3. **Mock test (AC4).** Refuse the answer and let the learner record again; the alternative is to accept it and score it zero.
4. **When the gate breaks (AC6).** Fail open; the alternative is fail closed.
5. **Licence.** The model is listed as MIT on most mirrors, but the upstream README badge reads CC BY-NC 4.0. The upstream LICENSE file is read before the model goes into an image, as the first task.
6. **Minimum speech.** Refuse when the detected speech is under 0.5 s in total (no segment counts as 0); the final value is tuned on your own recordings.
7. **Branch.** This work needs the code of `refactor/practice-assessment`, which is pushed but not merged. Branch `feat/audio-quality-gate` from it (the PR targets that branch until it merges), or wait for the merge.

New:

8. **Audio longer than the limit (AC13).** The learner records at most about how long? Refuse it with `BUS_005`-like text, or fail open and let the existing scoring pipeline apply its own limits. I recommend fail open until the real maximum length of an answer is known, because refusing a long but good answer is worse than a wasted provider call.

## 7. Front end (needs your approval of the file list first)

On the refusal the learner sees the reason and is not charged. The client branches on `errorCode` `BUS_004` and `BUS_005`. Expected files: the error texts in `src/messages/vi.json` and `vi.d.json.ts`, and the submit error handling in `src/features/practice/` (practice bottom bar and mock test room). I will list the exact files after the design is approved.
