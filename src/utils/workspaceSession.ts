const ACTIVE_WORKSPACE_STORAGE_KEY = 'contr3d_active_workspace_id'
export const AUTH_EXPIRED_EVENT = 'contr3d-auth-expired'

export function getStoredActiveWorkspaceId(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const val = window.localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)
    return val && val.trim() ? val.trim() : null
  } catch {
    return null
  }
}

export function setStoredActiveWorkspaceId(workspaceId: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    if (workspaceId && workspaceId.trim()) {
      window.localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, workspaceId.trim())
    } else {
      window.localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY)
    }
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }
}

export function notifyAuthExpired(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
    }
  } catch {
    // ignore
  }
}
