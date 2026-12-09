import { z } from 'zod'
import { defineList } from '~/core/persistence/list'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE } from './credit-log.constants'

export const CREDIT_LOG_LIST = defineList({
  pagination: 'offset',
  filters: {
    type: z.enum(Object.values(CREDIT_LOG_TYPE) as [string, ...string[]]).optional(),
    refType: z.enum(Object.values(CREDIT_LOG_REF_TYPE) as [string, ...string[]]).optional()
  },
  searchable: ['description'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getListCreditLogSchema = CREDIT_LOG_LIST.requestSchema
