import { describe, expect, it } from 'vitest'
import { suggestBand } from './focus.util'
import { enteredLevel } from './level-test.util'
import { answer, NOW } from '../../../../tests/support/learning-path'

const later = new Date(NOW.getTime() + 1000)

describe('suggested band', () => {
  const tenAnswers = (band: number) => Array.from({ length: 10 }, () => answer(1, band, { submittedAt: later }))

  it('[AC49] suggests the measured band when 10 answers are 1.0 or more away from the entered one', () => {
    expect(suggestBand(enteredLevel(5, NOW), tenAnswers(6))).toBe(6)
    expect(suggestBand(enteredLevel(7, NOW), tenAnswers(5.5))).toBe(5.5)
  })

  it('[AC55] reads the newest 10 of many answers', () => {
    expect(suggestBand(enteredLevel(5, NOW), [...tenAnswers(6), ...tenAnswers(5)])).toBe(6)
  })

  it('[AC49] stays silent when it is close, too early, or the level was measured', () => {
    expect(suggestBand(enteredLevel(5.5, NOW), tenAnswers(6))).toBeNull()
    expect(suggestBand(enteredLevel(5, NOW), tenAnswers(6).slice(1))).toBeNull()
    expect(suggestBand(enteredLevel(5, new Date(later.getTime() + 1)), tenAnswers(6))).toBeNull()
    expect(suggestBand({ ...enteredLevel(5, NOW), source: 'PLACEMENT' }, tenAnswers(6))).toBeNull()
    expect(suggestBand(null, tenAnswers(6))).toBeNull()
  })
})
