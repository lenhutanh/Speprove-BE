# GOP Pronunciation Assessment: Requirements

Ticket `feat/gop-pronunciation` (backlog row 21, third scoring-v2 spec after `feat/audio-quality-gate` and `feat/speech-features`). Implements Stage 2 (`PRONUNCIATION`) of [scoring-pipeline-v2](../scoring-pipeline-v2/design.md). Scope: `speprove-analyzer` (`POST /v1/pronunciation`, standalone Colab ONNX export & `speechocean762` benchmark scripts), `speprove-be` (`assessment` module: rename stage `AZURE` -> `PRONUNCIATION`, provider switch `azure | gop`, analyzer pronunciation client, GOP adapter owning BE score mapping & thresholds, `AttemptEvidence` extension), `speprove-fe` (stage label & constant update with legacy `'AZURE'` fallback), and `speprove-infra` (read-only model volume mount, SHA-256 verified sync from private R2 bucket `speprove-models`, and container memory budget).

## 1. Goal

Deliver a self-hosted, CPU-runnable, scientifically grounded pronunciation assessment engine (CTC-based GOP-SA/GOP-SF + `espeak-ng` `en-us`/`en-gb` dual-accent matching + Needleman–Wunsch phone error diagnostics + vowel `nPVI` rhythm) inside `speprove-analyzer`, wire it into `speprove-be` behind a single `PRONUNCIATION` stage and `PRONUNCIATION_PROVIDER=azure|gop` flag (default `azure` per Decision D7 until the `speechocean762` benchmark passes), and keep zero-external-API runtime cost for Stage 2 once switched to GOP.

## 2. Context & Decisions

