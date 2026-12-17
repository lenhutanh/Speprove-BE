import { Model, UpdateQuery, QueryFilter, PipelineStage, PopulateOptions } from 'mongoose'
import { env } from '~/config/env.config'
import {
  BulkWriteOperation,
  IBaseRepository,
  MAX_READ,
  QueryOptions,
  UpdateManyResult
} from './base.repository.interface'
import { CreateInput, Entity, PopulateInput, populateAsEntities, toEntity } from './entity.util'
import {
  CatalogList,
  CursorList,
  CursorPage,
  DEFAULT_PAGE_SIZE,
  encodeCursor,
  LIST_REQUEST_KEYS,
  ListConfig,
  ListRequest,
  listSort,
  OffsetList,
  Page,
  searchCondition
} from './list'
import { getActorId } from '~/core/context/request-context'

export abstract class BaseRepository<T> implements IBaseRepository<T> {
  protected model: Model<T>

  private readonly HAS_SOFT_DELETE: boolean

  constructor(model: Model<T>) {
    this.model = model
    this.HAS_SOFT_DELETE = !!model.schema.path('deletedAt')
  }

  protected getFilter(filter: QueryFilter<T>, options?: QueryOptions): QueryFilter<T> {
    if (!this.HAS_SOFT_DELETE) return filter

    const finalFilter: QueryFilter<T> = { ...filter }

    if (!options?.includeSoftDeleted) {
      const record = finalFilter as Record<string, unknown>
      if (record.deletedAt === undefined) {
        record.deletedAt = null
      }
    }

    return finalFilter
  }

  protected applyOptions<Q extends ChainableQuery<R>, R>(query: Q, options?: QueryOptions): ExecutableQuery<R> {
    if (!options) return query.lean()

    if (options.populate) query.populate(populateAsEntities(options.populate))
    if (options.select) query.select(options.select)
    if (options.sort) query.sort(options.sort)

    if (options.skip) query.skip(options.skip)
    if (options.limit) query.limit(options.limit)

    return query.lean()
  }

  async findById(id: string, options?: QueryOptions): Promise<Entity<T> | null> {
    const filter = { _id: id } as QueryFilter<T>
    return this.findOne(filter, options)
  }

  async findOne(filter: QueryFilter<T>, options?: QueryOptions): Promise<Entity<T> | null> {
    const appliedFilter = this.getFilter(filter, options)
    const document = await this.applyOptions(this.model.findOne(appliedFilter), options).exec()
    return document === null ? null : toEntity<T>(document as T)
  }

  async findMany(filter: QueryFilter<T>, options: QueryOptions & { limit: number }): Promise<Entity<T>[]> {
    if (options.limit > MAX_READ) {
      throw new Error(`findMany reads at most ${MAX_READ} documents, ${options.limit} were asked`)
    }
    const appliedFilter = this.getFilter(filter, options)
    const documents = await this.applyOptions(this.model.find(appliedFilter), options).exec()
    return (documents as T[]).map((doc) => toEntity<T>(doc))
  }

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
  async list(
    config: OffsetList | CursorList,
    query: ListRequest,
    where: QueryFilter<T> = {},
    populate?: PopulateInput
  ): Promise<Page<Entity<T>> | CursorPage<Entity<T>>> {
    const filter = this.listFilter(config, query, where)
    const { field, direction, sort } = listSort(config, query)
    const limit = query.limit ?? DEFAULT_PAGE_SIZE
    const options = { sort, select: config.select, populate }

    if (config.pagination === 'cursor') {
      if (query.cursor) filter.$and.push(this.afterCursor(field, direction, query.cursor))
      const rows = await this.findMany(filter, { ...options, limit: limit + 1 })
      const data = rows.slice(0, limit)
      const last = data.at(-1) as Record<string, unknown> | undefined
      const nextCursor = rows.length > limit && last ? encodeCursor(last[field], last.id as string) : null
      return { data, meta: { limit, hasNext: nextCursor !== null, nextCursor } }
    }

    const page = query.page ?? 1
    const [data, total] = await Promise.all([
      this.findMany(filter, { ...options, skip: (page - 1) * limit, limit }),
      this.count(filter)
    ])
    return { data, meta: pageMeta(page, limit, total) }
  }

  async listAll(
    config: CatalogList,
    query: ListRequest = {},
    where: QueryFilter<T> = {},
    populate?: PopulateInput
  ): Promise<Entity<T>[]> {
    const rows = await this.findMany(this.listFilter(config, query, where), {
      sort: listSort(config, {}).sort,
      select: config.select,
      populate,
      limit: config.cap + 1
    })
    if (rows.length > config.cap) {
      throw new Error(`${this.model.modelName} list holds more than its cap of ${config.cap}`)
    }
    return rows
  }

  private listFilter(config: ListConfig, query: ListRequest, where: QueryFilter<T>) {
    const filters = config.filters ?? {}
    const conditions: QueryFilter<T>[] = []
    for (const [key, value] of Object.entries(query)) {
      if (LIST_REQUEST_KEYS.includes(key) || value === undefined) continue
      if (!(key in filters)) throw new Error(`${key} is not a filter of the ${this.model.modelName} list`)
      conditions.push({ [key]: value } as QueryFilter<T>)
    }
    if (query.sortBy !== undefined && !config.sortable?.includes(query.sortBy)) {
      throw new Error(`${query.sortBy} is not a sort field of the ${this.model.modelName} list`)
    }
    const search = searchCondition(config, query.search)
    if (search) conditions.push(search as QueryFilter<T>)
    conditions.push(where)
    return { $and: conditions }
  }

