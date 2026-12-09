import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { Account, AccountType } from './account.model'
import { IAccountRepository } from './account.repository.interface'

const GROUP_WITH_PERMISSIONS = { path: 'groupId', populate: { path: 'permissionIds' } }

export class AccountRepository extends BaseRepository<AccountType> implements IAccountRepository {
  constructor() {
    super(Account)
  }

  public async adjustBalance(userId: string, delta: number): Promise<Entity<AccountType> | null> {
    const filter = delta < 0 ? { _id: userId, balance: { $gte: -delta } } : { _id: userId }
    return await this.updateOne(filter, { $inc: { balance: delta } })
  }

  public async getBalance(userId: string): Promise<number | null> {
    const account = await this.findById(userId, { select: 'balance' })
    return account ? account.balance : null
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
