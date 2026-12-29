import { dictionary as cmudict } from 'cmu-pronouncing-dictionary'
import type {
  EvidencePronunciation,
  EvidencePronunciationWord,
  EvidenceWord
} from '../../analysis/attempt-evidence.model'
import { GEMINI_JUDGE_LIMITS, GOP_PRONUNCIATION_LIMITS, PRONUNCIATION_EDIT_OP } from '../../assessment.constants'
import { gopToScore100 } from '../speech-assessment/gop-pronunciation-assessment.provider'

export const CLOSED_CLASS_FUNCTION_WORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'and',
  'in',
  'for',
  'on',
  'at',
  'by',
  'with',
  'as',
  'from',
  'into',
  'about',
  'than',
  'then',
  'that',
  'this',
  'these',
  'those',
  'it',
  'its',
  "it's",
  'i',
  "i'm",
  "i've",
  "i'd",
  "i'll",
  'you',
  "you're",
  "you've",
  "you'd",
  "you'll",
  'we',
  "we're",
  "we've",
  "we'd",
  "we'll",
  'they',
  "they're",
  "they've",
  "they'd",
  "they'll",
  'he',
  "he's",
  "he'd",
  "he'll",
  'she',
  "she's",
  "she'd",
  "she'll",
  'me',
  'him',
  'her',
  'us',
  'them',
  'my',
  'your',
  'our',
  'their',
  'his',
  'is',
  'am',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'must',
  'or',
  'but',
  'so',
  'if',
  'nor',
  'yet',
  'up',
  'out',
  'off',
  'just',
  'not',
  'no',
  'uh',
  'um',
  'er',
  'ah',
  'like',
  'well',
  'yeah',
  'yes',
  'okay',
  'ok',
  'some',
  'any',
  'all',
  'there',
  'here',
  'what',
  'which',
  'who',
  'whom',
  'whose',
  'when',
  'where',
  'why',
  'how',
  'because',
  'cause',
  'gonna',
  'wanna',
  'gotta',
  "don't",
  "doesn't",
  "didn't",
  "can't",
  "won't",
  "isn't",
  "aren't",
  "wasn't",
  "weren't",
  "haven't",
  "hasn't",
  "hadn't",
  "that's",
  "there's",
  "what's"
])

export type NeutralSuspectWord = {
  wordIndex: number
  word: string
  offsetSec: number
  expectedIpa?: string
}

export type SpontaneousPronunciationEvidence = {
  accentMatched?: string
  npviVowel?: number | null
  contentWordsAccuracy?: number
  eligibleContentWordCount: number
  suspectWords: NeutralSuspectWord[]
}

const normalizeWordToken = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z'-]/g, '')
    .replace(/^['-]+|['-]+$/g, '')

const hasCmudictEntry = (token: string): boolean => {
  if (!token) return false
  if (Object.hasOwn(cmudict, token)) return true
  if (token.includes("'")) {
    const base = token.split("'")[0]
    if (base && Object.hasOwn(cmudict, base)) return true
  }
  return false
}

export const isKnownEnglishWord = (raw: string): boolean => {
  const normalized = normalizeWordToken(raw)
  if (!normalized) return false
  if (hasCmudictEntry(normalized)) return true
  if (normalized.includes('-')) {
    const parts = normalized.split('-').filter(Boolean)
    return parts.length > 0 && parts.every((part) => hasCmudictEntry(part))
  }
  return false
}

export const isClosedClassFunctionWord = (raw: string): boolean => {
  const normalized = normalizeWordToken(raw)
  if (!normalized) return true
  return normalized.length <= 2 || CLOSED_CLASS_FUNCTION_WORDS.has(normalized)
}

export const lowerTrimmedMean = (values: number[], dropRatio: number): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const dropCount = sorted.length >= 4 ? Math.floor(sorted.length * dropRatio) : 0
  const kept = sorted.slice(dropCount)
  if (kept.length === 0) return null
  return kept.reduce((sum, value) => sum + value, 0) / kept.length
}

const rawWordGopMean = (detail: EvidencePronunciationWord): number | null => {
  const gops = detail.phonemes
    .map((phone) => phone.gop)
    .filter((gop): gop is number => typeof gop === 'number' && Number.isFinite(gop))
  if (gops.length === 0) return null
  return gops.reduce((sum, gop) => sum + gop, 0) / gops.length
}

