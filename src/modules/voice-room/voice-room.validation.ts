import { z } from 'zod'
import { idParamSchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { VOICE_ROOM_CONFIG, VOICE_ROOM_LEVEL, VOICE_ROOM_POLICY, VOICE_ROOM_TOPIC_TYPE } from './voice-room.constants'

export const createVoiceRoomSchema = z.object({
  body: z
    .object({
      title: requiredString(1, 100),
      topicType: z.enum(Object.values(VOICE_ROOM_TOPIC_TYPE) as [string, ...string[]]).optional(),
      level: z.enum(Object.values(VOICE_ROOM_LEVEL) as [string, ...string[]]).optional(),
      maxParticipants: z.coerce.number().int().min(2).max(10).default(2),
      isPrivate: z.boolean().optional().default(false),
      pinCode: z
        .string()
        .regex(/^\d{6}$/, 'PIN code must be exactly 6 digits')
        .optional()
        .nullable()
    })
    .refine((data) => !data.isPrivate || (data.isPrivate && !!data.pinCode), {
      message: 'PIN code is required for private rooms',
      path: ['pinCode']
    })
    .strip()
})

export const VOICE_ROOM_LIST = defineList({
  pagination: 'offset',
  filters: {
    topicType: z.enum(Object.values(VOICE_ROOM_TOPIC_TYPE) as [string, ...string[]]).optional(),
    level: z.enum(Object.values(VOICE_ROOM_LEVEL) as [string, ...string[]]).optional(),
    isPrivate: z.stringbool().optional()
  },
  searchable: ['title'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getActiveVoiceRoomsSchema = VOICE_ROOM_LIST.requestSchema

export const getVoiceRoomByIdSchema = idParamSchema

export const joinVoiceRoomSchema = z.object({
  params: idParamSchema.shape.params,
  body: z
    .object({
      pinCode: z
        .string()
        .regex(/^\d{6}$/, 'PIN code must be exactly 6 digits')
        .optional()
    })
    .strip()
})

export const leaveVoiceRoomSchema = idParamSchema

export const updateVoiceRoomSchema = z.object({
  params: idParamSchema.shape.params,
  body: z
    .object({
      title: z.string().trim().min(1).max(100).optional(),
      topicType: z.enum(Object.values(VOICE_ROOM_TOPIC_TYPE) as [string, ...string[]]).optional(),
      level: z.enum(Object.values(VOICE_ROOM_LEVEL) as [string, ...string[]]).optional(),
      maxParticipants: z.coerce.number().int().min(2).max(10).optional(),
      isPrivate: z.boolean().optional(),
      pinCode: z
        .string()
        .regex(/^\d{6}$/, 'PIN code must be exactly 6 digits')
        .optional()
        .nullable(),
      speakingPolicy: z.enum(Object.values(VOICE_ROOM_POLICY) as [string, ...string[]]).optional(),
      questionPinPolicy: z.enum(Object.values(VOICE_ROOM_POLICY) as [string, ...string[]]).optional(),
      welcomeMessage: z.string().trim().max(VOICE_ROOM_CONFIG.MAX_WELCOME_MESSAGE_LENGTH).optional().nullable()
    })
    .refine((data) => data.isPrivate === undefined || !data.isPrivate || (data.isPrivate && !!data.pinCode), {
      message: 'PIN code is required when room is private',
      path: ['pinCode']
    })
    .strip()
})

export const participantActionSchema = z.object({
  params: idParamSchema.shape.params,
  body: z
    .object({
      targetUserId: objectIdSchema
    })
    .strip()
})

export const pinQuestionSchema = z.object({
  params: idParamSchema.shape.params,
  body: z.object({
    questionId: objectIdSchema
  })
})

export const unpinQuestionSchema = idParamSchema
