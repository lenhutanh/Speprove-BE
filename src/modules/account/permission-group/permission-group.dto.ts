import { PermissionItemDto } from '../permission/permission.dto'

export interface PermissionGroupResponseDto {
  id: string
  name: string
  permissions: PermissionItemDto[]
}
