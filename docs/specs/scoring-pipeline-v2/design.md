# Scoring Pipeline v2: Design

> Status: approved architecture (ticket **SCR-0**, backlog row 21 in [backlog](../../plan/backlog.md)).
> Replaces the earlier trained-model draft and guides the four incremental tickets: `feat/audio-quality-gate` (done), `feat/speech-features`, `feat/gop-pronunciation`, and `feat/evidence-based-scoring`.

## 1. Why Change

The v1 pipeline (`Groq Whisper -> Azure Pronunciation Assessment -> Groq LLM + rule-based PR`) has three main problems:

1. **Cost and latency:** Azure Pronunciation Assessment accounts for ~85–90% of per-attempt external API cost and does not report phone-level substitution/deletion/insertion diagnostics.
2. **Acoustic blindness of text-only grading:** The LLM reads only the transcript and coarse word-level fluency counts; it cannot hear audio noise, clipping, pitch/intonation, intensity dynamics, or where pauses occur in the utterance.
3. **Uncontrolled confidence and unvalidated signals:** Noisy recordings, Whisper hallucinations, and very short answers receive the same confidence as clean, well-developed responses, while `meanLengthOfRun` in v1 splits only on pauses ≥ 1.0 s rather than the standard ≥ 0.25 s pause threshold (Bosker et al., 2013).

## 2. Goals and Non-Goals

### 2.1. Goals

1. **Hybrid Acoustic–LLM Scoring:** Measure physical acoustics, temporal fluency, ASR confidence, and pronunciation deterministically on CPU, and feed that verified evidence into a single LLM judge grounded in the public **IELTS Speaking Band Descriptors** (Bannò et al., 2025; Lee et al., 2024; Lin et al., 2025).
2. **Production cost discipline:** Target **2 paid external API calls per answer** once GOP replaces Azure (`1x Groq Whisper large-v3-turbo` + `1x Audio-Native Judge` via Gemini Flash-Lite Paid Tier, or Groq LLM fallback), with all signal processing, VAD, acoustic/prosodic extraction, and phoneme alignment running on CPU inside `speprove-analyzer` (no GPU).
3. **Strict scientific grounding:** Every deterministic feature matches a published algorithm and unit (e.g., syllables/second, pauses ≥ 0.25 s, gender-independent F0 semitones). Every engineering choice (such as inline pause markers in the LLM prompt) is explicitly labeled as an engineering proposal and verified by A/B testing.
4. **Fail-closed pipeline with atomic refunds:** Reject bad audio at S1 before charging credits; fail closed at any worker stage (`ASR`, `PRONUNCIATION`, `FEATURES`, `JUDGE`) after retry limits so downstream paid calls are never wasted and learners are refunded atomically.

### 2.2. Non-Goals (v2)

- Training supervised band-prediction models (ordinal logistic regression, LightGBM, or fine-tuned end-to-end speech graders). Versioned `AttemptAnalysis.features` and raw artifacts are stored so offline training remains possible if labelled datasets are collected later.
- Running written-text syntactic parsers, written GEC, or text-heuristic counters (`spaCy`, `ERRANT`, `wordfreq`, CEFR wordlists, `MTLD`, regex filler/repetition counters) in production: LLMs already outperform written-text parsers on spoken English grammar, idioms, collocations, and contextual lexis (Knill et al., 2019; Kopparapu, 2024; Bannò et al., 2025).
- Per-word lexical stress detection, connected-speech linking diagnostics, and embedding-based off-topic detection (deferred to v3).
- Claiming official IELTS scores. Bands remain estimated scores based on the public IELTS Speaking Band Descriptors.

## 3. Key Decisions

