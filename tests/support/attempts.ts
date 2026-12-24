import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { oid } from './practice-harness'

type Overrides = Record<string, unknown> & { summary?: object; question?: object }

/** Stores an answer that is already scored, without running the scoring pipeline. */
export const addAnswer = async (userId: string, at: Date, { summary, question, ...fields }: Overrides = {}) => {
  const [created] = await Attempt.insertMany([
    {
      _id: oid(),
      userId,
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
  ])
  await Attempt.collection.updateOne({ _id: created._id }, { $set: { createdAt: at } })
  return String(created._id)
}
