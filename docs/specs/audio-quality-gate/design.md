# Audio quality gate: design

Implements [requirements.md](./requirements.md) (AC1 to AC17). Covers `speprove-be` (module `assessment`: port, adapter, token signer, gate service; module `practice`: the call in `AttemptService.submit`) and `speprove-analyzer` (`POST /v1/vad`, decoder, model, readiness). The front end file list is in section 10.

## 1. Overview

Before `AttemptService.submit` charges credits, advances a mock test or creates an `Attempt`, it asks `AudioQualityGateService` (exported by `assessment/public.ts`) to check the audio. The service uses a provider interface whose adapter signs a short-lived ES256 token and sends the audio to `speprove-analyzer` (`POST /v1/vad`). The analyzer decodes the audio in a bounded child process, runs Silero VAD with `onnxruntime`, and returns numbers only (`speechSeconds`, `totalSeconds`, `durationMs`). It decides nothing.

The **rule** lives in the BE: `AudioQualityGateService` compares `speechSeconds` with `AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS` and answers `PASS` or `REJECT`. `practice` turns a `REJECT` into `BUS_004` or `BUS_005` before any money moves. If the analyzer cannot answer, the service answers `PASS` and records that it was bypassed (fail open).

Naming: the route is named for the measurement (`vad`), not for a verdict, and its scope has the same name. A route called `qc` (the early draft in `scoring-pipeline-v2`) would be a verdict and would pull SNR and clipping back into the first ticket; those belong to a later `speech-features` route.

## 2. Decisions

| # | Question | Status | Decision |
| :--- | :--- | :--- | :--- |
| 1 | Where does Silero run? | Decided | `speprove-analyzer`, called over internal HTTP. |
| 9 | Which BE module? | Decided | `assessment` (stage S1; holds the audio-provider adapters; `practice` already depends on it, never the reverse). |
| 10 | Error codes | Decided | `BUS_004` `NO_SPEECH_DETECTED` and `BUS_005` `UNREADABLE_AUDIO`, status `400`; analyzer codes `AUD_001`, `AUD_002`; the BE maps by `errorCode`. |
| 2 | Formats | Decided | Decode all `SPEAKING_AUDIO` formats with one bounded `ffmpeg` path. |
| 3 | Mock test refusal | Decided | Refuse before `advanceMockTest`; the learner records again, no second charge. |
| 4 | Gate failure | Decided | Fail open, counted and logged. |
| 5 | Licence | Decided | Verified upstream `snakers4/silero-vad` `LICENSE`: MIT License. |
| 6 | Threshold | Decided | `MIN_SPEECH_SECONDS = 0.5`, tuned on recordings. |
| 7 | Branch | Decided | Built on `feat/audio-quality-gate` (after `refactor/practice-assessment` merge). |
| 8 | Audio too long | Decided | Fail open (`AUD_002` logged as `bypassed`). |

All decisions above are confirmed and reflected in [tasks.md](./tasks.md).

## 3. Contract: `speprove-be` to `speprove-analyzer`

### 3.1. Request

- `POST /v1/vad`
- `Authorization: Bearer <jwt>`: header `alg: ES256`, `typ: at+jwt`, `kid`; claims `iss` and `aud` (equal to the analyzer `JWT_ISSUER` and `JWT_AUDIENCE`), `iat`, `exp` (`iat + 60`), `jti` (a new UUID), `scope: vad`.
- `X-Request-Id`: the request id of the BE request context.
- `Content-Type: application/octet-stream`; the analyzer ignores it and reads the type from the content.
- Body: the raw audio, at most `MAX_BODY_BYTES` (15 MB, the `SPEAKING_AUDIO` limit).

### 3.2. Responses

`200`:

```json
{ "speechSeconds": 4.16, "totalSeconds": 6.4, "durationMs": 38 }
```

Errors use the analyzer error body (`success`, `message`, `errorCode`, `requestId`). The adapter maps by `errorCode`, never by the status alone:

