import { z } from 'zod'
import { requiredString } from '~/core/utils/validators.util'
import { DEVICE_PLATFORM } from '../notification.constants'

export const registerDeviceTokenSchema = z.object({
  body: z.object({
    fid: requiredString(1, 255),
    platform: z.enum([DEVICE_PLATFORM.ANDROID, DEVICE_PLATFORM.WEB]),
    deviceId: requiredString(1, 255).optional()
  })
})

export const removeDeviceTokenSchema = z.object({
  body: z.object({
    fid: requiredString(1, 255)
  })
})