1. **Single pronunciation stage (`PRONUNCIATION`):** Stage 2 is renamed from `STAGE.AZURE` to `STAGE.PRONUNCIATION` (`PronunciationStage`). Azure is one provider (`azure`), not a stage name. Existing MongoDB documents containing stage name `'AZURE'` or `failure.stage === 'AZURE'` remain readable on both BE and FE.
2. **Feature-flagged cutover (Decision D7):** `PRONUNCIATION_PROVIDER` (`azure | gop`) defaults to `azure` so production stays on the verified baseline until the offline `speechocean762` benchmark confirms acceptable utterance/phone correlation and calibrated GOP-to-100 mapping.
3. **Measurement vs decision boundary (Decision D2):** `speprove-analyzer` returns raw deterministic measurements (`gopMean`, `gopStd`, per-word/per-phone raw `gop`, aligned `expectedIpa`/`spokenIpa`, phone alignment edits, timestamps, `npviVowel`, `accentMatched`) and never computes IELTS bands or 0–100 pedagogical scores. `speprove-be` owns all thresholds, GOP-to-0..100 mapping parameters, and `errorType` severity cutoffs in `GOP_PRONUNCIATION_LIMITS`.
4. **Decoupled model lifecycle & zero runtime egress:** The quantized ONNX int8 model (~315 MB) is exported once via a standalone Colab script (keeping `torch`/`transformers` out of `speprove-analyzer`'s `pyproject.toml`) and stored as an immutable versioned artifact in a dedicated private Cloudflare R2 bucket (`speprove-models`). Only `vocab.json` (~5 KB) and the `.sha256` lock file are committed in Git. `speprove-analyzer` loads the model from local `PRONUNCIATION_MODEL_PATH`, verifies SHA-256 on startup, and performs **zero network requests and zero temporary audio files on disk**.
5. **In-memory audio streaming:** `speprove-be` fetches the audio bytes from a fresh R2 presigned URL and posts `multipart/form-data` (`audio` + `referenceText`) to `POST /v1/pronunciation`. `speprove-analyzer` parses the bounded payload in memory, pipes audio through `ffmpeg` (`stdin` -> `stdout` PCM16), and feeds `numpy` tensors directly into `onnxruntime` without writing audio files to disk.
6. **Fail-closed worker semantics (Decision D6):** Any unrecoverable failure during `PRONUNCIATION` (after `StageRunner`'s single transient retry) stops downstream `FEATURES` and `JUDGE` calls, records `failure.stage = 'PRONUNCIATION'`, marks `Attempt` `FAILED`, and refunds credits atomically via `RefundService`.

## 3. User Stories

- As the system owner, I want Stage 2 to run behind a provider-agnostic `PRONUNCIATION` stage with `PRONUNCIATION_PROVIDER=azure|gop` (default `azure`), so that I can benchmark and validate self-hosted GOP on `speechocean762` and staging before switching off paid Azure Pronunciation Assessment.
- As a developer, I want `speprove-analyzer` to run quantized `wav2vec2-xlsr-53-espeak-cv-ft` ONNX int8 + `espeak-ng` purely on CPU with VAD chunking and zero disk temp files, while keeping `torch`/`transformers` completely out of production dependencies.
- As an operator, I want large model weights stored in private R2 (`speprove-models`), synced to the VPS host with mandatory SHA-256 verification and mounted read-only into `analyzer`, so that Docker images stay small, container egress stays disabled (`internal: true`), and deploy credentials never touch user audio in `speprove-private`.
- As a learner, I want British (`en-gb`) and American (`en-us`) pronunciations both accepted fairly, and clear phone/word accuracy feedback and timestamps preserved across providers.

## 4. API Contract (`POST /v1/pronunciation`)

- **Method & Path:** `POST /v1/pronunciation` on `speprove-analyzer`
- **Auth:** `Authorization: Bearer <jwt>` (`alg: ES256`, `typ: at+jwt`, `scope: pronunciation`)
- **Headers:** `X-Request-Id` (optional, echoed when valid), `Content-Type: multipart/form-data; boundary=...`
- **Form fields:**
  - `audio`: raw audio bytes in any accepted `SPEAKING_AUDIO` format (`wav`, `ogg`, `mp3`, `mp4`, `webm`), total request body <= `MAX_BODY_BYTES` (15 MB)
  - `referenceText`: UTF-8 string (`1..PRONUNCIATION_LIMITS.max_reference_text_chars` after trim, containing at least one letter/digit)
- **`200` Response:**

```json
{
  "accentMatched": "en-us",
  "audioDuration": 6.4,
  "speechDuration": 4.16,
  "gopMean": -0.84,
  "gopStd": 0.62,
  "npviVowel": 58.4,
  "words": [
    {
      "wordIndex": 0,
      "word": "hello",
      "offset": 0.24,
      "duration": 0.42,
      "gopMean": -0.45,
      "expectedIpa": "həloʊ",
      "spokenIpa": "həloʊ",
      "editOp": "match",
      "phonemes": [
        {
          "symbol": "h",
          "expectedIpa": "h",
          "spokenIpa": "h",
          "gop": -0.21,
          "editOp": "match",
          "isVowel": false,
          "offset": 0.24,
          "duration": 0.08
        }
      ]
    }
  ],
  "durationMs": 412
}
```

- **Errors:** Standard analyzer error envelope: `401` (`AUTH_003`/`AUTH_007`), `403` (`PERM_001`), `413` (`REQ_003`), `422` (`REQ_001` invalid multipart or `referenceText`; `AUD_001` unreadable audio; `AUD_002` audio exceeds max duration), `503` (`SYS_004` pronunciation model not loaded/ready, timeout, or concurrency limit).

## 5. Acceptance Criteria

Criteria `AC1`–`AC9` cover `speprove-analyzer` and Colab scripts; `AC10`–`AC17` cover `speprove-be`; `AC18`–`AC20` cover `speprove-fe` and `speprove-infra`.

| # | WHEN | THEN |
| :--- | :--- | :--- |
| AC1 | `speprove-analyzer` boots with `PRONUNCIATION_MODEL_PATH` unset | Service starts cleanly; `/ready` stays `200` once `VadModel` is ready; `/v1/vad` and `/v1/speech-features` work normally; `POST /v1/pronunciation` returns `503` (`SYS_004`). |
| AC2 | `speprove-analyzer` boots with `PRONUNCIATION_MODEL_PATH` set (and optional `PRONUNCIATION_MODEL_SHA256_PATH`) | It verifies SHA-256 (when configured), loads the ONNX int8 model into `onnxruntime` CPU session, validates tensor signature and `vocab.json`, and registers a `pronunciation_model` check in `/ready` (returning `503` if loading or checksum verification fails). |
| AC3 | `g2p.py` phonemizes `referenceText` via `espeak-ng` | It produces canonical IPA sequences for both `en-us` and `en-gb`, normalizes symbols strictly into `vocab.json` tokens (stripping unsupported stress/diacritic marks without dropping valid phones), preserves word-to-phone boundaries, and tags vowel phones accurately. |
| AC4 | `ctc_gop.py` computes CTC-GOP, alignment, and rhythm on frame log-posteriors | It computes numerically stable log-domain GOP-SF (and GOP-SA fallback/helper) per Cao et al. (2025) with zero `NaN`/`Infinity`, selects the higher-scoring canonical accent (`en-us` vs `en-gb`), runs Needleman–Wunsch alignment against greedy decoded phones to emit `match`/`substitution`/`deletion`/`insertion` + `expectedIpa`/`spokenIpa`, computes word/phone timestamps in seconds, and computes `npviVowel` (`null` if fewer than 2 vowel segments). |
| AC5 | Audio exceeds a single chunk window (e.g. Part 2 up to 180 s) | `PronunciationService` splits audio on VAD silence boundaries (bounded chunk duration, e.g. <= 20 s) so self-attention memory stays bounded, stitches frame log-posteriors/timestamps monotonically across chunks, and produces accurate global timestamps. |
| AC6 | `POST /v1/pronunciation` receives a valid ES256 token (`scope: pronunciation`) and valid `multipart/form-data` (`audio` + `referenceText`) | Returns `200` with all measured fields (`accentMatched`, `audioDuration`, `speechDuration`, `gopMean`, `gopStd`, `npviVowel`, `words[]`, `durationMs`), releases raw `audio` bytes immediately after `ffmpeg` decode, performs zero disk temp-file writes, runs CPU work inside `anyio.to_thread.run_sync` with dedicated `PRONUNCIATION_MAX_CONCURRENT` `CapacityLimiter` (default `1`) so S1 `/v1/vad` is never starved, and logs summary metrics only (never audio bytes or full transcript). |
| AC7 | Token lacks scope `pronunciation`, body exceeds `MAX_BODY_BYTES`, multipart/`referenceText` is missing or empty/too long, or audio is unreadable/too long | Returns `403` (`PERM_001`), `413` (`REQ_003`), `422` (`REQ_001`), `422` (`AUD_001`), or `422` (`AUD_002`) respectively. |
| AC8 | Standalone Colab scripts (`scripts/export_pronunciation_onnx.py`, `scripts/benchmark_speechocean762.py`) are inspected and tested | `pyproject.toml` adds **no** `torch` or `transformers` dependency; export script produces int8 ONNX + `.sha256` + `vocab.json` and checks PyTorch-vs-ONNX parity; benchmark script imports `analyzer.pronunciation` directly and reports utterance PCC/SRCC and phone PCC/ROC-AUC on `speechocean762`. |
| AC9 | `make check` (`ruff`, `mypy`, `pytest`, `pip-audit`) and container tests run on `speprove-analyzer` | All pass cleanly with zero known vulnerabilities and `espeak-ng` installed in the runtime image. |
| AC10 | `speprove-be` runs scoring stages | Stage 2 is named `STAGE.PRONUNCIATION` (`PronunciationStage`); `StageRunner` runs `ASR -> PRONUNCIATION -> FEATURES -> JUDGE`. Legacy MongoDB documents storing `'AZURE'` in `AttemptAnalysis.stages`, `Attempt.failure.stage`, or `MockTest.failures[].stage` remain readable and saveable without Mongoose enum errors. |
| AC11 | `PRONUNCIATION_PROVIDER` env is omitted or set to `azure` | `PronunciationStage` uses `AzurePronunciationAssessmentProvider` (default per D7); existing Azure scoring behavior, `AttemptEvidence` (`source: 'AZURE'`), `JudgeStage`, and public REST DTOs stay backward-compatible. |
| AC12 | `PRONUNCIATION_PROVIDER=gop` is configured | `env.config.ts` requires `ANALYZER_*` config outside `NODE_ENV=test`; `PronunciationStage` uses `GopPronunciationAssessmentProvider`, which calls `IAudioAnalysisProvider.assessPronunciation` -> `POST /v1/pronunciation` (`scope: pronunciation`). |
| AC13 | `GopPronunciationAssessmentProvider` maps raw analyzer measures | BE owns all thresholds and GOP-to-0..100 mapping constants (`GOP_PRONUNCIATION_LIMITS`); maps `gop` -> `accuracyScore` (`0–100`), computes utterance `pronunciationScore` / `accuracyScore`, maps edit ops + score cutoffs to `errorType` (`None`, `Mispronunciation`, `Omission`, `Insertion`), and populates `AttemptEvidence.words`, `AttemptEvidence.pauses`, and `AttemptEvidence.pronunciation` (`source: 'GOP'`, `npviVowel`, `accentMatched`, `gopMean`, per-phoneme `gop`), plus `AttemptAnalysis.versions.pronunciation`. |
| AC14 | `POST /v1/pronunciation` fails during `PRONUNCIATION` stage (timeout, `5xx`, network error, open circuit, `401`/`403`, `422` `AUD_001`/`AUD_002`/`REQ_001`, malformed payload) | `PronunciationStage` fails closed through `StageRunner`: transient errors retry once (`STAGE_MAX_TRIES = 2`); persistent or non-retryable errors stop before `FEATURES` and `JUDGE`, record `failure = { stage: 'PRONUNCIATION', code, message, at }`, mark `Attempt` `FAILED`, and refund credits atomically via `RefundService`. |
| AC15 | `StageRunner` runs an attempt with no letters/digits in `asr.cleanText` | `PRONUNCIATION`, `FEATURES`, and `JUDGE` are marked `SKIPPED` with no call to Azure or `speprove-analyzer`. |
| AC16 | `JudgeStage` and `AssessmentService.getResult` run in this ticket | Prompt text, `RuleBasedScorer`, LLM response schema, and public `AttemptDetailResponseDto` remain backward-compatible (works identically with both `'AZURE'` and `'GOP'` evidence records). |
| AC17 | `pnpm check`, `pnpm deps`, `pnpm build`, and `pnpm test` run on `speprove-be` | All pass, covering `PronunciationStage`, `GopPronunciationAssessmentProvider`, `AnalyzerAudioAnalysisProvider.assessPronunciation`, fail-closed retry/refund behavior, and legacy `'AZURE'` read compatibility. |
| AC18 | `speprove-fe` displays scoring progress stages | Uses `STAGE.PRONUNCIATION` (`"Đánh giá phát âm"`) for new attempts and keeps fallback mapping for legacy `'AZURE'` stage records; `stage-steps.test.tsx`, `pnpm type-check`, and `pnpm lint` pass. |
| AC19 | `speprove-infra` deploys `analyzer` with GOP model enabled | `scripts/deploy.sh` syncs the versioned `.onnx` artifact from private R2 bucket `speprove-models` using host-only read-only R2 credentials (never passed into the `analyzer` container), verifies `sha256sum -c` before atomic move, mounts `./models:/app/models-ext:ro`, and `docker-compose.yaml` keeps `read_only: true`, `internal: true`, and allocates `mem_limit: 2g` for `analyzer`. |
| AC20 | Living docs are updated across repos | `speprove-analyzer` (`01-api-conventions.md`, `01-configuration-reference.md`) and `speprove-be` (`01-ai-scoring.md`, `06-data-dictionary.md`, `01-configuration-reference.md`, `layout-and-index.md`) accurately reflect Stage `PRONUNCIATION`, `POST /v1/pronunciation`, `PRONUNCIATION_PROVIDER`, and R2 model delivery. |

## 6. Non-Functional Criteria

- **Latency & Timeouts (2 vCPU / 4 GB VPS baseline):** ~3–7 s for a 15–20 s Part 1 answer; ~20–35 s for a 90–120 s Part 2 answer using VAD chunking (`ONNX_INTRA_OP_THREADS=1`, `PRONUNCIATION_MAX_CONCURRENT=1`); BE resilience timeout `60_000 ms` (`ANALYZER_PRONUNCIATION`, bulkhead `MAX_CONCURRENT_CALLS=1`, `BULKHEAD_QUEUE_SIZE=8`), analyzer `REQUEST_TIMEOUT_SECONDS=90` when GOP enabled so Part 2 up to 180 s never races timeouts.
- **Memory:** Peak RSS inside `analyzer` container <= 1.2 GB during 180 s chunked inference (`mem_limit: 2g` in `speprove-infra`, `enable_mem_pattern=False`, raw `audio_bytes` released after decode, bounded chunk size <= 20 s, vectorized `float32` windowed GOP-SF using < 10 MB RAM).
- **Security:** `analyzer` remains `internal: true` and `read_only: true`; no R2 credentials inside `analyzer`; `espeak-ng` invoked at most twice per request (`en-us` and `en-gb`, batching all words via `stdin`) via `create_subprocess_exec` with `env={}` (no shell); no audio bytes or full learner transcripts in logs; mandatory SHA-256 verification before loading model artifacts.
- **Concurrency:** CPU-bound ONNX inference + GOP executes in `anyio.to_thread.run_sync` with dedicated `PRONUNCIATION_MAX_CONCURRENT` (`default=1`, `1..4`) `CapacityLimiter` independent of `MAX_CONCURRENT_REQUESTS` (`4`) so fast S1 `/v1/vad`, `/health`, and `/ready` stay responsive under load.

## 7. Out of Scope

- Changing `JudgeStage`, `EvaluatorPromptBuilder`, inline pause markers, descriptor caps, or confidence reconciliation (ticket `feat/evidence-based-scoring`).
- Switching default `PRONUNCIATION_PROVIDER` from `azure` to `gop` or removing `AzurePronunciationAssessmentProvider` (done only after `speechocean762` benchmark sign-off per Decision D7).
- Per-word lexical stress detection and connected-speech linking diagnostics (deferred to v3).
- Frontend UI redesign for phone-level error displays (only stage name constant/label update in `speprove-fe`).
