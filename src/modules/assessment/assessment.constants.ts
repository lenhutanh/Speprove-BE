export const ASSESSMENT_TOKENS = {
  IAudioAnalysisProvider: Symbol('IAudioAnalysisProvider')
} as const

export const STAGE = {
  ASR: 'ASR',
  AZURE: 'AZURE',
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

const SCORING_STAGES: Stage[] = [STAGE.ASR, STAGE.AZURE, STAGE.FEATURES, STAGE.JUDGE]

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
  PRONUNCIATION: 'azure-speech',
  ANALYZER: 'speprove-analyzer',
  ANALYZER_FEATURES: 'speprove-analyzer-features'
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
