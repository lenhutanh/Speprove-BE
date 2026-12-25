import { describe, expect, it } from 'vitest'
import type { PathState } from '../learning-path.type'
import { pathOf, stepOf, TODAY } from '../../../../tests/support/learning-path'
import { encourage } from './encourage.util'

const current = {
  band: 5.5,
  isMaintenance: false,
  startedAt: TODAY,
  triedInStep: null,
  minutesDone: 0,
  sessionsDone: 0
}
const path = (sessionsDone: number, overrides: Partial<PathState> = {}) =>
  pathOf({ current, step: stepOf(['PART_1', 'PART_2', 'MINI_TEST'], { sessionsDone }), ...overrides })

describe('encouraging line [learning-path-v2 AC55]', () => {
  it.each([
    [5.2, 'NEAR_MILESTONE'],
    [5.4, 'NEAR_MILESTONE'],
    [5.1, null],
    [5.5, null],
    [null, null]
  ])('a practice average of %s gives %s', (practice, line) => {
    expect(encourage(path(0), practice)).toBe(line)
  })

  it('names the last session of the stage when the milestone is not near', () => {
    expect(encourage(path(2), 4)).toBe('LAST_SESSION')
    expect(encourage(path(2), 5.3)).toBe('NEAR_MILESTONE')
    expect(encourage(path(1), 4)).toBeNull()
  })

  it('has no milestone to come near in maintenance or in the starter phase', () => {
    expect(encourage(path(0, { current: { ...current, isMaintenance: true } }), 5.4)).toBeNull()
    expect(encourage(pathOf(), 5.4)).toBeNull()
  })
})
