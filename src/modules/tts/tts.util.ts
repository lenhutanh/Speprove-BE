import crypto from 'crypto'
import { TTSAudioRequest } from './tts.type'

// Case is kept: "US" and "us" are spoken differently
export const normalizeTTSText = (text: string): string => text.trim().replace(/\s+/g, ' ')

export const buildTTSCacheKey = (request: TTSAudioRequest): string =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify([normalizeTTSText(request.text), request.voiceCode, request.speed, request.pitch]))
    .digest('hex')
