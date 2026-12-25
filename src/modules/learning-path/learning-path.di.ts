import { container } from 'tsyringe'
import { LEARNING_PATH_TOKENS } from './learning-path.constants'
import { LearningPathRepository } from './learning-path.repository'
import { LearningStageRepository } from './learning-stage.repository'
import { LearningWeekRepository } from './learning-week.repository'

export const registerLearningPathModule = () => {
  container.registerSingleton(LEARNING_PATH_TOKENS.ILearningPathRepository, LearningPathRepository)
  container.registerSingleton(LEARNING_PATH_TOKENS.ILearningWeekRepository, LearningWeekRepository)
  container.registerSingleton(LEARNING_PATH_TOKENS.ILearningStageRepository, LearningStageRepository)
}
