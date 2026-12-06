import { writeFileSync } from 'node:fs'
import mongoose, { Types } from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { STATUS } from '~/core/persistence/status.constants'
import { IPasswordHasher } from '~/core/security/password-hasher.service.interface'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { GROUP_KIND } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { setupTestContainer } from '../helpers/test-container'
import { accessTokenFor } from '../helpers/tokens'

const REPORT_PATH = process.env.PERF_REPORT
const DATABASE_NAME = 'perf'
const READ_COMMANDS = ['find', 'aggregate', 'count', 'distinct']
const SESSION_FIELDS = ['lsid', '$clusterTime', '$db', 'txnNumber', 'readConcern']

const USER_ID = new Types.ObjectId('64b000000000000000000001')
const OTHER_USERS = Array.from({ length: 30 }, () => new Types.ObjectId())
const LEADERBOARD_QUESTION_ID = new Types.ObjectId()
const FILE_ID = new Types.ObjectId()
const FORECAST_ID = new Types.ObjectId()
const LOGIN_EMAIL = 'learner@example.com'
const LOGIN_PASSWORD = 'Str0ng!Passw0rd'
const MINUTE_MS = 60_000

const ATTEMPT_COUNT = 30_000
const CREDIT_LOG_COUNT = 20_000
const ROOM_COUNT = 2_000
const ACCOUNT_COUNT = 5_000
const TOPIC_COUNT = 20
const QUESTION_COUNT = 200

interface ReadCommand {
  name: string
  command: Record<string, unknown>
}

interface PlanNode {
  stage: string
  indexName?: string
  inputStage?: PlanNode
  inputStages?: PlanNode[]
}

function ownerOf(row: number) {
  return row % 10 < 4 ? USER_ID : OTHER_USERS[row % OTHER_USERS.length]
}

function minutesAgo(minutes: number) {
  return new Date(Date.now() - minutes * MINUTE_MS)
}

function describePlan(node: PlanNode | undefined): string[] {
  if (!node) return []
  const stage = node.indexName ? `${node.stage}(${node.indexName})` : node.stage
  const children = [node.inputStage, ...(node.inputStages ?? [])]
  return [stage, ...children.flatMap(describePlan)]
}

async function seedPractice(db: mongoose.mongo.Db) {
  await db.collection('attempts').insertMany(
    Array.from({ length: ATTEMPT_COUNT }, (_, row) => ({
      userId: ownerOf(row),
      mode: 'practice',
      forecastQuestionId: row % 7 === 0 ? LEADERBOARD_QUESTION_ID : new Types.ObjectId(),
      audioFileId: FILE_ID,
      part: 1 + (row % 3),
      order: row % 5,
      status: 2,
      isPublic: row % 3 === 0,
      scores: { overall: 5 + (row % 9) * 0.5, fluency: 6, pronunciation: 6, lexical: 6, grammar: 6 },
      createdAt: minutesAgo(row % 2000),
      updatedAt: new Date()
    }))
  )
  await db.collection('files').insertOne({ _id: FILE_ID, url: 'http://files.test/a.mp3', createdAt: new Date() })
}

async function seedCreditLogs(db: mongoose.mongo.Db) {
  await db.collection('creditlogs').insertMany(
    Array.from({ length: CREDIT_LOG_COUNT }, (_, row) => ({
      userId: ownerOf(row),
      amount: 10,
      type: 'deduct',
      balanceAfter: 100,
      createdAt: minutesAgo(row % 1500)
    }))
  )
}

async function seedRooms(db: mongoose.mongo.Db) {
  await db.collection('voicerooms').insertMany(
    Array.from({ length: ROOM_COUNT }, (_, row) => ({
      name: `room-${row}`,
      hostId: ownerOf(row),
      status: row % 20 === 0 ? 'ACTIVE' : 'CLOSED',
      topicType: 'FREE_TALK',
      level: 'ALL',
      isPrivate: false,
      createdAt: minutesAgo(row)
    }))
  )
}

async function seedAccounts(db: mongoose.mongo.Db) {
  const group = await Group.create({ name: 'user', kind: GROUP_KIND.USER, permissionIds: [] })
  const password = await container.resolve<IPasswordHasher>(TOKENS.IPasswordHasher).hash(LOGIN_PASSWORD)
  await Account.create({ username: 'learner', email: LOGIN_EMAIL, password, groupId: group._id, status: STATUS.ACTIVE })
  await db.collection('accounts').insertMany(
    Array.from({ length: ACCOUNT_COUNT }, (_, row) => ({
      username: `user${row}`,
      email: `user${row}@example.com`,
      password,
      groupId: group._id,
      status: STATUS.ACTIVE,
      balance: 0,
      deletedAt: null
    }))
  )
}

