import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { ThemeType } from './theme.model'

export type IThemeRepository = IBaseRepository<ThemeType>
