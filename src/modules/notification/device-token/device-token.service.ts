import { inject, singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { MAX_DEVICES_PER_USER, NOTIFICATION_TOKENS } from '../notification.constants'
import { RegisterDeviceTokenBody, RemoveDeviceTokenBody } from './device-token.dto'
import { IDeviceTokenRepository } from './device-token.repository.interface'

@singleton()
export class DeviceTokenService {
  constructor(
    @inject(NOTIFICATION_TOKENS.IDeviceTokenRepository)
    private readonly deviceTokenRepository: IDeviceTokenRepository
  ) {}

  public async register(userId: string, body: RegisterDeviceTokenBody): Promise<{ registered: true }> {
    await this.deviceTokenRepository.upsertToken({
      userId,
      fid: body.fid,
      platform: body.platform,
      deviceId: body.deviceId
    })
    const fids = await this.deviceTokenRepository.findFidsByUserId(userId)
    await this.deviceTokenRepository.deleteByFids(fids.slice(MAX_DEVICES_PER_USER))
    return { registered: true }
  }

  public async remove(userId: string, body: RemoveDeviceTokenBody): Promise<{ removed: true }> {
    await this.deviceTokenRepository.removeUserFid(userId, body.fid)
    return { removed: true }
  }

  public async removeAll(userId: string): Promise<void> {
    try {
      await this.deviceTokenRepository.removeAllByUserId(userId)
    } catch (error) {
      logger.error('[DeviceTokenService] Failed to remove device tokens', {
        userId,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }
}