async function seedForecast(db: mongoose.mongo.Db) {
  await db.collection('forecasts').insertOne({
    _id: FORECAST_ID,
    name: 'Forecast',
    slug: 'forecast',
    quarter: 1,
    year: 2026,
    deletedAt: null
  })
  const topics = Array.from({ length: TOPIC_COUNT }, (_, row) => ({
    _id: new Types.ObjectId(),
    name: `Topic ${row}`,
    slug: `topic-${row}`,
    deletedAt: null
  }))
  await db.collection('topics').insertMany(topics)
  const forecastTopics = topics.map((topic) => ({
    _id: new Types.ObjectId(),
    forecastId: FORECAST_ID,
    topicId: topic._id,
    deletedAt: null
  }))
  await db.collection('forecasttopics').insertMany(forecastTopics)
  const questions = Array.from({ length: QUESTION_COUNT }, (_, row) => ({
    _id: new Types.ObjectId(),
    content: `Question ${row}`,
    part: row < QUESTION_COUNT / 2 ? 1 : 2 + (row % 2),
    status: 1,
    deletedAt: null
  }))
  await db.collection('questions').insertMany(questions)
  const forecastQuestions = questions.map((question, row) => ({
    _id: new Types.ObjectId(),
    forecastId: FORECAST_ID,
    forecastTopicId: question.part === 1 ? forecastTopics[row % TOPIC_COUNT]._id : undefined,
    questionId: question._id,
    part: question.part,
    order: row,
    deletedAt: null
  }))
  await db.collection('forecastquestions').insertMany(forecastQuestions)
  return forecastQuestions[QUESTION_COUNT / 4]._id
}

describe.skipIf(!REPORT_PATH)('data layer baseline', () => {
  let replSet: MongoMemoryReplSet
  let app: ReturnType<typeof createApp>
  let detailQuestionId: Types.ObjectId
  const reads: ReadCommand[] = []
  const report: Record<string, unknown> = {}

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    await mongoose.connect(replSet.getUri(), { dbName: DATABASE_NAME, monitorCommands: true })
    mongoose.connection.getClient().on('commandStarted', (event) => {
      if (event.databaseName === DATABASE_NAME && READ_COMMANDS.includes(event.commandName)) {
        reads.push({ name: event.commandName, command: event.command })
      }
    })
    setupTestContainer()
    app = createApp({ readinessChecks: {} })

    const models = Object.values(mongoose.models)
    const indexResults = await Promise.allSettled(models.map((model) => model.syncIndexes()))
    report.indexSyncFailures = indexResults.flatMap((result, i) =>
      result.status === 'rejected' ? [`${models[i].modelName}: ${String(result.reason?.message).slice(0, 160)}`] : []
    )

    const db = mongoose.connection.db!
    await seedPractice(db)
    await seedCreditLogs(db)
    await seedRooms(db)
    await seedAccounts(db)
    detailQuestionId = await seedForecast(db)
  }, 240_000)

  afterAll(async () => {
    writeFileSync(REPORT_PATH!, JSON.stringify(report, null, 2))
    await mongoose.disconnect()
    await replSet?.stop()
  })

  async function explain(read: ReadCommand) {
    const command = { ...read.command }
    for (const field of SESSION_FIELDS) delete command[field]
    const result = await mongoose.connection.db!.command({ explain: command, verbosity: 'executionStats' })
    const winningPlan = result.queryPlanner?.winningPlan
    return {
      command: read.name,
      collection: read.command[read.name],
      stages: describePlan(winningPlan?.queryPlan ?? winningPlan).join(' > '),
      docsExamined: result.executionStats?.totalDocsExamined,
      keysExamined: result.executionStats?.totalKeysExamined,
      returned: result.executionStats?.nReturned
    }
  }

  async function measure(screen: string, call: () => Promise<{ status: number }>) {
    reads.length = 0
    const startedAt = performance.now()
    const response = await call()
    const elapsedMs = Math.round(performance.now() - startedAt)
    const screenReads = [...reads]
    const plans = []
    for (const read of screenReads) plans.push(await explain(read))
    report[screen] = { status: response.status, elapsedMs, queryCount: screenReads.length, plans }
  }

  const asLearner = () => ({ Authorization: `Bearer ${accessTokenFor()}` })

  it('measures the screens', async () => {
    await measure('history-first-page', () => request(app).get('/api/v1/attempt?page=1&limit=12').set(asLearner()))
    await measure('history-deep-page', () => request(app).get('/api/v1/attempt?page=100&limit=12').set(asLearner()))
    await measure('history-sorted-by-score', () =>
      request(app).get('/api/v1/attempt?page=1&limit=12&sortBy=scores.overall').set(asLearner())
    )
    await measure('leaderboard', () =>
      request(app).get(`/api/v1/attempt/leaderboard?forecastQuestionId=${LEADERBOARD_QUESTION_ID}&band=6`)
    )
    await measure('credit-history', () => request(app).get('/api/v1/credit-log?page=1&limit=12').set(asLearner()))
    await measure('voice-room-list', () => request(app).get('/api/v1/voice-room?page=1&limit=12'))
    await measure('login', () =>
      request(app).post('/api/v1/auth/login').send({ email: LOGIN_EMAIL, password: LOGIN_PASSWORD })
    )
    await measure('question-detail', () => request(app).get(`/api/v1/forecast-question/${detailQuestionId}`))
  })
})
