import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Forecast } from '~/modules/content/forecast/forecast.model'
import { ForecastQuestion } from '~/modules/content/forecast-question/forecast-question.model'
import { ForecastQuestionService } from '~/modules/content/forecast-question/forecast-question.service'
import { ForecastTopic } from '~/modules/content/forecast-topic/forecast-topic.model'
import { ForecastTopicService } from '~/modules/content/forecast-topic/forecast-topic.service'
import { PART_KIND, QUESTION_STATUS } from '~/modules/content/question/question.constants'
import { Question } from '~/modules/content/question/question.model'
import { normalizeQuestionContent } from '~/modules/content/question/question.util'
import { TOPIC_STATUS } from '~/modules/content/topic/topic.constants'
import { Topic } from '~/modules/content/topic/topic.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'

const NOT_ENOUGH = ERROR_CODES.BUSINESS_RULE_VIOLATION.code
const DRAWS = 15

describe('forecast selection for a mock test', () => {
  const topics = () => container.resolve(ForecastTopicService)
  const questions = () => container.resolve(ForecastQuestionService)
  let forecastId: string
  let counter = 0

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await ForecastQuestion.syncIndexes()
    await ForecastTopic.syncIndexes()
    forecastId = String((await Forecast.create({ name: 'Q1 2026', slug: 'q1-2026', quarter: 1, year: 2026 }))._id)
  })

  const bankQuestion = async (fields: Record<string, unknown>) => {
    const content = `Question number ${counter++}?`
    return Question.create({
      content,
      normalizedContent: normalizeQuestionContent(content),
      status: QUESTION_STATUS.ACTIVE,
      ...fields
    })
  }

  const addTopic = async (options: { questions?: number; hidden?: number; topicStatus?: string } = {}) => {
    const topic = await Topic.create({
      name: `Topic ${counter++}`,
      slug: `topic-${counter}`,
      status: options.topicStatus ?? TOPIC_STATUS.ACTIVE
    })
    const link = await ForecastTopic.create({ forecastId, topicId: topic._id })
    const total = (options.questions ?? 3) + (options.hidden ?? 0)
    for (let index = 0; index < total; index++) {
      const question = await bankQuestion({
        part: PART_KIND.ONE,
        topicId: topic._id,
        status: index < (options.questions ?? 3) ? QUESTION_STATUS.ACTIVE : QUESTION_STATUS.INACTIVE
      })
      await ForecastQuestion.create({
        forecastId,
        forecastTopicId: link._id,
        questionId: question._id,
        part: PART_KIND.ONE,
        order: index
      })
    }
    return { topicId: String(topic._id), linkId: String(link._id) }
  }

  const addCueCard = async (options: { part3?: number; hidden?: number; cardStatus?: string } = {}) => {
    const card = await bankQuestion({
      part: PART_KIND.TWO,
      category: 'PLACE',
      status: options.cardStatus ?? QUESTION_STATUS.ACTIVE
    })
    const link = await ForecastQuestion.create({
      forecastId,
      questionId: card._id,
      part: PART_KIND.TWO
    })
    const total = (options.part3 ?? 4) + (options.hidden ?? 0)
    for (let index = 0; index < total; index++) {
      const question = await bankQuestion({
        part: PART_KIND.THREE,
        parentId: card._id,
        status: index < (options.part3 ?? 4) ? QUESTION_STATUS.ACTIVE : QUESTION_STATUS.INACTIVE
      })
      await ForecastQuestion.create({
        forecastId,
        questionId: question._id,
        parentId: card._id,
        part: PART_KIND.THREE,
        order: index
      })
    }
    return { cardId: String(card._id), linkId: String(link._id) }
  }

  const draws = async <T>(draw: () => Promise<T>) => Promise.all(Array.from({ length: DRAWS }, draw))

  describe('Part 1 topics', () => {
    it('[AC5a] never picks a topic with fewer offered questions than the test needs', async () => {
      const enough = await addTopic({ questions: 3 })
      await addTopic({ questions: 2 })
      await addTopic({ questions: 1 })

      const picked = await draws(() => topics().getRandomTopics(forecastId, [], 1, 3))

      expect(picked.every(([link]) => link.topicId.id === enough.topicId)).toBe(true)
    })

    it('[AC5a] does not count hidden questions toward the minimum', async () => {
      await addTopic({ questions: 2, hidden: 3 })

      await expect(topics().getRandomTopics(forecastId, [], 1, 3)).rejects.toMatchObject({ code: NOT_ENOUGH })
    })

    it('[AC5a] never picks a hidden or draft topic', async () => {
      const visible = await addTopic()
      await addTopic({ topicStatus: TOPIC_STATUS.INACTIVE })
      await addTopic({ topicStatus: TOPIC_STATUS.DRAFT })

      const picked = await draws(() => topics().getRandomTopics(forecastId, [], 1, 3))

      expect(picked.every(([link]) => link.topicId.id === visible.topicId)).toBe(true)
    })

    it('[AC5a] excludes topics by their bank id, so a new forecast with the same topics is still excluded', async () => {
      const first = await addTopic()
      const second = await addTopic()

      const picked = await draws(() => topics().getRandomTopics(forecastId, [first.topicId], 1, 3))

      expect(picked.every(([link]) => link.topicId.id === second.topicId)).toBe(true)
      await expect(topics().getRandomTopics(forecastId, [first.topicId, second.topicId], 1, 3)).rejects.toMatchObject({
        code: NOT_ENOUGH
      })
    })

    it('[AC5a] fails when fewer topics qualify than the test needs, without returning a short list', async () => {
      await addTopic()
      await addTopic()

      await expect(topics().getRandomTopics(forecastId, [], 3, 3)).rejects.toMatchObject({ code: NOT_ENOUGH })
      expect(await topics().getRandomTopics(forecastId, [], 2, 3)).toHaveLength(2)
    })

    it('[AC5a] ignores topics of another forecast', async () => {
      await addTopic()
      const other = String((await Forecast.create({ name: 'Q2 2026', slug: 'q2-2026', quarter: 2, year: 2026 }))._id)

      await expect(topics().getRandomTopics(other, [], 1, 3)).rejects.toMatchObject({ code: NOT_ENOUGH })
    })
  })

  describe('Part 1 questions', () => {
    it('[AC5a] returns only offered questions of the topic, in their order, without repeats', async () => {
      const topic = await addTopic({ questions: 4, hidden: 3 })

      const picked = await questions().getRandomPart1Questions(topic.linkId, 3)

      expect(picked).toHaveLength(3)
      expect(new Set(picked.map((link: { questionId: string }) => link.questionId)).size).toBe(3)
      const stored = await Question.find({
        _id: { $in: picked.map((link: { questionId: string }) => link.questionId) }
      })
      expect(stored.every((question) => question.status === QUESTION_STATUS.ACTIVE)).toBe(true)
    })

    it('[AC5a] fails when the topic has fewer offered questions than asked', async () => {
      const topic = await addTopic({ questions: 2, hidden: 2 })

      await expect(questions().getRandomPart1Questions(topic.linkId, 3)).rejects.toMatchObject({ code: NOT_ENOUGH })
    })
  })

  describe('Part 2 cue cards', () => {
    it('[AC5a] never picks a cue card with fewer offered Part 3 questions than the test needs', async () => {
      const enough = await addCueCard({ part3: 4 })
      await addCueCard({ part3: 3 })
      await addCueCard({ part3: 2, hidden: 5 })

      const picked = await draws(() => questions().getRandomPart2Question(forecastId, [], 4))

      expect(picked.every((link) => link.questionId === enough.cardId)).toBe(true)
    })

    it('[AC5a] never picks a hidden cue card', async () => {
      const visible = await addCueCard()
      await addCueCard({ cardStatus: QUESTION_STATUS.INACTIVE })
      await addCueCard({ cardStatus: QUESTION_STATUS.DRAFT })

      const picked = await draws(() => questions().getRandomPart2Question(forecastId, [], 4))

      expect(picked.every((link) => link.questionId === visible.cardId)).toBe(true)
    })

    it('[AC5a] excludes cue cards by their bank id and fails when none is left', async () => {
      const first = await addCueCard()
      const second = await addCueCard()

      const picked = await draws(() => questions().getRandomPart2Question(forecastId, [first.cardId], 4))

      expect(picked.every((link) => link.questionId === second.cardId)).toBe(true)
      await expect(
        questions().getRandomPart2Question(forecastId, [first.cardId, second.cardId], 4)
      ).rejects.toMatchObject({ code: NOT_ENOUGH })
    })

    it('[AC5a] ignores Part 3 questions of the same cue card that belong to another forecast', async () => {
      const card = await addCueCard({ part3: 2 })
      const other = new Types.ObjectId()
      for (let index = 0; index < 3; index++) {
        const question = await bankQuestion({ part: PART_KIND.THREE, parentId: card.cardId })
        await ForecastQuestion.create({
          forecastId: other,
          questionId: question._id,
          parentId: card.cardId,
          part: PART_KIND.THREE
        })
      }

      await expect(questions().getRandomPart2Question(forecastId, [], 4)).rejects.toMatchObject({ code: NOT_ENOUGH })
    })
  })

  describe('Part 3 questions', () => {
    it('[AC5a] returns only offered questions of the cue card', async () => {
      const card = await addCueCard({ part3: 4, hidden: 3 })

      const picked = await questions().getRandomPart3Questions(forecastId, card.cardId, 4)

      expect(picked).toHaveLength(4)
      const stored = await Question.find({
        _id: { $in: picked.map((link: { questionId: string }) => link.questionId) }
      })
      expect(stored.every((question) => question.status === QUESTION_STATUS.ACTIVE)).toBe(true)
    })

    it('[AC5a] fails when the cue card has fewer offered questions than asked', async () => {
      const card = await addCueCard({ part3: 3, hidden: 2 })

      await expect(questions().getRandomPart3Questions(forecastId, card.cardId, 4)).rejects.toMatchObject({
        code: NOT_ENOUGH
      })
    })
  })

  describe('the offered rules', () => {
    const offered = [
      ['Part 1 question', { part: PART_KIND.ONE, status: QUESTION_STATUS.ACTIVE }, 'topic ACTIVE', true],
      ['Part 1 question', { part: PART_KIND.ONE, status: QUESTION_STATUS.INACTIVE }, 'topic ACTIVE', false],
      ['Part 1 question', { part: PART_KIND.ONE, status: QUESTION_STATUS.DRAFT }, 'topic ACTIVE', false],
      ['Part 1 question', { part: PART_KIND.ONE, status: QUESTION_STATUS.ACTIVE }, 'topic INACTIVE', false],
      ['Part 1 question', { part: PART_KIND.ONE, status: QUESTION_STATUS.ACTIVE }, 'topic DRAFT', false],
      ['Part 3 question', { part: PART_KIND.THREE, status: QUESTION_STATUS.ACTIVE }, 'cue card ACTIVE', true],
      ['Part 3 question', { part: PART_KIND.THREE, status: QUESTION_STATUS.ACTIVE }, 'cue card INACTIVE', false],
      ['Part 3 question', { part: PART_KIND.THREE, status: QUESTION_STATUS.INACTIVE }, 'cue card ACTIVE', false]
    ] as const

    it.each(offered)('[AC5a] a %s %j under %s is offered: %s', async (_name, question, parent, isOffered) => {
      if (question.part === PART_KIND.ONE) {
        const topicStatus = parent.replace('topic ', '')
        const topic = await addTopic({ questions: 0, topicStatus })
        const created = await bankQuestion({ ...question, topicId: topic.topicId })
        await ForecastQuestion.create({
          forecastId,
          forecastTopicId: topic.linkId,
          questionId: created._id,
          part: PART_KIND.ONE
        })
        const result = await topics()
          .getRandomTopics(forecastId, [], 1, 1)
          .catch(() => [])
        expect(result.length === 1).toBe(isOffered)
      } else {
        const cardStatus = parent.replace('cue card ', '')
        const card = await addCueCard({ part3: 0, cardStatus })
        const created = await bankQuestion({ ...question, parentId: card.cardId })
        await ForecastQuestion.create({
          forecastId,
          questionId: created._id,
          parentId: card.cardId,
          part: PART_KIND.THREE
        })
        const result = await questions()
          .getRandomPart2Question(forecastId, [], 1)
          .catch(() => null)
        expect(result !== null).toBe(isOffered)
      }
    })
  })

  describe('indexes', () => {
    const usesIndex = async (explained: unknown) => JSON.stringify(explained).includes('IXSCAN')

    it('[AC5a, AC8] the first stage of each selector reads through an index', async () => {
      const topicId = new Types.ObjectId()
      const forecast = new Types.ObjectId(forecastId)
      const card = new Types.ObjectId()

      const plans = await Promise.all([
        ForecastTopic.find({ forecastId: forecast, topicId: { $nin: [topicId] } }).explain('queryPlanner'),
        ForecastQuestion.find({ forecastTopicId: topicId, part: PART_KIND.ONE }).explain('queryPlanner'),
        ForecastQuestion.find({ forecastId: forecast, part: PART_KIND.TWO, questionId: { $nin: [card] } }).explain(
          'queryPlanner'
        ),
        ForecastQuestion.find({ forecastId: forecast, part: PART_KIND.THREE, parentId: card }).explain('queryPlanner')
      ])

      for (const plan of plans) expect(await usesIndex(plan)).toBe(true)
    })
  })
})
