import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { DeviceToken, DeviceTokenType } from './device-token.model'
import { IDeviceTokenRepository, UpsertDeviceTokenInput } from './device-token.repository.interface'

export class DeviceTokenRepository extends BaseRepository<DeviceTokenType> implements IDeviceTokenRepository {
  constructor() {
    super(DeviceToken)
  }

  public async upsertToken(input: UpsertDeviceTokenInput): Promise<Entity<DeviceTokenType>> {
    const now = new Date()

    if (input.deviceId) {
      await this.hardDeleteMany({
        fid: input.fid,
        $or: [{ userId: { $ne: input.userId } }, { deviceId: { $ne: input.deviceId } }]
      })

      const updated = await this.updateOne(
        { userId: input.userId, deviceId: input.deviceId },
        {
          $set: {
            userId: input.userId,
            fid: input.fid,
            platform: input.platform,
            deviceId: input.deviceId,
            lastActiveAt: now
          }
        },
        { upsert: true }
      )
      return updated!
    }

    const updated = await this.updateOne(
      { fid: input.fid },
      {
        $set: {
          userId: input.userId,
          fid: input.fid,
          platform: input.platform,
          lastActiveAt: now
        },
        $unset: { deviceId: 1 }
      },
      { upsert: true }
    )
    return updated!
  }

  public async removeUserFid(userId: string, fid: string): Promise<number> {
    return await this.hardDeleteMany({ userId, fid })
  }

  public async removeAllByUserId(userId: string): Promise<number> {
    return await this.hardDeleteMany({ userId })
  }

  public async findFidsByUserId(userId: string): Promise<string[]> {
    const docs = await this.findMany({ userId }, { select: 'fid', sort: { lastActiveAt: -1 }, limit: MAX_READ })
    return docs.map((doc) => doc.fid)
  }

  public async deleteByFids(fids: string[]): Promise<number> {
    if (fids.length === 0) return 0
    return await this.hardDeleteMany({ fid: { $in: fids } })
  }
}
