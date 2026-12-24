# Evidence-Based Audio-Native Scoring: Design

Implements [requirements.md](./requirements.md) (`AC1`–`AC16`) and Stage 4 (`JUDGE`) + Stage 1 (`ASR` turbo upgrade) of [scoring-pipeline-v2](../scoring-pipeline-v2/design.md). Covers `speprove-be` (`src/config/` and `src/modules/assessment/`) and `.env.be.example` in `speprove-infra`.

## 1. Approach & Alternatives Considered

### 1.1. Approach

Keep the existing S1 gate and four sequential BullMQ stages (`ASR -> PRONUNCIATION -> FEATURES -> JUDGE`) completely unchanged in structure, and upgrade Stage 1 (`whisper-large-v3-turbo`) and Stage 4 (`JUDGE`) into a **Hybrid Audio-Native Evidence-Based Judge**:

1. **Deterministic Measurement Layer (Stages 1–3):** `speprove-analyzer` (on existing CPU VPS, `$0/hr`) produces exact word timestamps, pauses (`>= 0.25 s` and `>= 1.0 s`), Praat gender-independent F0 semitones & intensity, SNR/clipping, vowel `nPVI`, and raw CTC-GOP phone/word scores. `speprove-be` computes Bosker (2013) temporal fluency and quality flags.
2. **Spontaneous Pre-Filter (Layer 1, pure BE utility):** Before invoking Stage 4, `selectSpontaneousPronunciationEvidence` uses the already-installed `cmu-pronouncing-dictionary` (OOV check) + a closed-class English function-word set (~120 words) to remove weak-form function words and non-English proper nouns, computes a trimmed-mean `contentWordsAccuracy` baseline, and selects at most 8 high-confidence suspect words carrying only neutral `{ wordIndex, word, offsetSec, expectedIpa }` (strictly omitting noisy CTC `spokenIpa` to prevent confirmation bias).
3. **Audio-Native Reasoning & Cross-Verification (Layer 2, Stage 4):** Introduce `IJudgeProvider` (behind `JUDGE_PROVIDER=groq|gemini`, default `groq`). `GeminiAudioJudgeProvider` sends bounded learner audio + compacted Prompt v2 (~2.4k tokens) + inline pause-annotated transcript + `AttemptAnalysis.features` + neutral suspect pointers to `gemini-3.5-flash-lite` (`temperature: 0`, `thinkingLevel: LOW`). Gemini listens directly to the audio, rejects false positives from connected speech/linking/proper nouns, confirms genuine audible errors with natural Vietnamese explanations, scores `accuracy`/`fluency`/`prosody` (0–100), and grades all four IELTS criteria (`FC`, `PR`, `LR`, `GRA`).
4. **Deterministic BE Guardrails & Idempotent Reconciliation:** `EvaluatorResponseParser` + `ScoringGuardrailService` validate all outputs, align verbatim `spanText`, compute `overall` deterministically (nearest `0.5`), enforce short-answer and quality-flag guardrails, and reconcile confirmed pronunciation errors onto `AttemptEvidence` while preserving immutable raw Stage 2 GOP fields for idempotent retries.

### 1.2. Alternatives Considered

