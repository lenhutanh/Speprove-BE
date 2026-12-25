import { describe, expect, it } from 'vitest'
import type { LevelTestDto } from '~/modules/practice/public'
import type { PathState } from '../learning-path.type'
import { enteredLevel, rangeOf, readSample, settleTest, testToOffer } from './level-test.util'
import { listMilestones } from './milestone.util'
import { answer, MON_WED_FRI, NOW, pathOf, stepOf, TODAY } from '../../../../tests/support/learning-path'

const TEST_ID = 'a'.repeat(24)
const result = {
  overall: 5.5,
  average: 5.31,
  fluency: 5,
  pronunciation: 5.5,
  lexical: 5.5,
  grammar: 5,
  confidence: 0.8,
  estimated: false,
  byPart: []
}
const test = (overrides: Partial<LevelTestDto> = {}): LevelTestDto => ({
  id: TEST_ID,
  kind: 'placement',
  status: 'COMPLETED',
  result,
  answers: 6,
  wordless: 0,
  finishedAt: NOW,
  ...overrides
})
const offer = (path: PathState) => testToOffer({ path, latest: [], today: TODAY })
const waiting = pathOf({ activeTestId: TEST_ID })

describe('placement test', () => {
  it('[AC7, AC12] a completed one gives the level and cannot be taken again', () => {
    const { path, level } = settleTest(waiting, test(), NOW)
    expect(level).toMatchObject({ overall: 5.5, average: 5.31, fluency: 5, source: 'PLACEMENT', at: NOW })
    expect(path).toMatchObject({ activeTestId: null, placementDone: true, lastTest: { outcome: 'COUNTED' } })
    expect(offer(path)).toBeNull()
  })

  it('[AC10] with half of the answers silent does not count, up to 3 times', () => {
    const silent = settleTest(waiting, test({ wordless: 3 }), NOW)
    expect(silent.level).toBeNull()
    expect(silent.path).toMatchObject({ silentTests: 1, placementDone: false, lastTest: { outcome: 'SILENT' } })
    expect(offer(silent.path)).toBe('placement')
    expect(offer({ ...silent.path, silentTests: 3 })).toBeNull()
    expect(settleTest(waiting, test({ wordless: 2 }), NOW).level).not.toBeNull()
  })

  it('[AC9] a failed one can be taken again without a limit', () => {
    const { path, level } = settleTest(waiting, test({ status: 'FAILED', result: null }), NOW)
    expect(level).toBeNull()
    expect(path).toMatchObject({ activeTestId: null, silentTests: 0, lastTest: { outcome: 'FAILED' } })
    expect(offer(path)).toBe('placement')
  })

  it('waits while the test is open or being scored', () => {
    for (const status of ['NOT_STARTED', 'IN_PROGRESS', 'PROCESSING'] as const) {
      expect(settleTest(waiting, test({ status, result: null }), NOW)).toEqual({
        path: waiting,
        level: null,
        reward: null
      })
    }
  })

  it('[AC7] stays possible for a learner who entered a band', () => {
    expect(offer(pathOf({ phase: 'ACTIVE', level: enteredLevel(5, NOW) }))).toBe('placement')
  })
})

