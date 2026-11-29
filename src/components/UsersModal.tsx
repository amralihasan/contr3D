import {
  Check,
  Edit3,
  Loader2,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useAuthStore } from '../store/useAuthStore'
import type { ManagedUserItem, UserRole } from '../types/auth'

interface UsersModalProps {
  open: boolean
  onClose: () => void
}

export function UsersModal({ open, onClose }: UsersModalProps) {
  const currentUser = useAuthStore((s) => s.user)
  const workspaces = useAuthStore((s) => s.workspaces)
  const users = useAuthStore((s) => s.users)
  const usersLoading = useAuthStore((s) => s.usersLoading)
  const loadUsers = useAuthStore((s) => s.loadUsers)
  const refreshWorkspaces = useAuthStore((s) => s.refreshWorkspaces)
  const createUser = useAuthStore((s) => s.createUser)
  const updateUser = useAuthStore((s) => s.updateUser)
  const deleteUser = useAuthStore((s) => s.deleteUser)

  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [editingUserId, setEditingUserId] = useState<string | null>(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>('user')
  const [selectedWorkspaceIds, setSelectedWorkspaceIds] = useState<string[]>([])
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const resetFormToCreate = (wsList = workspaces) => {
    setFormMode('create')
    setEditingUserId(null)
    setUsername('')
    setPassword('')
    setRole('user')
    setSelectedWorkspaceIds(wsList.length > 0 ? [wsList[0].id] : [])
    setErrorMsg(null)
  }

  useEffect(() => {
    if (!open) return
    let active = true
    void refreshWorkspaces().then((wsList) => {
      if (!active) return
      setFormMode('create')
      setEditingUserId(null)
      setUsername('')
      setPassword('')
      setRole('user')
      setSelectedWorkspaceIds(wsList.length > 0 ? [wsList[0].id] : [])
      setErrorMsg(null)
      setSuccessMsg(null)
      setConfirmDeleteId(null)
    })
    void loadUsers()
    return () => {
      active = false
    }
  }, [open, loadUsers, refreshWorkspaces])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [open, onClose])

  if (!open || currentUser?.role !== 'admin') return null

  const startEditUser = (target: ManagedUserItem) => {
    setFormMode('edit')
    setEditingUserId(target.id)
    setUsername(target.username)
    setPassword('')
    setRole(target.role)
    setSelectedWorkspaceIds([...target.workspaceIds])
    setErrorMsg(null)
    setSuccessMsg(null)
    setConfirmDeleteId(null)
  }

  const toggleWorkspaceAssignment = (wsId: string) => {
    setSelectedWorkspaceIds((prev) =>
      prev.includes(wsId) ? prev.filter((id) => id !== wsId) : [...prev, wsId]
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setSuccessMsg(null)

    const cleanUsername = username.trim()
    if (cleanUsername.length < 2) {
      setErrorMsg('يجب أن يتكون اسم المستخدم من حرفين على الأقل.')
      return
    }
    if (formMode === 'create' && password.length < 4) {
      setErrorMsg('يجب أن تتكون كلمة المرور من 4 أحرف على الأقل.')
      return
    }
    if (formMode === 'edit' && password.length > 0 && password.length < 4) {
      setErrorMsg('يجب أن تتكون كلمة المرور الجديدة من 4 أحرف على الأقل.')
      return
    }

    if (formMode === 'create') {
      const res = await createUser({
        username: cleanUsername,
        password,
        role,
        workspaceIds: selectedWorkspaceIds,
      })
      if (!res.ok) {
        setErrorMsg(res.error || 'تعذر إنشاء المستخدم.')
        return
      }
      setSuccessMsg(`تم إنشاء المستخدم "${cleanUsername}" بنجاح.`)
      resetFormToCreate()
      return
    }

    if (!editingUserId) return
    const res = await updateUser(editingUserId, {
      username: cleanUsername,
      ...(password ? { password } : {}),
      role,
      workspaceIds: selectedWorkspaceIds,
    })
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر تحديث بيانات المستخدم.')
      return
    }
    setSuccessMsg(`تم تحديث بيانات "${cleanUsername}" بنجاح.`)
    resetFormToCreate()
  }

  const handleDelete = async (id: string) => {
    setErrorMsg(null)
    setSuccessMsg(null)
    const res = await deleteUser(id)
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر حذف المستخدم.')
      return
    }
    setConfirmDeleteId(null)
    if (editingUserId === id) {
      resetFormToCreate()
    }
    setSuccessMsg('تم حذف المستخدم بنجاح.')
  }

  const workspaceNameMap = new Map(workspaces.map((w) => [w.id, w.name]))

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">إدارة المستخدمين والصلاحيات</h2>
              <p className="text-xs text-slate-400">
                إضافة وتعديل المستخدمين وتحديد مساحات العمل المتاحة لكل حساب
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/80 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-12">
          {/* نموذج الإضافة / التعديل */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-amber-300">
                {formMode === 'create' ? (
                  <>
                    <UserPlus className="h-4 w-4" />
                    <span>مستخدم جديد</span>
                  </>
                ) : (
                  <>
                    <Edit3 className="h-4 w-4" />
                    <span>تعديل بيانات مستخدم</span>
                  </>
                )}
              </h3>
              {formMode === 'edit' && (
                <button
                  type="button"
                  onClick={() => resetFormToCreate()}
                  className="min-h-[44px] rounded-xl border border-slate-700 px-3 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-300">
                اسم المستخدم
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="مثال: ahmed_design"
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-300">
                {formMode === 'create' ? 'كلمة المرور' : 'كلمة المرور الجديدة (اختياري)'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  formMode === 'create'
                    ? '4 أحرف على الأقل'
                    : 'اتركها فارغة للإبقاء على الحالية'
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-300">الصلاحية</label>
              <select
                value={role}
                disabled={editingUserId === currentUser.id}
                onChange={(e) => setRole(e.target.value === 'admin' ? 'admin' : 'user')}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none focus:border-amber-500 disabled:opacity-60"
              >
                <option value="user">مستخدم (User)</option>
                <option value="admin">مدير النظام (Admin)</option>
              </select>
              {editingUserId === currentUser.id && (
                <p className="mt-1 text-[11px] text-slate-400">
                  لا يمكن تغيير صلاحية حسابك الحالي أثناء الجلسة.
                </p>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300">
                  مساحات العمل المصرح بها
                </label>
                {role === 'admin' && (
                  <span className="text-[10px] font-semibold text-amber-300">
                    المدير يصل لكل المساحات تلقائياً
                  </span>
                )}
              </div>
              <div className="custom-scrollbar max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/70 p-2">
                {workspaces.map((ws) => {
                  const checked = selectedWorkspaceIds.includes(ws.id)
                  return (
                    <label
                      key={ws.id}
                      className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-xs transition ${
                        checked
                          ? 'bg-amber-500/15 font-bold text-amber-200'
                          : 'text-slate-300 hover:bg-slate-800/80'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleWorkspaceAssignment(ws.id)}
                          className="h-4 w-4 accent-amber-500"
                        />
                        <span>{ws.name}</span>
                      </span>
                      {checked && <Check className="h-3.5 w-3.5 text-amber-400" />}
                    </label>
                  )
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300">
                {successMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={usersLoading}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              {usersLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : formMode === 'create' ? (
                <UserPlus className="h-4 w-4" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>{formMode === 'create' ? 'إضافة المستخدم' : 'حفظ التعديلات'}</span>
            </button>
          </form>

          {/* قائمة المستخدمين */}
          <div className="space-y-2.5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-200">
                المستخدمون المسجلون ({users.length})
              </h3>
              {usersLoading && <Loader2 className="h-4 w-4 animate-spin text-amber-400" />}
            </div>

            <div className="space-y-2.5">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id
                const isConfirmDelete = confirmDeleteId === u.id
                const wsNames =
                  u.role === 'admin'
                    ? ['جميع مساحات العمل']
                    : u.workspaceIds
                        .map((id) => workspaceNameMap.get(id))
                        .filter((n): n is string => Boolean(n))

                return (
                  <div
                    key={u.id}
                    className={`rounded-xl border p-3.5 transition ${
                      editingUserId === u.id
                        ? 'border-amber-500/60 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{u.username}</span>
                          {u.role === 'admin' ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                              <Shield className="h-3 w-3" />
                              مدير
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                              مستخدم
                            </span>
                          )}
                          {isSelf && (
                            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              أنت
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {wsNames.length > 0 ? (
                            wsNames.map((wsName) => (
                              <span
                                key={wsName}
                                className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300"
                              >
                                {wsName}
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-rose-300">
                              غير مرتبط بأي مساحة عمل
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditUser(u)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/80 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                          title="تعديل المستخدم"
                          aria-label="تعديل المستخدم"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => setConfirmDeleteId(u.id)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/80 text-slate-400 transition hover:border-rose-500/50 hover:bg-rose-500/15 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-35"
                          title={isSelf ? 'لا يمكنك حذف حسابك الحالي' : 'حذف المستخدم'}
                          aria-label="حذف المستخدم"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {isConfirmDelete && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
                        <span className="font-semibold text-rose-200">
                          هل تريد حذف المستخدم &quot;{u.username}&quot; نهائياً؟
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDelete(u.id)}
                            disabled={usersLoading}
                            className="min-h-[44px] rounded-xl bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-500"
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
