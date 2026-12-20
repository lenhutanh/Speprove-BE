import { inject, singleton } from 'tsyringe'
import {
  ASSESSMENT_TOKENS,
  GOP_PRONUNCIATION_INFO,
  GOP_PRONUNCIATION_LIMITS,
  PRONUNCIATION_EDIT_OP,
  PRONUNCIATION_ERROR_TYPE,
  PRONUNCIATION_SOURCE,
  type PronunciationErrorType
} from '../../assessment.constants'
import type { IAudioAnalysisProvider, PronunciationWordMeasure } from '../../ports/audio-analysis.provider.interface'
import type {
  IPronunciationAssessmentProvider,
  PronunciationAssessmentContext,
  PronunciationAssessmentResult,
  WordAssessment
} from './pronunciation-assessment.provider.interface'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export const gopToScore100 = (gop: number): number => {
  if (!Number.isFinite(gop)) return GOP_PRONUNCIATION_LIMITS.MIN_SCORE
  const raw =
    GOP_PRONUNCIATION_LIMITS.MAX_SCORE /
    (1 + Math.exp(-GOP_PRONUNCIATION_LIMITS.SCORE_SLOPE * (gop - GOP_PRONUNCIATION_LIMITS.SCORE_MIDPOINT)))
  return clamp(Math.round(raw), GOP_PRONUNCIATION_LIMITS.MIN_SCORE, GOP_PRONUNCIATION_LIMITS.MAX_SCORE)
}

const classifyWordErrorType = (word: PronunciationWordMeasure, accuracyScore: number): PronunciationErrorType => {
  if (word.gopMean <= GOP_PRONUNCIATION_LIMITS.OMISSION_GOP_THRESHOLD) {
    return PRONUNCIATION_ERROR_TYPE.OMISSION
  }
  if (accuracyScore < GOP_PRONUNCIATION_LIMITS.MISPRONUNCIATION_THRESHOLD) {
    return word.editOp === PRONUNCIATION_EDIT_OP.INSERTION
      ? PRONUNCIATION_ERROR_TYPE.INSERTION
      : PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION
  }
  return PRONUNCIATION_ERROR_TYPE.NONE
}

@singleton()
export class GopPronunciationAssessmentProvider implements IPronunciationAssessmentProvider {
  constructor(
    @inject(ASSESSMENT_TOKENS.IAudioAnalysisProvider)
    private readonly audioAnalysisProvider: IAudioAnalysisProvider
  ) {}

  public async assess(
    audioUrl: string,
    referenceText: string,
    context?: PronunciationAssessmentContext
  ): Promise<PronunciationAssessmentResult> {
    const measured = await this.audioAnalysisProvider.assessPronunciation({
      audioUrl,
      referenceText,
      fileId: context?.fileId ?? 'unknown',
      requestId: context?.requestId
    })

    const words: WordAssessment[] = measured.words.map((word) => {
      const wordAccuracy = gopToScore100(word.gopMean)
      return {
        wordIndex: word.wordIndex,
        word: word.word,
        accuracyScore: wordAccuracy,
        errorType: classifyWordErrorType(word, wordAccuracy),
        expectedIpa: word.expectedIpa || undefined,
        spokenIpa: word.spokenIpa || undefined,
        offset: word.offset,
        duration: word.duration,
        syllables: [],
        phonemes: word.phonemes.map((phone) => ({
          phoneme: phone.symbol,
          expectedIpa: phone.expectedIpa || undefined,
          spokenIpa: phone.spokenIpa || undefined,
          accuracyScore: gopToScore100(phone.gop),
          gop: phone.gop,
          editOp: phone.editOp,
          offset: phone.offset,
          duration: phone.duration,
          nBestPhonemes: []
        }))
      }
    })

    const accuracyScore = gopToScore100(measured.gopMean)
    const nonOmittedCount = words.filter((item) => item.errorType !== PRONUNCIATION_ERROR_TYPE.OMISSION).length
    const completenessScore = words.length
      ? Math.round((nonOmittedCount / words.length) * GOP_PRONUNCIATION_LIMITS.MAX_SCORE)
      : GOP_PRONUNCIATION_LIMITS.MIN_SCORE
    const pronunciationScore = Math.round(
      accuracyScore * GOP_PRONUNCIATION_LIMITS.ACCURACY_WEIGHT +
        completenessScore * GOP_PRONUNCIATION_LIMITS.COMPLETENESS_WEIGHT
    )

    return {
      source: PRONUNCIATION_SOURCE.GOP,
      transcript: words.map((item) => item.word).join(' '),
      audioDuration: measured.audioDuration,
      speechDuration: measured.speechDuration,
      pronunciationScore,
      accuracyScore,
      completenessScore,
      npviVowel: measured.npviVowel,
      accentMatched: measured.accentMatched,
      gopMean: measured.gopMean,
      version: {
        provider: GOP_PRONUNCIATION_INFO.name,
        model: measured.modelName,
        config: GOP_PRONUNCIATION_INFO.config
      },
      prosody: measured.npviVowel == null ? undefined : { rhythm: measured.npviVowel },
      words
    }
  }
}
