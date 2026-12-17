import { describe, expect, it } from 'vitest'
import { FILE_LIMITS, FILE_PURPOSE_RULES } from '~/modules/file/file.constants'
import {
  detectMagicMime,
  extractExtension,
  normalizeContentType,
  sanitizeFileName
} from '~/modules/file/validation/file-signature.detector'

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
])
const WAV_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WAVEfmt '),
  Buffer.from([
    0x10, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x80, 0x3e, 0x00, 0x00, 0x00, 0x7d, 0x00, 0x00, 0x02, 0x00, 0x10,
    0x00
  ]),
  Buffer.from('data'),
  Buffer.from([0x00, 0x00, 0x00, 0x00])
])
const WEBM_BYTES = Buffer.from([
  0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d
])

const pngRule = FILE_PURPOSE_RULES.AVATAR.allowedTypes.find((type) => type.mime === 'image/png')!
const jpegRule = FILE_PURPOSE_RULES.AVATAR.allowedTypes.find((type) => type.mime === 'image/jpeg')!
const webmRule = FILE_PURPOSE_RULES.SPEAKING_AUDIO.allowedTypes.find((type) => type.mime === 'audio/webm')!
const wavRule = FILE_PURPOSE_RULES.SPEAKING_AUDIO.allowedTypes.find((type) => type.mime === 'audio/wav')!

describe('sanitizeFileName', () => {
  it('keeps only the base name, so a path cannot escape', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd')
  })

  it('replaces control and reserved characters', () => {
    expect(sanitizeFileName('a\u0000b<c>:d|e?.png')).toBe('a_b_c__d_e_.png')
  })

  it('names an empty file "file" and cuts a long name', () => {
    expect(sanitizeFileName('   ')).toBe('file')
    expect(sanitizeFileName(`${'a'.repeat(300)}.png`)).toHaveLength(FILE_LIMITS.MAX_FILE_NAME_LENGTH)
  })
})

describe('normalizeContentType and extractExtension', () => {
  it('drops parameters and case from the content type', () => {
    expect(normalizeContentType(' Audio/WebM; codecs=opus ')).toBe('audio/webm')
  })

  it('reads the lower-case extension, or nothing', () => {
    expect(extractExtension('Photo.PNG')).toBe('png')
    expect(extractExtension('README')).toBe('')
  })
})

describe('detectMagicMime', () => {
  it('answers the declared type when the bytes match it', async () => {
    expect(await detectMagicMime(PNG_BYTES, pngRule)).toBe('image/png')
  })

  it('accepts a browser recording that the bytes call video/webm as audio/webm', async () => {
    expect(await detectMagicMime(WEBM_BYTES, webmRule)).toBe('audio/webm')
  })

  it('accepts the WAV recording of the browser recorder as audio/wav and refuses it as webm', async () => {
    expect(await detectMagicMime(WAV_BYTES, wavRule)).toBe('audio/wav')
    expect(await detectMagicMime(WAV_BYTES, webmRule)).toBeNull()
  })

  it('refuses bytes of another type, unknown bytes and an empty file', async () => {
    expect(await detectMagicMime(PNG_BYTES, jpegRule)).toBeNull()
    expect(await detectMagicMime(Buffer.from('plain text'), pngRule)).toBeNull()
    expect(await detectMagicMime(Buffer.alloc(0), pngRule)).toBeNull()
  })
})
