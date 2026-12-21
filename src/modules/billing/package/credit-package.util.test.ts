import { describe, expect, it } from 'vitest'
import { CREDIT_PACKAGE_LIMITS } from './credit-package.constants'
import { computePoints } from './credit-package.util'

describe('computePoints', () => {
  it.each([
    [10_000, 0, 100],
    [30_000, 10, 330],
    [50_000, 15, 575],
    [100_000, 20, 1200]
  ])('gives the seed package %i with %i%% its credit', (amount, bonusPercent, points) => {
    expect(computePoints(amount, bonusPercent)).toBe(points)
  })

  it('adds nothing for a bonus of 0', () => {
    expect(computePoints(25_000, 0)).toBe(250)
  })

  it('rounds the bonus down to a whole credit', () => {
    expect(computePoints(1500, 10)).toBe(16)
    expect(computePoints(1000, 5)).toBe(10)
  })

  it('stays an integer and within the bounds at the limits', () => {
    const { AMOUNT_MIN, AMOUNT_MAX, BONUS_PERCENT_MAX, POINTS_MIN, POINTS_MAX } = CREDIT_PACKAGE_LIMITS
    expect(computePoints(AMOUNT_MIN, 0)).toBeGreaterThanOrEqual(POINTS_MIN)
    expect(computePoints(AMOUNT_MAX, BONUS_PERCENT_MAX)).toBe(POINTS_MAX)
  })
})
