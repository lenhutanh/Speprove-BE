import type { EvidencePronunciation } from '../../analysis/attempt-evidence.model'
import type { Evaluation } from '../../analysis/evaluation.types'
import { GEMINI_JUDGE_LIMITS, PRONUNCIATION_ERROR_TYPE } from '../../assessment.constants'
import { SPEECH_QUALITY_FLAG } from '../../features/speech-features.constants'
import type { SpeechFeaturesRecord } from '../../features/speech-features.type'

const SEVERE_QUALITY_FLAGS: ReadonlySet<string> = new Set([
  SPEECH_QUALITY_FLAG.LOW_SNR,
  SPEECH_QUALITY_FLAG.CLIPPED,
  SPEECH_QUALITY_FLAG.LOW_ASR_CONFIDENCE
])

export type GuardrailContext = {
  wordCount?: number
  features?: SpeechFeaturesRecord | null
}

const snapOverallBand = (value: number): number => Math.min(9, Math.max(1, Math.round(value * 2) / 2))

const clampScore100 = (value: number): number => Math.min(100, Math.max(0, Math.round(value)))

export const computeOverallBand = (evaluation: Evaluation): number | null => {
  const bands = [
    evaluation.fluency?.band,
    evaluation.pronunciation?.band,
    evaluation.lexical?.band,
    evaluation.grammar?.band
  ].filter((band): band is number => typeof band === 'number' && Number.isFinite(band))

  if (bands.length !== 4) return null
  return snapOverallBand(bands.reduce((sum, band) => sum + band, 0) / bands.length)
}

export const applyScoringGuardrails = (evaluation: Evaluation, context: GuardrailContext): string[] => {
  const warnings: string[] = []
  const wordCount = context.features?.fluency?.wordCount ?? context.wordCount

  if (typeof wordCount === 'number' && wordCount > 0 && wordCount < GEMINI_JUDGE_LIMITS.SHORT_ANSWER_CAP_WORD_COUNT) {
    let capped = false
    if (evaluation.lexical?.band != null && evaluation.lexical.band > GEMINI_JUDGE_LIMITS.SHORT_ANSWER_MAX_BAND) {
      evaluation.lexical.band = GEMINI_JUDGE_LIMITS.SHORT_ANSWER_MAX_BAND
      capped = true
    }
    if (evaluation.grammar?.band != null && evaluation.grammar.band > GEMINI_JUDGE_LIMITS.SHORT_ANSWER_MAX_BAND) {
      evaluation.grammar.band = GEMINI_JUDGE_LIMITS.SHORT_ANSWER_MAX_BAND
      capped = true
    }
    if (capped) warnings.push('GUARDRAIL_SHORT_ANSWER_CAP')
  }

  const fluencyFeatures = context.features?.fluency
  if (
    fluencyFeatures &&
    fluencyFeatures.speechDurationSec >= GEMINI_JUDGE_LIMITS.SEVERE_FLUENCY_MIN_DURATION_SEC &&
    fluencyFeatures.longPauseCount >= GEMINI_JUDGE_LIMITS.SEVERE_FLUENCY_MIN_LONG_PAUSES &&
    fluencyFeatures.meanLengthOfRunWords < GEMINI_JUDGE_LIMITS.SEVERE_FLUENCY_MAX_MLR_WORDS &&
    evaluation.fluency?.band != null &&
    evaluation.fluency.band > GEMINI_JUDGE_LIMITS.SEVERE_FLUENCY_MAX_BAND
  ) {
    evaluation.fluency.band = GEMINI_JUDGE_LIMITS.SEVERE_FLUENCY_MAX_BAND
    warnings.push('GUARDRAIL_SEVERE_FLUENCY_BREAKDOWN')
  }

  const criteria = [evaluation.fluency, evaluation.pronunciation, evaluation.lexical, evaluation.grammar]
  for (const criterion of criteria) {
    if (
      criterion &&
      criterion.band != null &&
      criterion.band <= GEMINI_JUDGE_LIMITS.LOW_BAND_NO_STRENGTHS_MAX &&
      criterion.strengths?.length
    ) {
      criterion.strengths = []
    }
  }

  const hasSevereQualityFlag = (context.features?.qualityFlags ?? []).some((flag) => SEVERE_QUALITY_FLAGS.has(flag))
  if (hasSevereQualityFlag) {
    evaluation.estimated = true
    if (evaluation.confidence != null) {
      evaluation.confidence = Math.min(evaluation.confidence, GEMINI_JUDGE_LIMITS.DEGRADED_QUALITY_MAX_CONFIDENCE)
    } else {
      evaluation.confidence = GEMINI_JUDGE_LIMITS.DEGRADED_QUALITY_MAX_CONFIDENCE
    }
    warnings.push('GUARDRAIL_DEGRADED_AUDIO_QUALITY')
  }

  evaluation.overall = computeOverallBand(evaluation)
  return warnings
}

