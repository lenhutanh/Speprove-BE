import { describe, expect, it } from 'vitest'
import { pickFocus, suggestBand } from './focus.util'
import { enteredLevel } from './level-test.util'
import { answer, NOW } from '../../../../tests/support/learning-path'

const later = new Date(NOW.getTime() + 1000)

describe('focus of a week', () => {
  it('[AC48] is unknown without a scored answer', () => {
    expect(pickFocus([], 6.5, [])).toBeNull()
  })

  it('[AC16] is the criterion with the lowest average, in the part where it is lowest', () => {
    const answers = [
      answer(1, { fluency: 5 }),
      answer(2, { fluency: 4 }),
      answer(2, { fluency: 5, grammar: 5 }),
      answer(3, { fluency: 6 })
    ]
    expect(pickFocus(answers, 6.5, [])).toEqual({ criterion: 'fluency', part: 2, average: 5 })
  })

  it('[AC16] changes after 2 weeks while another criterion is also below the target', () => {
    const answers = [answer(1, { fluency: 4, grammar: 5, lexical: 7, pronunciation: 7 })]
    const focusAfter = (...weeks: ('fluency' | 'grammar')[]) => pickFocus(answers, 6.5, weeks)?.criterion

    expect(focusAfter('fluency')).toBe('fluency')
    expect(focusAfter('fluency', 'fluency')).toBe('grammar')
    expect(focusAfter('grammar', 'fluency', 'fluency')).toBe('fluency')
    const onlyFluency = [answer(1, { fluency: 4, grammar: 7, lexical: 7, pronunciation: 7 })]
    expect(pickFocus(onlyFluency, 6.5, ['fluency', 'fluency'])?.criterion).toBe('fluency')
  })
})

describe('suggested band', () => {
  const tenAnswers = (band: number) => Array.from({ length: 10 }, () => answer(1, band, { submittedAt: later }))

  it('[AC49] suggests the measured band when 10 answers are 1.0 or more away from the entered one', () => {
    expect(suggestBand(enteredLevel(5, NOW), tenAnswers(6))).toBe(6)
    expect(suggestBand(enteredLevel(7, NOW), tenAnswers(5.5))).toBe(5.5)
  })

  it('[AC49] stays silent when it is close, too early, or the level was measured', () => {
    expect(suggestBand(enteredLevel(5.5, NOW), tenAnswers(6))).toBeNull()
    expect(suggestBand(enteredLevel(5, NOW), tenAnswers(6).slice(1))).toBeNull()
    expect(suggestBand(enteredLevel(5, new Date(later.getTime() + 1)), tenAnswers(6))).toBeNull()
    expect(suggestBand({ ...enteredLevel(5, NOW), source: 'PLACEMENT' }, tenAnswers(6))).toBeNull()
    expect(suggestBand(null, tenAnswers(6))).toBeNull()
  })
})
