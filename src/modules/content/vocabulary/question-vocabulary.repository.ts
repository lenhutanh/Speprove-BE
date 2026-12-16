import { BaseRepository } from '~/core/persistence/base.repository'
import { QuestionVocabulary, QuestionVocabularyType } from './question-vocabulary.model'
import { IQuestionVocabularyRepository } from './question-vocabulary.repository.interface'

export class QuestionVocabularyRepository
  extends BaseRepository<QuestionVocabularyType>
  implements IQuestionVocabularyRepository
{
  constructor() {
    super(QuestionVocabulary)
  }

  public async findVocabularyIds(questionId: string): Promise<string[]> {
    const ids = await this.model.distinct('vocabularyId', { questionId })
    return ids.map(String)
  }

  public async findQuestionIds(vocabularyIds: string[]): Promise<Map<string, string[]>> {
    const links = await this.model
      .find({ vocabularyId: { $in: vocabularyIds } })
      .select('vocabularyId questionId')
      .lean()

    const byWord = new Map<string, string[]>()
    for (const link of links) {
      const wordId = String(link.vocabularyId)
      byWord.set(wordId, [...(byWord.get(wordId) ?? []), String(link.questionId)])
    }
    return byWord
  }

  public async replace(vocabularyId: string, questionIds: string[]): Promise<void> {
    await this.hardDeleteMany({ vocabularyId })
    if (!questionIds.length) return
    await this.bulkWrite(
      questionIds.map((questionId) => ({ insertOne: { document: { vocabularyId, questionId } as never } }))
    )
  }
}
