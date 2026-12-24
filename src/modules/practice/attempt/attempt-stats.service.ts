import { inject, singleton } from 'tsyringe'
import { fillDays, periodOf, StatsDays } from '~/core/utils/period.util'
import { watchSlow } from '~/core/utils/slow-read.util'
import { ContentUnitService } from '../../content/public'
import { CRITERIA } from '../practice.constants'
import { ATTEMPT_STATUS, ATTEMPT_TOKENS, CONTENT_STATS, FAILURE_STREAK, LEARNER_LEVELS } from './attempt.constants'
import {
  AttemptStatsDto,
  ComparedBandDto,
  ContentStatsDto,
  ContentUnitDto,
  FailureStreakDto,
  LearnerOverviewDto,
  WeakestCriterionDto
} from './attempt.dto'
import { IAttemptRepository } from './attempt.repository.interface'
import { ContentStatsQueryType, ForecastScoreTotals, ScoreBucket, ScoreField, UnitTotals } from './attempt.type'

type RankedUnit = Omit<ContentUnitDto, 'name'>

const shareOf = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole)

const bucketAverage = (bucket?: ScoreBucket): number | null => (bucket ? shareOf(bucket.sum, bucket.count) : null)

const sumOf = <T>(rows: T[], valueOf: (row: T) => number): number => rows.reduce((sum, row) => sum + valueOf(row), 0)

const averageOf = (rows: UnitTotals[], field: ScoreField): number | null =>
  shareOf(
    sumOf(rows, (row) => row[field].sum),
    sumOf(rows, (row) => row[field].count)
  )

const levelOf = (band: number) => LEARNER_LEVELS.find(({ below }) => band < below)?.level

const weakestOf = (row: UnitTotals): WeakestCriterionDto | null => {
  const scored = CRITERIA.flatMap((criterion) => {
    const band = shareOf(row[criterion].sum, row[criterion].count)
    return band === null ? [] : [{ criterion, band }]
  })
  if (scored.length === 0) return null
  const lowest = scored.reduce((min, item) => (item.band < min.band ? item : min), scored[0])
  return scored.some((item) => item.band > lowest.band) ? lowest : null
}

const toRankedUnits = (rows: UnitTotals[]): RankedUnit[] =>
  rows.flatMap((row) =>
    row.unitId
      ? [
          {
            id: row.unitId,
            attempts: row.attempts,
            scored: row.overall.count,
            band: shareOf(row.overall.sum, row.overall.count),
            weakest: weakestOf(row)
          }
        ]
      : []
  )

const firstBy = (units: RankedUnit[], valueOf: (unit: RankedUnit) => number): RankedUnit[] =>
  [...units].sort((a, b) => valueOf(a) - valueOf(b) || a.id.localeCompare(b.id)).slice(0, CONTENT_STATS.ROWS)

const comparedBand = (
  current: ForecastScoreTotals | undefined,
  previous: ForecastScoreTotals | undefined,
  field: ScoreField
): ComparedBandDto => ({
  current: bucketAverage(current?.[field]),
  previous: bucketAverage(previous?.[field])
})

const EMPTY_BAND: ComparedBandDto = { current: null, previous: null }
const emptyLevels = () => LEARNER_LEVELS.map(({ level }) => ({ level, learners: 0 }))
const emptyCriteria = () =>
  Object.fromEntries(CRITERIA.map((criterion) => [criterion, EMPTY_BAND])) as LearnerOverviewDto['criteria']

@singleton()
export class AttemptStatsService {
  constructor(
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    private readonly contentUnitService: ContentUnitService
  ) {}

  public async getStats(days: StatsDays): Promise<AttemptStatsDto> {
    const period = periodOf(days)
    const [learners, rows, failed] = await watchSlow('attempt', days, () =>
      Promise.all([
        this.attemptRepository.countLearners(period),
        this.attemptRepository.countByDay(period.from),
        this.attemptRepository.countFailed(period.from)
      ])
    )

    return {
      learners: { current: learners.current, previous: learners.previous },
      returnRate: {
        current: shareOf(learners.returned, learners.previous),
        previous: shareOf(learners.previousReturned, learners.beforePrevious)
      },
      days: fillDays(period, rows, (date) => ({ date, practice: 0, mock: 0 })),
      failed
    }
  }

