import request from 'supertest'
import { Types } from 'mongoose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { STATUS } from '~/core/persistence/status.constants'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { Group } from '~/modules/account/group/group.model'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { CreditPackage } from '~/modules/billing/package/credit-package.model'
import { CREDIT_LOG_TYPE } from '~/modules/billing/wallet/credit-log.constants'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { FORECAST_STATUS } from '~/modules/content/forecast/forecast.constants'
import { Forecast } from '~/modules/content/forecast/forecast.model'
import { ForecastQuestion } from '~/modules/content/forecast-question/forecast-question.model'
import { ForecastTopic } from '~/modules/content/forecast-topic/forecast-topic.model'
import { PART_KIND } from '~/modules/content/question/question.constants'
import { Part1Question } from '~/modules/content/question/question.model'
import { Topic } from '~/modules/content/topic/topic.model'
import { File } from '~/modules/file/file.model'
import { FILE_PURPOSE, FILE_STATUS, FILE_VISIBILITY } from '~/modules/file/public'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { VOICE_ROOM_LEVEL, VOICE_ROOM_STATUS, VOICE_ROOM_TOPIC_TYPE } from '~/modules/voice-room/voice-room.constants'
import { VoiceRoom } from '~/modules/voice-room/voice-room.model'
import { startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const LEARNER_ID = new Types.ObjectId('64b000000000000000000001')
const OBJECT_ID = /^[0-9a-f]{24}$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]))
  }
  if (typeof value !== 'string') return value
  if (OBJECT_ID.test(value)) return '<id>'
  if (ISO_DATE.test(value)) return '<date>'
  if (UUID.test(value)) return '<uuid>'
  return value
}

async function seed() {
  const group = await Group.create({ name: 'learner', permissionIds: [] })
  await Account.create({
    _id: LEARNER_ID,
    fullName: 'Learner',
    email: 'learner@example.com',
    groupId: group._id,
    status: ACCOUNT_STATUS.ACTIVE,
    balance: 40
  })
  const audio = await File.create({
    purpose: FILE_PURPOSE.SPEAKING_AUDIO,
    visibility: FILE_VISIBILITY.PRIVATE,
    status: FILE_STATUS.READY,
    storageKey: 'answers/a.mp3',
    originalName: 'a.mp3',
    mimeType: 'audio/mpeg',
    sizeBytes: 1024,
    ownerId: LEARNER_ID
  })
  const forecast = await Forecast.create({
    name: 'Forecast Q1 2026',
    slug: 'forecast-q1-2026',
    quarter: 1,
    year: 2026,
    status: FORECAST_STATUS.PUBLISHED
  })
  const topic = await Topic.create({ name: 'Hometown', slug: 'hometown' })
  const forecastTopic = await ForecastTopic.create({ forecastId: forecast._id, topicId: topic._id })
  const questions = await Part1Question.create([
    {
      content: 'Where is your hometown?',
      normalizedContent: 'where is your hometown?',
      part: PART_KIND.ONE,
      topicId: topic._id
    },
    {
      content: 'Do you like your hometown?',
      normalizedContent: 'do you like your hometown?',
      part: PART_KIND.ONE,
      topicId: topic._id
    }
  ])
  const forecastQuestions = await ForecastQuestion.create(
    questions.map((question, order) => ({
      forecastId: forecast._id,
      forecastTopicId: forecastTopic._id,
      questionId: question._id,
      part: PART_KIND.ONE,
      order
    }))
  )
  await Attempt.create({
    userId: LEARNER_ID,
    questionId: questions[0]._id,
    audioFileId: audio._id,
    part: PART_KIND.ONE,
    order: 0,
    question: { content: questions[0].content, part: PART_KIND.ONE, topicId: topic._id, topicName: topic.name },
    status: 'DONE',
    summary: { overall: 6.5, fluency: 6.5, pronunciation: 6, lexical: 7, grammar: 6.5, estimated: false }
  })
  await CreditLog.create({
    userId: LEARNER_ID,
    type: CREDIT_LOG_TYPE.MINUS,
    amount: 10,
    description: 'Practice scoring',
    balanceBefore: 50,
    balanceAfter: 40
  })
  await VoiceRoom.create({
    title: 'Part 1 practice',
    topicType: VOICE_ROOM_TOPIC_TYPE.PART_1,
    level: VOICE_ROOM_LEVEL.ALL,
    maxParticipants: 4,
    hostId: LEARNER_ID,
    status: VOICE_ROOM_STATUS.ACTIVE
  })
  await CreditPackage.create({ amount: 50000, bonusPercent: 0, points: 100, status: 'ACTIVE' })
  return { questionId: forecastQuestions[1]._id.toString(), groupId: group._id.toString() }
}

describe('response shapes', () => {
  let app: ReturnType<typeof createApp>
  let seeded: Awaited<ReturnType<typeof seed>>
  const asLearner = (permissions: string[] = []) => ({ Authorization: `Bearer ${accessTokenFor(permissions)}` })

  beforeAll(async () => {
    setupTestContainer()
    app = createApp()
    await startMongo()
    seeded = await seed()
  })
  afterAll(stopMongo)

  it.each([
    ['practice history', () => request(app).get('/api/v1/attempt').set(asLearner())],
    ['credit history', () => request(app).get('/api/v1/credit-log').set(asLearner())],
    ['credit package list', () => request(app).get('/api/v1/credit-package')],
    ['voice room list', () => request(app).get('/api/v1/voice-room')],
    ['forecast list', () => request(app).get('/api/v1/forecast')],
    ['question detail', () => request(app).get(`/api/v1/forecast-question/${seeded.questionId}`)],
    ['own account', () => request(app).get('/api/v1/account/me').set(asLearner())],
    ['attempt that does not exist', () => request(app).get(`/api/v1/attempt/${new Types.ObjectId()}`).set(asLearner())],
    ['group without permission', () => request(app).get(`/api/v1/group/${seeded.groupId}`).set(asLearner())],
    [
      'duplicate group name',
      () =>
        request(app)
          .post('/api/v1/group')
          .set(asLearner(['GROUP:CREATE']))
          .send({ name: 'learner' })
    ]
  ])('%s', async (_screen, call) => {
    const response = await call()
    expect({ status: response.status, body: normalize(response.body) }).toMatchSnapshot()
  })
})
