import { AccumulatorOperator, QueryFilter, Types, UpdateQuery } from 'mongoose'
import { singleton } from 'tsyringe'
import { countIf, hasValue, vietnamDay } from '~/core/persistence/aggregation.util'
import { BaseRepository } from '~/core/persistence/base.repository'
import type { Entity } from '~/core/persistence/entity.util'
import { Period } from '~/core/utils/period.util'
import { PART_KIND, PartKind } from '../../content/public'
import { CRITERIA } from '../practice.constants'
import { ATTEMPT_ALLOWED_FROM, ATTEMPT_KIND, ATTEMPT_STATUS, AttemptStatus } from './attempt.constants'
import { Attempt, AttemptType } from './attempt.model'
import { IAttemptRepository } from './attempt.repository.interface'
import {
  DayAnswers,
  ForecastSummary,
  LatestAnswer,
  LearnerCounts,
  PracticedQuestion,
  PracticedUnit,
  ScoreField,
  UnitTotals
} from './attempt.type'

const IS_PRACTICE = { $eq: [{ $ifNull: ['$mockTestId', null] }, null] }

const UNIT_PATH: Record<PartKind, `$${string}`> = {
  [PART_KIND.ONE]: '$question.topicId',
  [PART_KIND.TWO]: '$questionId',
  [PART_KIND.THREE]: '$question.parentId'
}

const UNIT_ID = {
  $switch: {
    branches: Object.entries(UNIT_PATH).map(([part, path]) => ({ case: { $eq: ['$part', Number(part)] }, then: path })),
    default: null
  }
}

const SCORE_FIELDS: readonly ScoreField[] = ['overall', ...CRITERIA]
const forEachScore = <T>(toEntries: (field: ScoreField) => [string, T][]): Record<string, T> =>
  Object.fromEntries(SCORE_FIELDS.flatMap(toEntries))

const TO_NEAREST_HALF_BAND = { $divide: [{ $floor: { $add: [{ $multiply: ['$band', 2] }, 0.5] } }, 2] }

@singleton()
export class AttemptRepository extends BaseRepository<AttemptType> implements IAttemptRepository {
  constructor() {
    super(Attempt)
  }

  public async transition(
    id: string,
    to: AttemptStatus,
    update: UpdateQuery<AttemptType> = {},
    where: QueryFilter<AttemptType> = {}
  ): Promise<Entity<AttemptType> | null> {
    const { $set, ...rest } = update
    return await this.updateOne(
      { ...where, _id: id, status: { $in: [...ATTEMPT_ALLOWED_FROM[to]] } },
      { ...rest, $set: { ...$set, status: to } }
    )
  }

  public async countLearners({ from, previousFrom, beforePreviousFrom }: Period): Promise<LearnerCounts> {
    const [row] = await this.aggregate<LearnerCounts>([
      { $match: { createdAt: { $gte: beforePreviousFrom } } },
      {
        $group: {
          _id: '$userId',
          current: { $max: { $gte: ['$createdAt', from] } },
          previous: { $max: { $and: [{ $gte: ['$createdAt', previousFrom] }, { $lt: ['$createdAt', from] }] } },
          beforePrevious: { $max: { $lt: ['$createdAt', previousFrom] } }
        }
      },
      {
        $group: {
          _id: null,
          current: countIf('$current'),
          previous: countIf('$previous'),
          beforePrevious: countIf('$beforePrevious'),
          returned: countIf({ $and: ['$previous', '$current'] }),
          previousReturned: countIf({ $and: ['$beforePrevious', '$previous'] })
        }
      },
      { $project: { _id: 0 } }
    ])
    return row ?? { current: 0, previous: 0, beforePrevious: 0, returned: 0, previousReturned: 0 }
  }

  public async countByDay(from: Date): Promise<DayAnswers[]> {
    return await this.aggregate<DayAnswers>([
      { $match: { createdAt: { $gte: from } } },
      {
        $group: {
          _id: vietnamDay('$createdAt'),
          practice: countIf({ $eq: ['$kind', ATTEMPT_KIND.PRACTICE] }),
          mock: countIf({ $eq: ['$kind', ATTEMPT_KIND.MOCK_TEST] })
        }
      },
      { $project: { _id: 0, date: '$_id', practice: 1, mock: 1 } }
    ])
  }

  public async countFailed(from: Date): Promise<number> {
    return await this.count({ status: ATTEMPT_STATUS.FAILED, updatedAt: { $gte: from } })
  }

