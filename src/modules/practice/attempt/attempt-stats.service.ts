import { inject, singleton } from 'tsyringe'
import { fillDays, periodOf, StatsDays } from '~/core/utils/period.util'
import { watchSlow } from '~/core/utils/slow-read.util'
import { ATTEMPT_TOKENS } from './attempt.constants'
import { AttemptStatsDto } from './attempt.dto'
import { IAttemptRepository } from './attempt.repository.interface'

const shareOf = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole)

@singleton()
export class AttemptStatsService {
  constructor(@inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository) {}

  public async getStats(days: StatsDays): Promise<AttemptStatsDto> {
    const period = periodOf(days)
    const [learners, rows, failed] = await watchSlow('attempt', days, () =>
      Promise.all([
        this.attemptRepository.countLearners(period),
        this.attemptRepository.countByDay(period.from),
        this.attemptRepository.countFailed(period.from)
      ])
    )

    return {
      learners: { current: learners.current, previous: learners.previous },
      returnRate: {
        current: shareOf(learners.returned, learners.previous),
        previous: shareOf(learners.previousReturned, learners.beforePrevious)
      },
      days: fillDays(period, rows, (date) => ({ date, practice: 0, mock: 0 })),
      failed
    }
  }
}
