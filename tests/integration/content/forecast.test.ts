import { Types } from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { createApp } from '~/main/app'
import { FORECAST_LIMITS, FORECAST_STATUS, latestForecastYear } from '~/modules/content/forecast/forecast.constants'
import { Forecast } from '~/modules/content/forecast/forecast.model'
import { FILE_PURPOSE, FILE_STATUS, FILE_VISIBILITY } from '~/modules/file/file.constants'
import { File } from '~/modules/file/file.model'
import { buildPublicFileUrl } from '~/modules/file/file.util'
import { ForecastService } from '~/modules/content/forecast/forecast.service'
import { createForecastSchema, importForecastSchema } from '~/modules/content/forecast/forecast.validation'
import { ForecastQuestion } from '~/modules/content/forecast-question/forecast-question.model'
import { ForecastTopic } from '~/modules/content/forecast-topic/forecast-topic.model'
import { Question } from '~/modules/content/question/question.model'
import { Topic } from '~/modules/content/topic/topic.model'
import { addCueCard, addTheme, addTopic, createForecast as addForecast } from '../../support/content'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor, accessTokenForUser } from '../../support/tokens'

const createForecast = async (quarter: number, year: number, status?: string) =>
  String(
    (await Forecast.create({ name: `Q${quarter} ${year}`, slug: `q${quarter}-${year}`, quarter, year, status }))._id
  )

