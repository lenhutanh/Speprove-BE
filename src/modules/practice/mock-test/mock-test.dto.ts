import type { AttemptResponseDto, QuestionSnapshotDto } from '../attempt/attempt.dto'
import type { LevelTestKind, MockTestStatus } from './mock-test.constants'
import type { MockTestResults } from './mock-test.type'

export type MockTestResultDto = {
  overall: number | null
  average: number | null
  fluency: number | null
  pronunciation: number | null
  lexical: number | null
  grammar: number | null
  confidence: number | null
  estimated: boolean
  byPart: {
    part: number
    overall: number | null
    fluency: number | null
    pronunciation: number | null
    lexical: number | null
    grammar: number | null
  }[]
}

export type MockTestItemDto = {
  order: number
  part: number
  questionId: string
  question: QuestionSnapshotDto
  note?: string
}

export type MockTestResponseDto = {
  id: string
  userId: string
  forecastId: string
  voiceId: string
  type: string
  status: MockTestStatus
  currentQuestionIndex: number
  totalQuestions: number
  items?: MockTestItemDto[]
  result?: MockTestResultDto
  failures: { attemptId: string; stage: string; code: string }[]
  startedAt: Date
  finishedAt?: Date
  refundedAt?: Date
  /** Only for an open milestone test */
  expiresAt?: Date
  attempts?: AttemptResponseDto[]
}

export type MockTestStatsDto = MockTestResults

export type LevelTestDto = {
  id: string
  kind: LevelTestKind
  status: MockTestStatus
  result: MockTestResultDto | null
  answers: number
  wordless: number
  /** True when at least one part of the test had no answer with words */
  hasSilentPart?: boolean
  finishedAt: Date | null
  /** An open milestone test that was not finished in time */
  isExpired: boolean
}
