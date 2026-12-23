import { isDeepStrictEqual } from 'node:util'
import type { Entity } from '~/core/persistence/entity.util'
import type { LearningPathType } from './learning-path.model'
import type { PathState, WeekState } from './learning-path.type'
import type { LearningWeekType } from './learning-week.model'

export const toPathState = (entity: Entity<LearningPathType>): PathState => ({
  studyDays: entity.studyDays,
  pace: entity.pace,
  phase: entity.phase,
  builtFor: entity.builtFor,
  level: entity.level,
  startDate: entity.startDate,
  milestones: entity.milestones,
  current: entity.current,
  step: entity.step,
  activeTestId: entity.activeTestId,
  lastTest: entity.lastTest,
  placementDone: entity.placementDone,
  silentTests: entity.silentTests,
  rewardedBands: entity.rewardedBands,
  news: entity.news
})

export const toWeekState = ({ kind, startDate, band, focus, sessions }: Entity<LearningWeekType>): WeekState => ({
  kind,
  startDate,
  band,
  focus,
  sessions
})

const isSameWeek = (a: WeekState, b: WeekState): boolean => a.kind === b.kind && a.startDate === b.startDate

/** The weeks to write: the stored one with its new results, and the one that was built or built again after it. */
export const changedWeeks = (
  stored: WeekState | null,
  recorded: WeekState | null,
  planned: WeekState | null
): WeekState[] => {
  const isReplaced = recorded !== null && planned !== null && isSameWeek(recorded, planned)
  return [isReplaced ? null : recorded, planned].filter(
    (week): week is WeekState => week !== null && !isDeepStrictEqual(week, stored)
  )
}
