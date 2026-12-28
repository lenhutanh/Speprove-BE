import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import type { CreateInput, Entity } from '~/core/persistence/entity.util'
import { CatalogUnitDto, ContentUnitService, FORECAST_MESSAGES, QuestionService } from '../../content/public'
import { VoiceService } from '../../content/voice/voice.service'
import { AttemptService } from '../attempt/attempt.service'
import { toSnapshot } from '../attempt/attempt.util'
import { notEnough, pickMilestone, pickPlacement, Practiced } from './level-test.util'
import { isLevelTest, LEVEL_TEST_TYPE, MOCK_TEST_STATUS, MOCK_TEST_TOKENS } from './mock-test.constants'
import type { LevelTestDto } from './mock-test.dto'
import type { MockTestItem, MockTestType } from './mock-test.model'
import type { IMockTestRepository } from './mock-test.repository.interface'
import { isExpired } from './mock-test.util'

type LevelTestDraft = CreateInput<MockTestType>

export type LevelTestRequest =
  | { kind: typeof LEVEL_TEST_TYPE.PLACEMENT; practiced: Practiced }
  | { kind: typeof LEVEL_TEST_TYPE.MILESTONE; practiced: Practiced; themeIds: string[] }
  /** The learning path knows which questions belong to the stage */
  | { kind: typeof LEVEL_TEST_TYPE.MINI; questionIds: string[] }

@singleton()
export class LevelTestService {
  constructor(
    @inject(MOCK_TEST_TOKENS.IMockTestRepository) private readonly mockTestRepository: IMockTestRepository,
    private readonly attemptService: AttemptService,
    private readonly contentUnitService: ContentUnitService,
    private readonly questionService: QuestionService,
    private readonly voiceService: VoiceService
  ) {}

  /** Picks the questions. It reads in parallel, so it stays outside the transaction that calls `create`. */
  public async draft(userId: string, request: LevelTestRequest): Promise<LevelTestDraft> {
    const catalog = await this.contentUnitService.getCatalog()
    if (!catalog) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.NONE_ACTIVE)

    const questionIds = this.pickQuestionIds(catalog.units, request)
    const [voice, summaries] = await Promise.all([
      this.voiceService.getRandomVoice(),
      this.questionService.getSummaries(questionIds)
    ])
    const items = summaries.map((summary, order) => ({
      order,
      part: summary.part,
      questionId: summary.id,
      question: toSnapshot(summary)
    }))

    return {
      userId,
      forecastId: catalog.forecastId,
      voiceId: voice.id,
      type: request.kind,
      items: items as unknown as MockTestItem[]
    }
  }

  public async create(draft: LevelTestDraft): Promise<LevelTestDto> {
    return this.toDto(await this.mockTestRepository.create(draft), 0, false)
  }

  public async getById(id: string): Promise<LevelTestDto | null> {
    const test = await this.mockTestRepository.findById(id)
    if (!test) return null
    const [dto] = await this.toDtos([test])
    return dto
  }

  /** The finished tests that measured a band, oldest first. A Mini test measures none. */
  public async listCompleted(userId: string): Promise<LevelTestDto[]> {
    const type = { $in: [LEVEL_TEST_TYPE.PLACEMENT, LEVEL_TEST_TYPE.MILESTONE] }
    const tests = await this.mockTestRepository.findMany(
      { userId, type, status: MOCK_TEST_STATUS.COMPLETED },
      { sort: { finishedAt: 1 }, limit: MAX_READ }
    )
    return await this.toDtos(tests)
  }

  private async toDtos(tests: Entity<MockTestType>[]): Promise<LevelTestDto[]> {
    const completed = tests.filter((test) => test.status === MOCK_TEST_STATUS.COMPLETED).map((test) => test.id)
    const summaries = await this.attemptService.summarizeWordless(completed)
    return tests.map((test) => {
      const summary = summaries.get(test.id)
      const parts = [...new Set(test.items.map((item) => item.part))]
      const hasSilentPart =
        test.status === MOCK_TEST_STATUS.COMPLETED &&
        summary !== undefined &&
        parts.some((part) => !summary.spokenParts.has(part))
      return this.toDto(test, summary?.wordless ?? 0, hasSilentPart)
    })
  }

  private pickQuestionIds(units: CatalogUnitDto[], request: LevelTestRequest): string[] {
    switch (request.kind) {
      case LEVEL_TEST_TYPE.PLACEMENT:
        return pickPlacement(units, request.practiced)
      case LEVEL_TEST_TYPE.MILESTONE:
        return pickMilestone(units, request.practiced, request.themeIds)
      case LEVEL_TEST_TYPE.MINI:
        if (request.questionIds.length === 0) throw notEnough()
        return request.questionIds
    }
  }

  private toDto(test: Entity<MockTestType>, wordless: number, hasSilentPart: boolean): LevelTestDto {
    if (!isLevelTest(test.type)) throw new Error(`Mock test ${test.id} is not a level test`)
    return {
      id: test.id,
      kind: test.type,
      status: test.status,
      result: test.result ?? null,
      answers: test.items.length,
      wordless,
      hasSilentPart,
      finishedAt: test.finishedAt ?? null,
      isExpired: isExpired(test)
    }
  }
}
