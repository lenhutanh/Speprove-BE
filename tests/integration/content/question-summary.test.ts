import { container } from 'tsyringe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PART_KIND } from '~/modules/content/question/question.constants'
import { Part1Question, Part2Question, Part3Question } from '~/modules/content/question/question.model'
import { QuestionService } from '~/modules/content/question/question.service'
import { Topic } from '~/modules/content/topic/topic.model'
import { startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'

describe('question summary for another module', () => {
  let questions: QuestionService

  beforeAll(async () => {
    setupTestContainer()
    questions = container.resolve(QuestionService)
    await startMongo()
  })
  afterAll(stopMongo)

  it('gives the topic name of a part 1 question and the parent content of a part 3 question', async () => {
    const topic = await Topic.create({ name: 'Hometown', slug: 'hometown', status: 1 })
    const part1 = await Part1Question.create({
      content: 'Where is your hometown?',
      part: PART_KIND.ONE,
      topicId: topic._id
    })
    const part2 = await Part2Question.create({
      content: 'Describe a place',
      part: PART_KIND.TWO,
      category: 'place',
      bulletPoints: ['where it is']
    })
    const part3 = await Part3Question.create({
      content: 'Why do people travel?',
      part: PART_KIND.THREE,
      parentId: part2._id
    })

    expect(await questions.getSummary(part1.id)).toMatchObject({ topicName: 'Hometown', parentContent: null })
    expect(await questions.getSummary(part2.id)).toMatchObject({ category: 'place', bulletPoints: ['where it is'] })
    expect(await questions.getSummary(part3.id)).toMatchObject({ topicName: null, parentContent: 'Describe a place' })
  })
})
