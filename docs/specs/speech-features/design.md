# Speech Features: Design

Implements [requirements.md](./requirements.md) (AC1 to AC16) and Stage 3 of [scoring-pipeline-v2](../scoring-pipeline-v2/design.md). Covers `speprove-analyzer` (`POST /v1/speech-features`) and `speprove-be` (`assessment` module only; no changes to `practice` or `speprove-fe`).

## 1. Overview

After `AsrStage` and `AzureStage` produce the transcript, word timings, and pauses, a thin `FeaturesStage` (`STAGE.FEATURES`) delegates to `SpeechFeaturesService` before `JudgeStage`:

1. **Acoustic & prosodic extraction (analyzer, fail-closed):** `SpeechFeaturesService` calls `IAudioAnalysisProvider.extractAudioFeatures`, which streams the audio from a fresh R2 presigned URL into `POST ${ANALYZER_URL}/v1/speech-features` with a short-lived ES256 token (`scope: speech-features`). `speprove-analyzer` reuses its bounded `ffmpeg` decoder and loaded `VadModel`, computes SNR and clipping with `numpy`, and computes gender-independent F0 pitch (semitones) and intensity dynamics with `praat-parselmouth`. It returns summary numbers only and makes no business decisions.
2. **Temporal fluency & quality flags (BE, `src/modules/assessment/features/`):** `SpeechFeaturesService` computes syllable-based speech/articulation rates, two-tier pause stats (`>= 0.25 s`, `>= 1.0 s`), duration-normalized `pauseRatePerMin`, `meanPauseDurationSec`, `maxPauseDurationSec`, and `meanLengthOfRunWords` / `meanLengthOfRunSyllables` split on all pauses `>= 0.25 s` (Bosker et al., 2013), then applies `SPEECH_FEATURE_LIMITS` to derive soft `qualityFlags`.
3. **Fail-closed & persistence:** If `speprove-analyzer` fails (after `StageRunner` retry rules) or returns `speechSeconds <= 0`, `FEATURES` fails closed, stops before `JUDGE`, records `failure.stage = 'FEATURES'`, and refunds credits via `RefundService`. Otherwise, `AnalysisStore` saves `state.features` into `AttemptAnalysis.features` and `state.versions.features` into `AttemptAnalysis.versions.features`. `JudgeStage` and `computeFluencyMetrics` (v1 shape) remain untouched in this ticket.

## 2. Decisions

| # | Question | Decision |
| :--- | :--- | :--- |
| 1 | Separate route vs combined `/analyze` | Dedicated `POST /v1/speech-features` (scope `speech-features`), consistent with `/v1/vad` and independent from `/v1/pronunciation` (separate timeout, per-stage failure attribution, raw audio stream without multipart). |
| 2 | Raw frames vs summary numbers | Analyzer returns 11 summary numbers (+ `durationMs`), never raw per-frame arrays and never business flags. BE owns all thresholds (`SPEECH_FEATURE_LIMITS`). |
| 3 | Pitch & intensity metrics | `praat-parselmouth` (Boersma, 1993; Jadoul et al., 2018; prebuilt `cp314` Linux x86_64 wheel; GPL-3.0 server-side only). Use `f0SdSemitones` and `f0RangeSemitones` (relative to speaker median F0) so pitch variation is gender-independent, plus `f0MeanHz` for reference. |
| 4 | Text heuristics (`spaCy`, `wordfreq`, CEFR, `MTLD`, regex fillers/repetitions) | Excluded. LLMs outperform written-text parsers and regex heuristics on spoken English text (Knill et al., 2019; Bannò et al., 2025). This ticket measures strictly acoustic, prosodic, ASR-quality, and temporal fluency signals that LLMs cannot read from text. |
| 5 | Pause thresholds & MLR definition | Keep only the standard two thresholds (`>= 0.25 s` per de Jong & Bosker, 2013; `>= 1.0 s` for long pauses) plus `pauseRatePerMin`, `meanPauseDurationSec`, and `maxPauseDurationSec`. Compute v2 `meanLengthOfRunWords` / `meanLengthOfRunSyllables` splitting on all pauses `>= 0.25 s` (Bosker et al., 2013), while keeping existing `computeFluencyMetrics` unchanged for v1 backward compatibility. |
| 6 | BE folder & role conventions | Group all feature code under `src/modules/assessment/features/` (moving `fluency-metrics.util.ts` from `analysis/` in a dedicated move commit), keeping `analysis/` purely for persistence (`AttemptAnalysis`, `AttemptEvidence`, repositories, `AnalysisStore`). Use `SpeechFeaturesService` for orchestration and business thresholds, `*.util.ts` strictly for pure math functions, and `as const` objects for `SPEECH_QUALITY_FLAG` per coding standards 2.5.1 and 3.7. |
| 7 | Failure policy in `ASR` and `FEATURES` | Fail closed through `StageRunner`: transient errors retry once (`STAGE_MAX_TRIES = 2` total runs); persistent errors, `AUD_001`/`AUD_002`, `speechSeconds <= 0`, or Whisper hallucination (`maxCompressionRatio > 2.4` at `ASR`) stop downstream calls, record the failed stage, and refund credits atomically via `RefundService`. |