| Alternative | Why Rejected |
| :--- | :--- |
| Keep text-only Groq LLM and train GOPT on `speechocean762` for Accuracy/Fluency/Prosody | `speechocean762` is short read-aloud speech (`<= 50` phones) without pitch/pause/rate inputs; GOPT fluency/prosody scores reflect read-aloud shortcuts rather than spontaneous IELTS speaking, and text-only LLM cannot hear connected speech or verify CTC false positives. |
| Pass raw CTC `spokenIpa` and `worstPhones` into Gemini's prompt | Live PoC (`test-sample-35fl.md`) proved severe confirmation bias: `gemini-3.5-flash-lite` parroted analyzer alignment bleed (`street -> /stuːd/`) and OOV mis-phonemization (`Chi -> /kaɪ/`). Stripping `spokenIpa` and using neutral timestamps eliminated false confirmations (`test-v2-35fl-low.md`, 0.0 variance across 3 runs). |
| Use regex mid-sentence capitalization alone to filter proper nouns | Fails on sentence-initial proper nouns (`"Hanoi is..."`) and lowercased loanwords (`"pho"`, `"banh mi"`), and wrongly excludes capitalized English words (`"Monday"`, `"English"`). Reusing `cmu-pronouncing-dictionary` OOV check solves all three cleanly with zero new dependencies. |
| Switch to SpeechSuper Pro / Speechace Premium / Azure Speech PA | Costs `$1.64–$3.53/audio-hour` (4.5–9x higher than Hybrid `$0.23–$0.39/hr`), locks feedback into black-box English templates, and still requires custom Vietnamese IELTS feedback. |
| Merge `FEATURES` into `PRONUNCIATION` stage | Saves only ~300 ms while coupling Praat failures to wav2vec2 retries, breaking independent stage versioning (`versions.features`) and clean single-responsibility boundaries. |
| Use `gemini-3.8-flash` or `gemini-2.5-pro` as default | `gemini-3.8-flash` (`$1.50 in / $7.50 out` from Jan 2027) and `2.5-pro` (`$10 out`) cost 3–10x more; PoC showed `gemini-3.5-flash-lite` (`$0.30 in / $2.50 out`, `thinkingLevel=LOW`) achieved 100% repeatable `7.0` bands at `$0.0024/answer`. Model stays configurable via `GEMINI_MODEL` for optional tier upgrades. |

## 2. End-to-End Sequence (`JUDGE_PROVIDER=gemini`)

```mermaid
sequenceDiagram
    participant Q as BullMQ Worker
    participant SR as StageRunner
    participant ASR as AsrStage (Groq turbo)
    participant PR as PronunciationStage (analyzer GOP)
    participant FEAT as FeaturesStage (analyzer Praat + BE)
    participant J as JudgeStage
    participant R2 as Cloudflare R2
    participant GM as GeminiAudioJudgeProvider (3.5-flash-lite)
    participant P as Parser + Guardrails

    Q->>SR: run(attemptId)
    SR->>ASR: Stage 1 (whisper-large-v3-turbo) -> rawText
    SR->>PR: Stage 2 (analyzer /v1/pronunciation) -> raw words, pauses, gop, npviVowel
    SR->>FEAT: Stage 3 (analyzer /v1/speech-features + BE fluency) -> state.features
    SR->>J: Stage 4 (JUDGE)
    J->>J: selectSpontaneousPronunciationEvidence(words, rawGop, cmudict)
    J->>J: formatTranscriptWithPauses(words, pauses)
    J->>R2: GET fresh presigned audio URL (bounded <= 15 MB)
    R2-->>J: audio buffer + mimeType
    J->>GM: judge({ audio, promptV2, model, thinkingLevel: LOW })
    GM-->>J: raw JSON + tokenUsage
    J->>P: parse + align spanText + apply BE guardrails + reconcile confirmed errors
    P-->>J: Evaluation + deliveryScores + reconciledPronunciation + warnings
    J->>SR: persist AttemptAnalysis + AttemptEvidence (raw GOP preserved)
```

## 3. Changes by File / Module

### 3.1. Configuration (`src/config/env.config.ts`) — AC1, AC2

- Add `GROQ_STT_MODEL: z.string().min(1).default('whisper-large-v3-turbo')`.
- Add `JUDGE_PROVIDER: z.enum(['groq', 'gemini']).default('groq')`.
- Add `GEMINI_API_KEY: z.preprocess((val) => (val === '' ? undefined : val), z.string().min(1).optional())`.
- Add `GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite')`.
- Add `GEMINI_THINKING_LEVEL: z.enum(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH']).default('LOW')`.
- Add `GEMINI_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000)`.
- In `superRefine`: require `GEMINI_API_KEY` when `JUDGE_PROVIDER === 'gemini'` and `!isTest`.
- Expose cleanly under `env.SCORING` (`STT_MODEL`, `JUDGE_PROVIDER`) and `env.GEMINI` (`API_KEY`, `MODEL`, `THINKING_LEVEL`, `TIMEOUT_MS`).

