import { describe, expect, it, vi } from 'vitest'
import { GroqTextJudgeProvider } from './groq-text-judge.provider'

describe('GroqTextJudgeProvider', () => {
  it('delegates text prompt to ILLMProvider with supportsAudio = false', async () => {
    const complete = vi.fn().mockResolvedValue('{"fluency":{"band":6}}')
    const provider = new GroqTextJudgeProvider({ complete })

    expect(provider.supportsAudio).toBe(false)
    const result = await provider.evaluate({ prompt: 'score this' })

    expect(complete).toHaveBeenCalledWith('score this')
    expect(result).toEqual({
      rawText: '{"fluency":{"band":6}}',
      provider: 'groq',
      model: 'openai/gpt-oss-120b'
    })
  })
})
