import { createTransport } from 'nodemailer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { isPermanentProviderError } from '~/core/resilience/provider-error.util'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { SmtpMailProvider } from './smtp-mail.provider'

vi.mock('nodemailer', () => ({ createTransport: vi.fn() }))

describe('SMTP mail provider', () => {
  const original = { ...env.MAIL.SMTP }
  const sendMail = vi.fn()
  const send = () => new SmtpMailProvider(new ResilienceRegistry()).send('user@example.com', 'Subject', '<p>Hi</p>')

  beforeEach(() => {
    vi.mocked(createTransport)
      .mockReset()
      .mockReturnValue({ sendMail } as never)
    sendMail.mockReset().mockResolvedValue({ messageId: '<id@smtp>' })
    Object.assign(env.MAIL.SMTP, { HOST: 'smtp.example.com', PORT: 587, USER: 'user', PASSWORD: 'secret' })
  })
  afterEach(() => void Object.assign(env.MAIL.SMTP, original))

  it('sends the email from the configured sender', async () => {
    await expect(send()).resolves.toMatchObject({ messageId: '<id@smtp>' })

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'smtp.example.com', port: 587, auth: { user: 'user', pass: 'secret' } })
    )
    expect(sendMail).toHaveBeenCalledExactlyOnceWith({
      from: { name: env.MAIL.SENDER_NAME, address: env.MAIL.SENDER_EMAIL },
      to: 'user@example.com',
      subject: 'Subject',
      html: '<p>Hi</p>'
    })
  })

  it.each([
    [465, true],
    [2465, true],
    [587, false],
    [2587, false]
  ])('never sends the password in plain text: on port %i TLS starts at once: %s', async (port, secure) => {
    env.MAIL.SMTP.PORT = port

    await send()

    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure, requireTLS: true }))
  })

  it.each([
    [535, true],
    [451, false]
  ])('makes one try and reports reply %i as permanent: %s', async (responseCode, permanent) => {
    sendMail.mockRejectedValue(Object.assign(new Error('refused'), { responseCode }))

    const error = await send().catch((reason: unknown) => reason)

    expect(isPermanentProviderError(error)).toBe(permanent)
    expect(sendMail).toHaveBeenCalledTimes(1)
  })
})
