import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { QuestionVocabularyType } from './question-vocabulary.model'

export interface IQuestionVocabularyRepository extends IBaseRepository<QuestionVocabularyType> {
  findVocabularyIds(questionId: string): Promise<string[]>
  findQuestionIds(vocabularyIds: string[]): Promise<Map<string, string[]>>
  replace(vocabularyId: string, questionIds: string[]): Promise<void>
}
