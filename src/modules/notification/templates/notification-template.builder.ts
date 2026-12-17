export const paymentSucceededTemplate = (credits: number) => ({
  title: 'Thanh toán thành công',
  body: `Bạn đã được cộng ${credits} điểm vào tài khoản.`
})

export const mockTestCompletedTemplate = () => ({
  title: 'Bài thi thử đã có kết quả',
  body: 'Bài thi thử Speaking của bạn đã được chấm xong. Mở để xem điểm của từng phần.'
})

export const assessmentRefundedTemplate = () => ({
  title: 'Đã hoàn điểm cho bài chấm lỗi',
  body: 'Hệ thống không chấm được bài của bạn. Số điểm đã trừ cho bài này đã được hoàn vào tài khoản.'
})