const rawWordScore = (detail: EvidencePronunciationWord): number | null => {
  const gopMean = rawWordGopMean(detail)
  if (gopMean !== null) return gopToScore100(gopMean)
  if (typeof detail.rawScore === 'number' && Number.isFinite(detail.rawScore)) return detail.rawScore
  if (typeof detail.score === 'number' && Number.isFinite(detail.score)) return detail.score
  return null
}

const hasClearPhoneError = (detail: EvidencePronunciationWord): boolean => {
  if (detail.phonemes.length === 0) {
    const score = rawWordScore(detail)
    return score !== null && score < GEMINI_JUDGE_LIMITS.SUSPECT_WORD_SCORE_THRESHOLD
  }
  return detail.phonemes.some((phone) => {
    const gop = phone.gop
    if (typeof gop !== 'number' || !Number.isFinite(gop)) return false
    if (gop <= GEMINI_JUDGE_LIMITS.SUSPECT_PHONE_GOP_THRESHOLD) return true
    return (
      Boolean(phone.editOp && phone.editOp !== PRONUNCIATION_EDIT_OP.MATCH) &&
      gop <= GEMINI_JUDGE_LIMITS.SUSPECT_EDIT_PHONE_GOP_THRESHOLD
    )
  })
}

export const selectSpontaneousPronunciationEvidence = (
  words: EvidenceWord[],
  pronunciation: EvidencePronunciation | undefined,
  part?: number
): SpontaneousPronunciationEvidence => {
  if (!pronunciation || words.length === 0) {
    return {
      accentMatched: pronunciation?.accentMatched,
      npviVowel: pronunciation?.npviVowel,
      eligibleContentWordCount: 0,
      suspectWords: []
    }
  }

  const detailByIndex = new Map(pronunciation.words.map((item) => [item.wordIndex, item]))
  const contentGops: number[] = []
  const contentScores: number[] = []
  const candidates: Array<NeutralSuspectWord & { rankScore: number }> = []

  for (const word of words) {
    if (isClosedClassFunctionWord(word.text) || !isKnownEnglishWord(word.text)) continue
    const detail = detailByIndex.get(word.index)
    if (!detail) continue

    const gopMean = rawWordGopMean(detail)
    const score = rawWordScore(detail)
    if (gopMean !== null) contentGops.push(gopMean)
    if (score !== null) contentScores.push(score)

    const isOmission = gopMean !== null && gopMean <= GOP_PRONUNCIATION_LIMITS.OMISSION_GOP_THRESHOLD
    const isLowWord = score !== null && score < GEMINI_JUDGE_LIMITS.SUSPECT_WORD_SCORE_THRESHOLD
    if ((isOmission || isLowWord) && hasClearPhoneError(detail)) {
      candidates.push({
        wordIndex: word.index,
        word: word.text,
        offsetSec: Math.round(word.startTime * 1000) / 1000,
        ...(detail.expectedIpa ? { expectedIpa: detail.expectedIpa } : {}),
        rankScore: score ?? 0
      })
    }
  }

  candidates.sort((a, b) => a.rankScore - b.rankScore)

  const trimmedGop = lowerTrimmedMean(contentGops, GEMINI_JUDGE_LIMITS.TRIMMED_MEAN_DROP_RATIO)
  const trimmedScore = lowerTrimmedMean(contentScores, GEMINI_JUDGE_LIMITS.TRIMMED_MEAN_DROP_RATIO)
  const contentWordsAccuracy =
    trimmedGop !== null
      ? gopToScore100(trimmedGop)
      : trimmedScore !== null
        ? Math.round(trimmedScore)
        : (pronunciation.rawScores?.accuracy ?? pronunciation.scores.accuracy)

  const maxSuspectWords =
    (part !== undefined ? GEMINI_JUDGE_LIMITS.MAX_SUSPECT_WORDS_BY_PART[part] : undefined) ??
    GEMINI_JUDGE_LIMITS.MAX_SUSPECT_WORDS

  return {
    accentMatched: pronunciation.accentMatched,
    npviVowel: pronunciation.npviVowel,
    contentWordsAccuracy,
    eligibleContentWordCount: Math.max(contentGops.length, contentScores.length),
    suspectWords: candidates.slice(0, maxSuspectWords).map(({ rankScore: _rank, ...rest }) => rest)
  }
}
