import mongoose from 'mongoose'

export const NOW = new Date('2026-12-23T12:00:00+07:00')

export const vn = (value: string) => new Date(`${value}+07:00`)

export const id = (n: number) => new mongoose.Types.ObjectId(n.toString(16).padStart(24, '0'))

export const attempt = (user: number, at: string, overrides: Record<string, unknown> = {}) => ({
  userId: id(user),
  mockTestId: null,
  kind: overrides.mockTestId ? 'MOCK_TEST' : 'PRACTICE',
  part: 1,
  status: 'DONE',
  createdAt: vn(at),
  updatedAt: vn(at),
  ...overrides
})

export const countReads = async (read: () => Promise<unknown>): Promise<number> => {
  let reads = 0
  mongoose.set('debug', () => (reads += 1))
  try {
    await read()
  } finally {
    mongoose.set('debug', false)
  }
  return reads
}
