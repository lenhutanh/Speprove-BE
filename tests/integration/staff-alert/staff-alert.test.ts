import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '~/core/logging/logger'
import { SocketService } from '~/core/realtime/socket.service'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { Group } from '~/modules/account/group/group.model'
import { Permission } from '~/modules/account/permission/permission.model'
import { PAYMENT_STATUS } from '~/modules/billing/payment/payment.constants'
import { FORECAST_STATUS } from '~/modules/content/forecast/forecast.constants'
import { Forecast } from '~/modules/content/forecast/forecast.model'
import { forecastPeriodAt } from '~/modules/content/forecast/forecast.util'
import { NOTIFICATION_KIND } from '~/modules/notification/notification.constants'
import { Notification } from '~/modules/notification/notification.model'
import { PaymentStatsService } from '~/modules/billing/public'
import { StaffAlertService } from '~/modules/staff-alert/staff-alert.service'
import { STAFF_ALERT_PERMISSION } from '~/modules/staff-alert/staff-alert.constants'
import { createAccount, createPayment } from '../billing/billing.fixtures'
import { addAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { oid } from '../../support/practice-harness'
import { setupTestContainer } from '../../support/test-container'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const ago = (ms: number) => new Date(Date.now() - ms)

const socket = { emit: vi.fn(), emitAndDisconnect: vi.fn() }
const run = () => container.resolve(StaffAlertService).run()

const createStaff = async (permission: string | null, overrides: Record<string, unknown> = {}) => {
  const account = await createAccount()
  if (permission) {
    const held = await Permission.findOneAndUpdate(
      { code: permission },
      { $setOnInsert: { code: permission, name: permission } },
      { upsert: true, returnDocument: 'after' }
    )
    await Group.updateOne({ _id: account.groupId }, { $set: { permissionIds: [held!._id] } })
  }
  await Account.updateOne({ _id: account._id }, { $set: overrides })
  return String(account._id)
}

const publishCurrentQuarter = async () => {
  const { quarter, year } = forecastPeriodAt(new Date())
  await Forecast.create({ name: 'Current', slug: 'current', quarter, year, status: FORECAST_STATUS.PUBLISHED })
}

const received = async (userId: string) =>
  (await Notification.find({ userId }).sort({ createdAt: 1, _id: 1 }).lean()).map(
    ({ type, title, body, refId, refCode }) => ({
      type,
      title,
      body,
      refId: refId && String(refId),
      refCode
    })
  )
const kinds = async (userId: string) => (await received(userId)).map(({ type }) => type)

describe('staff alerts', () => {
  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(SocketService, socket as never)
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    vi.restoreAllMocks()
    socket.emit.mockClear()
    await resetMongo()
    await publishCurrentQuarter()
  })

  it('says nothing when nothing waits', async () => {
    await createStaff(STAFF_ALERT_PERMISSION.PAYMENT)

    await run()

    expect(await Notification.countDocuments()).toBe(0)
  })

  describe('[AC9] who is told', () => {
    beforeEach(async () => {
      await createPayment(String((await createAccount())._id), 1700000000001, { expiresAt: ago(2 * HOUR) })
    })

    it('tells the active accounts that hold the permission, and the super admin', async () => {
      const told = [
        await createStaff(STAFF_ALERT_PERMISSION.PAYMENT),
        await createStaff(STAFF_ALERT_PERMISSION.PAYMENT),
        await createStaff(null, { isSuperAdmin: true })
      ]
      await createStaff(STAFF_ALERT_PERMISSION.FORECAST)
      await createStaff(null)
      await createStaff(STAFF_ALERT_PERMISSION.PAYMENT, { status: ACCOUNT_STATUS.LOCKED })
      await createStaff(STAFF_ALERT_PERMISSION.PAYMENT, { deletedAt: new Date() })

      await run()

      expect((await Notification.distinct('userId')).map(String).sort()).toEqual([...told].sort())
      expect(socket.emit.mock.calls.map(([userId, event]) => [userId, event]).sort()).toEqual(
        told.map((userId) => [userId, 'notification:new']).sort()
      )
    })

    it('tells a person once, and still tells someone who joins later', async () => {
      const first = await createStaff(STAFF_ALERT_PERMISSION.PAYMENT)
      await run()
      const second = await createStaff(STAFF_ALERT_PERMISSION.PAYMENT)
      await run()

      expect(await kinds(first)).toEqual([NOTIFICATION_KIND.PAYMENT_OVERDUE])
      expect(await kinds(second)).toEqual([NOTIFICATION_KIND.PAYMENT_OVERDUE])
    })
  })

  describe('[AC9] payments', () => {
    it('names the order, the learner and the money of an overdue and of an underpaid payment', async () => {
      const staff = await createStaff(STAFF_ALERT_PERMISSION.PAYMENT)
      const learner = await createAccount()
      const overdue = await createPayment(String(learner._id), 1700000000001, { expiresAt: ago(2 * HOUR) })
      const short = await createPayment(String(learner._id), 1700000000002, {
        expiresAt: ago(MINUTE),
        status: PAYMENT_STATUS.EXPIRED,
        amountPaid: 20000
      })

      await run()

      expect(await received(staff)).toEqual([
        {
          type: NOTIFICATION_KIND.PAYMENT_OVERDUE,
          title: 'Đơn SP1700000000001 đang chờ quá lâu',
          body: `${learner.fullName} nạp 50.000đ, đã hết hạn hơn 1 giờ mà chưa có kết quả.`,
          refId: String(overdue._id),
          refCode: 'SP1700000000001'
        },
        {
          type: NOTIFICATION_KIND.PAYMENT_UNDERPAID,
          title: 'Đơn SP1700000000002 chuyển thiếu tiền',
          body: `${learner.fullName} mới chuyển 20.000đ trên 50.000đ, nên credit chưa được cộng.`,
          refId: String(short._id),
          refCode: 'SP1700000000002'
        }
      ])
    })

    it.each([
      ['a payment that expired less than an hour ago', { expiresAt: ago(HOUR - MINUTE) }],
      ['a learner who can still transfer the rest', { expiresAt: new Date(Date.now() + MINUTE), amountPaid: 20000 }],
      ['a payment that was paid after all', { expiresAt: ago(2 * HOUR), status: PAYMENT_STATUS.SUCCESS }],
      ['a payment from days ago', { expiresAt: ago(48 * HOUR), status: PAYMENT_STATUS.EXPIRED, amountPaid: 20000 }]
    ])('leaves out %s', async (_, overrides) => {
      const staff = await createStaff(STAFF_ALERT_PERMISSION.PAYMENT)
      await createPayment(String((await createAccount())._id), 1700000000001, overrides)

      await run()

      expect(await kinds(staff)).toEqual([])
    })
  })

  describe('[AC10] scoring', () => {
    const answer = (minutesAgo: number, fields: Record<string, unknown> = {}) =>
      addAnswer(String(oid()), ago(minutesAgo * MINUTE), { status: 'FAILED', ...fields } as never)

    it('tells once about a row of failures, and again only after scoring worked in between', async () => {
      const staff = await createStaff(STAFF_ALERT_PERMISSION.SCORING)
      for (let minute = 30; minute > 26; minute--) await answer(minute)
      await run()
      expect(await kinds(staff)).toEqual([])

      await answer(26)
      await run()
      await answer(25)
      await run()
      expect(await kinds(staff)).toEqual([NOTIFICATION_KIND.SCORING_FAILING])

      await answer(20, { status: 'DONE' })
      await run()
      for (let minute = 10; minute > 5; minute--) await answer(minute)
      await run()
      expect(await kinds(staff)).toEqual([NOTIFICATION_KIND.SCORING_FAILING, NOTIFICATION_KIND.SCORING_FAILING])
    })

    it('counts the answers of one stopped mock test once', async () => {
      const staff = await createStaff(STAFF_ALERT_PERMISSION.SCORING)
      const mockTestId = oid()
      for (let minute = 30; minute > 20; minute--)
        await answer(minute, { mockTestId, kind: 'MOCK_TEST', order: minute })

      await run()

      expect(await kinds(staff)).toEqual([])
    })
  })

  it('[AC11] tells once per quarter that the running quarter has no published set', async () => {
    const staff = await createStaff(STAFF_ALERT_PERMISSION.FORECAST)
    const { quarter, year } = forecastPeriodAt(new Date())
    await Forecast.updateMany({}, { $set: { quarter: 3, year: year - 1 } })

    await run()
    await run()

    expect(await received(staff)).toEqual([
      {
        type: NOTIFICATION_KIND.FORECAST_MISSING,
        title: `Quý ${quarter}, ${year} chưa có bộ đề`,
        body: `Người học vẫn đang dùng bộ đề Quý 3, ${year - 1}.`,
        refId: undefined,
        refCode: undefined
      }
    ])
  })

  it('[AC12] goes on with the other checks when one fails', async () => {
    const staff = await createStaff(STAFF_ALERT_PERMISSION.FORECAST)
    await Forecast.deleteMany({})
    vi.spyOn(container.resolve(PaymentStatsService), 'findToHandle').mockRejectedValue(new Error('database is down'))
    const error = vi.spyOn(logger, 'error')

    await run()

    expect(await kinds(staff)).toEqual([NOTIFICATION_KIND.FORECAST_MISSING])
    expect(error).toHaveBeenCalledWith('[StaffAlert] check failed', expect.any(Error))
  })
})
