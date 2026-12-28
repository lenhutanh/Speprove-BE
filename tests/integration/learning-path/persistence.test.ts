import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { LEARNING_PATH_TOKENS } from '~/modules/learning-path/learning-path.constants'
import type { ILearningPathRepository } from '~/modules/learning-path/learning-path.repository.interface'
import { toPathState, toWeekState } from '~/modules/learning-path/learning-path.util'
import type { ILearningStageRepository } from '~/modules/learning-path/learning-stage.repository.interface'
import type { ILearningWeekRepository } from '~/modules/learning-path/learning-week.repository.interface'
import { answer, MON_WED_FRI, NOW, pathOf, session, stepOf, task, TODAY, week } from '../../support/learning-path'
import { replan } from '~/modules/learning-path/rules/goal.util'
import { enteredLevel } from '~/modules/learning-path/rules/level-test.util'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { oid } from '../../support/practice-harness'
import { setupTestContainer } from '../../support/test-container'

const pathRepository = () => container.resolve<ILearningPathRepository>(LEARNING_PATH_TOKENS.ILearningPathRepository)
const weekRepository = () => container.resolve<ILearningWeekRepository>(LEARNING_PATH_TOKENS.ILearningWeekRepository)
const stageRepository = () => container.resolve<ILearningStageRepository>(LEARNING_PATH_TOKENS.ILearningStageRepository)
const LEARNER = String(oid())

const activePath = {
  ...replan(pathOf(), {
    level: enteredLevel(5, NOW),
    goal: { targetBand: 6.5, examDate: '2027-06-01' },
    schedule: MON_WED_FRI,
    today: TODAY
  }),
  step: stepOf(['PART_1', 'REVIEW', 'MINI_TEST'], { themes: [{ id: String(oid()), name: 'Du lịch' }] })
}

describe('storage of the learning path', () => {
  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('reads back the state that was saved', async () => {
    const { id } = await pathRepository().create({ ...activePath, userId: LEARNER })
    const stored = await pathRepository().findById(id)
    expect(toPathState(stored!)).toEqual(activePath)
    expect(stored).toMatchObject({ userId: LEARNER, revision: 0 })
  })

  it('[AC45] keeps a finished stage once', async () => {
    const { number, plan, themes, focus, startedAt } = activePath.step!
    const stage = {
      ...{ number, plan, themes, focus, startedAt },
      userId: LEARNER,
      endedAt: NOW,
      testId: String(oid()),
      report: {
        parts: [{ part: 1 as const, practice: 5.25, test: null }],
        grown: null,
        weak: 'grammar' as const,
        next: { part: 3 as const, criterion: null },
        points: 10
      }
    }
    expect(await stageRepository().create(stage)).toMatchObject(stage)
    await expect(stageRepository().create(stage)).rejects.toSatisfy(isDuplicateKeyError)
  })

  it('[AC12] allows one path per learner', async () => {
    await pathRepository().create({ ...activePath, userId: LEARNER })
    const second = pathRepository().create({ ...activePath, userId: LEARNER })
    await expect(second).rejects.toSatisfy(isDuplicateKeyError)
  })

  it('[AC12] refuses a change that was computed from an old revision', async () => {
    const { id } = await pathRepository().create({ ...activePath, userId: LEARNER })

    expect(await pathRepository().saveIfCurrent(id, 0, { silentTests: 1 })).toBe(true)
    expect(await pathRepository().saveIfCurrent(id, 0, { silentTests: 2 })).toBe(false)
    expect(await pathRepository().findById(id)).toMatchObject({ silentTests: 1, revision: 1 })
  })

  it('saves a week once per start day and kind, and lists the newest first', async () => {
    const { summary: result } = answer(1, 5.5)
    const done = task({ doneAt: NOW, attemptId: String(oid()), result })
    const first = week([session(TODAY, [done, task({ type: 'REVIEW', before: { attemptId: String(oid()), result } })])])
    await weekRepository().save(LEARNER, first)
    await weekRepository().save(LEARNER, week([session(TODAY, [task()])], { kind: 'STARTER', band: null }))
    await weekRepository().save(LEARNER, week([session('2026-12-28', [task()])], { startDate: '2026-12-28' }))
    const changed = { ...first, focus: { criterion: 'fluency', part: 1 } as const }
    await weekRepository().save(LEARNER, changed)

    const stored = await weekRepository().findLatest(LEARNER, 'PATH', 5)
    expect(stored.map((item) => item.startDate)).toEqual(['2026-12-28', TODAY])
    expect(toWeekState(stored[1])).toEqual(changed)
    expect(await weekRepository().findLatest(LEARNER, 'STARTER', 5)).toHaveLength(1)
  })
})
