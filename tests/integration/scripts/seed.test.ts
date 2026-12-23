import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Account } from '~/modules/account/account.model'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { PermissionGroup } from '~/modules/account/permission-group/permission-group.model'
import { Permission } from '~/modules/account/permission/permission.model'
import { CreditPackage } from '~/modules/billing/package/credit-package.model'
import { PRICING_SEED } from '~/modules/billing/pricing/pricing.constants'
import { PricingRule } from '~/modules/billing/pricing/pricing.model'
import { Topic } from '~/modules/content/topic/topic.model'
import { Voice } from '~/modules/content/voice/voice.model'
import { DEFAULT_ADMIN_PASSWORD_HASH, SEED_ADMIN_EMAIL, SEED_ADMIN_NAME, seedDatabase } from '~/scripts/seed'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'

describe('seed script', () => {
  beforeAll(async () => {
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
  })

  it('seeds all bootstrap data on an empty database and stays idempotent without wiping content', async () => {
    const first = await seedDatabase()
    expect(first.failedIndexes).toBe(0)

    const [permissionGroupCount, permissionCount, groupCount, voiceCount, packageCount, pricingCount] =
      await Promise.all([
        PermissionGroup.countDocuments(),
        Permission.countDocuments(),
        Group.countDocuments(),
        Voice.countDocuments(),
        CreditPackage.countDocuments(),
        PricingRule.countDocuments()
      ])

    expect(permissionGroupCount).toBe(14)
    expect(permissionCount).toBe(50)
    expect(groupCount).toBe(2)
    expect(voiceCount).toBe(2)
    expect(packageCount).toBe(4)
    expect(pricingCount).toBe(PRICING_SEED.length)

    const adminGroup = await Group.findOne({ name: GROUP_NAME.ADMIN })
    expect(adminGroup?.permissionIds).toHaveLength(50)

    const defaultVoice = await Voice.findOne({ isDefault: true })
    expect(defaultVoice?.name).toBe('Aria')

    const admin = await Account.findOne({ email: SEED_ADMIN_EMAIL }).select('+password')
    expect(admin).not.toBeNull()
    expect(admin?.fullName).toBe(SEED_ADMIN_NAME)
    expect(admin?.isSuperAdmin).toBe(true)
    expect(admin?.password).toBe(DEFAULT_ADMIN_PASSWORD_HASH)
    expect(String(admin?.selectedVoiceId)).toBe(String(defaultVoice?._id))

    const existingTopic = await Topic.create({ name: 'Hometown', slug: 'hometown' })

    const second = await seedDatabase()
    expect(second.failedIndexes).toBe(0)

    expect(await Permission.countDocuments()).toBe(50)
    expect(await Account.countDocuments()).toBe(1)
    expect(await CreditPackage.countDocuments()).toBe(4)
    expect(await PricingRule.countDocuments()).toBe(PRICING_SEED.length)
    expect(await Voice.countDocuments()).toBe(2)
    expect(await Topic.findById(existingTopic._id)).not.toBeNull()
  })
})
