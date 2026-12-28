import { NO_THEME } from './theme.constants'

// null also matches content stored before the field existed
export const themeFilter = (themeId: string): string | null => (themeId === NO_THEME ? null : themeId)
