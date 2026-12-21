import z from 'zod'
import { createCreditPackageSchema, updateCreditPackageSchema } from './credit-package.validation'

export type CreateCreditPackageBodyType = z.infer<typeof createCreditPackageSchema>['body']
export type UpdateCreditPackageBodyType = z.infer<typeof updateCreditPackageSchema>['body']
