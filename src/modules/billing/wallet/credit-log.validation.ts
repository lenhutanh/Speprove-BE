import { z } from 'zod'
import { defineList } from '~/core/persistence/list'
import { objectIdSchema } from '~/core/utils/validators.util'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE } from './credit-log.constants'

const FILTERS = {
  type: z.enum(Object.values(CREDIT_LOG_TYPE) as [string, ...string[]]).optional(),
  refType: z.enum(Object.values(CREDIT_LOG_REF_TYPE) as [string, ...string[]]).optional()
}

export const CREDIT_LOG_LIST = defineList({
  pagination: 'offset',
  filters: FILTERS,
  searchable: ['description'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getListCreditLogSchema = CREDIT_LOG_LIST.requestSchema

export const ADMIN_CREDIT_LOG_LIST = defineList({
  ...CREDIT_LOG_LIST,
  filters: { ...FILTERS, userId: objectIdSchema }
})

export const adminCreditLogListSchema = ADMIN_CREDIT_LOG_LIST.requestSchema
