export interface PushPayload {
  fids: string[]
  title: string
  body: string
  data: Record<string, string>
}

export interface PushResult {
  invalidFids: string[]
  retryFids: string[]
  successCount: number
  failureCount: number
}

export interface IPushProvider {
  sendMulticast(payload: PushPayload): Promise<PushResult>
}
