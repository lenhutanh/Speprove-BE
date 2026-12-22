import { container } from 'tsyringe'
import { PermissionGroupRepository } from './permission-group.repository'
import { PERMISSION_GROUP_TOKENS } from '~/modules/account/permission-group/permission-group.constants'

export const registerPermissionGroupModule = () => {
  container.registerSingleton(PERMISSION_GROUP_TOKENS.IPermissionGroupRepository, PermissionGroupRepository)
}
