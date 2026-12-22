# GOP Pronunciation Assessment: Design

Implements [requirements.md](./requirements.md) (`AC1`–`AC20`) and Stage 2 (`PRONUNCIATION`) of [scoring-pipeline-v2](../scoring-pipeline-v2/design.md). Covers `speprove-analyzer`, `speprove-be`, minimal stage-label update in `speprove-fe`, and deployment support in `speprove-infra`.

## 1. Approach & Alternatives Considered

### 1.1. Approach

Replace the Azure-named Stage 2 with a provider-agnostic `PronunciationStage` (`STAGE.PRONUNCIATION`) backed by `IPronunciationAssessmentProvider`. Keep `AzurePronunciationAssessmentProvider` as the default (`PRONUNCIATION_PROVIDER=azure`) until the `speechocean762` benchmark passes, and add `GopPronunciationAssessmentProvider` (`PRONUNCIATION_PROVIDER=gop`) calling `speprove-analyzer`'s `POST /v1/pronunciation`.

Inside `speprove-analyzer`, audio bytes arrive in memory via `multipart/form-data`, decode in memory through the existing bounded `ffmpeg` pipe (`decode_to_pcm16`), split into bounded speech chunks via the already-loaded `VadModel`, run through quantized `facebook/wav2vec2-xlsr-53-espeak-cv-ft` ONNX int8 (`onnxruntime`), and produce CTC-based GOP-SF scores (Cao et al., 2025), Needleman–Wunsch phone error diagnostics against `espeak-ng` (`en-us` and `en-gb`, best match wins), word/phone timestamps, and vowel `nPVI` rhythm (Grabe & Low, 2002). `speprove-analyzer` returns raw measurements only; `speprove-be` owns all GOP-to-0..100 mapping and error thresholds.

### 1.2. Alternatives Considered

| Alternative | Why Rejected |
| :--- | :--- |
| Keep `STAGE.AZURE` and add a separate `STAGE.GOP` | Violates single-responsibility pipeline architecture: Stage 2 is conceptually one stage (`PRONUNCIATION`), and Azure/GOP are interchangeable providers. |
| Bake ~315 MB ONNX model into `speprove-analyzer` Docker image or Git LFS | GitHub blocks files > 100 MB; Git LFS free tier is tiny; baking 315 MB into every code-only Docker build slows CI/CD and bloats GHCR. Mounting an immutable SHA-256-verified artifact from private R2 bucket `speprove-models` keeps images small (~200 MB) and rollbacks fast. |
| Store model inside `speprove-private` or `speprove-public` | Violates least privilege (`speprove-private` holds learner audio; `speprove-public` is the user CDN). Dedicated private bucket `speprove-models` lets host VPS deploy use an `Object Read only` token scoped solely to model artifacts. |
| Have `speprove-analyzer` download audio from R2 URLs directly | Breaks the zero-egress container boundary (`analyzer_internal` `internal: true`). Keeping BE as the single R2 client matches `/v1/vad` and `/v1/speech-features`. |
| Run full 120–180 s audio through wav2vec2 in one forward pass | Transformer self-attention scales $O(T^2)$ in frame length (6,000–9,000 frames at 50 Hz), risking OOM inside 1.5–2 GB RAM and excessive CPU latency. Chunking on VAD silence boundaries (<= 20 s/chunk) bounds memory and improves throughput. |
| Add `torch`/`transformers` to `speprove-analyzer` for on-device quantization | Adds ~3–5 GB of unnecessary dependencies to production/CI. Exporting once via a standalone Colab script keeps production strictly on `onnxruntime` + `numpy`. |

## 2. End-to-End Sequence