### 3.2. Constants & DI (`assessment.constants.ts`, `assessment.di.ts`) — AC2, AC6, AC11

- Add `JUDGE_PROVIDER = { GROQ: 'groq', GEMINI: 'gemini' } as const`.
- Add `ASSESSMENT_RESILIENCE.GEMINI_JUDGE = 'gemini-audio-judge'`.
- Add `GEMINI_JUDGE_LIMITS`:
  - `TEMPERATURE: 0`
  - `MAX_OUTPUT_TOKENS: 2048`
  - `CIRCUIT_FAILURE_THRESHOLD: 5`
  - `CIRCUIT_HALF_OPEN_AFTER_MS: 30_000`
  - `MAX_SUSPECT_WORDS: 8`
  - `SUSPECT_WORD_SCORE_THRESHOLD: 58`
  - `SUSPECT_PHONE_GOP_THRESHOLD: -5.5`
  - `SUSPECT_EDIT_PHONE_GOP_THRESHOLD: -4.5`
  - `TRIMMED_MEAN_DROP_RATIO: 0.1`
  - `SHORT_ANSWER_CAP_WORD_COUNT: 12`
  - `SHORT_ANSWER_MAX_BAND: 4`
  - `PROMPT_VERSION: 'evidence-audio-v1'`
- Add `ASSESSMENT_TOKENS.IJudgeProvider = Symbol('IJudgeProvider')` (keeping `ILLMProvider` intact for `GroqLLMProvider` and any text-only callers).
- Register `GeminiAudioJudgeProvider` when `env.SCORING.JUDGE_PROVIDER === JUDGE_PROVIDER.GEMINI`, else `GroqTextJudgeProvider` (thin adapter wrapping `GroqLLMProvider`).

### 3.3. Stage 1 STT Model Upgrade (`adapters/stt/groq-stt.provider.ts`) — AC1

- Replace hardcoded `'whisper-large-v3'` with `env.SCORING.STT_MODEL` (default `'whisper-large-v3-turbo'`).
- Keep `verbose_json`, `temperature: 0`, `avgLogprob`, and `maxCompressionRatio` extraction unchanged.

### 3.4. Spontaneous Pronunciation Pre-Filter & Inline Pause Formatter — AC3, AC4, AC10, AC14

Create two small, pure, zero-I/O utilities in `src/modules/assessment/adapters/evaluator/`:

1. **`spontaneous-pronunciation.util.ts`:**
   - Reuses `{ dictionary as cmudict } from 'cmu-pronouncing-dictionary'` (same normalization rules as `syllable-counter.util.ts`) to expose `isKnownEnglishWord(word)`.
   - Maintains a `CLOSED_CLASS_FUNCTION_WORDS` `ReadonlySet<string>` (~120 English determiners, prepositions, pronouns, auxiliaries, conjunctions, contractions, and conversational fillers).
   - `selectSpontaneousPronunciationEvidence(words, pronunciation)`:
     - Always reads **immutable raw measurements** (`word.phonemes[].gop`, `gopToScore100(meanPhoneGop)` or raw `word.score` when phonemes absent — never reading previously-reconciled `errorType`).
     - Classifies each word: `isFunctionWord` (in `CLOSED_CLASS_FUNCTION_WORDS` or length `<= 2`) and `isOov` (`!isKnownEnglishWord(word)`).
     - Computes `contentWordsAccuracy` via **10% lower-tail trimmed mean** over eligible English content words (immune to 1–2 alignment outliers or loanwords).
     - Selects up to `GEMINI_JUDGE_LIMITS.MAX_SUSPECT_WORDS` (`8`) lowest-scoring eligible content words that have `wordScore < 58` (or `wordGop <= -12`) AND at least one phoneme with `gop <= -5.5` (or non-match edit with `gop <= -4.5`).
     - Emits neutral pointers `{ wordIndex, word, offsetSec, expectedIpa }` — **strictly excluding `spokenIpa` and `worstPhones`**.
