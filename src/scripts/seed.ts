import 'reflect-metadata'
import mongoose from 'mongoose'
import { closeDB, connectDB } from '~/config/mongodb.config'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { PermissionGroup } from '~/modules/account/permission-group/permission-group.model'
import { Permission } from '~/modules/account/permission/permission.model'
import { CREDIT_PACKAGE_STATUS } from '~/modules/billing/package/credit-package.constants'
import { CreditPackage } from '~/modules/billing/package/credit-package.model'
import { computePoints } from '~/modules/billing/package/credit-package.util'
import { PRICING_SEED } from '~/modules/billing/pricing/pricing.constants'
import { PricingRule } from '~/modules/billing/pricing/pricing.model'
import { THEMES_SEED } from '~/modules/content/theme/theme.constants'
import { Theme } from '~/modules/content/theme/theme.model'
import { VOICE_GENDER, VOICE_STATUS } from '~/modules/content/voice/voice.constants'
import { Voice } from '~/modules/content/voice/voice.model'

import '~/modules/assessment/analysis/attempt-analysis.model'
import '~/modules/assessment/analysis/attempt-evidence.model'
import '~/modules/auth/session/session.model'
import '~/modules/auth/social-identity/account-provider.model'
import '~/modules/billing/payment/payment.model'
import '~/modules/billing/wallet/credit-log.model'
import '~/modules/content/forecast/forecast.model'
import '~/modules/content/forecast-question/forecast-question.model'
import '~/modules/content/forecast-topic/forecast-topic.model'
import '~/modules/content/question/question.model'
import '~/modules/content/topic/topic.model'
import '~/modules/content/vocabulary/question-vocabulary.model'
import '~/modules/content/vocabulary/vocabulary.model'
import '~/modules/file/file.model'
import '~/modules/notification/device-token/device-token.model'
import '~/modules/notification/notification.model'
import '~/modules/practice/attempt/attempt.model'
import '~/modules/practice/mock-test/mock-test.model'
import '~/modules/tts/generated-audio.model'
import '~/modules/voice-room/voice-room.model'

type PermissionSeed = { code: string; name: string; description: string }
type PermissionCatalogEntry = { group: string; permissions: PermissionSeed[] }

export const SEED_ADMIN_EMAIL = 'admin@speprove.com'
export const SEED_ADMIN_NAME = 'Speprove Admin'
export const DEFAULT_ADMIN_PASSWORD_HASH = '$2b$10$YFFSZZVA7SU/xfB/fAWW8.7cOv3VccXK6DnZkcY3clrKU/Z69KyHC'

const BCRYPT_HASH_PREFIX = /^\$2[aby]\$\d{2}\$/

