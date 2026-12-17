import { Model, UpdateQuery, QueryFilter } from 'mongoose'
import { CreateInput, Entity, PopulateInput } from './entity.util'
import { CatalogList, CursorList, CursorPage, ListRequest, OffsetList, Page } from './list'

export const MAX_READ = 500

export type BulkWriteOperation<T> = Parameters<Model<T>['bulkWrite']>[0][number]

export interface UpdateManyResult {
  matched: number
  modified: number
}

export interface QueryOptions {
  populate?: PopulateInput
  select?: string | string[] | Record<string, number>
  sort?: string | Record<string, 1 | -1>
  limit?: number
  skip?: number
  includeSoftDeleted?: boolean
  upsert?: boolean
  returnPrevious?: boolean
}

export interface IBaseRepository<T> {
  findById(id: string, options?: QueryOptions): Promise<Entity<T> | null>
  findOne(filter: QueryFilter<T>, options?: QueryOptions): Promise<Entity<T> | null>
  findMany(filter: QueryFilter<T>, options: QueryOptions & { limit: number }): Promise<Entity<T>[]>
  list(
    config: OffsetList,
    query: ListRequest,
    where?: QueryFilter<T>,
    populate?: PopulateInput
  ): Promise<Page<Entity<T>>>
  list(
    config: CursorList,
    query: ListRequest,
    where?: QueryFilter<T>,
    populate?: PopulateInput
  ): Promise<CursorPage<Entity<T>>>
  listAll(
    config: CatalogList,
    query?: ListRequest,
    where?: QueryFilter<T>,
    populate?: PopulateInput
  ): Promise<Entity<T>[]>

  count(filter: QueryFilter<T>, options?: QueryOptions): Promise<number>

  create(data: CreateInput<T>, options?: QueryOptions): Promise<Entity<T>>

  updateById(id: string, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null>
  updateOne(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null>
  updateMany(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<UpdateManyResult>

  softDelete(id: string): Promise<boolean>
  hardDeleteMany(filter: QueryFilter<T>): Promise<number>

  bulkWrite(operations: BulkWriteOperation<T>[]): Promise<unknown>
}
