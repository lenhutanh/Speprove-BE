import type { EvidencePause, EvidenceWord } from '../analysis/attempt-evidence.model'
import type { TemporalFluencyMetrics } from './speech-features.type'
import { countWordSyllables } from './syllable-counter.util'

export const MIN_PAUSE_SECONDS = 0.25
export const LONG_PAUSE_THRESHOLD = 1.0

export type FluencyPause = EvidencePause

export type FluencyMetrics = {
  speechDuration: number
  wordCount: number
  speechRate: number
  articulationRate: number
  pauseCount: number
  longPauseCount: number
  totalPauseDuration: number
  pauseRatio: number
  meanLengthOfRun: number
  pauses: FluencyPause[]
}

const round1 = (value: number): number => Math.round(value * 10) / 10
const round2 = (value: number): number => Math.round(value * 100) / 100

export const extractPauses = (words: EvidenceWord[]): EvidencePause[] => {
  const pauses: EvidencePause[] = []

  for (let index = 0; index < words.length - 1; index++) {
    const current = words[index]
    const next = words[index + 1]
    const duration = next.startTime - current.endTime
    if (duration < MIN_PAUSE_SECONDS) continue

    pauses.push({ startTime: current.endTime, endTime: next.startTime, duration, afterWordIndex: current.index })
  }

  return pauses
}

const meanLengthOfRun = (words: EvidenceWord[], splitPauses: EvidencePause[]): number => {
  if (words.length === 0) return 0
  if (splitPauses.length === 0) return words.length

  const pauseIndexes = new Set(splitPauses.map((pause) => pause.afterWordIndex))
  const runLengths: number[] = []
  let currentRun = 0

  for (const word of words) {
    currentRun++
    if (pauseIndexes.has(word.index)) {
      if (currentRun > 0) runLengths.push(currentRun)
      currentRun = 0
    }
  }

  if (currentRun > 0) runLengths.push(currentRun)
  return runLengths.length > 0 ? runLengths.reduce((sum, length) => sum + length, 0) / runLengths.length : 0
}

const meanLengthOfRunByWeight = (words: EvidenceWord[], weights: number[], splitPauses: EvidencePause[]): number => {
  if (words.length === 0) return 0
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
  if (splitPauses.length === 0) return totalWeight

  const pauseIndexes = new Set(splitPauses.map((pause) => pause.afterWordIndex))
  const runWeights: number[] = []
  let currentWeight = 0

  for (let index = 0; index < words.length; index++) {
    currentWeight += weights[index]
    if (pauseIndexes.has(words[index].index)) {
      if (currentWeight > 0) runWeights.push(currentWeight)
      currentWeight = 0
    }
  }

  if (currentWeight > 0) runWeights.push(currentWeight)
  return runWeights.length > 0 ? runWeights.reduce((sum, weight) => sum + weight, 0) / runWeights.length : 0
}

export const computeFluencyMetrics = (words: EvidenceWord[], pauses: EvidencePause[]): FluencyMetrics => {
  const wordCount = words.length
  const longPauses = pauses.filter((pause) => pause.duration >= LONG_PAUSE_THRESHOLD)
  const totalPauseDuration = pauses.reduce((sum, pause) => sum + pause.duration, 0)
  const speechDuration = wordCount > 0 ? words[wordCount - 1].endTime - words[0].startTime : 0
  const speechRate = speechDuration > 0 ? round1(wordCount / (speechDuration / 60)) : 0
  const articulationDuration = Math.max(0, speechDuration - totalPauseDuration)
  const articulationRate = articulationDuration > 0 ? round1(wordCount / (articulationDuration / 60)) : 0

  return {
    speechDuration,
    wordCount,
    speechRate,
    articulationRate,
    pauseCount: pauses.length,
    longPauseCount: longPauses.length,
    totalPauseDuration: round2(totalPauseDuration),
    pauseRatio: speechDuration > 0 ? round2(totalPauseDuration / speechDuration) : 0,
    meanLengthOfRun: round1(meanLengthOfRun(words, longPauses)),
    pauses: pauses.map((pause) => ({
      startTime: round2(pause.startTime),
      endTime: round2(pause.endTime),
      duration: round2(pause.duration),
      afterWordIndex: pause.afterWordIndex
    }))
  }
}

export const computeTemporalFluency = (words: EvidenceWord[], pauses: EvidencePause[]): TemporalFluencyMetrics => {
  const wordCount = words.length
  const syllablesPerWord = words.map((word) => countWordSyllables(word.text))
  const syllableCount = syllablesPerWord.reduce((sum, count) => sum + count, 0)
  const validPauses = pauses.filter((pause) => pause.duration >= MIN_PAUSE_SECONDS)
  const longPauseCount = validPauses.filter((pause) => pause.duration >= LONG_PAUSE_THRESHOLD).length
  const pauseCount = validPauses.length
  const totalPauseDuration = validPauses.reduce((sum, pause) => sum + pause.duration, 0)
  const maxPauseDuration = validPauses.reduce((max, pause) => Math.max(max, pause.duration), 0)
  const speechDurationSec = wordCount > 0 ? Math.max(0, words[wordCount - 1].endTime - words[0].startTime) : 0
  const articulationDurationSec = Math.max(0, speechDurationSec - totalPauseDuration)

  return {
    speechDurationSec: round2(speechDurationSec),
    wordCount,
    syllableCount,
    speechRateWpm: speechDurationSec > 0 ? round1(wordCount / (speechDurationSec / 60)) : 0,
    articulationRateWpm: articulationDurationSec > 0 ? round1(wordCount / (articulationDurationSec / 60)) : 0,
    syllableSpeechRate: speechDurationSec > 0 ? round2(syllableCount / speechDurationSec) : 0,
    syllableArticulationRate: articulationDurationSec > 0 ? round2(syllableCount / articulationDurationSec) : 0,
    pauseCount,
    longPauseCount,
    pauseRatePerMin: speechDurationSec > 0 ? round1(pauseCount / (speechDurationSec / 60)) : 0,
    meanPauseDurationSec: pauseCount > 0 ? round2(totalPauseDuration / pauseCount) : 0,
    maxPauseDurationSec: round2(maxPauseDuration),
    totalPauseDurationSec: round2(totalPauseDuration),
    pauseRatio: speechDurationSec > 0 ? round2(totalPauseDuration / speechDurationSec) : 0,
    meanLengthOfRunWords: round1(meanLengthOfRun(words, validPauses)),
    meanLengthOfRunSyllables: round1(meanLengthOfRunByWeight(words, syllablesPerWord, validPauses))
  }
}