| # | Decision | Reason |
| :--- | :--- | :--- |
| D1 | **Hybrid architecture (2 external APIs + self-hosted CPU analyzer):** Keep Groq Whisper (`whisper-large-v3-turbo`) for ASR and one Audio-Native LLM judge call (`JUDGE_PROVIDER=gemini|groq`, default `groq` until cutover, target `gemini-3.5-flash-lite` Paid Tier); self-host VAD, acoustic/prosodic features, and GOP pronunciation in `speprove-analyzer` on CPU | Self-hosting Whisper-large or a multimodal LLM needs a GPU; self-hosting VAD/Praat/GOP on CPU cuts per-attempt cost ~4.5–7x below Azure while giving the judge direct audio perception to eliminate 1-to-1 read-aloud false positives on spontaneous speech |
| D2 | **Analyzer measures numbers; BE owns thresholds and decisions** | Consistent across `/v1/vad`, `/v1/speech-features`, and `/v1/pronunciation`; thresholds can be tuned in BE without rebuilding Python |
| D3 | **Separate measurement routes in `speprove-analyzer`** (`/v1/vad`, `/v1/speech-features`, `/v1/pronunciation`), one JWT scope per route | Independent timeouts, per-stage failure attribution, raw audio stream input for `/v1/vad` and `/v1/speech-features`, and clean Azure-to-GOP migration behind a feature flag |
| D4 | **Code measures acoustics & timing; LLM judges spoken grammar, vocabulary in context, and coherence** | Backed by Cambridge ALTA zero-shot descriptor scoring (Bannò et al., 2025), spoken grammar studies (Knill et al., 2019; Kopparapu, 2024), multi-trait prompting (Lee et al., 2024), and S&I Challenge 2025 acoustic–LLM fusion (Lin et al., 2025) |
| D5 | **Unit of scoring = one answer; mock test = existing `scoreSession` aggregation** | Practice-first UX; background per-answer scoring lets mock tests process while the learner continues |
| D6 | **Fail-closed pipeline with atomic refund** | S1 VAD rejects bad audio before charging credits; every worker stage retries transient faults up to `STAGE_MAX_TRIES` (2 total runs) and otherwise stops downstream calls, records `failure.stage`, marks `FAILED`, and refunds credits atomically via `RefundService` |
| D7 | **Azure stays behind a feature flag until the GOP benchmark passes** | Safe cutover and direct baseline comparison on `speechocean762` |
| D8 | **Single judge LLM call per answer (with `JUDGE_PROVIDER=gemini\|groq` switch)** | Keeps latency and API cost low (no separate disfluency or GEC passes) while allowing safe feature-flagged rollout and instant rollback |

## 4. End-to-End Scoring Flow

```mermaid
flowchart TD
    U["FE uploads audio to R2 -> POST /attempt"] --> S1

    subgraph Sync ["Synchronous HTTP (~100-300 ms, before credit deduction)"]
        S1["S1. Audio Quality Gate<br/>analyzer POST /v1/vad (ffmpeg + Silero VAD)"]
        S1 -- "AUD_001 or speech < 0.5s" --> R1["400 BUS_005 / BUS_004<br/>No charge, learner re-records"]
        S1 -- "Pass or fail-open (gateBypassed)" --> TX["Transaction: charge credit (or advance Mock Test)<br/>create Attempt PENDING, enqueue BullMQ job, return 201"]
    end

    subgraph Worker ["Background Worker (BullMQ StageRunner, sequential, max 2 tries/stage)"]
        TX --> ST1["Stage 1: ASR (External API #1)<br/>Groq Whisper large-v3-turbo -> rawText, duration, avgLogprob, compressionRatio"]
        ST1 -- "No letters/digits" --> NW["Skip remaining stages<br/>Band 1 (estimated), DONE"]
        ST1 -- "Has words" --> ST2["Stage 2: Pronunciation & Alignment<br/>Current: Azure (behind flag) | Target v2: analyzer POST /v1/pronunciation<br/>(wav2vec2-xlsr-53-espeak ONNX int8 + espeak-ng + CTC-GOP + nPVI)"]
        ST2 --> ST3["Stage 3: Speech Features (0 external APIs)<br/>3a. analyzer POST /v1/speech-features (fail-closed): SNR, clipping, Praat F0 (semitones) & intensity<br/>3b. BE features/: syllable rates, pauses >= 0.25s / >= 1.0s, pauseRate, meanPause, MLR >= 0.25s, qualityFlags"]
        ST3 --> ST4["Stage 4: Evidence-Based Judge (External API #2)<br/>1x Audio-Native Gemini Flash-Lite (or Groq fallback) reading audio + transcript + inline pauses + features + neutral pronunciation suspects<br/>+ BE descriptor caps, verified pronunciation errors, & confidence / estimated flag"]
    end

    ST4 --> SAVE["Save Attempt / AttemptAnalysis / AttemptEvidence<br/>Socket attempt:updated -> (if Mock Test complete) aggregate-mock-test"]
```