const PERMISSION_CATALOG: PermissionCatalogEntry[] = [
  {
    group: 'Quản lý quyền',
    permissions: [
      { code: 'PERMISSION:LIST', name: 'Danh sách quyền', description: 'List all permissions' },
      { code: 'PERMISSION:CREATE', name: 'Thêm mới quyền', description: 'Create a permission' },
      { code: 'PERMISSION:UPDATE', name: 'Cập nhật quyền', description: 'Update a permission' },
      { code: 'PERMISSION:DELETE', name: 'Xóa quyền', description: 'Delete a permission that is not in use' }
    ]
  },
  {
    group: 'Quản lý nhóm quyền',
    permissions: [
      { code: 'PERMISSION_GROUP:LIST', name: 'Danh sách nhóm quyền', description: 'List all permission groups' },
      { code: 'PERMISSION_GROUP:CREATE', name: 'Thêm mới nhóm quyền', description: 'Create a permission group' },
      { code: 'PERMISSION_GROUP:UPDATE', name: 'Cập nhật nhóm quyền', description: 'Rename a permission group' },
      {
        code: 'PERMISSION_GROUP:DELETE',
        name: 'Xóa nhóm quyền',
        description: 'Delete an empty permission group'
      }
    ]
  },
  {
    group: 'Quản lý nhóm vai trò',
    permissions: [
      { code: 'GROUP:LIST', name: 'Danh sách nhóm vai trò', description: 'List all groups' },
      { code: 'GROUP:VIEW', name: 'Chi tiết nhóm vai trò', description: 'Get a specific group' },
      { code: 'GROUP:CREATE', name: 'Thêm mới nhóm vai trò', description: 'Create new group' },
      { code: 'GROUP:UPDATE', name: 'Cập nhật nhóm vai trò', description: 'Update group' },
      { code: 'GROUP:DELETE', name: 'Xóa nhóm vai trò', description: 'Delete group' }
    ]
  },
  {
    group: 'Quản lý tài khoản',
    permissions: [
      { code: 'ACCOUNT:LIST', name: 'Danh sách tài khoản', description: 'List all accounts' },
      { code: 'ACCOUNT:VIEW', name: 'Chi tiết tài khoản', description: 'Get a specific account' },
      { code: 'ACCOUNT:UPDATE_STATUS', name: 'Khóa / mở khóa tài khoản', description: 'Lock or unlock an account' },
      { code: 'ACCOUNT:ASSIGN_GROUP', name: 'Phân quyền nhóm tài khoản', description: 'Assign group to an account' },
      { code: 'ACCOUNT:DELETE', name: 'Xóa tài khoản', description: 'Delete account' }
    ]
  },
  {
    group: 'Quản lý giọng đọc',
    permissions: [
      { code: 'VOICE:LIST', name: 'Danh sách giọng đọc', description: 'List every voice and the engine voices' },
      { code: 'VOICE:CREATE', name: 'Thêm mới giọng đọc', description: 'Create new voice' },
      {
        code: 'VOICE:UPDATE',
        name: 'Cập nhật giọng đọc',
        description: 'Update a voice, activate or pause it and choose the default voice'
      },
      { code: 'VOICE:DELETE', name: 'Xóa giọng đọc', description: 'Delete a draft voice' }
    ]
  },
  {
    group: 'Quản lý chủ đề lớn',
    permissions: [
      { code: 'THEME:LIST', name: 'Danh sách chủ đề lớn', description: 'List all themes with their content counts' },
      { code: 'THEME:CREATE', name: 'Thêm mới chủ đề lớn', description: 'Create new theme' },
      { code: 'THEME:UPDATE', name: 'Cập nhật chủ đề lớn', description: 'Rename, order, hide or show a theme' }
    ]
  },
  {
    group: 'Quản lý chủ đề',
    permissions: [
      { code: 'TOPIC:LIST', name: 'Danh sách chủ đề', description: 'List all topics' },
      { code: 'TOPIC:VIEW', name: 'Chi tiết chủ đề', description: 'Get a specific topic' },
      { code: 'TOPIC:CREATE', name: 'Thêm mới chủ đề', description: 'Create new topic' },
      { code: 'TOPIC:UPDATE', name: 'Cập nhật chủ đề', description: 'Update a topic, activate or pause it' },
      { code: 'TOPIC:DELETE', name: 'Xóa chủ đề', description: 'Delete a draft topic' }
    ]
  },
  {
    group: 'Quản lý câu hỏi',
    permissions: [
      { code: 'QUESTION:LIST', name: 'Danh sách câu hỏi', description: 'List all questions' },
      { code: 'QUESTION:VIEW', name: 'Chi tiết câu hỏi', description: 'Get a specific question' },
      { code: 'QUESTION:CREATE', name: 'Thêm mới câu hỏi', description: 'Create new question' },
      { code: 'QUESTION:UPDATE', name: 'Cập nhật câu hỏi', description: 'Update a question, activate or pause it' },
      { code: 'QUESTION:DELETE', name: 'Xóa câu hỏi', description: 'Delete a draft question' }
    ]
  },
  {
    group: 'Quản lý từ vựng',
    permissions: [
      { code: 'VOCABULARY:LIST', name: 'Danh sách từ vựng', description: 'List every word' },
      {
        code: 'VOCABULARY:VIEW',
        name: 'Chi tiết từ vựng',
        description: 'Get a specific word and the questions it is linked to'
      },
      { code: 'VOCABULARY:CREATE', name: 'Thêm mới từ vựng', description: 'Create new word' },
      { code: 'VOCABULARY:UPDATE', name: 'Cập nhật từ vựng', description: 'Update a word and turn it on or off' },
      { code: 'VOCABULARY:DELETE', name: 'Xóa từ vựng', description: 'Delete a word and its question links' }
    ]
  },
  {
    group: 'Quản lý Forecast',
    permissions: [
      {
        code: 'FORECAST:LIST',
        name: 'Danh sách Forecast (admin)',
        description: 'List forecasts of every status and read drafts'
      },
      { code: 'FORECAST:CREATE', name: 'Thêm mới Forecast', description: 'Create new forecast' },
      { code: 'FORECAST:UPDATE', name: 'Cập nhật Forecast', description: 'Update forecast' },
      { code: 'FORECAST:DELETE', name: 'Xóa Forecast', description: 'Delete forecast' }
    ]
  },
  {
    group: 'Quản lý Lượt trả lời',
    permissions: [
      {
        code: 'ATTEMPT:LIST',
        name: 'Thống kê Lượt trả lời',
        description: 'Read the learning stats of attempts and mock tests'
      }
    ]
  },
  {
    group: 'Quản lý Gói điểm',
    permissions: [
      { code: 'CREDIT_PACKAGE:LIST', name: 'Xem tất cả Gói điểm', description: 'List every credit package' },
      { code: 'CREDIT_PACKAGE:CREATE', name: 'Thêm mới Gói điểm', description: 'Create new credit package' },
      { code: 'CREDIT_PACKAGE:UPDATE', name: 'Cập nhật Gói điểm', description: 'Update a credit package' },
      { code: 'CREDIT_PACKAGE:DELETE', name: 'Xóa Gói điểm', description: 'Delete a draft credit package' }
    ]
  },
  {
    group: 'Quản lý Giao dịch',
    permissions: [
      { code: 'PAYMENT:LIST', name: 'Danh sách Giao dịch', description: 'List the payments of every learner' },
      {
        code: 'PAYMENT:UPDATE',
        name: 'Kiểm tra lại Giao dịch',
        description: 'Ask the payment provider about a payment again'
      }
    ]
  },
  {
    group: 'Quản lý Lịch sử credit',
    permissions: [
      { code: 'CREDIT_LOG:LIST', name: 'Danh sách Lịch sử credit', description: 'List the credit history of a learner' }
    ]
  },
  {
    group: 'Quản lý Bảng giá',
    permissions: [
      { code: 'PRICING:UPDATE', name: 'Cập nhật Bảng giá', description: 'Change the points charged for an action' }
    ]
  }
]

