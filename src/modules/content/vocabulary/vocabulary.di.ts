import { container } from 'tsyringe'
import { QuestionVocabularyRepository } from './question-vocabulary.repository'
import { VOCABULARY_TOKENS } from './vocabulary.constants'
import { VocabularyRepository } from './vocabulary.repository'

export const registerVocabularyModule = () => {
  container.registerSingleton(VOCABULARY_TOKENS.IVocabularyRepository, VocabularyRepository)
  container.registerSingleton(VOCABULARY_TOKENS.IQuestionVocabularyRepository, QuestionVocabularyRepository)
}