2. **`pause-transcript.util.ts`:**
   - `formatTranscriptWithPauses(words, pauses)`: produces an annotated prompt-only transcript inserting `[pause X.Xs]` after words whose `afterWordIndex` matches a pause `>= 0.25 s` (Bosker et al., 2013), while keeping `scoringText` unmodified for exact `spanText` alignment.

### 3.5. Compact Natural Prompt v2 (`evaluator-prompt.builder.ts`, `rubric.constants.ts`) — AC5

- Add `PRONUNCIATION_RUBRIC` (Bands 1–9 concise anchors covering intelligibility, segmental clarity, word/sentence stress, rhythm/nPVI, and intonation/F0) to `rubric.constants.ts`.
- Compact `TRANSCRIPT_SCORING_GUIDANCE` and band descriptors to eliminate repeated rules (target static prompt `~2,200–2,800` tokens, down ~50% from v1).
- Update `EvaluatorPromptBuilder.build(input)`:
  - Accepts `mode: 'audio-native' | 'text-only'`, `features` (`SpeechFeaturesRecord | null`), `pauseAnnotatedTranscript`, and `spontaneousPronunciation` (`contentWordsAccuracy`, `accentMatched`, `npviVowel`, `suspectWordsToListen`).
  - Removes all legacy Azure-only text (`"Do not score pronunciation..."`, `"built from Azure..."`).
  - Embeds only `PART_GUIDANCE[input.part]`.
  - In `audio-native` mode:
    - Instructs the model to **listen directly to the audio first**, treat connected speech/linking/weak forms/proper nouns as acceptable, and **default to rejecting** `suspectWordsToListen` unless a genuine audible mispronunciation is clearly heard (never inventing distortions).
    - Requests `scores: { accuracy, fluency, prosody }` (`0..100`), all four IELTS criteria (`fluency`, `pronunciation`, `lexical`, `grammar`), and `verifiedPronunciationErrors` (plus up to 3 `additionalAudibleErrors`).
  - Replaces the 50-line negative prohibition wall with crisp, concrete coaching rules + **2 compact few-shot examples** contrasting robotic boilerplate vs natural Vietnamese IELTS tutor feedback (every strength/limitation must cite a specific phrase, structure, or pronunciation detail from the answer, and `limitations` strictly focus on range/variety or systemic patterns rather than duplicating individual span errors already listed in `issues`).
  - Keeps strict `spanText` verbatim rule, `severity: "minor" | "major"`, `confidence: 0..1`, `strengths: []` for band `<= 5`, and anti-contradiction rule.

### 3.6. Audio-Native Judge Adapter (`adapters/judge/`) — AC6, AC7, AC11

Create `src/modules/assessment/adapters/judge/`:
- `judge.provider.interface.ts`:
  - `IJudgeProvider`: `readonly providerName: 'groq' | 'gemini'`, `readonly model: string`, `readonly supportsAudio: boolean`, `evaluate(request: JudgeRequest): Promise<JudgeRawResult>`.
  - `JudgeRequest`: `{ prompt: string; audio?: { buffer: Buffer; mimeType: string } }`.
  - `JudgeRawResult`: `{ rawText: string; tokenUsage?: TokenUsage; model: string; provider: 'groq' | 'gemini' }`.
- `gemini-audio-judge.provider.ts`:
  - Uses native `fetch` (Node 24) against `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` with `x-goog-api-key` header (never putting API key in URL query strings so it can never leak into access/error logs!).
  - Wrapped in `ResilienceClient` (`ASSESSMENT_RESILIENCE.GEMINI_JUDGE`, timeout `env.GEMINI.TIMEOUT_MS`, circuit breaker 5 failures / 30 s half-open).
  - Sends `inlineData` (base64 audio + detected MIME type) + text `prompt`, `generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 2048, thinkingConfig: { thinkingLevel } }`.
  - Parses `usageMetadata` into `{ audioTokens, textTokens, cachedTokens, outputTokens, thoughtsTokens }` and maps HTTP status codes (`429`, `500`, `503`, `401`, `403`, `400`) into typed provider errors recognized by `classifyFailure`.
