import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { PermissionGroupType } from './permission-group.model'

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface IPermissionGroupRepository extends IBaseRepository<PermissionGroupType> {}
