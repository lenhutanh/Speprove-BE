import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { FORECAST_LIMITS, FORECAST_STATUS, latestForecastYear } from './forecast.constants'

const forecastSchema = createBaseSchema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: FORECAST_LIMITS.NAME_MIN,
    maxlength: FORECAST_LIMITS.NAME_MAX
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: FORECAST_LIMITS.SLUG_MIN,
    maxlength: FORECAST_LIMITS.SLUG_MAX
  },
  description: { type: String, maxlength: FORECAST_LIMITS.DESCRIPTION_MAX },
  thumbnailId: { type: Schema.Types.ObjectId, ref: 'File' },
  quarter: { type: Number, required: true, min: FORECAST_LIMITS.QUARTER_MIN, max: FORECAST_LIMITS.QUARTER_MAX },
  year: {
    type: Number,
    required: true,
    min: FORECAST_LIMITS.YEAR_MIN,
    validate: { validator: (year: number) => year <= latestForecastYear(), message: 'Year is too far ahead' }
  },
  status: { type: String, enum: Object.values(FORECAST_STATUS), required: true, default: FORECAST_STATUS.DRAFT }
})

forecastSchema.index({ quarter: 1, year: 1 }, { unique: true })

export type ForecastType = InferSchemaType<typeof forecastSchema> & {
  _id: Types.ObjectId
}

export const Forecast = models.Forecast || model<ForecastType>('Forecast', forecastSchema)
