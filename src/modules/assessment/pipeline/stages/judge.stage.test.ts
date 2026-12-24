import { describe, expect, it, vi } from 'vitest'
import { EvaluatorPromptBuilder } from '../../adapters/evaluator/evaluator-prompt.builder'
import { EvaluatorResponseParser } from '../../adapters/evaluator/evaluator-response.parser'
import { LLMEvaluator } from '../../adapters/evaluator/llm-evaluator.service'
import { RuleBasedScorer } from '../../adapters/evaluator/rule-based-scorer.service'
import type { IJudgeProvider } from '../../adapters/judge/judge.provider.interface'
import {
  GEMINI_JUDGE_LIMITS,
  PRONUNCIATION_ACCENT,
  PRONUNCIATION_EDIT_OP,
  PRONUNCIATION_ERROR_TYPE,
  PRONUNCIATION_SOURCE,
  STAGE
} from '../../assessment.constants'
import type { PipelineState } from '../pipeline-state'
import { JudgeStage } from './judge.stage'

const buildState = (): PipelineState => ({
  input: {
    attemptId: 'att-1',
    audioFileId: 'file-1',
    questionContent: 'Tell me about your hometown.',
    part: 1
  },
  stages: [],
  asr: {
    rawText: 'I live in Danang and worked hard every single day of the week.',
    cleanText: 'I live in Danang and worked hard every single day of the week.',
    scoringText: 'I live in Danang and worked hard every single day of the week.',
    provider: 'groq',
    model: 'whisper-large-v3-turbo'
  },
  words: ['I', 'live', 'in', 'Danang', 'and', 'worked', 'hard', 'every', 'single', 'day', 'of', 'the', 'week'].map(
    (text, index) => ({
      index,
      text,
      startTime: index * 0.4,
      endTime: index * 0.4 + 0.3,
      punctuationAfter: index === 12 ? '.' : ''
    })
  ),
  pauses: [{ afterWordIndex: 3, startTime: 1.5, endTime: 2.1, duration: 0.6 }],
  pronunciation: [
    {
      source: PRONUNCIATION_SOURCE.GOP,
      accentMatched: PRONUNCIATION_ACCENT.EN_US,
      gopMean: -2.0,
      npviVowel: 50.1,
      scores: { pron: 78, accuracy: 78 },
      words: [
        {
          wordIndex: 3,
          score: 25,
          errorType: PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION,
          expectedIpa: 'hænɔɪ',
          spokenIpa: 'hanoi',
          phonemes: [{ symbol: 'æ', gop: -7.0, editOp: PRONUNCIATION_EDIT_OP.SUBSTITUTION }]
        },
        {
          wordIndex: 5,
          score: 48,
          errorType: PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION,
          expectedIpa: 'wɜːkt',
          spokenIpa: 'wɜːk',
          phonemes: [{ symbol: 't', gop: -7.2, editOp: PRONUNCIATION_EDIT_OP.DELETION }]
        }
      ]
    }
  ],
  features: {
    featureVersion: 'v1',
    audio: { speechSeconds: 5, totalSeconds: 5.5, speechRatio: 0.9, snrDb: 22, clippingRatio: 0 },
    prosody: {
      voicedRatio: 0.7,
      f0MeanHz: 140,
      f0SdSemitones: 3.0,
      f0RangeSemitones: 7.0,
      intensitySdDb: 6.0,
      intensityRangeDb: 20
    },
    asrQuality: { avgLogprob: -0.1, confidence: 0.9, maxCompressionRatio: 1.2 },
    fluency: {
      speechDurationSec: 5.1,
      wordCount: 13,
      syllableCount: 16,
      speechRateWpm: 153,
      articulationRateWpm: 173,
      syllableSpeechRate: 3.1,
      syllableArticulationRate: 3.5,
      pauseCount: 1,
      longPauseCount: 0,
      pauseRatePerMin: 11.8,
      meanPauseDurationSec: 0.6,
      maxPauseDurationSec: 0.6,
      totalPauseDurationSec: 0.6,
      pauseRatio: 0.12,
      meanLengthOfRunWords: 6.5,
      meanLengthOfRunSyllables: 8.0
    },
    qualityFlags: []
  },
  judgements: [],
  versions: { pipeline: 'v1' }
})