  public async summarizeForecast(currentId: string, previousId: string | null): Promise<ForecastSummary> {
    const currentOid = new Types.ObjectId(currentId)
    const ids = previousId ? [currentOid, new Types.ObjectId(previousId)] : [currentOid]

    const [row] = await this.aggregate<ForecastSummary>([
      { $match: { forecastId: { $in: ids } } },
      {
        $facet: {
          levels: [
            { $match: { forecastId: currentOid } },
            {
              $group: {
                _id: '$userId',
                band: { $avg: '$summary.overall' }
              }
            },
            {
              $group: {
                _id: TO_NEAREST_HALF_BAND,
                learners: { $sum: 1 }
              }
            },
            { $project: { _id: 0, band: '$_id', learners: 1 } }
          ],
          scores: [
            {
              $group: {
                _id: '$forecastId',
                ...forEachScore<AccumulatorOperator>((field) => [
                  [`${field}Sum`, { $sum: `$summary.${field}` }],
                  [`${field}Count`, countIf(hasValue(`$summary.${field}`))]
                ])
              }
            },
            {
              $project: {
                _id: 0,
                forecastId: { $toString: '$_id' },
                ...forEachScore((field) => [[field, { sum: `$${field}Sum`, count: `$${field}Count` }]])
              }
            }
          ]
        }
      }
    ])

    return row ?? { levels: [], scores: [] }
  }

  public async summarizeQuestions(userId: string, questionIds: string[]): Promise<PracticedQuestion[]> {
    return await this.aggregate<PracticedQuestion>([
      {
        $match: {
          userId: new Types.ObjectId(userId),
          questionId: { $in: questionIds.map((id) => new Types.ObjectId(id)) },
          mockTestId: null,
          status: ATTEMPT_STATUS.DONE
        }
      },
      { $group: { _id: '$questionId', attempts: { $sum: 1 }, best: { $max: '$summary.overall' } } },
      { $project: { _id: 0, questionId: { $toString: '$_id' }, attempts: 1, best: 1 } }
    ])
  }

  /** The newest scored answer with words to each question, the newest first. */
  public async listLatestAnswers(userId: string, before?: Date): Promise<LatestAnswer[]> {
    return await this.aggregate<LatestAnswer>([
      {
        $match: {
          userId: new Types.ObjectId(userId),
          status: ATTEMPT_STATUS.DONE,
          'summary.transcriptPreview': { $ne: '' },
          ...(before && { createdAt: { $lt: before } })
        }
      },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $project: {
          questionId: 1,
          part: 1,
          mockTestId: 1,
          summary: 1,
          createdAt: 1,
          content: '$question.content',
          unitId: UNIT_ID
        }
      },
      { $group: { _id: '$questionId', answer: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$answer' } },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $project: {
          _id: 0,
          id: { $toString: '$_id' },
          questionId: { $toString: '$questionId' },
          part: 1,
          unitId: { $ifNull: [{ $toString: '$unitId' }, null] },
          content: { $ifNull: ['$content', ''] },
          mockTestId: { $ifNull: [{ $toString: '$mockTestId' }, null] },
          summary: Object.fromEntries(SCORE_FIELDS.map((field) => [field, `$summary.${field}`])),
          submittedAt: '$createdAt'
        }
      }
    ])
  }

  public async listPracticedUnits(userId: string): Promise<PracticedUnit[]> {
    return await this.aggregate<PracticedUnit>([
      { $match: { userId: new Types.ObjectId(userId), status: { $ne: ATTEMPT_STATUS.FAILED } } },
      {
        $group: {
          _id: UNIT_ID,
          lastAt: { $max: '$createdAt' }
        }
      },
      { $match: { _id: { $ne: null } } },
      { $project: { _id: 0, unitId: { $toString: '$_id' }, lastAt: 1 } }
    ])
  }

  public async sumByUnit(forecastId: string, part: PartKind): Promise<UnitTotals[]> {
    return await this.aggregate<UnitTotals>([
      { $match: { forecastId: new Types.ObjectId(forecastId), part } },
      {
        $group: {
          _id: UNIT_PATH[part],
          attempts: countIf(IS_PRACTICE),
          ...forEachScore<AccumulatorOperator>((field) => [
            [`${field}Sum`, { $sum: `$summary.${field}` }],
            [`${field}Count`, countIf(hasValue(`$summary.${field}`))]
          ])
        }
      },
      {
        $project: {
          _id: 0,
          unitId: { $toString: '$_id' },
          attempts: 1,
          ...forEachScore((field) => [[field, { sum: `$${field}Sum`, count: `$${field}Count` }]])
        }
      }
    ])
  }
}
