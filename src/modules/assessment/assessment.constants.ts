export const ASSESSMENT_TOKENS = {
  IAudioAnalysisProvider: Symbol('IAudioAnalysisProvider'),
  IPronunciationAssessmentProvider: Symbol('IPronunciationAssessmentProvider'),
  IAttemptAnalysisRepository: Symbol('IAttemptAnalysisRepository'),
  IAttemptEvidenceRepository: Symbol('IAttemptEvidenceRepository'),
  IAudioUrlProvider: Symbol('IAudioUrlProvider'),
  ISTTProvider: Symbol('ISTTProvider'),
  ILLMProvider: Symbol('ILLMProvider'),
  IJudgeProvider: Symbol('IJudgeProvider')
} as const

export const JUDGE_PROVIDER = {
  GROQ: 'groq',
  GEMINI: 'gemini'
} as const

export type JudgeProviderName = (typeof JUDGE_PROVIDER)[keyof typeof JUDGE_PROVIDER]

export const PRONUNCIATION_PROVIDER = {
  AZURE: 'azure',
  GOP: 'gop'
} as const

export type PronunciationProviderName = (typeof PRONUNCIATION_PROVIDER)[keyof typeof PRONUNCIATION_PROVIDER]

export const PRONUNCIATION_SOURCE = {
  AZURE: 'AZURE',
  GOP: 'GOP'
} as const

export type PronunciationSource = (typeof PRONUNCIATION_SOURCE)[keyof typeof PRONUNCIATION_SOURCE]

export const PRONUNCIATION_ACCENT = {
  EN_US: 'EN_US',
  EN_GB: 'EN_GB'
} as const

export type PronunciationAccent = (typeof PRONUNCIATION_ACCENT)[keyof typeof PRONUNCIATION_ACCENT]

export const PRONUNCIATION_EDIT_OP = {
  MATCH: 'MATCH',
  SUBSTITUTION: 'SUBSTITUTION',
  DELETION: 'DELETION',
  INSERTION: 'INSERTION'
} as const

export type PronunciationEditOp = (typeof PRONUNCIATION_EDIT_OP)[keyof typeof PRONUNCIATION_EDIT_OP]

export const PRONUNCIATION_ERROR_TYPE = {
  NONE: 'None',
  MISPRONUNCIATION: 'Mispronunciation',
  OMISSION: 'Omission',
  INSERTION: 'Insertion'
} as const

export type PronunciationErrorType = (typeof PRONUNCIATION_ERROR_TYPE)[keyof typeof PRONUNCIATION_ERROR_TYPE]

export const STAGE = {
  ASR: 'ASR',
  PRONUNCIATION: 'PRONUNCIATION',
  FEATURES: 'FEATURES',
  JUDGE: 'JUDGE'
} as const

export type Stage = (typeof STAGE)[keyof typeof STAGE]

export const FAILURE_STAGE = { SUBMIT: 'SUBMIT', ...STAGE } as const

export type FailureStage = (typeof FAILURE_STAGE)[keyof typeof FAILURE_STAGE]

export const STAGE_STATUS = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  DONE: 'DONE',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED'
} as const

export type StageStatus = (typeof STAGE_STATUS)[keyof typeof STAGE_STATUS]

export const SCORING_FAILURE = {
  PROVIDER_TIMEOUT: 'PROVIDER_TIMEOUT',
  PROVIDER_RATE_LIMITED: 'PROVIDER_RATE_LIMITED',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  PROVIDER_AUTH_OR_QUOTA: 'PROVIDER_AUTH_OR_QUOTA',
  PROVIDER_REJECTED: 'PROVIDER_REJECTED',
  OUTPUT_INVALID: 'OUTPUT_INVALID',
  STAGE_TIMEOUT: 'STAGE_TIMEOUT',
  JOB_LOST: 'JOB_LOST',
  INTERNAL: 'INTERNAL'
} as const

export type ScoringFailureCode = (typeof SCORING_FAILURE)[keyof typeof SCORING_FAILURE]

const SCORING_STAGES: Stage[] = [STAGE.ASR, STAGE.PRONUNCIATION, STAGE.FEATURES, STAGE.JUDGE]

export const FAILURE_CODE_STAGES: Record<ScoringFailureCode, readonly FailureStage[]> = {
  [SCORING_FAILURE.PROVIDER_TIMEOUT]: SCORING_STAGES,
  [SCORING_FAILURE.PROVIDER_RATE_LIMITED]: SCORING_STAGES,
  [SCORING_FAILURE.PROVIDER_UNAVAILABLE]: SCORING_STAGES,
  [SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA]: SCORING_STAGES,
  [SCORING_FAILURE.PROVIDER_REJECTED]: SCORING_STAGES,
  [SCORING_FAILURE.OUTPUT_INVALID]: [STAGE.JUDGE],
  [SCORING_FAILURE.STAGE_TIMEOUT]: SCORING_STAGES,
  [SCORING_FAILURE.JOB_LOST]: [FAILURE_STAGE.SUBMIT],
  [SCORING_FAILURE.INTERNAL]: [FAILURE_STAGE.SUBMIT, ...SCORING_STAGES]
}

