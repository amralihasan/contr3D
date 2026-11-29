import { create } from 'zustand'
import type { AuthUser, ManagedUserItem, UserRole, WorkspaceItem } from '../types/auth'
import {
  getStoredActiveWorkspaceId,
  setStoredActiveWorkspaceId,
} from '../utils/workspaceSession'
import { useDesignStore } from './useDesignStore'

export type AuthStatus = 'checking' | 'unauthenticated' | 'authenticated'

async function extractError(res: Response, fallback: string): Promise<string> {
  try {
    const data: unknown = await res.json()
    if (data && typeof data === 'object' && 'error' in data) {
      const msg = (data as { error?: unknown }).error
      if (typeof msg === 'string' && msg.trim()) {
        return msg
      }
    }
  } catch {
    // ignore invalid json
  }
  return fallback
}

function pickInitialWorkspaceId(workspaces: WorkspaceItem[]): string | null {
  if (workspaces.length === 0) return null
  const stored = getStoredActiveWorkspaceId()
  if (stored && workspaces.some((w) => w.id === stored)) {
    return stored
  }
  return workspaces[0].id
}

interface AuthStoreState {
  authStatus: AuthStatus
  user: AuthUser | null
  workspaces: WorkspaceItem[]
  activeWorkspaceId: string | null
  users: ManagedUserItem[]
  authLoading: boolean
  authError: string | null
  workspacesLoading: boolean
  usersLoading: boolean

  clearAuthError: () => void
  markUnauthenticated: () => void
  checkSession: () => Promise<boolean>
  login: (username: string, password: string) => Promise<boolean>
  logout: () => Promise<void>

  switchWorkspace: (workspaceId: string) => Promise<void>
  refreshWorkspaces: () => Promise<WorkspaceItem[]>
  createWorkspace: (name: string) => Promise<{ ok: boolean; error?: string; workspace?: WorkspaceItem }>
  renameWorkspace: (id: string, name: string) => Promise<{ ok: boolean; error?: string }>
  deleteWorkspace: (id: string) => Promise<{ ok: boolean; error?: string }>

  loadUsers: () => Promise<{ ok: boolean; error?: string }>
  createUser: (payload: {
    username: string
    password: string
    role: UserRole
    workspaceIds: string[]
  }) => Promise<{ ok: boolean; error?: string }>
  updateUser: (
    id: string,
    payload: {
      username: string
      password?: string
      role: UserRole
      workspaceIds: string[]
    }
  ) => Promise<{ ok: boolean; error?: string }>
  deleteUser: (id: string) => Promise<{ ok: boolean; error?: string }>
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  authStatus: 'checking',
  user: null,
  workspaces: [],
  activeWorkspaceId: getStoredActiveWorkspaceId(),
  users: [],
  authLoading: false,
  authError: null,
  workspacesLoading: false,
  usersLoading: false,

  clearAuthError: () => set({ authError: null }),

  markUnauthenticated: () => {
    set({
      authStatus: 'unauthenticated',
      user: null,
      workspaces: [],
      users: [],
      authLoading: false,
    })
  },

  checkSession: async () => {
    set({ authStatus: 'checking', authError: null })
    try {
      const res = await fetch('/api/auth/me')
      if (!res.ok) {
        set({
          authStatus: 'unauthenticated',
          user: null,
          workspaces: [],
          users: [],
        })
        return false
      }
      const data = (await res.json()) as {
        user?: AuthUser
        workspaces?: WorkspaceItem[]
      }
      if (!data.user) {
        set({ authStatus: 'unauthenticated', user: null, workspaces: [], users: [] })
        return false
      }
      const workspaces = Array.isArray(data.workspaces) ? data.workspaces : []
      const activeWsId = pickInitialWorkspaceId(workspaces)
      setStoredActiveWorkspaceId(activeWsId)

      set({
        authStatus: 'authenticated',
        user: data.user,
        workspaces,
        activeWorkspaceId: activeWsId,
        authError: null,
      })
      return true
    } catch {
      set({
        authStatus: 'unauthenticated',
        user: null,
        workspaces: [],
        users: [],
      })
      return false
    }
  },

