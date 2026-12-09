export interface ApiResponse<T = unknown> {
  success: boolean
  message: string
  data?: T
  meta?: {
    page?: number
    limit: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string | null
  }
  errorCode?: string
  errors?: Record<string, string>
  requestId?: string
}
