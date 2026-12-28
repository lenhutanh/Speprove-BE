import { QueryFilter, Types } from 'mongoose'
import { countIf } from '~/core/persistence/aggregation.util'
import { BaseRepository } from '~/core/persistence/base.repository'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import { Page, searchCondition } from '~/core/persistence/list'
import { Compared, Period } from '~/core/utils/period.util'
import { PUBLIC_FILE_URL_SELECT } from '~/modules/file/public'
import { ACCOUNT_STATUS } from './account.constants'
import { Account, AccountType } from './account.model'
import { IAccountRepository } from './account.repository.interface'
import { AccountListQuery } from './account.type'
import { ACCOUNT_LIST } from './account.validation'

const GROUP_WITH_PERMISSIONS_POPULATE = {
  path: 'groupId',
  select: 'name description permissionIds',
  populate: { path: 'permissionIds', select: 'code' }
}

const AVATAR_URL_POPULATE = { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }

export class AccountRepository extends BaseRepository<AccountType> implements IAccountRepository {
  constructor() {
    super(Account)
  }

  public async listWithGroup(query: AccountListQuery): Promise<Page<Entity<AccountType>>> {
    return await this.list(ACCOUNT_LIST, query, {}, [GROUP_WITH_PERMISSIONS_POPULATE, AVATAR_URL_POPULATE])
  }

  public async findByIdWithDetails(id: string): Promise<Entity<AccountType> | null> {
    return await this.findById(id, {
      populate: [GROUP_WITH_PERMISSIONS_POPULATE, AVATAR_URL_POPULATE]
    })
  }

  public async findByIdForMe(id: string): Promise<Entity<AccountType> | null> {
    return await this.findById(id, {
      select: '+password',
      populate: [GROUP_WITH_PERMISSIONS_POPULATE, AVATAR_URL_POPULATE]
    })
  }

  public async findByEmail(email: string): Promise<Entity<AccountType> | null> {
    return await this.findOne({ email: email.toLowerCase().trim() }, { includeSoftDeleted: true })
  }

  public async findAuthByEmail(email: string): Promise<Entity<AccountType> | null> {
    return await this.findOne(
      { email: email.toLowerCase().trim() },
      {
        select: '+password',
        populate: GROUP_WITH_PERMISSIONS_POPULATE,
        includeSoftDeleted: true
      }
    )
  }

  public async findAuthById(id: string): Promise<Entity<AccountType> | null> {
    return await this.findById(id, {
      select: '+password',
      populate: GROUP_WITH_PERMISSIONS_POPULATE,
      includeSoftDeleted: true
    })
  }

  public async adjustBalance(userId: string, delta: number): Promise<Entity<AccountType> | null> {
    const filter = delta < 0 ? { _id: userId, balance: { $gte: -delta } } : { _id: userId }
    return await this.updateOne(filter, { $inc: { balance: delta } })
  }

  public async getBalance(userId: string): Promise<number | null> {
    const account = await this.findById(userId, { select: 'balance' })
    return account ? account.balance : null
  }

  public async findSummaries(ids: string[]): Promise<Entity<AccountType>[]> {
    if (ids.length === 0) return []
    return await this.findMany(
      { _id: { $in: ids } },
      { select: 'email fullName', limit: ids.length, includeSoftDeleted: true }
    )
  }

  public async findIdsBySearch(search: string, limit: number): Promise<string[]> {
    const filter = searchCondition(ACCOUNT_LIST, search) as QueryFilter<AccountType> | null
    if (!filter) return []
    const accounts = await this.findMany(filter, { select: '_id', limit, includeSoftDeleted: true })
    return accounts.map((account) => account.id)
  }

  public async findStaffIds(groupIds: string[]): Promise<string[]> {
    const accounts = await this.findMany(
      { status: ACCOUNT_STATUS.ACTIVE, $or: [{ groupId: { $in: groupIds } }, { isSuperAdmin: true }] },
      { select: '_id', limit: MAX_READ }
    )
    return accounts.map((account) => account.id)
  }

  public async findActiveIds(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return []
    const filter = { _id: { $in: ids }, status: ACCOUNT_STATUS.ACTIVE }
    return (await this.findMany(filter, { select: '_id', limit: ids.length })).map(({ id }) => id)
  }

  public async countCreated({ from, previousFrom }: Period): Promise<Compared> {
    const [row] = await this.aggregate<Compared>([
      { $match: { createdAt: { $gte: previousFrom } } },
      {
        $group: {
          _id: null,
          current: countIf({ $gte: ['$createdAt', from] }),
          previous: countIf({ $lt: ['$createdAt', from] })
        }
      },
      { $project: { _id: 0 } }
    ])
    return row ?? { current: 0, previous: 0 }
  }

  public async countByGroupIds(groupIds: string[]): Promise<Map<string, number>> {
    const rows = await this.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { groupId: { $in: groupIds.map((id) => new Types.ObjectId(id)) } } },
      { $group: { _id: '$groupId', count: { $sum: 1 } } }
    ])
    return new Map(rows.map((row) => [row._id.toString(), row.count]))
  }
}