describe('JudgeStage', () => {
  it('runs audio-native Gemini judge, reconciles pronunciation evidence, preserves raw GOP, and stays idempotent on retry', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () => new Response(Buffer.from('audio-bytes'), { status: 200, headers: { 'content-type': 'audio/webm' } })
      )

    const evaluateSpy = vi.fn().mockResolvedValue({
      rawText: JSON.stringify({
        scores: { accuracy: 81, fluency: 86, prosody: 79 },
        fluency: { band: 7, confidence: 0.85, strengths: ['Nói mạch lạc'], limitations: [] },
        pronunciation: { band: 6, confidence: 0.84, strengths: ['Rõ ý'], limitations: ['Nuốt âm cuối /t/'] },
        lexical: { band: 7, confidence: 0.8, strengths: [], limitations: [], issues: [] },
        grammar: { band: 7, confidence: 0.8, strengths: [], limitations: [], issues: [] },
        verifiedPronunciationErrors: [
          {
            wordIndex: 5,
            word: 'worked',
            status: 'confirmed',
            errorCategory: 'ending_sound_omission',
            expectedIpa: 'wɜːkt',
            heardDetail: 'work',
            reasonVi: 'Thiếu âm cuối /t/.'
          }
        ],
        additionalAudibleErrors: []
      }),
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      tokenUsage: { audioTokens: 138, textTokens: 1800, cachedTokens: 0, outputTokens: 520, thoughtsTokens: 0 }
    })

    const judgeProvider: IJudgeProvider = {
      providerName: 'gemini',
      model: 'gemini-3.5-flash-lite',
      supportsAudio: true,
      evaluate: evaluateSpy
    }
    const evaluator = new LLMEvaluator(
      judgeProvider,
      new EvaluatorPromptBuilder(),
      new EvaluatorResponseParser(new RuleBasedScorer())
    )
    const getUrl = vi.fn().mockResolvedValue('https://r2.example.com/file-1.webm')
    const stage = new JudgeStage(evaluator, { getUrl })

    const state = buildState()
    await stage.run(state)

    expect(stage.name).toBe(STAGE.JUDGE)
    expect(getUrl).toHaveBeenCalledWith('file-1')
    expect(evaluateSpy).toHaveBeenCalledTimes(1)
    expect(evaluateSpy.mock.calls[0][0].audio?.mimeType).toBe('audio/webm')
    expect(evaluateSpy.mock.calls[0][0].prompt).not.toContain('"word":"Danang"')
    expect(evaluateSpy.mock.calls[0][0].prompt).toContain('"word":"worked"')
    expect(evaluateSpy.mock.calls[0][0].prompt).toContain('[pause 0.6s]')

    expect(state.versions.judge).toEqual({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      promptVersion: GEMINI_JUDGE_LIMITS.PROMPT_VERSION
    })
    expect(state.judgements[0]).toMatchObject({
      provider: 'gemini',
      overall: 7,
      deliveryScores: { accuracy: 81, fluency: 86, prosody: 79 },
      tokenUsage: { audioTokens: 138, textTokens: 1800, cachedTokens: 0, outputTokens: 520, thoughtsTokens: 0 }
    })
    expect(state.pronunciation[0].scores).toEqual({ pron: 82, accuracy: 81, fluency: 86, prosody: 79 })
    expect(state.pronunciation[0].words[0]).toMatchObject({
      wordIndex: 3,
      errorType: PRONUNCIATION_ERROR_TYPE.NONE,
      rawScore: 25
    })
    expect(state.pronunciation[0].words[0].score).toBeGreaterThanOrEqual(80)
    expect(state.pronunciation[0].words[1]).toMatchObject({
      wordIndex: 5,
      errorType: PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION,
      rawScore: 48
    })

    const firstPrompt = evaluateSpy.mock.calls[0][0].prompt
    await stage.run(state)
    expect(evaluateSpy.mock.calls[1][0].prompt).toBe(firstPrompt)

    fetchSpy.mockRestore()
  })
})
