import mongoose from 'mongoose'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { VOICE_GENDER, VOICE_LIMITS, VOICE_STATUS } from './voice.constants'
import { Voice } from './voice.model'
import {
  updateVoiceSchema,
  voiceCodeSchema,
  voiceNameSchema,
  voicePitchSchema,
  voiceSpeedSchema,
  voiceListQuerySchema,
  voiceStatusSchema
} from './voice.validation'

const VALID_VOICE = {
  name: 'Aria',
  voiceCode: 'en-US-AriaNeural',
  gender: VOICE_GENDER.FEMALE,
  locale: 'en-US',
  speed: 1,
  pitch: 0,
  status: VOICE_STATUS.INACTIVE,
  isDefault: false
}

const modelAccepts = async (field: string, value: unknown) => {
  try {
    await new Voice({ ...VALID_VOICE, [field]: value }).validate([field])
    return true
  } catch (error) {
    if (error instanceof mongoose.Error.ValidationError) return false
    throw error
  }
}

const zodAccepts = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success

const cases: { field: string; schema: z.ZodType; values: { value: unknown; valid: boolean }[] }[] = [
  {
    field: 'name',
    schema: voiceNameSchema,
    values: [
      { value: 'A', valid: true },
      { value: 'a'.repeat(VOICE_LIMITS.NAME_MAX), valid: true },
      { value: 'a'.repeat(VOICE_LIMITS.NAME_MAX + 1), valid: false },
      { value: '   ', valid: false },
      { value: '', valid: false }
    ]
  },
  {
    field: 'voiceCode',
    schema: voiceCodeSchema,
    values: [
      { value: 'en-US-AriaNeural', valid: true },
      { value: 'en-us-arianeural', valid: true },
      { value: 'en-US-AndrewMultilingualNeural', valid: true },
      { value: 'zh-CN-liaoning-XiaobeiNeural', valid: true },
      { value: 'iu-Latn-CA-SiqiniqNeural', valid: true },
      { value: 'en-US-Aria', valid: false },
      { value: 'abc', valid: false },
      { value: 'en-US-AriaNeural; drop', valid: false },
      { value: `en-US-${'a'.repeat(VOICE_LIMITS.VOICE_CODE_MAX)}Neural`, valid: false }
    ]
  },
  {
    field: 'speed',
    schema: voiceSpeedSchema,
    values: [
      { value: VOICE_LIMITS.SPEED_MIN, valid: true },
      { value: VOICE_LIMITS.SPEED_MAX, valid: true },
      { value: 1.25, valid: true },
      { value: VOICE_LIMITS.SPEED_MIN - 0.01, valid: false },
      { value: VOICE_LIMITS.SPEED_MAX + 0.01, valid: false },
      { value: 1.234, valid: false }
    ]
  },
  {
    field: 'pitch',
    schema: voicePitchSchema,
    values: [
      { value: VOICE_LIMITS.PITCH_MIN, valid: true },
      { value: VOICE_LIMITS.PITCH_MAX, valid: true },
      { value: 0, valid: true },
      { value: VOICE_LIMITS.PITCH_MIN - 1, valid: false },
      { value: VOICE_LIMITS.PITCH_MAX + 1, valid: false },
      { value: 5.5, valid: false }
    ]
  },
  {
    field: 'status',
    schema: voiceStatusSchema,
    values: [
      { value: VOICE_STATUS.ACTIVE, valid: true },
      { value: VOICE_STATUS.INACTIVE, valid: true },
      { value: 'PENDING', valid: false },
      { value: 1, valid: false }
    ]
  }
]

describe('voice validation', () => {
  describe.each(cases)('$field', ({ field, schema, values }) => {
    it.each(values)('[AC14e, AC14f] $value: Zod and the model agree ($valid)', async ({ value, valid }) => {
      expect(zodAccepts(schema, value)).toBe(valid)
      expect(await modelAccepts(field, value)).toBe(valid)
    })
  })

  it('[AC14e] bounds the locale filled by the server in the model', async () => {
    expect(await modelAccepts('locale', 'zh-CN-liaoning')).toBe(true)
    expect(await modelAccepts('locale', 'e')).toBe(false)
    expect(await modelAccepts('locale', 'x'.repeat(VOICE_LIMITS.LOCALE_MAX + 1))).toBe(false)
  })

  it('[AC14a] accepts only the voice genders in the model', async () => {
    expect(await modelAccepts('gender', VOICE_GENDER.MALE)).toBe(true)
    expect(await modelAccepts('gender', 'NEUTRAL')).toBe(false)
  })

  it('[AC8, AC10] rejects an update without any editable field', () => {
    const params = { id: '64b000000000000000000001' }

    expect(updateVoiceSchema.safeParse({ params, body: {} }).success).toBe(false)
    expect(updateVoiceSchema.safeParse({ params, body: { voiceCode: 'en-US-GuyNeural' } }).success).toBe(false)
    expect(updateVoiceSchema.safeParse({ params, body: { name: 'Aria' } }).success).toBe(true)
  })

  describe('voice list query', () => {
    const parse = (query: Record<string, unknown>) => voiceListQuerySchema.safeParse({ query })

    it('[AC1, AC2] accepts a search, an accent and a gender', () => {
      const result = parse({ search: '  ar ', locale: 'en-US', gender: VOICE_GENDER.FEMALE })

      expect(result.success).toBe(true)
      expect(result.data!.query).toEqual({ search: 'ar', locale: 'en-US', gender: VOICE_GENDER.FEMALE })
    })

    it('[AC3] refuses a gender that is not a voice gender', () => {
      expect(parse({ gender: 'NEUTRAL' }).success).toBe(false)
      expect(parse({ gender: 'female' }).success).toBe(false)
      expect(parse({ gender: VOICE_GENDER.MALE }).success).toBe(true)
    })

    it('[AC3] bounds the accent like the model', () => {
      expect(parse({ locale: 'x'.repeat(VOICE_LIMITS.LOCALE_MAX + 1) }).success).toBe(false)
      expect(parse({ locale: 'x'.repeat(VOICE_LIMITS.LOCALE_MAX) }).success).toBe(true)
      expect(parse({ locale: 'e' }).success).toBe(false)
    })

    it('[AC3, AC4] drops the keys the list does not declare and parses an empty query to {}', () => {
      expect(parse({ status: 'ACTIVE', page: '2', sortBy: 'name' }).data!.query).toEqual({})
      expect(parse({}).data!.query).toEqual({})
    })
  })
})
