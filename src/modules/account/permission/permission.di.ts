import { container } from 'tsyringe'
import { PermissionRepository } from './permission.repository'
import { PERMISSION_TOKENS } from '~/modules/account/permission/permission.constants'

export const registerPermissionModule = () => {
  container.registerSingleton(PERMISSION_TOKENS.IPermissionRepository, PermissionRepository)
}