```mermaid
sequenceDiagram
    participant Q as BullMQ Worker (BE)
    participant SR as StageRunner
    participant PS as PronunciationStage
    participant GP as GopPronunciationAssessmentProvider
    participant AA as AnalyzerAudioAnalysisProvider
    participant R2 as Cloudflare R2 (Audio)
    participant AN as speprove-analyzer (/v1/pronunciation)

    Q->>SR: run(attemptId)
    SR->>PS: run(state) [stage = PRONUNCIATION]
    PS->>GP: assess(presignedAudioUrl, normalizeForAssessment(asr.rawText))
    GP->>AA: assessPronunciation({ audioUrl, referenceText, fileId, requestId })
    AA->>R2: GET presignedAudioUrl (bounded <= 15 MB)
    R2-->>AA: audio bytes
    AA->>AN: POST /v1/pronunciation (ES256 scope=pronunciation, multipart: audio + referenceText)
    AN->>AN: parse multipart in memory -> ffmpeg PCM16 pipe -> VAD chunks -> wav2vec2 ONNX int8
    AN->>AN: espeak-ng (en-us & en-gb) -> CTC GOP-SF + Viterbi timestamps + NW align + nPVI
    AN-->>AA: 200 raw PronunciationMeasure JSON
    AA-->>GP: PronunciationMeasure
    GP->>GP: apply BE GOP_PRONUNCIATION_LIMITS (gop -> 0..100, errorType)
    GP-->>PS: PronunciationAssessmentResult (source = 'GOP')
    PS->>SR: populate state.words, state.pauses, state.pronunciation, versions.pronunciation
```

## 3. `speprove-analyzer` Side

### 3.1. Package Layout

```text
speprove-analyzer/
├── Dockerfile                                    # + apt-get install espeak-ng; copy vocab.json + .sha256
├── pyproject.toml                                # + python-multipart (pure Python, zero torch/transformers)
├── models/
│   ├── silero_vad.onnx                           # unchanged (2.2 MB)
│   ├── silero_vad.onnx.sha256                    # unchanged
│   ├── wav2vec2_vocab.json                       # committed (~5 KB, extracted from checkpoint)
│   └── wav2vec2_xlsr53_espeak_int8-v1.onnx.sha256 # committed checksum lock (populated after Colab export)
├── scripts/
│   ├── export_pronunciation_onnx.py              # standalone Colab script (fp32 -> dynamic int8 ONNX + parity + sha256 + vocab)
│   └── benchmark_speechocean762.py               # standalone Colab benchmark importing analyzer.pronunciation
└── src/analyzer/
    ├── config/
    │   ├── settings.py                           # + pronunciation_model_path, pronunciation_model_sha256_path, pronunciation_vocab_path, pronunciation_espeak_timeout_seconds, pronunciation_max_concurrent
    │   ├── settings_limits.py                    # bounds for new settings
    │   └── pronunciation_limits.py               # PRONUNCIATION_LIMITS (chunking, CTC stride, windowed GOP-SF bounds, max text chars, vowel set)
    ├── pronunciation/
    │   ├── __init__.py
    │   ├── multipart.py                          # in-memory bounded multipart/form-data parser (0 temp files on disk)
    │   ├── g2p.py                                # bounded espeak-ng subprocess (en-us & en-gb) + IPA vocab normalization + vowel tagging
    │   ├── model.py                              # PronunciationModel: optional load, SHA-256 check, onnxruntime CPU session, wav2vec2 norm + VAD chunked inference
    │   ├── ctc_gop.py                            # GOP-SF / GOP-SA (Cao et al., 2025), CTC Viterbi alignment/timestamps, Needleman-Wunsch, vowel nPVI
    │   └── service.py                            # PronunciationService: decode -> VAD chunks -> run_sync(infer + score) with CapacityLimiter
    └── routes/v1/
        ├── __init__.py                           # include pronunciation router
        └── pronunciation.py                      # POST /v1/pronunciation, Depends(require_scope("pronunciation"))
```

### 3.2. In-Memory Multipart Parsing (`pronunciation/multipart.py`)

- `BodyLimitMiddleware` enforces `MAX_BODY_BYTES` (15 MB) on the raw ASGI stream before routing.
- `pronunciation/multipart.py` reads the bounded body via `read_limited_body(request)` and parses `multipart/form-data` strictly **in memory** using `python-multipart` (`parse_options_header` + `MultipartParser`), extracting:
  - `audio`: required non-empty bytes
  - `referenceText`: required UTF-8 string, trimmed, `1 <= len <= PRONUNCIATION_LIMITS.max_reference_text_chars` (`4000`), must contain at least one alphanumeric character
- Missing/invalid boundary, missing parts, non-UTF-8 `referenceText`, or length violations return `422 REQ_001`. Zero bytes are written to `/tmp`.

### 3.3. Model Loading, Checksum Verification & Readiness (`pronunciation/model.py`)

