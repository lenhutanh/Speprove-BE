type Quarter = { quarter: number; year: number }
type PaymentFacts = { orderCode: number; learner?: string; amount: number; amountPaid: number }

const vnd = (amount: number) => `${amount.toLocaleString('vi-VN')}đ`
const nameOf = ({ quarter, year }: Quarter) => `Quý ${quarter}, ${year}`

export const paymentOverdueTemplate = ({ orderCode, learner, amount }: PaymentFacts) => ({
  title: `Đơn SP${orderCode} đang chờ quá lâu`,
  body: `${learner ?? 'Người học'} nạp ${vnd(amount)}, đã hết hạn hơn 1 giờ mà chưa có kết quả.`
})

export const paymentUnderpaidTemplate = ({ orderCode, learner, amount, amountPaid }: PaymentFacts) => ({
  title: `Đơn SP${orderCode} chuyển thiếu tiền`,
  body: `${learner ?? 'Người học'} mới chuyển ${vnd(amountPaid)} trên ${vnd(amount)}, nên credit chưa được cộng.`
})

export const scoringFailingTemplate = (count: number) => ({
  title: 'Chấm bài đang lỗi liên tục',
  body: `${count} lượt gần nhất đều chấm lỗi. Credit đã tự hoàn, nhưng nên kiểm tra dịch vụ chấm.`
})

export const forecastMissingTemplate = (current: Quarter, published: Quarter | null) => ({
  title: `${nameOf(current)} chưa có bộ đề`,
  body: published ? `Người học vẫn đang dùng bộ đề ${nameOf(published)}.` : 'Người học chưa có bộ đề nào để luyện.'
})
