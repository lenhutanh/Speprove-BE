export const SOCKET_EVENTS = {
  ATTEMPT_UPDATED: 'attempt:updated',
  MOCK_TEST_UPDATED: 'mock-test:updated'
} as const

export const CRITERIA = ['fluency', 'pronunciation', 'lexical', 'grammar'] as const

export type Criterion = (typeof CRITERIA)[number]
