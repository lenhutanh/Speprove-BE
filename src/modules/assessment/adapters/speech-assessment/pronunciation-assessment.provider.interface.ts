import type {
  PronunciationAccent,
  PronunciationEditOp,
  PronunciationErrorType,
  PronunciationSource
} from '../../assessment.constants'

export type Syllable = {
  syllable: string
  accuracyScore: number
  offset: number
  duration: number
  expectedStress?: boolean
  actualStress?: boolean
}

export type NBestPhoneme = {
  phoneme: string
  score?: number
  confidence?: number
}

export type PhonemeAssessment = {
  phoneme: string
  expectedIpa?: string
  spokenIpa?: string
  accuracyScore: number
  gop?: number | null
  editOp?: PronunciationEditOp
  offset: number
  duration?: number
  nBestPhonemes: NBestPhoneme[]
}

export type WordAssessment = {
  wordIndex: number
  word: string
  accuracyScore: number
  errorType: PronunciationErrorType | string
  expectedIpa?: string
  spokenIpa?: string
  offset: number
  duration: number
  punctuationAfter?: string
  syllables: Syllable[]
  phonemes: PhonemeAssessment[]
  breakAfter?: number
  prosodyFeedback?: Record<string, unknown>
}

export type PronunciationAssessmentContext = {
  fileId?: string
  requestId?: string
}

export type PronunciationAssessmentResult = {
  source?: PronunciationSource
  transcript: string
  audioDuration: number
  speechDuration: number
  pronunciationScore: number
  accuracyScore: number
  completenessScore?: number
  fluencyScore?: number
  npviVowel?: number | null
  accentMatched?: PronunciationAccent
  gopMean?: number | null
  version?: {
    provider: string
    model: string
    config: string
  }
  prosody?: {
    score?: number
    rhythm?: number
    stress?: number
    intonation?: number
    feedback?: Record<string, unknown>
  }
  words: WordAssessment[]
  raw?: Record<string, unknown>
}

export interface IPronunciationAssessmentProvider {
  assess(
    audioUrl: string,
    referenceText: string,
    context?: PronunciationAssessmentContext
  ): Promise<PronunciationAssessmentResult>
}
