const DUPLICATE_KEY_CODE = 11000
const QUERY_TIME_LIMIT_CODE = 50
const UNREACHABLE_ERROR_NAMES = new Set(['MongoNetworkError', 'MongoServerSelectionError', 'MongoNetworkTimeoutError'])

type DatabaseError = { code?: unknown; name?: unknown; keyPattern?: unknown }

const asDatabaseError = (error: unknown): DatabaseError | null =>
  typeof error === 'object' && error !== null ? (error as DatabaseError) : null

export const isDuplicateKeyError = (error: unknown): boolean => asDatabaseError(error)?.code === DUPLICATE_KEY_CODE

export const duplicateKeyFields = (error: unknown): string[] => {
  const keyPattern = asDatabaseError(error)?.keyPattern
  return typeof keyPattern === 'object' && keyPattern !== null ? Object.keys(keyPattern) : []
}

export const isTransientDatabaseError = (error: unknown): boolean => {
  const record = asDatabaseError(error)
  if (!record) return false
  return (
    record.code === QUERY_TIME_LIMIT_CODE ||
    (typeof record.name === 'string' && UNREACHABLE_ERROR_NAMES.has(record.name))
  )
}
