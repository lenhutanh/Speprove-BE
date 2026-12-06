import { emailSchema, otpSchema, passwordSchema } from '~/core/utils/validators.util'
import { createBodySchema, queryParamsSchema, updateBodySchema } from '~/core/persistence/base.validation'
import z from 'zod'

export const loginSchema = createBodySchema({
  email: emailSchema,
  password: passwordSchema
})

export const registerSchema = createBodySchema({
  email: emailSchema,
  password: passwordSchema,
  confirmPassword: passwordSchema
}).refine(
  async (data) => {
    return data.body.password === data.body.confirmPassword
  },
  {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['body', 'confirmPassword']
  }
)

export const verifySchema = createBodySchema({
  email: emailSchema,
  otp: otpSchema
})

export const forgotPasswordSchema = createBodySchema({
  email: emailSchema
})

export const resetPasswordSchema = createBodySchema({
  newPassword: passwordSchema,
  confirmPassword: passwordSchema,
  resetToken: z.string()
}).refine(
  async (data) => {
    return data.body.newPassword === data.body.confirmPassword
  },
  {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['body', 'confirmPassword']
  }
)

export const googleCallbackSchema = queryParamsSchema({
  code: z.string(),
  state: z.string()
})

export const changePasswordSchema = updateBodySchema({
  currentPassword: passwordSchema,
  newPassword: passwordSchema,
  confirmPassword: z.string()
}).refine(
  async (data) => {
    return data.body.newPassword === data.body.confirmPassword
  },
  {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['body', 'confirmPassword']
  }
)

export const setPasswordSchema = updateBodySchema({
  password: passwordSchema,
  confirmPassword: z.string()
}).refine(
  async (data) => {
    return data.body.password === data.body.confirmPassword
  },
  {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['body', 'confirmPassword']
  }
)
