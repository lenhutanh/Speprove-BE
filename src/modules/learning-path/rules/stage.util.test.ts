import { describe, expect, it } from 'vitest'
import type { LatestAnswerDto } from '~/modules/practice/public'
import type { PathState } from '../learning-path.type'
import {
  answer,
  catalogOf,
  fullCatalog,
  id,
  MON_WED_FRI,
  NOW,
  pathOf,
  stepOf,
  TODAY,
  unit
} from '../../../../tests/support/learning-path'
import { replan } from './goal.util'
import { enteredLevel } from './level-test.util'
import { finishStage, firstStageScores, hasEarnedSessions, rewardsOf, startStage } from './stage.util'

const spoken = (part: number, bands: Parameters<typeof answer>[1], at = NOW): LatestAnswerDto => ({
  ...answer(part, bands, { submittedAt: at }),
  unitId: id(),
  content: 'Question?'
})
const activePath = (band = 5.5, overrides: Partial<PathState> = {}) => ({
  ...replan(pathOf(), {
    level: enteredLevel(band, NOW),
    goal: { targetBand: 8, examDate: null },
    schedule: MON_WED_FRI,
    today: TODAY
  }),
  ...overrides
})
const themed = () => {
  const themes = ['Gia đình', 'Du lịch', 'Âm nhạc', 'Công việc'].map((name) => ({ id: id(), name }))
  const units = themes.flatMap(({ id: themeId }) => [
    unit(1, { themeId, questions: 8 }),
    unit(2, { themeId }),
    unit(2, { themeId }),
    unit(2, { themeId })
  ])
  return { ...catalogOf(...units), themes }
}
const start = (path: PathState, latest: LatestAnswerDto[] = [], catalog = themed()) =>
  startStage(path, { now: NOW, catalog, latest, scores: firstStageScores(latest) })

describe('start of a stage', () => {
  it('[AC4, AC7, AC8] plans its sessions and its theme', () => {
    const catalog = themed()
    const { step } = start(activePath(), [], catalog)
    expect(step).toMatchObject({ number: 1, sessionsPlanned: 10, sessionsDone: 0, missed: 0, focus: { part: null } })
    expect(step!.plan.at(-1)).toBe('MINI_TEST')
    expect(step!.themes).toEqual([catalog.themes[0]])
    expect(step!.startedAt).toEqual(NOW)
  })

  it('[AC9, AC11] gives the weakest part a session more from band 5.0 on a 1.0 gap and from 7.0 on a 0.5 gap', () => {
    const smallGap = [1, 1, 2, 2, 3, 3].map((part) =>
      spoken(part, part === 3 ? { overall: 5.5, fluency: 5.5, pronunciation: 5.5, lexical: 5.5, grammar: 5 } : 6)
    )
    const largeGap = [1, 1, 2, 2, 3, 3].map((part) =>
      spoken(part, part === 3 ? { overall: 4, fluency: 4, pronunciation: 4, lexical: 4, grammar: 3 } : 6)
    )
    const partThree = ({ step }: PathState) => step!.plan.filter((kind) => kind === 'PART_3').length
    const [midSmall, midLarge, highSmall, foundationLarge] = [
      start(activePath(6.5), smallGap),
      start(activePath(6.5), largeGap),
      start(activePath(7), smallGap),
      start(activePath(4.5), largeGap)
    ]
    expect(midSmall.step!.focus).toEqual({ part: null, criterion: 'grammar' })
    expect(midLarge.step!.focus).toEqual({ part: 3, criterion: 'grammar' })
    expect(highSmall.step!.focus).toEqual({ part: 3, criterion: 'grammar' })
    expect(foundationLarge.step!.focus).toEqual({ part: null, criterion: 'grammar' })
    expect([partThree(midSmall), partThree(midLarge), partThree(highSmall)]).toEqual([2, 3, 3])
  })

  it('[AC5] has no theme when no forecast is published', () => {
    const next = startStage(activePath(), { now: NOW, catalog: null, latest: [], scores: firstStageScores([]) })
    expect(next.step).toMatchObject({ themes: [], sessionsPlanned: 10 })
    expect(start(activePath(), [], fullCatalog()).step!.themes).toEqual([])
  })
})

describe('end of a stage', () => {
  const ended = (test: Parameters<typeof finishStage>[1]['test'], latest: LatestAnswerDto[] = []) => {
    const catalog = themed()
    const path = start(activePath(), [], catalog)
    const later = new Date(NOW.getTime() + 86_400_000)
    return { before: path, later, ...finishStage(path, { now: later, catalog, latest, test }) }
  }

  it('[AC4, AC49] without a test keeps no report, and goes on with the next theme', () => {
    const { before, later, path, stage } = ended(null)
    expect(stage).toMatchObject({ number: 1, startedAt: NOW, endedAt: later, testId: null, report: null })
    expect(path.learnedThemeIds).toEqual([before.step!.themes[0].id])
    expect(path.step).toMatchObject({ number: 2, startedAt: later, scoresFrom: NOW })
    expect(path.step!.id).not.toBe(before.step!.id)
    expect(path.step!.themes[0].id).not.toBe(before.step!.themes[0].id)
    expect(path.news).toEqual([{ key: before.step!.id, type: 'STEP_DONE', points: 10, at: later, passed: null }])
  })

  it.each([
    [3, [1, 2, 3, 5], true],
    [2, [1, 2, 3, 5], false],
    [6, [1, 3, 5], false]
  ])('[AC51] with %i missed sessions and the days %o asks about a dense schedule: %s', (missed, studyDays, asks) => {
    const catalog = themed()
    const path = start({ ...activePath(), studyDays }, [], catalog)
    const { news } = finishStage(
      { ...path, step: { ...path.step!, missed } },
      { now: NOW, catalog, latest: [], test: null }
    ).path
    expect(news.map(({ type }) => type)).toEqual(asks ? ['STEP_DONE', 'MANY_MISSED'] : ['STEP_DONE'])
  })

  it('[AC10, AC24] with a test compares it with practice, and takes 30% of it', () => {
    const practice = [1, 1, 2, 2, 3, 3].map((part) => spoken(part, part === 1 ? 5 : 6))
    const test = {
      latestBefore: practice,
      answers: [answer(1, 7), answer(2, 6), answer(3, { fluency: 7, grammar: 5 })]
    }
    const { path, stage } = ended(test, practice)
    expect(stage.report).toMatchObject({
      parts: [
        { part: 1, practice: 5, test: 7 },
        { part: 2, practice: 6, test: 6 },
        { part: 3, practice: 6, test: 6 }
      ],
      grown: 'fluency',
      points: 10,
      next: path.step!.focus
    })
    expect(path.news[0].points).toBe(20)
  })
})

describe('rewards of a stage', () => {
  it('[AC41] pays 10 for the sessions and 10 for the test, or all at the end without a Mini test', () => {
    expect(rewardsOf(stepOf(['PART_1', 'MINI_TEST']))).toEqual({ sessions: 10, test: 10 })
    expect(rewardsOf(stepOf(['MIXED', 'PART_1']))).toEqual({ sessions: 20, test: 0 })
  })

  it('[AC41] the first part waits for the last session with new questions', () => {
    const plan = stepOf(['PART_1', 'PART_2', 'REVIEW', 'MINI_TEST'])
    expect(hasEarnedSessions({ ...plan, sessionsDone: 1 })).toBe(false)
    expect(hasEarnedSessions({ ...plan, sessionsDone: 2 })).toBe(true)
  })
})
