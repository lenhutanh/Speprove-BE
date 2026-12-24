import { inject, singleton } from 'tsyringe'
import { PricingService } from '~/modules/billing/public'
import { ContentUnitService, PartKind, QuestionService } from '~/modules/content/public'
import { LearnerResultService, ScoredAnswerDto } from '~/modules/practice/public'
import { FOCUS_WEEKS_MAX, LEARNING_PATH_TOKENS, PATH_PHASE, WEEK_KIND } from './learning-path.constants'
import type { PathState, WeekState } from './learning-path.type'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import { ContentChoice, difficultiesFor } from './rules/content-choice.util'
import { weekStartOn } from './rules/day.util'
import { pickFocus } from './rules/focus.util'
import { nextSession } from './rules/progress.util'
import { toPathPrices, totalPrice } from './rules/recipe.util'
import {
  answeredSessions,
  buildPathSessions,
  buildStarterSessions,
  hasDoneTask,
  isExamMonth,
  openParts,
  openQuestions,
  replaceHidden
} from './rules/week.util'

type PlanInput = {
  userId: string
  now: Date
  today: string
  path: PathState
  /** The latest saved week, with the results recorded until now */
  latest: WeekState | null
  isReplanned: boolean
  recentAnswers: ScoredAnswerDto[]
  missingParts: PartKind[]
  balance: number
}

// The two weeks before, and the one that may be built again
const WEEKS_TO_READ = FOCUS_WEEKS_MAX + 1

const orNull = (week: WeekState): WeekState | null => (week.sessions.length > 0 ? week : null)

@singleton()
export class WeekPlanner {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningWeekRepository) private readonly weekRepository: ILearningWeekRepository,
    private readonly contentUnitService: ContentUnitService,
    private readonly questionService: QuestionService,
    private readonly learnerResultService: LearnerResultService,
    private readonly pricingService: PricingService
  ) {}

  /** The week that contains today. Null while the path is paused, or when the forecast has nothing to offer. */
  public async plan(input: PlanInput): Promise<WeekState | null> {
    const { path, latest, today } = input
    const { examDate } = path.builtFor
    if (examDate && examDate < today) return null

    const kind = path.phase === PATH_PHASE.STARTER ? WEEK_KIND.STARTER : WEEK_KIND.PATH
    const startDate = weekStartOn(path.startDate, today)
    const saved = latest?.kind === kind && latest.startDate === startDate ? latest : null
    return kind === WEEK_KIND.STARTER
      ? await this.planStarterWeek(input, startDate, saved)
      : await this.planPathWeek(input, startDate, saved)
  }

  private async planStarterWeek(input: PlanInput, startDate: string, saved: WeekState | null) {
    const { path, missingParts, isReplanned, now, today } = input
    const isUpToDate = (week: WeekState) => openParts(week).join() === missingParts.join()
    if (saved && !isReplanned && isUpToDate(saved) && (await this.findHidden(saved)).length === 0) return saved

    const kept = saved ? answeredSessions(saved.sessions, now) : []
    const choice = await this.createChoice(input, kept)
    if (!choice) return saved

    const { studyDays } = path
    const sessions = buildStarterSessions({ startDate, today, now, studyDays, missing: missingParts, choice, kept })
    const week = { kind: WEEK_KIND.STARTER, startDate, band: null, focus: null, sessions }
    // A forecast without some part cannot fill the sample: the week that has all it can offer stays
    if (saved && !isReplanned && openParts(week).join() === openParts(saved).join()) return saved
    return orNull(week)
  }

  private async planPathWeek(input: PlanInput, startDate: string, saved: WeekState | null) {
    const { userId, path, recentAnswers, isReplanned, balance, now, today } = input
    if (saved && !isReplanned) return await this.replaceHiddenQuestions(input, saved)

    const kept = saved?.sessions.filter(hasDoneTask) ?? []
    const [choice, prices, lastFocuses] = await Promise.all([
      this.createChoice(input, kept),
      this.pricingService.getList().then(toPathPrices),
      this.listFocusesBefore(userId, startDate)
    ])
    if (!choice) return saved

    const { targetBand, examDate } = path.builtFor
    const focus = pickFocus(recentAnswers, targetBand, lastFocuses)
    const promised = kept.flatMap((session) => session.tasks.filter((task) => !task.doneAt))
    const sessions = buildPathSessions({
      startDate,
      today,
      now,
      schedule: path,
      focus,
      examDate,
      choice,
      prices,
      budget: startDate === path.startDate ? balance - totalPrice(promised, prices) : null,
      kept
    })
    return orNull({ kind: WEEK_KIND.PATH, startDate, band: path.current?.band ?? null, focus, sessions })
  }

  private async replaceHiddenQuestions(input: PlanInput, week: WeekState): Promise<WeekState> {
    const hidden = await this.findHidden(week)
    const choice = hidden.length > 0 ? await this.createChoice(input, week.sessions) : null
    if (!choice) return week

    const shown = nextSession(week)
    const sessions = week.sessions
      .map((session) => (session === shown ? replaceHidden(session, hidden, choice, week.focus) : session))
      .filter((session) => session.tasks.length > 0)
    return { ...week, sessions }
  }

  private async findHidden(week: WeekState): Promise<string[]> {
    const shown = nextSession(week)
    if (!shown) return []

    const questions = openQuestions(shown)
    const [hidden, removedLinks] = await Promise.all([
      this.questionService.findHiddenIds([...questions.keys()]),
      this.contentUnitService.findRemovedLinkIds([...questions.values()].filter((id) => id !== null))
    ])
    const removed = [...questions].filter(([, linkId]) => linkId !== null && removedLinks.includes(linkId))
    return [...hidden, ...removed.map(([questionId]) => questionId)]
  }

  private async createChoice({ userId, path, today }: PlanInput, inWeek: WeekState['sessions']) {
    const [catalog, practicedUnits] = await Promise.all([
      this.contentUnitService.getCatalog(),
      this.learnerResultService.getPracticedUnits(userId)
    ])
    if (!catalog) return null

    const level = path.level?.overall ?? null
    const usedUnitIds = inWeek.flatMap((session) => session.tasks.flatMap((task) => task.unitId ?? []))
    const difficulties = isExamMonth(path.builtFor.examDate, today) ? null : difficultiesFor(level)
    return new ContentChoice({ catalog, practicedUnits, usedUnitIds, difficulties, random: Math.random })
  }

  private async listFocusesBefore(userId: string, startDate: string) {
    const weeks = await this.weekRepository.findLatest(userId, WEEK_KIND.PATH, WEEKS_TO_READ)
    return weeks.filter((week) => week.startDate < startDate).map((week) => week.focus?.criterion ?? null)
  }
}
