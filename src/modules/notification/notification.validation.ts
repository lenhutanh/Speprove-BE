import { z } from 'zod'
import { defineList, ListQuery } from '~/core/persistence/list'
import { objectIdSchema } from '~/core/utils/validators.util'

const booleanQuerySchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => (typeof value === 'boolean' ? value : value === 'true'))

export const NOTIFICATION_LIST = defineList({
  pagination: 'offset',
  filters: {
    unreadOnly: booleanQuerySchema.optional()
  },
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getListNotificationSchema = NOTIFICATION_LIST.requestSchema
export type GetListNotificationQuery = ListQuery<typeof NOTIFICATION_LIST>

export const notificationIdParamSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
})
