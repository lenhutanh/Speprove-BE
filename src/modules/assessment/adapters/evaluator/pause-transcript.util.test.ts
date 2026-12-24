import { describe, expect, it } from 'vitest'
import type { EvidencePause, EvidenceWord } from '../../analysis/attempt-evidence.model'
import { formatTranscriptWithPauses } from './pause-transcript.util'

describe('formatTranscriptWithPauses', () => {
  it('inserts inline pause markers for pauses >= 0.25s and ignores shorter gaps', () => {
    const words: EvidenceWord[] = [
      { index: 0, text: 'I', startTime: 0, endTime: 0.2, punctuationAfter: '' },
      { index: 1, text: 'think', startTime: 0.3, endTime: 0.6, punctuationAfter: ',' },
      { index: 2, text: 'music', startTime: 1.25, endTime: 1.6, punctuationAfter: '' },
      { index: 3, text: 'helps', startTime: 2.8, endTime: 3.1, punctuationAfter: '.' }
    ]
    const pauses: EvidencePause[] = [
      { afterWordIndex: 0, startTime: 0.2, endTime: 0.3, duration: 0.1 },
      { afterWordIndex: 1, startTime: 0.6, endTime: 1.25, duration: 0.65 },
      { afterWordIndex: 2, startTime: 1.6, endTime: 2.8, duration: 1.2 }
    ]

    expect(formatTranscriptWithPauses(words, pauses)).toBe('I think, [pause 0.7s] music [pause 1.2s] helps.')
  })

  it('returns empty string when words are empty', () => {
    expect(formatTranscriptWithPauses([], [])).toBe('')
  })
})