describe('milestone test', () => {
  const FINISHED = new Date('2027-02-22T20:00:00+07:00')
  const measured = { overall: 5, average: 5, fluency: 4.5, pronunciation: 5.5, lexical: 5, grammar: 5 }
  const waitingForMilestone = (overrides: Partial<PathState> = {}) =>
    pathOf({
      phase: 'ACTIVE',
      activeTestId: TEST_ID,
      level: { ...measured, source: 'PLACEMENT', at: NOW },
      milestones: listMilestones(5, 6.5, MON_WED_FRI),
      current: {
        band: 5.5,
        isMaintenance: false,
        startedAt: TODAY,
        triedInStep: null,
        minutesDone: 780,
        sessionsDone: 26
      },
      step: stepOf(['PART_1'], { number: 5 }),
      ...overrides
    })
  const settle = (path: PathState, overall: number, fluency = overall) =>
    settleTest(
      path,
      test({ kind: 'milestone', finishedAt: FINISHED, result: { ...result, overall, average: overall, fluency } }),
      NOW
    )

  it('[AC41, AC43, AC45] a passed one gives the new level, the reward and the message', () => {
    const { path, level, reward } = settle(waitingForMilestone(), 5.5)
    expect(level).toMatchObject({ overall: 5.5, source: 'MILESTONE', at: FINISHED })
    expect(reward).toEqual({ testId: TEST_ID, band: 5.5 })
    expect(path.milestones.map((milestone) => milestone.passedAt)).toEqual([FINISHED, null, null])
    expect(path).toMatchObject({ rewardedBands: [5.5], activeTestId: null, lastTest: { outcome: 'COUNTED' } })
    expect(path.news).toEqual([
      {
        key: TEST_ID,
        type: 'MILESTONE_PASSED',
        points: 50,
        at: FINISHED,
        passed: { from: 5, to: 5.5, weeks: 9, sessions: 26, criterion: 'fluency' }
      }
    ])
  })

  it('[AC41, AC43] one that passes several milestones pays once', () => {
    const { path, reward } = settle(waitingForMilestone(), 6.5)
    expect(path.milestones.every((milestone) => milestone.passedAt)).toBe(true)
    expect(path.rewardedBands).toEqual([5.5, 6, 6.5])
    expect(reward).toEqual({ testId: TEST_ID, band: 6.5 })
  })

  it('[AC43] pays nothing for a band that was already rewarded', () => {
    const { path, level, reward } = settle(waitingForMilestone({ rewardedBands: [5.5] }), 5.5)
    expect(level).not.toBeNull()
    expect(reward).toBeNull()
    expect(path.news).toMatchObject([{ points: 0 }])
  })

  it('[AC41] a lower one keeps the level, and the next test belongs to the next stage', () => {
    const before = waitingForMilestone()
    const { path, level, reward } = settle(before, 4.5)
    expect({ level, reward }).toEqual({ level: null, reward: null })
    expect(path).toMatchObject({ level: before.level, milestones: before.milestones, news: [], rewardedBands: [] })
    expect(path.current).toEqual({ ...before.current, triedInStep: 5 })
    expect(path.lastTestStep).toBe(5)
  })

  it('[AC10] a silent one does not count, until there were 3 of them', () => {
    const silent = test({ kind: 'milestone', finishedAt: FINISHED, wordless: 3, result: { ...result, overall: 1 } })
    const { path } = settleTest(waitingForMilestone(), silent, NOW)
    expect(path).toMatchObject({ silentTests: 1, lastTest: { outcome: 'SILENT' }, current: { triedInStep: null } })
    expect(settleTest(waitingForMilestone({ silentTests: 3 }), silent, NOW).path.current!.triedInStep).toBe(5)
  })

  it('[AC45] names no criterion when the old level was only entered', () => {
    const { path } = settle(waitingForMilestone({ level: enteredLevel(5, NOW) }), 5.5)
    expect(path.news[0].passed!.criterion).toBeNull()
  })

  it('[AC25, AC40] is offered before the placement test', () => {
    const open = waitingForMilestone({ activeTestId: null })
    expect(testToOffer({ path: open, latest: [], today: '2027-02-22' })).toBe('milestone')
    expect(testToOffer({ path: open, latest: [], today: '2027-02-21' })).toBe('placement')
  })
})

describe('level sample', () => {
  const sample = () => [answer(1, 5), answer(1, 5), answer(1, 5), answer(2, 6), answer(3, 6)]

  it('[AC37] is complete with 3 Part 1 answers, 1 cue card and 1 Part 3 answer', () => {
    const { missing, level } = readSample(sample(), NOW)
    expect(missing).toEqual([])
    expect(level).toMatchObject({ source: 'SAMPLE', overall: 5.5 })
    expect(level?.average).toBeCloseTo(17 / 3, 5)
  })

  it('[AC10, AC37] does not count silent answers or more than it needs', () => {
    const answers = [...sample().slice(0, 4), answer(1, 9), answer(3, 1, { isWordless: true })]
    expect(readSample(answers, NOW)).toEqual({ missing: [3], level: null })
  })
})

describe('range of a level', () => {
  it.each([
    [5.31, 5, 5.5],
    [5.5, 5.5, 6],
    [9, 8.5, 9]
  ])('[AC11] %s is shown as %s to %s', (average, from, to) => {
    expect(rangeOf(average)).toEqual({ from, to })
  })
})
