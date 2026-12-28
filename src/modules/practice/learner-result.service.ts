import { inject, singleton } from 'tsyringe'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { ATTEMPT_STATUS, ATTEMPT_TOKENS } from './attempt/attempt.constants'
import type { AttemptSummary } from './attempt/attempt.model'
import type { IAttemptRepository } from './attempt/attempt.repository.interface'
import { isWordless } from './attempt/attempt.util'
import type { CompletedMockTestDto, LatestAnswerDto, ScoredAnswerDto } from './learner-result.dto'
import { MOCK_TEST_STATUS, MOCK_TEST_TOKENS, MOCK_TEST_TYPE, MockTestKind } from './mock-test/mock-test.constants'
import type { IMockTestRepository } from './mock-test/mock-test.repository.interface'

const toBands = (summary?: AttemptSummary | null): ScoredAnswerDto['summary'] => ({
  overall: summary?.overall ?? null,
  fluency: summary?.fluency ?? null,
  pronunciation: summary?.pronunciation ?? null,
  lexical: summary?.lexical ?? null,
  grammar: summary?.grammar ?? null
})

type ScoredFilter = { since?: Date; limit?: number; withWords?: boolean }

@singleton()
export class LearnerResultService {
  constructor(
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    @inject(MOCK_TEST_TOKENS.IMockTestRepository) private readonly mockTestRepository: IMockTestRepository
  ) {}

  public async listScored(userId: string, filter: ScoredFilter = {}): Promise<ScoredAnswerDto[]> {
    const { since, limit = MAX_READ, withWords = false } = filter
    return await this.findScored(
      {
        userId,
        ...(since && { createdAt: { $gte: since } }),
        ...(withWords && { 'summary.transcriptPreview': { $ne: '' } })
      },
      limit
    )
  }

  /**
   * One answer for each question the learner has spoken, however often it was repeated. The newest first.
   * `exceptTestId` leaves out the answers of one test, so what was spoken before it is seen again.
   */
  public async listLatestAnswers(
    userId: string,
    { exceptTestId }: { exceptTestId?: string } = {}
  ): Promise<LatestAnswerDto[]> {
    const answers = await this.attemptRepository.listLatestAnswers(userId, exceptTestId)
    return answers.map((answer) => ({ ...answer, summary: toBands(answer.summary), isWordless: false }))
  }

  /** When the learner last sent an answer, scored or not. */
  public async findLastAnswerAt(userId: string): Promise<Date | null> {
    const last = await this.attemptRepository.findOne({ userId }, { sort: { createdAt: -1 }, select: 'createdAt' })
    return last?.createdAt ?? null
  }

  /** The scored answers with words of one test. */
  public async listByTest(mockTestId: string): Promise<ScoredAnswerDto[]> {
    return await this.findScored({ mockTestId, 'summary.transcriptPreview': { $ne: '' } }, MAX_READ)
  }

  /** The question of every answer that waits for its score, the oldest first. */
  public async listQuestionsBeingScored(userId: string): Promise<string[]> {
    const attempts = await this.attemptRepository.findMany(
      { userId, status: { $in: [ATTEMPT_STATUS.PENDING, ATTEMPT_STATUS.SCORING] } },
      { sort: { createdAt: 1 }, limit: MAX_READ, select: 'questionId' }
    )
    return attempts.map((attempt) => attempt.questionId)
  }

  public async listCompletedMockTests(userId: string, since: Date): Promise<CompletedMockTestDto[]> {
    const tests = await this.mockTestRepository.findMany(
      {
        userId,
        type: { $in: Object.values(MOCK_TEST_TYPE) },
        status: MOCK_TEST_STATUS.COMPLETED,
        finishedAt: { $gte: since }
      },
      { sort: { finishedAt: 1 }, limit: MAX_READ, select: 'type result.overall finishedAt items.order' }
    )
    return tests.map((test) => ({
      id: test.id,
      type: test.type as MockTestKind,
      overall: test.result?.overall ?? null,
      answers: test.items.length,
      finishedAt: test.finishedAt as Date
    }))
  }

  private async findScored(
    where: Parameters<IAttemptRepository['findMany']>[0],
    limit: number
  ): Promise<ScoredAnswerDto[]> {
    const attempts = await this.attemptRepository.findMany(
      { ...where, status: ATTEMPT_STATUS.DONE },
      { sort: { createdAt: -1, _id: -1 }, limit }
    )
    return attempts.map((attempt) => ({
      id: attempt.id,
      questionId: attempt.questionId,
      part: attempt.part,
      mockTestId: attempt.mockTestId ?? null,
      summary: toBands(attempt.summary),
      isWordless: isWordless(attempt.summary),
      submittedAt: attempt.createdAt
    }))
  }
}
