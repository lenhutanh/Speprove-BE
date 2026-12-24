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

export type CompletedMockTestDto = {
  id: string
  type: MockTestKind
  overall: number | null
  finishedAt: Date
}
