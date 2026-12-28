import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ForecastQuestion } from '~/modules/content/forecast-question/forecast-question.model'
import { ContentUnitService } from '~/modules/content/public'
import { QUESTION_STATUS } from '~/modules/content/question/question.constants'
import { TOPIC_STATUS } from '~/modules/content/topic/topic.constants'
import { QuestionVocabulary } from '~/modules/content/vocabulary/question-vocabulary.model'
import { VOCABULARY_STATUS } from '~/modules/content/vocabulary/vocabulary.constants'
import { Vocabulary } from '~/modules/content/vocabulary/vocabulary.model'
import { addCueCard, addTheme, addTopic, createForecast } from '../../support/content'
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

  it('[learning-path-v2 AC1, AC4] gives the theme of each unit, and the active themes in their order', async () => {
    const forecast = await createForecast()
    const arts = await addTheme('arts', { name: 'Nghệ thuật', order: 2 })
    const travel = await addTheme('travel', { name: 'Du lịch', order: 1 })
    const hidden = await addTheme('law', { order: 3, status: 'INACTIVE' })
    await addTopic(forecast.id, { themeId: arts.id })
    await addTopic(forecast.id)
    await addCueCard(forecast.id, { themeId: travel.id })
    await addCueCard(forecast.id, { themeId: hidden.id })

    const catalog = await units().getCatalog()

    expect(catalog?.themes).toEqual([
      { id: travel.id, name: 'Du lịch' },
      { id: arts.id, name: 'Nghệ thuật' }
    ])
    expect(catalog?.units.map((unit) => [unit.part, unit.themeId])).toEqual([
      [1, arts.id],
      [1, null],
      [2, travel.id],
      [2, hidden.id]
    ])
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

  it('[learning-path-v2 AC52] finds the practice page of a question, in the active forecast first, never of a hidden one', async () => {
    const [old, active, draft] = [
      await createForecast({ quarter: 1, status: 'ARCHIVED' }),
      await createForecast({ quarter: 2 }),
      await createForecast({ quarter: 3, status: 'DRAFT' })
    ]
    const both = await addTopic(old.id, { questions: 1 })
    const again = await ForecastQuestion.create({
      forecastId: active.id,
      forecastTopicId: both.id,
      questionId: both.questions[0].questionId,
      part: 1
    })
    const onlyOld = await addCueCard(old.id, { part3: 1 })
    const hidden = await addCueCard(active.id, { status: QUESTION_STATUS.INACTIVE, part3: 1 })
    const closedTopic = await addTopic(active.id, { status: TOPIC_STATUS.INACTIVE, questions: 1 })
    const inDraft = await addTopic(draft.id, { questions: 1 })

    const ids = [both, onlyOld, hidden, closedTopic, inDraft].map((unit) => unit.questions[0].questionId)
    expect(await units().findPracticeLinks([...ids, onlyOld.id, hidden.id])).toEqual(
      new Map([
        [ids[0], { forecastSlug: 'q2-2026', forecastQuestionId: String(again._id) }],
        [ids[1], { forecastSlug: 'q1-2026', forecastQuestionId: onlyOld.questions[0].linkId }],
        [onlyOld.id, { forecastSlug: 'q1-2026', forecastQuestionId: onlyOld.linkId }]
      ])
    )
    expect(await units().findPracticeLinks([])).toEqual(new Map())
  })
})
