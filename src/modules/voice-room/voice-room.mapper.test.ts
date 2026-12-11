import { container } from 'tsyringe'
import { describe, expect, it } from 'vitest'
import { env } from '~/config/env.config'
import { Entity } from '~/core/persistence/entity.util'
import { VoiceRoomType } from '~/modules/voice-room/voice-room.model'
import { VoiceRoomMapper } from '~/modules/voice-room/voice-room.mapper'

const AVATAR_ID = '6b1c299b799bd265b64f1e50'
const avatarFile = { id: AVATAR_ID, storageKey: `${AVATAR_ID}.png` }
const avatarUrl = `${env.STORAGE.PUBLIC_BASE_URL}/${avatarFile.storageKey}`

describe('VoiceRoomMapper', () => {
  it('shows the avatar of the voice room host, and null for a host without one', () => {
    const mapper = container.resolve(VoiceRoomMapper)
    const room = (avatarId?: unknown) =>
      ({
        id: 'r1',
        title: 'Room',
        hostId: { id: 'u1', fullName: 'Host', avatarId }
      }) as unknown as Entity<VoiceRoomType>

    expect(mapper.toResponse(room(avatarFile)).host.avatar).toBe(avatarUrl)
    expect(mapper.toResponse(room()).host.avatar).toBeNull()
  })
})
