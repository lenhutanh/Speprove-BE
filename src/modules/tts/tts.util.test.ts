import { describe, expect, it } from 'vitest'
import { buildTTSCacheKey, normalizeTTSText } from './tts.util'

const ARIA = { voiceCode: 'en-US-AriaNeural', speed: 1, pitch: 0 }

describe('buildTTSCacheKey', () => {
  it('collapses whitespace but keeps case, so "US" and "us" are different audio', () => {
    expect(normalizeTTSText('  Do you\n like   reading? ')).toBe('Do you like reading?')
    expect(buildTTSCacheKey({ text: 'Do you  like it', ...ARIA })).toBe(
      buildTTSCacheKey({ text: 'Do you like it', ...ARIA })
    )
    expect(buildTTSCacheKey({ text: 'US', ...ARIA })).not.toBe(buildTTSCacheKey({ text: 'us', ...ARIA }))
    expect(buildTTSCacheKey({ text: 'Hi', ...ARIA })).not.toBe(buildTTSCacheKey({ text: 'Hi', ...ARIA, speed: 1.2 }))
  })
})
