import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PracticeSummaryService } from '~/modules/practice/attempt/practice-summary.service'
import { addAnswer } from '../../support/attempts'
import { addCueCard, addTopic, createForecast } from '../../support/content'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { oid } from '../../support/practice-harness'
import { setupTestContainer } from '../../support/test-container'

const LEARNER = String(oid())
const summaryOf = (forecastId: string, userId = LEARNER) =>
  container.resolve(PracticeSummaryService).getSummary(userId, { forecastId })
const practice = (questionId: string, overall: number, fields: object = {}) =>
  addAnswer(LEARNER, new Date(), { questionId, summary: { overall }, ...fields })

describe('practice summary of a set', () => {
  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('[AC11] gives the scored answers and the best band of each question, topic and cue card', async () => {
    const forecast = await createForecast()
    const topic = await addTopic(forecast.id, { questions: 3 })
    const card = await addCueCard(forecast.id, { part3: 2 })
    const [first, second] = topic.questions.map(({ questionId }) => questionId)
    await practice(first, 5)
    await practice(first, 5.5)
    await practice(first, 4.5)
    await practice(card.questions[0].questionId, 6)

    const summary = await summaryOf(forecast.id)
    expect(summary).toMatchObject({ total: 6, practiced: 2 })
    expect(summary.units).toHaveLength(2)
    expect(summary.units).toEqual(
      expect.arrayContaining([
        { unitId: topic.id, total: 3, practiced: 1 },
        { unitId: card.id, total: 3, practiced: 1 }
      ])
    )
    expect(summary.questions).toHaveLength(2)
    expect(summary.questions).toContainEqual({ questionId: first, attempts: 3, best: 5.5 })
    expect(summary.questions.some(({ questionId }) => questionId === second)).toBe(false)
  })

  it('[AC11] counts only scored practice answers of this learner', async () => {
    const forecast = await createForecast()
    const [question] = (await addTopic(forecast.id, { questions: 1 })).questions
    await practice(question.questionId, 7, { status: 'SCORING' })
    await practice(question.questionId, 7, { status: 'FAILED' })
    await practice(question.questionId, 7, { mockTestId: oid(), kind: 'MOCK_TEST' })
    await practice(question.questionId, 7, { userId: oid() })

    expect(await summaryOf(forecast.id)).toMatchObject({ total: 1, practiced: 0, questions: [] })
  })

  it('answers 404 for a set that is still a draft', async () => {
    const draft = await createForecast({ status: 'DRAFT' })
    await expect(summaryOf(draft.id)).rejects.toMatchObject({ statusCode: 404 })
  })
})