## 3. Contract: `speprove-be` to `speprove-analyzer`

### 3.1. Request

- `POST /v1/speech-features`
- `Authorization: Bearer <jwt>`: `alg: ES256`, `typ: at+jwt`, `kid`, `iss`, `aud`, `iat`, `exp` (`iat + 60`), `jti` (UUID), `scope: speech-features`.
- `X-Request-Id`: echoed from BE request/job context when present.
- `Content-Type: application/octet-stream` (ignored by analyzer; magic-byte sniffed).
- Body: raw audio bytes (at most `MAX_BODY_BYTES`, 15 MB).

### 3.2. Responses

`200`:

```json
{
  "speechSeconds": 42.56,
  "totalSeconds": 55.2,
  "speechRatio": 0.771,
  "snrDb": 18.4,
  "clippingRatio": 0.0002,
  "voicedRatio": 0.642,
  "f0MeanHz": 172.3,
  "f0SdSemitones": 2.85,
  "f0RangeSemitones": 9.8,
  "intensitySdDb": 5.4,
  "intensityRangeDb": 18.2,
  "durationMs": 215
}
```

Nullable fields (`snrDb`, `f0MeanHz`, `f0SdSemitones`, `f0RangeSemitones`, `intensitySdDb`, `intensityRangeDb`) return `null` whenever there are insufficient valid frames (never `NaN` or `Infinity`).

Error responses use the standard analyzer error envelope (`AUD_001` `422`, `AUD_002` `422`, `AUTH_003`/`AUTH_007` `401`, `PERM_001` `403`, `REQ_003` `413`, `SYS_004` `503`). `AnalyzerHttpError` exposes `status` alongside `statusCode` so `classifyFailure` maps HTTP statuses directly: `5xx` -> `PROVIDER_UNAVAILABLE` (retryable once), timeout -> `PROVIDER_TIMEOUT` (retryable once), `429` -> `PROVIDER_RATE_LIMITED` (retryable once), `401`/`403` -> `PROVIDER_AUTH_OR_QUOTA` (fail immediately), `422` (`AUD_001`/`AUD_002`) -> `PROVIDER_REJECTED` (fail immediately).

## 4. `speprove-analyzer` Side

### 4.1. Package Layout

```text
src/analyzer/
├── config/
│   └── speech_features_limits.py        # SPEECH_FEATURES_LIMITS (clipping, Praat F0/intensity bounds, quantiles)
├── features/
│   ├── __init__.py
│   ├── acoustic.py                      # PCM16 -> VAD mask, SNR (dB), clipping ratio, Praat F0 (semitones) & intensity
│   └── service.py                       # decode -> run_sync(extract) with CapacityLimiter -> SpeechFeaturesResult
├── routes/v1/
│   ├── __init__.py                      # includes vad router + speech_features router
│   └── speech_features.py               # POST /v1/speech-features, Depends(require_scope("speech-features"))
└── vad/
    └── model.py                         # exposes frame-level speech mask helper reused by both VAD and features
```

### 4.2. Measurement Formulas (Deterministic, In-Memory)

1. **Decode:** Reuse `decode_to_pcm16` (`16 kHz`, mono, `s16le`, bounded duration and timeout, no temp files).
2. **VAD frame mask:** Refactor `VadModel` to share one helper returning per-512-sample (32 ms) boolean speech flags and `total_samples`, so `/v1/vad` and `/v1/speech-features` produce identical `speechSeconds` and `totalSeconds`.
   - `speechRatio = round(speechSeconds / totalSeconds, 3)` (or `0.0` if `totalSeconds == 0`).
