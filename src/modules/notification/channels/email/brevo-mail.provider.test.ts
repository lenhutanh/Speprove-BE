import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPermanentProviderError } from '~/core/resilience/provider-error.util'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { BrevoMailProvider } from '~/modules/notification/channels/email/brevo-mail.provider'

describe('Brevo mail provider', () => {
  const answer = (status: number, body: unknown) => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    )
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }
  const send = () => new BrevoMailProvider(new ResilienceRegistry()).send('user@example.com', 'Subject', '<p>Hi</p>')

  afterEach(() => vi.unstubAllGlobals())

  it('[AC2] sends a transactional email', async () => {
    const fetchMock = answer(201, { messageId: '<id@brevo>' })

    await expect(send()).resolves.toMatchObject({ messageId: '<id@brevo>' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    [503, false],
    [400, true]
  ])('[AC6] makes one request on status %i and reports it as permanent: %s', async (status, permanent) => {
    const fetchMock = answer(status, { message: 'failed' })

    const error = await send().catch((reason: unknown) => reason)

    expect(isPermanentProviderError(error)).toBe(permanent)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
