import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import { DevicePlatform } from '../notification.constants'
import type { DeviceTokenType } from './device-token.model'

export interface UpsertDeviceTokenInput {
  userId: string
  fid: string
  platform: DevicePlatform
  deviceId?: string
}

export interface IDeviceTokenRepository extends IBaseRepository<DeviceTokenType> {
  upsertToken(input: UpsertDeviceTokenInput): Promise<Entity<DeviceTokenType>>
  removeUserFid(userId: string, fid: string): Promise<number>
  removeAllByUserId(userId: string): Promise<number>
  findFidsByUserId(userId: string): Promise<string[]>
  deleteByFids(fids: string[]): Promise<number>
}
