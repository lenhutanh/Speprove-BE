import { describe, expect, it } from 'vitest'
import type { EvidencePronunciation } from '../../analysis/attempt-evidence.model'
import type { Evaluation } from '../../analysis/evaluation.types'
import { PRONUNCIATION_ERROR_TYPE, PRONUNCIATION_SOURCE } from '../../assessment.constants'
import { SPEECH_QUALITY_FLAG } from '../../features/speech-features.constants'
import type { SpeechFeaturesRecord } from '../../features/speech-features.type'
import { applyScoringGuardrails, reconcilePronunciationEvidence } from './scoring-guardrail.util'

const baseEvaluation = (): Evaluation => ({
  fluency: { band: 7, confidence: 0.9, strengths: ['Good flow'], limitations: [] },
  pronunciation: { band: 7, confidence: 0.85, strengths: ['Clear speech'], limitations: [] },
  lexical: { band: 7, confidence: 0.85, strengths: ['Good range'], limitations: [], issues: [] },
  grammar: { band: 7, confidence: 0.85, strengths: ['Good control'], limitations: [], issues: [] },
  overall: 7,
  confidence: 0.86
})

describe('applyScoringGuardrails', () => {
  it('caps LR and GRA at band 4 for extremely short answers (< 12 words) and recomputes overall', () => {
    const evaluation = baseEvaluation()
    const warnings = applyScoringGuardrails(evaluation, { wordCount: 6 })

    expect(evaluation.lexical?.band).toBe(4)
    expect(evaluation.grammar?.band).toBe(4)
    expect(evaluation.lexical?.strengths).toEqual([])
    expect(evaluation.grammar?.strengths).toEqual([])
    expect(evaluation.overall).toBe(5.5)
    expect(warnings).toContain('GUARDRAIL_SHORT_ANSWER_CAP')
  })

  it('caps fluency at band 6 when long pauses >= 4 and MLR < 4.5 on answers >= 20s', () => {
    const evaluation = baseEvaluation()
    const features = {
      featureVersion: 'v1',
      fluency: {
        speechDurationSec: 25,
        wordCount: 40,
        syllableCount: 60,
        speechRateWpm: 96,
        articulationRateWpm: 130,
        syllableSpeechRate: 2.4,
        syllableArticulationRate: 3.2,
        pauseCount: 9,
        longPauseCount: 5,
        pauseRatePerMin: 21.6,
        meanPauseDurationSec: 0.9,
        maxPauseDurationSec: 1.8,
        totalPauseDurationSec: 8.1,
        pauseRatio: 0.32,
        meanLengthOfRunWords: 4.1,
        meanLengthOfRunSyllables: 6.0
      },
      qualityFlags: []
    } as unknown as SpeechFeaturesRecord

    const warnings = applyScoringGuardrails(evaluation, { features })

    expect(evaluation.fluency?.band).toBe(6)
    expect(warnings).toContain('GUARDRAIL_SEVERE_FLUENCY_BREAKDOWN')
  })

  it('lowers confidence and marks estimated under severe audio quality flags', () => {
    const evaluation = baseEvaluation()
    const features = {
      featureVersion: 'v1',
      fluency: { wordCount: 40, speechDurationSec: 18, longPauseCount: 0, meanLengthOfRunWords: 8 },
      qualityFlags: [SPEECH_QUALITY_FLAG.LOW_SNR]
    } as unknown as SpeechFeaturesRecord

    const warnings = applyScoringGuardrails(evaluation, { features })

    expect(evaluation.estimated).toBe(true)
    expect(evaluation.confidence).toBe(0.6)
    expect(warnings).toContain('GUARDRAIL_DEGRADED_AUDIO_QUALITY')
  })
})

describe('reconcilePronunciationEvidence', () => {
  it('clears false-positive highlights, preserves rawScore/rawErrorType, and stays idempotent on retry', () => {
    const raw: EvidencePronunciation = {
      source: PRONUNCIATION_SOURCE.GOP,
      gopMean: -2.1,
      npviVowel: 48.8,
      scores: { pron: 79, accuracy: 79 },
      words: [
        {
          wordIndex: 0,
          score: 23,
          errorType: PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION,
          expectedIpa: 'kaɪ',
          phonemes: []
        },
        {
          wordIndex: 1,
          score: 48,
          errorType: PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION,
          expectedIpa: 'wɜːkt',
          phonemes: []
        }
      ]
    }

    const evaluation: Evaluation = {
      ...baseEvaluation(),
      deliveryScores: { accuracy: 82, fluency: 88, prosody: 80 },
      pronunciationVerifications: [
        { wordIndex: 0, word: 'Chi', status: 'rejected_asr_or_proper_noun', errorCategory: 'none' },
        {
          wordIndex: 1,
          word: 'worked',
          status: 'confirmed',
          errorCategory: 'ending_sound_omission',
          reasonVi: 'Thiếu âm cuối /t/'
        }
      ]
    }

    const once = reconcilePronunciationEvidence(raw, evaluation, 80)
    const twice = reconcilePronunciationEvidence(once, evaluation, 80)

    expect(once.scores).toEqual({ pron: 83, accuracy: 82, fluency: 88, prosody: 80 })
    expect(once.rawScores).toEqual({ pron: 79, accuracy: 79, contentAccuracy: 80 })
    expect(once.words[0]).toMatchObject({
      wordIndex: 0,
      errorType: PRONUNCIATION_ERROR_TYPE.NONE,
      rawScore: 23,
      rawErrorType: PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION
    })
    expect(once.words[0].score).toBeGreaterThanOrEqual(80)
    expect(once.words[1]).toMatchObject({
      wordIndex: 1,
      errorType: PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION,
      rawScore: 48,
      score: 48
    })
    expect(twice).toEqual(once)
  })
})
