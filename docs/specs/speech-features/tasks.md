# Speech Features: Tasks

> Status: ready for implementation once approved. Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Branch `feat/speech-features` in both `speprove-analyzer` (`[AN]`) and `speprove-be` (`[BE]`). No `[FE]` changes in this ticket.
> Rules: follow repo conventions (no comments/docstrings in `src` and `tests` of `[AN]`, no code comments in `src` or tests of `[BE]`; bounds from `*_LIMITS`; `as const` for string enums; pure moves in their own commit; never read `.env`).

## Group 1. `[AN]` Dependency, limits, and shared VAD mask (AC10, AC11, AC12, AC16)

- [ ] 1. `[AN]` Add `praat-parselmouth` to `pyproject.toml`, run `uv lock`, and verify `pip-audit` reports zero known vulnerabilities and prebuilt `cp314` Linux wheels resolve cleanly.
- [ ] 2. `[AN]` Add `src/analyzer/config/speech_features_limits.py` (`SPEECH_FEATURES_LIMITS`: clipping threshold, min SNR/voiced/intensity windows, Praat pitch floor/ceiling/time-step, percentile bounds).
- [ ] 3. `[AN]` Refactor `src/analyzer/vad/model.py` to expose a shared per-window speech mask helper used by both `measure_pcm16` (`/v1/vad`) and acoustic feature extraction (`/v1/speech-features`) so speech duration numbers stay identical.

## Group 2. `[AN]` Acoustic extraction, `/v1/speech-features` route, and tests (AC10 to AC16)

- [ ] 4. `[AN]` Implement `src/analyzer/features/acoustic.py`: compute `speechSeconds`, `totalSeconds`, `speechRatio`, `snrDb` (median speech/noise window energy, `None` when undefined), `clippingRatio`, `voicedRatio`, `f0MeanHz`, `f0SdSemitones` (gender-independent SD relative to speaker median F0), `f0RangeSemitones` (5th–95th percentile in semitones), `intensitySdDb`, and `intensityRangeDb` in memory using `numpy` and `praat-parselmouth`, guarding against `NaN`/`Infinity`. (AC10, AC11, AC12)
- [ ] 5. `[AN]` Implement `src/analyzer/features/service.py`: decode via shared `decode_to_pcm16`, run VAD mask + acoustic extraction inside `anyio.to_thread.run_sync` with `CapacityLimiter`, log summary metrics only (never audio bytes). (AC13, AC15)
- [ ] 6. `[AN]` Implement `src/analyzer/routes/v1/speech_features.py` (`POST /v1/speech-features`, `Depends(require_scope("speech-features"))`) and wire router + `SpeechFeaturesService` in `src/analyzer/routes/v1/__init__.py` and `src/analyzer/main.py`. (AC10, AC14)
- [ ] 7. `[AN]` Unit and route tests for `acoustic.py` and `POST /v1/speech-features`: synthetic sine wave, octave-invariant modulated pitch check (`f0SdSemitones` & `f0RangeSemitones`), clipped signal, silence/unvoiced noise, noisy speech, real audio formats, `AUD_001`/`AUD_002`, missing scope (`403`), oversized body (`413`), ES256 contract token test. Run `make check` and `make image`. (AC10 to AC16)

## Group 3. `[BE]` Pure move of `fluency-metrics.util.ts` into `features/`, ASR quality, and analyzer adapter (AC1, AC4, AC5)

