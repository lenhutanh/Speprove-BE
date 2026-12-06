import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { PermissionType } from './permission.model'

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface IPermissionRepository extends IBaseRepository<PermissionType> {}
