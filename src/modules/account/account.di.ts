import { container } from 'tsyringe'
import { ACCOUNT_TOKENS } from './account.constants'
import { AccountRepository } from './account.repository'
import { registerGroupModule } from './group/group.di'
import { registerPermissionGroupModule } from './permission-group/permission-group.di'
import { registerPermissionModule } from './permission/permission.di'

export const registerAccountModule = () => {
  container.registerSingleton(ACCOUNT_TOKENS.IAccountRepository, AccountRepository)
  registerGroupModule()
  registerPermissionGroupModule()
  registerPermissionModule()
}
