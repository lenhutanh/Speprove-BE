import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { PermissionType } from './permission.model'

export type IPermissionRepository = IBaseRepository<PermissionType>
