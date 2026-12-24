import type { EvidencePause, EvidenceWord } from '../../analysis/attempt-evidence.model'
import { MIN_PAUSE_SECONDS } from '../../features/fluency-metrics.util'

export const formatTranscriptWithPauses = (words: EvidenceWord[], pauses: EvidencePause[]): string => {
  if (words.length === 0) return ''

  const pauseAfter = new Map<number, number>()
  for (const pause of pauses) {
    if (pause.duration < MIN_PAUSE_SECONDS) continue
    const existing = pauseAfter.get(pause.afterWordIndex)
    if (existing === undefined || pause.duration > existing) {
      pauseAfter.set(pause.afterWordIndex, pause.duration)
    }
  }

  const parts: string[] = []
  for (const word of words) {
    const token = `${word.text}${word.punctuationAfter ?? ''}`
    parts.push(token)
    const pauseDuration = pauseAfter.get(word.index)
    if (pauseDuration !== undefined) {
      parts.push(`[pause ${pauseDuration.toFixed(1)}s]`)
    }
  }

  return parts.join(' ').trim()
}
