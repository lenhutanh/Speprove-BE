import { inject, singleton } from 'tsyringe'
import type { Page } from '~/core/persistence/list'
import { vietnamDate } from '~/core/utils/period.util'
import { AssessmentService } from '~/modules/assessment/public'
import { PricingService } from '~/modules/billing/public'
import { LearnerResultService, LevelTestService, ScoredAnswerDto } from '~/modules/practice/public'
import { DAYS_PER_WEEK, LEARNING_PATH_TOKENS, PROGRESS_WEEKS } from './learning-path.constants'
import type { ProgressDto, WeekHistoryDto } from './learning-path.dto'
import { LearningPathMapper } from './learning-path.mapper'
import type { Criteria, WeekQueryType } from './learning-path.type'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import { PathSyncService, SyncedPath } from './path-sync.service'
import { addWeeks, daysBetween, startOfDay, weekStartOn } from './rules/day.util'
import { averageCriteria, averageOf } from './rules/focus.util'
import { isSilent } from './rules/level-test.util'
import { criteriaByPart, criterionScores, recentAnswers } from './rules/score.util'
import { toPathPrices } from './rules/task.util'

const toTenth = (value: number | null): number | null => (value === null ? null : Math.round(value * 10) / 10)

const roundCriteria = (criteria: Criteria): Criteria => ({
  fluency: toTenth(criteria.fluency),
  pronunciation: toTenth(criteria.pronunciation),
  lexical: toTenth(criteria.lexical),
  grammar: toTenth(criteria.grammar)
})

const emptyPage = ({ page, limit }: WeekQueryType): Page<WeekHistoryDto> => ({
  data: [],
  meta: { page, limit, total: 0, totalPages: 0, hasNext: false, hasPrev: false }
})

@singleton()
export class PathProgressService {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningWeekRepository) private readonly weekRepository: ILearningWeekRepository,
    private readonly pathSyncService: PathSyncService,
    private readonly learningPathMapper: LearningPathMapper,
    private readonly learnerResultService: LearnerResultService,
    private readonly levelTestService: LevelTestService,
    private readonly assessmentService: AssessmentService,
    private readonly pricingService: PricingService
  ) {}

  public async getProgress(userId: string): Promise<ProgressDto> {
    const synced = await this.pathSyncService.sync(userId)
    if (!synced) return { tests: [], recent: null, weeks: [] }

    const [tests, weeks] = await Promise.all([
      this.levelTestService.listCompleted(userId),
      this.getProgressWeeks(userId, synced)
    ])
    const { path, latest } = synced
    const recent = recentAnswers(latest, path.step?.scoresFrom ?? null)
    return {
      tests: tests.flatMap((test) => {
        const { id, kind, result, finishedAt } = test
        const isCounted = !isSilent(test) && finishedAt && result?.overall
        return isCounted ? [{ id, kind, overall: result.overall!, at: finishedAt }] : []
      }),
      recent:
        recent.length > 0
          ? { answers: recent.length, criteria: roundCriteria(criterionScores(criteriaByPart(recent))) }
          : null,
      weeks
    }
  }

  public async getWeeks(userId: string, query: WeekQueryType): Promise<Page<WeekHistoryDto>> {
    const synced = await this.pathSyncService.sync(userId)
    if (!synced) return emptyPage(query)

    const [{ data, meta }, rules] = await Promise.all([
      this.weekRepository.listHistory(userId, query),
      this.pricingService.getList()
    ])
    const prices = toPathPrices(rules)
    return { data: data.map((week) => this.learningPathMapper.toHistory(week, prices, synced)), meta }
  }

  private async getProgressWeeks(userId: string, { path, today }: SyncedPath): Promise<ProgressDto['weeks']> {
    const thisWeek = weekStartOn(path.startDate, today)
    const count = daysBetween(path.startDate, thisWeek) / DAYS_PER_WEEK + 1
    const first = Math.max(0, count - PROGRESS_WEEKS)
    const since = startOfDay(addWeeks(path.startDate, first))

    const answers = await this.learnerResultService.listScored(userId, { since, withWords: true })
    const metrics = await this.assessmentService.getFluencyMetrics(answers.map((answer) => answer.id))

    const weekOf = ({ submittedAt }: ScoredAnswerDto) => weekStartOn(path.startDate, vietnamDate(submittedAt))

    return Array.from({ length: count - first }, (_, index) => {
      const startDate = addWeeks(path.startDate, first + index)
      const ofWeek = answers.filter((answer) => weekOf(answer) === startDate)
      const speech = ofWeek.flatMap(({ id }) => metrics.get(id) ?? [])
      return {
        number: first + index + 1,
        startDate,
        criteria: ofWeek.length > 0 ? roundCriteria(averageCriteria(ofWeek)) : null,
        speechRateWpm: toTenth(averageOf(speech.map((item) => item.speechRateWpm))),
        pausesPerMinute: toTenth(averageOf(speech.map((item) => item.pauseRatePerMin)))
      }
    })
  }
}
