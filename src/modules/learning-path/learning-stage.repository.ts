import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import { LearningStage, LearningStageType } from './learning-stage.model'
import type { ILearningStageRepository } from './learning-stage.repository.interface'

@singleton()
export class LearningStageRepository extends BaseRepository<LearningStageType> implements ILearningStageRepository {
  constructor() {
    super(LearningStage)
  }
}