- `PRONUNCIATION_MODEL_PATH` is optional (`str | None = None`).
  - When `None`: `PronunciationModel` stays unloaded and does **not** block `/ready` (so `/v1/vad` and `/v1/speech-features` stay `200` in CI and before model upload). Calls to `POST /v1/pronunciation` return `503 SYS_004` (`Pronunciation model not ready`).
  - When set: `PronunciationModel.load()` runs during FastAPI lifespan:
    1. Verifies file exists and, if `PRONUNCIATION_MODEL_SHA256_PATH` is set (or `<model_path>.sha256` exists), computes streaming SHA-256 and fails load on mismatch.
    2. Loads `vocab.json` (`PRONUNCIATION_VOCAB_PATH`), validating blank/pad token id (`0`) and phone-to-id mapping.
    3. Creates `ort.InferenceSession` on `CPUExecutionProvider` with `intra_op_num_threads = settings.onnx_intra_op_threads`, `inter_op_num_threads = 1`, `enable_mem_pattern = False` (prevents unbounded arena growth across variable chunk lengths).
    4. Runs a short dummy warmup tensor and registers `pronunciation_model` in `ReadinessRegistry`.

### 3.4. VAD-Guided Chunking & Acoustic Inference

- Audio is decoded via `decode_to_pcm16` (`16 kHz`, mono, `s16le`), raw `audio_bytes` is released immediately after decode so ~15 MB is not held during ONNX inference, and `VadModel.analyze_pcm16` produces `speech_mask` (32 ms windows), `speech_seconds`, and `total_seconds`.
- `PronunciationService` uses a dedicated `anyio.CapacityLimiter(settings.pronunciation_max_concurrent)` (default `1`, bounds `1..4`) separate from `MAX_CONCURRENT_REQUESTS` (`4`) so heavy wav2vec2 inference never OOMs the container or starves S1 `/v1/vad`.
- If `total_seconds <= PRONUNCIATION_LIMITS.max_chunk_seconds` (`20.0 s`), run a single forward pass.
- Otherwise split at the lowest-activity / non-speech VAD windows so each chunk is `<= 20.0 s` (hard fallback cut at `20.0 s` if continuous speech has no pause), with a small context overlap (`0.25 s`, trimmed on stitch) so boundary phonemes are not clipped.
- Each chunk's float32 waveform is zero-mean / unit-variance normalized (`(x - mean) / sqrt(var + 1e-7)`) matching HuggingFace `Wav2Vec2FeatureExtractor`, passed through ONNX, and converted to log-probabilities via numerically stable `log_softmax` along the vocabulary axis.
- Output frame rate is derived accurately from `num_frames / chunk_duration` (~50 Hz, 20 ms stride from wav2vec2's 320-sample CNN stride). Chunks are stitched into a single `[T, V]` log-posterior matrix with monotonic timestamps.

### 3.5. Dual-Accent G2P (`pronunciation/g2p.py`)

- Word tokenization splits `referenceText` into clean spoken words preserving `wordIndex` order.
- Invokes `espeak-ng` strictly **twice per request** (once for `en-us`, once for `en-gb`) via `asyncio.create_subprocess_exec` (`env={}`, bounded timeout, no shell), passing all words newline-separated on `stdin` (`espeak-ng -v <voice> -q --ipa --sep=_ --stdin`) so 300-word Part 2 transcripts phonemize in ~15 ms with exact 1-to-1 line/word boundaries and minimal PID usage (`pids_limit: 128`).
- **Phone boundaries:** come from `espeak-ng` itself (`--sep=_`), so neighbouring phones are never merged into another vocab token (e.g. "you" stays `j` + `uː`, never `ju`; "cats" ends in `t` + `s`, never `ts`).
- **Vocab normalization:** strips stress/boundary markers (`ˈ`, `ˌ`, `‖`, `|`, tie bars) not in `vocab.json`, maps each separated phone to `vocab.json` (longest-match only within that one phone), and skips unknown residual glyphs while logging a debug count.
- **Vowel classification:** marks each canonical phone as `is_vowel` using an explicit IPA vowel inventory set (`PRONUNCIATION_LIMITS.ipa_vowels`) for `npviVowel`.

### 3.6. CTC-GOP, Alignment, Timestamps & nPVI (`pronunciation/ctc_gop.py`)

1. **Segmentation-Free GOP (GOP-SF, Cao et al., 2025, arXiv:2507.16838):**
   - Given frame log-posteriors $L \in \mathbb{R}^{T \times V}$ (`float32`) and canonical phone token sequence $c = (c_1, \dots, c_M)$:
   - Compute vectorized `float32` CTC forward-backward (`alpha`, `beta`) in log domain with log-sum-exp stabilization. For long utterances exceeding `PRONUNCIATION_LIMITS.gop_window_max_frames` (`1500` frames ≈ 30 s), first run CTC Viterbi alignment and partition into phrase/word-aligned windows (`<= 1500` frames / `<= 150` phones per window) so `alpha`/`beta` tables stay `< 10 MB` RAM and `< 50 ms` even on 180 s Part 2 recordings.
   - For each canonical phone position $i \in \{1, \dots, M\}$, compute the segmentation-free phone GOP by comparing the canonical sequence log-likelihood against the unconstrained/substituted phone sequence log-likelihood marginalized across all valid alignments, with CTC peakiness normalization (per Cao et al., 2025), computed via precomputed forward `alpha` and backward `beta` tables without $O(M)$ full recomputations.
   - Guard all outputs with `math.isfinite`; clamp extreme underflow to `[PRONUNCIATION_LIMITS.min_gop, 0.0]`.
2. **Dual-accent selection:** Run canonical scoring on both `en-us` and `en-gb` sequences; pick the variant with higher utterance $\log P_{\text{CTC}}$ (equivalently higher mean GOP) and record `accentMatched: "en-us" | "en-gb"`.
3. **Forced alignment & timestamps (CTC Viterbi):**
   - Run log-domain CTC Viterbi alignment on the winning canonical sequence to find each phone's peak emission frame $t_i$.
   - Because CTC emissions are peaky (1–2 frames), compute phone intervals $[start_i, end_i]$ by expanding around non-blank active frames and bisecting inter-peak blank gaps within the same word (capped by VAD speech boundaries), so word start/end times and inter-word pauses (`>= 0.25 s`) are accurate for `AttemptEvidence.words`, `AttemptEvidence.pauses`, and `FeaturesStage`.
4. **Phone error diagnosis (Needleman–Wunsch):**
   - Decode the unconstrained greedy CTC phone sequence $\hat{c}$ from $L$ (collapse repeats, drop blank).
   - Align canonical sequence $c$ against $\hat{c}$ via Needleman–Wunsch (match = `0`, substitution = `1`, deletion/insertion = `1`).
   - Attach `editOp` (`match` | `substitution` | `deletion` | `insertion`), `expectedIpa`, and `spokenIpa` to each phone and aggregate `expectedIpa` / `spokenIpa` / dominant `editOp` per word.
5. **Vowel nPVI (`npviVowel`; Grabe & Low, 2002):**
   - Collect durations $d_1, \dots, d_m$ of aligned vowel intervals (`is_vowel == True` and `duration > 0`).
   - If $m < 2$, return `None`. Otherwise:
     $$\text{nPVI} = \frac{100}{m - 1} \sum_{k=1}^{m-1} \left| \frac{d_k - d_{k+1}}{(d_k + d_{k+1}) / 2} \right|$$
   - Rounded to 2 decimals.

### 3.7. Standalone Colab Scripts (`scripts/`)

- **`scripts/export_pronunciation_onnx.py`:**
  - Zero coupling to `speprove-analyzer/pyproject.toml` (documents top-of-file `pip install torch transformers onnx onnxruntime` for Colab Free).
  - Supports `--model-id` (default `facebook/wav2vec2-xlsr-53-espeak-cv-ft`, allowing optional comparison with `facebook/wav2vec2-lv-60-espeak-cv-ft`), exports ONNX (dynamic axes on time dimension), applies `quantize_dynamic(..., weight_type=QuantType.QInt8)`, verifies max/mean cosine similarity and top-1 frame agreement vs PyTorch fp32 on a synthetic/sample waveform, and writes `<name>.onnx`, `<name>.onnx.sha256`, and `wav2vec2_vocab.json`.
- **`scripts/benchmark_speechocean762.py`:**
  - Imports `analyzer.pronunciation` directly (`PronunciationModel`, `g2p`, `ctc_gop`) so benchmark metrics measure the exact production engine.
  - Loads `mispeech/speechocean762` (`train` and `test` splits), maps CMU ARPAbet labels in `speechocean762` to IPA for phone-level evaluation, reports:
    - Utterance-level `accuracy` PCC & SRCC
    - Word-level `accuracy` PCC
    - Phone-level `accuracy` PCC & Mispronunciation ROC-AUC (`score < 2`)
    - Mean/P95 CPU latency (ms/utterance)
    - Optional fitted sigmoid/linear calibration constants `(midpoint, slope)` fitted on `train` only and evaluated on `test` to inform `GOP_PRONUNCIATION_LIMITS` in `speprove-be`.

## 4. `speprove-be` Side

### 4.1. Changes by File (`src/modules/assessment/` & `src/config/`)

1. **`src/config/env.config.ts` (AC11, AC12):**
   - Add `PRONUNCIATION_PROVIDER: z.enum(['azure', 'gop']).default('azure')`, exposed at `env.SCORING.PRONUNCIATION_PROVIDER`.
   - In `superRefine`: require `ANALYZER_URL` and `ANALYZER_JWT_*` when `(AUDIO_GATE_ENABLED || PRONUNCIATION_PROVIDER === 'gop') && !isTest`.
2. **`src/modules/assessment/assessment.constants.ts` (AC10, AC11, AC12, AC14):**
   - Rename `STAGE.AZURE` -> `STAGE.PRONUNCIATION = 'PRONUNCIATION'` (`SCORING_STAGES = [STAGE.ASR, STAGE.PRONUNCIATION, STAGE.FEATURES, STAGE.JUDGE]`).
   - Add `LEGACY_STAGE_AZURE = 'AZURE'` (accepted alongside `STAGE` / `FAILURE_STAGE` in the Mongoose schema enums of `AttemptAnalysis`, `Attempt`, and `MockTest` so historical `'AZURE'` records deserialize and save cleanly).
   - Add `PRONUNCIATION_PROVIDER = { AZURE: 'azure', GOP: 'gop' } as const` and `ASSESSMENT_RESILIENCE.ANALYZER_PRONUNCIATION = 'speprove-analyzer-pronunciation'`.
   - Add `GOP_PRONUNCIATION_INFO = { name: 'gop', model: 'wav2vec2-xlsr-53-espeak-cv-ft-int8', config: 'ctc-gop-sf-v1' } as const`.
   - Add `GOP_PRONUNCIATION_LIMITS` (`REQUEST_TIMEOUT_MS: 60_000`, `MAX_CONCURRENT_CALLS: 1`, `BULKHEAD_QUEUE_SIZE: 8`, `CIRCUIT_FAILURE_THRESHOLD: 5`, `CIRCUIT_HALF_OPEN_AFTER_MS: 30_000`, `SCORE_MIDPOINT`, `SCORE_SLOPE`, `MISPRONUNCIATION_THRESHOLD`, `OMISSION_GOP_THRESHOLD`).
3. **`src/modules/assessment/ports/audio-analysis.provider.interface.ts` & `adapters/audio-analysis/` (AC12, AC14):**
   - Add `ANALYZER_JWT.SCOPE_PRONUNCIATION = 'pronunciation'` and `ANALYZER_ROUTES.PRONUNCIATION = '/v1/pronunciation'`.
   - Add `assessPronunciation(input: AssessPronunciationInput): Promise<PronunciationMeasure>` to `IAudioAnalysisProvider` and `AnalyzerAudioAnalysisProvider`.
   - Uses a dedicated `pronunciationResilience` client (`60_000 ms` timeout, bulkhead limit `1`, queue `8`) so slow pronunciation calls never trip the S1 VAD or `FEATURES` circuit breakers and BullMQ workers (`SCORING_CONCURRENCY=5`) queue smoothly without spurious `503`s.
   - Streams audio from R2 into `POST /v1/pronunciation` as a streaming `multipart/form-data` body (`duplex: 'half'` with exact `Content-Length` when R2 reports `Content-Length`, falling back to `readBoundedBuffer` <= `MAX_AUDIO_BYTES` otherwise — matching `/v1/vad` and `/v1/speech-features` so 15 MB never sits in BE RAM), signs an ES256 token (`scope: pronunciation`), validates finite response fields, and maps HTTP errors (`AnalyzerHttpError` / `AudioUnreadableError`) cleanly for `classifyFailure`.
4. **`src/modules/assessment/adapters/speech-assessment/` (AC11, AC12, AC13):**
   - Extend `PronunciationAssessmentResult` (optional fields `source?: 'AZURE' | 'GOP'`, `npviVowel?: number | null`, `accentMatched?: 'en-us' | 'en-gb'`, `gopMean?: number | null`, `version?: ProviderVersion`, and optional `gop?: number | null`, `editOp?: string` on `PhonemeAssessment`).
   - Create `gop-pronunciation-assessment.provider.ts` (`GopPronunciationAssessmentProvider implements IPronunciationAssessmentProvider`):
     - Calls `IAudioAnalysisProvider.assessPronunciation`.
     - Maps raw `gop` -> `0..100` using a deterministic monotone logistic function controlled solely by `GOP_PRONUNCIATION_LIMITS` (`score = clamp(round(100 / (1 + exp(-slope * (gop - midpoint)))), 0, 100)`).
     - This logistic mapping is an interim project calibration fitted on the `speechocean762` train split. It does not come from Cao et al.; a scorer trained on expert ratings may replace it later.
     - `pronunciationScore` equals `accuracyScore`. No `completenessScore` is returned: completeness compares speech with a given script, and free speaking has none.
     - Derives `errorType` per word (`Omission` when all phones deleted, `Insertion` when inserted, `Mispronunciation` when substitution present or word score `< MISPRONUNCIATION_THRESHOLD`, else `None`).
     - Populates `PronunciationAssessmentResult` (`pronunciationScore`, `accuracyScore`, `words[]`, `source: 'GOP'`, `npviVowel`, `accentMatched`, `gopMean`, `version: GOP_PRONUNCIATION_INFO`).
5. **`src/modules/assessment/pipeline/stages/pronunciation.stage.ts` & `stage-runner.ts` (AC10, AC14, AC15):**
   - Rename `azure.stage.ts` -> `pronunciation.stage.ts` (`PronunciationStage`, `readonly name = STAGE.PRONUNCIATION`), injecting `@inject(ASSESSMENT_TOKENS.IPronunciationAssessmentProvider)` instead of concrete `AzurePronunciationAssessmentProvider`.
   - Register `ASSESSMENT_TOKENS.IPronunciationAssessmentProvider` in `assessment.di.ts` resolving `GopPronunciationAssessmentProvider` when `env.SCORING.PRONUNCIATION_PROVIDER === 'gop'`, else `AzurePronunciationAssessmentProvider`.
   - Update `StageRunner` to run `[asrStage, pronunciationStage, featuresStage, judgeStage]`.
6. **`src/modules/assessment/analysis/` & `speech.mapper.ts` (AC10, AC13, AC16):**
   - `attempt-evidence.model.ts`: extend `pronunciation[].source` enum to `['AZURE', 'GOP']`; add optional `npviVowel`, `accentMatched`, `gopMean` on `pronunciationSchema` and optional `gop`, `editOp` on `phonemeSchema`.
   - `attempt-analysis.model.ts`, `src/modules/practice/attempt/attempt.model.ts`, and `src/modules/practice/mock-test/mock-test.model.ts`: allow `LEGACY_STAGE_AZURE` (`'AZURE'`) alongside `Object.values(STAGE)` / `Object.values(FAILURE_STAGE)` in Mongoose enum schemas so existing historical documents deserialize and save without validation errors.
   - `speech.mapper.ts`: use `result.source ?? 'AZURE'` in `toEvidencePronunciation` and persist `npviVowel`, `accentMatched`, `gopMean`, and per-phoneme `gop`/`editOp`.

### 4.2. Security, Concurrency & Data Migration

- **Auth & Isolation:** Each analyzer route has its own JWT scope (`vad`, `speech-features`, `pronunciation`); BE signs a fresh 60 s ES256 token per request.
- **Idempotency & Retries:** `StageRunner` skips `PRONUNCIATION` if already `DONE` or `SKIPPED`. On transient errors (`5xx`, timeout, `429`, network), BullMQ retries once (`STAGE_MAX_TRIES = 2`); on persistent/non-retryable errors (`401`/`403`, `422`, open circuit), it fails closed, skips `FEATURES`/`JUDGE`, and refunds via `RefundService`.
- **Backward Compatibility / Data Changes:** No database migration is required. Additive optional fields on `AttemptEvidence`, expanded enum `['AZURE', 'GOP']`, and legacy `'AZURE'` stage read support ensure zero downtime and full backward compatibility with all existing attempts.

## 5. `speprove-fe` Impact (Minimal)

- `src/features/practice/attempt.constants.ts`: add `PRONUNCIATION: 'PRONUNCIATION'` to `STAGE` and use `STAGE.PRONUNCIATION` in `SCORING_STAGE_ORDER` (keeping `'AZURE'` handled when rendering legacy attempts).
- `src/messages/vi.json` (and `vi.d.json.ts` if tracked): add `"PRONUNCIATION": "Đánh giá phát âm"` while retaining `"AZURE": "Đánh giá phát âm"` for historical attempts.
- `src/features/practice/components/practice/stage-steps.test.tsx`: update expectation for `STAGE.PRONUNCIATION` and add legacy `'AZURE'` fallback check.

## 6. `speprove-infra` Impact

- **Model artifact storage:** Dedicated private Cloudflare R2 bucket `speprove-models` holding immutable versioned ONNX files (e.g. `wav2vec2-xlsr53-espeak-int8-v1.onnx`).
- **Host sync (`scripts/deploy.sh`):** Before `docker compose up -d analyzer`, when `PRONUNCIATION_MODEL_KEY` and `PRONUNCIATION_MODEL_SHA256` are configured in host `.env`:
  1. Check if `./models/${PRONUNCIATION_MODEL_FILE}` already matches `PRONUNCIATION_MODEL_SHA256`.
  2. If missing or changed, download from `speprove-models` using host-only read-only R2 credentials (`MODELS_R2_ENDPOINT`, `MODELS_R2_BUCKET`, `MODELS_R2_ACCESS_KEY`, `MODELS_R2_SECRET_KEY`) to a temp file, verify `sha256sum`, and atomically `mv` into `./models/`.
- **`docker-compose.yaml`:** Mount `./models:/app/models-ext:ro` into `analyzer`, keep `read_only: true` and `internal: true`, raise `mem_limit` from `1g` to `2g` (suitable for 2 vCPU / 4 GB VPS baseline with `PRONUNCIATION_MAX_CONCURRENT=1`, `ONNX_INTRA_OP_THREADS=1`, `REQUEST_TIMEOUT_SECONDS=90`), and document `PRONUNCIATION_MODEL_PATH=/app/models-ext/...` in `.env.analyzer.example` and `PRONUNCIATION_PROVIDER=azure` in `.env.be.example`.

## 7. Verification Matrix

| AC | Verification |
| :--- | :--- |
| AC1–AC7, AC9 | `speprove-analyzer` unit & route tests (`test_g2p.py`, `test_ctc_gop.py`, `test_pronunciation_model.py`, `test_pronunciation_route.py`) with fake ONNX session/decoder + real `espeak-ng` tests in container; `make check` (`ruff`, `mypy`, `pytest`, `pip-audit`) & `make image`. |
| AC8 | Unit test for `export_pronunciation_onnx.py` CLI/checksum helper & `benchmark_speechocean762.py` metric/ARPAbet-to-IPA functions; manual Colab run executing export + `speechocean762` benchmark and recording PCC/SRCC/AUC numbers. |
| AC10–AC17 | `speprove-be` unit & integration tests (`pronunciation.stage.test.ts`, `gop-pronunciation-assessment.provider.test.ts`, `analyzer-audio-analysis.provider.test.ts`, `stage-runner.test.ts`, `scoring-flow.test.ts`); `pnpm check`, `pnpm deps`, `pnpm build`, `pnpm test`. |
| AC18 | `speprove-fe` `stage-steps.test.tsx`, `pnpm type-check`, `pnpm lint`. |
| AC19 | `speprove-infra` `docker compose config` validation & shellcheck/dry-run check of `scripts/deploy.sh`. |
| AC20 | Manual review of updated docs in `speprove-analyzer/docs/` and `speprove-be/docs/`. |

## 8. Verified Export, Benchmark & Calibration Record

- **Selected model:** `facebook/wav2vec2-xlsr-53-espeak-cv-ft` (Apache-2.0) exported to dynamic int8 ONNX (`wav2vec2-xlsr53-espeak-int8-v1.onnx`, **304 MB**, SHA-256 `3ed7a875fa3587e9a68d399c276df782c8eb2dc9b0d4ace3c6f795524cff49d1`), stored in private Cloudflare R2 bucket `speprove-models` at key `pronunciation/wav2vec2-xlsr53-espeak-int8-v1.onnx`.
- **Current benchmark (after the phone-boundary fix, `xlsr-53` + `GOP-SF-SD-Norm`, full `mispeech/speechocean762` test split, 2,500 clips, 125 speakers):**
  - App path (`espeak-ng` phones): `utterancePcc = 0.6549`, `utteranceSrcc = 0.6343`, `wordPcc = 0.4097`, `wordMinPcc = 0.4204`, `phonePcc = 0.4875`, `phoneMispronunciationAuc = 0.7623`, `phoneClearErrorAuc = 0.9250`, `phoneCoverage = 0.9235`.
  - Dataset phones (all 47,369 phones): `utterancePcc = 0.6375`, `wordPcc = 0.4334`, `phonePcc = 0.4711`, `phoneMispronunciationAuc = 0.7568`.
  - Calibration fitted on the full train split (2,500 clips): `SCORE_MIDPOINT = -3.9`, `SCORE_SLOPE = 0.6` (`MAE = 8.43 / 100` on train, `8.57 / 100` on test).
  - `MISPRONUNCIATION_THRESHOLD = 60` is a project convention, kept from before and equal to the web app's red limit (below 60 red, 60–79 yellow). It does not come from a paper. On train its MCC is 0.370; the maximum is 0.378 at a score of about 67, and the best value moves between 49 and 68 when speakers are resampled. On test it flags 54% of mispronounced words (expert score below 7) with precision 0.27, and 12.3% of correct words (score 9 or more). The threshold does not affect the band.
  - Limits: read speech by Mandarin speakers, so the numbers do not prove accuracy on spontaneous IELTS answers. About 570 test clips had been inspected in earlier experiments.
- **Superseded numbers:** the ablation, the 500-sample evaluation and the calibration below were measured before the phone-boundary fix (§3.5) and are kept for history only.
- **Ablation on 200-sample `mispeech/speechocean762` test split:**
  - Frame soft-occupation approximation (`xlsr-53`): `uttPcc=0.4946`, `uttSrcc=0.4032`, `wordPcc=0.2078`, `phonePcc=0.3545`, `phoneAuc=0.7466`.
  - Exact Cao et al. (2026 IEEE/ACM TASLP) `GOP-SF-SD-Norm` (`lv-60`): `uttPcc=0.4544`, `uttSrcc=0.4002`, `wordPcc=0.2162`, `phonePcc=0.3496`, `phoneAuc=0.7470`.
  - Exact Cao et al. (2026 IEEE/ACM TASLP) `GOP-SF-SD-Norm` (`xlsr-53`): `uttPcc=0.5096`, `uttSrcc=0.4387`, `wordPcc=0.2505`, `phonePcc=0.3915`, `phoneAuc=0.7571`.
- **500-sample `mispeech/speechocean762` evaluation & calibration (`xlsr-53` + `GOP-SF-SD-Norm`, 2,759 words, 7,525 phones, 2 CPU threads):**
  - `utterancePcc = 0.5421`, `utteranceSrcc = 0.5470`, `wordPcc = 0.2294`, `wordMinPcc = 0.2951`, `phonePcc = 0.3820`, `phoneMispronunciationAuc = 0.7471`, `meanLatencyMs = 1784.1`, `p95LatencyMs = 2876.5`.
  - Train-split sigmoid calibration applied to `GOP_PRONUNCIATION_LIMITS`: `SCORE_MIDPOINT = -4.6`, `SCORE_SLOPE = 0.5` (`MAE = 7.67 / 100`).
- **Live local end-to-end verification:** Hardened Docker container (`read_only: true`, `mem_limit: 2g`, `cpus: 1.5`, `ONNX_INTRA_OP_THREADS=1`) booted `/ready` `200 OK` in `~2.0 s`, stayed at `1.02 GiB / 2 GiB` RSS after a 30 s / 62-word IELTS Part 1 recording (`11.16 s` vs Azure `14.17 s`; `pronScore 85` vs Azure `86.6`, both Band `7.0`; `npviVowel = 42.8`; `accentMatched = EN_US`).