const CREDIT_PACKAGES_SEED = [
  { amount: 10000, bonusPercent: 0 },
  { amount: 30000, bonusPercent: 10 },
  { amount: 50000, bonusPercent: 15 },
  { amount: 100000, bonusPercent: 20 }
] as const

const VOICES_SEED = [
  {
    name: 'Aria',
    voiceCode: 'en-US-AriaNeural',
    gender: VOICE_GENDER.FEMALE,
    locale: 'en-US',
    speed: 1.0,
    pitch: 0,
    status: VOICE_STATUS.ACTIVE,
    isDefault: true
  },
  {
    name: 'Guy',
    voiceCode: 'en-US-GuyNeural',
    gender: VOICE_GENDER.MALE,
    locale: 'en-US',
    speed: 0.95,
    pitch: 0,
    status: VOICE_STATUS.ACTIVE,
    isDefault: false
  }
] as const

const resolveAdminPasswordHash = (): string => {
  const fromEnv = process.env.SEED_ADMIN_PASSWORD_HASH?.trim()
  if (!fromEnv) return DEFAULT_ADMIN_PASSWORD_HASH
  if (!BCRYPT_HASH_PREFIX.test(fromEnv)) {
    throw new Error('SEED_ADMIN_PASSWORD_HASH must be a valid bcrypt hash')
  }
  return fromEnv
}

export const syncAllIndexes = async (): Promise<number> => {
  const models = Object.values(mongoose.models)
  let failed = 0

  for (const model of models) {
    try {
      const dropped = await model.syncIndexes()
      const note = dropped.length > 0 ? `dropped: ${dropped.join(', ')}` : 'in sync'
      console.log(`[db:seed] index ${model.modelName}: ${note}`)
    } catch (error) {
      failed += 1
      console.error(`[db:seed] index ${model.modelName}: failed`, error)
    }
  }

  return failed
}

const seedPermissions = async () => {
  const permissionIds: mongoose.Types.ObjectId[] = []

  for (const { group, permissions } of PERMISSION_CATALOG) {
    const permissionGroup = await PermissionGroup.findOneAndUpdate(
      { name: group },
      { $setOnInsert: { name: group } },
      { upsert: true, returnDocument: 'after' }
    )

    for (const permission of permissions) {
      const doc = await Permission.findOneAndUpdate(
        { code: permission.code },
        {
          $set: {
            name: permission.name,
            description: permission.description,
            permissionGroupId: permissionGroup._id
          }
        },
        { upsert: true, returnDocument: 'after' }
      )
      permissionIds.push(doc._id)
    }
  }

  return permissionIds
}

