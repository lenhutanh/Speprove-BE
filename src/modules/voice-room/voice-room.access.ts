import crypto from 'node:crypto'
import { Entity, isEntity } from '~/core/persistence/entity.util'
import type { VoiceRoomType } from './voice-room.model'

const INVITE_CODE_BYTES = 16

type Room = Entity<VoiceRoomType>

export const newInviteCode = (): string => crypto.randomBytes(INVITE_CODE_BYTES).toString('base64url')

const digest = (code: string): Buffer => crypto.createHash('sha256').update(code).digest()

export const matchesInvite = (room: Room, code?: string): boolean =>
  !!code && !!room.inviteCode && crypto.timingSafeEqual(digest(room.inviteCode), digest(code))

const hasId = (ids: unknown[] | undefined, userId?: string): boolean =>
  !!userId && !!ids?.some((id) => String(id) === userId)

export const isHostOf = (room: Room, userId?: string): boolean => {
  if (!userId) return false
  return (isEntity(room.hostId) ? room.hostId.id : room.hostId) === userId
}

export const isRemovedFrom = (room: Room, userId?: string): boolean => hasId(room.removedUserIds, userId)

export const hasJoined = (room: Room, userId: string): boolean =>
  !isRemovedFrom(room, userId) && hasId(room.memberIds, userId)

/** Whether the person may be in the room without showing an invite: a public room, its host, or someone let in before. */
export const mayEnter = (room: Room, userId?: string): boolean =>
  !isRemovedFrom(room, userId) && (!room.isPrivate || isHostOf(room, userId) || hasId(room.memberIds, userId))
