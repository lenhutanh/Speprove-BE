import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { Entity } from '~/core/persistence/entity.util'
import { generateSlug } from '~/modules/content/slugify.util'
import { THEME_LIMITS, THEME_MESSAGES, THEME_STATUS, THEME_TOKENS, ThemeStatus } from './theme.constants'
import { ThemeRefDto, ThemeResponseDto } from './theme.dto'
import { ThemeMapper } from './theme.mapper'
import type { ThemeType } from './theme.model'
import { IThemeRepository } from './theme.repository.interface'
import { CreateThemeBodyType, UpdateThemeBodyType } from './theme.type'
import { THEME_LIST } from './theme.validation'

@singleton()
export class ThemeService {
  constructor(
    @inject(THEME_TOKENS.IThemeRepository) private readonly themeRepository: IThemeRepository,
    private readonly themeMapper: ThemeMapper
  ) {}

  public async listAll(): Promise<ThemeResponseDto[]> {
    return this.themeMapper.toResponseList(await this.themeRepository.listAll(THEME_LIST))
  }

  public async listActive(): Promise<ThemeRefDto[]> {
    const themes = await this.themeRepository.listAll(THEME_LIST, {}, { status: THEME_STATUS.ACTIVE })
    return themes.map(({ id, name }) => ({ id, name }))
  }

  public async createNew({ name }: CreateThemeBodyType): Promise<ThemeResponseDto> {
    const slug = generateSlug(name)
    const themes = await this.listAll()
    if (themes.length >= THEME_LIMITS.MAX) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, THEME_MESSAGES.TOO_MANY)
    }
    this.assertNameFree(themes, name)

    const order = Math.max(0, ...themes.map((theme) => theme.order)) + 1
    try {
      return this.themeMapper.toResponse(
        await this.themeRepository.create({ name, slug, order, status: THEME_STATUS.ACTIVE })
      )
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, THEME_MESSAGES.TAKEN)
      throw error
    }
  }

  /** The slug stays: the import files name a theme by it. */
  public async update(id: string, { name }: UpdateThemeBodyType): Promise<ThemeResponseDto> {
    this.assertNameFree(await this.listAll(), name, id)
    return this.toFound(await this.themeRepository.updateById(id, { name }))
  }

  public async setStatus(id: string, status: ThemeStatus): Promise<ThemeResponseDto> {
    return this.toFound(await this.themeRepository.updateById(id, { status }))
  }

  public async setOrder(ids: string[]): Promise<void> {
    const known = new Set((await this.listAll()).map((theme) => theme.id))
    if (known.size !== ids.length || ids.some((id) => !known.has(id))) {
      throw new AppError(ERROR_CODES.CONFLICT, THEME_MESSAGES.ORDER_STALE)
    }
    await this.themeRepository.bulkWrite(
      ids.map((id, index) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: index + 1 } } } }))
    )
  }

  public async getRefs(ids: string[]): Promise<Map<string, ThemeRefDto>> {
    const distinct = [...new Set(ids)]
    if (distinct.length === 0) return new Map()
    const themes = await this.themeRepository.findMany(
      { _id: { $in: distinct } },
      { limit: distinct.length, select: 'name' }
    )
    return new Map(themes.map(({ id, name }) => [id, { id, name }]))
  }

  public async assertExists(id: string): Promise<void> {
    if ((await this.themeRepository.count({ _id: id })) === 0) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, THEME_MESSAGES.NOT_FOUND)
    }
  }

  /** Reads the themes an import names. One unknown slug refuses the whole import. */
  public async resolveSlugs(slugs: (string | undefined)[]): Promise<Map<string, string>> {
    const wanted = new Set(slugs.filter((slug) => slug !== undefined))
    if (wanted.size === 0) return new Map()
    const idBySlug = new Map((await this.listAll()).map((theme) => [theme.slug, theme.id]))
    const unknown = [...wanted].filter((slug) => !idBySlug.has(slug))
    if (unknown.length > 0) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, `${THEME_MESSAGES.UNKNOWN_SLUG}: ${unknown.join(', ')}`)
    }
    return idBySlug
  }

  private toFound(theme: Entity<ThemeType> | null): ThemeResponseDto {
    if (!theme) throw new AppError(ERROR_CODES.NOT_FOUND, THEME_MESSAGES.NOT_FOUND)
    return this.themeMapper.toResponse(theme)
  }

  private assertNameFree(themes: ThemeResponseDto[], name: string, ownId?: string): void {
    const key = name.toLowerCase()
    if (themes.some((theme) => theme.id !== ownId && theme.name.toLowerCase() === key)) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, THEME_MESSAGES.TAKEN)
    }
  }
}