| Analyzer answer | The adapter returns | Why |
| :--- | :--- | :--- |
| `200` | the numbers | |
| `AUD_001` (`422`) | `UNREADABLE_AUDIO` | the audio cannot be read |
| `AUD_002` (`422`) | pass through, bypassed (decision #8) | the gate cannot judge it |
| `REQ_001`, `REQ_003` (`413`), `AUTH_003`, `AUTH_007`, `PERM_001`, `SYS_001`, `SYS_004` (`503`, with or without `Retry-After`), a network error, a timeout, an open circuit, an answer that is not the documented shape | bypassed | a problem of the BE, the deployment or the analyzer, not of the learner's audio. `REQ_003` and `REQ_001` cannot happen with a valid call and are logged at `error`. |

### 3.3. Analyzer codes

Added to the registry of the analyzer, in a new group `AUD_`:

| Code | Status | Meaning |
| :--- | :--- | :--- |
| `AUD_001` | 422 | the audio is empty, corrupt, of a type that is not accepted, or cannot be decoded |
| `AUD_002` | 422 | the decoded audio is longer than `MAX_AUDIO_DURATION_SECONDS` |

## 4. `speprove-analyzer` side

New files (the scaffold layout, one package per concern):

```text
src/analyzer/
├── routes/v1/
│   ├── __init__.py                  # v1 router aggregation
│   └── vad.py                       # POST /v1/vad, dependency require_scope("vad")
├── audio/                           # shared across VAD and future analysis routes
│   ├── audio_type.py                # magic bytes of the accepted types
│   ├── audio_decoder.py             # bounded ffmpeg subprocess -> 16 kHz mono PCM
│   └── stream_reader.py             # bounded request.stream() reader
├── vad/                             # VAD capability (future features sit alongside it)
│   ├── model.py                     # onnxruntime session, loaded once, thread-capped, warmup
│   └── service.py                   # sniff -> decode -> run_sync(model) -> VadResult
├── config/vad_limits.py             # VAD_LIMITS: window, sample_rate, threshold, bounds
models/silero_vad.onnx               # vendored, checked by SHA-256 at build (not in git if too large)
```

1. **Auth and limits:** the route declares `Depends(require_scope("vad"))` and takes `request: Request`; the auth dependency runs before the stream is read (scaffold 4.1). The body limit, the concurrency limit and the timeout of the scaffold apply as they are.
2. **Reading the audio:** the handler reads the limited stream into memory (at most `MAX_BODY_BYTES`).
3. **Type check (AC12):** the first bytes are compared with the magic bytes of RIFF/WAVE, Ogg, ID3 or MPEG frame sync, `ftyp` (mp4/m4a) and EBML (webm). `Content-Type` is never read. An empty body or an unknown type is `AUD_001`.
4. **Decoder (AC14):** one path for every format, `ffmpeg` started with `asyncio.create_subprocess_exec` (no shell), arguments `-nostdin -hide_banner -loglevel error -protocol_whitelist pipe -i pipe:0 -vn -sn -dn -ac 1 -ar 16000 -f s16le pipe:1`, the audio on `stdin`, the PCM read from `stdout` with a cap of `MAX_AUDIO_DURATION_SECONDS * 16000 * 2` bytes, a hard timeout `DECODER_TIMEOUT_SECONDS` (below the request timeout) after which the process is killed and reaped, an empty environment, no file on disk. A non-zero exit or an empty output is `AUD_001`; reaching the cap is `AUD_002`. `stderr` goes to the log at `warning` with the request id, truncated, never the audio.
5. **Model (AC15):** `vad/model.py` loads the ONNX file once in the lifespan with `intra_op_num_threads = ONNX_INTRA_OP_THREADS` (default `1`) and `inter_op_num_threads = 1`, runs one dummy inference, then registers the `model` check in `ReadinessRegistry`; `/ready` is `200` only after that. The file path is the setting `VAD_MODEL_PATH`.
6. **Measure:** the PCM is cut in windows of 512 samples (32 ms); the model gives a probability per window with the state carried between windows; `speechSeconds` is the number of windows at or above `VAD_LIMITS.SPEECH_THRESHOLD` times 0.032; `totalSeconds` is the decoded length. The inference runs in `anyio.to_thread.run_sync` with a capacity limiter of the concurrency setting, so the event loop keeps answering `/health` and `/ready`. Each request has its own model state; the ONNX session is shared.
7. **Settings added** (in `SETTINGS_LIMITS`, min and max): `MAX_AUDIO_DURATION_SECONDS` (default 180, 1 to 600), `DECODER_TIMEOUT_SECONDS` (default 10, 1 to 60), `ONNX_INTRA_OP_THREADS` (default 1, 1 to 8), `VAD_MODEL_PATH`.
8. **Image changes:** `ffmpeg` is installed in the runtime stage from the Debian repository of the base image (`--no-install-recommends`, apt lists removed), so its fixes arrive with the base image rebuild under the policy 6.1 of the scaffold; `OMP_NUM_THREADS=1` is set in the runtime `ENV`; the model file is copied in at build and its SHA-256 is verified; the dependencies added are `onnxruntime` and `numpy`, **not** the `silero-vad` package (it pulls `torch`, which is large and heavy for this disk). The compose file already enables `init: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, and bounded `tmpfs` (`/tmp:size=64m,noexec,nosuid,nodev`) so finished `ffmpeg` children are reaped and container privileges stay minimal.
9. **Logs (AC14):** `speechSeconds`, `totalSeconds`, `durationMs`, decoder exit status; never audio or its bytes.

## 5. `speprove-be` side

All new BE code follows the layer rules of `docs/07-development-guides/02-layers-and-modules.md`.

```text
src/modules/assessment/
├── ports/audio-analysis.provider.interface.ts       # IAudioAnalysisProvider
├── adapters/audio-analysis/
│   ├── analyzer-audio-analysis.provider.ts          # HTTP adapter, maps analyzer answers
│   └── analyzer-token.signer.ts                     # ES256 signer (jsonwebtoken)
├── audio-quality-gate.service.ts                    # applies AUDIO_GATE_LIMITS, fail open
└── public.ts                                        # exports the service and its types
src/modules/practice/attempt/attempt.service.ts      # calls the gate in submit
```

1. **Port** `IAudioAnalysisProvider`: `measureSpeech(input: { audioUrl: string; fileId: string; requestId?: string }): Promise<SpeechMeasure>`; it throws a typed `AudioUnreadableError` for `AUD_001`, and any other failure is an ordinary error. The next analyzer routes add methods here.
2. **Adapter:** gets the audio from the signed URL and sends it to `POST ${ANALYZER_URL}/v1/vad` **as a stream** (the body of the download is the body of the upload, `duplex: 'half'`), so 15 MB never sits in the BE memory; if the storage answers without a length, it falls back to a buffer bounded by the `SPEAKING_AUDIO` maximum. It uses `ResilienceClient` (`core/resilience`) with the timeout, the circuit breaker and a bulkhead from `AUDIO_GATE_LIMITS`. The bulkhead (`MAX_CONCURRENT_CALLS`, 3) is lower than the analyzer limit (4), so the BE queues locally before the analyzer refuses.
3. **Signer:** `jwt.sign` of `jsonwebtoken` with `algorithm: 'ES256'`, `keyid`, `issuer`, `audience`, `jwtid` (a new UUID), `expiresIn: 60`, `header: { typ: 'at+jwt' }`, payload `{ scope: 'vad' }`. Whether `options.header.typ` replaces the default `JWT` is checked in the first task of this part, with a test (AC17).
4. **Service** `AudioQualityGateService.check(input)`: calls the provider; `speechSeconds < AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS` gives `REJECT` with `NO_SPEECH`; `AudioUnreadableError` gives `REJECT` with `UNREADABLE_AUDIO`; any other failure gives `PASS` with `bypassed: true`, a `warn` log with `fileId` and the cause, and `gateBypassed: true` (AC6). It logs the numbers and the decision (AC8). When `AUDIO_GATE_ENABLED` is `false` it returns `PASS` without a call.
5. **`AttemptService.submit`:** the call goes after the `Idempotency-Key` check, `fileService.getAudioForOwner`, `resolveMockTarget` and `resolvePracticeTarget`, and before `transactionRunner.run` (AC1 to AC5). On `REJECT` it throws `new AppError(ERROR_CODES.NO_SPEECH_DETECTED)` or `ERROR_CODES.UNREADABLE_AUDIO`. For a mock test the refusal happens before `advanceMockTest`.
6. **Error codes:** `BUS_004` `NO_SPEECH_DETECTED` and `BUS_005` `UNREADABLE_AUDIO` added to `error.constants.ts` (status `400`) and to `02-error-codes.md`.
7. **Limits:** `AUDIO_GATE_LIMITS` in `assessment.constants.ts`: `MIN_SPEECH_SECONDS` 0.5, `REQUEST_TIMEOUT_MS` 5000 (to be measured), `MAX_CONCURRENT_CALLS` 3, and the circuit breaker numbers.

## 6. Configuration added

**`speprove-be`** (`env.config.ts`, validated with Zod, and `.env.example`; all the `ANALYZER_*` variables are required when `AUDIO_GATE_ENABLED` is `true`):

| Variable | Notes |
| :--- | :--- |
| `AUDIO_GATE_ENABLED` | `true` or `false`; default `true` in production |
| `ANALYZER_URL` | base URL of the analyzer on the private network |
| `ANALYZER_JWT_PRIVATE_KEY` | EC P-256 private key (PEM); a secret, never logged |
| `ANALYZER_JWT_KEY_ID` | the `kid` that is a key of the analyzer `JWT_PUBLIC_KEYS` |
| `ANALYZER_JWT_ISSUER` | equals the analyzer `JWT_ISSUER` |
| `ANALYZER_JWT_AUDIENCE` | equals the analyzer `JWT_AUDIENCE` |

**`speprove-analyzer`:** `MAX_AUDIO_DURATION_SECONDS`, `DECODER_TIMEOUT_SECONDS`, `ONNX_INTRA_OP_THREADS`, `VAD_MODEL_PATH` (section 4.7); the scaffold settings stay.

## 7. Data flow

```mermaid
sequenceDiagram
    participant FE
    participant P as practice AttemptService
    participant G as assessment AudioQualityGateService
    participant A as analyzer adapter
    participant AN as speprove-analyzer
    FE->>P: POST /attempt
    P->>P: idempotency, file owner, target
    P->>G: check(audioUrl, fileId)
    G->>A: measureSpeech
    A->>AN: POST /v1/vad (ES256 token, audio stream)
    AN->>AN: auth, type sniff, ffmpeg, VAD
    AN-->>A: speechSeconds, totalSeconds
    A-->>G: numbers (or AUD_001, or a failure)
    G-->>P: PASS or REJECT or PASS bypassed
    P-->>FE: 400 BUS_004 or BUS_005 on REJECT
    P->>P: on PASS, charge, create attempt, enqueue
```

## 8. Error handling and edge cases

| Case | Result |
| :--- | :--- |
| Silence, noise, only breath | `REJECT` `NO_SPEECH`, `400` `BUS_004` |
| Corrupt, zero length, wrong type | `AUD_001`, `REJECT` `UNREADABLE_AUDIO`, `400` `BUS_005` |
| Analyzer down, timeout, open circuit, `401`, `403`, `5xx`, `503` overloaded | `PASS`, `bypassed`, `warn` log, `gateBypassed: true` |
| Many bypasses | The log field `gateBypassed` is counted by the operator; a rising rate means the analyzer is overloaded or down. |
| Audio longer than the limit | `AUD_002`, bypassed (decision #8) |
| Same `Idempotency-Key` after a refusal | The gate runs again (nothing was recorded) |
| Learner retries a refused mock-test answer | Allowed; no second charge |
| `AUDIO_GATE_ENABLED=false` | Gate skipped, no call |
| Model file missing or corrupt | The analyzer does not become ready; the BE bypasses; `/ready` shows `model` down |
| Clock skew between the hosts | The analyzer refuses the token (`AUTH_003`); the BE bypasses and logs; fix with time sync |

## 9. Tests

| AC | Test |
| :--- | :--- |
| 1, 2, 3, 4, 5, 7 | Integration tests on `AttemptService.submit` with a fake `IAudioAnalysisProvider` (speech, silence, noise, unreadable); for the mock test: no advance and no charge; for the idempotency key: the gate is not called when the attempt exists |
| 6 | The fake provider throws a timeout, an open circuit, `401`, `503`, a malformed answer: the answer is accepted and `gateBypassed` is logged |
| 8, 9 | A unit test of the service logs the numbers and no audio; the limits come from the constant |
| 10 | `pnpm check` and `pnpm deps`; a test that no log line contains the audio |
| 11 to 13, 16 | Analyzer tests with real short files (WAV, MP3, OGG, WebM, MP4), a silent file, a noise file, an empty file, a file with a wrong extension and a valid body, a file with the right extension and a wrong body, a file above the duration; scope and size cases |
| 14 | A test that the decoder is called with the argument list above and without a shell; a test that a hanging decoder is killed at the timeout; a test that the output cap stops a decoded bomb; the container test that the image has `ffmpeg` and runs as the non-root user |
| 15 | `/ready` is `503` before the model is loaded and `200` after; a missing model file keeps it `503` |
| 17 | BE test of the signer output (header and claims); analyzer test that accepts a token of that shape built by the test helper |

## 10. Front end (needs your approval of the file list first)

The client branches on `errorCode` `BUS_004` and `BUS_005` and shows the text of each. Files to update once approved: `src/messages/vi.json` and `src/messages/vi.d.json.ts` (the two texts), and `src/features/practice/` (the submit error handler in the practice bottom bar and the mock test room, so the learner can record again). The api-config, api-requests, queries and types chain is not changed: `POST /attempt` has the same shape, only two new error codes.

## 11. Documents to update with the code

- `speprove-be`: `docs/08-integration-contracts/02-error-codes.md` (`BUS_004`, `BUS_005`), `03-endpoint-index.md` (the two new answers of `POST /attempt`), `09-operations/01-configuration-reference.md` (section 6), `04-business-logic/01-ai-scoring.md` (stage S1), `01-introduction/02-requirements.md` (the story and its criteria), the module notes of `assessment`.
- `speprove-analyzer`: `08-integration-contracts/01-api-conventions.md` (`POST /v1/vad`, `AUD_001`, `AUD_002`, the meaning of `vad`, `Retry-After` tells overload from a timeout), `09-operations/01-configuration-reference.md` (section 4.7), `03-architecture/01-security.md` (the new attack surface: a child process that parses untrusted audio, with its controls), `layout-and-index.md`.
- `scoring-pipeline-v2/design.md`: the S1 box now names `POST /v1/vad`; SNR and duration checks moved to `speech-features`.

## 12. Risks

1. **The audio parser is the largest attack surface of the analyzer.** The mitigations are the bounded child process (no shell, no network, timeout, output cap), the non-root and read-only container, and patching `ffmpeg` through the base image rebuild. The security page records it.
2. **`onnxruntime` for Python 3.14.** Verified on 2026-12-19: `onnxruntime` and `numpy` both publish `cp314` `manylinux_2_28_x86_64` wheels on PyPI (exact versions pinned in `uv.lock`), so the analyzer stays on Python 3.14.
3. **The model file.** The ONNX input and output names differ between Silero releases; the loader reads them from the file and a test with a known speech file guards a wrong version. The licence is read first (question 5).
4. **Image size and the build disk.** `ffmpeg` and `onnxruntime` add size; the development disk is small, so the image build may run only in CI and this is stated in the result.
5. **Fail open hides an outage.** The counted `gateBypassed` log, the bulkhead lower than the analyzer limit, and the analyzer `/ready` make it visible; an alert is for `ci-cd-staging`.
6. **Latency on `POST /attempt`.** One more hop (download, upload, decode, inference) inside the request; the 5 s timeout is a guess until measured on real recordings.
7. **Node `fetch` with a stream body** needs `duplex: 'half'` and a known length; this is verified in the adapter task, with the buffered fallback.

## 13. Facts to check while building (not checked yet)

- Checked (2026-12-19): `snakers4/silero-vad` upstream `LICENSE` is MIT; `onnxruntime` and `numpy` publish `cp314` `manylinux_2_28_x86_64` wheels (exact versions pinned in `uv.lock` after `pip-audit`).
- Still to check while building: the current model file and its input/output names, `ffmpeg` flags (`-protocol_whitelist pipe`) and Debian base image version, `jsonwebtoken` 9 `options.header.typ` with ES256 PEM, and Node `fetch` streaming upload with `duplex: 'half'`.