- `groq-text-judge.provider.ts`:
  - Thin wrapper delegating `prompt` to existing `GroqLLMProvider`, returning `supportsAudio = false` so `JUDGE_PROVIDER=groq` works identically with zero regressions.

### 3.7. Bounded Audio Loader, Parser, Guardrails & Stage 4 (`judge.stage.ts`, `evaluator-response.parser.ts`, `scoring-guardrail.util.ts`) — AC6, AC8, AC9, AC10, AC12, AC13

- **`JudgeStage`:**
  - Builds `pauseAnnotatedTranscript` from `state.words` + `state.pauses` and `spontaneousPronunciation` from raw `state.pronunciation[0]` + `state.words`.
  - When `judgeProvider.supportsAudio` is `true`, requests a fresh download URL from `IAudioUrlProvider` and reads audio into a bounded buffer (`<= AUDIO_GATE_LIMITS.MAX_AUDIO_BYTES`, reusing bounded-stream logic, releasing the reference immediately after the call).
  - Passes `state.features` (Praat F0/intensity, temporal fluency, `qualityFlags`) and `spontaneousPronunciation` into `LLMEvaluator`.
  - Records `state.judgements = [toJudgement(...)]`, `state.versions.judge = { provider, model, promptVersion }`, and reconciles `state.pronunciation[0]` (`scores`, `words[].errorType`, preserving `rawScores` and `rawErrorType`).
  - Logs summary token usage (`audioTokens`, `textTokens`, `outputTokens`, `thoughtsTokens`, `provider`, `model`) without logging audio bytes or transcripts.
- **`EvaluatorResponseParser` + `scoring-guardrail.util.ts`:**
  - Parses all four criteria (`fluency`, `pronunciation`, `lexical`, `grammar`), `deliveryScores` (`accuracy`, `fluency`, `prosody`), and `verifiedPronunciationErrors` / `additionalAudibleErrors`.
  - When `pronunciation.band` is present from audio-native judge, uses it (clamped `1..9`); when absent (text-only `groq` mode), falls back to `RuleBasedScorer.pronunciation(input)`.
  - Matches `verifiedPronunciationErrors` back to real `assessmentWords` indices (discarding any hallucinated word absent from the transcript and appending a warning).
  - Applies deterministic BE guardrails:
    1. `overall` = mean of 4 integer bands rounded to nearest `0.5`.
    2. Extreme shortness (`wordCount < 12`): cap `lexical.band` and `grammar.band` at `4`.
    3. Low-band strengths rule: clear `strengths` (`[]`) for any criterion with `band <= 5`.
    4. Severe audio/ASR quality flags (`LOW_SNR`, `CLIPPED`, `LOW_ASR_CONFIDENCE`): cap `confidence <= 0.6` and surface warning so `Attempt.summary.estimated` reflects degraded evidence.
    5. Objective fluency sanity check: if `longPauseCount >= 4` and `meanLengthOfRunWords < 4.5` on a turn `>= 20 s`, cap `fluency.band <= 6`.
    6. Confirmed pronunciation error reconciliation: `pronunciation[0].words[].errorType` is set to `'Mispronunciation'`/`'Omission'` only for audio-confirmed words; rejected/non-confirmed words are reset to `errorType: 'None'` and display `score` lifted to `>= 80` (so FE `soundMark` clears false yellow/red highlights immediately), while immutable `rawScore`, `rawErrorType`, and raw phoneme `gop` remain intact.

## 4. Security & Privacy

- `GEMINI_API_KEY` is sent strictly in the `x-goog-api-key` HTTP header (never in URLs or logs) and validated at boot only when `JUDGE_PROVIDER === 'gemini'`.
- Presigned R2 audio URLs are fetched fresh inside `JudgeStage` (never persisted in BullMQ jobs or MongoDB).
- Production deployments must use Gemini API Paid Tier (DPA zero-training guarantee) and configure Google Cloud Budget Alerts.

## 5. Concurrency & Retry Idempotency

