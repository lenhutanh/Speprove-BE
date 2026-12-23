import { container } from 'tsyringe'
import { GroupRepository } from './group.repository'
import { GROUP_TOKENS } from '~/modules/account/group/group.constants'

export const registerGroupModule = () => {
  container.registerSingleton(GROUP_TOKENS.IGroupRepository, GroupRepository)
}
