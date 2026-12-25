import { InferSchemaType, model, models, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { THEME_LIMITS, THEME_STATUS } from './theme.constants'

const themeSchema = createBaseSchema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: THEME_LIMITS.NAME_MIN,
    maxlength: THEME_LIMITS.NAME_MAX
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  order: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: Object.values(THEME_STATUS),
    required: true,
    default: THEME_STATUS.ACTIVE
  }
})

export type ThemeType = InferSchemaType<typeof themeSchema> & {
  _id: Types.ObjectId
}

export const Theme = models.Theme || model<ThemeType>('Theme', themeSchema)
