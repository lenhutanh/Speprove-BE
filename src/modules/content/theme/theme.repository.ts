import { BaseRepository } from '~/core/persistence/base.repository'
import { Theme, ThemeType } from './theme.model'
import { IThemeRepository } from './theme.repository.interface'

export class ThemeRepository extends BaseRepository<ThemeType> implements IThemeRepository {
  constructor() {
    super(Theme)
  }
}
