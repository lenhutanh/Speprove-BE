import { isDeepStrictEqual } from 'node:util'
import type { Entity } from '~/core/persistence/entity.util'
import type { LearningPathType } from './learning-path.model'
import type { PathState, WeekState } from './learning-path.type'
import type { LearningWeekType } from './learning-week.model'
import { NEW_REMINDER } from './rules/reminder.util'

/** Paths of the first version have no value for the newer fields. */
export const toPathState = (entity: Entity<LearningPathType>): PathState => ({
  studyDays: entity.studyDays,
  pace: entity.pace,
  phase: entity.phase,
  builtFor: entity.builtFor,
  level: entity.level,
  measuredBand: entity.measuredBand ?? null,
  startDate: entity.startDate,
  milestones: entity.milestones,
  current: entity.current,
  step: entity.step ?? null,
  learnedThemeIds: entity.learnedThemeIds ?? [],
  themeRound: entity.themeRound ?? 1,
  paidTryLeft: entity.paidTryLeft ?? false,
  lastTestStep: entity.lastTestStep ?? null,
  activeTestId: entity.activeTestId,
  activeTestPaid: entity.activeTestPaid ?? false,
  lastTest: entity.lastTest,
  placementDone: entity.placementDone,
  silentTests: entity.silentTests,
  rewardedBands: entity.rewardedBands,
  news: entity.news,
  reminder: entity.reminder ?? NEW_REMINDER
})

export const toWeekState = ({ kind, startDate, band, focus, sessions }: Entity<LearningWeekType>): WeekState => ({
  kind,
  startDate,
  band,
  focus,
  sessions
})

/** The weeks to write: the one before with its last results, and the one of today. */
export const changedWeeks = (stored: WeekState | null, ...weeks: (WeekState | null)[]): WeekState[] =>
  weeks.filter((week): week is WeekState => week !== null && !isDeepStrictEqual(week, stored))
