import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { SocketService } from '~/core/realtime/socket.service'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { LiveKitProvider } from '~/modules/voice-room/adapters/livekit.provider'
import { LIVEKIT_WEBHOOK_EVENTS, VOICE_ROOM_SOCKET_EVENTS } from '~/modules/voice-room/voice-room.constants'
import { VoiceRoom } from '~/modules/voice-room/voice-room.model'
import { VoiceRoomService } from '~/modules/voice-room/voice-room.service'
import { registerVoiceRoomSocket } from '~/modules/voice-room/voice-room.socket'
import { createAccount } from '../billing/billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'

const liveKit = {
  people: [] as string[],
  createRoom: vi.fn(),
  deleteRoom: vi.fn(),
  generateToken: vi.fn(async () => 'live-token'),
  getServerUrl: () => 'wss://live.test',
  listRooms: async (names: string[]) => names.map((name) => ({ name, numParticipants: 1 })),
  listParticipants: async () => liveKit.people.map((identity) => ({ identity, name: identity })),
  getParticipantCount: async () => liveKit.people.length,
  removeParticipant: vi.fn()
}
const socket = { toRoom: vi.fn(), leaveRoom: vi.fn() }

let app: ReturnType<typeof createApp>
let hostId: string
let friendId: string

const as = (userId: string) => ({ Authorization: `Bearer ${accessTokenForUser(userId)}` })
const newUser = async () => String((await createAccount(0))._id)

const openRoom = async (body: Record<string, unknown> = {}) => {
  const res = await request(app)
    .post('/api/v1/voice-room')
    .set(as(hostId))
    .send({ title: 'Part 2 tonight', maxParticipants: 3, ...body })
  expect(res.status).toBe(201)
  return res.body.data.room as { id: string; inviteCode?: string; welcomeMessage: string | null }
}
const join = (roomId: string, userId: string, inviteCode?: string) =>
  request(app).post(`/api/v1/voice-room/${roomId}/join`).set(as(userId)).send({ inviteCode })
const read = (roomId: string, userId: string) => request(app).get(`/api/v1/voice-room/${roomId}`).set(as(userId))
const act = (roomId: string, action: string, targetUserId: string) =>
  request(app).post(`/api/v1/voice-room/${roomId}/${action}`).set(as(hostId)).send({ targetUserId })
const listedIds = async (userId?: string) => {
  const res = await request(app)
    .get('/api/v1/voice-room')
    .set(userId ? as(userId) : {})
  return res.body.data.map((room: { id: string }) => room.id)
}

