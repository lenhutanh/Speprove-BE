# Audio Quality Gate: Tasks

> Status: ready for implementation. Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Branch `feat/audio-quality-gate` in both `speprove-analyzer` (`[AN]`) and `speprove-be` (`[BE]`).
> Rules: follow repo conventions (no comments/docstrings in `src` and `tests` of `[AN]`, no code comments in `src` or tests of `[BE]`; bounds from `*_LIMITS` / `SETTINGS_LIMITS`; shared `ERROR_CODES`; never read `.env`).
> `[FE]` is `speprove-fe` and waits for owner approval of the file list in design section 10.

## Group 1. `[AN]` Dependencies, settings, error codes, model artifact (AC11, AC12, AC13, AC15)

- [x] 1. `[AN]` Add stable `onnxruntime` and `numpy` to `pyproject.toml`, run `uv lock`, and verify `pip-audit` reports zero known vulnerabilities.
- [x] 2. `[AN]` Download `silero_vad.onnx` from upstream `snakers4/silero-vad` (MIT verified), record its SHA-256 checksum, inspect its exact ONNX input/output tensor names, and place the model artifact for image build and local tests.
- [x] 3. `[AN]` Add `AUD_001` (`422`, unreadable/invalid audio) and `AUD_002` (`422`, audio exceeds max duration) to `src/analyzer/core/errors/error_codes.py`. (AC12, AC13)
- [x] 4. `[AN]` Add `MAX_AUDIO_DURATION_SECONDS`, `DECODER_TIMEOUT_SECONDS`, `ONNX_INTRA_OP_THREADS`, and `VAD_MODEL_PATH` with min/max bounds to `src/analyzer/config/settings_limits.py`, `src/analyzer/config/settings.py`, and `.env*.example`. Add `src/analyzer/config/vad_limits.py` (`SAMPLE_RATE`, `WINDOW_SAMPLES`, `SPEECH_THRESHOLD`). (AC13, AC15)

## Group 2. `[AN]` Shared audio ingestion & bounded decoder (AC12, AC13, AC14)

- [x] 5. `[AN]` Implement `src/analyzer/audio/audio_type.py`: magic-byte sniffing for RIFF/WAVE, Ogg, ID3/MPEG frame sync, `ftyp` (mp4/m4a), and EBML (webm); never trust `Content-Type`. Reject empty/unknown payloads with `AUD_001`. (AC12)
- [x] 6. `[AN]` Implement `src/analyzer/audio/stream_reader.py`: read `request.stream()` through the ASGI `BodyLimitMiddleware` receive wrapper so auth runs before reading any bytes and oversized payloads fail with `413`. (AC16)
- [x] 7. `[AN]` Implement `src/analyzer/audio/audio_decoder.py`: decode via `asyncio.create_subprocess_exec` (`ffmpeg`, no shell, `-nostdin -hide_banner -loglevel error -protocol_whitelist pipe -i pipe:0 -vn -sn -dn -ac 1 -ar 16000 -f s16le pipe:1`, empty env, no disk files), enforce `DECODER_TIMEOUT_SECONDS` and decoded byte cap `MAX_AUDIO_DURATION_SECONDS * 16000 * 2`, always `proc.kill()` + `await proc.wait()` on timeout/cancellation, map empty/non-zero exit to `AUD_001` and cap breach to `AUD_002`, log truncated `stderr` at `warning` without audio bytes. (AC12, AC13, AC14)
- [x] 8. `[AN]` Unit tests for `audio_type.py` and `audio_decoder.py`: real short files (WAV, MP3, OGG, WebM, MP4), wrong extension with valid bytes, right extension with garbage bytes, empty input, hanging decoder killed at timeout, output cap stopping a decoded bomb, no shell / exact arg list. (AC12, AC13, AC14)

## Group 3. `[AN]` VAD model, `/v1/vad` route, readiness, image & checks (AC11 to AC17)

- [x] 9. `[AN]` Implement `src/analyzer/vad/model.py`: load `silero_vad.onnx` once with `intra_op_num_threads = ONNX_INTRA_OP_THREADS` and `inter_op_num_threads = 1`, run warmup dummy inference, compute `speechSeconds` and `totalSeconds` over 512-sample (32 ms) windows with per-request state. (AC11, AC15)
- [x] 10. `[AN]` Implement `src/analyzer/vad/service.py`: orchestrate type sniff -> bounded decode -> `anyio.to_thread.run_sync` inference with concurrency limiter -> return `{ speechSeconds, totalSeconds, durationMs }`, log metrics and decoder exit status without audio bytes. (AC11, AC14)
- [x] 11. `[AN]` Implement `src/analyzer/routes/v1/vad.py` (`POST /v1/vad` with `Depends(require_scope("vad"))` and `request: Request`) and wire router + `VadModel` lifespan startup + `ReadinessRegistry` `model` check in `src/analyzer/main.py`. (AC11, AC15, AC16)
- [x] 12. `[AN]` Update `Dockerfile` to install `ffmpeg` (`--no-install-recommends`, clean apt lists) and copy + SHA-256 verify `silero_vad.onnx`; extend `tests/container/test_container_config.py`. (AC14)
- [x] 13. `[AN]` Integration tests for `POST /v1/vad`, `/ready` before/after model load and with missing model, missing `vad` scope (`403`), oversized body (`413`), and token contract test accepting the exact ES256 `at+jwt` shape signed by `[BE]`. Run `make check` and `make image`. (AC11 to AC17)

