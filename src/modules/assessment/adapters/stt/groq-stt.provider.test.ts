import { describe, expect, it } from 'vitest'
import { env } from '~/config/env.config'
import { summarizeGroqSegments } from './groq-stt.provider'

describe('summarizeGroqSegments', () => {
  it('computes duration-weighted avgLogprob, confidence, and maxCompressionRatio', () => {
    const summary = summarizeGroqSegments([
      { start: 0, end: 2, avg_logprob: -0.2, compression_ratio: 1.2 },
      { start: 2, end: 6, avg_logprob: -0.5, compression_ratio: 1.8 }
    ])

    expect(summary.avgLogprob).toBe(-0.4)
    expect(summary.confidence).toBe(0.67)
    expect(summary.maxCompressionRatio).toBe(1.8)
  })

  it('returns empty object when segments are missing or empty', () => {
    expect(summarizeGroqSegments(undefined)).toEqual({})
    expect(summarizeGroqSegments([])).toEqual({})
  })

  it('defaults STT model to whisper-large-v3-turbo', () => {
    expect(env.SCORING.STT_MODEL).toBe('whisper-large-v3-turbo')
  })
})
