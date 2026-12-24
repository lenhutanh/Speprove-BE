import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { WebhookReceiver } from 'livekit-server-sdk'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { VoiceRoomService } from './voice-room.service'
import { logger } from '~/core/logging/logger'

@singleton()
export class VoiceRoomController {
  constructor(private readonly voiceRoomService: VoiceRoomService) {}

  public async createRoom(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    const result = await this.voiceRoomService.createRoom(userId, req.validated.body)
    return ResponseTransformer.success(res, result, 'Create voice room successfully', StatusCodes.CREATED)
  }

  public async getActiveRooms(req: Request, res: Response) {
    const rooms = await this.voiceRoomService.getActiveRooms(req.validated?.query, req.user?.id)
    return ResponseTransformer.page(res, rooms, 'Get active voice rooms successfully')
  }

  public async getRoomById(req: Request, res: Response) {
    const userId = req.user?.id
    const result = await this.voiceRoomService.getRoomById(req.validated.params.id, userId)
    return ResponseTransformer.success(res, result, 'Get voice room details successfully')
  }

  public async joinRoom(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    const result = await this.voiceRoomService.joinRoom(req.validated.params.id, userId, req.validated.body)
    return ResponseTransformer.success(res, result, 'Join voice room successfully')
  }

  public async getIntroduction(req: AuthenticatedRequest, res: Response) {
    const { id, userId } = req.validated.params
    const introduction = await this.voiceRoomService.getIntroduction(id, req.user.id, userId)
    return ResponseTransformer.success(res, introduction, 'Get introduction successfully')
  }

  public async leaveRoom(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    await this.voiceRoomService.leaveRoom(req.validated.params.id, userId)
    return ResponseTransformer.successNoData(res, 'Leave voice room successfully')
  }

  public async closeRoom(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    await this.voiceRoomService.closeRoom(req.validated.params.id, userId)
    return ResponseTransformer.successNoData(res, 'Close voice room successfully')
  }

  public async updateRoom(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    const result = await this.voiceRoomService.updateRoom(req.validated.params.id, userId, req.validated.body)
    return ResponseTransformer.success(res, result, 'Update voice room successfully')
  }

  public async renewInviteCode(req: AuthenticatedRequest, res: Response) {
    const result = await this.voiceRoomService.renewInviteCode(req.validated.params.id, req.user.id)
    return ResponseTransformer.success(res, result, 'Invite code renewed successfully')
  }

  public async pinQuestion(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    const result = await this.voiceRoomService.pinQuestion(
      req.validated.params.id,
      userId,
      req.validated.body.questionId
    )
    return ResponseTransformer.success(res, result, 'Pin question successfully')
  }

  public async unpinQuestion(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    await this.voiceRoomService.unpinQuestion(req.validated.params.id, userId)
    return ResponseTransformer.successNoData(res, 'Unpin question successfully')
  }

  public async transferHost(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    const result = await this.voiceRoomService.transferHost(
      req.validated.params.id,
      userId,
      req.validated.body.targetUserId
    )
    return ResponseTransformer.success(res, result, 'Host permissions transferred successfully')
  }

  public async muteParticipant(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    await this.voiceRoomService.muteParticipant(req.validated.params.id, userId, req.validated.body.targetUserId)
    return ResponseTransformer.successNoData(res, 'Participant muted successfully')
  }

  public async unmuteParticipant(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    await this.voiceRoomService.unmuteParticipant(req.validated.params.id, userId, req.validated.body.targetUserId)
    return ResponseTransformer.successNoData(res, 'Participant unmuted successfully')
  }

  public async kickParticipant(req: AuthenticatedRequest, res: Response) {
    const userId = req.user.id
    await this.voiceRoomService.kickParticipant(req.validated.params.id, userId, req.validated.body.targetUserId)
    return ResponseTransformer.successNoData(res, 'Participant removed from room successfully')
  }

  public async handleWebhook(req: Request, res: Response) {
    if (env.LIVEKIT.API_KEY && env.LIVEKIT.API_SECRET) {
      const receiver = new WebhookReceiver(env.LIVEKIT.API_KEY, env.LIVEKIT.API_SECRET)
      try {
        const authHeader = req.headers.authorization
        if (authHeader) {
          let rawBody = ''
          if (Buffer.isBuffer(req.body)) {
            rawBody = req.body.toString('utf-8')
          } else if (typeof req.body === 'string') {
            rawBody = req.body
          } else {
            rawBody = JSON.stringify(req.body)
          }

          const event = await receiver.receive(rawBody, authHeader)
          await this.voiceRoomService.handleWebhookEvent(event)
        }
      } catch (err: any) {
        logger.warn('LiveKit webhook error:', err?.message || err)
      }
    }
    return res.status(StatusCodes.OK).send('OK')
  }
}
