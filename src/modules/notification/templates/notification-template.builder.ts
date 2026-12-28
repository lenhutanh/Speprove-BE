export const paymentSucceededTemplate = (credits: number) => ({
  title: 'Thanh toán thành công',
  body: `Bạn đã được cộng ${credits} credit vào tài khoản.`
})

export const mockTestCompletedTemplate = () => ({
  title: 'Bài thi thử đã có kết quả',
  body: 'Bài thi thử Speaking của bạn đã được chấm xong. Mở để xem điểm của từng phần.'
})

export const levelTestCompletedTemplate = () => ({
  title: 'Bài kiểm tra của bạn đã có kết quả',
  body: 'Mở để xem trình độ hiện tại và chặng tiếp theo của bạn.'
})

export const stageTestCompletedTemplate = () => ({
  title: 'Mini test của bạn đã có kết quả',
  body: 'Mở để xem báo cáo của chặng vừa học và chặng tiếp theo.'
})

export const levelTestFailedTemplate = () => ({
  title: 'Có câu cần thu lại',
  body: 'Hệ thống chưa chấm được vài câu trong bài kiểm tra của bạn. Bạn chỉ cần thu lại mấy câu đó, miễn phí.'
})

export const assessmentRefundedTemplate = () => ({
  title: 'Đã hoàn credit cho bài chấm lỗi',
  body: 'Hệ thống không chấm được bài của bạn. Số credit đã trừ cho bài này đã về lại tài khoản.'
})
