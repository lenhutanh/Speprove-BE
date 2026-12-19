import { describe, expect, it, vi } from 'vitest'
import { SCORING_FAILURE, STAGE } from '../../assessment.constants'
import { classifyFailure } from '../classify-failure.util'
import type { PipelineState } from '../pipeline-state'
import { AsrStage } from './asr.stage'

const makeState = (): PipelineState => ({
  input: { attemptId: 'a-1', audioFileId: 'f-1', questionContent: 'Describe a trip', part: 2 },
  stages: [],
  asr: null,
  words: [],
  pronunciation: [],
  pauses: [],
  features: null,
  judgements: [],
  versions: {}
})

describe('AsrStage', () => {
  it('persists aggregated ASR quality metrics from STT provider', async () => {
    const stage = new AsrStage(
      {
        transcribe: vi.fn().mockResolvedValue({
          transcript: 'Hello world',
          duration: 5,
          confidence: 0.819,
          avgLogprob: -0.2,
          maxCompressionRatio: 1.4,
          provider: { name: 'groq', model: 'whisper-large-v3' }
        })
      },
      { getUrl: vi.fn().mockResolvedValue('https://files/f-1') }
    )
    const state = makeState()

    await stage.run(state)

    expect(state.asr).toMatchObject({
      rawText: 'Hello world',
      confidence: 0.819,
      avgLogprob: -0.2,
      maxCompressionRatio: 1.4
    })
  })

  it('rejects ASR output when maxCompressionRatio exceeds hallucination limit', async () => {
    const stage = new AsrStage(
      {
        transcribe: vi.fn().mockResolvedValue({
          transcript: 'hello hello hello hello',
          duration: 5,
          confidence: 0.5,
          avgLogprob: -0.7,
          maxCompressionRatio: 2.9,
          provider: { name: 'groq', model: 'whisper-large-v3' }
        })
      },
      { getUrl: vi.fn().mockResolvedValue('https://files/f-1') }
    )
    const state = makeState()

    let caught: unknown
    try {
      await stage.run(state)
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(Error)
    expect(classifyFailure(caught, STAGE.ASR)).toBe(SCORING_FAILURE.PROVIDER_REJECTED)
  })
})
