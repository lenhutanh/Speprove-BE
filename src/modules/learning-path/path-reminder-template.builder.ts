import { REMINDER_KIND, SESSION_KIND, SessionKind } from './learning-path.constants'
import type { Reminder } from './rules/reminder.util'

type Text = { title: string; body: string }

const SESSION_NAME: Record<SessionKind, string> = {
  [SESSION_KIND.PART_1]: 'buổi Part 1',
  [SESSION_KIND.PART_2]: 'buổi Part 2',
  [SESSION_KIND.PART_3]: 'buổi Part 3',
  [SESSION_KIND.REVIEW]: 'buổi ôn',
  [SESSION_KIND.MINI_TEST]: 'Mini test',
  [SESSION_KIND.MIXED]: 'buổi luyện nói'
}

/** The texts invite. They never blame, threaten or count a streak (AC59). */
export const pathReminderTemplate = (reminder: Reminder): Text => {
  switch (reminder.kind) {
    case REMINDER_KIND.EXAM:
      return {
        title: `Còn ${reminder.days} ngày nữa là tới ngày thi`,
        body: 'Bạn làm một bài thi thử đầy đủ để quen nhịp và biết phần nào nên luyện thêm nhé.'
      }
    case REMINDER_KIND.MILESTONE_TEST:
      return {
        title: `Bài kiểm tra mốc ${reminder.band.toFixed(1)} đã mở`,
        body: 'Bài này miễn phí và không có hạn. Khi nào sẵn sàng, bạn mở lộ trình để làm.'
      }
    case REMINDER_KIND.BREAK:
      return reminder.isLast
        ? {
            title: 'Lộ trình vẫn giữ chỗ cho bạn',
            body: 'Từ giờ Speprove sẽ không nhắc nữa. Khi nào muốn học tiếp, bạn bắt đầu lại ngay từ chỗ đang dở.'
          }
        : {
            title: 'Buổi học đang chờ bạn',
            body: 'Lộ trình vẫn ở đúng chỗ bạn dừng. Hôm nay bạn thử trả lời một câu thôi cũng được.'
          }
    case REMINDER_KIND.SESSION:
      return {
        title: `Hôm nay có ${SESSION_NAME[reminder.session]}`,
        body: `Khoảng ${reminder.minutes} phút. Bạn mở lộ trình là học được ngay.`
      }
  }
}
