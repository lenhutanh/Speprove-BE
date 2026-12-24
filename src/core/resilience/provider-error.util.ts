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

  const metadata = record.$metadata
  if (metadata && typeof metadata === 'object') {
    const httpStatusCode = (metadata as Record<string, unknown>).httpStatusCode
    if (typeof httpStatusCode === 'number') return httpStatusCode
  }
  return undefined
}

const RETRYABLE_CLIENT_STATUSES = new Set([408, 429])

// SMTP is the other way round from HTTP: a 4xx reply may pass later, a 5xx reply is final
function extractSmtpReplyCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const { responseCode } = error as Record<string, unknown>
  return typeof responseCode === 'number' ? responseCode : undefined
}

export function isPermanentProviderError(error: unknown): boolean {
  const smtpCode = extractSmtpReplyCode(error)
  if (smtpCode !== undefined) return smtpCode >= 500

  const status = extractProviderStatusCode(error)
  return status !== undefined && status >= 400 && status < 500 && !RETRYABLE_CLIENT_STATUSES.has(status)
}

export function isTransientProviderError(error: unknown): boolean {
  return !isPermanentProviderError(error)
}