3. **Clipping ratio (`clippingRatio`):**
   - Fraction of PCM16 samples with `abs(sample_int16) >= CLIPPING_PCM16_THRESHOLD` (`32760`, ~99.98% full scale), rounded to 6 decimals.
4. **SNR estimate (`snrDb`):**
   - Compute per-32-ms-window mean squared energy (`RMS^2`) on normalized float32 samples `[-1, 1]`.
   - Split windows into `speech_energies` (VAD speech) and `noise_energies` (VAD non-speech).
   - If either group has fewer than `MIN_SNR_WINDOWS` (`3`) or median noise energy `<= 1e-12`, return `snrDb = None`.
   - Otherwise `snrDb = round(10 * log10(median(speech_energies) / median(noise_energies)), 2)` (medians suppress mic-bump outliers).
5. **Praat Pitch (F0) & Intensity (`praat-parselmouth`; Boersma, 1993; Jadoul et al., 2018):**
   - Construct `parselmouth.Sound(samples_float64, sampling_frequency=16000)` in memory (no disk I/O).
   - Pitch: `sound.to_pitch(time_step=0.01, pitch_floor=75.0, pitch_ceiling=500.0)`.
   - Keep voiced F0 values (`f0 > 0`) inside VAD speech windows (so hum during silence does not bias pitch).
   - `voicedRatio`: fraction of VAD-speech pitch frames that are voiced (`0.0` if no speech frames), rounded to 3 decimals.
   - If fewer than `MIN_VOICED_FRAMES` (`5`) voiced frames exist: `f0MeanHz = f0SdSemitones = f0RangeSemitones = None`.
   - Otherwise, let `f0_median = median(voiced_f0)` and `semitones = 12 * log2(voiced_f0 / f0_median)`:
     - `f0MeanHz = round(mean(voiced_f0), 2)`
     - `f0SdSemitones = round(std(semitones), 2)` (gender-independent pitch variability)
     - `f0RangeSemitones = round(percentile(semitones, 95) - percentile(semitones, 5), 2)` (5th–95th percentile suppresses single-frame octave jumps)
   - Intensity: `sound.to_intensity(minimum_pitch=75.0, time_step=0.01)` restricted to finite frames inside VAD speech windows.
   - If fewer than `MIN_INTENSITY_FRAMES` (`5`) valid frames exist: `intensitySdDb = intensityRangeDb = None`.
   - Otherwise `intensitySdDb = round(std(speech_db), 2)` and `intensityRangeDb = round(percentile(speech_db, 95) - percentile(speech_db, 5), 2)`.

## 5. `speprove-be` Side

### 5.1. Unified Module Layout (`src/modules/assessment/`)

```text
src/modules/assessment/
├── assessment.constants.ts                                  # + STAGE.FEATURES (in SCORING_STAGES), ASSESSMENT_RESILIENCE.ANALYZER_FEATURES
├── ports/audio-analysis.provider.interface.ts               # + extractAudioFeatures(input) -> AudioFeaturesMeasure
├── adapters/audio-analysis/
│   ├── analyzer.constants.ts                                # + SCOPE_SPEECH_FEATURES, ROUTE SPEECH_FEATURES
│   └── analyzer-audio-analysis.provider.ts                  # + extractAudioFeatures() reusing stream upload + separate resilience client (10s timeout)
├── adapters/stt/groq-stt.provider.ts                        # aggregate avgLogprob, confidence, maxCompressionRatio from existing segments
├── analysis/                                                # persistence & models only (fluency-metrics.util.ts moves to features/)
│   ├── attempt-analysis.model.ts                            # typed SpeechFeaturesRecord, asr.avgLogprob / maxCompressionRatio, versions.features
│   └── analysis.store.ts                                    # load/save state.features
├── features/                                                # all speech feature extraction (mirrors speprove-analyzer features/)
│   ├── speech-features.constants.ts                         # SPEECH_FEATURE_LIMITS, SPEECH_QUALITY_FLAG (as const), FEATURE_VERSION
│   ├── speech-features.type.ts                              # SpeechFeaturesRecord, SpeechQualityFlag (derived from const)
│   ├── speech-features.service.ts                           # @singleton(): calls provider, computes temporal fluency, derives qualityFlags
│   ├── fluency-metrics.util.ts                              # moved from analysis/: keeps v1 computeFluencyMetrics + adds v2 computeTemporalFluency
│   └── syllable-counter.util.ts                             # pure function: full CMUdict lookup (cmu-pronouncing-dictionary) + OOV vowel-group fallback
└── pipeline/
    ├── classify-failure.util.ts                             # map status/statusCode cleanly for STAGE.FEATURES
    ├── pipeline-state.ts                                    # + features: SpeechFeaturesRecord | null
    ├── stage-runner.ts                                      # [asrStage, azureStage, featuresStage, judgeStage]
    └── stages/
        ├── asr.stage.ts                                     # persist avgLogprob, confidence, maxCompressionRatio; fail on hallucination
        └── features.stage.ts                                # thin stage calling SpeechFeaturesService
```

