import { inject, singleton } from 'tsyringe'
import { ContentUnitService } from '~/modules/content/public'
import { ATTEMPT_TOKENS } from './attempt.constants'
import type { PracticeSummaryDto } from './attempt.dto'
import type { IAttemptRepository } from './attempt.repository.interface'
import type { PracticeSummaryQueryType } from './attempt.type'

@singleton()
export class PracticeSummaryService {
  constructor(
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    private readonly contentUnitService: ContentUnitService
  ) {}

  public async getSummary(userId: string, { forecastId }: PracticeSummaryQueryType): Promise<PracticeSummaryDto> {
    const units = await this.contentUnitService.getReadableUnits(forecastId)
    const questionIds = units.flatMap((unit) => unit.questions.map(({ questionId }) => questionId))
    const questions = await this.attemptRepository.summarizeQuestions(userId, questionIds)
    const practiced = new Set(questions.map(({ questionId }) => questionId))

    return {
      total: questionIds.length,
      practiced: practiced.size,
      units: units.map(({ id, questions: ofUnit }) => ({
        unitId: id,
        total: ofUnit.length,
        practiced: ofUnit.filter(({ questionId }) => practiced.has(questionId)).length
      })),
      questions
    }
  }
}