  login: async (username, password) => {
    set({ authLoading: true, authError: null })
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      })
      if (!res.ok) {
        const msg = await extractError(res, 'اسم المستخدم أو كلمة المرور غير صحيحة.')
        set({ authLoading: false, authError: msg })
        return false
      }

      const data = (await res.json()) as {
        user?: AuthUser
        workspaces?: WorkspaceItem[]
      }
      if (!data.user) {
        set({ authLoading: false, authError: 'استجابة السيرفر غير مكتملة.' })
        return false
      }

      const workspaces = Array.isArray(data.workspaces) ? data.workspaces : []
      const activeWsId = pickInitialWorkspaceId(workspaces)
      setStoredActiveWorkspaceId(activeWsId)

      set({
        authStatus: 'authenticated',
        user: data.user,
        workspaces,
        activeWorkspaceId: activeWsId,
        authLoading: false,
        authError: null,
      })
      return true
    } catch {
      set({
        authLoading: false,
        authError: 'تعذر الاتصال بالسيرفر، تأكد من تشغيل السيرفر المحلي.',
      })
      return false
    }
  },

  logout: async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore network error during logout
    }
    setStoredActiveWorkspaceId(null)
    set({
      authStatus: 'unauthenticated',
      user: null,
      workspaces: [],
      activeWorkspaceId: null,
      users: [],
      authError: null,
    })
  },

  switchWorkspace: async (workspaceId) => {
    const { workspaces, activeWorkspaceId } = get()
    const target = workspaces.find((w) => w.id === workspaceId)
    if (!target) return
    if (activeWorkspaceId === workspaceId) return

    setStoredActiveWorkspaceId(workspaceId)
    set({ activeWorkspaceId: workspaceId })
    await useDesignStore.getState().handleWorkspaceChanged()
  },

  refreshWorkspaces: async () => {
    set({ workspacesLoading: true })
    try {
      const res = await fetch('/api/workspaces')
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        set({ workspacesLoading: false })
        return get().workspaces
      }
      const data = (await res.json()) as { workspaces?: WorkspaceItem[] }
      const list = Array.isArray(data.workspaces) ? data.workspaces : []
      const nextActive = pickInitialWorkspaceId(list)
      setStoredActiveWorkspaceId(nextActive)
      set({
        workspaces: list,
        activeWorkspaceId: nextActive,
        workspacesLoading: false,
      })
      return list
    } catch {
      set({ workspacesLoading: false })
      return get().workspaces
    }
  },

  createWorkspace: async (name) => {
    set({ workspacesLoading: true })
    try {
      const res = await fetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      })
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        const errMsg = await extractError(res, 'تعذر إنشاء مساحة العمل.')
        set({ workspacesLoading: false })
        return { ok: false, error: errMsg }
      }
      const data = (await res.json()) as {
        workspace?: WorkspaceItem
        workspaces?: WorkspaceItem[]
      }
      const list = Array.isArray(data.workspaces) ? data.workspaces : get().workspaces
      const created = data.workspace
      const nextActive = created?.id ?? pickInitialWorkspaceId(list)
      setStoredActiveWorkspaceId(nextActive)
      set({
        workspaces: list,
        activeWorkspaceId: nextActive,
        workspacesLoading: false,
      })
      if (created) {
        await useDesignStore.getState().handleWorkspaceChanged()
      }
      return { ok: true, workspace: created }
    } catch {
      set({ workspacesLoading: false })
      return { ok: false, error: 'تعذر الاتصال بالسيرفر.' }
    }
  },

  renameWorkspace: async (id, name) => {
    set({ workspacesLoading: true })
    try {
      const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      })
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        const errMsg = await extractError(res, 'تعذر تعديل اسم مساحة العمل.')
        set({ workspacesLoading: false })
        return { ok: false, error: errMsg }
      }
      const data = (await res.json()) as { workspaces?: WorkspaceItem[] }
      const list = Array.isArray(data.workspaces) ? data.workspaces : get().workspaces
      set({ workspaces: list, workspacesLoading: false })
      return { ok: true }
    } catch {
      set({ workspacesLoading: false })
      return { ok: false, error: 'تعذر الاتصال بالسيرفر.' }
    }
  },

  deleteWorkspace: async (id) => {
    const prevActive = get().activeWorkspaceId
    set({ workspacesLoading: true })
    try {
      const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        const errMsg = await extractError(res, 'تعذر حذف مساحة العمل.')
        set({ workspacesLoading: false })
        return { ok: false, error: errMsg }
      }
      const data = (await res.json()) as {
        workspaces?: WorkspaceItem[]
        reassignedToWorkspaceId?: string | null
      }
      const list = Array.isArray(data.workspaces) ? data.workspaces : []
      const nextActive =
        prevActive === id
          ? (data.reassignedToWorkspaceId &&
              list.some((w) => w.id === data.reassignedToWorkspaceId)
              ? data.reassignedToWorkspaceId
              : pickInitialWorkspaceId(list))
          : pickInitialWorkspaceId(list)

      setStoredActiveWorkspaceId(nextActive)
      set({
        workspaces: list,
        activeWorkspaceId: nextActive,
        workspacesLoading: false,
      })

      if (prevActive === id) {
        await useDesignStore.getState().handleWorkspaceChanged()
      } else {
        await useDesignStore.getState().refreshSavedDesigns()
      }
      return { ok: true }
    } catch {
      set({ workspacesLoading: false })
      return { ok: false, error: 'تعذر الاتصال بالسيرفر.' }
    }
  },

  loadUsers: async () => {
    set({ usersLoading: true })
    try {
      const res = await fetch('/api/users')
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        const errMsg = await extractError(res, 'تعذر جلب قائمة المستخدمين.')
        set({ usersLoading: false })
        return { ok: false, error: errMsg }
      }
      const data = (await res.json()) as { users?: ManagedUserItem[] }
      set({
        users: Array.isArray(data.users) ? data.users : [],
        usersLoading: false,
      })
      return { ok: true }
    } catch {
      set({ usersLoading: false })
      return { ok: false, error: 'تعذر الاتصال بالسيرفر.' }
    }
  },

  createUser: async (payload) => {
    set({ usersLoading: true })
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        const errMsg = await extractError(res, 'تعذر إنشاء المستخدم.')
        set({ usersLoading: false })
        return { ok: false, error: errMsg }
      }
      const data = (await res.json()) as { users?: ManagedUserItem[] }
      set({
        users: Array.isArray(data.users) ? data.users : get().users,
        usersLoading: false,
      })
      return { ok: true }
    } catch {
      set({ usersLoading: false })
      return { ok: false, error: 'تعذر الاتصال بالسيرفر.' }
    }
  },

  updateUser: async (id, payload) => {
    set({ usersLoading: true })
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        const errMsg = await extractError(res, 'تعذر تعديل بيانات المستخدم.')
        set({ usersLoading: false })
        return { ok: false, error: errMsg }
      }
      const data = (await res.json()) as { users?: ManagedUserItem[] }
      const updatedList = Array.isArray(data.users) ? data.users : get().users
      const currentUser = get().user
      const refreshedSelf = currentUser ? updatedList.find((u) => u.id === currentUser.id) : null
      set({
        users: updatedList,
        user: refreshedSelf
          ? {
              id: refreshedSelf.id,
              username: refreshedSelf.username,
              role: refreshedSelf.role,
              createdAt: refreshedSelf.createdAt,
            }
          : currentUser,
        usersLoading: false,
      })
      return { ok: true }
    } catch {
      set({ usersLoading: false })
      return { ok: false, error: 'تعذر الاتصال بالسيرفر.' }
    }
  },

  deleteUser: async (id) => {
    set({ usersLoading: true })
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        if (res.status === 401) get().markUnauthenticated()
        const errMsg = await extractError(res, 'تعذر حذف المستخدم.')
        set({ usersLoading: false })
        return { ok: false, error: errMsg }
      }
      const data = (await res.json()) as { users?: ManagedUserItem[] }
      set({
        users: Array.isArray(data.users) ? data.users : get().users.filter((u) => u.id !== id),
        usersLoading: false,
      })
      await get().refreshWorkspaces()
      return { ok: true }
    } catch {
      set({ usersLoading: false })
      return { ok: false, error: 'تعذر الاتصال بالسيرفر.' }
    }
  },
}))