### 5.2. ASR Quality Aggregation (`GroqSTTProvider` & `AsrStage`)

- From the `verbose_json` segments Groq already returns:
  - Duration-weighted mean of finite `segment.avg_logprob` (weight = `max(end - start, 0.1)`, fallback equal weights if timestamps missing) -> `avgLogprob` (rounded to 4 decimals).
  - `confidence = round3(clamp(Math.exp(avgLogprob), 0, 1))`.
  - `maxCompressionRatio` = maximum finite `segment.compression_ratio` across segments (rounded to 3 decimals).
  - Hallucination guard: if `maxCompressionRatio > SPEECH_FEATURE_LIMITS.MAX_ASR_COMPRESSION_RATIO` (`2.4`), `AsrStage` throws a `PROVIDER_REJECTED` error (`status: 422`) so the attempt stops at `ASR` (no `AZURE`/`FEATURES`/`JUDGE` calls) and credits are refunded via `RefundService`.

### 5.3. Stored Feature Schema (`AttemptAnalysis.features`)

```ts
export const SPEECH_QUALITY_FLAG = {
  LOW_SNR: 'LOW_SNR',
  CLIPPED: 'CLIPPED',
  SHORT_SPEECH: 'SHORT_SPEECH',
  LOW_ASR_CONFIDENCE: 'LOW_ASR_CONFIDENCE'
} as const

export type SpeechQualityFlag = (typeof SPEECH_QUALITY_FLAG)[keyof typeof SPEECH_QUALITY_FLAG]

export type SpeechFeaturesRecord = {
  featureVersion: 'v1'
  audio: {
    speechSeconds: number
    totalSeconds: number
    speechRatio: number
    snrDb: number | null
    clippingRatio: number
  }
  prosody: {
    voicedRatio: number
    f0MeanHz: number | null
    f0SdSemitones: number | null
    f0RangeSemitones: number | null
    intensitySdDb: number | null
    intensityRangeDb: number | null
  }
  asrQuality: {
    avgLogprob: number | null
    confidence: number | null
    maxCompressionRatio: number | null
  }
  fluency: {
    speechDurationSec: number
    wordCount: number
    syllableCount: number
    speechRateWpm: number
    articulationRateWpm: number
    syllableSpeechRate: number
    syllableArticulationRate: number
    pauseCount: number
    longPauseCount: number
    pauseRatePerMin: number
    meanPauseDurationSec: number
    maxPauseDurationSec: number
    totalPauseDurationSec: number
    pauseRatio: number
    meanLengthOfRunWords: number
    meanLengthOfRunSyllables: number
  }
  qualityFlags: SpeechQualityFlag[]
}
```

Key calculation details:
1. **Temporal fluency (`computeTemporalFluency` in `features/fluency-metrics.util.ts`):**
   - `speechDurationSec = wordCount > 0 ? words[last].endTime - words[0].startTime : 0` (speaking window from first word to last word).
   - `articulationDurationSec = max(0, speechDurationSec - totalPauseDurationSec)` (phonation time; de Jong & Wempe, 2009).
   - `syllableCount`: sum of `countWordSyllables(word.text)` across `words` (full 135k-entry CMUdict via `cmu-pronouncing-dictionary`, counting ARPAbet stressed vowels `[012]`, with vowel-group heuristic fallback for OOV words).
   - `syllableSpeechRate = speechDurationSec > 0 ? round2(syllableCount / speechDurationSec) : 0` (syllables/second).
   - `syllableArticulationRate = articulationDurationSec > 0 ? round2(syllableCount / articulationDurationSec) : 0` (syllables/second).
   - `pauseCount`: count of pauses `>= 0.25 s` (de Jong & Bosker, 2013); `longPauseCount`: count of pauses `>= 1.0 s`.
   - `pauseRatePerMin = speechDurationSec > 0 ? round1(pauseCount / (speechDurationSec / 60)) : 0` (Bosker et al., 2013).
   - `meanPauseDurationSec = pauseCount > 0 ? round2(totalPauseDurationSec / pauseCount) : 0`; `maxPauseDurationSec = pauseCount > 0 ? round2(max(pauses.duration)) : 0`.
   - `meanLengthOfRunWords` and `meanLengthOfRunSyllables`: mean words / mean syllables per run separated by **all pauses `>= 0.25 s`** (Bosker et al., 2013).
