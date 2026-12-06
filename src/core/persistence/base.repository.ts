import { Model, UpdateQuery, QueryFilter, PipelineStage } from 'mongoose'
import { IBaseRepository, MAX_PAGE_LIMIT, MAX_READ, PaginatedResult, QueryOptions } from './base.repository.interface'
import { CreateInput, Entity, populateAsEntities, toEntity } from './entity.util'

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
      if ((finalFilter as any).deletedAt === undefined) {
        ;(finalFilter as any).deletedAt = null
      }
    }

    return finalFilter
  }

  protected applyOptions(query: any, options?: QueryOptions): any {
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
    return document === null ? null : toEntity(document)
  }

  async findMany(filter: QueryFilter<T>, options: QueryOptions & { limit: number }): Promise<Entity<T>[]> {
    if (options.limit > MAX_READ) {
      throw new Error(`findMany reads at most ${MAX_READ} documents, ${options.limit} were asked`)
    }
    const appliedFilter = this.getFilter(filter, options)
    const documents = await this.applyOptions(this.model.find(appliedFilter), options).exec()
    return documents.map(toEntity)
  }

  async paginate(
    filter: QueryFilter<T>,
    page: number = 1,
    limit: number = 10,
    options?: QueryOptions
  ): Promise<PaginatedResult<Entity<T>>> {
    const safeLimit = Math.min(limit, MAX_PAGE_LIMIT)
    const safePage = Math.max(page, 1)
    const skip = (safePage - 1) * safeLimit
    const queryOptions = { ...options, skip, limit: safeLimit }

    const [data, total] = await Promise.all([this.findMany(filter, queryOptions), this.count(filter, options)])

    const totalPages = Math.max(1, Math.ceil(total / safeLimit))

    return {
      data,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1
      }
    }
  }

  async count(filter: QueryFilter<T>, options?: QueryOptions): Promise<number> {
    const appliedFilter = this.getFilter(filter, options)
    return this.model.countDocuments(appliedFilter).exec()
  }

  async create(data: CreateInput<T>, options?: QueryOptions): Promise<Entity<T>> {
    const document = await new this.model(data as any).save()
    const id = String(document._id)
    if (options?.populate) {
      return (await this.findById(id, { populate: options.populate, includeSoftDeleted: true }))!
    }
    return toEntity(document.toObject({ virtuals: false }) as T)
  }

  async updateById(id: string, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null> {
    const filter = { _id: id } as QueryFilter<T>
    return this.updateOne(filter, update, options)
  }

  async updateOne(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<Entity<T> | null> {
    const appliedFilter = this.getFilter(filter, options)
    const query = this.model.findOneAndUpdate(appliedFilter, update, {
      returnDocument: 'after',
      runValidators: true,
      upsert: options?.upsert ?? false
    })
    const document = await this.applyOptions(query, options).exec()
    return document === null ? null : toEntity(document)
  }

  async updateMany(filter: QueryFilter<T>, update: UpdateQuery<T>, options?: QueryOptions): Promise<number> {
    const appliedFilter = this.getFilter(filter, options)
    const result = await this.model.updateMany(appliedFilter, update, { runValidators: true })
    return result.modifiedCount
  }

  async softDelete(id: string): Promise<boolean> {
    if (!this.HAS_SOFT_DELETE) {
      throw new Error('This model does not support soft delete (missing deletedAt field)')
    }
    const update = { deletedAt: new Date() } as UpdateQuery<T>
    const result = await this.updateById(id, update)
    return !!result
  }

  async hardDeleteMany(filter: QueryFilter<T>): Promise<number> {
    const result = await this.model.deleteMany(filter)
    return result.deletedCount
  }

  async bulkWrite(operations: any[]): Promise<any> {
    return this.model.bulkWrite(operations)
  }

  protected async aggregate<R = any>(
    pipeline: PipelineStage[],
    options?: { includeSoftDeleted?: boolean }
  ): Promise<R[]> {
    let finalPipeline = [...pipeline]

    // Apply soft delete filter automatically
    if (this.HAS_SOFT_DELETE && !options?.includeSoftDeleted) {
      finalPipeline = [{ $match: { deletedAt: null } }, ...finalPipeline]
    }

    return this.model.aggregate<R>(finalPipeline).allowDiskUse(true).exec()
  }
}
