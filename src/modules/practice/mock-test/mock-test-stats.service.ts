import { inject, singleton } from 'tsyringe'
import { watchSlow } from '~/core/utils/slow-read.util'
import { ContentUnitService } from '../../content/public'
import { ABANDONED_AFTER_MS, MOCK_TEST_TOKENS, MOCK_TEST_TYPE } from './mock-test.constants'
import { MockTestStatsDto } from './mock-test.dto'
import { IMockTestRepository } from './mock-test.repository.interface'

const emptyResults = (): MockTestStatsDto[] =>
  Object.values(MOCK_TEST_TYPE).map((type) => ({ type, tests: 0, completed: 0, abandoned: 0, failed: 0 }))

@singleton()
export class MockTestStatsService {
  constructor(
    @inject(MOCK_TEST_TOKENS.IMockTestRepository) private readonly mockTestRepository: IMockTestRepository,
    private readonly contentUnitService: ContentUnitService
  ) {}

  public async getStats(forecastId?: string): Promise<MockTestStatsDto[]> {
    return await watchSlow('mock-test', 'forecast', async () => {
      const scope = await this.contentUnitService.resolveForecastScope(forecastId)
      if (!scope.current) return emptyResults()

      const openBefore = new Date(Date.now() - ABANDONED_AFTER_MS)
      const rows = await this.mockTestRepository.countResults(scope.current.id, openBefore)
      const byType = new Map(rows.map((row) => [row.type, row]))
      return Object.values(MOCK_TEST_TYPE).map(
        (type) => byType.get(type) ?? { type, tests: 0, completed: 0, abandoned: 0, failed: 0 }
      )
    })
  }
}
