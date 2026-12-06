import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { GroupType } from './group.model'

export type IGroupRepository = IBaseRepository<GroupType>
