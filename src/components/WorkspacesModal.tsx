import {
  Building2,
  Check,
  Edit3,
  FolderPlus,
  Loader2,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useAuthStore } from '../store/useAuthStore'

interface WorkspacesModalProps {
  open: boolean
  onClose: () => void
}

export function WorkspacesModal({ open, onClose }: WorkspacesModalProps) {
  const user = useAuthStore((s) => s.user)
  const workspaces = useAuthStore((s) => s.workspaces)
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId)
  const workspacesLoading = useAuthStore((s) => s.workspacesLoading)
  const refreshWorkspaces = useAuthStore((s) => s.refreshWorkspaces)
  const switchWorkspace = useAuthStore((s) => s.switchWorkspace)
  const createWorkspace = useAuthStore((s) => s.createWorkspace)
  const renameWorkspace = useAuthStore((s) => s.renameWorkspace)
  const deleteWorkspace = useAuthStore((s) => s.deleteWorkspace)

  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    void refreshWorkspaces()
  }, [open, refreshWorkspaces])

  const handleClose = () => {
    setErrorMsg(null)
    setConfirmDeleteId(null)
    setEditingId(null)
    onClose()
  }

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setErrorMsg(null)
        setConfirmDeleteId(null)
        setEditingId(null)
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [open, onClose])

  if (!open) return null

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const clean = newName.trim()
    if (!clean) {
      setErrorMsg('يرجى كتابة اسم مساحة العمل الجديدة.')
      return
    }
    setErrorMsg(null)
    const res = await createWorkspace(clean)
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر إنشاء مساحة العمل.')
      return
    }
    setNewName('')
  }

  const handleSaveRename = async (id: string) => {
    const clean = editingName.trim()
    if (!clean) {
      setErrorMsg('لا يمكن ترك اسم مساحة العمل فارغاً.')
      return
    }
    setErrorMsg(null)
    const res = await renameWorkspace(id, clean)
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر تعديل اسم مساحة العمل.')
      return
    }
    setEditingId(null)
  }

  const handleDelete = async (id: string) => {
    setErrorMsg(null)
    const res = await deleteWorkspace(id)
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر حذف مساحة العمل.')
      return
    }
    setConfirmDeleteId(null)
  }

  const formatDate = (ts: number) => {
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(new Date(ts))
    } catch {
      return ''
    }
  }

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">إدارة مساحات العمل</h2>
              <p className="text-xs text-slate-400">
                كل مساحة عمل تحفظ تصاميمها بشكل مستقل ومرتّب
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/80 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
          <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value)
                if (errorMsg) setErrorMsg(null)
              }}
              placeholder="اسم مساحة العمل الجديدة (مثال: مشاريع التجمع)"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={workspacesLoading}
              className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              {workspacesLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderPlus className="h-4 w-4" />
              )}
              <span>إنشاء مساحة جديدة</span>
            </button>
          </form>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="space-y-2.5">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspaceId
              const canManage = user?.role === 'admin' || ws.ownerId === user?.id
              const isEditing = editingId === ws.id
              const isConfirmDelete = confirmDeleteId === ws.id
              const canDelete = canManage && workspaces.length > 1

              return (
                <div
                  key={ws.id}
                  className={`rounded-xl border p-3.5 transition ${
                    isActive
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        autoFocus
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            void handleSaveRename(ws.id)
                          } else if (e.key === 'Escape') {
                            setEditingId(null)
                          }
                        }}
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white outline-none focus:border-amber-500"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleSaveRename(ws.id)}
                          disabled={workspacesLoading}
                          className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <Check className="h-4 w-4" />
                          <span>حفظ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-slate-300 hover:bg-slate-700"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-white">{ws.name}</span>
                          {isActive && (
                            <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                              نشطة حالياً
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          {ws.ownerUsername && <span>المالك: {ws.ownerUsername}</span>}
                          <span>•</span>
                          <span>{formatDate(ws.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              void switchWorkspace(ws.id).then(() => handleClose())
                            }}
                            className="min-h-[44px] rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25"
                          >
                            فتح المساحة
                          </button>
                        )}

                        {canManage && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(ws.id)
                              setEditingName(ws.name)
                              setConfirmDeleteId(null)
                            }}
                            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/80 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                            title="إعادة تسمية"
                            aria-label="إعادة تسمية"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}

                        {canDelete && !isConfirmDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ws.id)}
                            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/80 text-slate-400 transition hover:border-rose-500/50 hover:bg-rose-500/15 hover:text-rose-300"
                            title="حذف مساحة العمل"
                            aria-label="حذف مساحة العمل"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {isConfirmDelete && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
                      <span className="font-semibold text-rose-200">
                        تأكيد الحذف؟ سيتم نقل تصاميمها تلقائياً إلى المساحة الرئيسية.
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDelete(ws.id)}
                          disabled={workspacesLoading}
                          className="min-h-[44px] rounded-xl bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-500"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
                        >
                          تراجع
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
  )
}
