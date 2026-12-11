import mongoose, { InferSchemaType, Schema } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'

const listItemSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, required: true },
    code: { type: String, default: '' },
    format: { type: String, default: '' },
    name: { type: String, default: '' },
    rank: { type: Number, required: true }
  },
  { timestamps: true }
)
listItemSchema.index({ ownerId: 1, rank: -1, _id: -1 })

export type ListItemType = InferSchemaType<typeof listItemSchema>

export const ListItem = mongoose.model<ListItemType>('ListItem', listItemSchema)

export class ListItemRepository extends BaseRepository<ListItemType> {
  constructor() {
    super(ListItem)
  }
}
