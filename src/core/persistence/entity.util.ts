import { FlattenMaps, ObjectIdToString, PopulateOptions, Types } from 'mongoose'

export type Entity<T> = ObjectIdToString<FlattenMaps<Omit<T, '_id'>>> & { id: string }

type IdOrString<V> = V extends Types.ObjectId ? V | string : V extends (infer Item)[] ? IdOrString<Item>[] : V

export type CreateInput<T> = { [K in keyof T]?: IdOrString<T[K]> }

export type PopulateInput = string | PopulateOptions | (string | PopulateOptions)[]

export function isEntity<V>(value: V): value is V & { id: string } {
  return typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string'
}

export function asPopulated<T extends object>(value: unknown): T | null {
  return isEntity(value) ? (value as unknown as T) : null
}

export function toEntity<T>(document: T): Entity<T> {
  const { _id, ...fields } = document as T & { _id: unknown }
  return { ...(flattenObjectIds(fields) as object), id: String(_id) } as Entity<T>
}

function flattenObjectIds(value: unknown): unknown {
  if (value instanceof Types.ObjectId) return value.toHexString()
  if (Array.isArray(value)) return value.map(flattenObjectIds)
  if (!isPlainObject(value)) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, flattenObjectIds(item)]))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype
}

export function populateAsEntities(populate: PopulateInput): PopulateOptions[] {
  const items = Array.isArray(populate) ? populate : [populate]
  return items.flatMap((item) => {
    if (typeof item === 'string') {
      return item
        .split(' ')
        .filter((path) => path !== '')
        .map((path) => ({ path, transform: toEntityOrNull }))
    }
    const nested = item.populate ? { populate: populateAsEntities(item.populate as PopulateInput) } : {}
    return [{ ...item, ...nested, transform: toEntityOrNull }]
  })
}

function toEntityOrNull<T>(document: T | null): Entity<T> | null {
  return document === null ? null : toEntity(document)
}