## 5. Stages in Detail

### 5.1. S1 Audio Quality Gate (Done — `feat/audio-quality-gate`)

- Spec: [`../audio-quality-gate/design.md`](../audio-quality-gate/design.md).
- Runs synchronously in `AttemptService.submit` via `AudioQualityGateService` -> `POST /v1/vad` (bounded `ffmpeg` + Silero VAD ONNX).
- Rejects unreadable audio (`BUS_005`) and non-speech/silence (`speechSeconds < 0.5`, `BUS_004`) before charging credits or advancing a mock test.

### 5.2. Stage 1: ASR (`AsrStage`)

- **Provider:** Groq `whisper-large-v3-turbo` (upgraded from `whisper-large-v3` in `feat/evidence-based-scoring` for ~64% lower ASR cost at `$0.04/audio-hour` with equivalent English WER; `response_format: verbose_json`, `temperature: 0`, filler-preserving prompt).
- **Outputs:** `rawText`, `durationSec`, plus aggregated `asrConfidence` (duration-weighted mean `avg_logprob` across segments) and `maxCompressionRatio` (Whisper's native hallucination indicator `> 2.4`; Radford et al., 2023; Knill et al., 2018).
- **Guards:**
  - If `maxCompressionRatio > 2.4`, `AsrStage` fails the attempt at stage `ASR` (stopping downstream stages and refunding via `RefundService`).
  - If `cleanText` contains no letter or digit, remaining stages are skipped and the attempt finishes with band `1`, `confidence: 0`, `estimated: true`.

### 5.3. Stage 2: Pronunciation & Word/Phone Alignment (`feat/gop-pronunciation`)

- **Current baseline:** Azure Pronunciation Assessment (kept behind a feature flag per D7), producing `AttemptEvidence.words`, `pauses`, and `pronunciation`.
- **Target v2 (`POST /v1/pronunciation`, scope `pronunciation`):**
  - Phone posteriors from `facebook/wav2vec2-xlsr-53-espeak-cv-ft` (ONNX int8 on CPU; Xu, Baevski & Auli, 2022).
  - Canonical phone sequences from `espeak-ng` in both `en-us` and `en-gb` (best-matching variant wins so British English is not penalized).
  - CTC-based Goodness of Pronunciation (GOP-SA / GOP-SF reimplemented from Cao et al., 2025; Witt & Young, 2000; Kim et al., 2022) and Needleman–Wunsch alignment for substitution/deletion/insertion diagnostics.
  - Vowel-duration **nPVI** (`npviVowel`) for rhythm / stress-timing (Grabe & Low, 2002; Hönig et al., 2012).
  - Word and phone timestamps populate `AttemptEvidence.words` and `AttemptEvidence.pauses`.

### 5.4. Stage 3: Speech Features (`feat/speech-features`)

- Spec: [`../speech-features/design.md`](../speech-features/design.md).
- Zero external API calls; stores a versioned object (`featureVersion: 'v1'`) in `AttemptAnalysis.features`.
- **3a. Acoustic & Prosodic Measures (`speprove-analyzer` `POST /v1/speech-features`, scope `speech-features`, fail-closed):**
  - Audio quality (`numpy` + Silero VAD): `speechSeconds`, `totalSeconds`, `speechRatio`, `snrDb`, `clippingRatio`.
  - Gender-independent prosody (`praat-parselmouth`; Boersma, 1993; Jadoul et al., 2018; Hönig et al., 2012): `voicedRatio`, `f0MeanHz`, `f0SdSemitones` (relative to speaker median F0), `f0RangeSemitones` (`P95 − P5`), `intensitySdDb`, `intensityRangeDb`.
  - Transient analyzer errors retry up to `STAGE_MAX_TRIES` (2 total runs) via `StageRunner`; persistent failure, `AUD_001`/`AUD_002`, or `speechSeconds <= 0` stops before `JUDGE`, records `failure.stage = 'FEATURES'`, and refunds credits atomically.
- **3b. Temporal Fluency & Quality Flags (`speprove-be` `src/modules/assessment/features/`):**
  - Syllable-based `syllableSpeechRate` and `syllableArticulationRate` (syllables/second; de Jong & Wempe, 2009, using full CMUdict via `cmu-pronouncing-dictionary` with OOV fallback on ASR/aligned words) alongside learner-facing WPM rates.
  - Standard two-tier pauses (`pauseCount` ≥ 0.25 s per de Jong & Bosker, 2013; `longPauseCount` ≥ 1.0 s), duration-normalized `pauseRatePerMin`, `meanPauseDurationSec`, `maxPauseDurationSec`, `pauseRatio`, and `meanLengthOfRunWords` / `meanLengthOfRunSyllables` split on **all pauses ≥ 0.25 s** (Bosker et al., 2013).
  - Soft quality flags derived solely on BE from `SPEECH_FEATURE_LIMITS`: `LOW_SNR`, `CLIPPED`, `SHORT_SPEECH`, `LOW_ASR_CONFIDENCE`.

### 5.5. Stage 4: Evidence-Based Judge (`feat/evidence-based-scoring`)

- Spec: [`../evidence-based-scoring/design.md`](../evidence-based-scoring/design.md).
- **Provider:** Config-driven behind `JUDGE_PROVIDER` (`groq | gemini`, default `groq` for safe rollout). Target v2 provider is **Gemini Audio-Native** (`gemini-3.5-flash-lite` Paid Tier, config-pinned via `GEMINI_MODEL` and `GEMINI_THINKING_LEVEL=LOW`, `temperature: 0`) plus deterministic BE post-processing; `GroqLLMProvider` stays available as fallback.
- **Inputs to the Judge:**
  - When `gemini`: original bounded audio bytes (fetched from fresh R2 presigned URL) + `part`, `question`, `scoringText` with inline pause markers (`AttemptEvidence.pauses` ≥ 0.25 s; Tavakoli, 2011; Kahng, 2018), `AttemptAnalysis.features` (Praat F0/intensity, temporal fluency, quality flags), and **neutral spontaneous pronunciation suspects** (filtered via closed-class function words + CMUdict OOV check + trimmed-mean baseline accuracy, omitting noisy raw `spokenIpa` to prevent confirmation bias).
  - When `groq`: text-only evidence (same structured prompt and features without raw audio attachment).
- **Outputs:**
  - Integer bands (`1–9`) for all four IELTS criteria (`FC`, `PR`, `LR`, `GRA`), three 0–100 speech delivery sub-scores (`accuracy`, `fluency`, `prosody`), `confidence`, natural evidence-backed Vietnamese `strengths`/`limitations`, verbatim lexical/grammar `issues`, and audio-verified pronunciation error diagnostics (`confirmed` vs `rejected_clear_or_linked` / `rejected_asr_or_proper_noun`).
  - Token usage telemetry (`audioTokens`, `textTokens`, `cachedTokens`, `outputTokens`, `thoughtsTokens`) logged per attempt for cost observability.
- **BE guardrails:** Deterministic `overall` rounding (nearest `0.5`), descriptor caps for extremely short turns, evidence-bounded confidence & `estimated` flagging under severe `qualityFlags`, verified-word reconciliation preserving immutable raw GOP measurements for idempotent retries, and fallback `RuleBasedScorer` when running text-only `groq` without LLM pronunciation bands.

### 5.6. Save, Notify, and Mock-Test Aggregation (Done)

- Persists `AttemptAnalysis`, `AttemptEvidence`, updates `Attempt` to `DONE` with `summary`, and emits `attempt:updated`.
- Unrecoverable failures on any worker stage (`ASR`, `AZURE`/`PRONUNCIATION`, `FEATURES`, `JUDGE`) stop downstream stages, record `failure = { stage, code, message, at }`, and atomically mark `FAILED` and refund credits via `RefundService`.
- Mock-test aggregation (`aggregate-mock-test`) averages criteria within each Part, averages across Parts, and rounds to 0.5.

## 6. Criterion-to-Evidence Mapping (Construct Validity)

| Criterion | Deterministic Acoustic & Temporal Evidence (Code / Analyzer) | Semantic & Contextual Judgement (LLM) |
| :--- | :--- | :--- |
| **FC** (Fluency & Coherence) | Syllable & WPM speech/articulation rates, `pauseCount` (≥ 0.25 s), `longPauseCount` (≥ 1.0 s), `pauseRatePerMin`, `meanPauseDurationSec`, `maxPauseDurationSec`, `pauseRatio`, `MLR` (words & syllables split at ≥ 0.25 s), response length, measured pause timestamps | Content-related vs language-related hesitation (from pause placement), discourse markers/connectives, disfluency/self-correction impact, coherence and topic development |
| **LR** (Lexical Resource) | Response length (range-evidence guard) | Appropriacy, precision, collocations, phrasal verbs, idioms, paraphrasing, repetition, contextual vocabulary range |
| **GRA** (Grammatical Range & Accuracy) | Response length (range-evidence guard) | Spoken syntactic range, clause complexity, error-free control, natural spoken ellipsis vs real grammar errors |
| **PR** (Pronunciation) | Praat gender-independent F0 (`f0SdSemitones`, `f0RangeSemitones`) & intensity (`intensitySdDb`, `intensityRangeDb`); GOP, phone error types, and `nPVI` rhythm (`feat/gop-pronunciation`; Azure baseline until cutover) | Synthesized learner-facing feedback grounded in measured phone/prosody evidence |

## 7. Runtime, Cost, and Licences

| Component | Where | Licence / Operational Note |
| :--- | :--- | :--- |
| Groq `whisper-large-v3-turbo`, Gemini Audio-Native (`gemini-3.5-flash-lite` Paid Tier) / Groq LLM fallback | External API | Commercial Paid Tier (zero-training DPA on Gemini Paid Tier); target 2 calls/answer (~$0.23–$0.39 per audio hour once Azure is replaced, ~4.5–7x cheaper than Azure + Groq) |
| `ffmpeg`, Silero VAD ONNX | `speprove-analyzer` (CPU) | Debian package / MIT |
| `praat-parselmouth` | `speprove-analyzer` (CPU) | GPL-3.0 (server-side backend only, not distributed; prebuilt Python 3.14 Linux wheels available) |
| `wav2vec2-xlsr-53-espeak-cv-ft`, `espeak-ng` | `speprove-analyzer` (CPU, `feat/gop-pronunciation`) | Apache-2.0 (ONNX int8 CPU) / GPL-3.0 (server-side) |
| GOP-SF implementation | `speprove-analyzer` | Reimplemented from Cao et al. (2025), not copied from unlicenced third-party code |

## 8. Validation Plan

1. **Feature accuracy (`feat/speech-features`):** Deterministic unit/regression tests on synthetic and real audio (known F0 sine wave, gender-invariant octave shift check on `f0SdSemitones` and `f0RangeSemitones`, controlled SNR/clipping, exact Bosker 2013 MLR/pause formulas, irregular syllable counts) plus monotonic sanity checks on public IELTS sample recordings.
2. **Pronunciation benchmark (`feat/gop-pronunciation`):** Quantitative evaluation on `speechocean762` (Zhang et al., 2021) comparing utterance/phone correlation against GOPT and Azure before switching the default provider off Azure.
3. **Scoring ablation (`feat/evidence-based-scoring`):** Controlled A/B comparison of v1 baseline vs v2 evidence-based prompt (with and without inline pause markers) on a fixed sample set, measuring run-to-run consistency (3 repeats) and agreement against reference bands (MAE, exact, ±1 band, QWK per Williamson et al., 2012). Secondary research-only validation may use Speak & Improve Corpus 2025 (non-commercial licence).

## 9. Deferred to v3

- Per-word lexical stress detection (combining `feat/gop-pronunciation` vowel alignments with Praat F0/intensity/duration).
- Downsampled pitch-contour time series (e.g. 0.5 s median Hz in `AttemptEvidence`) if FE adds an intonation curve chart.
- Connected-speech linking/elision diagnostics and embedding-based off-topic detection.
- Supervised score calibration or fusion if labelled speaker datasets are collected later.

## 10. References

Only references directly supporting the v2 architecture and implemented features are retained here.

**Automated speaking assessment, ASR, and LLM scoring**
- Zechner, K., Higgins, D., Xi, X., & Williamson, D. M. (2009). Automatic scoring of non-native spontaneous speech in tests of spoken English. *Speech Communication*, 51(10), 883–895.
- Williamson, D. M., Xi, X., & Breyer, F. J. (2012). A framework for evaluation and use of automated scoring. *Educational Measurement: Issues and Practice*, 31(1), 2–13.
- Radford, A., Kim, J. W., Xu, T., Brockman, G., McLeavey, C., & Sutskever, I. (2023). Robust speech recognition via large-scale weak supervision. *ICML 2023*.
- Knill, K., Gales, M., Kyriakopoulos, K., Malinin, A., Ragni, A., Wang, Y., & Caines, A. (2018). Impact of ASR performance on free speaking language assessment. *Interspeech 2018*, 1641–1645.
- Knill, K. M., Gales, M. J. F., Manakul, P. P., & Caines, A. P. (2019). Automatic grammatical error detection of non-native spoken learner English. *ICASSP 2019*, 8127–8131.
- Kopparapu, S. K. (2024). Spoken grammar assessment using LLM. arXiv:2410.01579.
- Lee, S., Cai, Y., Meng, D., Wang, Z., & Wu, Y. (2024). Unleashing large language models' proficiency in zero-shot essay scoring. *Findings of EMNLP 2024*.
- Knill, K., Nicholls, D., Gales, M., Qian, M., & Stroinski, P. (2024). Speak & Improve Corpus 2025: An L2 English speech corpus for language assessment and feedback. arXiv:2412.11986.
- Bannò, S., Ma, R., Qian, M., Tang, S., Knill, K. M., & Gales, M. J. F. (2025). Natural language-based assessment of L2 oral proficiency using LLMs. arXiv:2507.10200.
- Lin, C.-H., et al. (2025). The NTNU system at the S&I Challenge 2025 SLA open track. *ISCA SLaTE 2025*. arXiv:2506.05121.

**Prosody and temporal fluency**
- Boersma, P. (1993). Accurate short-term analysis of the fundamental frequency and the harmonics-to-noise ratio of a sampled sound. *Proceedings of the Institute of Phonetic Sciences*, 17, 97–110.
- Jadoul, Y., Thompson, B., & de Boer, B. (2018). Introducing Parselmouth: A Python interface to Praat. *Journal of Phonetics*, 71, 1–15.
- de Jong, N. H., & Wempe, T. (2009). Praat script to detect syllable nuclei and measure speech rate automatically. *Behavior Research Methods*, 41(2), 385–390.
- de Jong, N. H., & Bosker, H. R. (2013). Choosing a threshold for silent pauses to measure second language fluency. *Proceedings of Disfluency in Spontaneous Speech (DiSS 2013)*.
- Tavakoli, P., & Skehan, P. (2005). Strategic planning, task structure, and performance testing. In R. Ellis (Ed.), *Planning and task performance in a second language*. John Benjamins.
- Bosker, H. R., Pinget, A.-F., Quené, H., Sanders, T., & de Jong, N. H. (2013). What makes speech sound fluent? The contributions of pauses, speed and repairs. *Language Testing*, 30(2), 159–175.
- Tavakoli, P. (2011). Pausing patterns: Differences between L2 learners and native speakers. *ELT Journal*, 65(1), 71–79.
- Kahng, J. (2018). The effect of pause location on perceived fluency. *Applied Psycholinguistics*, 39(3), 569–591.

**Pronunciation and rhythm**
- Witt, S. M., & Young, S. J. (2000). Phone-level pronunciation scoring and assessment for interactive language learning. *Speech Communication*, 30(2–3), 95–108.
- Xu, Q., Baevski, A., & Auli, M. (2022). Simple and effective zero-shot cross-lingual phoneme recognition. *Interspeech 2022*. arXiv:2109.11680.
- Kim, E., Jeon, J.-J., Seo, H., & Kim, H. (2022). Automatic pronunciation assessment using self-supervised speech representation learning. *Interspeech 2022*. arXiv:2204.03863.
- Cao, X., Fan, Z., Svendsen, T., & Salvi, G. (2025). Segmentation-free goodness of pronunciation. *IEEE/ACM Transactions on Audio, Speech, and Language Processing*. arXiv:2507.16838.
- Grabe, E., & Low, E. L. (2002). Durational variability in speech and the rhythm class hypothesis. *Papers in Laboratory Phonology 7*, 515–546.
- Hönig, F., Batliner, A., Weilhammer, K., & Nöth, E. (2012). Automatic assessment of non-native prosody. *Speech Prosody 2012*.
- Zhang, J., et al. (2021). speechocean762: An open-source non-native English speech corpus for pronunciation assessment. *Interspeech 2021*.
