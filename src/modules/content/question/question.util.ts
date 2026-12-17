import { Entity } from '~/core/persistence/entity.util'
import { TOPIC_STATUS, TopicStatus } from '../topic/topic.constants'
import { PART_KIND, QUESTION_STATUS, QuestionStatus } from './question.constants'
import type { Part2QuestionType, Part3QuestionType } from './question.model'
import type { CreateQuestionBodyType } from './question.type'

export type QuestionWithContext = Omit<Entity<Part2QuestionType & Part3QuestionType>, 'topicId' | 'parentId'> & {
  topicId?: { id: string; name: string; status: TopicStatus } | null
  parentId?: { id: string; content: string; status: QuestionStatus } | null
}

export const cleanQuestionContent = (content: string): string => content.trim().replace(/\s+/g, ' ')

export const normalizeQuestionContent = (content: string): string => cleanQuestionContent(content).toLowerCase()

// Where the content of a question must be unique: in its topic, among the cue cards, or under its cue card
export const questionScope = (data: CreateQuestionBodyType) => ({
  part: data.part,
  ...(data.part === PART_KIND.ONE && { topicId: data.topicId }),
  ...(data.part === PART_KIND.THREE && { parentId: data.parentId })
})

export const isOfferedQuestion = (question: QuestionWithContext): boolean => {
  if (question.status !== QUESTION_STATUS.ACTIVE) return false
  if (question.part === PART_KIND.ONE) return question.topicId?.status === TOPIC_STATUS.ACTIVE
  if (question.part === PART_KIND.THREE) return question.parentId?.status === QUESTION_STATUS.ACTIVE
  return true
}
