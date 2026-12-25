import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Question } from '~/modules/content/question/question.model'
import { normalizeQuestionContent } from '~/modules/content/question/question.util'
import { Topic } from '~/modules/content/topic/topic.model'
import { assignThemes } from '~/scripts/assign-themes'
import { addTheme } from '../../support/content'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'

const card = (content: string) => ({
  content,
  normalizedContent: normalizeQuestionContent(content),
  part: 2,
  category: 'PLACE'
})

describe('[learning-path-v2 AC2] themes and difficulties of content that exists', () => {
  let travel: string

  beforeAll(async () => {
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    travel = (await addTheme('travel')).id
    await addTheme('arts', { order: 2 })
    await Topic.collection.insertMany([
      { name: 'Holidays', slug: 'holidays', status: 'ACTIVE' },
      { name: 'Music', slug: 'music', status: 'ACTIVE' }
    ])
    await Question.create(card('Describe a place you visited'))
  })

  const file = {
    topics: [{ name: 'Holidays', theme: 'travel', difficulty: 'EASY' }],
    cueCards: [{ content: ' describe a place  you visited', theme: 'travel', difficulty: 'HARD' }]
  }
  const stored = async () => {
    const topic = await Topic.findOne({ slug: 'holidays' }).lean()
    const cueCard = await Question.findOne({ part: 2 }).lean<{ themeId: unknown; difficulty: string }>()
    return [topic, cueCard].map((item) => [item?.themeId ? String(item.themeId) : null, item?.difficulty])
  }

  it('only reports without apply', async () => {
    const report = await assignThemes(file, { apply: false })

    expect(report).toEqual({
      topics: { changed: ['Holidays'], unchanged: 0, missing: [] },
      cueCards: { changed: ['Describe a place you visited'], unchanged: 0, missing: [] }
    })
    expect(await stored()).toEqual([
      [null, undefined],
      [null, 'MEDIUM']
    ])
  })

  it('writes theme and difficulty, leaves other content alone and has nothing to do the second time', async () => {
    await assignThemes(file, { apply: true })

    expect(await stored()).toEqual([
      [travel, 'EASY'],
      [travel, 'HARD']
    ])
    expect(await Topic.findOne({ slug: 'music' }).lean()).not.toHaveProperty('themeId')
    expect(await assignThemes(file, { apply: true })).toEqual({
      topics: { changed: [], unchanged: 1, missing: [] },
      cueCards: { changed: [], unchanged: 1, missing: [] }
    })
  })

  it('names what the database does not have and writes the rest', async () => {
    const report = await assignThemes(
      { ...file, topics: [...file.topics, { name: 'Rain', theme: 'travel', difficulty: 'EASY' }] },
      { apply: true }
    )

    expect(report.topics).toEqual({ changed: ['Holidays'], unchanged: 0, missing: ['Rain'] })
  })

  it('refuses an unknown theme, an unknown difficulty or a repeated item before it writes', async () => {
    const bad = [
      { ...file, topics: [{ name: 'Music', theme: 'nope', difficulty: 'EASY' }] },
      { ...file, topics: [{ name: 'Music', theme: 'arts', difficulty: 'NOPE' }] },
      { ...file, topics: [...file.topics, ...file.topics] },
      { ...file, cueCards: [...file.cueCards, ...file.cueCards] }
    ]

    for (const input of bad) await expect(assignThemes(input, { apply: true })).rejects.toThrow()
    expect(await stored()).toEqual([
      [null, undefined],
      [null, 'MEDIUM']
    ])
  })
})
