import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IGroupRepository } from './group.repository.interface'
import { CreateGroupBodyType, UpdateGroupBodyType } from './group.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'

@singleton()
export class GroupService {
  constructor(@inject(TOKENS.IGroupRepository) private readonly groupRepository: IGroupRepository) {}
  public async createNew(data: CreateGroupBodyType) {
    const existed = await this.groupRepository.findOne({ name: data.name })
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Group name already exists')
    }

    const createData = {
      ...data,
      permissionIds: data.permissionIds ?? []
    }
    const group = await this.groupRepository.create(createData, {
      populate: 'permissionIds'
    })

    return group
  }

  async getDetails(id: string) {
    const group = await this.groupRepository.findById(id, {
      populate: 'permissionIds'
    })

    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    return group
  }

  async update(id: string, data: UpdateGroupBodyType) {
    const group = await this.groupRepository.updateById(id, data, {
      populate: 'permissionIds'
    })

    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    return group
  }

  async remove(id: string) {
    const deleted = await this.groupRepository.softDelete(id)

    if (!deleted) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }
  }

  async findByName(name: string) {
    return await this.groupRepository.findOne({ name })
  }
}
