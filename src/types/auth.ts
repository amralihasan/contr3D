export type UserRole = 'admin' | 'user'

export interface AuthUser {
  id: string
  username: string
  role: UserRole
  createdAt: number
}

export interface WorkspaceItem {
  id: string
  name: string
  ownerId: string
  ownerUsername?: string
  createdAt: number
}

export interface ManagedUserItem extends AuthUser {
  workspaceIds: string[]
}
