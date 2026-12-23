import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import type { AccountType } from './account.model'
import type { AccountListQuery } from './account.type'

export interface IAccountRepository extends IBaseRepository<AccountType> {
  listWithGroup(query: AccountListQuery): Promise<Page<Entity<AccountType>>>
  findByIdWithDetails(id: string): Promise<Entity<AccountType> | null>
  findByIdForMe(id: string): Promise<Entity<AccountType> | null>
  findByEmail(email: string): Promise<Entity<AccountType> | null>
  findAuthByEmail(email: string): Promise<Entity<AccountType> | null>
  findAuthById(id: string): Promise<Entity<AccountType> | null>
  adjustBalance(userId: string, delta: number): Promise<Entity<AccountType> | null>
  getBalance(userId: string): Promise<number | null>
  findSummaries(ids: string[]): Promise<Entity<AccountType>[]>
  findIdsBySearch(search: string, limit: number): Promise<string[]>
  countByGroupIds(groupIds: string[]): Promise<Map<string, number>>
}