- [ ] 8. `[BE]` Pure move commit: `git mv` `src/modules/assessment/analysis/fluency-metrics.util.ts` (and its `.test.ts`) into `src/modules/assessment/features/` and update the 3 internal imports in `assessment` (`azure.stage.ts`, `judge.stage.ts`, `assessment.service.ts`), with zero logic change.
- [ ] 9. `[BE]` Update `GroqSTTProvider` (`src/modules/assessment/adapters/stt/groq-stt.provider.ts`) and `AsrStage` (`src/modules/assessment/pipeline/stages/asr.stage.ts`) to aggregate duration-weighted `avgLogprob`, `confidence`, and `maxCompressionRatio` from existing `verbose_json` segments, store them on `AttemptAnalysis.asr`, and fail `ASR` (`PROVIDER_REJECTED`) when `maxCompressionRatio > SPEECH_FEATURE_LIMITS.MAX_ASR_COMPRESSION_RATIO` + unit tests. (AC1)
- [ ] 10. `[BE]` Add `STAGE.FEATURES` (and include it in `SCORING_STAGES`) and `ASSESSMENT_RESILIENCE.ANALYZER_FEATURES` to `src/modules/assessment/assessment.constants.ts`, and `SCOPE_SPEECH_FEATURES` / `ROUTE SPEECH_FEATURES` to `src/modules/assessment/adapters/audio-analysis/analyzer.constants.ts`. Ensure `AnalyzerHttpError` exposes `status` alongside `statusCode` for `classifyFailure`. (AC5)
- [ ] 11. `[BE]` Extend `IAudioAnalysisProvider` (`src/modules/assessment/ports/audio-analysis.provider.interface.ts`) and `AnalyzerAudioAnalysisProvider` (`src/modules/assessment/adapters/audio-analysis/analyzer-audio-analysis.provider.ts`) with `extractAudioFeatures(input)` reusing the bounded download-to-upload streaming helper with its own `ResilienceClient` + unit tests. (AC4, AC5)

## Group 4. `[BE]` `features/` service & utilities, `FeaturesStage`, persistence, and tests (AC2 to AC9)

- [ ] 12. `[BE]` Create `src/modules/assessment/features/speech-features.constants.ts` (`SPEECH_FEATURE_LIMITS`, `SPEECH_QUALITY_FLAG` `as const`, `FEATURE_VERSION`) and `src/modules/assessment/features/speech-features.type.ts` (`SpeechFeaturesRecord`, `SpeechQualityFlag`). (AC7)
- [ ] 13. `[BE]` Implement `src/modules/assessment/features/syllable-counter.util.ts` (CMUdict-derived compact table + vowel-group fallback) + unit tests on irregular English words. (AC6)
- [ ] 14. `[BE]` Add `computeTemporalFluency` to `src/modules/assessment/features/fluency-metrics.util.ts` (keeping existing v1 `computeFluencyMetrics` unchanged): syllable rates, `pauseRatePerMin`, `meanPauseDurationSec`, `maxPauseDurationSec`, and `meanLengthOfRunWords` / `meanLengthOfRunSyllables` split on all pauses `>= 0.25 s` (Bosker et al., 2013) + unit tests. (AC6, AC8)
- [ ] 15. `[BE]` Implement `src/modules/assessment/features/speech-features.service.ts` (`@singleton()`): call `IAudioAnalysisProvider.extractAudioFeatures`, reject `speechSeconds <= 0` (`PROVIDER_REJECTED`), combine temporal fluency + ASR quality, and derive `qualityFlags` from `SPEECH_FEATURE_LIMITS` + unit tests. (AC4, AC5, AC6, AC7)
- [ ] 16. `[BE]` Update `AttemptAnalysis` (`attempt-analysis.model.ts`), `PipelineState` (`pipeline-state.ts`), and `AnalysisStore` (`analysis.store.ts`) to load and persist `features` and `versions.features`. Implement thin `src/modules/assessment/pipeline/stages/features.stage.ts` calling `SpeechFeaturesService`, and register it in `StageRunner` (`ASR -> AZURE -> FEATURES -> JUDGE`). (AC2, AC3, AC4, AC5, AC8)
- [ ] 17. `[BE]` Integration tests for `StageRunner` + `FeaturesStage` (full run, no-words skip, transient retry then fail-closed at `FEATURES` without calling `JUDGE`, immediate fail-closed on `AUD_001`/`AUD_002`/`speechSeconds <= 0`/`ASR` hallucination with refund trigger, `JudgeStage` output unchanged, no audio bytes logged). Run `pnpm check`, `pnpm deps`, and `pnpm test`. (AC2 to AC9)

## Group 5. `[AN][BE]` Living documentation updates

- [ ] 18. `[AN]` Update `docs/08-integration-contracts/01-api-conventions.md` (`POST /v1/speech-features`, scope `speech-features`) and `docs/03-architecture/01-security.md` if needed.
- [ ] 19. `[BE]` Update `docs/04-business-logic/01-ai-scoring.md` (add S1 audio gate and `FEATURES` stage), `docs/03-architecture/06-data-dictionary.md` (`AttemptAnalysis.features`), and `docs/layout-and-index.md`.
