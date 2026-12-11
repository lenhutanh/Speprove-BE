import path from 'path'
import { fromBuffer } from 'file-type'
import { AllowedFileTypeRule, FILE_LIMITS } from '../file.constants'

export function sanitizeFileName(rawName: string): string {
  const baseName = path
    .basename(rawName)
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0)
      if (code < 32 || code === 127 || '<>:"/\\|?*'.includes(ch)) {
        return '_'
      }
      return ch
    })
    .join('')
  const trimmed = baseName.trim() || 'file'
  return trimmed.slice(0, FILE_LIMITS.MAX_FILE_NAME_LENGTH)
}

export function normalizeContentType(rawContentType: string): string {
  return rawContentType.split(';')[0]?.trim().toLowerCase() ?? ''
}

export function extractExtension(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase()
  return ext.startsWith('.') ? ext.slice(1) : ext
}

export async function detectMagicMime(headBytes: Buffer, rule: AllowedFileTypeRule): Promise<string | null> {
  if (headBytes.length === 0) {
    return null
  }

  const detected = await fromBuffer(headBytes)
  if (!detected) {
    return null
  }

  const acceptedMimes = rule.acceptedDetectedMimes ?? [rule.mime]
  if (!acceptedMimes.includes(detected.mime)) {
    return null
  }

  return rule.mime
}
