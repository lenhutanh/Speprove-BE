import { describe, expect, it } from 'vitest'
import { EvaluatorPromptBuilder } from './evaluator-prompt.builder'
import { PART_GUIDANCE } from './rubric.constants'
import type { EvaluateInput } from './llm-evaluator.service'

const builder = new EvaluatorPromptBuilder()

const input = (part: number, metrics: Record<string, number> = {}) =>
  ({
    transcript: 'I think that, it is good.',
    question: 'Do you like music?',
    part,
    speechAnalysis: {
      fluencyMetrics: {
        speechRate: 102.9,
        pauseRatio: 0.51,
        meanLengthOfRun: 3,
        longPauseCount: 1,
        speechDuration: 3.5,
        duration: 4,
        wordCount: 6,
        ...metrics
      }
    }
  }) as unknown as EvaluateInput

describe('EvaluatorPromptBuilder.build', () => {
  it('[AC12] builds the same prompt text as before for part 1', () => {
    expect(builder.build(input(1))).toMatchSnapshot()
  })

  it.each([1, 2, 3])('[AC12] puts the guidance of part %s in the prompt and no other guidance', (part) => {
    const prompt = builder.build(input(part))

    expect(prompt).toContain(`Part guidance:\n${PART_GUIDANCE[part]}`)
    for (const other of [1, 2, 3].filter((value) => value !== part)) {
      expect(prompt).not.toContain(PART_GUIDANCE[other])
    }
  })

  it('[AC12] writes the six delivery numbers, with the pause ratio as a rounded percentage', () => {
    const prompt = builder.build(input(1))

    expect(prompt).toContain('- Speech Rate: 102.9 WPM')
    expect(prompt).toContain('- Pause Ratio: 51%')
    expect(prompt).toContain('- Mean Length of Run: 3 words')
    expect(prompt).toContain('- Long Pauses: 1')
    expect(prompt).toContain('- Duration: 3.5 seconds')
    expect(prompt).toContain('- Word Count: 6')
  })

  it('[AC12] uses the audio duration when the speech duration is missing, and zero for absent metrics', () => {
    const withoutSpeech = builder.build({
      ...input(1),
      speechAnalysis: { fluencyMetrics: { duration: 4 } }
    } as unknown as EvaluateInput)
    const empty = builder.build({ ...input(1), speechAnalysis: {} } as unknown as EvaluateInput)

    expect(withoutSpeech).toContain('- Duration: 4 seconds')
    expect(empty).toContain('- Speech Rate: 0 WPM')
    expect(empty).toContain('- Pause Ratio: 0%')
    expect(empty).toContain('- Duration: 0 seconds')
  })

  it('[AC12] puts the question and the transcript at the end of the prompt', () => {
    const prompt = builder.build(input(2))

    expect(prompt).toContain('Question / cue card:\nDo you like music?')
    expect(prompt.endsWith('I think that, it is good.')).toBe(true)
  })
})
