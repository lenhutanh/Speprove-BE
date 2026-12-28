import { LedgerNote } from './credit-log.type'

const KEY = {
  signupGift: 'credit_log.signup_gift',
  topUp: 'credit_log.payment_success',
  practiceCharge: 'credit_log.practice_deduct',
  practiceRefund: 'credit_log.practice_refund',
  mockCharge: 'credit_log.session_deduct',
  mockRefund: 'credit_log.session_refund',
  stepReward: 'credit_log.step_reward',
  miniTestReward: 'credit_log.mini_test_reward',
  milestoneReward: 'credit_log.milestone_reward',
  milestoneTestCharge: 'credit_log.milestone_test_deduct'
} as const

const label = (sessionType: string) => sessionType.replace(/_/g, ' ').toUpperCase()

export const LEDGER_NOTE = {
  signupGift: (): LedgerNote => ({
    description: 'Quà tặng thành viên mới',
    descriptionKey: KEY.signupGift
  }),

  topUp: (payment: { points: number; amount: number; method: string }): LedgerNote => ({
    description: `Nạp ${payment.points} điểm`,
    descriptionKey: KEY.topUp,
    descriptionMetadata: { points: payment.points, amount: payment.amount, method: payment.method }
  }),

  practiceCharge: (part: number, questionId: string): LedgerNote => ({
    description: `Luyện tập Speaking Part ${part}`,
    descriptionKey: KEY.practiceCharge,
    descriptionMetadata: { part, questionId }
  }),

  practiceRefund: (attemptId: string, part: number): LedgerNote => ({
    description: `Hoàn tiền luyện tập Speaking Part ${part} (lỗi hệ thống)`,
    descriptionKey: KEY.practiceRefund,
    descriptionMetadata: { attemptId, part }
  }),

  mockCharge: (sessionType: string): LedgerNote => ({
    description: `Thi thử Speaking: ${label(sessionType)}`,
    descriptionKey: KEY.mockCharge,
    descriptionMetadata: { type: sessionType }
  }),

  mockRefund: (sessionId: string, sessionType: string): LedgerNote => ({
    description: `Hoàn tiền thi thử Speaking: ${label(sessionType)} (lỗi hệ thống)`,
    descriptionKey: KEY.mockRefund,
    descriptionMetadata: { sessionId, type: sessionType }
  }),

  stepReward: (step: number): LedgerNote => ({
    description: `Học xong các buổi của chặng ${step}`,
    descriptionKey: KEY.stepReward,
    descriptionMetadata: { step }
  }),

  miniTestReward: (step: number): LedgerNote => ({
    description: `Hoàn thành Mini test của chặng ${step}`,
    descriptionKey: KEY.miniTestReward,
    descriptionMetadata: { step }
  }),

  milestoneTestCharge: (band: number): LedgerNote => ({
    description: `Làm lại bài lên mốc ${band.toFixed(1)}`,
    descriptionKey: KEY.milestoneTestCharge,
    descriptionMetadata: { band }
  }),

  milestoneReward: (band: number): LedgerNote => ({
    description: `Chạm mốc ${band.toFixed(1)}`,
    descriptionKey: KEY.milestoneReward,
    descriptionMetadata: { band }
  })
}
