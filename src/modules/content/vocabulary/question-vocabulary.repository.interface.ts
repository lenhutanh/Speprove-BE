import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { QuestionVocabularyType } from './question-vocabulary.model'

export type QuestionVocabularyLink = { vocabularyId: string; questionId: string }

export interface IQuestionVocabularyRepository extends IBaseRepository<QuestionVocabularyType> {
  findVocabularyIds(questionId: string): Promise<string[]>
  findQuestionIds(vocabularyIds: string[]): Promise<Map<string, string[]>>
  replace(vocabularyId: string, questionIds: string[]): Promise<void>
  countByQuestionIds(questionIds: string[]): Promise<Map<string, number>>
  countActiveByQuestionIds(questionIds: string[]): Promise<Map<string, number>>
  addLinks(links: QuestionVocabularyLink[]): Promise<number>
  removeLink(link: QuestionVocabularyLink): Promise<boolean>
}
