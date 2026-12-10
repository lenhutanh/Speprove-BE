export function extractProviderStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const record = error as Record<string, unknown>
  if (typeof record.statusCode === 'number') return record.statusCode
  if (typeof record.status === 'number') return record.status

  for (const response of [record.response, record.httpResponse]) {
    if (response && typeof response === 'object') {
      const resStatus = (response as Record<string, unknown>).status
      if (typeof resStatus === 'number') return resStatus
    }
  }
  return undefined
}

const RETRYABLE_CLIENT_STATUSES = new Set([408, 429])

export function isPermanentProviderError(error: unknown): boolean {
  const status = extractProviderStatusCode(error)
  return status !== undefined && status >= 400 && status < 500 && !RETRYABLE_CLIENT_STATUSES.has(status)
}

export function isTransientProviderError(error: unknown): boolean {
  return !isPermanentProviderError(error)
}
