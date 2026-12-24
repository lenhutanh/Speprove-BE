# Evidence-Based Audio-Native Scoring: Requirements

Ticket `feat/evidence-based-scoring` (backlog row 21, fourth and final ticket of [scoring-pipeline-v2](../scoring-pipeline-v2/design.md), following `feat/audio-quality-gate`, `feat/speech-features`, and `feat/gop-pronunciation`). Scope: `speprove-be` (`assessment` module and `env.config.ts`) and `speprove-infra` (`.env.be.example` documentation). Keeps the existing S1 gate + four-stage pipeline (`ASR -> PRONUNCIATION -> FEATURES -> JUDGE`) intact, requires zero changes to `speprove-analyzer` or `speprove-fe`, and preserves full backward compatibility for legacy attempts and future scripted/single-word practice.

## 1. Goal

Upgrade Stage 1 (`ASR`) and Stage 4 (`JUDGE`) so that spontaneous IELTS Speaking answers are scored accurately without 1-to-1 read-aloud false positives, producing all three speech delivery scores (`accuracy`, `fluency`, `prosody`), all four IELTS criteria (`FC`, `PR`, `LR`, `GRA`) with natural Vietnamese coaching feedback, and audio-verified word-level pronunciation diagnostics at ~4.5–7x lower cost than Azure Speech Pronunciation Assessment.

## 2. Context & Decisions

1. **Current gaps in v1 `JUDGE`:**
   - Stage 1 uses `whisper-large-v3` (`$0.111/audio-hour`) instead of `whisper-large-v3-turbo` (`$0.04/audio-hour`).
   - Stage 3 (`FEATURES`) extracts Praat gender-independent F0/intensity, SNR, clipping, and Bosker (2013) temporal fluency (`syllableSpeechRate`, `articulationRate`, `pauseRatePerMin`, `meanPauseDurationSec`, `MLR` on pauses ≥ 0.25 s, `qualityFlags`), but `JudgeStage` does not pass `state.features` to the evaluator.
   - Stage 4 (`JUDGE`) is text-only (`GroqLLMProvider` with `openai/gpt-oss-120b`), cannot hear audio intonation, connected speech, or hesitation, leaves `evaluation.pronunciation` to `RuleBasedScorer` without strengths/limitations or error verification, and uses a ~5,000-token prompt with repetitive prohibitions that produces stiff, bureaucratic Vietnamese feedback.
   - Stage 2 (`PRONUNCIATION`) with `PRONUNCIATION_PROVIDER=gop` flags every word with `score < 60`, producing high false positives on spontaneous speech (function-word weak forms such as `it's`/`or`, out-of-vocabulary proper nouns such as `Chi` in `Ho Chi Minh`, and CTC boundary bleed such as `street food`).
2. **Keep the four-stage pipeline unchanged (`D1`):** Keep `ASR -> PRONUNCIATION -> FEATURES -> JUDGE` (`StageRunner`, BullMQ retries, Socket.io events, and FE stepper remain untouched). Preserve raw Stage 2 measurements (`words`, `pauses`, `gopMean`, per-phoneme `gop`, `expectedIpa`) so Stage 4 retries remain 100% idempotent and future single-word/scripted practice can reuse `speprove-analyzer` directly.
3. **Two-layer spontaneous pronunciation filtering (`D2`):**
   - **Layer 1 (BE deterministic pre-filter):** Exclude closed-class English function words (~120 words) and out-of-vocabulary (OOV) non-English/proper-noun tokens (checked via existing `cmu-pronouncing-dictionary`) when selecting spontaneous pronunciation suspects and computing a trimmed-mean `contentWordsAccuracy` baseline. Never send noisy raw `spokenIpa` from CTC alignment to the judge.
   - **Layer 2 (Audio-native verification):** Send only neutral suspect pointers (`word`, `offsetSec`, `expectedIpa`) together with the original audio to the audio-native judge so it listens independently and marks each suspect `confirmed`, `rejected_clear_or_linked`, or `rejected_asr_or_proper_noun`.
