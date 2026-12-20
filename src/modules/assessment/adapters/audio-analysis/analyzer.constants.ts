export const ANALYZER_JWT = {
  ALGORITHM: 'ES256',
  TYPE: 'at+jwt',
  SCOPE_VAD: 'vad',
  SCOPE_SPEECH_FEATURES: 'speech-features',
  SCOPE_PRONUNCIATION: 'pronunciation'
} as const

export const ANALYZER_ROUTES = {
  VAD: '/v1/vad',
  SPEECH_FEATURES: '/v1/speech-features',
  PRONUNCIATION: '/v1/pronunciation'
} as const

export const ANALYZER_HEADERS = {
  CONTENT_TYPE_OCTET: 'application/octet-stream',
  REQUEST_ID: 'X-Request-Id',
  RETRY_AFTER: 'retry-after'
} as const

export const ANALYZER_ERROR_CODES = {
  UNREADABLE_AUDIO: 'AUD_001',
  AUDIO_TOO_LONG: 'AUD_002',
  VALIDATION_FAILED: 'REQ_001',
  PAYLOAD_TOO_LARGE: 'REQ_003',
  SERVICE_UNAVAILABLE: 'SYS_004'
} as const
