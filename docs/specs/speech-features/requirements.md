# Speech Features: Requirements

Ticket `feat/speech-features` (backlog row 21, second scoring-v2 spec after `feat/audio-quality-gate`). Implements Stage 3 (`FEATURES`) of [scoring-pipeline-v2](../scoring-pipeline-v2/design.md). Scope: `speprove-analyzer` (`POST /v1/speech-features`) and `speprove-be` (`assessment` module: ASR confidence aggregation & hallucination guard, analyzer client method, temporal fluency computation in `features/`, `FEATURES` pipeline stage, and persistence in `AttemptAnalysis.features`).

## 1. Goal

Measure objective physical acoustic, prosodic, ASR quality, and temporal fluency evidence that text-only LLMs cannot observe from transcripts, with zero additional paid external API calls, and store the versioned feature record in `AttemptAnalysis.features` without changing the current `JUDGE` prompt or scoring output yet.

## 2. User Stories

- As the system owner, I want every scored attempt to persist scientifically grounded acoustic, prosodic, ASR-quality, and temporal fluency measurements at zero external API cost, so that `feat/evidence-based-scoring` can consume and A/B-test them against the v1 baseline.
- As a developer, I want `speprove-analyzer` to return raw summary measurements only and `speprove-be` to own all thresholds and quality flags, matching the `audio-quality-gate` boundary, and all BE feature code grouped cleanly under `src/modules/assessment/features/`.
- As an operator, I want `ASR` and `FEATURES` to fail closed through `StageRunner` with atomic refunds on unrecoverable faults, so that incomplete or corrupted attempts never waste downstream LLM calls and learners are automatically refunded with the exact failed stage recorded.

## 3. Acceptance Criteria

Criteria AC1 to AC9 cover `speprove-be`; AC10 to AC16 cover `speprove-analyzer` and the BE–analyzer contract.

