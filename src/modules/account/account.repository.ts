import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { Account, AccountType } from './account.model'
import { IAccountRepository } from './account.repository.interface'

const GROUP_WITH_PERMISSIONS = { path: 'groupId', populate: { path: 'permissionIds' } }

export class AccountRepository extends BaseRepository<AccountType> implements IAccountRepository {
  constructor() {
    super(Account)
  }

  public async addBalance(userId: string, amount: number): Promise<Entity<AccountType> | null> {
    return await this.updateById(userId, { $inc: { balance: amount } })
  }

  public async deductBalance(userId: string, amount: number): Promise<Entity<AccountType> | null> {
    return await this.updateOne({ _id: userId, balance: { $gte: amount } }, { $inc: { balance: -amount } })
  }

  async findByEmail(email: string): Promise<Entity<AccountType> | null> {
    return this.findOne(this.getEmailFilter(email), { includeSoftDeleted: true })
  }

  async findByEmailForLogin(email: string): Promise<Entity<AccountType> | null> {
    return this.findOne(this.getEmailFilter(email), {
      select: '+password',
      populate: GROUP_WITH_PERMISSIONS,
      includeSoftDeleted: true
    })
  }

  async findByEmailForToken(email: string): Promise<Entity<AccountType> | null> {
    return this.findOne(this.getEmailFilter(email), { populate: GROUP_WITH_PERMISSIONS, includeSoftDeleted: true })
  }

  async getAccountWithPermissions(id: string): Promise<Entity<AccountType> | null> {
    return this.findById(id, {
      select: '+password',
      populate: [GROUP_WITH_PERMISSIONS, 'avatarId'],
      includeSoftDeleted: true
    })
  }

  private getEmailFilter(email: string) {
    return { email: email.toLowerCase().trim() }
  }
}
