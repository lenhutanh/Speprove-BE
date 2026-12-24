import { env } from '~/config/env.config'
import { AUDIO_GATE_LIMITS } from '../../assessment.constants'
import { AudioUnreadableError } from '../../ports/audio-analysis.provider.interface'
import type { JudgeAudioPayload } from './judge.provider.interface'

const EXT_TO_MIME: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.webm': 'audio/webm',
  '.flac': 'audio/flac'
}

const resolveMimeType = (contentType: string | null, audioUrl: string): string => {
  if (contentType) {
    const clean = contentType.split(';')[0]?.trim().toLowerCase()
    if (clean && clean.startsWith('audio/')) return clean
  }
  try {
    const pathname = new URL(audioUrl).pathname.toLowerCase()
    const match = /\.[a-z0-9]+$/.exec(pathname)
    if (match && EXT_TO_MIME[match[0]]) return EXT_TO_MIME[match[0]]
  } catch {
    return 'audio/webm'
  }
  return 'audio/webm'
}

export const downloadBoundedAudio = async (
  audioUrl: string,
  options: { maxBytes?: number; timeoutMs?: number; fetchFn?: typeof fetch } = {}
): Promise<JudgeAudioPayload> => {
  const maxBytes = options.maxBytes ?? AUDIO_GATE_LIMITS.MAX_AUDIO_BYTES
  const timeoutMs = options.timeoutMs ?? env.HTTP_TIMEOUT_MS
  const fetchFn = options.fetchFn ?? fetch

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchFn(audioUrl, { signal: controller.signal })
    if (!response.ok) {
      const err = new Error(`Failed to fetch audio (${response.status})`) as Error & { status?: number }
      err.status = response.status
      throw err
    }

    const contentLength = Number(response.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new AudioUnreadableError('Audio exceeds maximum allowed size')
    }

    const reader = response.body?.getReader()
    if (!reader) {
      const arrayBuffer = await response.arrayBuffer()
      if (arrayBuffer.byteLength === 0) throw new AudioUnreadableError('Audio body is empty')
      if (arrayBuffer.byteLength > maxBytes) {
        throw new AudioUnreadableError('Audio exceeds maximum allowed size')
      }
      return {
        buffer: Buffer.from(arrayBuffer),
        mimeType: resolveMimeType(response.headers.get('content-type'), audioUrl)
      }
    }

    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new AudioUnreadableError('Audio exceeds maximum allowed size')
      }
      chunks.push(value)
    }

    if (total === 0) throw new AudioUnreadableError('Audio body is empty')
    return {
      buffer: Buffer.concat(chunks, total),
      mimeType: resolveMimeType(response.headers.get('content-type'), audioUrl)
    }
  } finally {
    clearTimeout(timer)
  }
}
