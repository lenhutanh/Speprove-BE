import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { AccountType } from './account.model'

export interface IAccountRepository extends IBaseRepository<AccountType> {
  findByEmail(email: string): Promise<Entity<AccountType> | null>
  findByEmailForLogin(email: string): Promise<Entity<AccountType> | null>
  findByEmailForToken(email: string): Promise<Entity<AccountType> | null>
  getAccountWithPermissions(id: string): Promise<Entity<AccountType> | null>
  deductBalance(userId: string, amount: number): Promise<Entity<AccountType> | null>
  addBalance(userId: string, amount: number): Promise<Entity<AccountType> | null>
}
