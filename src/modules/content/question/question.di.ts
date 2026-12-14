import { container } from 'tsyringe'
import { QUESTION_TOKENS } from './question.constants'
import { QuestionRepository } from './question.repository'

export const registerQuestionModule = () => {
  container.registerSingleton(QUESTION_TOKENS.IQuestionRepository, QuestionRepository)
}
