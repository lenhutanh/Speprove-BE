import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { LearnerResultService } from '~/modules/practice/public'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { oid, registerPracticeFakes } from '../../support/practice-harness'

const results = () => container.resolve(LearnerResultService)
const LEARNER = String(oid())
const day = (value: number) => new Date(Date.UTC(2026, 11, value, 5))

const addAnswer = async (at: Date, overrides: Record<string, unknown> = {}) => {
  const { summary, question, ...fields } = overrides as { summary?: object; question?: object }
  const answer = {
    _id: oid(),
    userId: LEARNER,
    questionId: oid(),
    kind: 'PRACTICE',
    part: 1,
    order: 0,
    audioFileId: oid(),
    question: { content: 'Question?', part: 1, topicId: oid(), bulletPoints: [], ...question },
    status: 'DONE',
    summary: {
      overall: 6,
      fluency: 6,
      pronunciation: 6,
      lexical: 6,
      grammar: 6,
      transcriptPreview: 'I do',
      ...summary
    },
    ...fields
  }
  const [created] = await Attempt.insertMany([answer])
  await Attempt.collection.updateOne({ _id: created._id }, { $set: { createdAt: at } })
  return String(created._id)
}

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
