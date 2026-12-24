import { StatusCodes } from 'http-status-codes'

export interface ErrorCode {
  readonly code: string
  readonly status: number
  readonly message: string
}

export const ERROR_CODES = {
  // SYSTEM
  INTERNAL_SERVER_ERROR: {
    code: 'SYS_001',
    status: StatusCodes.INTERNAL_SERVER_ERROR,
    message: 'Internal server error'
  },
  MAINTENANCE_MODE: {
    code: 'SYS_002',
    status: StatusCodes.SERVICE_UNAVAILABLE,
    message: 'Service is under maintenance'
  },
  TOO_MANY_REQUESTS: {
    code: 'SYS_003',
    status: StatusCodes.TOO_MANY_REQUESTS,
    message: 'Too many requests'
  },
  SERVICE_UNAVAILABLE: {
    code: 'SYS_004',
    status: StatusCodes.SERVICE_UNAVAILABLE,
    message: 'Service temporarily unavailable'
  },

  // REQUEST
  VALIDATION_ERROR: {
    code: 'REQ_001',
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: 'Validation failed'
  },
  BAD_REQUEST: {
    code: 'REQ_002',
    status: StatusCodes.BAD_REQUEST,
    message: 'Bad request'
  },
  PAYLOAD_TOO_LARGE: {
    code: 'REQ_003',
    status: StatusCodes.REQUEST_TOO_LONG,
    message: 'Request payload is too large'
  },
  UNSUPPORTED_MEDIA_TYPE: {
    code: 'REQ_004',
    status: StatusCodes.UNSUPPORTED_MEDIA_TYPE,
    message: 'Unsupported media type'
  },

  // RESOURCE
  NOT_FOUND: {
    code: 'RES_001',
    status: StatusCodes.NOT_FOUND,
    message: 'Resource not found'
  },
  DUPLICATE_ENTRY: {
    code: 'RES_002',
    status: StatusCodes.CONFLICT,
    message: 'Duplicate entry already exists'
  },
  CONFLICT: {
    code: 'RES_003',
    status: StatusCodes.CONFLICT,
    message: 'Resource conflict'
  },
  RESOURCE_GONE: {
    code: 'RES_004',
    status: StatusCodes.GONE,
    message: 'Resource is no longer available'
  },

  // AUTH
  UNAUTHORIZED: {
    code: 'AUTH_001',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Unauthorized'
  },
  FORBIDDEN: {
    code: 'AUTH_002',
    status: StatusCodes.FORBIDDEN,
    message: 'Forbidden'
  },
  INVALID_TOKEN: {
    code: 'AUTH_003',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Invalid token'
  },
  TOKEN_EXPIRED: {
    code: 'AUTH_004',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Token expired'
  },
  SESSION_EXPIRED: {
    code: 'AUTH_005',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Session expired'
  },
  SESSION_REPLACED: {
    code: 'AUTH_006',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Session was replaced by a new login'
  },
  TOKEN_MISSING: {
    code: 'AUTH_007',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Authentication token is missing'
  },
  OAUTH_STATE_INVALID: {
    code: 'AUTH_008',
    status: StatusCodes.BAD_REQUEST,
    message: 'Invalid OAuth state'
  },
  GOOGLE_EMAIL_NOT_VERIFIED: {
    code: 'AUTH_009',
    status: StatusCodes.BAD_REQUEST,
    message: 'Google email is not verified'
  },
  GOOGLE_ACCOUNT_CONFLICT: {
    code: 'AUTH_010',
    status: StatusCodes.CONFLICT,
    message: 'Google account conflict'
  },
  GOOGLE_ACCOUNT_MISMATCH: {
    code: 'AUTH_011',
    status: StatusCodes.CONFLICT,
    message: 'Google account mismatch'
  },
  GOOGLE_TOKEN_INVALID: {
    code: 'AUTH_012',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Invalid Google token'
  },
  TOKEN_REUSED: {
    code: 'AUTH_013',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Refresh token reuse detected'
  },
  RECENT_SIGN_IN_REQUIRED: {
    code: 'AUTH_014',
    status: StatusCodes.FORBIDDEN,
    message: 'Please sign in again to do this'
  },

  // PERMISSION
  PERMISSION_DENIED: {
    code: 'PERM_001',
    status: StatusCodes.FORBIDDEN,
    message: 'Permission denied'
  },
  ROLE_NOT_ALLOWED: {
    code: 'PERM_002',
    status: StatusCodes.FORBIDDEN,
    message: 'Role is not allowed'
  },

  // ACCOUNT
  ACCOUNT_NOT_VERIFIED: {
    code: 'ACC_001',
    status: StatusCodes.FORBIDDEN,
    message: 'Account is not verified'
  },
  ACCOUNT_LOCKED: {
    code: 'ACC_002',
    status: StatusCodes.FORBIDDEN,
    message: 'Account is locked'
  },
  INVALID_CREDENTIALS: {
    code: 'ACC_003',
    status: StatusCodes.UNAUTHORIZED,
    message: 'Invalid email or password'
  },
  OTP_INVALID: {
    code: 'ACC_004',
    status: StatusCodes.BAD_REQUEST,
    message: 'Invalid OTP'
  },
  OTP_EXPIRED: {
    code: 'ACC_005',
    status: StatusCodes.BAD_REQUEST,
    message: 'OTP expired'
  },

  // BUSINESS
  BUSINESS_RULE_VIOLATION: {
    code: 'BUS_001',
    status: StatusCodes.BAD_REQUEST,
    message: 'Business rule violation'
  },
  OPERATION_NOT_ALLOWED: {
    code: 'BUS_002',
    status: StatusCodes.FORBIDDEN,
    message: 'Operation is not allowed'
  },
  INSUFFICIENT_BALANCE: {
    code: 'BUS_003',
    status: StatusCodes.BAD_REQUEST,
    message: 'Insufficient balance'
  },
  NO_SPEECH_DETECTED: {
    code: 'BUS_004',
    status: StatusCodes.BAD_REQUEST,
    message: 'No speech detected in audio'
  },
  UNREADABLE_AUDIO: {
    code: 'BUS_005',
    status: StatusCodes.BAD_REQUEST,
    message: 'Audio file cannot be read'
  },
  VOICE_ROOM_FULL: {
    code: 'BUS_006',
    status: StatusCodes.CONFLICT,
    message: 'The voice room is full'
  },
  VOICE_ROOM_REMOVED: {
    code: 'BUS_007',
    status: StatusCodes.FORBIDDEN,
    message: 'The host removed you from this voice room'
  },
  VOICE_ROOM_INVITE_INVALID: {
    code: 'BUS_008',
    status: StatusCodes.FORBIDDEN,
    message: 'The invite link of this voice room is not valid'
  },

  // EXTERNAL
  EXTERNAL_SERVICE_ERROR: {
    code: 'EXT_001',
    status: StatusCodes.BAD_GATEWAY,
    message: 'External service error'
  },
  SERVICE_TIMEOUT: {
    code: 'EXT_002',
    status: StatusCodes.GATEWAY_TIMEOUT,
    message: 'External service timed out'
  }
} as const satisfies Record<string, ErrorCode>
