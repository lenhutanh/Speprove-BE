import 'reflect-metadata'
import { PermissionGroup } from '../modules/account/permission-group/permission-group.model'
import { Permission } from '../modules/account/permission/permission.model'
import { Group } from '../modules/account/group/group.model'
import { connectDB } from '~/config/mongodb.config'
import bcrypt from 'bcrypt'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Account } from '~/modules/account/account.model'
import { Forecast } from '~/modules/content/forecast/forecast.model'
import { Question } from '~/modules/content/question/question.model'
import { Session } from '~/modules/auth/session/session.model'
import { Topic } from '~/modules/content/topic/topic.model'
import { Voice } from '~/modules/content/voice/voice.model'
import { File } from '~/modules/file/file.model'
import { CreditPackage } from '~/modules/billing/package/credit-package.model'
import { CREDIT_PACKAGE_STATUS } from '~/modules/billing/package/credit-package.constants'
import { computePoints } from '~/modules/billing/package/credit-package.util'
import { PRICING_SEED } from '~/modules/billing/pricing/pricing.constants'
import { PricingRule } from '~/modules/billing/pricing/pricing.model'
import { ForecastTopic } from '~/modules/content/forecast-topic/forecast-topic.model'
import { ForecastQuestion } from '~/modules/content/forecast-question/forecast-question.model'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import { AttemptEvidence } from '~/modules/assessment/analysis/attempt-evidence.model'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { QuestionVocabulary } from '~/modules/content/vocabulary/question-vocabulary.model'
import { Vocabulary } from '~/modules/content/vocabulary/vocabulary.model'
import { GeneratedAudio } from '~/modules/tts/generated-audio.model'
import { Payment } from '~/modules/billing/payment/payment.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { AccountProvider } from '~/modules/auth/social-identity/account-provider.model'
import { VOICE_GENDER, VOICE_STATUS } from '~/modules/content/voice/voice.constants'

type PermissionSeed = { code: string; name: string; description: string }
type PermissionCatalogEntry = { group: string; permissions: PermissionSeed[] }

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

export const seedData = async () => {
  try {
    await connectDB()

    await Promise.all([
      PermissionGroup.deleteMany({}),
      Permission.deleteMany({}),
      Group.deleteMany({}),
      Account.deleteMany({}),
      Forecast.deleteMany({}),
      Question.deleteMany({}),
      Session.deleteMany({}),
      Topic.deleteMany({}),
      Voice.deleteMany({}),
      File.deleteMany({}),
      CreditPackage.deleteMany({}),
      PricingRule.deleteMany({}),
      ForecastTopic.deleteMany({}),
      ForecastQuestion.deleteMany({}),
      Attempt.deleteMany({}),
      AttemptAnalysis.deleteMany({}),
      AttemptEvidence.deleteMany({}),
      MockTest.deleteMany({}),
      Vocabulary.deleteMany({}),
      QuestionVocabulary.deleteMany({}),
      GeneratedAudio.deleteMany({}),
      Payment.deleteMany({}),
      CreditLog.deleteMany({}),
      AccountProvider.deleteMany({})
    ])

    console.log('✅ Đã xóa sạch các collection trong Database.')

    const permissionIds = []
    for (const { group, permissions } of PERMISSION_CATALOG) {
      const permissionGroup = await PermissionGroup.create({ name: group })
      const created = await Permission.insertMany(
        permissions.map((permission) => ({ ...permission, permissionGroupId: permissionGroup._id }))
      )
      permissionIds.push(...created.map((permission) => permission._id))
    }

    const groups = await Group.insertMany([
      {
        name: GROUP_NAME.ADMIN,
        description: 'Quản trị viên hệ thống',
        permissionIds: permissionIds
      },
      {
        name: GROUP_NAME.USER,
        description: 'Người dùng',
        permissionIds: []
      }
    ])

    await Account.create({
      email: 'admin@example.com',
      password: await bcrypt.hash('admin123654', 10),
      fullName: 'Super Admin',
      groupId: groups[0]._id,
      isSuperAdmin: true,
      status: ACCOUNT_STATUS.ACTIVE
    })

    await Account.create({
      email: 'user01@example.com',
      password: await bcrypt.hash('user123654', 10),
      fullName: 'Normal User',
      groupId: groups[1]._id,
      status: ACCOUNT_STATUS.ACTIVE
    })

    await CreditPackage.insertMany(
      [
        { amount: 10000, bonusPercent: 0 },
        { amount: 30000, bonusPercent: 10 },
        { amount: 50000, bonusPercent: 15 },
        { amount: 100000, bonusPercent: 20 }
      ].map((item) => ({
        ...item,
        points: computePoints(item.amount, item.bonusPercent),
        status: CREDIT_PACKAGE_STATUS.ACTIVE
      }))
    )

    await PricingRule.insertMany(PRICING_SEED.map((rule) => ({ ...rule })))

    const seededVoices = await Voice.insertMany([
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
    ])
    console.log(`✅ Khởi tạo các Voice thành công: ${seededVoices.map((v) => v.name).join(', ')}`)

    console.log('🎉 Quá trình seeding dữ liệu cơ bản đã hoàn tất thành công!')
    process.exit(0)
  } catch (error: any) {
    console.error('❌ Lỗi script seedData:', error)
    process.exit(1)
  }
}

seedData()
