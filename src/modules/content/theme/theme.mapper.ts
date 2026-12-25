import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import { ThemeResponseDto } from './theme.dto'
import type { ThemeType } from './theme.model'

@singleton()
export class ThemeMapper extends BaseMapper<Entity<ThemeType>, ThemeResponseDto> {
  toResponse({ id, name, slug, order, status }: Entity<ThemeType>): ThemeResponseDto {
    return { id, name, slug, order, status }
  }
}
