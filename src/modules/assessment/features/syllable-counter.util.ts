import { dictionary as cmudict } from 'cmu-pronouncing-dictionary'

const ARPABET_VOWEL_STRESS_PATTERN = /[012]/g
const VOWEL_GROUP_PATTERN = /[aeiouy]+/g
const SILENT_E_PATTERN = /[^laeiouy]e$/
const CONSONANT_LE_PATTERN = /[^aeiouy]le$/
const EXTRA_SYLLABLE_ED_PATTERN = /[td]ed$/
const SILENT_ED_PATTERN = /[^td]ed$/
const SILENT_ES_PATTERN = /[^sxzchjg]es$/
const HIATUS_PATTERN = /(ia|io|iu|eo|ua|uo)/g

const normalizeToken = (rawWord: string): string =>
  rawWord
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z'-]/g, '')
    .replace(/^['-]+|['-]+$/g, '')

const lookupCmudictSyllables = (token: string): number | null => {
  if (!Object.hasOwn(cmudict, token)) return null
  const phones = cmudict[token]
  const vowels = phones.match(ARPABET_VOWEL_STRESS_PATTERN)
  return Math.max(1, vowels ? vowels.length : 0)
}

const countByHeuristic = (lettersOnly: string): number => {
  if (lettersOnly.length <= 3) return 1

  const matches = lettersOnly.match(VOWEL_GROUP_PATTERN)
  let count = matches ? matches.length : 1

  if (SILENT_E_PATTERN.test(lettersOnly) && !CONSONANT_LE_PATTERN.test(lettersOnly)) {
    count -= 1
  }
  if (SILENT_ED_PATTERN.test(lettersOnly) && !EXTRA_SYLLABLE_ED_PATTERN.test(lettersOnly)) {
    count -= 1
  }
  if (SILENT_ES_PATTERN.test(lettersOnly)) {
    count -= 1
  }

  const hiatusMatches = lettersOnly.match(HIATUS_PATTERN)
  if (hiatusMatches) {
    count += hiatusMatches.length
  }

  return Math.max(1, count)
}

const countNormalizedPart = (token: string): number => {
  const lettersOnly = token.replace(/[^a-z]/g, '')
  if (!lettersOnly) return 0

  const direct = lookupCmudictSyllables(token)
  if (direct !== null) return direct

  if (token.includes("'")) {
    const withoutApostrophe = lookupCmudictSyllables(lettersOnly)
    if (withoutApostrophe !== null) return withoutApostrophe
  }

  return countByHeuristic(lettersOnly)
}

export const countWordSyllables = (rawWord: string): number => {
  const normalized = normalizeToken(rawWord)
  if (!normalized) return 0

  const direct = lookupCmudictSyllables(normalized)
  if (direct !== null) return direct

  if (normalized.includes('-')) {
    return normalized
      .split('-')
      .filter(Boolean)
      .reduce((sum, part) => sum + countNormalizedPart(part), 0)
  }

  return countNormalizedPart(normalized)
}
