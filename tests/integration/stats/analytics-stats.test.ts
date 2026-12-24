import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '~/main/app'
import { Forecast } from '~/modules/content/forecast/forecast.model'
import { ForecastQuestion } from '~/modules/content/forecast-question/forecast-question.model'
import { ForecastTopic } from '~/modules/content/forecast-topic/forecast-topic.model'
import { Question } from '~/modules/content/question/question.model'
import { Topic } from '~/modules/content/topic/topic.model'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'
import { attempt, countReads, id, NOW, vn } from './stats.fixtures'

const OVERVIEW = '/api/v1/attempt/stats/overview'
const CONTENT = '/api/v1/attempt/stats/content'
const MOCK_TESTS = '/api/v1/mock-test/stats'
const PART_1 = { part: 1 }
const ROUTES = [
  [OVERVIEW, {}],
  [CONTENT, PART_1],
  [MOCK_TESTS, {}]
] as const

const TODAY = '2026-12-23T08:00:00'
const Q3 = id(5003)
const Q2 = id(5002)
const Q1_DRAFT = id(5001)
const MOCK = id(6000)

const scores = (overall: number, criteria: Record<string, number | null> = {}) => ({
  overall,
  fluency: overall,
  pronunciation: overall,
  lexical: overall,
  grammar: overall,
  ...criteria
})
const onTopic = (user: number, topic: number, overrides: Record<string, unknown> = {}) =>
  attempt(user, TODAY, { forecastId: Q3, question: { topicId: id(topic) }, ...overrides })
const times = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i))
const topic = (n: number, status = 'ACTIVE') => ({ _id: id(n), name: `Topic ${n}`, slug: `topic-${n}`, status })
const cueCard = (n: number, status = 'ACTIVE') => ({
  _id: id(n),
  part: 2,
  content: `Card ${n}`,
  normalizedContent: `card ${n}`,
  category: 'PLACE',
  status
})
const mockTest = (
  user: number,
  type: string,
  status: string,
  at = '2026-12-20T08:00:00',
  overrides: Record<string, unknown> = {}
) => ({
  userId: id(user),
  forecastId: Q3,
  type,
  status,
  deletedAt: null,
  createdAt: vn(at),
  ...overrides
})

