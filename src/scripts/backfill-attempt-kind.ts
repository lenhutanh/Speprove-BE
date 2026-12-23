import 'reflect-metadata'
import mongoose from 'mongoose'
import { closeDB, connectDB } from '~/config/mongodb.config'
import { ATTEMPT_KIND } from '~/modules/practice/attempt/attempt.constants'
import { Attempt } from '~/modules/practice/attempt/attempt.model'

const MISSING = [
  { kind: ATTEMPT_KIND.PRACTICE, where: { kind: null, mockTestId: null } },
  { kind: ATTEMPT_KIND.MOCK_TEST, where: { kind: null, mockTestId: { $ne: null } } }
] as const

export const backfillAttemptKind = async ({ apply }: { apply: boolean }): Promise<Record<string, number>> => {
  const counts: Record<string, number> = {}
  for (const { kind, where } of MISSING) {
    counts[kind] = apply
      ? // updatedAt stays: the reconciler and the statistics of failed answers read it
        (await Attempt.updateMany(where, { $set: { kind } }, { timestamps: false })).modifiedCount
      : await Attempt.countDocuments(where)
  }
  return counts
}

const runCli = async (): Promise<void> => {
  const apply = process.argv.includes('--apply')
  await connectDB()
  try {
    const counts = await backfillAttemptKind({ apply })
    console.log(`[backfill-attempt-kind] ${apply ? 'Changed' : 'To change'} in ${mongoose.connection.name}:`, counts)
    if (!apply) console.log('[backfill-attempt-kind] Nothing was written. Run again with --apply to write.')
  } finally {
    await closeDB()
  }
}

if (require.main === module) {
  runCli().catch((error: unknown) => {
    console.error('[backfill-attempt-kind] Failed:', error)
    process.exit(1)
  })
}
