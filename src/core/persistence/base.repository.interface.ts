import { UpdateQuery, QueryFilter } from 'mongoose'
import { CreateInput, Entity, PopulateInput } from './entity.util'

export const MAX_PAGE_LIMIT = 100
export const MAX_READ = 500

export interface QueryOptions {
  populate?: PopulateInput
  select?: string | string[] | Record<string, number>
  sort?: string | Record<string, 1 | -1>
  limit?: number
  skip?: number
  includeSoftDeleted?: boolean
  upsert?: boolean
}

export interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNext: boolean
    hasPrev: boolean
  }
}

export interface IBaseRepository<T> {
  findById(id: string, options?: QueryOptions): Promise<Entity<T> | null>
  findOne(filter: QueryFilter<T>, options?: QueryOptions): Promise<Entity<T> | null>
  findMany(filter: QueryFilter<T>, options: QueryOptions & { limit: number }): Promise<Entity<T>[]>
  paginate(
    filter: QueryFilter<T>,
    page: number,
    limit: number,
    options?: QueryOptions
  ): Promise<PaginatedResult<Entity<T>>>

  count(filter: QueryFilter<T>, options?: QueryOptions): Promise<number>

  create(data: CreateInput<T>, options?: QueryOptions): Promise<Entity<T>>

  updateById(id: string, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null>
  updateOne(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null>
  updateMany(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<number>

  softDelete(id: string): Promise<boolean>
  hardDeleteMany(filter: QueryFilter<T>): Promise<number>

  bulkWrite(operations: any[]): Promise<any>
}