- `StageRunner` skips `ASR`, `PRONUNCIATION`, and `FEATURES` once `DONE`, retrying only `JUDGE` up to `STAGE_MAX_TRIES = 2`.
- Because `selectSpontaneousPronunciationEvidence` derives suspect words strictly from immutable Stage 2 raw fields (`words[].phonemes[].gop`, `gopMean`, and `rawScores`/`rawErrorType`) and never from Stage 4's reconciled `errorType`, a retry of `JUDGE` always produces the exact same prompt input and leaves no duplicate entries in `judgements` or `pronunciation`.

## 6. Data Changes & Backward Compatibility

- Additive optional fields only on `AttemptAnalysis.judgements[]` (`provider`, `deliveryScores`, `pronunciationVerifications`, `tokenUsage`) and `AttemptEvidence.pronunciation[]` (`rawScores`, `words[].rawErrorType`).
- **Zero migration required:** All legacy MongoDB documents (`source: 'AZURE'` or `'GOP'`, text-only Groq judgements without `deliveryScores`/`pronunciation.strengths`) continue to deserialize and render through `AssessmentService.getResult` with zero changes.

## 7. Frontend & Infra Impact

- **`speprove-fe`:** Zero required changes in PR 1. Existing UI already renders `pronunciationScores` (`accuracyScore`, `fluencyScore`, `prosodyScore`), `wordAssessments[].errorType`, and `evaluation.pronunciation` (`band`, `strengths`, `limitations`, `issues`).
- **`speprove-infra`:** Document `GROQ_STT_MODEL`, `JUDGE_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, and `GEMINI_TIMEOUT_MS` in `.env.be.example` (defaulting `JUDGE_PROVIDER=groq` until staging verification passes).

## 8. Verification Matrix

| AC | Verification |
| :--- | :--- |
| AC1 | `groq-stt.provider.test.ts` verifying configurable `GROQ_STT_MODEL` (default `whisper-large-v3-turbo`) and compression-ratio guard. |
| AC2 | `env.config` validation unit test (`JUDGE_PROVIDER=gemini` requires `GEMINI_API_KEY` outside test; defaults verified). |
| AC3 | `spontaneous-pronunciation.util.test.ts` verifying closed-class function-word exclusion, CMUdict OOV exclusion (`Chi`, `Hanoi`, `Pho` excluded; `Monday`, `English`, `people` included), trimmed-mean outlier resistance, clear-phone threshold, max-8 cap, and zero `spokenIpa` leakage. |
| AC4 | `pause-transcript.util.test.ts` verifying inline `[pause X.Xs]` markers at `>= 0.25 s` boundaries without mutating `scoringText`. |
| AC5 | `evaluator-prompt.builder.test.ts` verifying Prompt v2 length/sections, active `PART_GUIDANCE`, embedded `state.features`, anti-bias audio rules, zero legacy Azure wording, and snapshot update. |
| AC6, AC7 | `gemini-audio-judge.provider.test.ts` + `classify-failure.util.test.ts` verifying `x-goog-api-key` header, `thinkingLevel`, `usageMetadata` parsing, `429`/`503`/`500`/timeout retry classification, and `401`/`403`/`400` non-retryable fail-closed mapping. |
| AC8, AC9 | `evaluator-response.parser.test.ts` + `scoring-guardrail.util.test.ts` verifying 4-criterion parsing, delivery scores `0..100`, verified-error alignment, hallucinated-word rejection, shortness cap, low-band empty strengths, quality-flag confidence cap, and deterministic `overall`. |
| AC10–AC14 | `judge.stage.test.ts` + `scoring-flow.test.ts` integration tests covering both `gemini` and `groq` providers, bounded audio download, reconciled `words[].errorType` with immutable raw GOP, `JUDGE` retry idempotency, fail-closed atomic refund, and legacy attempt compatibility in `AssessmentService.getResult`. |
| AC15, AC16 | `pnpm check`, `pnpm build`, `pnpm test`, and manual doc review + owner golden-set evaluation (Band 4.5–8.0) on staging. |