describe('forecast', () => {
  const forecasts = () => container.resolve(ForecastService)
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp({ readinessChecks: {} })
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)
  afterEach(() => vi.restoreAllMocks())

  describe('model', () => {
    it('[AC1] uses uppercase statuses and starts as DRAFT', async () => {
      const id = await createForecast(1, 2026)

      expect(Object.values(FORECAST_STATUS)).toEqual(['DRAFT', 'PUBLISHED', 'ARCHIVED'])
      expect((await Forecast.findById(id).lean())?.status).toBe('DRAFT')
      await expect(createForecast(2, 2026, 'published')).rejects.toThrow()
    })

    it('[AC1] POST /forecast creates a DRAFT named and slugged by its period, whatever status the body sends', async () => {
      const res = await request(app)
        .post('/api/v1/forecast')
        .set({ Authorization: `Bearer ${accessTokenFor(['FORECAST:CREATE'])}` })
        .send({ quarter: 2, year: 2026, status: FORECAST_STATUS.PUBLISHED })

      expect(res.status).toBe(201)
      expect(res.body.data).toMatchObject({
        status: FORECAST_STATUS.DRAFT,
        name: 'IELTS Speaking Forecast Q2 2026',
        slug: 'ielts-speaking-forecast-q2-2026'
      })
    })
  })

  describe('current forecast', () => {
    it('[AC2] is the PUBLISHED forecast with the latest year and quarter', async () => {
      await createForecast(3, 2025, FORECAST_STATUS.PUBLISHED)
      const latest = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      await createForecast(2, 2026, FORECAST_STATUS.DRAFT)
      await createForecast(3, 2026, FORECAST_STATUS.ARCHIVED)

      const current = await forecasts().getCurrentActiveForecast()

      expect(current.id).toBe(latest)
    })

    it('[AC2] answers 404 when no forecast is PUBLISHED', async () => {
      await createForecast(1, 2026, FORECAST_STATUS.DRAFT)
      await createForecast(2, 2026, FORECAST_STATUS.ARCHIVED)

      await expect(forecasts().getCurrentActiveForecast()).rejects.toMatchObject({ statusCode: 404 })
    })
  })

  describe('period status', () => {
    const read = (permissions: string[]) =>
      request(app)
        .get('/api/v1/forecast/period-status')
        .set({ Authorization: `Bearer ${accessTokenFor(permissions)}` })

    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-12-23T12:00:00+07:00'), toFake: ['Date'] })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('needs a token and FORECAST:LIST', async () => {
      expect((await request(app).get('/api/v1/forecast/period-status')).status).toBe(401)
      expect((await read(['TOPIC:LIST'])).status).toBe(403)
    })

    it('is missing when no forecast is published', async () => {
      await createForecast(3, 2026, FORECAST_STATUS.DRAFT)
      await createForecast(2, 2026, FORECAST_STATUS.ARCHIVED)

      const res = await read(['FORECAST:LIST'])

      expect(res.body.data).toEqual({ status: 'MISSING', current: { quarter: 3, year: 2026 }, published: null })
    })

    it('is outdated when the latest published forecast is from an older quarter', async () => {
      await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      await createForecast(2, 2026, FORECAST_STATUS.PUBLISHED)
      await createForecast(3, 2026, FORECAST_STATUS.DRAFT)

      expect((await read(['FORECAST:LIST'])).body.data).toEqual({
        status: 'OUTDATED',
        current: { quarter: 3, year: 2026 },
        published: { quarter: 2, year: 2026 }
      })
    })

    it('is current when this quarter, or a later one, is published', async () => {
      const current = await createForecast(3, 2026, FORECAST_STATUS.PUBLISHED)
      expect((await read(['FORECAST:LIST'])).body.data.status).toBe('CURRENT')

      await Forecast.updateOne({ _id: current }, { status: FORECAST_STATUS.ARCHIVED })
      await createForecast(1, 2027, FORECAST_STATUS.PUBLISHED)
      expect((await read(['FORECAST:LIST'])).body.data).toMatchObject({
        status: 'CURRENT',
        published: { quarter: 1, year: 2027 }
      })
    })
  })

  describe('content write permissions', () => {
    const bearer = (permissions: string[]) => ({ Authorization: `Bearer ${accessTokenFor(permissions)}` })
    const routes = (forecastId: string) => [
      { path: `/api/v1/forecast/${forecastId}/import-topics`, body: { topics: [String(new Types.ObjectId())] } },
      {
        path: '/api/v1/forecast-question/import',
        body: { forecastId, part: 2, questionIds: [String(new Types.ObjectId())] }
      }
    ]

    it('[AC3] answers 401 without a login', async () => {
      const forecastId = await createForecast(1, 2026)

      for (const { path, body } of routes(forecastId)) {
        expect((await request(app).post(path).send(body)).status).toBe(401)
      }
    })

    it('[AC3] answers 403 without FORECAST:UPDATE', async () => {
      const forecastId = await createForecast(1, 2026)

      for (const { path, body } of routes(forecastId)) {
        const res = await request(app)
          .post(path)
          .set(bearer(['FORECAST:CREATE']))
          .send(body)
        expect(res.status).toBe(403)
        expect(res.body.errorCode).toBe(ERROR_CODES.PERMISSION_DENIED.code)
      }
    })

    it('[AC3] accepts a caller with FORECAST:UPDATE', async () => {
      const forecastId = await createForecast(1, 2026)
      const topic = await Topic.create({ name: 'Music', slug: 'music' })
      const card = await Question.create({
        part: 2,
        content: 'Describe a song',
        normalizedContent: 'describe a song',
        category: 'OBJECT'
      })
      const bodies = [
        { path: `/api/v1/forecast/${forecastId}/import-topics`, body: { topics: [String(topic._id)] } },
        { path: '/api/v1/forecast-question/import', body: { forecastId, part: 2, questionIds: [String(card._id)] } }
      ]

      for (const { path, body } of bodies) {
        expect(
          (
            await request(app)
              .post(path)
              .set(bearer(['FORECAST:UPDATE']))
              .send(body)
          ).status
        ).toBe(200)
      }
    })
  })

  describe('learner reads', () => {
    it('[AC4] lists PUBLISHED forecasts only', async () => {
      const published = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      await createForecast(2, 2026, FORECAST_STATUS.DRAFT)
      await createForecast(3, 2026, FORECAST_STATUS.ARCHIVED)

      const res = await request(app).get('/api/v1/forecast')

      expect(res.status).toBe(200)
      expect(res.body.data.map((forecast: { id: string }) => forecast.id)).toEqual([published])
    })

    it('[AC4] answers 404 for a DRAFT forecast and still opens an ARCHIVED one by id', async () => {
      const draft = await createForecast(1, 2026, FORECAST_STATUS.DRAFT)
      const archived = await createForecast(2, 2026, FORECAST_STATUS.ARCHIVED)

      expect((await request(app).get(`/api/v1/forecast/${draft}`)).status).toBe(404)
      expect((await request(app).get(`/api/v1/forecast/${archived}`)).status).toBe(200)
    })
  })

  describe('admin list and draft reads', () => {
    const viewer = { Authorization: `Bearer ${accessTokenFor(['FORECAST:LIST'])}` }
    const learner = { Authorization: `Bearer ${accessTokenFor([])}` }

    it('[AC10] GET /forecast/all lists every status with it, filters by status, and needs FORECAST:LIST', async () => {
      const draft = await createForecast(1, 2026)
      await createForecast(2, 2026, FORECAST_STATUS.PUBLISHED)
      await createForecast(3, 2026, FORECAST_STATUS.ARCHIVED)

      const all = await request(app).get('/api/v1/forecast/all').set(viewer)
      const drafts = await request(app).get('/api/v1/forecast/all?status=DRAFT').set(viewer)

      expect(all.status).toBe(200)
      expect(all.body.data.map((forecast: { status: string }) => forecast.status).sort()).toEqual([
        'ARCHIVED',
        'DRAFT',
        'PUBLISHED'
      ])
      expect(drafts.body.data.map((forecast: { id: string }) => forecast.id)).toEqual([draft])
      expect((await request(app).get('/api/v1/forecast/all')).status).toBe(401)
      expect((await request(app).get('/api/v1/forecast/all').set(learner)).status).toBe(403)
    })

    it('[AC10] a DRAFT forecast and its topic and question links answer 404 to a learner and 200 with FORECAST:LIST', async () => {
      const forecastId = await createForecast(1, 2026)
      const topicLink = String((await ForecastTopic.create({ forecastId, topicId: new Types.ObjectId() }))._id)
      const card = await Question.create({
        part: 2,
        content: 'Describe a place',
        normalizedContent: 'describe a place',
        category: 'PLACE'
      })
      const questionLink = String(
        (await ForecastQuestion.create({ forecastId, questionId: card._id, part: 2, order: 1 }))._id
      )
      const paths = [
        `/api/v1/forecast/${forecastId}`,
        `/api/v1/forecast-topic?forecastId=${forecastId}`,
        `/api/v1/forecast-topic/${topicLink}`,
        `/api/v1/forecast-question?forecastId=${forecastId}`,
        `/api/v1/forecast-question/${questionLink}`
      ]

      for (const path of paths) {
        expect((await request(app).get(path)).status, path).toBe(404)
        expect((await request(app).get(path).set(learner)).status, path).toBe(404)
        expect((await request(app).get(path).set(viewer)).status, path).toBe(200)
      }

      await Forecast.updateOne({ _id: forecastId }, { status: FORECAST_STATUS.PUBLISHED })
      for (const path of paths) {
        expect((await request(app).get(path)).status, path).toBe(200)
      }
    })
  })

  describe('limits', () => {
    const text = (length: number) => 'a'.repeat(length)
    const fields = { name: 'Forecast', slug: 'forecast', quarter: 1, year: 2026 }

    it('[AC13] the model refuses a quarter, year, name, slug or description outside FORECAST_LIMITS', async () => {
      const invalid = [
        { quarter: FORECAST_LIMITS.QUARTER_MIN - 1 },
        { quarter: FORECAST_LIMITS.QUARTER_MAX + 1 },
        { year: FORECAST_LIMITS.YEAR_MIN - 1 },
        { year: latestForecastYear() + 1 },
        { slug: text(FORECAST_LIMITS.SLUG_MAX + 1) },
        { name: text(FORECAST_LIMITS.NAME_MAX + 1) },
        { description: text(FORECAST_LIMITS.DESCRIPTION_MAX + 1) }
      ]

      for (const change of invalid) {
        await expect(new Forecast({ ...fields, ...change }).validate()).rejects.toThrow()
      }
      await expect(
        new Forecast({
          ...fields,
          name: text(FORECAST_LIMITS.NAME_MAX),
          slug: text(FORECAST_LIMITS.SLUG_MAX),
          year: latestForecastYear(),
          description: text(FORECAST_LIMITS.DESCRIPTION_MAX)
        }).validate()
      ).resolves.toBeUndefined()
    })

    it('[AC13] the create schema uses the same quarter, year and description bounds as the model', () => {
      const body = { quarter: 1, year: 2026 }
      const parse = (change: object) => createForecastSchema.safeParse({ body: { ...body, ...change } }).success

      expect(parse({ quarter: FORECAST_LIMITS.QUARTER_MAX + 1 })).toBe(false)
      expect(parse({ year: FORECAST_LIMITS.YEAR_MIN - 1 })).toBe(false)
      expect(parse({ year: latestForecastYear() + 1 })).toBe(false)
      expect(parse({ year: latestForecastYear() })).toBe(true)
      expect(parse({ description: text(FORECAST_LIMITS.DESCRIPTION_MAX + 1) })).toBe(false)
      expect(parse({ description: text(FORECAST_LIMITS.DESCRIPTION_MAX) })).toBe(true)
    })

    it('[AC13] the import refuses more topics, questions, cue cards or Part 3 than FORECAST_LIMITS', () => {
      const topic = (questions: number) => ({
        topicName: 'Music',
        questions: Array.from({ length: questions }, (_, i) => `Q${i}?`)
      })
      const cueCard = (part3: number) => ({
        cueCard: 'Describe a song',
        category: 'OBJECT',
        part3Questions: Array.from({ length: part3 }, (_, i) => `Why ${i}?`)
      })
      const parse = (change: object) =>
        importForecastSchema.safeParse({ body: { quarter: 1, year: 2026, ...change } }).success

      expect(parse({ year: latestForecastYear() + 1 })).toBe(false)
      expect(parse({ part1: Array.from({ length: FORECAST_LIMITS.TOPICS_MAX + 1 }, () => topic(1)) })).toBe(false)
      expect(parse({ part1: [topic(FORECAST_LIMITS.QUESTIONS_PER_TOPIC_MAX + 1)] })).toBe(false)
      expect(parse({ part23: Array.from({ length: FORECAST_LIMITS.CUE_CARDS_MAX + 1 }, () => cueCard(1)) })).toBe(false)
      expect(parse({ part23: [cueCard(FORECAST_LIMITS.PART3_PER_CUE_CARD_MAX + 1)] })).toBe(false)
      expect(
        parse({
          part1: [topic(FORECAST_LIMITS.QUESTIONS_PER_TOPIC_MAX)],
          part23: [cueCard(FORECAST_LIMITS.PART3_PER_CUE_CARD_MAX)]
        })
      ).toBe(true)
    })
  })

  describe('import', () => {
    const asImporter = { Authorization: `Bearer ${accessTokenFor(['FORECAST:CREATE'])}` }
    const importFile = (body: object) => request(app).post('/api/v1/forecast/import').set(asImporter).send(body)
    const file = {
      quarter: 1,
      year: 2026,
      part1: [
        { topicName: 'Music', questions: ['Do you like music?', 'Can you sing?'] },
        { topicName: 'Travel', questions: ['Do you like travelling?'] }
      ],
      part23: [
        {
          cueCard: 'Describe a place you visited',
          category: 'PLACE',
          bullets: ['where it is'],
          part3Questions: ['Why do people travel?', 'Is tourism good?']
        }
      ]
    }
    const linksOf = async (forecastId: string) => {
      const topics = await ForecastTopic.find({ forecastId }).lean()
      const questions = await ForecastQuestion.find({ forecastId }).lean()
      return { topics, questions }
    }

    it('[AC5] creates the forecast as DRAFT with its bank entries and links in file order', async () => {
      const res = await importFile(file)

      expect(res.status).toBe(201)
      const forecastId = res.body.data.id
      expect(await Forecast.findById(forecastId).lean()).toMatchObject({ status: 'DRAFT', quarter: 1, year: 2026 })
      expect(await Topic.countDocuments()).toBe(2)
      expect(await Question.countDocuments()).toBe(6)

      const { topics, questions } = await linksOf(forecastId)
      const music = await Topic.findOne({ slug: 'music' }).lean()
      const musicLink = topics.find((link) => String(link.topicId) === String(music?._id))
      expect(topics).toHaveLength(2)
      expect(musicLink?.order).toBe(1)
      expect(questions).toHaveLength(6)
      const sing = await Question.findOne({ content: 'Can you sing?' }).lean()
      expect(questions.find((link) => String(link.questionId) === String(sing?._id))).toMatchObject({
        part: 1,
        order: 2,
        forecastTopicId: musicLink?._id
      })
    })

    it('[AC9] stores the cue card on each Part 3 link', async () => {
      const forecastId = (
        await importFile({
          ...file,
          part23: [
            file.part23[0],
            { cueCard: 'Describe a person', category: 'PERSON', part3Questions: ['Who do you admire?'] }
          ]
        })
      ).body.data.id
      const part3Links = await ForecastQuestion.find({ forecastId, part: 3 }).lean()

      expect(part3Links).toHaveLength(3)
      for (const link of part3Links) {
        const question = await Question.findById(link.questionId).lean()
        expect(String(link.parentId)).toBe(String((question as { parentId?: unknown })?.parentId))
      }
    })

    it('[AC5] reuses bank entries that already exist instead of creating copies', async () => {
      const music = await Topic.create({ name: 'Music', slug: 'music' })
      const existing = await Question.create({
        part: 1,
        topicId: music._id,
        content: 'Do you like music?',
        normalizedContent: 'do you like music?'
      })

      await importFile({ ...file, part1: [{ topicName: 'music', questions: ['  DO you like music? '] }], part23: [] })

      expect(await Topic.countDocuments()).toBe(1)
      expect(await Question.countDocuments()).toBe(1)
      expect(await ForecastQuestion.findOne({ questionId: existing._id }).lean()).not.toBeNull()
    })

    it('[learning-path AC28, AC29] gives a difficulty to new topics and cue cards only, and never shows it to a learner', async () => {
      const harder = (difficulty: string) => ({
        ...file,
        part1: [{ ...file.part1[0], difficulty }, file.part1[1]],
        part23: [{ ...file.part23[0], difficulty }]
      })
      const forecastId = (await importFile(harder('HARD'))).body.data.id
      await importFile(harder('EASY'))

      const topics = await Topic.find().sort({ slug: 1 }).lean<{ difficulty: string }[]>()
      expect(topics.map((topic) => topic.difficulty)).toEqual(['HARD', 'MEDIUM'])
      expect(await Question.findOne({ part: 2 }).lean()).toMatchObject({ difficulty: 'HARD' })
      expect(await Question.findOne({ part: 1 }).lean()).not.toHaveProperty('difficulty')
      expect((await importFile(harder('NOPE'))).status).toBe(422)

      await Forecast.updateOne({ _id: forecastId }, { status: FORECAST_STATUS.PUBLISHED })
      for (const path of [`topic?forecastId=${forecastId}`, `question?forecastId=${forecastId}&part=2`]) {
        const res = await request(app).get(`/api/v1/forecast-${path}`)
        expect([path, res.status, res.body.data?.length > 0]).toEqual([path, 200, true])
        expect(JSON.stringify(res.body)).not.toContain('difficulty')
      }
    })

    it('[learning-path-v2 AC2] gives a theme by its slug to new topics and cue cards, and refuses an unknown one', async () => {
      const [travel, arts] = [await addTheme('travel'), await addTheme('arts')]
      const themed = (part1: string, card: string) => ({
        ...file,
        part1: [{ ...file.part1[0], theme: part1 }, file.part1[1]],
        part23: [{ ...file.part23[0], theme: card }]
      })

      const refused = await importFile(themed('arts', 'nope'))
      expect([refused.status, refused.body.message]).toEqual([422, expect.stringContaining('nope')])
      expect([await Forecast.countDocuments(), await Topic.countDocuments()]).toEqual([0, 0])

      expect((await importFile(themed('arts', 'travel'))).status).toBe(201)
      await importFile(themed('travel', 'arts'))
      const topics = await Topic.find().sort({ slug: 1 }).lean()
      expect(topics.map((topic) => topic.themeId && String(topic.themeId))).toEqual([arts.id, null])
      const card = await Question.findOne({ part: 2 }).lean<{ themeId: unknown }>()
      expect(String(card?.themeId)).toBe(travel.id)
    })

    it('[AC5] a second import only adds: every link stays, new ones come after them, and the bank is not edited', async () => {
      const forecastId = (await importFile(file)).body.data.id
      const before = await linksOf(forecastId)
      const kept = before.questions.find((link) => link.part === 2)

      const res = await importFile({
        ...file,
        part1: [
          { topicName: 'Travel', questions: ['Do you like travelling?', 'Where would you go?'] },
          { topicName: 'Weather', questions: ['Do you like rainy days?'] }
        ],
        part23: [{ ...file.part23[0], bullets: ['changed'], part3Questions: ['Is tourism always good?'] }]
      })

      expect(res.body.data.id).toBe(forecastId)
      const after = await linksOf(forecastId)
      const ids = (links: { _id: unknown }[]) => links.map((link) => String(link._id))
      expect(ids(after.topics)).toEqual(expect.arrayContaining(ids(before.topics)))
      expect(ids(after.questions)).toEqual(expect.arrayContaining(ids(before.questions)))
      expect(after.topics).toHaveLength(before.topics.length + 1)
      const added = await Question.findOne({ content: 'Is tourism always good?' }).lean()
      const lastPart3 = Math.max(...before.questions.filter((link) => link.part === 3).map((link) => link.order))
      expect(after.questions.find((link) => String(link.questionId) === String(added?._id))?.order).toBe(lastPart3 + 1)
      expect((await Question.findById(kept?.questionId).lean())?.bulletPoints).toEqual(['where it is'])
    })

    it('[AC5] imports a file with more questions than one read may return, twice', async () => {
      const numbered = (count: number, text: string) => Array.from({ length: count }, (_, index) => `${text} ${index}?`)
      const part1 = numbered(30, 'Topic').map((topicName) => ({ topicName, questions: numbered(20, topicName) }))

      const first = await importFile({ ...file, part1 })
      expect(first.status).toBe(201)
      const before = await linksOf(first.body.data.id)
      expect(before.questions).toHaveLength(600 + 1 + 2)

      await importFile({ ...file, part1 })
      expect(await linksOf(first.body.data.id)).toEqual(before)
    })

    it('[AC5] a second import of the same file changes nothing', async () => {
      const forecastId = (await importFile(file)).body.data.id
      const before = await linksOf(forecastId)

      await importFile(file)

      expect(await linksOf(forecastId)).toEqual(before)
    })

    it('[AC5] fills the existing forecast of the same quarter and keeps its status', async () => {
      for (const status of [FORECAST_STATUS.DRAFT, FORECAST_STATUS.PUBLISHED, FORECAST_STATUS.ARCHIVED]) {
        await resetMongo()
        const existing = await createForecast(1, 2026, status)

        const res = await importFile(file)

        expect(res.body.data.id).toBe(existing)
        expect(await Forecast.countDocuments()).toBe(1)
        expect((await Forecast.findById(existing).lean())?.status).toBe(status)
      }
    })

    it('[AC5] refuses an empty body, a topic or cue card without questions, and duplicates, and writes nothing', async () => {
      const card = { cueCard: 'Describe a place', category: 'PLACE', part3Questions: ['Why do people travel?'] }
      const cases: [object, string][] = [
        [{ part1: [], part23: [] }, 'body'],
        [{ part1: [{ topicName: 'Music', questions: [] }] }, 'part1.0.questions'],
        [{ part23: [{ ...card, part3Questions: [] }] }, 'part23.0.part3Questions'],
        [
          {
            part1: [
              { topicName: 'Music', questions: ['A?'] },
              { topicName: ' music ', questions: ['B?'] }
            ]
          },
          'part1.1.topicName'
        ],
        [{ part1: [{ topicName: 'Music', questions: ['Do you sing?', 'do  YOU sing?'] }] }, 'part1.0.questions.1'],
        [{ part23: [card, { ...card, cueCard: 'describe a PLACE' }] }, 'part23.1.cueCard'],
        [{ part23: [{ ...card, part3Questions: ['Why?', 'why?'] }] }, 'part23.0.part3Questions.1']
      ]

      for (const [body, field] of cases) {
        const res = await importFile({ quarter: 1, year: 2026, ...body })
        expect(res.status).toBe(422)
        expect(JSON.stringify(res.body)).toContain(field === 'body' ? 'topic or cue card' : `"${field}"`)
      }
      expect(await Forecast.countDocuments()).toBe(0)
      expect(await Topic.countDocuments()).toBe(0)
      expect(await Question.countDocuments()).toBe(0)
    })

    it('[AC5] accepts the same question text in two topics or under two cue cards', async () => {
      const res = await importFile({
        quarter: 1,
        year: 2026,
        part1: [
          { topicName: 'Music', questions: ['Do you like it?'] },
          { topicName: 'Travel', questions: ['Do you like it?'] }
        ],
        part23: [
          { cueCard: 'Describe a place', category: 'PLACE', part3Questions: ['Why?'] },
          { cueCard: 'Describe a person', category: 'PERSON', part3Questions: ['Why?'] }
        ]
      })

      expect(res.status).toBe(201)
      expect(await Question.countDocuments()).toBe(6)
    })

    it('[AC5] changes nothing when a write fails halfway', async () => {
      const forecastId = (await importFile(file)).body.data.id
      const before = await linksOf(forecastId)
      const questionCount = await Question.countDocuments()
      vi.spyOn(ForecastQuestion, 'bulkWrite').mockRejectedValueOnce(new Error('write failed'))

      const res = await importFile({ ...file, part1: [{ topicName: 'Sport', questions: ['Do you play sport?'] }] })

      expect(res.status).toBe(500)
      const after = await linksOf(forecastId)
      expect(after.topics.map((link) => link._id)).toEqual(before.topics.map((link) => link._id))
      expect(after.questions.map((link) => link._id)).toEqual(before.questions.map((link) => link._id))
      expect(await Question.countDocuments()).toBe(questionCount)
      expect(await Topic.countDocuments({ slug: 'sport' })).toBe(0)
    })
  })

  describe('thumbnail', () => {
    const createImage = async (
      storageKey: string,
      visibility: string = FILE_VISIBILITY.PUBLIC,
      extra: { ownerId?: string; purpose?: string } = {}
    ) =>
      String(
        (
          await File.create({
            purpose: FILE_PURPOSE.FORECAST_THUMBNAIL,
            visibility,
            status: FILE_STATUS.READY,
            storageKey,
            originalName: 'cover.png',
            mimeType: 'image/png',
            sizeBytes: 1024,
            ...extra
          })
        )._id
      )

    it('[AC6] the list and the details give the public URL of the thumbnail', async () => {
      const thumbnailId = await createImage('forecast/cover.png')
      const id = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      await Forecast.updateOne({ _id: id }, { thumbnailId })
      await createForecast(2, 2026, FORECAST_STATUS.PUBLISHED)

      const list = await request(app).get('/api/v1/forecast')
      const details = await request(app).get(`/api/v1/forecast/${id}`)

      const url = buildPublicFileUrl('forecast/cover.png')
      const thumbnails = Object.fromEntries(
        list.body.data.map((forecast: { id: string; thumbnail: string | null }) => [forecast.id, forecast.thumbnail])
      )
      expect(thumbnails[id]).toBe(url)
      expect(Object.values(thumbnails)).toContain(null)
      expect(details.body.data.thumbnail).toBe(url)
    })

    it('[AC6] gives null when the thumbnail is missing or not public', async () => {
      const privateImage = await createImage('forecast/private.png', FILE_VISIBILITY.PRIVATE)
      const id = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      await Forecast.updateOne({ _id: id }, { thumbnailId: privateImage })

      expect((await request(app).get(`/api/v1/forecast/${id}`)).body.data.thumbnail).toBeNull()
    })

    describe('on create', () => {
      const adminId = '64b0000000000000000000aa'
      const asAdmin = { Authorization: `Bearer ${accessTokenForUser(adminId, ['FORECAST:CREATE'])}` }
      const create = (thumbnailId: string) =>
        request(app).post('/api/v1/forecast').set(asAdmin).send({ quarter: 1, year: 2026, thumbnailId })

      it('[AC6] claims a thumbnail the caller uploaded for a forecast and answers its URL', async () => {
        const thumbnailId = await createImage('forecast/mine.png', FILE_VISIBILITY.PUBLIC, { ownerId: adminId })

        const res = await create(thumbnailId)

        expect(res.status).toBe(201)
        expect(res.body.data.thumbnail).toBe(buildPublicFileUrl('forecast/mine.png'))
        expect((await File.findById(thumbnailId).lean())?.claimedAt).not.toBeNull()
      })

      it('[AC6] refuses a thumbnail of another user or of another purpose, and creates nothing', async () => {
        const othersImage = await createImage('forecast/other.png', FILE_VISIBILITY.PUBLIC, {
          ownerId: '64b0000000000000000000bb'
        })
        const avatar = await createImage('avatars/me.png', FILE_VISIBILITY.PUBLIC, {
          ownerId: adminId,
          purpose: FILE_PURPOSE.AVATAR
        })

        expect((await create(othersImage)).status).toBe(404)
        expect((await create(avatar)).status).toBe(422)
        expect(await Forecast.countDocuments()).toBe(0)
      })
    })
  })

  describe('lifecycle', () => {
    const adminId = '64b0000000000000000000cc'
    const admin = (permissions: string[]) => ({
      Authorization: `Bearer ${accessTokenForUser(adminId, permissions)}`
    })
    const editor = admin(['FORECAST:UPDATE'])
    const remover = admin(['FORECAST:DELETE'])
    const put = (path: string, body: object, auth = editor) =>
      request(app).put(`/api/v1/forecast${path}`).set(auth).send(body)
    const remove = (id: string, auth = remover) => request(app).delete(`/api/v1/forecast/${id}`).set(auth)
    const image = async (storageKey: string) =>
      String(
        (
          await File.create({
            purpose: FILE_PURPOSE.FORECAST_THUMBNAIL,
            visibility: FILE_VISIBILITY.PUBLIC,
            status: FILE_STATUS.READY,
            storageKey,
            originalName: 'cover.png',
            mimeType: 'image/png',
            sizeBytes: 1024,
            ownerId: adminId
          })
        )._id
      )
    const addQuestionLink = (forecastId: string) =>
      ForecastQuestion.create({ forecastId, questionId: new Types.ObjectId(), part: 2, order: 1 })

    it('[AC8] moves a forecast to a free quarter with a new slug, keeps the slug on a rename, and answers 409 for a taken quarter', async () => {
      const id = await createForecast(1, 2026)
      await createForecast(2, 2026)

      const renamed = await put(`/${id}`, { name: 'Spring forecast' })
      const moved = await put(`/${id}`, { quarter: 3, year: 2026 })
      const taken = await put(`/${id}`, { quarter: 2 })

      expect(renamed.body.data).toMatchObject({ name: 'Spring forecast', slug: 'q1-2026' })
      expect(moved.body.data).toMatchObject({ quarter: 3, year: 2026, slug: 'ielts-speaking-forecast-q3-2026' })
      expect(taken.status).toBe(409)
      expect(await Forecast.findById(id).lean()).toMatchObject({ quarter: 3, name: 'Spring forecast' })
    })

    it('[AC8] updates name, description and thumbnail without touching the slug, and marks the old image deleted', async () => {
      const id = await createForecast(1, 2026)
      const first = await image('forecast/first.png')
      const second = await image('forecast/second.png')

      await put(`/${id}`, { thumbnailId: first })
      const res = await put(`/${id}`, {
        name: 'Spring forecast',
        description: 'Topics for January to April',
        thumbnailId: second
      })

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({
        name: 'Spring forecast',
        slug: 'q1-2026',
        quarter: 1,
        year: 2026,
        description: 'Topics for January to April',
        thumbnail: buildPublicFileUrl('forecast/second.png')
      })
      expect((await File.findById(first).lean())?.status).toBe(FILE_STATUS.DELETED)
      expect((await File.findById(second).lean())?.claimedAt).not.toBeNull()
    })

    it("[AC8] removes the thumbnail with null and refuses an image that is not the caller's", async () => {
      const id = await createForecast(1, 2026)
      const own = await image('forecast/own.png')
      await put(`/${id}`, { thumbnailId: own })

      const cleared = await put(`/${id}`, { thumbnailId: null })
      const foreign = await File.create({
        purpose: FILE_PURPOSE.FORECAST_THUMBNAIL,
        visibility: FILE_VISIBILITY.PUBLIC,
        status: FILE_STATUS.READY,
        storageKey: 'forecast/foreign.png',
        originalName: 'cover.png',
        mimeType: 'image/png',
        sizeBytes: 1024,
        ownerId: new Types.ObjectId()
      })

      expect(cleared.body.data.thumbnail).toBeNull()
      expect((await File.findById(own).lean())?.status).toBe(FILE_STATUS.DELETED)
      expect((await put(`/${id}`, { thumbnailId: String(foreign._id) })).status).toBe(404)
    })

    it('[AC8] moves DRAFT to PUBLISHED to ARCHIVED and back to PUBLISHED, and refuses the other changes', async () => {
      const id = await createForecast(1, 2026)
      await addQuestionLink(id)
      const status = (value: string) => put(`/${id}/status`, { status: value })

      expect((await status('ARCHIVED')).status).toBe(400)
      expect((await status('PUBLISHED')).body.data.id).toBe(id)
      expect((await status('DRAFT')).status).toBe(400)
      expect((await status('ARCHIVED')).status).toBe(200)
      expect((await status('PUBLISHED')).status).toBe(200)
      expect((await Forecast.findById(id).lean())?.status).toBe('PUBLISHED')
    })

    it('[AC8] refuses to publish a forecast without questions', async () => {
      const id = await createForecast(1, 2026)

      const res = await put(`/${id}/status`, { status: 'PUBLISHED' })

      expect(res.status).toBe(400)
      expect((await Forecast.findById(id).lean())?.status).toBe('DRAFT')
    })

    it('[AC8] deletes a DRAFT with its links and image, and refuses to delete any other status', async () => {
      const draft = await createForecast(1, 2026)
      const cover = await image('forecast/cover.png')
      await put(`/${draft}`, { thumbnailId: cover })
      await ForecastTopic.create({ forecastId: draft, topicId: new Types.ObjectId() })
      await addQuestionLink(draft)
      const published = await createForecast(2, 2026, FORECAST_STATUS.PUBLISHED)
      const archived = await createForecast(3, 2026, FORECAST_STATUS.ARCHIVED)

      expect((await remove(draft)).status).toBe(200)
      expect(await Forecast.findById(draft)).toBeNull()
      expect(await ForecastTopic.countDocuments({ forecastId: draft })).toBe(0)
      expect(await ForecastQuestion.countDocuments({ forecastId: draft })).toBe(0)
      expect((await File.findById(cover).lean())?.status).toBe(FILE_STATUS.DELETED)
      expect((await remove(published)).status).toBe(400)
      expect((await remove(archived)).status).toBe(400)
      expect(await Forecast.countDocuments()).toBe(2)
    })

    it('[AC8] answers 404 for an unknown id, 401 without login and 403 without the permission', async () => {
      const id = await createForecast(1, 2026)
      const unknown = String(new Types.ObjectId())

      expect((await put(`/${unknown}`, { name: 'X' })).status).toBe(404)
      expect((await put(`/${unknown}/status`, { status: 'PUBLISHED' })).status).toBe(404)
      expect((await remove(unknown)).status).toBe(404)
      expect((await request(app).put(`/api/v1/forecast/${id}`).send({ name: 'X' })).status).toBe(401)
      expect((await put(`/${id}`, { name: 'X' }, remover)).status).toBe(403)
      expect((await put(`/${id}/status`, { status: 'PUBLISHED' }, remover)).status).toBe(403)
      expect((await remove(id, editor)).status).toBe(403)
    })
  })

  describe('add by id', () => {
    const editor = { Authorization: `Bearer ${accessTokenFor(['FORECAST:UPDATE'])}` }
    const addTopics = (forecastId: string, topics: string[]) =>
      request(app).post(`/api/v1/forecast/${forecastId}/import-topics`).set(editor).send({ topics })
    const addQuestions = (body: Record<string, unknown>) =>
      request(app).post('/api/v1/forecast-question/import').set(editor).send(body)
    const bankTopic = async (name: string) => String((await Topic.create({ name, slug: name.toLowerCase() }))._id)
    const bankQuestion = async (part: number, content: string, extra: Record<string, unknown> = {}) =>
      String(
        (
          await Question.create({
            part,
            content,
            normalizedContent: content.toLowerCase(),
            ...(part === 2 ? { category: 'PLACE' } : {}),
            ...extra
          })
        )._id
      )
    const orders = async (filter: Record<string, unknown>) =>
      (await ForecastQuestion.find(filter).sort({ order: 1 }).lean()).map((link) => [
        String(link.questionId),
        link.order
      ])

    it('[AC11] adds topics after the ones already linked, keeps them, and answers 409 for one already in the forecast', async () => {
      const forecastId = await createForecast(1, 2026)
      const [music, travel, food] = [await bankTopic('Music'), await bankTopic('Travel'), await bankTopic('Food')]

      await addTopics(forecastId, [music])
      const added = await addTopics(forecastId, [travel, food])
      const again = await addTopics(forecastId, [food])

      expect(added.status).toBe(200)
      expect(again.status).toBe(409)
      expect(
        (await ForecastTopic.find({ forecastId }).sort({ order: 1 }).lean()).map((link) => [
          String(link.topicId),
          link.order
        ])
      ).toEqual([
        [music, 1],
        [travel, 2],
        [food, 3]
      ])
    })

    it('[AC11] rejects an empty or repeated list with 422, an unknown topic or forecast with 404, and too many topics with 400', async () => {
      const forecastId = await createForecast(1, 2026)
      const music = await bankTopic('Music')
      const many = await Topic.insertMany(
        Array.from({ length: FORECAST_LIMITS.TOPICS_MAX }, (_, index) => ({ name: `T${index}`, slug: `t${index}` }))
      )

      const empty = await addTopics(forecastId, [])
      const repeated = await addTopics(forecastId, [music, music])
      const unknown = await addTopics(forecastId, [String(new Types.ObjectId())])
      const noForecast = await addTopics(String(new Types.ObjectId()), [music])
      await addTopics(forecastId, [music])
      const tooMany = await addTopics(
        forecastId,
        many.map((topic) => String(topic._id))
      )

      expect([empty.status, repeated.status, unknown.status, noForecast.status, tooMany.status]).toEqual([
        422, 422, 404, 404, 400
      ])
      expect(await ForecastTopic.countDocuments({ forecastId })).toBe(1)
    })

    it('[AC11] adds Part 1 questions after the ones of the same topic and needs a topic of this forecast that the questions belong to', async () => {
      const forecastId = await createForecast(1, 2026)
      const otherForecast = await createForecast(2, 2026)
      const topicId = new Types.ObjectId()
      const topicLink = String((await ForecastTopic.create({ forecastId, topicId, order: 1 }))._id)
      const foreignLink = String(
        (await ForecastTopic.create({ forecastId: otherForecast, topicId: new Types.ObjectId(), order: 1 }))._id
      )
      const [first, second] = [
        await bankQuestion(1, 'Do you sing?', { topicId }),
        await bankQuestion(1, 'Do you dance?', { topicId })
      ]
      const otherTopicQuestion = await bankQuestion(1, 'Do you cook?', { topicId: new Types.ObjectId() })

      await addQuestions({ forecastId, part: 1, forecastTopicId: topicLink, questionIds: [first] })
      const added = await addQuestions({ forecastId, part: 1, forecastTopicId: topicLink, questionIds: [second] })
      const foreign = await addQuestions({
        forecastId,
        part: 1,
        forecastTopicId: foreignLink,
        questionIds: [await bankQuestion(1, 'Do you read?', { topicId: new Types.ObjectId() })]
      })

      const wrongTopic = await addQuestions({
        forecastId,
        part: 1,
        forecastTopicId: topicLink,
        questionIds: [otherTopicQuestion]
      })

      expect(added.status).toBe(200)
      expect(foreign.status).toBe(404)
      expect(wrongTopic.status).toBe(400)
      expect(await orders({ forecastId, part: 1 })).toEqual([
        [first, 1],
        [second, 2]
      ])
    })

    it('[AC11] adds Part 3 questions under a linked cue card, numbered per card, and refuses a card not in the forecast', async () => {
      const forecastId = await createForecast(1, 2026)
      const [place, person] = [await bankQuestion(2, 'Describe a place'), await bankQuestion(2, 'Describe a person')]
      const placeFollow = await bankQuestion(3, 'Why travel?', { parentId: place })
      const personFollows = [
        await bankQuestion(3, 'Who do you admire?', { parentId: person }),
        await bankQuestion(3, 'Why admire people?', { parentId: person })
      ]
      const orphan = await bankQuestion(3, 'Is it big?', { parentId: await bankQuestion(2, 'Describe a house') })

      await addQuestions({ forecastId, part: 2, questionIds: [place, person] })
      const added = await addQuestions({ forecastId, part: 3, questionIds: [placeFollow, ...personFollows] })
      const notLinked = await addQuestions({ forecastId, part: 3, questionIds: [orphan] })

      expect(added.status).toBe(200)
      expect(notLinked.status).toBe(400)
      expect(await orders({ forecastId, part: 2 })).toEqual([
        [place, 1],
        [person, 2]
      ])
      expect(await orders({ forecastId, part: 3, parentId: person })).toEqual([
        [personFollows[0], 1],
        [personFollows[1], 2]
      ])
      expect(await orders({ forecastId, part: 3, parentId: place })).toEqual([[placeFollow, 1]])
    })

    it('[AC11] answers 422 for a Part 1 question without forecastTopicId', async () => {
      const forecastId = await createForecast(1, 2026)
      const question = await bankQuestion(1, 'Do you sing?', { topicId: new Types.ObjectId() })

      const res = await addQuestions({ forecastId, part: 1, questionIds: [question] })

      expect(res.status).toBe(422)
      expect(JSON.stringify(res.body)).toContain('forecastTopicId')
      expect(await ForecastQuestion.countDocuments({ forecastId })).toBe(0)
    })

    it('[AC11] answers 409 for a question already in the forecast, 422 for a repeated id, 400 past the limit, and adds nothing', async () => {
      const forecastId = await createForecast(1, 2026)
      const card = await bankQuestion(2, 'Describe a place')
      const follows = await Promise.all(
        Array.from({ length: FORECAST_LIMITS.PART3_PER_CUE_CARD_MAX + 1 }, (_, index) =>
          bankQuestion(3, `Follow ${index}?`, { parentId: card })
        )
      )
      await addQuestions({ forecastId, part: 2, questionIds: [card] })

      const linked = await addQuestions({ forecastId, part: 2, questionIds: [card] })
      const repeated = await addQuestions({ forecastId, part: 3, questionIds: [follows[0], follows[0]] })
      const tooMany = await addQuestions({ forecastId, part: 3, questionIds: follows })

      expect([linked.status, repeated.status, tooMany.status]).toEqual([409, 422, 400])
      expect(await ForecastQuestion.countDocuments({ forecastId })).toBe(1)
    })
  })

  describe('[forecast-links] remove from a forecast', () => {
    const editor = { Authorization: `Bearer ${accessTokenFor(['FORECAST:UPDATE'])}` }
    const remove = (path: string, headers = editor) =>
      request(app).delete(`/api/v1/forecast-question/${path}`).set(headers)
    const topicLinkOf = async (topicId: string) => String((await ForecastTopic.findOne({ topicId }).lean())!._id)

    it('takes a topic out with its Part 1 questions, and keeps the bank and the other forecasts', async () => {
      const { id: forecastId } = await addForecast({ quarter: 1 })
      const { id: other } = await addForecast({ quarter: 2 })
      const topic = await addTopic(forecastId, { questions: 3 })
      const stays = await addTopic(forecastId, { questions: 1 })
      const otherLink = await ForecastTopic.create({ forecastId: other, topicId: topic.id })
      await ForecastQuestion.create({
        forecastId: other,
        questionId: topic.questions[0].questionId,
        part: 1,
        forecastTopicId: otherLink._id
      })
      const link = String((await ForecastTopic.findOne({ forecastId, topicId: topic.id }).lean())!._id)

      const res = await remove(`topic-links/${link}`)

      expect([res.status, res.body.data]).toEqual([200, { removedQuestions: 3 }])
      expect((await ForecastTopic.find({ forecastId }).lean()).map((item) => String(item.topicId))).toEqual([stays.id])
      expect(await ForecastQuestion.countDocuments({ forecastId })).toBe(1)
      expect(await ForecastQuestion.countDocuments({ forecastId: other })).toBe(1)
      expect(await Question.countDocuments({ topicId: topic.id })).toBe(3)
    })

    it('takes a cue card out with its Part 3 questions, and a single question alone', async () => {
      const { id: forecastId } = await addForecast({ status: FORECAST_STATUS.DRAFT })
      const card = await addCueCard(forecastId, { part3: 2 })
      const other = await addCueCard(forecastId, { part3: 2 })

      const removedCard = await remove(card.linkId)
      const removedQuestion = await remove(other.questions[0].linkId)

      expect(removedCard.body.data).toEqual({ removedQuestions: 3 })
      expect(removedQuestion.body.data).toEqual({ removedQuestions: 1 })
      const left = (await ForecastQuestion.find({ forecastId }).lean()).map((link) => String(link._id))
      expect(left.sort()).toEqual([other.linkId, other.questions[1].linkId].sort())
      expect(await Question.countDocuments()).toBe(6)
    })

    it('never empties a published forecast, and empties a draft', async () => {
      const { id: published } = await addForecast({ quarter: 1 })
      const { id: draft } = await addForecast({ quarter: 2, status: FORECAST_STATUS.DRAFT })
      const [kept, removed] = [await addTopic(published), await addTopic(draft)]

      const refused = await remove(`topic-links/${await topicLinkOf(kept.id)}`)
      const accepted = await remove(`topic-links/${await topicLinkOf(removed.id)}`)

      expect([refused.status, accepted.status]).toEqual([400, 200])
      expect(await ForecastQuestion.countDocuments({ forecastId: published })).toBe(3)
      expect(await ForecastTopic.countDocuments({ forecastId: published })).toBe(1)
      expect(await ForecastTopic.countDocuments({ forecastId: draft })).toBe(0)
    })

    it('answers 401 without a login, 403 without FORECAST:UPDATE and 404 for a link that is not there', async () => {
      const missing = String(new Types.ObjectId())
      for (const path of [`topic-links/${missing}`, missing]) {
        const guest = await request(app).delete(`/api/v1/forecast-question/${path}`)
        const reader = await remove(path, { Authorization: `Bearer ${accessTokenFor(['FORECAST:LIST'])}` })
        const unknown = await remove(path)
        expect([path, guest.status, reader.status, unknown.status]).toEqual([path, 401, 403, 404])
      }
    })
  })

  describe('admin view of the content', () => {
    const admin = { Authorization: `Bearer ${accessTokenFor(['FORECAST:LIST'])}` }
    const read = async (path: string, headers: Record<string, string> = admin) =>
      (await request(app).get(`/api/v1/${path}`).set(headers)).body.data

    it('counts topics and cue cards, and the ones without a question', async () => {
      const { id } = await addForecast({ quarter: 1 })
      const { id: empty } = await addForecast({ quarter: 2, status: FORECAST_STATUS.DRAFT })
      await addTopic(id, { questions: 2 })
      await addTopic(id, { questions: 0 })
      await addCueCard(id, { part3: 1 })
      await addCueCard(id, { part3: 0 })
      await addCueCard(id, { part3: 0 })
      const content = { topics: 2, cueCards: 3, emptyTopics: 1, emptyCueCards: 2 }

      const list = await read('forecast/all')

      expect(list.find((item: { id: string }) => item.id === id).content).toEqual(content)
      expect(list.find((item: { id: string }) => item.id === empty).content).toEqual({
        topics: 0,
        cueCards: 0,
        emptyTopics: 0,
        emptyCueCards: 0
      })
      expect((await read(`forecast/${id}`)).content).toEqual(content)
      expect(await read(`forecast/${id}`, {})).not.toHaveProperty('content')
    })

    it('shows and filters the difficulty for an admin only', async () => {
      const { id } = await addForecast()
      const easy = await addTopic(id, { questions: 2, difficulty: 'EASY' })
      const old = await addTopic(id, { questions: 1, difficulty: null })
      const hard = await addCueCard(id, { part3: 1, difficulty: 'HARD' })
      await addCueCard(id, { part3: 1, difficulty: 'EASY' })
      const topics = `forecast-topic?forecastId=${id}`
      const cards = `forecast-question?forecastId=${id}&part=2`

      expect(await read(`${topics}&difficulty=EASY`)).toMatchObject([
        { name: easy.name, difficulty: 'EASY', questionCount: 2 }
      ])
      expect(await read(`${topics}&difficulty=MEDIUM`)).toMatchObject([
        { name: old.name, difficulty: 'MEDIUM', questionCount: 1 }
      ])
      expect(await read(`${cards}&difficulty=HARD`)).toMatchObject([{ id: hard.linkId, difficulty: 'HARD' }])
      for (const path of [`${topics}&difficulty=EASY`, `${cards}&difficulty=HARD`]) {
        const shown = await read(path, {})
        expect(shown).toHaveLength(2)
        expect(JSON.stringify(shown)).not.toMatch(/difficulty|questionCount/)
      }
    })
  })

  describe('inactive bank items', () => {
    const admin = { Authorization: `Bearer ${accessTokenFor(['FORECAST:LIST'])}` }

    it('[AC12] hides an INACTIVE topic, its Part 1 questions and an INACTIVE question from a learner, and shows them to an admin', async () => {
      const forecastId = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      const [shown, hidden] = await Topic.insertMany([
        { name: 'Music', slug: 'music' },
        { name: 'Food', slug: 'food', status: 'INACTIVE' }
      ])
      const [shownLink, hiddenLink] = await ForecastTopic.insertMany([
        { forecastId, topicId: shown._id, order: 1 },
        { forecastId, topicId: hidden._id, order: 2 }
      ])
      const [kept, off, underHidden] = await Question.insertMany([
        { part: 1, topicId: shown._id, content: 'Do you sing?', normalizedContent: 'do you sing?' },
        {
          part: 1,
          topicId: shown._id,
          content: 'Do you dance?',
          normalizedContent: 'do you dance?',
          status: 'INACTIVE'
        },
        { part: 1, topicId: hidden._id, content: 'Do you cook?', normalizedContent: 'do you cook?' }
      ])
      const [keptLink, offLink, underHiddenLink] = await ForecastQuestion.insertMany([
        { forecastId, questionId: kept._id, part: 1, order: 1, forecastTopicId: shownLink._id },
        { forecastId, questionId: off._id, part: 1, order: 2, forecastTopicId: shownLink._id },
        { forecastId, questionId: underHidden._id, part: 1, order: 1, forecastTopicId: hiddenLink._id }
      ])
      const ids = (res: request.Response) => res.body.data.map((row: { id: string }) => row.id).sort()

      const learnerTopics = await request(app).get(`/api/v1/forecast-topic?forecastId=${forecastId}`)
      const adminTopics = await request(app).get(`/api/v1/forecast-topic?forecastId=${forecastId}`).set(admin)
      const learnerQuestions = await request(app).get(`/api/v1/forecast-question?forecastId=${forecastId}`)
      const adminQuestions = await request(app).get(`/api/v1/forecast-question?forecastId=${forecastId}`).set(admin)

      expect(ids(learnerTopics)).toEqual([String(shownLink._id)])
      expect(ids(adminTopics)).toEqual([String(shownLink._id), String(hiddenLink._id)].sort())
      expect(ids(learnerQuestions)).toEqual([String(keptLink._id)])
      expect(ids(adminQuestions)).toEqual([keptLink, offLink, underHiddenLink].map((link) => String(link._id)).sort())
      for (const path of [
        `/api/v1/forecast-topic/${hiddenLink._id}`,
        `/api/v1/forecast-question/${offLink._id}`,
        `/api/v1/forecast-question/${underHiddenLink._id}`,
        `/api/v1/forecast-question?forecastId=${forecastId}&forecastTopicId=${hiddenLink._id}`
      ]) {
        expect((await request(app).get(path)).status, path).toBe(404)
        expect((await request(app).get(path).set(admin)).status, path).toBe(200)
      }
    })

    it('[AC12] hides an INACTIVE cue card with its Part 3 questions and an INACTIVE Part 3 question from a learner', async () => {
      const forecastId = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      const [shownCard, hiddenCard] = await Question.insertMany([
        { part: 2, content: 'Describe a place', normalizedContent: 'describe a place', category: 'PLACE' },
        {
          part: 2,
          content: 'Describe a song',
          normalizedContent: 'describe a song',
          category: 'OBJECT',
          status: 'INACTIVE'
        }
      ])
      const [keptFollow, offFollow, hiddenCardFollow] = await Question.insertMany([
        { part: 3, parentId: shownCard._id, content: 'Why travel?', normalizedContent: 'why travel?' },
        {
          part: 3,
          parentId: shownCard._id,
          content: 'Is it safe?',
          normalizedContent: 'is it safe?',
          status: 'INACTIVE'
        },
        { part: 3, parentId: hiddenCard._id, content: 'Why listen?', normalizedContent: 'why listen?' }
      ])
      const [shownLink, hiddenLink] = await ForecastQuestion.insertMany([
        { forecastId, questionId: shownCard._id, part: 2, order: 1 },
        { forecastId, questionId: hiddenCard._id, part: 2, order: 2 }
      ])
      const [, offLink, hiddenCardFollowLink] = await ForecastQuestion.insertMany([
        { forecastId, questionId: keptFollow._id, part: 3, order: 1, parentId: shownCard._id },
        { forecastId, questionId: offFollow._id, part: 3, order: 2, parentId: shownCard._id },
        { forecastId, questionId: hiddenCardFollow._id, part: 3, order: 1, parentId: hiddenCard._id }
      ])

      const res = await request(app).get(`/api/v1/forecast-question?forecastId=${forecastId}&part=2`)

      const part3 = await request(app).get(
        `/api/v1/forecast-question?forecastId=${forecastId}&part=3&parentId=${shownCard._id}`
      )
      const hiddenCardPart3 = await request(app).get(
        `/api/v1/forecast-question?forecastId=${forecastId}&part=3&parentId=${hiddenCard._id}`
      )
      const adminHiddenCardPart3 = await request(app)
        .get(`/api/v1/forecast-question?forecastId=${forecastId}&part=3&parentId=${hiddenCard._id}`)
        .set(admin)
      const adminPart3 = await request(app)
        .get(`/api/v1/forecast-question?forecastId=${forecastId}&part=3&parentId=${shownCard._id}`)
        .set(admin)

      expect(res.body.data.map((row: { id: string }) => row.id)).toEqual([String(shownLink._id)])
      expect(res.body.data[0].part3Count).toBe(1)
      expect(part3.body.data.map((row: { content: string }) => row.content)).toEqual(['Why travel?'])
      expect(hiddenCardPart3.body.data).toEqual([])
      expect(adminHiddenCardPart3.body.data.map((row: { content: string }) => row.content)).toEqual(['Why listen?'])
      expect(adminPart3.body.data).toHaveLength(2)
      expect((await request(app).get(`/api/v1/forecast-question/${hiddenLink._id}`)).status).toBe(404)
      expect((await request(app).get(`/api/v1/forecast-question/${offLink._id}`)).status).toBe(404)
      expect((await request(app).get(`/api/v1/forecast-question/${hiddenCardFollowLink._id}`)).status).toBe(404)
      expect((await request(app).get(`/api/v1/forecast-question/${hiddenCardFollowLink._id}`).set(admin)).status).toBe(
        200
      )
    })
  })

  describe('question list and navigation', () => {
    const admin = { Authorization: `Bearer ${accessTokenFor(['FORECAST:LIST'])}` }

    it('[AC14] prev and next stay in the same category or cue card and skip hidden questions for a learner', async () => {
      const forecastId = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      const cards = await Question.insertMany([
        { part: 2, content: 'Describe a park', normalizedContent: 'describe a park', category: 'PLACE' },
        { part: 2, content: 'Describe a singer', normalizedContent: 'describe a singer', category: 'PERSON' },
        {
          part: 2,
          content: 'Describe a city',
          normalizedContent: 'describe a city',
          category: 'PLACE',
          status: 'INACTIVE'
        },
        { part: 2, content: 'Describe a beach', normalizedContent: 'describe a beach', category: 'PLACE' }
      ])
      const cardLinks = await ForecastQuestion.insertMany(
        cards.map((card, index) => ({ forecastId, questionId: card._id, part: 2, order: index + 1 }))
      )
      const follows = await Question.insertMany(
        ['Why parks?', 'Are parks safe?', 'Who builds parks?'].map((content, index) => ({
          part: 3,
          parentId: cards[0]._id,
          content,
          normalizedContent: content.toLowerCase(),
          status: index === 1 ? 'INACTIVE' : 'ACTIVE'
        }))
      )
      const followLinks = await ForecastQuestion.insertMany(
        follows.map((follow, index) => ({
          forecastId,
          questionId: follow._id,
          part: 3,
          order: index + 1,
          parentId: cards[0]._id
        }))
      )
      const navigation = async (linkId: unknown, headers: Record<string, string> = {}) => {
        const { prev, next } = (await request(app).get(`/api/v1/forecast-question/${linkId}`).set(headers)).body.data
        return [prev?.content ?? null, next?.content ?? null]
      }

      expect(await navigation(cardLinks[0]._id)).toEqual([null, 'Describe a beach'])
      expect(await navigation(cardLinks[0]._id, admin)).toEqual([null, 'Describe a city'])
      expect(await navigation(followLinks[0]._id)).toEqual([null, 'Who builds parks?'])
      expect(await navigation(followLinks[2]._id, admin)).toEqual(['Are parks safe?', null])
    })

    it('[AC14] lists cue cards with their Part 3 count, and the Part 3 questions of one cue card in order', async () => {
      const forecastId = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      const otherForecast = await createForecast(2, 2026, FORECAST_STATUS.PUBLISHED)
      const [park, singer] = await Question.insertMany([
        { part: 2, content: 'Describe a park', normalizedContent: 'describe a park', category: 'PLACE' },
        { part: 2, content: 'Describe a singer', normalizedContent: 'describe a singer', category: 'PERSON' }
      ])
      const [second, first, other] = await Question.insertMany([
        { part: 3, parentId: park._id, content: 'Second?', normalizedContent: 'second?' },
        { part: 3, parentId: park._id, content: 'First?', normalizedContent: 'first?' },
        { part: 3, parentId: singer._id, content: 'Music?', normalizedContent: 'music?' }
      ])
      await ForecastQuestion.insertMany([
        { forecastId, questionId: park._id, part: 2, order: 1 },
        { forecastId, questionId: singer._id, part: 2, order: 2 },
        { forecastId, questionId: second._id, part: 3, order: 2, parentId: park._id },
        { forecastId, questionId: first._id, part: 3, order: 1, parentId: park._id },
        { forecastId, questionId: other._id, part: 3, order: 1, parentId: singer._id },
        { forecastId: otherForecast, questionId: park._id, part: 2, order: 1 }
      ])

      const list = (query: string) => request(app).get(`/api/v1/forecast-question?forecastId=${forecastId}&${query}`)
      const cards = (await list('part=2')).body.data
      const parkPart3 = (await list(`part=3&parentId=${park._id}`)).body.data
      const singerPart3 = (await list(`part=3&parentId=${singer._id}`)).body.data

      expect(cards.map((row: { content: string; part3Count: number }) => [row.content, row.part3Count])).toEqual([
        ['Describe a park', 2],
        ['Describe a singer', 1]
      ])
      expect(cards[0]).not.toHaveProperty('childPart3')
      expect(parkPart3.map((row: { content: string }) => row.content)).toEqual(['First?', 'Second?'])
      expect(singerPart3.map((row: { content: string }) => row.content)).toEqual(['Music?'])
    })

    it('[AC14] the detail of a Part 3 question gives its cue card with the forecast link id and the bank id', async () => {
      const forecastId = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      const card = await Question.create({
        part: 2,
        content: 'Describe a park',
        normalizedContent: 'describe a park',
        category: 'PLACE'
      })
      const follow = await Question.create({
        part: 3,
        parentId: card._id,
        content: 'Why parks?',
        normalizedContent: 'why parks?'
      })
      const cardLink = await ForecastQuestion.create({ forecastId, questionId: card._id, part: 2, order: 1 })
      const followLink = await ForecastQuestion.create({
        forecastId,
        questionId: follow._id,
        part: 3,
        order: 1,
        parentId: card._id
      })

      const res = await request(app).get(`/api/v1/forecast-question/${followLink._id}`)

      expect(res.body.data.parent).toMatchObject({
        id: String(cardLink._id),
        questionId: String(card._id),
        content: 'Describe a park',
        category: 'PLACE'
      })
    })

    it('[AC14] filters the question list by part, needs parentId for part 3, and answers 422 for any other value', async () => {
      const forecastId = await createForecast(1, 2026, FORECAST_STATUS.PUBLISHED)
      const topicId = new Types.ObjectId()
      const forecastTopicId = (await ForecastTopic.create({ forecastId, topicId, order: 1 }))._id
      const [single, card] = await Question.insertMany([
        { part: 1, topicId, content: 'Do you sing?', normalizedContent: 'do you sing?' },
        { part: 2, content: 'Describe a park', normalizedContent: 'describe a park', category: 'PLACE' }
      ])
      await ForecastQuestion.insertMany([
        { forecastId, questionId: single._id, part: 1, order: 1, forecastTopicId },
        { forecastId, questionId: card._id, part: 2, order: 1 }
      ])
      const list = (part: string) => request(app).get(`/api/v1/forecast-question?forecastId=${forecastId}&part=${part}`)

      expect((await list('1')).body.data.map((row: { content: string }) => row.content)).toEqual(['Do you sing?'])
      expect((await list('2')).body.data.map((row: { content: string }) => row.content)).toEqual(['Describe a park'])
      for (const part of ['3', '4', '2,3', 'two']) {
        expect((await list(part)).status, part).toBe(422)
      }
    })
  })
})
