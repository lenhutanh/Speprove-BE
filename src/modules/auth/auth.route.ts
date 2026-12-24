import express, { Request } from 'express'
import { AuthController } from '~/modules/auth/auth.controller'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import {
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  googleCallbackSchema,
  googleMobileSchema,
  loginSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  setPasswordSchema,
  verifyChangeEmailSchema,
  verifySchema
} from './auth.validation'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { rateLimitMiddleware } from '~/core/middlewares/rate-limiter.middleware'
import { AUTH_RATE_LIMITS } from './auth.constants'
import { normalizeEmail } from './auth.util'

const router = express.Router()

const ipKey = (req: Request) => req.ip || 'anonymous'
const emailKey = (req: Request) => normalizeEmail(String(req.validated?.body?.email || req.body?.email || 'unknown'))

const applyRateLimit = (
  cfg: { limit: number; windowMs: number; action: string; isStrict: boolean },
  keyBuilder?: (req: Request) => string
) => rateLimitMiddleware(cfg.limit, cfg.windowMs, cfg.action, cfg.isStrict, undefined, keyBuilder)

router.post(
  '/login',
  applyRateLimit(AUTH_RATE_LIMITS.LOGIN, ipKey),
  validateMiddleware(loginSchema),
  bindHandler(AuthController, 'login')
)
router.post(
  '/register',
  applyRateLimit(AUTH_RATE_LIMITS.REGISTER_IP, ipKey),
  validateMiddleware(registerSchema),
  applyRateLimit(AUTH_RATE_LIMITS.REGISTER_EMAIL, emailKey),
  bindHandler(AuthController, 'register')
)
router.post(
  '/resend-otp',
  applyRateLimit(AUTH_RATE_LIMITS.RESEND_OTP_IP, ipKey),
  validateMiddleware(resendOtpSchema),
  applyRateLimit(AUTH_RATE_LIMITS.RESEND_OTP_EMAIL, emailKey),
  bindHandler(AuthController, 'resendOtp')
)
router.post(
  '/verify-register',
  applyRateLimit(AUTH_RATE_LIMITS.VERIFY_OTP_IP, ipKey),
  validateMiddleware(verifySchema),
  applyRateLimit(AUTH_RATE_LIMITS.VERIFY_OTP_EMAIL, emailKey),
  bindHandler(AuthController, 'verifyRegister')
)
router.post('/refresh', applyRateLimit(AUTH_RATE_LIMITS.REFRESH), bindHandler(AuthController, 'refreshToken'))
router.post('/logout', authMiddleware.isAuthorizedOptional, bindHandler(AuthController, 'logout'))
router.post(
  '/forgot-password',
  applyRateLimit(AUTH_RATE_LIMITS.FORGOT_PASSWORD_IP, ipKey),
  validateMiddleware(forgotPasswordSchema),
  applyRateLimit(AUTH_RATE_LIMITS.FORGOT_PASSWORD_EMAIL, emailKey),
  bindHandler(AuthController, 'forgotPassword')
)
router.post(
  '/verify-forgot-password',
  applyRateLimit(AUTH_RATE_LIMITS.VERIFY_OTP_IP, ipKey),
  validateMiddleware(verifySchema),
  applyRateLimit(AUTH_RATE_LIMITS.VERIFY_OTP_EMAIL, emailKey),
  bindHandler(AuthController, 'verifyForgotPassword')
)
router.post(
  '/reset-password',
  applyRateLimit(AUTH_RATE_LIMITS.RESET_PASSWORD, ipKey),
  validateMiddleware(resetPasswordSchema),
  bindHandler(AuthController, 'resetPassword')
)

router.get('/google', bindHandler(AuthController, 'googleLogin'))
router.get('/google/callback', validateMiddleware(googleCallbackSchema), bindHandler(AuthController, 'googleCallback'))
router.post(
  '/google/mobile',
  applyRateLimit(AUTH_RATE_LIMITS.GOOGLE_MOBILE, ipKey),
  validateMiddleware(googleMobileSchema),
  bindHandler(AuthController, 'googleMobile')
)

router.put(
  '/change-password',
  authMiddleware.isAuthorized,
  validateMiddleware(changePasswordSchema),
  bindHandler(AuthController, 'changePassword')
)

router.put(
  '/set-password',
  authMiddleware.isAuthorized,
  validateMiddleware(setPasswordSchema),
  bindHandler(AuthController, 'setPassword')
)

router.post(
  '/change-email',
  authMiddleware.isAuthorized,
  applyRateLimit(AUTH_RATE_LIMITS.CHANGE_EMAIL),
  validateMiddleware(changeEmailSchema),
  applyRateLimit(AUTH_RATE_LIMITS.CHANGE_EMAIL_ADDRESS, emailKey),
  bindHandler(AuthController, 'changeEmail')
)

router.post(
  '/verify-change-email',
  authMiddleware.isAuthorized,
  applyRateLimit(AUTH_RATE_LIMITS.VERIFY_CHANGE_EMAIL),
  validateMiddleware(verifyChangeEmailSchema),
  bindHandler(AuthController, 'verifyChangeEmail')
)

router.post('/socket-ticket', authMiddleware.isAuthorized, bindHandler(AuthController, 'generateSocketTicket'))

export const authRoutes = router
