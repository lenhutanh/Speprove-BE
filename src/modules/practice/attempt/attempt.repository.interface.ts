import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { AttemptType } from './attempt.model'

export type IAttemptRepository = IBaseRepository<AttemptType>