describe('analytics stats', () => {
  let app: ReturnType<typeof createApp>

  const get = (path: string, query: object, token?: string) => {
    const call = request(app).get(path).query(query)
    return token ? call.set('Authorization', `Bearer ${token}`) : call
  }
  const read = async (path: string, query: object = {}) => {
    const res = await get(path, query, accessTokenFor(['ATTEMPT:LIST']))
    expect(res.status).toBe(200)
    return res.body.data
  }
  const addForecast = async (
    forecastId = Q3,
    quarter = 3,
    year = 2026,
    status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' = 'PUBLISHED'
  ) =>
    await Forecast.collection.insertOne({
      _id: forecastId,
      name: `Q${quarter}/${year}`,
      slug: `q${quarter}-${year}`,
      quarter,
      year,
      status
    })
  const linkTopics = async (topics: number[], forecastId = Q3) =>
    await ForecastTopic.collection.insertMany(topics.map((n) => ({ forecastId, topicId: id(n) })))

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  describe.each(ROUTES)('%s', (path, query) => {
    it('[AC21] needs a token and ATTEMPT:LIST', async () => {
      expect((await get(path, query)).status).toBe(401)
      expect((await get(path, query, accessTokenFor(['PAYMENT:LIST']))).status).toBe(403)
      expect((await get(path, query, accessTokenFor(['ATTEMPT:LIST']))).status).toBe(200)
    })

    it('[AC1] refuses an invalid forecastId', async () => {
      expect((await get(path, { ...query, forecastId: 'not-an-id' }, accessTokenFor(['ATTEMPT:LIST']))).status).toBe(
        422
      )
    })
  })

  it.each([{}, { part: 4 }])('refuses the content of %o', async (query) => {
    expect((await get(CONTENT, query, accessTokenFor(['ATTEMPT:LIST']))).status).toBe(422)
  })

  describe('overview', () => {
    it('[AC13][AC14] summarizes levels, average and criteria for the active forecast against the previous one', async () => {
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await addForecast(Q2, 2, 2026, 'ARCHIVED')
      await addForecast(Q1_DRAFT, 1, 2026, 'DRAFT')

      const bands: [number, number[]][] = [
        [1, [3.5]],
        [2, [3.5, 4]],
        [3, [4.5, 5]],
        [4, [5.5, 6]],
        [5, [6.5, 7]],
        [6, [7.5, 8]]
      ]
      await Attempt.collection.insertMany([
        ...bands.flatMap(([user, values]) =>
          values.map((band) => attempt(user, TODAY, { forecastId: Q3, summary: scores(band) }))
        ),
        attempt(7, TODAY, {
          forecastId: Q3,
          summary: scores(8.5, { pronunciation: 7.0, grammar: null }),
          mockTestId: MOCK,
          order: 1
        }),
        attempt(8, TODAY, { forecastId: Q3, status: 'FAILED', summary: null }),
        attempt(9, TODAY, { forecastId: Q2, summary: scores(5.0, { pronunciation: 4.5 }) }),
        attempt(10, TODAY, { forecastId: Q1_DRAFT, summary: scores(9.0) })
      ])

      const data = await read(OVERVIEW)

      expect(data.forecasts).toEqual([
        { id: String(Q3), quarter: 3, year: 2026, status: 'PUBLISHED' },
        { id: String(Q2), quarter: 2, year: 2026, status: 'ARCHIVED' }
      ])
      expect(data.forecast).toEqual({ id: String(Q3), quarter: 3, year: 2026 })
      expect(data.previous).toEqual({ id: String(Q2), quarter: 2, year: 2026 })
      expect(data.levels).toEqual([
        { level: 'below_4', learners: 1 },
        { level: '4_to_4_5', learners: 1 },
        { level: '5_to_5_5', learners: 1 },
        { level: '6_to_6_5', learners: 1 },
        { level: '7_to_7_5', learners: 1 },
        { level: 'from_8', learners: 2 }
      ])
      expect(data.average.previous).toBe(5)
      expect(data.criteria.pronunciation.previous).toBe(4.5)
      expect(data.average.current).toBeCloseTo((3.5 + 3.5 + 4 + 4.5 + 5 + 5.5 + 6 + 6.5 + 7 + 7.5 + 8 + 8.5) / 12)
      expect(data.criteria.pronunciation.current).toBeCloseTo(
        (3.5 + 3.5 + 4 + 4.5 + 5 + 5.5 + 6 + 6.5 + 7 + 7.5 + 8 + 7) / 12
      )
      expect(data.criteria.grammar.current).toBeCloseTo((3.5 + 3.5 + 4 + 4.5 + 5 + 5.5 + 6 + 6.5 + 7 + 7.5 + 8) / 11)

      const older = await read(OVERVIEW, { forecastId: String(Q2) })
      expect(older.forecast).toEqual({ id: String(Q2), quarter: 2, year: 2026 })
      expect(older.previous).toBeNull()
      expect(older.average).toEqual({ current: 5, previous: null })
    })
  })

  describe('content', () => {
    it('[AC11] ranks topics by practice attempts in the forecast, five at most', async () => {
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await Topic.collection.insertMany([1, 2, 3, 4, 5, 6].map((n) => topic(n)))
      await Attempt.collection.insertMany([
        ...times(9, () => onTopic(1, 1)),
        ...[2, 3, 4, 5].flatMap((n) => times(n, (user) => onTopic(user, n))),
        ...times(6, (user) => onTopic(user, 6)),
        ...times(7, (user) => onTopic(user, 2, { mockTestId: id(6000 + user), order: 1 })),
        ...times(8, (user) => onTopic(user, 2, { forecastId: Q2 }))
      ])

      const { mostUsed, leastUsed, coverage } = await read(CONTENT, PART_1)

      expect(mostUsed.map((unit: { name: string; attempts: number }) => [unit.name, unit.attempts])).toEqual([
        ['Topic 1', 9],
        ['Topic 6', 6],
        ['Topic 5', 5],
        ['Topic 4', 4],
        ['Topic 3', 3]
      ])
      expect(leastUsed).toEqual([])
      expect(coverage).toEqual({ total: 0, practiced: 0 })
    })

    it('[AC11] lists the least used of the selected forecast with coverage, unused first', async () => {
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await Topic.collection.insertMany([topic(1), topic(2), topic(3, 'INACTIVE'), topic(4)])
      await linkTopics([1, 2, 3])
      await Attempt.collection.insertMany([onTopic(1, 1), onTopic(1, 4)])

      const stats = await read(CONTENT, PART_1)

      expect(stats.coverage).toEqual({ total: 2, practiced: 1 })
      expect(stats.leastUsed).toEqual([
        { id: String(id(2)), name: 'Topic 2', attempts: 0, scored: 0, band: null, weakest: null },
        { id: String(id(1)), name: 'Topic 1', attempts: 1, scored: 0, band: null, weakest: null }
      ])
    })

    it('[AC11] returns empty while only a draft forecast exists', async () => {
      await addForecast(Q1_DRAFT, 1, 2026, 'DRAFT')
      await Topic.collection.insertOne(topic(1))
      await linkTopics([1], Q1_DRAFT)

      expect(await read(CONTENT, PART_1)).toEqual({
        coverage: null,
        mostUsed: [],
        leastUsed: [],
        lowest: [],
        average: null
      })
    })

    it('[AC11] counts Part 2 by its cue card, and Part 3 by the cue card of the question', async () => {
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await Question.collection.insertMany([cueCard(1), cueCard(2), cueCard(3, 'INACTIVE')])
      await ForecastQuestion.collection.insertMany([
        ...[1, 2, 3].map((n) => ({ forecastId: Q3, part: 2, questionId: id(n) })),
        ...[1, 3].map((n) => ({ forecastId: Q3, part: 3, questionId: id(100 + n), parentId: id(n) })),
        { forecastId: Q3, part: 3, questionId: id(111), parentId: id(1) }
      ])
      await Attempt.collection.insertMany([
        attempt(1, TODAY, { forecastId: Q3, part: 2, questionId: id(1), question: {} }),
        attempt(1, TODAY, { forecastId: Q3, part: 3, questionId: id(101), question: { parentId: id(1) } }),
        attempt(1, TODAY, { forecastId: Q3, part: 3, questionId: id(111), question: { parentId: id(1) } }),
        attempt(2, TODAY, { forecastId: Q3, part: 3, questionId: id(111), question: { parentId: id(1) } })
      ])
      const brief = (units: { name: string; attempts: number }[]) => units.map((unit) => [unit.name, unit.attempts])

      const part2 = await read(CONTENT, { part: 2 })
      const part3 = await read(CONTENT, { part: 3 })

      expect(brief(part2.mostUsed)).toEqual([['Card 1', 1]])
      expect(brief(part2.leastUsed)).toEqual([
        ['Card 2', 0],
        ['Card 1', 1]
      ])
      expect(part2.coverage).toEqual({ total: 2, practiced: 1 })
      expect(brief(part3.mostUsed)).toEqual([['Card 1', 3]])
      expect(brief(part3.leastUsed)).toEqual([['Card 1', 3]])
      expect(part3.coverage).toEqual({ total: 1, practiced: 1 })
    })

    it('[AC12] averages the part and lists the lowest units with ten scored attempts and weakest criterion', async () => {
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await Topic.collection.insertMany([topic(1), topic(2), topic(3)])
      await Attempt.collection.insertMany([
        ...times(10, (user) => onTopic(user, 1, { summary: scores(5) })),
        onTopic(1, 1, { status: 'FAILED', summary: null }),
        ...times(10, (user) => onTopic(user, 2, { summary: scores(4, { grammar: 3, pronunciation: null }) })),
        ...times(9, (user) => onTopic(user, 3, { summary: scores(1) })),
        attempt(1, TODAY, { forecastId: Q3, question: { topicId: null }, summary: scores(6) }),
        onTopic(1, 1, { part: 2, summary: scores(9) }),
        onTopic(1, 1, { forecastId: Q2, summary: scores(9) })
      ])

      const stats = await read(CONTENT, PART_1)

      expect(stats.lowest).toEqual([
        {
          id: String(id(2)),
          name: 'Topic 2',
          attempts: 10,
          scored: 10,
          band: 4,
          weakest: { criterion: 'grammar', band: 3 }
        },
        { id: String(id(1)), name: 'Topic 1', attempts: 11, scored: 10, band: 5, weakest: null }
      ])
      expect(stats.average).toBeCloseTo((50 + 40 + 9 + 6) / 30)
    })

    it('answers a unit that is gone without a name', async () => {
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await Attempt.collection.insertOne(onTopic(1, 1))

      expect((await read(CONTENT, PART_1)).mostUsed).toMatchObject([{ id: String(id(1)), name: null }])
    })
  })

  describe('mock tests', () => {
    it('[AC15] counts the results of each type with the average band, and open tests as abandoned after 24h', async () => {
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await addForecast(Q2, 2, 2026, 'ARCHIVED')
      await MockTest.collection.insertMany([
        mockTest(1, 'full_test', 'COMPLETED', TODAY, { summary: scores(6.5) }),
        mockTest(1, 'full_test', 'COMPLETED', TODAY, { summary: scores(5.5) }),
        mockTest(1, 'full_test', 'COMPLETED', TODAY, { summary: null }),
        mockTest(1, 'full_test', 'FAILED'),
        mockTest(2, 'full_test', 'IN_PROGRESS', '2026-12-22T11:59:59'),
        mockTest(3, 'full_test', 'NOT_STARTED', '2026-12-22T12:00:01'),
        mockTest(4, 'full_test', 'PROCESSING'),
        mockTest(5, 'mock_p2', 'NOT_STARTED'),
        mockTest(6, 'mock_p2', 'COMPLETED', TODAY, { deletedAt: NOW }),
        mockTest(7, 'mock_p1', 'COMPLETED', TODAY, { forecastId: Q2 })
      ])

      expect(await read(MOCK_TESTS)).toEqual([
        { type: 'mock_p1', tests: 0, completed: 0, abandoned: 0, failed: 0, averageBand: null },
        { type: 'mock_p2', tests: 1, completed: 0, abandoned: 1, failed: 0, averageBand: null },
        { type: 'mock_p3', tests: 0, completed: 0, abandoned: 0, failed: 0, averageBand: null },
        { type: 'full_test', tests: 7, completed: 3, abandoned: 1, failed: 1, averageBand: 6 }
      ])

      expect(await read(MOCK_TESTS, { forecastId: String(Q2) })).toEqual([
        { type: 'mock_p1', tests: 1, completed: 1, abandoned: 0, failed: 0, averageBand: null },
        { type: 'mock_p2', tests: 0, completed: 0, abandoned: 0, failed: 0, averageBand: null },
        { type: 'mock_p3', tests: 0, completed: 0, abandoned: 0, failed: 0, averageBand: null },
        { type: 'full_test', tests: 0, completed: 0, abandoned: 0, failed: 0, averageBand: null }
      ])
    })
  })

  it('answers empty defaults without any published forecast', async () => {
    const emptyBand = { current: null, previous: null }
    expect(await read(OVERVIEW)).toEqual({
      forecasts: [],
      forecast: null,
      previous: null,
      levels: [
        { level: 'below_4', learners: 0 },
        { level: '4_to_4_5', learners: 0 },
        { level: '5_to_5_5', learners: 0 },
        { level: '6_to_6_5', learners: 0 },
        { level: '7_to_7_5', learners: 0 },
        { level: 'from_8', learners: 0 }
      ],
      average: emptyBand,
      criteria: {
        fluency: emptyBand,
        pronunciation: emptyBand,
        lexical: emptyBand,
        grammar: emptyBand
      }
    })
    expect(await read(CONTENT, PART_1)).toEqual({
      coverage: null,
      mostUsed: [],
      leastUsed: [],
      lowest: [],
      average: null
    })
  })

  it('[AC17] reads the database a fixed number of times, however much data there is', async () => {
    const CALLS = [[OVERVIEW, {}], ...[1, 2, 3].map((part) => [CONTENT, { part }] as const), [MOCK_TESTS, {}]] as const
    const fill = async (count: number) => {
      const units = times(count, (n) => n + 1)
      const content = (n: number) => ({
        forecastId: Q3,
        questionId: id(1000 + n),
        question: { topicId: id(n), parentId: id(1000 + n) },
        summary: scores(5)
      })
      await resetMongo()
      await addForecast(Q3, 3, 2026, 'PUBLISHED')
      await addForecast(Q2, 2, 2026, 'ARCHIVED')
      await Topic.collection.insertMany(units.map((n) => topic(n)))
      await linkTopics(units)
      await Question.collection.insertMany(units.map((n) => cueCard(1000 + n)))
      await ForecastQuestion.collection.insertMany(
        units.flatMap((n) => [
          { forecastId: Q3, part: 2, questionId: id(1000 + n) },
          { forecastId: Q3, part: 3, questionId: id(2000 + n), parentId: id(1000 + n) }
        ])
      )
      await Attempt.collection.insertMany(
        units.flatMap((n) =>
          [1, 2, 3].flatMap((part) =>
            times(10, (user) => [
              attempt(user, TODAY, { part, ...content(n) }),
              attempt(user, TODAY, {
                part,
                ...content(n),
                mockTestId: id(100000 + n * 100 + part * 10 + user),
                order: 1
              })
            ]).flat()
          )
        )
      )
      await MockTest.collection.insertMany(units.map((n) => mockTest(n, 'full_test', 'COMPLETED')))
    }
    const countAll = async () => {
      const counts: number[] = []
      for (const [path, query] of CALLS) counts.push(await countReads(() => read(path, query)))
      return counts
    }

    await fill(6)
    const few = await countAll()
    await fill(60)

    expect(few).toEqual([2, 5, 5, 5, 2])
    expect(await countAll()).toEqual(few)
  })
})
