import type { ScoreField } from './attempt/attempt.type'
import type { MockTestKind } from './mock-test/mock-test.constants'

export type ScoredAnswerDto = {
  id: string
  questionId: string
  part: number
  mockTestId: string | null
  summary: Record<ScoreField, number | null>
  isWordless: boolean
  submittedAt: Date
}

/** The newest scored answer with words to one question. */
export type LatestAnswerDto = ScoredAnswerDto & {
  /** The topic of a Part 1 question, the cue card of a Part 2 or Part 3 question */
  unitId: string | null
  content: string
}

export type CompletedMockTestDto = {
  id: string
  type: MockTestKind
  overall: number | null
  answers: number
  finishedAt: Date
}
