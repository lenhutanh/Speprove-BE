export const TTS_TOKENS = {
  ITTSProvider: Symbol('ITTSProvider'),
  IGeneratedAudioRepository: Symbol('IGeneratedAudioRepository')
} as const

export const PROVIDER_VOICE_GENDER = {
  FEMALE: 'FEMALE',
  MALE: 'MALE'
} as const

export const TTS_AUDIO_FORMAT = {
  MIME_TYPE: 'audio/mpeg',
  FILE_NAME: 'audio.mp3'
} as const

export const TTS_RESILIENCE = {
  SERVICE_NAME: 'tts',
  TIMEOUT_MS: 10_000,
  CONCURRENCY: 3,
  QUEUE: 50
} as const

export const TTS_MESSAGES = {
  UNAVAILABLE: 'Text-to-speech is temporarily unavailable'
} as const
