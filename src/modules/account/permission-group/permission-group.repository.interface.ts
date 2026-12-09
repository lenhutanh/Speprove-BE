import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { PermissionGroupType } from './permission-group.model'

export type IPermissionGroupRepository = IBaseRepository<PermissionGroupType>
