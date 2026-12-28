import { z, ZodType } from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'

export const LIST_LIMIT = 100
export const DEFAULT_PAGE_SIZE = 12
const CURSOR_VERSION = 1

export type SortOrder = 'asc' | 'desc'
export type SortType = 'date' | 'number' | 'string'
type Fields = Record<string, ZodType>
type Sortable = readonly [string, ...string[]]

interface ListParts {
  filters?: Fields
  sortable?: Sortable
  searchable?: readonly string[]
  defaultSort: { field: string; order: SortOrder }
  select?: string
}

export type OffsetList = ListParts & { pagination: 'offset' }
export type CursorList = ListParts & { pagination: 'cursor'; sortType: SortType; sortable?: never }
export type CatalogList = ListParts & { pagination: 'none'; cap: number }
export type ListConfig = OffsetList | CursorList | CatalogList

const limitField = z.coerce.number().int().min(1).max(LIST_LIMIT).default(DEFAULT_PAGE_SIZE)
const OFFSET_FIELDS = { page: z.coerce.number().int().min(1).default(1), limit: limitField }
const SEARCH_FIELDS = { search: z.string().trim().optional() }

const CURSOR_VALUE = { date: z.coerce.date(), number: z.number(), string: z.string() }

const cursorFields = <S extends SortType>(sortType: S) => ({
  cursor: z
    .string()
    .transform((text, context) => {
      try {
        return JSON.parse(Buffer.from(text, 'base64url').toString('utf8')) as unknown
      } catch {
        context.addIssue({ code: 'custom', message: 'Invalid cursor' })
        return z.NEVER
      }
    })
    .pipe(z.tuple([z.literal(CURSOR_VERSION), CURSOR_VALUE[sortType], objectIdSchema]))
    .optional(),
  limit: limitField
})

const sortFields = <S extends Sortable>(sortable: S) => ({
  sortBy: z.enum(sortable).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional()
})

type PagingFields<C> = C extends { pagination: 'offset' }
  ? typeof OFFSET_FIELDS
  : C extends { pagination: 'cursor'; sortType: infer S extends SortType }
    ? ReturnType<typeof cursorFields<S>>
    : object
type SortFields<C> = C extends { sortable: infer S extends Sortable } ? ReturnType<typeof sortFields<S>> : object
type SearchFields<C> = C extends { searchable: readonly string[] } ? typeof SEARCH_FIELDS : object
type FilterFields<C> = C extends { filters: infer F extends Fields } ? F : object

type RequestShape<C> = PagingFields<C> & SortFields<C> & SearchFields<C> & FilterFields<C>

type RequestSchema<C> =
  RequestShape<C> extends infer S extends z.ZodRawShape ? z.ZodObject<{ query: z.ZodObject<S> }> : never

export type DefinedList<C extends ListConfig = ListConfig> = C & { requestSchema: RequestSchema<C> }

export type ListQuery<L extends { requestSchema: ZodType }> =
  z.infer<L['requestSchema']> extends { query: infer Q } ? Q : never

export const LIST_REQUEST_KEYS = ['page', 'limit', 'cursor', 'sortBy', 'sortOrder', 'search']

export interface ListRequest {
  page?: number
  limit?: number
  cursor?: readonly [number, unknown, string]
  sortBy?: string
  sortOrder?: SortOrder
  search?: string
}

export interface PageMeta {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

export interface CursorMeta {
  limit: number
  hasNext: boolean
  nextCursor: string | null
}

export interface Page<T> {
  data: T[]
  meta: PageMeta
}

export interface CursorPage<T> {
  data: T[]
  meta: CursorMeta
}

export function defineList<const C extends ListConfig>(config: C): DefinedList<C> {
  const shape = {
    ...(config.pagination === 'offset' ? OFFSET_FIELDS : {}),
    ...(config.pagination === 'cursor' ? cursorFields(config.sortType) : {}),
    ...(config.sortable ? sortFields(config.sortable) : {}),
    ...(config.searchable ? SEARCH_FIELDS : {}),
    ...config.filters
  }
  return { ...config, requestSchema: z.object({ query: z.object(shape).strip() }) } as DefinedList<C>
}

export function encodeCursor(value: unknown, id: string): string {
  return Buffer.from(JSON.stringify([CURSOR_VERSION, value, id])).toString('base64url')
}

export function listSort(config: ListConfig, query: ListRequest) {
  const field = query.sortBy ?? config.defaultSort.field
  const direction: 1 | -1 = (query.sortOrder ?? config.defaultSort.order) === 'asc' ? 1 : -1
  return { field, direction, sort: { [field]: direction, _id: direction } }
}

export function searchCondition(config: ListConfig, search: string | undefined) {
  if (!search || !config.searchable) return null
  const pattern = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
  return { $or: config.searchable.map((path) => ({ [path]: pattern })) }
}

export function pageMeta(page: number, limit: number, total: number): PageMeta {
  const totalPages = Math.max(1, Math.ceil(total / limit))
  return { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 }
}