2. **`SPEECH_FEATURE_LIMITS` (`features/speech-features.constants.ts`):**
   - `REQUEST_TIMEOUT_MS: 10_000` (separate resilience client `speprove-analyzer-features` so a slow feature request never trips the S1 VAD circuit breaker)
   - `MAX_CONCURRENT_CALLS: 3`, `BULKHEAD_QUEUE_SIZE: 6`
   - `MIN_SNR_DB: 10`, `MAX_CLIPPING_RATIO: 0.01`, `MIN_SPEECH_SECONDS_FLAG: 5`
   - `MIN_ASR_AVG_LOGPROB: -1.0`, `MAX_ASR_COMPRESSION_RATIO: 2.4`

## 6. Backward Compatibility & Rollout

- Existing `computeFluencyMetrics` keeps its exact return shape and behavior so v1 `JudgeStage`, `EvaluatorPromptBuilder`, and public `AttemptDetailResponseDto` stay 100% unchanged in this ticket.
- Existing `AttemptAnalysis` documents have `features: {}` and no `FEATURES` stage record; `StageRunner` runs `FEATURES` on new attempts and persists `AttemptAnalysis.features` for validation and `feat/evidence-based-scoring`.

## 7. Tests

| AC | Test |
| :--- | :--- |
| AC1 | Unit tests on `GroqSTTProvider` and `AsrStage`: duration-weighted `avgLogprob`, `confidence`, `maxCompressionRatio`, hallucination fail (`> 2.4`), and empty/missing segments. |
| AC2, AC3, AC4, AC5 | Unit/integration tests on `SpeechFeaturesService`, `FeaturesStage`, `classifyFailure`, and `StageRunner`: stage order `ASR -> AZURE -> FEATURES -> JUDGE`, `SKIPPED` when no words, transient `503`/timeout retries once then fails at `FEATURES` without calling `JUDGE` (triggers refund), `AUD_001`/`AUD_002`/`401`/`403`/open circuit/`speechSeconds <= 0` fails immediately at `FEATURES` without calling `JUDGE`. |
| AC6, AC7 | Unit tests on `syllable-counter.util.ts`, `fluency-metrics.util.ts` (`computeTemporalFluency` + existing `computeFluencyMetrics`), and `speech-features.service.ts`: irregular words (`queue`, `comfortable`, `business`, `photography`), Bosker 2013 MLR split on `>= 0.25 s` (distinct from `>= 1.0 s`), `pauseRatePerMin`, `meanPauseDurationSec`, `syllableSpeechRate`/`syllableArticulationRate`, and all `SPEECH_QUALITY_FLAG` thresholds from `SPEECH_FEATURE_LIMITS`. |
| AC8, AC9 | Existing `JudgeStage` / `EvaluatorPromptBuilder` snapshot & unit tests pass unchanged; `pnpm check`, `pnpm deps`, `pnpm test` green. |
| AC10–AC16 | `speprove-analyzer` tests: synthetic 200 Hz sine wave (verify `f0MeanHz ≈ 200`, low `f0SdSemitones`), octave-shifted modulated signals (verify `f0SdSemitones` and `f0RangeSemitones` are gender/octave-invariant!), clipped signal (`clippingRatio > 0`), silence/unvoiced noise (`voicedRatio = 0`, F0 `null`, no `NaN`), clean speech + noise (`snrDb > 0`), real WAV/MP3/WebM files, `AUD_001`/`AUD_002`, missing `speech-features` scope (`403`), oversized body (`413`), and container + `pip-audit` checks. |