## Group 4. `[BE]` Assessment provider port, ES256 signer, HTTP adapter & gate service (AC1 to AC10, AC17)

- [x] 14. `[BE]` Add `AUDIO_GATE_ENABLED` and `ANALYZER_*` (`ANALYZER_URL`, `ANALYZER_JWT_PRIVATE_KEY`, `ANALYZER_JWT_KEY_ID`, `ANALYZER_JWT_ISSUER`, `ANALYZER_JWT_AUDIENCE`) to `src/config/env.config.ts` (Zod, required when `AUDIO_GATE_ENABLED=true`) and `.env.example`. Add `AUDIO_GATE_LIMITS` to `src/modules/assessment/assessment.constants.ts`. (AC9)
- [x] 15. `[BE]` Create `src/modules/assessment/ports/audio-analysis.provider.interface.ts` (`IAudioAnalysisProvider`, `SpeechMeasure`, `AudioUnreadableError`).
- [x] 16. `[BE]` Implement `src/modules/assessment/adapters/audio-analysis/analyzer-token.signer.ts` (ES256, `header: { typ: 'at+jwt' }`, `keyid`, `issuer`, `audience`, `jwtid`, `expiresIn: 60`, `{ scope: 'vad' }`) + unit test verifying exact header and claims. (AC17)
- [x] 17. `[BE]` Implement `src/modules/assessment/adapters/audio-analysis/analyzer-audio-analysis.provider.ts`: stream audio from signed S3/R2 URL into `POST ${ANALYZER_URL}/v1/vad` (`duplex: 'half'`, bounded buffer fallback when length unknown), wrapped in `ResilienceClient` passing `signal` to both download and upload, mapping by `errorCode` (`AUD_001` -> `AudioUnreadableError`; `AUD_002` and all system/auth/network errors -> throw ordinary error for fail-open). (AC3, AC6, AC12, AC13)
- [x] 18. `[BE]` Implement `src/modules/assessment/audio-quality-gate.service.ts` (compare `speechSeconds` against `AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS`, fail-open on errors with `warn` log + `gateBypassed: true`, log numbers and no audio, short-circuit `PASS` when `AUDIO_GATE_ENABLED=false`), register in `assessment.di.ts`, and export via `src/modules/assessment/public.ts`. (AC1, AC2, AC3, AC6, AC7, AC8, AC9)

## Group 5. `[BE]` Practice integration & tests (AC1 to AC10)

- [x] 19. `[BE]` Add `BUS_004` (`NO_SPEECH_DETECTED`, `400`) and `BUS_005` (`UNREADABLE_AUDIO`, `400`) to `src/core/errors/error.constants.ts`. (AC2, AC3)
- [x] 20. `[BE]` Wire `AudioQualityGateService.check` into `AttemptService.submit` after `Idempotency-Key` check, `fileService.getAudioForOwner`, and target resolution, and before `transactionRunner.run`. Reject with `BUS_004` / `BUS_005` before charging or calling `advanceMockTest`. (AC1 to AC5)
- [x] 21. `[BE]` Unit and integration tests covering speech pass, silence/noise reject (`BUS_004`), unreadable reject (`BUS_005`), mock test retry without advance/re-charge, `Idempotency-Key` behavior, fail-open with `gateBypassed: true`, borderline pass, no audio in logs, and `AUDIO_GATE_LIMITS` usage. Run `pnpm check`, `pnpm deps`, and `pnpm test`. (AC1 to AC10)

## Group 6. `[AN][BE]` Living documentation updates

- [x] 22. `[AN]` Update `docs/08-integration-contracts/01-api-conventions.md` (`POST /v1/vad`, `AUD_001`, `AUD_002`), `docs/09-operations/01-configuration-reference.md`, and `docs/03-architecture/01-security.md` (bounded child-process audio decoder controls).
- [x] 23. `[BE]` Update `docs/08-integration-contracts/02-error-codes.md` (`BUS_004`, `BUS_005`), `03-endpoint-index.md`, `09-operations/01-configuration-reference.md`, `04-business-logic/01-ai-scoring.md`, `01-introduction/02-requirements.md`, and `docs/layout-and-index.md` per `docs/docs-update-guidelines.md`.

## Group 7. `[FE]` Front end (waits for owner approval of file list)

- [x] 24. `[FE]` Update `src/messages/vi.json`, `src/messages/vi.d.json.ts`, and `src/features/practice/` submit error handling for `BUS_004` and `BUS_005` once approved.
