import { describe, expect, it } from 'vitest'
import { suggestBand } from './focus.util'
import { enteredLevel } from './level-test.util'
import { answer, NOW, pathOf } from '../../../../tests/support/learning-path'

const later = new Date(NOW.getTime() + 1000)

const at = (band: number, since = NOW) => pathOf({ level: enteredLevel(band, since) })

describe('suggested band', () => {
  const tenAnswers = (band: number) => Array.from({ length: 10 }, () => answer(1, band, { submittedAt: later }))

  it('[AC49] suggests the measured band when 10 answers are 1.0 or more away from the entered one', () => {
    expect(suggestBand(at(5), tenAnswers(6))).toBe(6)
    expect(suggestBand(at(7), tenAnswers(5.5))).toBe(5.5)
  })

  it('[AC55] reads the newest 10 of many answers', () => {
    expect(suggestBand(at(5), [...tenAnswers(6), ...tenAnswers(5)])).toBe(6)
  })

  it('[AC49] stays silent when it is close, too early, or the level was measured', () => {
    expect(suggestBand(at(5.5), tenAnswers(6))).toBeNull()
    expect(suggestBand(at(5), tenAnswers(6).slice(1))).toBeNull()
    expect(suggestBand(at(5, new Date(later.getTime() + 1)), tenAnswers(6))).toBeNull()
    expect(suggestBand({ ...at(5), level: { ...enteredLevel(5, NOW), source: 'PLACEMENT' } }, tenAnswers(6))).toBeNull()
    expect(suggestBand(pathOf(), tenAnswers(6))).toBeNull()
  })

  it('[learning-path-v2 AC35] never suggests less than the measured band', () => {
    expect(suggestBand({ ...at(6.5), measuredBand: 5.5 }, tenAnswers(4))).toBe(5.5)
    expect(suggestBand({ ...at(5.5), measuredBand: 5.5 }, tenAnswers(4))).toBeNull()
  })

  it('[learning-path-v2 AC35] suggests the band that a later test measured', () => {
    const lastTest = { id: 'a', kind: 'milestone', outcome: 'COUNTED', at: later } as const
    expect(suggestBand({ ...at(6), measuredBand: 5.5, lastTest }, [])).toBe(5.5)
    expect(suggestBand({ ...at(5.5), measuredBand: 5.5, lastTest }, [])).toBeNull()
    // The learner chose this band after the test
    expect(suggestBand({ ...at(6, new Date(later.getTime() + 1)), measuredBand: 5.5, lastTest }, [])).toBeNull()
  })
})
