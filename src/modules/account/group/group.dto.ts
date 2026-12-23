export interface GroupResponseDto {
  id: string
  name: string
  description: string
  isSystem: boolean
  permissionIds: string[]
  permissions: string[]
}

export interface GroupWithMemberCountDto extends GroupResponseDto {
  memberCount: number
}
