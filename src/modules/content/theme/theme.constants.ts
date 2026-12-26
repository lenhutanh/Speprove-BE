export const THEME_STATUS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE'
} as const

export type ThemeStatus = (typeof THEME_STATUS)[keyof typeof THEME_STATUS]

export const THEME_LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 100,
  MAX: 100,
  SLUG_MAX: 150
} as const

/** What a default stage of the learning path takes: sessions of 30 minutes from band 5.0 */
export const DEFAULT_STAGE_NEEDS = { part1: 8, cueCards: 3, part3: 6 } as const

/** Value of the `themeId` filter for content without a theme */
export const NO_THEME = 'none'

export const THEME_MESSAGES = {
  NOT_FOUND: 'Theme not found',
  UNKNOWN_SLUG: 'Unknown theme',
  TAKEN: 'A theme with this name or slug already exists',
  NO_SLUG: 'The name needs at least one letter or digit',
  TOO_MANY: 'There are too many themes',
  ORDER_DUPLICATE: 'The same theme appears twice in the order',
  ORDER_STALE: 'The list of themes has changed, load it again'
} as const

export const THEME_TOKENS = {
  IThemeRepository: Symbol('IThemeRepository')
} as const

/** In the order learners meet them. The seed only adds what is missing, so an administrator can change all of it */
export const THEMES_SEED = [
  { slug: 'family-and-friends', name: 'Gia đình và bạn bè' },
  { slug: 'body-and-mind', name: 'Cơ thể và tinh thần' },
  { slug: 'health-and-food', name: 'Sức khỏe và ăn uống' },
  { slug: 'lifestyle-and-leisure', name: 'Lối sống và giải trí' },
  { slug: 'study', name: 'Học tập' },
  { slug: 'language-and-communication', name: 'Ngôn ngữ và giao tiếp' },
  { slug: 'travel', name: 'Du lịch' },
  { slug: 'time-and-history', name: 'Thời gian và lịch sử' },
  { slug: 'nature', name: 'Thiên nhiên' },
  { slug: 'space-and-science', name: 'Vũ trụ và khoa học' },
  { slug: 'buildings-and-homes', name: 'Nhà cửa và công trình' },
  { slug: 'technology', name: 'Công nghệ' },
  { slug: 'modern-world', name: 'Thế giới hiện đại' },
  { slug: 'city-life', name: 'Đời sống thành phố' },
  { slug: 'environment', name: 'Môi trường' },
  { slug: 'energy', name: 'Năng lượng' },
  { slug: 'business-and-work', name: 'Kinh doanh và công việc' },
  { slug: 'law', name: 'Pháp luật' },
  { slug: 'media', name: 'Truyền thông' },
  { slug: 'arts', name: 'Nghệ thuật' }
] as const
