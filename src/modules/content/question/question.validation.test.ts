import { describe, expect, it } from 'vitest'
import { QUESTION_LIMITS } from './question.constants'
import { importQuestionsSchema } from './question.validation'

const id = 'a'.repeat(24)
const parse = (body: object) => importQuestionsSchema.safeParse({ body })

describe('importQuestionsSchema', () => {
  it('takes Part 1 questions of a topic and Part 3 questions of a cue card', () => {
    expect(parse({ part: 1, topicId: id, contents: ['Do you sing?'] }).success).toBe(true)
    expect(parse({ part: 3, parentId: id, contents: ['Why?'] }).success).toBe(true)
  })

  it('refuses Part 2, a part with the wrong parent field and a bad id', () => {
    expect(parse({ part: 2, topicId: id, contents: ['Ok?'] }).success).toBe(false)
    expect(parse({ part: 1, parentId: id, contents: ['Ok?'] }).success).toBe(false)
    expect(parse({ part: 3, parentId: 'nope', contents: ['Ok?'] }).success).toBe(false)
  })

  it('bounds the list and every text, after trimming', () => {
    const many = (count: number) => Array.from({ length: count }, (_, i) => `Question ${i}`)
    const send = (contents: string[]) => parse({ part: 1, topicId: id, contents })

    expect(send([]).success).toBe(false)
    expect(send(many(QUESTION_LIMITS.IMPORT_MAX)).success).toBe(true)
    expect(send(many(QUESTION_LIMITS.IMPORT_MAX + 1)).success).toBe(false)
    expect(send(['   ']).success).toBe(false)
    expect(send(['a'.repeat(QUESTION_LIMITS.CONTENT_MAX)]).success).toBe(true)
    expect(send(['a'.repeat(QUESTION_LIMITS.CONTENT_MAX + 1)]).success).toBe(false)
  })

  it('names the index of a repeated text, ignoring case and outer spaces', () => {
    const result = parse({ part: 1, topicId: id, contents: ['Do you sing?', 'Other?', ' do you SING? '] })

    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(['body', 'contents', 2])
  })

  it('drops fields it does not know', () => {
    const result = parse({ part: 1, topicId: id, contents: ['Ok?'], status: 'INACTIVE' })

    expect(result.data?.body).not.toHaveProperty('status')
  })
})