export const RETRYABLE_FAILURES: readonly ScoringFailureCode[] = [
  SCORING_FAILURE.PROVIDER_TIMEOUT,
  SCORING_FAILURE.PROVIDER_RATE_LIMITED,
  SCORING_FAILURE.PROVIDER_UNAVAILABLE,
  SCORING_FAILURE.OUTPUT_INVALID
]

export const STAGE_MAX_TRIES = 2

export const SCORING_JOB_ATTEMPTS = Object.values(STAGE).length * (STAGE_MAX_TRIES - 1) + 1

export const ASSESSMENT_RESILIENCE = {
  STT: 'groq-stt',
  LLM: 'groq-llm',
  GEMINI_JUDGE: 'gemini-audio-judge',
  PRONUNCIATION: 'azure-speech',
  ANALYZER: 'speprove-analyzer',
  ANALYZER_FEATURES: 'speprove-analyzer-features',
  ANALYZER_PRONUNCIATION: 'speprove-analyzer-pronunciation'
} as const

export const GEMINI_JUDGE_LIMITS = {
  TEMPERATURE: 0,
  MAX_OUTPUT_TOKENS: 4096,
  CIRCUIT_FAILURE_THRESHOLD: 5,
  CIRCUIT_HALF_OPEN_AFTER_MS: 30_000,
  MAX_SUSPECT_WORDS: 8,
  MAX_SUSPECT_WORDS_BY_PART: {
    1: 8,
    2: 16,
    3: 12
  } as Record<number, number>,
  SUSPECT_WORD_SCORE_THRESHOLD: 58,
  SUSPECT_PHONE_GOP_THRESHOLD: -5.5,
  SUSPECT_EDIT_PHONE_GOP_THRESHOLD: -4.5,
  TRIMMED_MEAN_DROP_RATIO: 0.1,
  RECONCILED_CLEAN_MIN_SCORE: 82,
  RECONCILED_MINOR_SCORE: 70,
  RECONCILED_MAJOR_SCORE: 50,
  SHORT_ANSWER_CAP_WORD_COUNT: 12,
  SHORT_ANSWER_MAX_BAND: 4,
  SEVERE_FLUENCY_MIN_DURATION_SEC: 20,
  SEVERE_FLUENCY_MIN_LONG_PAUSES: 4,
  SEVERE_FLUENCY_MAX_MLR_WORDS: 4.5,
  SEVERE_FLUENCY_MAX_BAND: 6,
  DEGRADED_QUALITY_MAX_CONFIDENCE: 0.6,
  LOW_BAND_NO_STRENGTHS_MAX: 5,
  MAX_ADDITIONAL_PRONUNCIATION_ERRORS: 3,
  DELIVERY_SCORE_WEIGHTS: {
    ACCURACY: 0.5,
    FLUENCY: 0.25,
    PROSODY: 0.25
  },
  PROMPT_VERSION: 'evidence-audio-v1'
} as const

export const SCORING_VERSION = 'v1'

export const EVALUATOR_INFO = {
  name: 'groq',
  model: 'openai/gpt-oss-120b',
  promptVersion: 'speaking-evaluation-v3'
} as const

export const PRONUNCIATION_INFO = {
  name: 'azure',
  model: 'speech-pronunciation-assessment',
  config: 'ipa-nbest-v1'
} as const

export const GOP_PRONUNCIATION_INFO = {
  name: 'gop',
  config: 'ctc-gop-sf-v1'
} as const

export const GOP_PRONUNCIATION_LIMITS = {
  REQUEST_TIMEOUT_MS: 60_000,
  MAX_CONCURRENT_CALLS: 1,
  BULKHEAD_QUEUE_SIZE: 8,
  CIRCUIT_FAILURE_THRESHOLD: 5,
  CIRCUIT_HALF_OPEN_AFTER_MS: 30_000,
  MIN_SCORE: 0,
  MAX_SCORE: 100,
  SCORE_MIDPOINT: -3.9,
  SCORE_SLOPE: 0.6,
  MISPRONUNCIATION_THRESHOLD: 60,
  OMISSION_GOP_THRESHOLD: -12.0
} as const

export const NO_WORDS_BAND = 1
export const NO_WORDS_CONFIDENCE = 0

const BYTES_PER_MB = 1024 * 1024

export const AUDIO_GATE_LIMITS = {
  MIN_SPEECH_SECONDS: 0.5,
  REQUEST_TIMEOUT_MS: 5000,
  MAX_CONCURRENT_CALLS: 3,
  BULKHEAD_QUEUE_SIZE: 4,
  CIRCUIT_FAILURE_THRESHOLD: 5,
  CIRCUIT_HALF_OPEN_AFTER_MS: 30_000,
  MAX_AUDIO_BYTES: 15 * BYTES_PER_MB,
  TOKEN_TTL_SECONDS: 60
} as const

export const AUDIO_GATE_DECISION = {
  PASS: 'PASS',
  REJECT: 'REJECT'
} as const

export type AudioGateDecision = (typeof AUDIO_GATE_DECISION)[keyof typeof AUDIO_GATE_DECISION]

export const AUDIO_GATE_REJECT_REASON = {
  NO_SPEECH: 'NO_SPEECH',
  UNREADABLE_AUDIO: 'UNREADABLE_AUDIO'
} as const

export type AudioGateRejectReason = (typeof AUDIO_GATE_REJECT_REASON)[keyof typeof AUDIO_GATE_REJECT_REASON]
