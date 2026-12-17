import type { EvidencePause, EvidenceWord } from './attempt-evidence.model'

export const LONG_PAUSE_THRESHOLD = 1.0

export type FluencyPause = EvidencePause

export type FluencyMetrics = {
  duration?: number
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

const round1 = (value: number) => Math.round(value * 10) / 10
const round2 = (value: number) => Math.round(value * 100) / 100

export const extractPauses = (words: EvidenceWord[]): EvidencePause[] => {
  const pauses: EvidencePause[] = []

  for (let index = 0; index < words.length - 1; index++) {
    const current = words[index]
    const next = words[index + 1]
    const duration = next.startTime - current.endTime
    if (duration <= 0) continue

    pauses.push({ startTime: current.endTime, endTime: next.startTime, duration, afterWordIndex: current.index })
  }

  return pauses
}

const meanLengthOfRun = (words: EvidenceWord[], longPauses: EvidencePause[]): number => {
  if (words.length === 0) return 0
  if (longPauses.length === 0) return words.length

  const pauseIndexes = new Set(longPauses.map((pause) => pause.afterWordIndex))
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

export const computeFluencyMetrics = (
  words: EvidenceWord[],
  pauses: EvidencePause[],
  audioDurationSec?: number
): FluencyMetrics => {
  const wordCount = words.length
  const longPauses = pauses.filter((pause) => pause.duration >= LONG_PAUSE_THRESHOLD)
  const totalPauseDuration = pauses.reduce((sum, pause) => sum + pause.duration, 0)
  const speechDuration = wordCount > 0 ? words[wordCount - 1].endTime - words[0].startTime : 0
  const speechRate = speechDuration > 0 ? round1(wordCount / (speechDuration / 60)) : 0
  const articulationDuration = Math.max(0, speechDuration - totalPauseDuration)
  const articulationRate = articulationDuration > 0 ? round1(wordCount / (articulationDuration / 60)) : 0

  return {
    duration: audioDurationSec,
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
