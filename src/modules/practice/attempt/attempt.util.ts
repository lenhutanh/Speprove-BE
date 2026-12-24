import type { QuestionSummaryDto } from '../../content/public'
import type { AttemptSummary, QuestionSnapshot } from './attempt.model'

export const toSnapshot = (summary: QuestionSummaryDto): QuestionSnapshot => ({
  content: summary.content,
  part: summary.part,
  topicId: summary.topicId,
  topicName: summary.topicName,
  category: summary.category,
  bulletPoints: summary.bulletPoints ?? [],
  parentId: summary.parentId,
  parentContent: summary.parentContent
})

// A silent answer is still scored, with the lowest band and an empty transcript
export const isWordless = (summary?: Pick<AttemptSummary, 'transcriptPreview'> | null): boolean =>
  summary?.transcriptPreview === ''

export const buildQuestionPrompt = (
  question: Pick<QuestionSnapshot, 'content' | 'part' | 'bulletPoints' | 'parentContent'>
) => {
  if (question.part === 2) {
    const bullets = (question.bulletPoints ?? []).map((bullet) => `- ${bullet}`).join('\n')
    return `${question.content}\n${bullets}`
  }

  if (question.part === 3 && question.parentContent) {
    return `PART 2 TOPIC (context): ${question.parentContent}\n\nPART 3 QUESTION: ${question.content}`
  }

  return question.content
}