export const reconcilePronunciationEvidence = (
  pronunciation: EvidencePronunciation,
  evaluation: Evaluation,
  baselineContentAccuracy?: number
): EvidencePronunciation => {
  const rawScores = pronunciation.rawScores ?? {
    pron: pronunciation.scores.pron,
    accuracy: pronunciation.scores.accuracy,
    ...(baselineContentAccuracy !== undefined ? { contentAccuracy: baselineContentAccuracy } : {})
  }

  const delivery = evaluation.deliveryScores
  const accuracy = delivery?.accuracy != null ? clampScore100(delivery.accuracy) : pronunciation.scores.accuracy
  const fluency = delivery?.fluency != null ? clampScore100(delivery.fluency) : pronunciation.scores.fluency
  const prosody = delivery?.prosody != null ? clampScore100(delivery.prosody) : pronunciation.scores.prosody
  const weights = GEMINI_JUDGE_LIMITS.DELIVERY_SCORE_WEIGHTS
  const pron =
    accuracy != null && fluency != null && prosody != null
      ? clampScore100(weights.ACCURACY * accuracy + weights.FLUENCY * fluency + weights.PROSODY * prosody)
      : (accuracy ?? pronunciation.scores.pron)

  const confirmedCategoryByIndex = new Map<number, string>()
  for (const item of evaluation.pronunciationVerifications ?? []) {
    if (item.status === 'confirmed' && typeof item.wordIndex === 'number') {
      confirmedCategoryByIndex.set(item.wordIndex, item.errorCategory)
    }
  }
  for (const issue of evaluation.pronunciation?.issues ?? []) {
    if (typeof issue.startWordIndex === 'number' && !confirmedCategoryByIndex.has(issue.startWordIndex)) {
      confirmedCategoryByIndex.set(issue.startWordIndex, issue.severity === 'major' ? 'major' : 'minor')
    }
  }

  const words = pronunciation.words.map((word) => {
    const rawScore = word.rawScore ?? word.score
    const rawErrorType = word.rawErrorType ?? word.errorType
    const confirmedCategory = confirmedCategoryByIndex.get(word.wordIndex)

    if (confirmedCategory !== undefined) {
      const isOmission = confirmedCategory === 'word_omission'
      const isMajor =
        isOmission ||
        confirmedCategory === 'ending_sound_omission' ||
        confirmedCategory === 'phone_substitution' ||
        confirmedCategory === 'major'
      const displayScore = isMajor
        ? Math.min(rawScore ?? GEMINI_JUDGE_LIMITS.RECONCILED_MAJOR_SCORE, GEMINI_JUDGE_LIMITS.RECONCILED_MAJOR_SCORE)
        : Math.min(rawScore ?? GEMINI_JUDGE_LIMITS.RECONCILED_MINOR_SCORE, GEMINI_JUDGE_LIMITS.RECONCILED_MINOR_SCORE)

      return {
        ...word,
        rawScore,
        rawErrorType,
        score: displayScore,
        errorType: isOmission ? PRONUNCIATION_ERROR_TYPE.OMISSION : PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION
      }
    }

    return {
      ...word,
      rawScore,
      rawErrorType,
      score: Math.max(
        rawScore ?? GEMINI_JUDGE_LIMITS.RECONCILED_CLEAN_MIN_SCORE,
        GEMINI_JUDGE_LIMITS.RECONCILED_CLEAN_MIN_SCORE
      ),
      errorType: PRONUNCIATION_ERROR_TYPE.NONE
    }
  })

  return {
    ...pronunciation,
    rawScores,
    scores: {
      ...pronunciation.scores,
      ...(pron !== undefined ? { pron } : {}),
      ...(accuracy !== undefined ? { accuracy } : {}),
      ...(fluency !== undefined ? { fluency } : {}),
      ...(prosody !== undefined ? { prosody } : {})
    },
    words
  }
}
