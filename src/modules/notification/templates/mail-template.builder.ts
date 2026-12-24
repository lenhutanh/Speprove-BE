export const registerOtpTemplate = (otp: string) => {
  return {
    subject: 'Mã xác minh của bạn trên Speprove',
    htmlContent: `
      <div style="font-family: Arial, sans-serif;">
        <h1>Xác minh email</h1>
        <p>Mã xác minh của bạn là:</p>
        <p style="font-size: 20px; font-weight: bold;">${otp}</p>
        <p>Mã dùng được trong 3 phút.</p>
        <p>Nếu bạn không yêu cầu mã này, bạn chỉ cần bỏ qua email.</p>
      </div>
    `
  }
}