  private afterCursor(field: string, direction: 1 | -1, [, value, id]: readonly [number, unknown, string]) {
    const [after, from] = direction === 1 ? ['$gt', '$gte'] : ['$lt', '$lte']
    return {
      [field]: { [from]: value },
      $or: [{ [field]: { [after]: value } }, { [field]: value, _id: { [after]: id } }]
    } as QueryFilter<T>
  }

  async count(filter: QueryFilter<T>, options?: QueryOptions): Promise<number> {
    const appliedFilter = this.getFilter(filter, options)
    return this.model.countDocuments(appliedFilter).exec()
  }

  async create(data: CreateInput<T>, options?: QueryOptions): Promise<Entity<T>> {
    const document = await new this.model(this.withCreator(data)).save()
    const id = String(document._id)
    if (options?.populate) {
      return (await this.findById(id, { populate: options.populate, includeSoftDeleted: true }))!
    }
    return toEntity(document.toObject({ virtuals: false, flattenMaps: true }) as T)
  }

  async updateById(id: string, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null> {
    const filter = { _id: id } as QueryFilter<T>
    return this.updateOne(filter, update, options)
  }

  async updateOne(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null> {
    const appliedFilter = this.getFilter(filter, options)
    const upsert = options?.upsert ?? false
    const query = this.model.findOneAndUpdate(appliedFilter, this.withAudit(update, upsert), {
      returnDocument: options?.returnPrevious ? 'before' : 'after',
      runValidators: true,
      upsert
    })
    const document = await this.applyOptions(query, options).exec()
    return document === null ? null : toEntity<T>(document as T)
  }

  async updateMany(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<UpdateManyResult> {
    assertNonEmptyFilter(filter, 'updateMany')
    const appliedFilter = this.getFilter(filter, options)
    const result = await this.model.updateMany(appliedFilter, this.withAudit(update, false), { runValidators: true })
    return { matched: result.matchedCount, modified: result.modifiedCount }
  }

  async softDelete(id: string): Promise<boolean> {
    if (!this.HAS_SOFT_DELETE) {
      throw new Error('This model does not support soft delete (missing deletedAt field)')
    }
    const update = { deletedAt: new Date(), deletedBy: getActorId() } as UpdateQuery<T>
    const result = await this.updateById(id, update)
    return !!result
  }

  async hardDeleteMany(filter: QueryFilter<T>): Promise<number> {
    assertNonEmptyFilter(filter, 'hardDeleteMany')
    const result = await this.model.deleteMany(filter)
    return result.deletedCount
  }

  async bulkWrite(operations: BulkWriteOperation<T>[]): Promise<unknown> {
    return this.model.bulkWrite(operations.map((operation) => this.withAuditOperation(operation)))
  }

  private withAudit(update: UpdateQuery<T>, upsert: boolean): UpdateQuery<T> {
    const actorId = getActorId()
    const audited: UpdateQuery<T> = {
      ...update,
      $set: { ...update.$set, updatedBy: actorId },
      $inc: { ...update.$inc, version: 1 }
    }
    if (upsert) audited.$setOnInsert = { ...update.$setOnInsert, createdBy: actorId }
    return audited
  }

  private withCreator<D extends object>(document: D) {
    const actorId = getActorId()
    return { ...document, createdBy: actorId, updatedBy: actorId }
  }

  private withAuditModel<M extends { update: object; upsert?: boolean }>(model: M): M {
    return { ...model, update: this.withAudit(model.update as UpdateQuery<T>, model.upsert ?? false) }
  }

  private withAuditOperation(operation: BulkWriteOperation<T>): BulkWriteOperation<T> {
    if ('insertOne' in operation) return { insertOne: { document: this.withCreator(operation.insertOne.document) } }
    if ('updateOne' in operation) return { updateOne: this.withAuditModel(operation.updateOne) }
    if ('updateMany' in operation) return { updateMany: this.withAuditModel(operation.updateMany) }
    return operation
  }

  protected async aggregatePage<R>(pipeline: PipelineStage[], page: number, limit: number): Promise<Page<R>> {
    const [result] = await this.aggregate<{ data: R[]; metadata: { total: number }[] }>([
      ...pipeline,
      { $facet: { data: [{ $skip: (page - 1) * limit }, { $limit: limit }], metadata: [{ $count: 'total' }] } }
    ])
    return { data: result.data, meta: pageMeta(page, limit, result.metadata[0]?.total ?? 0) }
  }

  protected async aggregate<R = Record<string, unknown>>(
    pipeline: PipelineStage[],
    options?: { includeSoftDeleted?: boolean }
  ): Promise<R[]> {
    let finalPipeline = [...pipeline]

    if (this.HAS_SOFT_DELETE && !options?.includeSoftDeleted) {
      finalPipeline = [{ $match: { deletedAt: null } }, ...finalPipeline]
    }

    return this.model
      .aggregate<R>(finalPipeline)
      .allowDiskUse(true)
      .option({ maxTimeMS: env.DB.QUERY_TIMEOUT_MS })
      .exec()
  }
}

interface ExecutableQuery<R> {
  exec(): Promise<R>
}

interface ChainableQuery<R> {
  populate(options: PopulateOptions[]): unknown
  select(fields: string | string[] | Record<string, number>): unknown
  sort(order: string | Record<string, 1 | -1>): unknown
  skip(count: number): unknown
  limit(count: number): unknown
  lean(): ExecutableQuery<R>
}

function assertNonEmptyFilter(filter: object, operation: string): void {
  if (Object.keys(filter).length === 0) {
    throw new Error(`${operation} requires a non-empty filter`)
  }
}

function pageMeta(page: number, limit: number, total: number) {
  const totalPages = Math.max(1, Math.ceil(total / limit))
  return { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 }
}
