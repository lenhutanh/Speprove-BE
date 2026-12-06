import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { GroupType } from './group.model'

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface IGroupRepository extends IBaseRepository<GroupType> {}
