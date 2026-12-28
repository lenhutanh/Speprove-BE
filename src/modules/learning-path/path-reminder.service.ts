import { inject, singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { vietnamDate, vietnamHour } from '~/core/utils/period.util'
import { AccountService } from '~/modules/account/public'
import { NOTIFICATION_KIND, NotificationService } from '~/modules/notification/public'
import { LearnerResultService } from '~/modules/practice/public'
import { LEARNING_PATH_TOKENS, REMINDER_JOB } from './learning-path.constants'
import type { ILearningPathRepository } from './learning-path.repository.interface'
import { pathReminderTemplate } from './path-reminder-template.builder'
import { PathSyncService } from './path-sync.service'
import { pickReminder } from './rules/reminder.util'

@singleton()
export class PathReminderService {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningPathRepository) private readonly pathRepository: ILearningPathRepository,
    private readonly pathSyncService: PathSyncService,
    private readonly accountService: AccountService,
    private readonly learnerResultService: LearnerResultService,
    private readonly notificationService: NotificationService
  ) {}

  /** Reminds the learners who chose this hour. A second run on the same day tells nobody again. */
  public async run(): Promise<void> {
    const hour = vietnamHour(new Date())
    let after: string | null = null
    do {
      const paths = await this.pathRepository.findToRemind(hour, after, REMINDER_JOB.PAGE)
      const active = await this.accountService.findActiveIds(paths.map(({ userId }) => userId))
      for (const userId of active) await this.remindSafely(userId)
      after = paths.length === REMINDER_JOB.PAGE ? paths[paths.length - 1].id : null
    } while (after)
  }

  private async remindSafely(userId: string): Promise<void> {
    try {
      await this.remind(userId)
    } catch (error) {
      logger.error('[PathReminder] A learner was not reminded', {
        userId,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }

  private async remind(userId: string): Promise<void> {
    const lastAnswerAt = await this.learnerResultService.findLastAnswerAt(userId)
    const lastAnswerOn = lastAnswerAt && vietnamDate(lastAnswerAt)
    if (lastAnswerOn === vietnamDate(new Date())) return

    const synced = await this.pathSyncService.sync(userId)
    const reminder = synced && pickReminder({ ...synced, lastAnswerOn })
    if (!reminder) return

    const sent = await this.notificationService.notifyUser({
      userId,
      type: NOTIFICATION_KIND.PATH_REMINDER,
      ...pathReminderTemplate(reminder),
      idempotencyKey: `path-reminder:${userId}:${synced.today}`
    })
    if (sent && reminder.state) await this.pathSyncService.sync(userId, { reminder: reminder.state })
  }
}
