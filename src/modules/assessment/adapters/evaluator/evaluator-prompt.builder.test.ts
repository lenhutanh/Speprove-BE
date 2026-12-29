import { describe, expect, it } from 'vitest'
import { EvaluatorPromptBuilder } from './evaluator-prompt.builder'
import { PART_GUIDANCE, PRONUNCIATION_RUBRIC } from './rubric.constants'
import type { EvaluateInput } from './llm-evaluator.service'

const builder = new EvaluatorPromptBuilder()

const input = (part: number, overrides: Partial<EvaluateInput> = {}): EvaluateInput => ({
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
      wordCount: 6
    }
  },
  ...overrides
})

describe('EvaluatorPromptBuilder.build', () => {
  it.each([1, 2, 3])('puts the guidance of part %s in the prompt and no other guidance', (part) => {
    const prompt = builder.build(input(part))

    expect(prompt).toContain(`Part guidance:\n${PART_GUIDANCE[part]}`)
    for (const other of [1, 2, 3].filter((value) => value !== part)) {
      expect(prompt).not.toContain(PART_GUIDANCE[other])
    }
  })

  it('writes delivery numbers with pause ratio as rounded percentage and omits legacy Azure wording', () => {
    const prompt = builder.build(input(1))

    expect(prompt).toContain('Fluency & Coherence Metrics:')
    expect(prompt).toContain('- Speech Rate: 102.9 words/min')
    expect(prompt).toContain('- Pause Ratio: 51%')
    expect(prompt).toContain('- Average Uninterrupted Run: 3 words')
    expect(prompt).toContain('- Long Pauses (>=1s): 1')
    expect(prompt).toContain('- Duration: 3.5 seconds')
    expect(prompt).toContain('- Word Count: 6')
    expect(prompt).not.toContain('Azure')
  })

  it('uses zero for absent metrics and keeps transcript at the end', () => {
    const empty = builder.build(input(2, { speechAnalysis: {} }))

    expect(empty).toContain('- Speech Rate: 0 words/min')
    expect(empty).toContain('- Pause Ratio: 0%')
    expect(empty).toContain('- Duration: 0 seconds')
    expect(empty).toContain('Question / cue card:\nDo you like music?')
    expect(empty.endsWith('I think that, it is good.')).toBe(true)
  })

  it('includes pronunciation rubric, separated metrics, pause markers, neutral suspects, and verification rules in audio-native mode', () => {
    const prompt = builder.build(
      input(1, {
        mode: 'audio-native',
        pauseAnnotatedTranscript: 'I think [pause 0.7s] that it is good.',
        spontaneousPronunciation: {
          accentMatched: 'EN_US',
          npviVowel: 48.8,
          contentWordsAccuracy: 80,
          eligibleContentWordCount: 4,
          suspectWords: [{ wordIndex: 1, word: 'think', offsetSec: 0.4, expectedIpa: 'θɪŋk' }]
        },
        features: {
          featureVersion: 'v1',
          audio: { speechSeconds: 12, totalSeconds: 15, speechRatio: 0.8, snrDb: 24.5, clippingRatio: 0 },
          prosody: {
            voicedRatio: 0.7,
            f0MeanHz: 140,
            f0SdSemitones: 3.1,
            f0RangeSemitones: 7.2,
            intensitySdDb: 6.4,
            intensityRangeDb: 22
          },
          asrQuality: { avgLogprob: -0.15, confidence: 0.86, maxCompressionRatio: 1.3 },
          fluency: {
            speechDurationSec: 12,
            wordCount: 30,
            syllableCount: 45,
            speechRateWpm: 150,
            articulationRateWpm: 175,
            syllableSpeechRate: 3.75,
            syllableArticulationRate: 4.3,
            pauseCount: 3,
            longPauseCount: 0,
            pauseRatePerMin: 15,
            meanPauseDurationSec: 0.4,
            maxPauseDurationSec: 0.7,
            totalPauseDurationSec: 1.2,
            pauseRatio: 0.1,
            meanLengthOfRunWords: 7.5,
            meanLengthOfRunSyllables: 11.2
          },
          qualityFlags: []
        }
      })
    )

    expect(prompt).toContain(PRONUNCIATION_RUBRIC)
    expect(prompt).toContain('Fluency & Coherence Metrics:')
    expect(prompt).toContain('Pronunciation & Prosody Metrics:')
    expect(prompt).toContain('Strict separation between Fluency and Pronunciation feedback:')
    expect(prompt).toContain('Verify EVERY item in suspectWordsToListen')
    expect(prompt).toContain('"word":"think"')
    expect(prompt).not.toContain('spokenIpa')
    expect(prompt).not.toContain('Default to "rejected_clear_or_linked"')
    expect(prompt).toContain('Pitch Variation: 3.1 semitones')
    expect(prompt).toContain('Vowel Stress Rhythm: 48.8')
    expect(prompt).toContain('[pause 0.7s]')
    expect(prompt).toContain('NO DUPLICATION between issues and limitations')
    expect(prompt).toContain('targetSuggestion')
    expect(prompt).toContain('NEVER mention internal metric acronyms')
    expect(prompt.length).toBeLessThan(12_000)
  })
})
