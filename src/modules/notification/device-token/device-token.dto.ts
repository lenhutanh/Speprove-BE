import { DevicePlatform } from '../notification.constants'

export interface RegisterDeviceTokenBody {
  fid: string
  platform: DevicePlatform
  deviceId?: string
}

export interface RemoveDeviceTokenBody {
  fid: string
}
