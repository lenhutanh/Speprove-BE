import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import { AssessmentService } from '~/modules/assessment/public'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { LearnerResultService } from '~/modules/practice/public'
import { addAnswer as storeAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { oid, registerPracticeFakes } from '../../support/practice-harness'

const results = () => container.resolve(LearnerResultService)
const LEARNER = String(oid())
const day = (value: number) => new Date(Date.UTC(2026, 11, value, 5))

const addAnswer = (at: Date, overrides?: Parameters<typeof storeAnswer>[2]) => storeAnswer(LEARNER, at, overrides)

describe('results of a learner', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('[AC16, AC32] lists the scored answers of this learner, newest first, up to the limit', async () => {
    const old = await addAnswer(day(1))
    const recent = await addAnswer(day(3), { mockTestId: oid(), kind: 'MOCK_TEST' })
    await addAnswer(day(4), { status: 'FAILED' })
    await addAnswer(day(5), { status: 'SCORING' })
    await addAnswer(day(6), { userId: oid() })

    expect((await results().listScored(LEARNER)).map((answer) => answer.id)).toEqual([recent, old])
    expect(await results().listScored(LEARNER, { limit: 1 })).toHaveLength(1)
    expect((await results().listScored(LEARNER, { since: day(2) })).map((answer) => answer.id)).toEqual([recent])
  })

  it('[AC10, AC37] marks an answer without words, and leaves it out when only answers with words are asked', async () => {
    await addAnswer(day(1), { summary: { overall: 1, transcriptPreview: '' } })
    await addAnswer(day(2))

    expect((await results().listScored(LEARNER)).map((answer) => answer.isWordless)).toEqual([false, true])
    expect(await results().listScored(LEARNER, { withWords: true })).toHaveLength(1)
  })

  it('[AC18] gives the last day of each practiced topic and cue card, for the three parts', async () => {
    const [topicId, cardId, failedTopicId] = [oid(), oid(), oid()]
    await addAnswer(day(1), { question: { topicId } })
    await addAnswer(day(4), { question: { topicId }, status: 'SCORING' })
    await addAnswer(day(2), { part: 2, questionId: cardId, question: { part: 2, topicId: null } })
    await addAnswer(day(3), { part: 3, question: { part: 3, topicId: null, parentId: cardId } })
    await addAnswer(day(5), { question: { topicId: failedTopicId }, status: 'FAILED' })

    expect(await results().getPracticedUnits(LEARNER)).toEqual(
      new Map([
        [String(topicId), day(4)],
        [String(cardId), day(3)]
      ])
    )
  })

  it('[learning-path-v2 AC10] gives the newest scored answer with words to each question, also before a moment', async () => {
    const [questionId, topicId, cardId] = [oid(), oid(), oid()]
    const first = await addAnswer(day(1), { questionId, question: { topicId, content: 'First?' } })
    const again = await addAnswer(day(4), { questionId, question: { topicId, content: 'First?' }, mockTestId: oid() })
    await addAnswer(day(5), { questionId, summary: { transcriptPreview: '' } })
    await addAnswer(day(6), { questionId, status: 'SCORING' })
    const part3 = await addAnswer(day(2), { part: 3, question: { part: 3, topicId: null, parentId: cardId } })
    const card = await addAnswer(day(3), { part: 2, questionId: cardId, question: { part: 2, topicId: null } })
    await addAnswer(day(7), { userId: oid() })

    const latest = await results().listLatestAnswers(LEARNER)
    expect(latest.map((answer) => answer.id)).toEqual([again, card, part3])
    expect(latest[0]).toMatchObject({
      questionId: String(questionId),
      unitId: String(topicId),
      content: 'First?',
      mockTestId: expect.any(String),
      summary: { overall: 6, fluency: 6 },
      submittedAt: day(4)
    })
    expect(latest.slice(1).map((answer) => answer.unitId)).toEqual([String(cardId), String(cardId)])

    const before = await results().listLatestAnswers(LEARNER, { before: day(3) })
    expect(before.map((answer) => answer.id)).toEqual([part3, first])
  })

  it('[learning-path-v2 AC10] lists the answers with words of one test', async () => {
    const mockTestId = oid()
    const answer = await addAnswer(day(1), { mockTestId, order: 0 })
    await addAnswer(day(1), { mockTestId, order: 1, summary: { transcriptPreview: '' } })
    await addAnswer(day(1), { mockTestId: oid() })
    expect((await results().listByTest(String(mockTestId))).map(({ id }) => id)).toEqual([answer])
  })

  it('[learning-path-v2 AC52] gives the first thing to improve in each criterion', async () => {
    const [judged, unjudged] = [String(oid()), String(oid())]
    await AttemptAnalysis.insertMany([
      {
        attemptId: judged,
        runs: 1,
        judgements: [{ source: 'LLM', grammar: { band: 5, limitations: ['Sai thì', 'Thiếu mạo từ'] } }]
      },
      { attemptId: unjudged, runs: 1 }
    ])
    const nothing = { fluency: null, pronunciation: null, lexical: null, grammar: null }
    expect(await container.resolve(AssessmentService).findLimitations([judged, unjudged])).toEqual(
      new Map([
        [judged, { ...nothing, grammar: 'Sai thì' }],
        [unjudged, nothing]
      ])
    )
  })

  it('[AC22] lists the completed mock tests, never the free level tests', async () => {
    const test = (type: string, status: string, finishedAt: Date) => ({
      userId: LEARNER,
      forecastId: oid(),
      voiceId: oid(),
      type,
      status,
      finishedAt,
      items: [{ order: 0, part: 1, questionId: oid(), question: { content: 'Q?', part: 1 } }],
      result: { overall: 6.5 }
    })
    const [done] = await MockTest.insertMany([
      test('mock_p2', 'COMPLETED', day(5)),
      test('mock_p2', 'COMPLETED', day(1)),
      test('mock_p1', 'PROCESSING', day(5)),
      test('placement', 'COMPLETED', day(5))
    ])

    expect(await results().listCompletedMockTests(LEARNER, day(3))).toEqual([
      { id: String(done._id), type: 'mock_p2', overall: 6.5, finishedAt: day(5) }
    ])
  })

  it('[AC16] reads the answers of a learner through an index', async () => {
    const plan = await Attempt.find({ userId: LEARNER, status: 'DONE' }).sort({ createdAt: -1 }).explain('queryPlanner')
    expect(JSON.stringify(plan)).toContain('"indexName":"userId_1_status_1_createdAt_-1"')
  })
})
