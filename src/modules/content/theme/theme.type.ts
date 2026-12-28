import { z } from 'zod'
import { createThemeSchema, updateThemeSchema } from './theme.validation'

export type CreateThemeBodyType = z.infer<typeof createThemeSchema>['body']
export type UpdateThemeBodyType = z.infer<typeof updateThemeSchema>['body']