const seedGroups = async (permissionIds: mongoose.Types.ObjectId[]) => {
  const adminGroup = await Group.findOneAndUpdate(
    { name: GROUP_NAME.ADMIN },
    {
      $set: { description: 'Quản trị viên hệ thống' },
      $addToSet: { permissionIds: { $each: permissionIds } }
    },
    { upsert: true, returnDocument: 'after' }
  )

  await Group.findOneAndUpdate(
    { name: GROUP_NAME.USER },
    {
      $set: { description: 'Người dùng' },
      $setOnInsert: { permissionIds: [] }
    },
    { upsert: true, returnDocument: 'after' }
  )

  return adminGroup
}

const seedVoices = async () => {
  let defaultVoice = await Voice.findOne({ isDefault: true })

  for (const voice of VOICES_SEED) {
    const makeDefault = voice.isDefault && !defaultVoice
    const saved = await Voice.findOneAndUpdate(
      { voiceCode: voice.voiceCode },
      {
        $set: {
          name: voice.name,
          gender: voice.gender,
          locale: voice.locale,
          speed: voice.speed,
          pitch: voice.pitch,
          status: voice.status
        },
        $setOnInsert: { isDefault: makeDefault }
      },
      { upsert: true, returnDocument: 'after' }
    )
    if (saved.isDefault) defaultVoice = saved
  }

  return defaultVoice
}

const seedThemes = async () => {
  for (const [index, { slug, name }] of THEMES_SEED.entries()) {
    await Theme.updateOne({ slug }, { $setOnInsert: { name, order: index + 1 } }, { upsert: true })
  }
}

const seedSuperAdmin = async (
  adminGroupId: mongoose.Types.ObjectId,
  defaultVoiceId: mongoose.Types.ObjectId | undefined
) => {
  await Account.findOneAndUpdate(
    { email: SEED_ADMIN_EMAIL },
    {
      $set: {
        email: SEED_ADMIN_EMAIL,
        password: resolveAdminPasswordHash(),
        fullName: SEED_ADMIN_NAME,
        groupId: adminGroupId,
        isSuperAdmin: true,
        status: ACCOUNT_STATUS.ACTIVE,
        deletedAt: null,
        ...(defaultVoiceId ? { selectedVoiceId: defaultVoiceId } : {})
      },
      $setOnInsert: { balance: 0 }
    },
    { upsert: true, returnDocument: 'after' }
  )
}

const seedBilling = async () => {
  for (const item of CREDIT_PACKAGES_SEED) {
    await CreditPackage.findOneAndUpdate(
      { amount: item.amount },
      {
        $set: {
          bonusPercent: item.bonusPercent,
          points: computePoints(item.amount, item.bonusPercent),
          status: CREDIT_PACKAGE_STATUS.ACTIVE
        }
      },
      { upsert: true, returnDocument: 'after' }
    )
  }

  for (const rule of PRICING_SEED) {
    await PricingRule.findOneAndUpdate(
      { type: rule.type, part: rule.part },
      { $set: { points: rule.points } },
      { upsert: true, returnDocument: 'after' }
    )
  }
}

export const seedDatabase = async (options: { syncIndexes?: boolean } = {}): Promise<{ failedIndexes: number }> => {
  const failedIndexes = options.syncIndexes === false ? 0 : await syncAllIndexes()
  const permissionIds = await seedPermissions()
  const adminGroup = await seedGroups(permissionIds)
  const defaultVoice = await seedVoices()
  await seedThemes()
  await seedSuperAdmin(adminGroup._id, defaultVoice?._id)
  await seedBilling()

  return { failedIndexes }
}

const runCli = async (): Promise<void> => {
  await connectDB()
  try {
    const { failedIndexes } = await seedDatabase()
    console.log('[db:seed] Bootstrap data seeded successfully')
    if (failedIndexes > 0) process.exitCode = 1
  } finally {
    await closeDB()
  }
}

if (require.main === module) {
  runCli().catch((error: unknown) => {
    console.error('[db:seed] Failed:', error)
    process.exit(1)
  })
}
