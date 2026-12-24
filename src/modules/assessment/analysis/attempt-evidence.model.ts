import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import {
  PRONUNCIATION_ACCENT,
  PRONUNCIATION_EDIT_OP,
  PRONUNCIATION_SOURCE,
  type PronunciationAccent,
  type PronunciationEditOp,
  type PronunciationSource
} from '../assessment.constants'

const wordSchema = new mongoose.Schema(
  {
    index: { type: Number, required: true },
    text: { type: String, required: true },
    startTime: { type: Number, required: true },
    endTime: { type: Number, required: true },
    punctuationAfter: { type: String, default: '' }
  },
  { _id: false }
)

const phonemeSchema = new mongoose.Schema(
  {
    symbol: { type: String },
    expectedIpa: { type: String },
    spokenIpa: { type: String },
    score: { type: Number },
    gop: { type: Number, default: null },
    editOp: { type: String, enum: Object.values(PRONUNCIATION_EDIT_OP) },
    startTime: { type: Number },
    endTime: { type: Number }
  },
  { _id: false }
)

const pronunciationWordSchema = new mongoose.Schema(
  {
    wordIndex: { type: Number, required: true },
    score: { type: Number },
    rawScore: { type: Number },
    errorType: { type: String },
    rawErrorType: { type: String },
    expectedIpa: { type: String },
    spokenIpa: { type: String },
    phonemes: { type: [phonemeSchema], default: [] }
  },
  { _id: false }
)

const pronunciationScoresSchema = new mongoose.Schema(
  {
    pron: { type: Number },
    accuracy: { type: Number },
    fluency: { type: Number },
    completeness: { type: Number },
    prosody: { type: Number }
  },
  { _id: false }
)

const rawPronunciationScoresSchema = new mongoose.Schema(
  {
    pron: { type: Number },
    accuracy: { type: Number },
    contentAccuracy: { type: Number }
  },
  { _id: false }
)

const pronunciationSchema = new mongoose.Schema(
  {
    source: { type: String, enum: Object.values(PRONUNCIATION_SOURCE), required: true },
    accentMatched: { type: String, enum: Object.values(PRONUNCIATION_ACCENT) },
    gopMean: { type: Number, default: null },
    npviVowel: { type: Number, default: null },
    scores: { type: pronunciationScoresSchema, default: {} },
    rawScores: { type: rawPronunciationScoresSchema, default: undefined },
    words: { type: [pronunciationWordSchema], default: [] }
  },
  { _id: false }
)

const pauseSchema = new mongoose.Schema(
  {
    startTime: { type: Number },
    endTime: { type: Number },
    duration: { type: Number },
    afterWordIndex: { type: Number }
  },
  { _id: false }
)

const attemptEvidenceSchema = createBaseSchema({
  attemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attempt', required: true, unique: true },
  words: { type: [wordSchema], default: [] },
  pronunciation: { type: [pronunciationSchema], default: [] },
  pauses: { type: [pauseSchema], default: [] },
  audioDurationSec: { type: Number }
})

export type EvidenceWord = {
  index: number
  text: string
  startTime: number
  endTime: number
  punctuationAfter: string
}

export type EvidencePhoneme = {
  symbol?: string
  expectedIpa?: string
  spokenIpa?: string
  score?: number
  gop?: number | null
  editOp?: PronunciationEditOp
  startTime?: number
  endTime?: number
}

export type EvidencePronunciationWord = {
  wordIndex: number
  score?: number
  rawScore?: number
  errorType?: string
  rawErrorType?: string
  expectedIpa?: string
  spokenIpa?: string
  phonemes: EvidencePhoneme[]
}

export type EvidencePronunciationScores = {
  pron?: number
  accuracy?: number
  fluency?: number
  completeness?: number
  prosody?: number
}

export type EvidenceRawPronunciationScores = {
  pron?: number
  accuracy?: number
  contentAccuracy?: number
}

export type EvidencePronunciation = {
  source: PronunciationSource
  accentMatched?: PronunciationAccent
  gopMean?: number | null
  npviVowel?: number | null
  scores: EvidencePronunciationScores
  rawScores?: EvidenceRawPronunciationScores
  words: EvidencePronunciationWord[]
}

export type EvidencePause = { startTime: number; endTime: number; duration: number; afterWordIndex: number }

export type AttemptEvidenceType = {
  _id: mongoose.Types.ObjectId
  attemptId: mongoose.Types.ObjectId
  words: EvidenceWord[]
  pronunciation: EvidencePronunciation[]
  pauses: EvidencePause[]
  audioDurationSec?: number
}

export const AttemptEvidence =
  mongoose.models.AttemptEvidence || mongoose.model<AttemptEvidenceType>('AttemptEvidence', attemptEvidenceSchema)
