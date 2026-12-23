export const FILE_TOKENS = {
  IStorageProvider: Symbol('IStorageProvider'),
  IFileRepository: Symbol('IFileRepository')
} as const

export const FILE_STATUS = {
  PENDING_UPLOAD: 'PENDING_UPLOAD',
  READY: 'READY',
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
  DELETED: 'DELETED'
} as const

export type FileStatus = (typeof FILE_STATUS)[keyof typeof FILE_STATUS]

export const FILE_VISIBILITY = {
  PUBLIC: 'PUBLIC',
  PRIVATE: 'PRIVATE'
} as const

export type FileVisibility = (typeof FILE_VISIBILITY)[keyof typeof FILE_VISIBILITY]

export const FILE_DOWNLOAD_DISPOSITION = {
  INLINE: 'inline',
  ATTACHMENT: 'attachment'
} as const

export type FileDownloadDisposition = (typeof FILE_DOWNLOAD_DISPOSITION)[keyof typeof FILE_DOWNLOAD_DISPOSITION]

export const FILE_PURPOSE = {
  SPEAKING_AUDIO: 'SPEAKING_AUDIO',
  AVATAR: 'AVATAR',
  FORECAST_THUMBNAIL: 'FORECAST_THUMBNAIL',
  TTS_AUDIO: 'TTS_AUDIO',
  CHAT_ATTACHMENT: 'CHAT_ATTACHMENT'
} as const

export type FilePurpose = (typeof FILE_PURPOSE)[keyof typeof FILE_PURPOSE]

export const CLIENT_UPLOAD_PURPOSES = [
  FILE_PURPOSE.AVATAR,
  FILE_PURPOSE.SPEAKING_AUDIO,
  FILE_PURPOSE.CHAT_ATTACHMENT,
  FILE_PURPOSE.FORECAST_THUMBNAIL
] as const

export interface AllowedFileTypeRule {
  readonly mime: string
  readonly extensions: readonly string[]
  readonly acceptedDetectedMimes?: readonly string[]
}

export interface FilePurposeRule {
  readonly visibility: FileVisibility
  readonly downloadDisposition: FileDownloadDisposition
  readonly maxSizeBytes: number
  readonly allowedTypes: readonly AllowedFileTypeRule[]
}

const MB = 1024 * 1024

export const FILE_PURPOSE_RULES: Record<FilePurpose, FilePurposeRule> = {
  [FILE_PURPOSE.SPEAKING_AUDIO]: {
    visibility: FILE_VISIBILITY.PRIVATE,
    downloadDisposition: FILE_DOWNLOAD_DISPOSITION.INLINE,
    maxSizeBytes: 15 * MB,
    allowedTypes: [
      { mime: 'audio/webm', extensions: ['webm'], acceptedDetectedMimes: ['audio/webm', 'video/webm'] },
      { mime: 'audio/mpeg', extensions: ['mp3'] },
      { mime: 'audio/mp4', extensions: ['m4a', 'mp4'], acceptedDetectedMimes: ['audio/mp4', 'audio/m4a', 'video/mp4'] },
      { mime: 'audio/ogg', extensions: ['ogg', 'oga'], acceptedDetectedMimes: ['audio/ogg', 'application/ogg'] },
      {
        mime: 'audio/wav',
        extensions: ['wav'],
        acceptedDetectedMimes: ['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/vnd.wave']
      }
    ]
  },
  [FILE_PURPOSE.AVATAR]: {
    visibility: FILE_VISIBILITY.PUBLIC,
    downloadDisposition: FILE_DOWNLOAD_DISPOSITION.INLINE,
    maxSizeBytes: 5 * MB,
    allowedTypes: [
      { mime: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
      { mime: 'image/png', extensions: ['png'] },
      { mime: 'image/webp', extensions: ['webp'] }
    ]
  },
  [FILE_PURPOSE.FORECAST_THUMBNAIL]: {
    visibility: FILE_VISIBILITY.PUBLIC,
    downloadDisposition: FILE_DOWNLOAD_DISPOSITION.INLINE,
    maxSizeBytes: 5 * MB,
    allowedTypes: [
      { mime: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
      { mime: 'image/png', extensions: ['png'] },
      { mime: 'image/webp', extensions: ['webp'] }
    ]
  },
  [FILE_PURPOSE.TTS_AUDIO]: {
    visibility: FILE_VISIBILITY.PUBLIC,
    downloadDisposition: FILE_DOWNLOAD_DISPOSITION.INLINE,
    maxSizeBytes: 10 * MB,
    allowedTypes: [{ mime: 'audio/mpeg', extensions: ['mp3'] }]
  },
  [FILE_PURPOSE.CHAT_ATTACHMENT]: {
    visibility: FILE_VISIBILITY.PRIVATE,
    downloadDisposition: FILE_DOWNLOAD_DISPOSITION.ATTACHMENT,
    maxSizeBytes: 15 * MB,
    allowedTypes: [
      { mime: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
      { mime: 'image/png', extensions: ['png'] },
      { mime: 'image/webp', extensions: ['webp'] },
      { mime: 'audio/webm', extensions: ['webm'], acceptedDetectedMimes: ['audio/webm', 'video/webm'] },
      { mime: 'audio/mpeg', extensions: ['mp3'] },
      { mime: 'audio/mp4', extensions: ['m4a', 'mp4'], acceptedDetectedMimes: ['audio/mp4', 'audio/m4a', 'video/mp4'] },
      { mime: 'audio/ogg', extensions: ['ogg', 'oga'], acceptedDetectedMimes: ['audio/ogg', 'application/ogg'] },
      { mime: 'application/pdf', extensions: ['pdf'] }
    ]
  }
} as const

export const FILE_REJECT_REASON = {
  SIZE_MISMATCH: 'SIZE_MISMATCH',
  INVALID_FILE_TYPE: 'INVALID_FILE_TYPE'
} as const

export type FileRejectReason = (typeof FILE_REJECT_REASON)[keyof typeof FILE_REJECT_REASON]

export const FILE_LIMITS = {
  MAX_UNCLAIMED_PER_USER: 20,
  MAGIC_BYTES_READ_SIZE: 8192,
  PENDING_TTL_MS: 60 * 60 * 1000,
  UNCLAIMED_TTL_MS: 24 * 60 * 60 * 1000,
  CLEANUP_BATCH_SIZE: 100,
  CLEANUP_INTERVAL_MS: 15 * 60 * 1000,
  MAX_FILE_NAME_LENGTH: 255,
  MAX_CONTENT_TYPE_LENGTH: 100,
  MAX_CLAIM_BATCH_SIZE: 20
} as const

export const FILE_RESILIENCE = {
  SERVICE_NAME: 'storage',
  FAILURE_THRESHOLD: 5,
  HALF_OPEN_AFTER_MS: 30_000
} as const

export const FILE_JOB_NAME = {
  CLEANUP: 'file:cleanup'
} as const

export const PUBLIC_FILE_URL_SELECT = 'storageKey'

export const FILE_HTTP_HEADERS = {
  CACHE_CONTROL_NO_STORE: 'no-store',
  CACHE_CONTROL_IMMUTABLE: 'public, max-age=31536000, immutable',
  OCTET_STREAM: 'application/octet-stream'
} as const
