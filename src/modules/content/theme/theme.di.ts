import { container } from 'tsyringe'
import { THEME_TOKENS } from './theme.constants'
import { ThemeRepository } from './theme.repository'

export const registerThemeModule = () => {
  container.registerSingleton(THEME_TOKENS.IThemeRepository, ThemeRepository)
}