  /** Null while scoring works: a scored answer ends the row. The answers of one mock test fail together, so they count once. */
  public async findFailureStreak(): Promise<FailureStreakDto | null> {
    const [lastScored] = await this.attemptRepository.findMany(
      { status: ATTEMPT_STATUS.DONE },
      { select: 'createdAt', sort: { createdAt: -1 }, limit: 1 }
    )
    const failures = await this.attemptRepository.findMany(
      { status: ATTEMPT_STATUS.FAILED, ...(lastScored && { createdAt: { $gt: lastScored.createdAt } }) },
      { select: 'mockTestId', sort: { createdAt: 1 }, limit: FAILURE_STREAK.READ }
    )
    const count = new Set(failures.map((attempt) => attempt.mockTestId ?? attempt.id)).size
    return count >= FAILURE_STREAK.MIN ? { startId: failures[0].id, count } : null
  }

  public async getOverview(forecastId?: string): Promise<LearnerOverviewDto> {
    return await watchSlow('attempt overview', 'forecast', async () => {
      const scope = await this.contentUnitService.resolveForecastScope(forecastId)
      if (!scope.current) {
        return {
          forecasts: scope.forecasts,
          forecast: null,
          previous: null,
          levels: emptyLevels(),
          average: EMPTY_BAND,
          criteria: emptyCriteria()
        }
      }

      const summary = await this.attemptRepository.summarizeForecast(scope.current.id, scope.previous?.id ?? null)
      const byForecast = new Map(summary.scores.map((row) => [row.forecastId, row]))
      const currentScores = byForecast.get(scope.current.id)
      const previousScores = scope.previous ? byForecast.get(scope.previous.id) : undefined

      return {
        forecasts: scope.forecasts,
        forecast: { id: scope.current.id, quarter: scope.current.quarter, year: scope.current.year },
        previous: scope.previous
          ? { id: scope.previous.id, quarter: scope.previous.quarter, year: scope.previous.year }
          : null,
        levels: LEARNER_LEVELS.map(({ level }) => ({
          level,
          learners: sumOf(
            summary.levels.filter(({ band }) => band !== null && levelOf(band) === level),
            (row) => row.learners
          )
        })),
        average: comparedBand(currentScores, previousScores, 'overall'),
        criteria: Object.fromEntries(
          CRITERIA.map((criterion) => [criterion, comparedBand(currentScores, previousScores, criterion)])
        ) as LearnerOverviewDto['criteria']
      }
    })
  }

  public async getContentStats({ forecastId, part }: ContentStatsQueryType): Promise<ContentStatsDto> {
    return await watchSlow('attempt content', 'forecast', async () => {
      const scope = await this.contentUnitService.resolveForecastScope(forecastId)
      if (!scope.current) {
        return { coverage: null, mostUsed: [], leastUsed: [], lowest: [], average: null }
      }

      const [rows, forecastUnits] = await Promise.all([
        this.attemptRepository.sumByUnit(scope.current.id, part),
        this.contentUnitService.listUnits(scope.current.id, part)
      ])
      const units = toRankedUnits(rows)
      const used = new Map(units.map((unit) => [unit.id, unit]))
      const offered = forecastUnits.map(
        ({ id }) => used.get(id) ?? { id, attempts: 0, scored: 0, band: null, weakest: null }
      )

      const mostUsed = firstBy(
        units.filter((unit) => unit.attempts > 0),
        (unit) => -unit.attempts
      )
      const leastUsed = firstBy(offered, (unit) => unit.attempts)
      const lowest = firstBy(
        units.filter((unit) => unit.scored >= CONTENT_STATS.MIN_SCORED),
        (unit) => unit.band ?? 0
      )

      const chosen = new Set([...mostUsed, ...leastUsed, ...lowest].map((unit) => unit.id))
      const names = await this.contentUnitService.findNames(part, [...chosen])
      const withName = (unit: RankedUnit): ContentUnitDto => ({ ...unit, name: names.get(unit.id) ?? null })

      return {
        coverage: {
          total: offered.length,
          practiced: offered.filter((unit) => unit.attempts > 0).length
        },
        mostUsed: mostUsed.map(withName),
        leastUsed: leastUsed.map(withName),
        lowest: lowest.map(withName),
        average: averageOf(rows, 'overall')
      }
    })
  }
}