describe('voice rooms', () => {
  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(LiveKitProvider, liveKit as never)
    container.registerInstance(SocketService, socket as never)
    app = createApp()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    vi.clearAllMocks()
    liveKit.people = []
    hostId = await newUser()
    friendId = await newUser()
  })

  it('[learner-redesign AC17] opens a public room to everyone, with the greeting of the host', async () => {
    const room = await openRoom({ welcomeMessage: 'Hi [username]' })

    expect(room.inviteCode).toBeUndefined()
    expect(room.welcomeMessage).toBe('Hi [username]')
    expect(await listedIds()).toEqual([room.id])
    expect((await join(room.id, friendId)).status).toBe(200)
  })

  it('[learner-redesign AC17] lets people into a private room only with the current link', async () => {
    const room = await openRoom({ isPrivate: true })
    expect(room.inviteCode).toMatch(/^[\w-]{22}$/)

    for (const code of [undefined, 'A'.repeat(22)]) {
      const refused = await join(room.id, friendId, code)
      expect(refused.status).toBe(ERROR_CODES.VOICE_ROOM_INVITE_INVALID.status)
      expect(refused.body.errorCode).toBe(ERROR_CODES.VOICE_ROOM_INVITE_INVALID.code)
    }
    expect((await read(room.id, friendId)).status).toBe(404)

    const joined = await join(room.id, friendId, room.inviteCode)
    expect(joined.status).toBe(200)
    expect(joined.body.data.token).toBe('live-token')
    expect(joined.body.data.room.inviteCode).toBeUndefined()
  })

  it('[learner-redesign AC23] shows an introduction to the people of the same room only', async () => {
    const room = await openRoom()
    await Account.updateOne({ _id: friendId }, { bio: 'I am shy', occupation: 'STUDENT', interests: ['TRAVEL'] })
    const readFriend = (readerId: string) =>
      request(app).get(`/api/v1/voice-room/${room.id}/participants/${friendId}`).set(as(readerId))
    await join(room.id, friendId)
    expect((await readFriend(hostId)).status).toBe(404)

    await join(room.id, hostId)
    expect((await readFriend(hostId)).body.data).toEqual({
      bio: 'I am shy',
      occupation: 'STUDENT',
      interests: ['TRAVEL']
    })

    await act(room.id, 'kick-participant', friendId)
    expect((await readFriend(hostId)).status).toBe(404)
    expect((await readFriend(friendId)).status).toBe(404)
  })

  it('[learner-redesign AC17] shows the link and the private room to its host only', async () => {
    const room = await openRoom({ isPrivate: true })
    await join(room.id, friendId, room.inviteCode)

    expect((await read(room.id, hostId)).body.data.inviteCode).toBe(room.inviteCode)
    expect((await read(room.id, friendId)).body.data.inviteCode).toBeUndefined()
    expect(await listedIds(hostId)).toEqual([room.id])
    expect(await listedIds(friendId)).toEqual([])
    expect(await listedIds()).toEqual([])
    expect(JSON.stringify(socket.toRoom.mock.calls)).not.toContain(room.inviteCode)
  })

  it('[learner-redesign AC17] ends the old link when the host makes a new one, but not for those already in', async () => {
    const room = await openRoom({ isPrivate: true })
    await join(room.id, friendId, room.inviteCode)

    const renew = (userId: string) => request(app).post(`/api/v1/voice-room/${room.id}/invite-code`).set(as(userId))
    expect((await renew(friendId)).status).toBe(403)
    const inviteCode = (await renew(hostId)).body.data.inviteCode

    expect(inviteCode).not.toBe(room.inviteCode)
    const lateId = await newUser()
    expect((await join(room.id, lateId, room.inviteCode)).status).toBe(403)
    expect((await join(room.id, lateId, inviteCode)).status).toBe(200)
    expect((await join(room.id, friendId)).status).toBe(200)
  })

  it('[learner-redesign AC17] gives a room a link when it turns private and keeps it from the others', async () => {
    const room = await openRoom()
    await join(room.id, friendId)
    const change = (isPrivate: boolean) =>
      request(app).patch(`/api/v1/voice-room/${room.id}`).set(as(hostId)).send({ isPrivate })

    const inviteCode = (await change(true)).body.data.inviteCode

    expect(inviteCode).toMatch(/^[\w-]{22}$/)
    expect(JSON.stringify(socket.toRoom.mock.calls)).not.toContain(inviteCode)
    expect((await read(room.id, friendId)).status).toBe(200)
    expect((await join(room.id, await newUser())).status).toBe(403)

    expect((await change(false)).body.data.inviteCode).toBeUndefined()
    expect((await join(room.id, await newUser())).status).toBe(200)
  })

  it('[learner-redesign AC18] keeps a removed person out of the room and of its chat', async () => {
    const room = await openRoom({ isPrivate: true })
    await join(room.id, friendId, room.inviteCode)

    expect((await act(room.id, 'kick-participant', friendId)).status).toBe(200)

    expect(liveKit.removeParticipant).toHaveBeenCalledWith(room.id, friendId)
    expect(socket.leaveRoom).toHaveBeenCalledWith(friendId, `voice-room:${room.id}`)
    const back = await join(room.id, friendId, room.inviteCode)
    expect(back.status).toBe(ERROR_CODES.VOICE_ROOM_REMOVED.status)
    expect(back.body.errorCode).toBe(ERROR_CODES.VOICE_ROOM_REMOVED.code)

    liveKit.removeParticipant.mockClear()
    socket.toRoom.mockClear()
    await container.resolve(VoiceRoomService).handleWebhookEvent({
      event: LIVEKIT_WEBHOOK_EVENTS.PARTICIPANT_JOINED,
      room: { name: room.id, numParticipants: 2 },
      participant: { identity: friendId, name: 'Friend' }
    } as never)
    expect(liveKit.removeParticipant).toHaveBeenCalledWith(room.id, friendId)
    expect(socket.toRoom).not.toHaveBeenCalled()
  })

  it('[learner-redesign AC18] lets only people of the room listen to it', async () => {
    const room = await openRoom({ isPrivate: true })
    await join(room.id, friendId, room.inviteCode)
    const outsiderId = await newUser()

    const hears = async (userId: string, roomId = room.id) => {
      const handlers = new Map<string, (roomId: string) => Promise<void>>()
      const client = { on: (event: string, handler: never) => handlers.set(event, handler), join: vi.fn() }
      registerVoiceRoomSocket(client as never, userId)
      await handlers.get(VOICE_ROOM_SOCKET_EVENTS.ROOM_JOIN)!(roomId)
      return client.join.mock.calls.length === 1
    }

    expect(await hears(hostId)).toBe(true)
    expect(await hears(friendId)).toBe(true)
    expect(await hears(outsiderId)).toBe(false)
    expect(await hears(hostId, 'not-an-id')).toBe(false)
    await act(room.id, 'kick-participant', friendId)
    expect(await hears(friendId)).toBe(false)
  })

  it('says that the room is full or has ended', async () => {
    const room = await openRoom({ maxParticipants: 2 })
    liveKit.people = [hostId, 'someone']

    const full = await join(room.id, friendId)
    expect(full.status).toBe(ERROR_CODES.VOICE_ROOM_FULL.status)
    expect(full.body.errorCode).toBe(ERROR_CODES.VOICE_ROOM_FULL.code)

    await request(app).delete(`/api/v1/voice-room/${room.id}`).set(as(hostId))
    expect(socket.toRoom).toHaveBeenCalledWith(`voice-room:${room.id}`, VOICE_ROOM_SOCKET_EVENTS.ROOM_CLOSED, {
      id: room.id
    })
    expect((await join(room.id, friendId)).status).toBe(404)
    expect((await VoiceRoom.findById(room.id).lean())?.status).toBe('CLOSED')
  })
})
