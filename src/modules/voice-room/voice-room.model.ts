import mongoose, { Schema } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import {
  VOICE_ROOM_CONFIG,
  VOICE_ROOM_LEVEL,
  VOICE_ROOM_POLICY,
  VOICE_ROOM_STATUS,
  VOICE_ROOM_TOPIC_TYPE,
  VoiceRoomLevelType,
  VoiceRoomPolicyType,
  VoiceRoomStatusType,
  VoiceRoomTopicType
} from './voice-room.constants'

const voiceRoomSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  topicType: {
    type: String,
    enum: Object.values(VOICE_ROOM_TOPIC_TYPE),
    default: VOICE_ROOM_TOPIC_TYPE.FREE_TALK
  },
  level: {
    type: String,
    enum: Object.values(VOICE_ROOM_LEVEL),
    default: VOICE_ROOM_LEVEL.ALL
  },
  maxParticipants: {
    type: Number,
    required: true,
    min: 2,
    max: 10,
    default: 2
  },
  isPrivate: {
    type: Boolean,
    default: false
  },
  inviteCode: {
    type: String,
    default: null
  },
  hostId: {
    type: Schema.Types.ObjectId,
    ref: 'Account',
    required: true
  },
  memberIds: {
    type: [{ type: Schema.Types.ObjectId, ref: 'Account' }],
    default: []
  },
  removedUserIds: {
    type: [{ type: Schema.Types.ObjectId, ref: 'Account' }],
    default: []
  },
  status: {
    type: String,
    enum: Object.values(VOICE_ROOM_STATUS),
    default: VOICE_ROOM_STATUS.ACTIVE
  },
  startedAt: {
    type: Date,
    default: Date.now
  },
  endedAt: {
    type: Date,
    default: null
  },
  speakingPolicy: {
    type: String,
    enum: Object.values(VOICE_ROOM_POLICY),
    default: VOICE_ROOM_POLICY.ALL
  },
  questionPinPolicy: {
    type: String,
    enum: Object.values(VOICE_ROOM_POLICY),
    default: VOICE_ROOM_POLICY.HOST_ONLY
  },
  welcomeMessage: {
    type: String,
    default: null,
    trim: true,
    maxlength: VOICE_ROOM_CONFIG.MAX_WELCOME_MESSAGE_LENGTH
  },
  pinnedQuestionId: {
    type: Schema.Types.ObjectId,
    ref: 'Question',
    default: null
  }
})

voiceRoomSchema.index({ status: 1, createdAt: -1, _id: -1 })
voiceRoomSchema.index({ hostId: 1, status: 1 })

export type VoiceRoomType = mongoose.InferSchemaType<typeof voiceRoomSchema> & {
  _id: mongoose.Types.ObjectId
  topicType: VoiceRoomTopicType
  level: VoiceRoomLevelType
  status: VoiceRoomStatusType
  speakingPolicy: VoiceRoomPolicyType
  questionPinPolicy: VoiceRoomPolicyType
}

export const VoiceRoom = mongoose.models.VoiceRoom || mongoose.model<VoiceRoomType>('VoiceRoom', voiceRoomSchema)
