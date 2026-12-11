import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { FcmPushProvider } from '~/modules/notification/channels/push/fcm-push.provider'

const sendEachForMulticast = vi.hoisted(() => vi.fn())

vi.mock('firebase-admin/app', () => ({ cert: vi.fn(), getApps: () => [], initializeApp: () => ({}) }))
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEachForMulticast }) }))

describe('FCM push provider', () => {
  const delivered = { success: true }
  const failed = (code: string) => ({ success: false, error: { code, message: code } })
  const unavailable = failed('messaging/server-unavailable')

  const configure = (value: string) =>
    Object.assign(env.FIREBASE, { PROJECT_ID: value, CLIENT_EMAIL: value, PRIVATE_KEY: value })

  const fcmAnswers = (...responses: Array<{ success: boolean }>) =>
    sendEachForMulticast.mockResolvedValue({
      responses,
      successCount: responses.filter((item) => item.success).length,
      failureCount: responses.filter((item) => !item.success).length
    })

  const send = (fids: string[]) =>
    new FcmPushProvider(new ResilienceRegistry()).sendMulticast({ fids, title: 'Title', body: 'Body', data: {} })

  beforeEach(() => {
    sendEachForMulticast.mockReset()
    configure('configured')
  })

  afterEach(() => configure(''))

  it('[AC5] does nothing when Firebase is not configured', async () => {
    configure('')

    await expect(send(['a'])).resolves.toMatchObject({ successCount: 0, failureCount: 0 })
    expect(sendEachForMulticast).not.toHaveBeenCalled()
  })

  it('[AC5] targets installation IDs', async () => {
    fcmAnswers(delivered)

    await send(['a'])

    expect(sendEachForMulticast).toHaveBeenCalledWith(expect.objectContaining({ fids: ['a'] }))
  })

  it('[AC5, AC6] separates unregistered devices from temporary failures', async () => {
    fcmAnswers(delivered, failed('messaging/installation-id-not-registered'), unavailable)

    await expect(send(['a', 'b', 'c'])).resolves.toMatchObject({ invalidFids: ['b'], retryFids: ['c'] })
  })

  it('[AC6] fails when every device fails temporarily', async () => {
    fcmAnswers(unavailable, unavailable)

    await expect(send(['a', 'b'])).rejects.toThrow('FCM unavailable')
  })
})
