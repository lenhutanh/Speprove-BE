import type { CatalogDto } from '~/modules/content/public'
import type { LatestAnswerDto, ScoredAnswerDto } from '~/modules/practice/public'
import { NEWS_TYPE, REWARD_POINTS, SESSION_KIND } from '../learning-path.constants'
import type { PartCriteria, PathState, PathStep, StageReport, StageState } from '../learning-path.type'
import { hasNewQuestions, planStage } from './plan.util'
import { addNews } from './progress.util'
import {
  criteriaByPart,
  criterionScores,
  mostGrown,
  PARTS,
  partScores,
  practiceAnswers,
  stageScores,
  weakestCriterion
} from './score.util'
import { splitSessions } from './split.util'
import { newId } from './task.util'
import { pickThemes, stageNeeds } from './theme.util'

export const hasMiniTest = ({ plan }: Pick<PathStep, 'plan'>): boolean => plan.includes(SESSION_KIND.MINI_TEST)

/** What a stage pays. One that was planned before the Mini test existed pays everything for its sessions. */
export const rewardsOf = (step: Pick<PathStep, 'plan'>): { sessions: number; test: number } => {
  const { STAGE_SESSIONS, STAGE_TEST } = REWARD_POINTS
  return hasMiniTest(step)
    ? { sessions: STAGE_SESSIONS, test: STAGE_TEST }
    : { sessions: STAGE_SESSIONS + STAGE_TEST, test: 0 }
}

/** The first reward of a stage waits for its last session with new questions. */
export const hasEarnedSessions = ({ plan, sessionsDone }: PathStep): boolean =>
  !plan.slice(sessionsDone).some(hasNewQuestions)

type StartInput = {
  now: Date
  catalog: CatalogDto | null
  /** One answer for each question the learner has spoken, the newest first */
  latest: LatestAnswerDto[]
  scores: PartCriteria
}

export const practicedQuestions = (latest: LatestAnswerDto[]): Map<string, Date> =>
  new Map(latest.map((answer) => [answer.questionId, answer.submittedAt]))

/** Plans the next stage: the sessions of each part, their order, and the themes (AC4 to AC11). */
export const startStage = (path: PathState, { now, catalog, latest, scores }: StartInput): PathState => {
  const { level, pace, step: last } = path
  const band = level!.overall
  const studyDays = path.studyDays.length
  const { counts, weakPart } = splitSessions({
    studyDays,
    pace,
    band,
    scores: partScores(scores),
    isFirstStage: last === null
  })
  const plan = planStage(counts, studyDays)
  const { themes, learnedThemeIds, themeRound } = catalog
    ? pickThemes({
        catalog,
        practiced: practicedQuestions(latest),
        learnedThemeIds: path.learnedThemeIds,
        themeRound: path.themeRound,
        needs: stageNeeds(plan, pace, band),
        band
      })
    : { themes: [], learnedThemeIds: path.learnedThemeIds, themeRound: path.themeRound }

  const step: PathStep = {
    id: newId(),
    number: (last?.number ?? 0) + 1,
    plan,
    sessionsPlanned: plan.length,
    sessionsDone: 0,
    themes,
    focus: { part: weakPart, criterion: weakestCriterion(criterionScores(scores)) },
    startedAt: now,
    scoresFrom: last?.startedAt ?? now,
    missed: 0,
    sessionsRewarded: false,
    testRewardId: newId(),
    miniTestId: null,
    testDoneBy: null
  }
  return { ...path, step, learnedThemeIds, themeRound }
}

type FinishInput = Omit<StartInput, 'scores'> & {
  /** Null when the test was skipped */
  test: { answers: ScoredAnswerDto[]; latestBefore: LatestAnswerDto[] } | null
}

const reportOf = (
  practice: PartCriteria,
  test: PartCriteria,
  scores: PartCriteria
): Omit<StageReport, 'next' | 'points'> => {
  const [practiceParts, testParts] = [partScores(practice), partScores(test)]
  return {
    parts: PARTS.map((part) => ({ part, practice: practiceParts[part], test: testParts[part] })),
    grown: mostGrown(criterionScores(practice), criterionScores(test)),
    weak: weakestCriterion(criterionScores(scores))
  }
}

/** Ends the stage whose last session is done, and plans the next one from its scores (AC10, AC24). */
export const finishStage = (path: PathState, input: FinishInput): { path: PathState; stage: StageState } => {
  const { now, test } = input
  const step = path.step!
  const { sessions, test: testReward } = rewardsOf(step)
  const practice = criteriaByPart(practiceAnswers(test?.latestBefore ?? input.latest, step.startedAt))
  const tested = test && criteriaByPart(test.answers)
  const scores = stageScores(practice, tested)

  const news = {
    key: step.id,
    type: NEWS_TYPE.STEP_DONE,
    points: sessions + (test ? testReward : 0),
    at: now,
    passed: null
  }
  const next = startStage(
    {
      ...path,
      learnedThemeIds: [...new Set([...path.learnedThemeIds, ...step.themes.map((theme) => theme.id)])],
      news: addNews(path.news, news)
    },
    { ...input, scores }
  )
  const { number, themes, plan, focus, startedAt } = step
  return {
    path: next,
    stage: {
      number,
      themes,
      plan,
      focus,
      startedAt,
      endedAt: now,
      testId: step.testDoneBy,
      report: tested && { ...reportOf(practice, tested, scores), next: next.step!.focus, points: testReward }
    }
  }
}

export const firstStageScores = (latest: LatestAnswerDto[]): PartCriteria =>
  criteriaByPart(practiceAnswers(latest, new Date(0)))