| # | WHEN | THEN |
| :--- | :--- | :--- |
| AC1 | `AsrStage` receives Groq Whisper `verbose_json` segments | It computes and stores duration-weighted `avgLogprob` (and `confidence` in `[0, 1]`) and `maxCompressionRatio` on `AttemptAnalysis.asr` without adding any extra API call. If `maxCompressionRatio` exceeds `SPEECH_FEATURE_LIMITS.MAX_ASR_COMPRESSION_RATIO` (`2.4`), `AsrStage` fails the attempt at stage `ASR` (no `AZURE`/`FEATURES`/`JUDGE` calls, refunded via `RefundService`). |
| AC2 | `StageRunner` runs a scorable attempt (with words) | Stage `FEATURES` runs after `AZURE` and before `JUDGE`, records stage timing/status in `AttemptAnalysis.stages`, and persists a versioned feature object (`featureVersion: 'v1'`) to `AttemptAnalysis.features` and `versions.features`. |
| AC3 | `StageRunner` runs an attempt with no letters/digits in `asr.cleanText` | `FEATURES` is marked `SKIPPED` alongside `AZURE` and `JUDGE`, with no call to `speprove-analyzer`. |
| AC4 | `FeaturesStage` calls `speprove-analyzer` (`POST /v1/speech-features`) and it succeeds with usable speech (`speechSeconds > 0`) | `AttemptAnalysis.features.audio` and `AttemptAnalysis.features.prosody` store all returned measurements (`speechSeconds`, `totalSeconds`, `speechRatio`, `snrDb`, `clippingRatio`, `voicedRatio`, `f0MeanHz`, `f0SdSemitones`, `f0RangeSemitones`, `intensitySdDb`, `intensityRangeDb`). |
| AC5 | `speprove-analyzer` fails during `FEATURES` (timeout, `5xx`, network error, open circuit, `401`/`403`, `AUD_001`/`AUD_002`, malformed payload) or returns `speechSeconds <= 0` | `FeaturesStage` fails closed through `StageRunner`: transient errors (`PROVIDER_TIMEOUT`, `PROVIDER_UNAVAILABLE`, `PROVIDER_RATE_LIMITED`) retry once (up to `STAGE_MAX_TRIES = 2` total runs); persistent or non-retryable errors (`PROVIDER_REJECTED`, `PROVIDER_AUTH_OR_QUOTA`, open circuit, `speechSeconds <= 0`) stop before `JUDGE` (no LLM call), record `failure = { stage: 'FEATURES', code, message, at }`, mark `Attempt` `FAILED`, and refund credits atomically via `RefundService`. |
| AC6 | `SpeechFeaturesService` computes temporal fluency metrics on BE (`features/fluency-metrics.util.ts`) | It computes WPM and syllable-based `syllableSpeechRate` / `syllableArticulationRate` (syllables/second via CMUdict lookup + fallback), standard two-tier pauses (`pauseCount` `>= 0.25 s`, `longPauseCount` `>= 1.0 s`), `pauseRatePerMin`, `meanPauseDurationSec`, `maxPauseDurationSec`, `totalPauseDurationSec`, `pauseRatio`, and `meanLengthOfRunWords` / `meanLengthOfRunSyllables` split on all pauses `>= 0.25 s` (Bosker et al., 2013). |
| AC7 | BE derives quality flags | All thresholds come from `SPEECH_FEATURE_LIMITS` and `SPEECH_QUALITY_FLAG` (`as const` in `features/speech-features.constants.ts`). Soft warning flags (`LOW_SNR`, `CLIPPED`, `SHORT_SPEECH`, `LOW_ASR_CONFIDENCE`) are computed solely on BE from measured numbers. |
| AC8 | `JudgeStage` and `AssessmentService.getResult` run in this ticket | Existing v1 `computeFluencyMetrics` shape, prompt text, LLM response schema, band calculation, and public API responses remain unchanged (backward-compatible). |
| AC9 | `pnpm check`, `pnpm deps`, and unit/integration tests run on `speprove-be` | All pass, covering deterministic formulas, fail-closed retry/refund behavior at `FEATURES` and `ASR`, stage ordering/skipping, clean `features/` module boundaries, and no audio bytes in logs. |
| AC10 | `speprove-be` calls `POST /v1/speech-features` with a valid ES256 `at+jwt` token (scope `speech-features`) and audio in any accepted `SPEAKING_AUDIO` format | Returns `200` with the measured audio quality and gender-independent Praat prosody numbers (`speechSeconds`, `totalSeconds`, `speechRatio`, `snrDb`, `clippingRatio`, `voicedRatio`, `f0MeanHz`, `f0SdSemitones`, `f0RangeSemitones`, `intensitySdDb`, `intensityRangeDb`, `durationMs`) and makes no pass/fail or quality-flag decisions. |
| AC11 | Audio has no voiced frames (e.g. silence or pure unvoiced noise) | `voicedRatio` is `0.0`, F0 fields (`f0MeanHz`, `f0SdSemitones`, `f0RangeSemitones`) are `null`, and the route still returns `200` without crashing or returning `NaN`/`Infinity`. |
| AC12 | Audio has no silence frames or no speech frames for SNR estimation | `snrDb` is `null` (never `NaN`, `Infinity`, or `-Infinity`) and the route returns `200`. |
| AC13 | Body is empty, unknown magic bytes, corrupt, undecodable (`AUD_001`), or exceeds `MAX_AUDIO_DURATION_SECONDS` (`AUD_002`) | Returns `422` with `AUD_001` or `AUD_002` using the same bounded `ffmpeg` decoder as `/v1/vad`. |
| AC14 | Token lacks scope `speech-features`, or payload exceeds `MAX_BODY_BYTES` | Returns `403` (`PERM_001`) or `413` (`REQ_003`) before decoding audio. |
| AC15 | `POST /v1/speech-features` runs CPU-bound VAD + Praat analysis | Work executes in `anyio.to_thread.run_sync` with the concurrency limiter so `/health` and `/ready` stay responsive, logs summary metrics only (never audio bytes), and uses no temp files on disk. |
| AC16 | `make check` (`ruff`, `mypy`, `pytest`, `pip-audit`) and container tests run on `speprove-analyzer` | All pass with zero known vulnerabilities and prebuilt Python 3.14 Linux wheels for `praat-parselmouth`. |

## 4. Out of Scope

- Changing `EvaluatorPromptBuilder`, `JudgeStage` scoring logic, inline pause markers, descriptor caps, or confidence calculation (ticket `feat/evidence-based-scoring`).
- Exposing new fields on public FE/BE REST responses or changing `speprove-fe` UI (ticket `feat/evidence-based-scoring` or a later analytics ticket).
- Replacing Azure with wav2vec2 / GOP / `nPVI` (ticket `feat/gop-pronunciation`).
- Text-only NLP or heuristic counters (`spaCy`, `wordfreq`, CEFR wordlists, `ERRANT`, `MTLD`, regex filler/repetition counters, Whisper-punctuation pause classification, or arbitrary `>= 2.0 s` pause tiers).
- Downsampled pitch-contour time series and per-word lexical stress detection (v3).
