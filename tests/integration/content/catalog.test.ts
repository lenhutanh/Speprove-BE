import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ContentUnitService } from '~/modules/content/public'
import { QUESTION_STATUS } from '~/modules/content/question/question.constants'
import { TOPIC_STATUS } from '~/modules/content/topic/topic.constants'
import { QuestionVocabulary } from '~/modules/content/vocabulary/question-vocabulary.model'
import { VOCABULARY_STATUS } from '~/modules/content/vocabulary/vocabulary.constants'
import { Vocabulary } from '~/modules/content/vocabulary/vocabulary.model'
import { addCueCard, addTopic, createForecast } from '../../support/content'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'

const units = () => container.resolve(ContentUnitService)

const addWord = async (questionId: string, status: string = VOCABULARY_STATUS.ACTIVE) => {
  const text = `word ${Math.random()}`
  const word = await Vocabulary.create({
    text,
    normalizedText: text,
    type: 'NOUN',
    level: 'BASIC',
    meaningVi: 'nghĩa',
    example: 'An example.',
    status
  })
  await QuestionVocabulary.create({ questionId, vocabularyId: word._id })
}

describe('catalog of the active forecast', () => {
  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('[AC18, AC27] lists each topic and each cue card as a unit with its difficulty and questions in order', async () => {
    const forecast = await createForecast()
    const topic = await addTopic(forecast.id, { questions: 2, difficulty: 'EASY' })
    const card = await addCueCard(forecast.id, { part3: 2, difficulty: 'HARD' })

    const catalog = await units().getCatalog()

    expect(catalog).toMatchObject({ forecastId: forecast.id, forecastSlug: forecast.slug })
    expect(catalog?.units).toHaveLength(2)
    expect(catalog?.units.find((unit) => unit.part === 1)).toMatchObject({
      id: topic.id,
      name: topic.name,
      difficulty: 'EASY',
      questions: topic.questions.map((question) => ({ ...question, part: 1, wordCount: 0 }))
    })
    expect(catalog?.units.find((unit) => unit.part === 2)).toMatchObject({
      id: card.id,
      name: card.name,
      difficulty: 'HARD',
      questions: [
        { questionId: card.id, linkId: card.linkId, content: card.name, part: 2 },
        ...card.questions.map((question) => ({ ...question, part: 3 }))
      ]
    })
  })

  it('[AC27] reads content without a difficulty as MEDIUM', async () => {
    const forecast = await createForecast()
    await addTopic(forecast.id, { difficulty: null })
    await addCueCard(forecast.id, { difficulty: null })

    const catalog = await units().getCatalog()

    expect(catalog?.units.map((unit) => unit.difficulty)).toEqual(['MEDIUM', 'MEDIUM'])
  })

  it('[AC18] leaves out hidden content, also under a hidden topic or cue card, and units without a question', async () => {
    const forecast = await createForecast()
    const visible = await addTopic(forecast.id, { questions: 1, hidden: 1 })
    await addTopic(forecast.id, { status: TOPIC_STATUS.INACTIVE })
    await addTopic(forecast.id, { questions: 0, hidden: 1 })
    await addCueCard(forecast.id, { status: QUESTION_STATUS.INACTIVE })

    const catalog = await units().getCatalog()

    expect(catalog?.units.map((unit) => [unit.id, unit.questions.length])).toEqual([[visible.id, 1]])
  })

  it('[AC17] counts the words a learner can open, not the hidden ones', async () => {
    const forecast = await createForecast()
    const topic = await addTopic(forecast.id, { questions: 2 })
    await addWord(topic.questions[0].questionId)
    await addWord(topic.questions[0].questionId, VOCABULARY_STATUS.INACTIVE)
    await addWord(topic.questions[1].questionId, VOCABULARY_STATUS.INACTIVE)

    const catalog = await units().getCatalog()

    expect(catalog?.units[0].questions.map((question) => question.wordCount)).toEqual([1, 0])
  })

  it('uses the newest published forecast, and answers null when there is none', async () => {
    await createForecast({ quarter: 1, status: 'ARCHIVED' })
    await createForecast({ quarter: 3, status: 'DRAFT' })
    expect(await units().getCatalog()).toBeNull()

    const published = await createForecast({ quarter: 2 })
    expect((await units().getCatalog())?.forecastId).toBe(published.id)
  })
})
