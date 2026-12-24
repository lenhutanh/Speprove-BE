import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import type { CreateInput, Entity } from '~/core/persistence/entity.util'
import { shuffle } from '~/core/utils/random.util'
import {
  CatalogUnitDto,
  CONTENT_DIFFICULTY,
  ContentUnitService,
  FORECAST_MESSAGES,
  PART_KIND,
  QuestionService
} from '../../content/public'
import { VoiceService } from '../../content/voice/voice.service'
import { AttemptService } from '../attempt/attempt.service'
import { toSnapshot } from '../attempt/attempt.util'
import {
  isLevelTest,
  LEVEL_TEST_QUESTIONS,
  LEVEL_TEST_TYPE,
  LevelTestKind,
  MOCK_TEST_STATUS,
  MOCK_TEST_TOKENS
} from './mock-test.constants'
import type { LevelTestDto } from './mock-test.dto'
import type { MockTestItem, MockTestType } from './mock-test.model'
import type { IMockTestRepository } from './mock-test.repository.interface'

type LevelTestDraft = CreateInput<MockTestType>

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
  public async draft(userId: string, kind: LevelTestKind, avoidUnitIds: string[]): Promise<LevelTestDraft> {
    const catalog = await this.contentUnitService.getCatalog()
    if (!catalog) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.NONE_ACTIVE)

    const questionIds = this.pickQuestionIds(catalog.units, avoidUnitIds)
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
      type: kind,
      items: items as unknown as MockTestItem[]
    }
  }

  public async create(draft: LevelTestDraft): Promise<LevelTestDto> {
    return this.toDto(await this.mockTestRepository.create(draft), 0)
  }

  public async getById(id: string): Promise<LevelTestDto | null> {
    const test = await this.mockTestRepository.findById(id)
    if (!test) return null
    const [dto] = await this.toDtos([test])
    return dto
  }

  /** The finished tests of a learner, oldest first. */
  public async listCompleted(userId: string): Promise<LevelTestDto[]> {
    const tests = await this.mockTestRepository.findMany(
      { userId, type: { $in: Object.values(LEVEL_TEST_TYPE) }, status: MOCK_TEST_STATUS.COMPLETED },
      { sort: { finishedAt: 1 }, limit: MAX_READ }
    )
    return await this.toDtos(tests)
  }

  private async toDtos(tests: Entity<MockTestType>[]): Promise<LevelTestDto[]> {
    const completed = tests.filter((test) => test.status === MOCK_TEST_STATUS.COMPLETED).map((test) => test.id)
    const wordless = await this.attemptService.countWordless(completed)
    return tests.map((test) => this.toDto(test, wordless.get(test.id) ?? 0))
  }

  private pickQuestionIds(units: CatalogUnitDto[], avoidUnitIds: string[]): string[] {
    const topic = this.pickUnit(units, PART_KIND.ONE, LEVEL_TEST_QUESTIONS.part1, avoidUnitIds)
    const cueCard = this.pickUnit(units, PART_KIND.TWO, 1 + LEVEL_TEST_QUESTIONS.part3, avoidUnitIds)
    return [
      ...this.sample(this.questionsOf(topic, PART_KIND.ONE), LEVEL_TEST_QUESTIONS.part1),
      cueCard.id,
      ...this.sample(this.questionsOf(cueCard, PART_KIND.THREE), LEVEL_TEST_QUESTIONS.part3)
    ]
  }

  private pickUnit(units: CatalogUnitDto[], part: number, minQuestions: number, avoidUnitIds: string[]) {
    const usable = shuffle(units.filter((unit) => unit.part === part && unit.questions.length >= minQuestions))
    const fresh = usable.filter((unit) => !avoidUnitIds.includes(unit.id))
    const isMedium = (unit: CatalogUnitDto) => unit.difficulty === CONTENT_DIFFICULTY.MEDIUM

    const picked = fresh.find(isMedium) ?? fresh[0] ?? usable.find(isMedium) ?? usable[0]
    if (!picked) throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.NOT_ENOUGH_CONTENT)
    return picked
  }

  private questionsOf(unit: CatalogUnitDto, part: number): string[] {
    return unit.questions.filter((question) => question.part === part).map((question) => question.questionId)
  }

  private sample(ids: string[], size: number): string[] {
    const picked = new Set(shuffle(ids).slice(0, size))
    return ids.filter((id) => picked.has(id))
  }

  private toDto(test: Entity<MockTestType>, wordless: number): LevelTestDto {
    if (!isLevelTest(test.type)) throw new Error(`Mock test ${test.id} is not a level test`)
    return {
      id: test.id,
      kind: test.type,
      status: test.status,
      result: test.result ?? null,
      answers: test.items.length,
      wordless,
      finishedAt: test.finishedAt ?? null
    }
  }
}