4. **Provider switch & model configurability (`D3`):** Introduce `JUDGE_PROVIDER` (`groq | gemini`, default `groq` until staging validation completes) and config-driven `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) and `GEMINI_THINKING_LEVEL` (default `LOW`), so Google model deprecations require only an env update and production can roll back to `groq` instantly.
5. **Commercial compliance & cost controls (`D4`):** Production uses Gemini API Paid Tier (zero-training DPA, high RPM). Enforce `temperature: 0`, capped `maxOutputTokens`, bounded audio download (`<= MAX_AUDIO_BYTES`), and persist `tokenUsage` telemetry on `AttemptAnalysis.judgements` for per-attempt cost monitoring.
6. **Concise natural Prompt v2 (`D5`):** Refactor the judge prompt from ~5,000 tokens down to ~2,200–2,800 tokens by deduplicating repeated rules, keeping IELTS Spoken English principles, Part-specific guidance, anti-contradiction, and verbatim `spanText` alignment, adding inline measured pause markers (≥ 0.25 s), Pronunciation rubric anchors, anti-sycophancy audio rules, and high-quality few-shot examples for natural, evidence-backed Vietnamese tutor feedback.
7. **Deterministic BE guardrails (`D6`):** BE owns final `overall` rounding (nearest `0.5`), extreme-shortness band caps, confidence adjustment / `estimated` flagging under severe `qualityFlags`, verified-word reconciliation against transcript tokens (preventing hallucinated word errors), and fail-closed retry/refund behavior through `StageRunner`.

## 3. User Stories

- As a learner practicing IELTS Speaking, I want natural connected speech, weak forms, and Vietnamese proper nouns not to be falsely marked red, while genuine audible pronunciation mistakes (dropped endings, mispronounced content words, wrong stress) are clearly pointed out with specific, natural Vietnamese advice.
- As a learner, I want my speaking result to report all three delivery scores (`accuracyScore`, `fluencyScore`, `prosodyScore`) and all four IELTS criteria (including Pronunciation strengths and limitations), grounded in my actual voice rather than only my transcript.
- As the system owner, I want per-attempt AI scoring cost to stay around `$0.23–$0.39` per audio hour (~4.5–7x below Azure + Groq), with per-attempt token usage recorded and an instant env flag (`JUDGE_PROVIDER=gemini|groq`) to roll back if needed.
- As a developer, I want Stage 2 (`PRONUNCIATION`) to keep raw acoustic/GOP data immutable for idempotent retries and future single-word practice, while Stage 4 (`JUDGE`) cleanly consumes `state.features` and audio behind an explicit adapter interface.

## 4. Configuration & Data Contracts

### 4.1. New Environment Variables (`src/config/env.config.ts`)

| Variable | Type & Default | Validation Rule |
| :--- | :--- | :--- |
| `GROQ_STT_MODEL` | `string`, default `'whisper-large-v3-turbo'` | Non-empty string |
| `JUDGE_PROVIDER` | `'groq' \| 'gemini'`, default `'groq'` | Enum |
| `GEMINI_API_KEY` | `string \| undefined` | Required when `JUDGE_PROVIDER === 'gemini'` outside `NODE_ENV === 'test'` |
| `GEMINI_MODEL` | `string`, default `'gemini-3.5-flash-lite'` | Non-empty string |
| `GEMINI_THINKING_LEVEL` | `'MINIMAL' \| 'LOW' \| 'MEDIUM' \| 'HIGH'`, default `'LOW'` | Enum |
| `GEMINI_TIMEOUT_MS` | `number`, default `60000` | Positive integer |

### 4.2. Additive Persistence Fields (Zero Migration Required)

- `AttemptAnalysis.judgements[]` (additive optional fields):
  - `provider?: 'groq' | 'gemini'`
  - `deliveryScores?: { accuracy?: number; fluency?: number; prosody?: number }`
  - `pronunciationVerifications?: Array<{ wordIndex?: number; word: string; status: 'confirmed' | 'rejected_clear_or_linked' | 'rejected_asr_or_proper_noun'; errorCategory: string; expectedIpa?: string; heardDetail?: string; reasonVi?: string }>`
  - `tokenUsage?: { audioTokens?: number; textTokens?: number; cachedTokens?: number; outputTokens?: number; thoughtsTokens?: number }`
- `AttemptEvidence.pronunciation[]` (additive optional fields, preserving raw GOP):
  - `rawScores?: { pron?: number; accuracy?: number; contentAccuracy?: number }`
  - `words[].rawScore?: number` and `words[].rawErrorType?: string` (preserves raw Stage 2 score/classification before Stage 4 audio reconciliation so rejected false positives stop triggering FE yellow/red highlights `< 80` / `< 60` without losing raw GOP data)
- Public REST API (`GET /api/v1/attempt/:id`): **no breaking shape change**. Existing `pronunciationScores` (`pronScore`, `accuracyScore`, `fluencyScore`, `prosodyScore`), `wordAssessments[].errorType`, and `evaluation.pronunciation` (`band`, `confidence`, `strengths`, `limitations`, `issues`) are populated cleanly from the reconciled result.

## 5. Acceptance Criteria

| # | WHEN | THEN |
| :--- | :--- | :--- |
| AC1 | `AsrStage` transcribes an attempt with default env | `GroqSTTProvider` uses `env.SCORING.STT_MODEL` (default `'whisper-large-v3-turbo'`), records the exact model in `AttemptAnalysis.asr.model` and `versions.asr.model`, and keeps `avgLogprob` and `maxCompressionRatio > 2.4` guard behavior unchanged. |
| AC2 | `env.config.ts` validates startup configuration | `JUDGE_PROVIDER` defaults to `'groq'`; when `JUDGE_PROVIDER === 'gemini'` outside `NODE_ENV === 'test'`, missing `GEMINI_API_KEY` fails startup validation cleanly. `GEMINI_MODEL` and `GEMINI_THINKING_LEVEL` are read from env with safe defaults. |
| AC3 | `selectSpontaneousPronunciationEvidence` runs on Stage 2 GOP words and transcript | Closed-class English function words (~120 words) and CMUdict OOV tokens (e.g., `Chi`, `Hanoi`, `Pho`) are excluded from spontaneous suspect candidates; English dictionary words (e.g., `Monday`, `English`, `people`) remain eligible; `contentWordsAccuracy` uses trimmed-mean GOP (resistant to 1–2 alignment outliers); candidates require both low word score and at least one clear-error phoneme (`gop <= -5.5`), capped at 8 suspects, and **omit raw `spokenIpa`**. |
| AC4 | `formatTranscriptWithPauses` formats `scoringText` with `AttemptEvidence.pauses` | Pauses `>= 0.25 s` are inserted as concise inline duration markers (e.g. `[pause 0.6s]`) at the exact `afterWordIndex` boundary for the judge prompt without altering stored `AttemptAnalysis.asr.scoringText` or breaking `spanText` alignment. |
| AC5 | `EvaluatorPromptBuilder` builds Prompt v2 for `gemini` (audio-native) or `groq` (text-only) | Static prompt size is compacted (<= 3,000 tokens without transcript), includes only the active `PART_GUIDANCE[part]`, removes obsolete Azure-only wording, embeds `AttemptAnalysis.features` (Praat F0/intensity, temporal fluency, `npviVowel`, `qualityFlags`), includes anti-bias audio verification instructions + Pronunciation band anchors + natural Vietnamese coaching few-shot examples, and retains Spoken English principles and verbatim `spanText` rules. |
| AC6 | `JUDGE_PROVIDER === 'gemini'` and `JudgeStage` executes | `JudgeStage` obtains a fresh presigned URL from `IAudioUrlProvider`, downloads bounded audio bytes (`<= AUDIO_GATE_LIMITS.MAX_AUDIO_BYTES`, failing closed if oversized or unreadable), invokes `GeminiAudioJudgeProvider` (`ResilienceClient` named `ASSESSMENT_RESILIENCE.GEMINI_JUDGE`, `temperature: 0`, configured `GEMINI_MODEL` and `GEMINI_THINKING_LEVEL`, `responseMimeType: 'application/json'`), and records `tokenUsage` and `versions.judge`. |
| AC7 | `GeminiAudioJudgeProvider` returns transient (`429`, `500`, `503`, timeout, network) or non-retryable (`400`, `401`, `403`, invalid payload) errors | `classifyFailure` maps them to the existing `SCORING_FAILURE` catalog (`PROVIDER_RATE_LIMITED`, `PROVIDER_UNAVAILABLE`, `PROVIDER_TIMEOUT`, `PROVIDER_AUTH_OR_QUOTA`, `PROVIDER_REJECTED`, `OUTPUT_INVALID`); `StageRunner` retries transient/output-invalid failures at most once (`STAGE_MAX_TRIES = 2`), then fails closed at `STAGE.JUDGE` and refunds credits atomically via `RefundService`. |
| AC8 | `EvaluatorResponseParser` parses a valid audio-native Gemini response | Validates integer bands `1..9` for `fluency`, `pronunciation`, `lexical`, `grammar`, delivery scores `0..100` for `accuracy`, `fluency`, `prosody`, `confidence` `0..1`, `strengths`/`limitations` (including `pronunciation`), verbatim `lexical`/`grammar` `issues` aligned via `_alignEvaluation`, and `verifiedPronunciationErrors` matched back to real word indices (dropping hallucinated words absent from transcript). |
| AC9 | BE guardrails run in `EvaluatorResponseParser` / `ScoringGuardrailService` | BE deterministically computes `overall` (mean of 4 bands rounded to nearest `0.5`); enforces extreme-shortness range caps (`wordCount < 12` caps LR/GRA <= 4); prevents `strengths` on bands `<= 5`; lowers `confidence` and sets `estimated = true` when severe `qualityFlags` (`LOW_SNR`, `CLIPPED`, `LOW_ASR_CONFIDENCE`) or bypassed S1 gate are present; prevents contradictory fluency/pronunciation scores when objective metrics show severe breakdown. |
| AC10 | Stage 4 reconciles verified pronunciation results into `PipelineState` | Updates user-facing `pronunciation[0].scores` (`accuracy`, `fluency`, `prosody`, `pron`) from the verified delivery scores and reconciles `words[].errorType` and display `words[].score` so only `confirmed` errors trigger FE yellow/red highlights (non-confirmed/rejected words become `errorType: 'None'` with display `score >= 80`), while preserving immutable `rawScores`, `rawScore`, `rawErrorType`, `gopMean`, and per-phoneme `gop` so retrying `JUDGE` produces identical inputs. |
| AC11 | `JUDGE_PROVIDER === 'groq'` (default) | Existing `GroqLLMProvider` text-only path continues to work cleanly with `AttemptAnalysis.features` included in the prompt, `RuleBasedScorer` fallback when LLM does not return a pronunciation band, and zero calls to Gemini or R2 audio download in `JudgeStage`. |
| AC12 | `AssessmentService.getResult` reads new Gemini-scored attempts AND legacy Azure/Groq attempts | Returns complete `evaluation` (including `pronunciation.strengths`/`limitations`/`issues`), `pronunciationScores` (`accuracyScore`, `fluencyScore`, `prosodyScore`, `pronScore`), and clean `wordAssessments` for new attempts, while remaining 100% backward-compatible with historical MongoDB records lacking the new optional fields. |
| AC13 | `StageRunner` retries `JUDGE` after a first-attempt failure | `ASR`, `PRONUNCIATION`, and `FEATURES` are skipped (`DONE`); `JUDGE` reads immutable raw GOP data (never previously mutated `errorType`) and fetches a fresh presigned audio URL (never cached in job/DB). |
| AC14 | `GopPronunciationAssessmentProvider` raw measurements remain intact | Raw per-word and per-phoneme GOP scores, `expectedIpa`, `spokenIpa`, and `editOp` remain untouched in Stage 2 so future single-word/scripted practice can reuse `speprove-analyzer /v1/pronunciation` directly without changes. |
| AC15 | `pnpm check`, `pnpm build`, and `pnpm test` run on `speprove-be` | All unit and integration tests pass with zero lint/type errors, covering `selectSpontaneousPronunciationEvidence`, `formatTranscriptWithPauses`, `EvaluatorPromptBuilder`, `GeminiAudioJudgeProvider`, `EvaluatorResponseParser` + guardrails, `JudgeStage` retry idempotency, and fail-closed refunds. |
| AC16 | Living docs and infra examples are updated | `speprove-be/docs/04-business-logic/01-ai-scoring.md`, `03-architecture/06-data-dictionary.md`, `09-operations/01-configuration-reference.md`, `layout-and-index.md`, `speprove-be/.env.example`, and `speprove-infra/.env.be.example` accurately document `JUDGE_PROVIDER`, `GROQ_STT_MODEL`, `GEMINI_*`, and the audio-native `JUDGE` flow. |

## 6. Non-Functional Criteria

- **Cost:** Target `~$0.23–$0.39` per audio hour (`$0.04` Groq `whisper-large-v3-turbo` + `$0` VPS `speprove-analyzer` + `~$0.19–$0.35` Gemini `gemini-3.5-flash-lite` Paid Tier at `thinkingLevel=LOW`), logged via `tokenUsage` per attempt.
- **Latency:** Stage 4 Gemini audio-native call `p50 <= 5 s`, `p95 <= 12 s` for 15–120 s compressed webm/m4a answers; resilience timeout `60_000 ms` (`GEMINI_TIMEOUT_MS`).
- **Memory & Security:** Audio downloaded in `JudgeStage` is bounded to `AUDIO_GATE_LIMITS.MAX_AUDIO_BYTES` (15 MB) and released immediately after the Gemini HTTP call completes; presigned URLs and `GEMINI_API_KEY` are never logged or persisted; audio bytes are sent only to Gemini Paid Tier in production (zero-training DPA).
- **Determinism:** `temperature: 0` with rubric anchors and deterministic BE `overall` / guardrail calculations; target run-to-run overall variance `<= 0.5` band on 3 repeats (measured `0.0` band variance in PoC `test-v2-35fl-low`).

## 7. Out of Scope

- Changing `speprove-analyzer` Python code (`g2p.py` weak-form / word-stress enhancement is deferred to a separate follow-up PR so PR 1 stays strictly focused on `speprove-be`).
- Building a separate single-word pronunciation practice REST endpoint (enabled cleanly by keeping Stage 2 raw measurements intact, to be specified in its own feature ticket).
- Switching production default `JUDGE_PROVIDER` from `groq` to `gemini` before completing the owner's multi-clip golden-set evaluation (Band 4.5–8.0) on staging.
- Frontend UI redesign (existing FE result screens already consume `pronunciationScores`, `wordAssessments`, and `evaluation.pronunciation`).
