import { PopulateOptions, Types } from 'mongoose'

export type Entity<T> = Omit<T, '_id'> & { id: string }

type IdOrString<V> = V extends Types.ObjectId ? V | string : V extends (infer Item)[] ? IdOrString<Item>[] : V

export type CreateInput<T> = { [K in keyof T]?: IdOrString<T[K]> }

export type PopulateInput = string | PopulateOptions | (string | PopulateOptions)[]

export function isEntity<V>(value: V): value is V & { id: string } {
  return typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string'
}

export function toEntity<T>(document: T): Entity<T> {
  const { _id, ...fields } = document as T & { _id: unknown }
  return { ...fields, id: String(_id) } as Entity<T>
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
