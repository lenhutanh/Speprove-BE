export interface PermissionItemDto {
  id: string
  code: string
  name: string
  description: string
  inUse: boolean
  groupCount: number
}

export interface PermissionResponseDto extends PermissionItemDto {
  group: { id: string; name: string }
}
