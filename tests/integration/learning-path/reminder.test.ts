import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '~/core/logging/logger'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { PathReminderService } from '~/modules/learning-path/path-reminder.service'
import { PathSyncService } from '~/modules/learning-path/path-sync.service'
import { NOTIFICATION_TOKENS } from '~/modules/notification/notification.constants'
import { NotificationMapper } from '~/modules/notification/notification.mapper'
import { Notification } from '~/modules/notification/notification.model'
import { NotificationService } from '~/modules/notification/public'
import { addAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import { answerTask, fillForecast, MONDAY, newLearner, paths, save, travelTo } from './learning-path.fixtures'

const AT_SEVEN = '19:00:05'
const sendPush = vi.fn()
const run = () => container.resolve(PathReminderService).run()
const titles = async (userId: string) =>
  (await Notification.find({ userId }).sort({ createdAt: 1, _id: 1 }).lean()).map(({ title }) => title)
const reminderOf = async (userId: string) => (await LearningPath.findOne({ userId }).lean())!.reminder

const startPath = async () => {
  const userId = await newLearner()
  await save(userId, { speakingBand: 5 })
  return userId
}

describe('path reminders', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    const service = new NotificationService(
      container.resolve(NOTIFICATION_TOKENS.INotificationRepository),
      container.resolve(NotificationMapper),
      { send: vi.fn() } as never,
      { sendPush } as never
    )
    container.registerInstance(NotificationService, service)
    await startMongo()
    await Notification.init()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
    harness.reset()
    fillForecast()
    travelTo(MONDAY)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    sendPush.mockClear()
  })

  it('[AC56] reminds once a day, at the hour of the learner', async () => {
    const userId = await startPath()

    travelTo(MONDAY, '18:00:05')
    await run()
    expect(await titles(userId)).toEqual([])

    travelTo(MONDAY, AT_SEVEN)
    await run()
    await run()
    expect(await titles(userId)).toEqual([expect.stringMatching(/^Hôm nay có buổi Part \d$/)])
    expect(await Notification.findOne({ userId }).lean()).toMatchObject({ type: 'path_reminder' })
    expect(sendPush).toHaveBeenCalledOnce()
  })

  it('[AC56] says nothing on a day with an answer, also one that has no score yet', async () => {
    const userId = await startPath()
    await addAnswer(userId, new Date(), { status: 'PENDING' })

    travelTo(MONDAY, AT_SEVEN)
    await run()

    expect(await titles(userId)).toEqual([])
  })

  it('[AC57] falls silent after two reminders of a break, until the learner practices again', async () => {
    const userId = await startPath()
    for (const day of ['22', '23', '24', '25', '26', '27', '28', '29', '30']) {
      travelTo(`2026-12-${day}`, AT_SEVEN)
      await run()
    }
    expect(await titles(userId)).toEqual([
      'Hôm nay có buổi Part 1',
      'Buổi học đang chờ bạn',
      'Lộ trình vẫn giữ chỗ cho bạn'
    ])
    expect(await reminderOf(userId)).toMatchObject({ breakReminders: 2 })

    travelTo('2026-12-31')
    const { session } = await paths().getMine(userId)
    await answerTask(userId, session!.tasks[0])
    await paths().getMine(userId)
    travelTo('2027-01-01', AT_SEVEN)
    await run()

    expect(await titles(userId)).toHaveLength(4)
    expect((await titles(userId))[3]).toMatch(/^Hôm nay có/)
  })

  it('[AC58] keeps to the setting of the learner', async () => {
    const [off, early] = [await startPath(), await startPath()]
    await paths().saveReminder(off, { isOn: false, hour: 19 })
    await paths().saveReminder(early, { isOn: true, hour: 10 })

    travelTo(MONDAY, '10:00:05')
    await run()
    travelTo(MONDAY, AT_SEVEN)
    await run()

    expect(await titles(off)).toEqual([])
    expect(await titles(early)).toHaveLength(1)
  })

  it('does not write to people who left before the reminders, until they open their path', async () => {
    const userId = await startPath()
    await LearningPath.collection.updateMany({}, { $unset: { reminder: '' } })
    travelTo(MONDAY, AT_SEVEN)
    await run()
    expect(await titles(userId)).toEqual([])

    await paths().getMine(userId)
    expect(await reminderOf(userId)).toMatchObject({ isOn: true, hour: 19, breakReminders: 0 })
    await run()
    expect(await titles(userId)).toHaveLength(1)
  })

  it('skips a closed account, and an error of one learner does not stop the others', async () => {
    const [locked, broken, last] = [await startPath(), await startPath(), await startPath()]
    await Account.updateOne({ _id: locked }, { $set: { status: ACCOUNT_STATUS.LOCKED } })
    const service = container.resolve(PathSyncService)
    const sync = service.sync.bind(service)
    vi.spyOn(service, 'sync').mockImplementation(async (userId, request) => {
      if (userId === broken) throw new Error('broken path')
      return await sync(userId, request)
    })
    const logged = vi.spyOn(logger, 'error').mockReturnValue(logger)

    travelTo(MONDAY, AT_SEVEN)
    await run()

    expect(await titles(locked)).toEqual([])
    expect(await titles(broken)).toEqual([])
    expect(await titles(last)).toHaveLength(1)
    expect(logged).toHaveBeenCalledWith(expect.any(String), { userId: broken, error: 'broken path' })
  })
})
