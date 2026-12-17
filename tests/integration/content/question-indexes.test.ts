import { Types } from 'mongoose'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Question } from '~/modules/content/question/question.model'
import { normalizeQuestionContent } from '~/modules/content/question/question.util'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'

const TOPICS = 100
const PER_TOPIC = 30

describe('question indexes', () => {
  const topicIds = Array.from({ length: TOPICS }, () => new Types.ObjectId())
  const cueCardId = new Types.ObjectId()

  beforeAll(async () => {
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await Question.syncIndexes()
    const part1 = topicIds.flatMap((topicId, t) =>
      Array.from({ length: PER_TOPIC }, (_, q) => {
        const content = `Topic ${t} question ${q}?`
        return { part: 1, topicId, content, normalizedContent: normalizeQuestionContent(content), status: 'ACTIVE' }
      })
    )
    const part3 = Array.from({ length: PER_TOPIC }, (_, q) => {
      const content = `Part 3 question ${q}?`
      return {
        part: 3,
        parentId: cueCardId,
        content,
        normalizedContent: normalizeQuestionContent(content),
        status: 'ACTIVE'
      }
    })
    await Question.collection.insertMany([...part1, ...part3])
  })

  const examined = async (filter: object) => {
    const plan = await Question.find(filter).explain('executionStats')
    return {
      keys: plan.executionStats.totalKeysExamined,
      docs: plan.executionStats.totalDocsExamined,
      found: plan.executionStats.nReturned,
      plan: JSON.stringify(plan.queryPlanner.winningPlan)
    }
  }

  it('[admin-bank AC32] reads the Part 1 questions of a topic through an index, not the whole bank', async () => {
    const result = await examined({ part: 1, topicId: topicIds[0] })

    expect(result.plan).toContain('IXSCAN')
    expect(result.plan).not.toContain('COLLSCAN')
    expect(result.docs).toBe(PER_TOPIC)
  })

  it('[admin-bank AC32] reads the Part 3 questions of a cue card through an index', async () => {
    const result = await examined({ part: 3, parentId: cueCardId })

    expect(result.plan).toContain('IXSCAN')
    expect(result.docs).toBe(PER_TOPIC)
  })

  it('[admin-bank AC32] looks up the import texts of one topic through the unique scope index', async () => {
    const normalized = Array.from({ length: PER_TOPIC }, (_, q) => normalizeQuestionContent(`Topic 7 question ${q}?`))
    const result = await examined({
      $or: [{ part: 1, topicId: topicIds[7], parentId: null, normalizedContent: { $in: normalized } }]
    })

    expect(result.plan).toContain('IXSCAN')
    expect(result.plan).not.toContain('COLLSCAN')
    expect(result.docs).toBeLessThanOrEqual(PER_TOPIC)
  })
})
