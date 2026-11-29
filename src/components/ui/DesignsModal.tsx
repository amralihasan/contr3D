import {
  AlertCircle,
  Archive,
  Box,
  Check,
  ChevronLeft,
  CopyPlus,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useDesignStore } from '../../store/useDesignStore'
import type { SavedDesignSummary } from '../../types/furniture'
import {
  downloadAllDesignsBackup,
  exportProjectToJsonFile,
  parseImportedJsonFile,
  restoreBackupOnServer,
} from '../../utils/storage'

interface DesignsModalProps {
  open: boolean
  onClose: () => void
  focusNameOnOpen?: boolean
}

export function DesignsModal({ open, onClose, focusNameOnOpen = false }: DesignsModalProps) {
  if (!open) return null
  return <DesignsModalContent onClose={onClose} focusNameOnOpen={focusNameOnOpen} />
}

function DesignsModalContent({
  onClose,
  focusNameOnOpen,
}: {
  onClose: () => void
  focusNameOnOpen: boolean
}) {
  const currentDesignName = useDesignStore((s) => s.currentDesignName)
  const currentDesignId = useDesignStore((s) => s.currentDesignId)
  const currentDesignFolderId = useDesignStore((s) => s.currentDesignFolderId)
  const hasUnsavedChanges = useDesignStore((s) => s.hasUnsavedChanges)
  const panels = useDesignStore((s) => s.panels)
  const guides = useDesignStore((s) => s.guides)
  const savedDesigns = useDesignStore((s) => s.savedDesigns)
  const folders = useDesignStore((s) => s.folders)
  const foldersLoading = useDesignStore((s) => s.foldersLoading)
  const designsLoading = useDesignStore((s) => s.designsLoading)
  const designsActionLoading = useDesignStore((s) => s.designsActionLoading)
  const designsError = useDesignStore((s) => s.designsError)
  const refreshSavedDesigns = useDesignStore((s) => s.refreshSavedDesigns)
  const refreshFolders = useDesignStore((s) => s.refreshFolders)
  const refreshCustomTemplates = useDesignStore((s) => s.refreshCustomTemplates)
  const clearDesignsError = useDesignStore((s) => s.clearDesignsError)
  const saveCurrentDesign = useDesignStore((s) => s.saveCurrentDesign)
  const importDesignProject = useDesignStore((s) => s.importDesignProject)
  const loadDesign = useDesignStore((s) => s.loadDesign)
  const removeSavedDesign = useDesignStore((s) => s.removeSavedDesign)
  const newEmptyDesign = useDesignStore((s) => s.newEmptyDesign)
  const createFolder = useDesignStore((s) => s.createFolder)
  const renameFolder = useDesignStore((s) => s.renameFolder)
  const deleteFolder = useDesignStore((s) => s.deleteFolder)
  const moveDesignToFolder = useDesignStore((s) => s.moveDesignToFolder)

  const [nameInput, setNameInput] = useState(currentDesignName)
  const [saveFolderId, setSaveFolderId] = useState<string>(currentDesignFolderId ?? '')
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null)
  const [restoreSuccessMsg, setRestoreSuccessMsg] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [importingFile, setImportingFile] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [downloadingBackup, setDownloadingBackup] = useState(false)
  const [previewDesign, setPreviewDesign] = useState<SavedDesignSummary | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFolderFilter, setActiveFolderFilter] = useState<string>('all')
  const [creatingFolderOpen, setCreatingFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null)
  const [editingFolderName, setEditingFolderName] = useState('')
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const nameInputRef = useRef<HTMLInputElement | null>(null)

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>()
    let unfiled = 0
    for (const d of savedDesigns) {
      if (d.folderId) {
        counts.set(d.folderId, (counts.get(d.folderId) ?? 0) + 1)
      } else {
        unfiled += 1
      }
    }
    return { counts, unfiled }
  }, [savedDesigns])

  const normalizedSearch = searchQuery.trim().toLowerCase()
  const filteredDesigns = useMemo(() => {
    let list = savedDesigns
    if (activeFolderFilter === 'unfiled') {
      list = list.filter((d) => !d.folderId)
    } else if (activeFolderFilter !== 'all') {
      list = list.filter((d) => d.folderId === activeFolderFilter)
    }
    if (normalizedSearch) {
      list = list.filter((design) =>
        design.name.trim().toLowerCase().includes(normalizedSearch)
      )
    }
    return list
  }, [savedDesigns, activeFolderFilter, normalizedSearch])

  const activeFolderLabel = useMemo(() => {
    if (activeFolderFilter === 'all') return 'كل التصاميم'
    if (activeFolderFilter === 'unfiled') return 'بدون مجلد'
    return folders.find((f) => f.id === activeFolderFilter)?.name ?? 'المجلد'
  }, [activeFolderFilter, folders])

  const activeFolderTotalCount = useMemo(() => {
    if (activeFolderFilter === 'all') return savedDesigns.length
    if (activeFolderFilter === 'unfiled') return folderCounts.unfiled
    return folderCounts.counts.get(activeFolderFilter) ?? 0
  }, [activeFolderFilter, savedDesigns.length, folderCounts])

  useEffect(() => {
    void refreshFolders()
    void refreshSavedDesigns()
  }, [refreshFolders, refreshSavedDesigns])

  useEffect(() => {
    if (!focusNameOnOpen) return
    const timer = setTimeout(() => {
      nameInputRef.current?.focus()
      nameInputRef.current?.select()
    }, 40)
    return () => clearTimeout(timer)
  }, [focusNameOnOpen])

  const hasSavedMatch = Boolean(
    currentDesignId && savedDesigns.some((d) => d.id === currentDesignId)
  )

  const showTempNotice = (msg: string) => {
    setNoticeMsg(msg)
    setTimeout(() => setNoticeMsg((curr) => (curr === msg ? null : curr)), 2400)
  }

  const handleSave = async (asNew = false) => {
    const saved = await saveCurrentDesign(nameInput, asNew, saveFolderId || null)
    if (saved) {
      setNameInput(saved.name)
      setSaveFolderId(saved.folderId ?? '')
      showTempNotice(asNew ? 'تم حفظ نسخة جديدة على السيرفر' : 'تم حفظ التعديلات على السيرفر')
    }
  }

  const handleCreateFolderSubmit = async () => {
    const clean = newFolderName.trim()
    if (!clean) return
    const created = await createFolder(clean)
    if (created) {
      setNewFolderName('')
      setCreatingFolderOpen(false)
      setActiveFolderFilter(created.id)
      setSaveFolderId(created.id)
    }
  }

  const handleSaveFolderRename = async (id: string) => {
    const clean = editingFolderName.trim()
    if (!clean) return
    const ok = await renameFolder(id, clean)
    if (ok) {
      setEditingFolderId(null)
      setEditingFolderName('')
    }
  }

  const handleConfirmDeleteFolder = async (id: string) => {
    const ok = await deleteFolder(id)
    if (ok) {
      setConfirmDeleteFolderId(null)
      if (activeFolderFilter === id) setActiveFolderFilter('all')
      if (saveFolderId === id) setSaveFolderId('')
    }
  }

  const handleOpenDesign = async (id: string) => {
    setOpeningId(id)
    const ok = await loadDesign(id)
    setOpeningId(null)
    if (ok) {
      onClose()
    }
  }

  const handleExportJson = () => {
    exportProjectToJsonFile(nameInput || currentDesignName, panels, guides)
    showTempNotice('تم تنزيل ملف المشروع (.json)')
  }

  const handleDownloadAllBackup = async () => {
    setImportError(null)
    clearDesignsError()
    setDownloadingBackup(true)
    try {
      await downloadAllDesignsBackup()
      showTempNotice('تم تنزيل النسخة الاحتياطية لجميع التصاميم')
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'تعذر تنزيل النسخة الاحتياطية من السيرفر.'
      )
    } finally {
      setDownloadingBackup(false)
    }
  }

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) {
      input.value = ''
      return
    }

    setImportError(null)
    setRestoreSuccessMsg(null)
    clearDesignsError()
    setImportingFile(true)
    try {
      const text = await file.text()
      const parsed = parseImportedJsonFile(text)

      if (parsed.kind === 'backup') {
        const result = await restoreBackupOnServer(parsed.designs, parsed.customTemplates)
        await refreshSavedDesigns()
        await refreshCustomTemplates()
        const msg = `تم استعادة ${result.restoredCount} تصميم بنجاح`
        setRestoreSuccessMsg(msg)
        showTempNotice(msg)
        return
      }

      setNameInput(parsed.project.name)
      const saved = await importDesignProject(parsed.project)
      if (saved) {
        onClose()
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'تعذر قراءة ملف المشروع، تأكد من صلاحية الملف.'
      )
    } finally {
      setImportingFile(false)
      input.value = ''
    }
  }

  const formatDate = (ts: number) => {
    if (!ts) return 'غير محدد'
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(ts))
    } catch {
      return ''
    }
  }

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2.5 backdrop-blur-sm sm:p-4"
    >
      <div className="flex h-[90dvh] max-h-[860px] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* الرأس */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-amber-400" />
              <h2 className="text-base font-extrabold text-white sm:text-lg">
                التصاميم
              </h2>
              {hasUnsavedChanges && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                  تعديلات غير محفوظة
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              المشروع المفتوح: <span className="font-bold text-slate-200">{currentDesignName}</span>{' '}
              · عدد القطع الحالية: {panels.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-800 text-slate-300 transition hover:bg-slate-700"
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* نموذج الحفظ والتصدير/الاستيراد */}
        <div className="shrink-0 border-b border-slate-800 bg-slate-950/45 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-end">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="project-name-input"
                className="mb-1 block text-xs font-bold text-slate-300"
              >
                اسم المشروع
              </label>
              <input
                ref={nameInputRef}
                id="project-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="مثال: دولاب مطبخ علوي 120 سم"
                className="h-11 w-full rounded-2xl border border-slate-700 bg-slate-900 px-4 text-sm font-semibold text-white outline-none transition focus:border-amber-500"
              />
            </div>

            <div className="w-full lg:w-48">
              <label
                htmlFor="project-folder-select"
                className="mb-1 block text-xs font-bold text-slate-300"
              >
                المجلد
              </label>
              <select
                id="project-folder-select"
                value={saveFolderId}
                onChange={(e) => setSaveFolderId(e.target.value)}
                className="h-11 w-full rounded-2xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-100 outline-none transition focus:border-amber-500"
              >
                <option value="">بدون مجلد</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={designsActionLoading}
                onClick={() => void handleSave(false)}
                className="flex h-11 min-w-[140px] flex-1 items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60 sm:flex-initial sm:text-sm"
              >
                {designsActionLoading && !openingId ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : noticeMsg ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{noticeMsg ?? (hasSavedMatch ? 'حفظ التعديلات' : 'حفظ التصميم')}</span>
              </button>

              {hasSavedMatch && (
                <button
                  type="button"
                  disabled={designsActionLoading}
                  onClick={() => void handleSave(true)}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-800 px-3.5 text-xs font-bold text-slate-100 transition hover:bg-slate-700 active:scale-[0.98] disabled:opacity-60"
                >
                  <CopyPlus className="h-4 w-4 text-amber-400" />
                  <span>حفظ كجديد</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  newEmptyDesign()
                  onClose()
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-800 px-3.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700 active:scale-[0.98]"
              >
                <FilePlus2 className="h-4 w-4 text-sky-400" />
                <span>تصميم جديد</span>
              </button>
            </div>
          </div>

          {/* أدوات النقل بين الأجهزة (.json) */}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-sky-500/35 bg-sky-500/10 px-3.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/20 active:scale-[0.98]"
            >
              <Download className="h-4 w-4 text-sky-300" />
              <span>تصدير ملف مشروع (.json)</span>
            </button>

            <button
              type="button"
              disabled={designsActionLoading || importingFile}
              onClick={() => fileInputRef.current?.click()}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20 active:scale-[0.98] disabled:opacity-60"
            >
              {importingFile ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
              ) : (
                <Upload className="h-4 w-4 text-emerald-300" />
              )}
              <span>{importingFile ? 'جاري الاستيراد...' : 'استيراد ملف مشروع (.json)'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingBackup || designsLoading}
              onClick={() => void handleDownloadAllBackup()}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/20 active:scale-[0.98] disabled:opacity-60"
              title="تنزيل جميع التصاميم المحفوظة على السيرفر في ملف JSON واحد"
            >
              {downloadingBackup ? (
                <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
              ) : (
                <Archive className="h-4 w-4 text-amber-300" />
              )}
              <span>
                {downloadingBackup ? 'جاري التجهيز...' : 'نسخة احتياطية للكل'}
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportFileChange(e)}
              className="hidden"
            />
          </div>

          {restoreSuccessMsg && (
            <div
              role="status"
              className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-200"
            >
              <div className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>{restoreSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setRestoreSuccessMsg(null)}
                className="text-emerald-300 hover:text-white"
                aria-label="إغلاق الإشعار"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {(importError || designsError) && (
            <div
              role="alert"
              className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{importError ?? designsError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setImportError(null)
                  clearDesignsError()
                  void refreshSavedDesigns()
                }}
                className="shrink-0 rounded-xl border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-100 transition hover:bg-rose-500/25"
              >
                إعادة المحاولة
              </button>
            </div>
          )}
        </div>

        {/* الجزء السفلي: تقسيم Master-Detail (اليمين: المجلدات | اليسار: التصاميم) */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* العمود الأيمن: قائمة المجلدات (Sidebar) */}
          <aside className="flex w-full shrink-0 flex-col border-b border-slate-800 bg-slate-950/60 md:min-h-0 md:w-[240px] md:border-b-0 md:border-l">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800/90 px-3.5 py-2.5">
              <span className="text-xs font-extrabold text-slate-300">المجلدات</span>
              <button
                type="button"
                onClick={() => {
                  setCreatingFolderOpen((v) => !v)
                  setEditingFolderId(null)
                  setConfirmDeleteFolderId(null)
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25"
                title="إنشاء مجلد جديد"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>+ مجلد جديد</span>
              </button>
            </div>

            {creatingFolderOpen && (
              <div className="space-y-2 border-b border-slate-800/80 bg-slate-900/75 p-2.5">
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleCreateFolderSubmit()
                    } else if (e.key === 'Escape') {
                      setCreatingFolderOpen(false)
                    }
                  }}
                  placeholder="اسم المجلد الجديد..."
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={foldersLoading || !newFolderName.trim()}
                    onClick={() => void handleCreateFolderSubmit()}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-amber-500 text-[11px] font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>إنشاء</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingFolderOpen(false)
                      setNewFolderName('')
                    }}
                    className="h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-bold text-slate-300 hover:bg-slate-700"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {editingFolderId && (
              <div className="space-y-2 border-b border-slate-800/80 bg-slate-900/75 p-2.5">
                <div className="text-[10px] font-bold text-emerald-300">تعديل اسم المجلد</div>
                <input
                  type="text"
                  autoFocus
                  value={editingFolderName}
                  onChange={(e) => setEditingFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleSaveFolderRename(editingFolderId)
                    } else if (e.key === 'Escape') {
                      setEditingFolderId(null)
                    }
                  }}
                  placeholder="الاسم الجديد..."
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-white outline-none focus:border-amber-500"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={foldersLoading || !editingFolderName.trim()}
                    onClick={() => void handleSaveFolderRename(editingFolderId)}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>حفظ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingFolderId(null)}
                    className="h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-bold text-slate-300 hover:bg-slate-700"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {confirmDeleteFolderId && (
              <div className="space-y-2 border-b border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px]">
                <p className="font-semibold leading-relaxed text-rose-200">
                  تأكيد حذف المجلد؟ ستنتقل تصاميمه إلى &quot;بدون مجلد&quot; ولن تُحذف.
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={foldersLoading}
                    onClick={() => void handleConfirmDeleteFolder(confirmDeleteFolderId)}
                    className="h-8 flex-1 rounded-lg bg-rose-600 text-[11px] font-bold text-white hover:bg-rose-500"
                  >
                    تأكيد الحذف
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteFolderId(null)}
                    className="h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                  >
                    تراجع
                  </button>
                </div>
              </div>
            )}

            <div className="custom-scrollbar max-h-48 flex-1 space-y-1 overflow-y-auto p-2 md:max-h-none">
              <button
                type="button"
                onClick={() => setActiveFolderFilter('all')}
                className={`flex min-h-[40px] w-full items-center gap-2 rounded-xl border px-2.5 text-right text-xs font-bold transition ${
                  activeFolderFilter === 'all'
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                    : 'border-transparent text-slate-300 hover:bg-slate-800/75'
                }`}
              >
                <FolderOpen
                  className={`h-4 w-4 shrink-0 ${
                    activeFolderFilter === 'all' ? 'text-amber-300' : 'text-amber-400/80'
                  }`}
                />
                <span className="flex-1 truncate">الكل</span>
                <span className="tabular-nums rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {savedDesigns.length}
                </span>
                <ChevronLeft
                  className={`h-3.5 w-3.5 shrink-0 ${
                    activeFolderFilter === 'all' ? 'text-amber-300' : 'text-slate-500'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => setActiveFolderFilter('unfiled')}
                className={`flex min-h-[40px] w-full items-center gap-2 rounded-xl border px-2.5 text-right text-xs font-bold transition ${
                  activeFolderFilter === 'unfiled'
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                    : 'border-transparent text-slate-300 hover:bg-slate-800/75'
                }`}
              >
                <Folder
                  className={`h-4 w-4 shrink-0 ${
                    activeFolderFilter === 'unfiled' ? 'text-amber-300' : 'text-slate-400'
                  }`}
                />
                <span className="flex-1 truncate">بدون مجلد</span>
                <span className="tabular-nums rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {folderCounts.unfiled}
                </span>
                <ChevronLeft
                  className={`h-3.5 w-3.5 shrink-0 ${
                    activeFolderFilter === 'unfiled' ? 'text-amber-300' : 'text-slate-500'
                  }`}
                />
              </button>

              {folders.length > 0 && <div className="my-2 border-b border-slate-800/90" />}

              {folders.map((folder) => {
                const isSelected = activeFolderFilter === folder.id
                const count = folderCounts.counts.get(folder.id) ?? 0
                return (
                  <div
                    key={folder.id}
                    className={`group flex min-h-[40px] items-center gap-1 rounded-xl border pr-2.5 pl-1.5 transition ${
                      isSelected
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                        : 'border-transparent text-slate-200 hover:bg-slate-800/75'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveFolderFilter(folder.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-right text-xs font-bold"
                    >
                      <Folder
                        className={`h-4 w-4 shrink-0 ${
                          isSelected ? 'text-amber-300' : 'text-amber-400/80'
                        }`}
                      />
                      <span className="truncate">{folder.name}</span>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFolderId(folder.id)
                          setEditingFolderName(folder.name)
                          setConfirmDeleteFolderId(null)
                          setCreatingFolderOpen(false)
                        }}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-white ${
                          isSelected
                            ? 'opacity-100'
                            : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'
                        }`}
                        title={`تعديل اسم ${folder.name}`}
                        aria-label={`تعديل اسم ${folder.name}`}
                      >
                        <Edit3 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteFolderId(folder.id)
                          setEditingFolderId(null)
                          setCreatingFolderOpen(false)
                        }}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300 ${
                          isSelected
                            ? 'opacity-100'
                            : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'
                        }`}
                        title={`حذف مجلد ${folder.name}`}
                        aria-label={`حذف مجلد ${folder.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>

                      <span className="tabular-nums rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                        {count}
                      </span>
                      <ChevronLeft
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </aside>

          {/* العمود الأيسر: محتوى وتفاصيل المجلد المحدد */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-slate-800/80 bg-slate-900/60 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-extrabold text-white">{activeFolderLabel}</h3>
                <span className="tabular-nums rounded-full border border-slate-700/80 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
                  {normalizedSearch
                    ? `${filteredDesigns.length} من ${activeFolderTotalCount}`
                    : `${activeFolderTotalCount} تصميم`}
                </span>
              </div>

              <div className="flex w-full flex-1 items-center gap-2 sm:w-auto sm:max-w-md sm:justify-end">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث باسم التصميم أو الكود..."
                    aria-label="ابحث باسم التصميم أو الكود"
                    className="h-10 w-full rounded-xl border border-slate-700/90 bg-slate-950/90 pr-9 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                  />
                  {searchQuery.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute top-1/2 left-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-white"
                      title="مسح البحث"
                      aria-label="مسح البحث"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={designsLoading}
                  onClick={() => {
                    void refreshFolders()
                    void refreshSavedDesigns()
                  }}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${designsLoading ? 'animate-spin' : ''}`} />
                  <span>تحديث القائمة</span>
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-3 sm:p-4">
          {designsLoading && savedDesigns.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-slate-800 bg-slate-950/40 p-10 text-xs font-semibold text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
              <span>جاري تحميل التصاميم من السيرفر...</span>
            </div>
          ) : savedDesigns.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
              لا توجد مشاريع محفوظة على السيرفر بعد. اكتب اسم المشروع واضغط &quot;حفظ التصميم&quot;
              أو استورد ملف <span className="font-mono text-slate-300">.json</span>.
            </div>
          ) : (
            <div className="custom-scrollbar relative min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-800 bg-slate-950/60">
              {designsLoading && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/45 backdrop-blur-[1px]">
                  <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-amber-300 shadow-lg">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري تحديث القائمة...</span>
                  </div>
                </div>
              )}

              <table className="w-full min-w-[780px] border-collapse text-right text-xs">
                <thead className="sticky top-0 z-10 bg-slate-900 shadow-sm">
                  <tr className="border-b border-slate-800 text-[11px] font-bold text-slate-400">
                    <th className="px-4 py-3">اسم المشروع</th>
                    <th className="px-3 py-3 whitespace-nowrap">المجلد</th>
                    <th className="px-3 py-3 whitespace-nowrap">تاريخ الإنشاء</th>
                    <th className="px-3 py-3 whitespace-nowrap">آخر تعديل</th>
                    <th className="px-3 py-3 text-center whitespace-nowrap">المعاينة</th>
                    <th className="px-4 py-3 text-left whitespace-nowrap">الإجراءات (فتح)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/75">
                  {filteredDesigns.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center">
                        <div className="flex flex-col items-center justify-center gap-2.5 text-xs text-slate-400">
                          <Search className="h-6 w-6 text-slate-600" />
                          <span className="font-semibold text-slate-300">
                            {normalizedSearch
                              ? 'لا توجد تصاميم مطابقة لبحثك'
                              : 'لا توجد تصاميم داخل هذا المجلد حالياً'}
                          </span>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {normalizedSearch && (
                              <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>إلغاء البحث</span>
                              </button>
                            )}
                            {activeFolderFilter !== 'all' && (
                              <button
                                type="button"
                                onClick={() => setActiveFolderFilter('all')}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-[11px] font-bold text-slate-200 transition hover:bg-slate-700"
                              >
                                <FolderOpen className="h-3.5 w-3.5" />
                                <span>عرض كل التصاميم</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredDesigns.map((design) => {
                      const isCurrent = design.id === currentDesignId
                      const isConfirmingDelete = confirmDeleteId === design.id
                      const isOpeningThis = openingId === design.id
                      const createdTs = design.createdAt || design.updatedAt

                      return (
                      <tr
                        key={design.id}
                        className={`transition-colors ${
                          isCurrent
                            ? 'bg-amber-500/10 hover:bg-amber-500/15'
                            : 'even:bg-slate-900/30 hover:bg-slate-800/50'
                        }`}
                      >
                        {/* 1. اسم المشروع + عدد القطع */}
                        <td className="px-4 py-3 align-middle">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-slate-100">
                              {design.name}
                            </span>
                            {isCurrent && (
                              <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                                مفتوح الآن
                              </span>
                            )}
                          </div>
                          <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-slate-300">
                            <Layers className="h-3 w-3 text-amber-400" />
                            <span>{design.panelsCount} قطعة</span>
                          </div>
                        </td>

                        {/* 2. نقل المجلد مباشرة */}
                        <td className="px-3 py-3 align-middle whitespace-nowrap">
                          <select
                            aria-label={`نقل ${design.name} إلى مجلد`}
                            disabled={designsActionLoading}
                            value={design.folderId ?? ''}
                            onChange={(e) => {
                              const nextFolderId = e.target.value || null
                              void moveDesignToFolder(design.id, nextFolderId)
                            }}
                            className="h-9 max-w-[155px] rounded-xl border border-slate-700/80 bg-slate-900 px-2.5 text-[11px] font-bold text-slate-200 outline-none transition hover:border-slate-600 focus:border-amber-500 disabled:opacity-50"
                          >
                            <option value="">بدون مجلد</option>
                            {folders.map((folder) => (
                              <option key={folder.id} value={folder.id}>
                                {folder.name}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* 3. تاريخ الإنشاء */}
                        <td className="px-3 py-3 align-middle text-slate-300 whitespace-nowrap">
                          {formatDate(createdTs)}
                        </td>

                        {/* 3. آخر تعديل */}
                        <td className="px-3 py-3 align-middle text-slate-300 whitespace-nowrap">
                          {formatDate(design.updatedAt)}
                        </td>

                        {/* 4. المعاينة */}
                        <td className="px-3 py-3 align-middle text-center">
                          {design.thumbnail ? (
                            <button
                              type="button"
                              onClick={() => setPreviewDesign(design)}
                              className="group relative inline-flex overflow-hidden rounded-md border border-slate-700 transition hover:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                              title="تكبير المعاينة"
                              aria-label={`تكبير معاينة ${design.name}`}
                            >
                              <img
                                src={design.thumbnail}
                                alt={design.name}
                                className="h-12 w-20 object-cover transition duration-150 group-hover:scale-105"
                              />
                              <span className="absolute inset-0 flex items-center justify-center bg-slate-950/45 opacity-0 transition group-hover:opacity-100">
                                <Eye className="h-4 w-4 text-amber-300" />
                              </span>
                            </button>
                          ) : (
                            <div
                              className="mx-auto flex h-12 w-20 items-center justify-center rounded-md border border-slate-800 bg-slate-900/90 text-slate-600"
                              title="لا توجد صورة معاينة"
                            >
                              <Box className="h-4 w-4" />
                            </div>
                          )}
                        </td>

                        {/* 5. الإجراءات (فتح وحذف) */}
                        <td className="px-4 py-3 align-middle">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={designsActionLoading}
                              onClick={() => void handleOpenDesign(design.id)}
                              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-slate-100 transition hover:bg-amber-500 hover:text-slate-950 active:scale-[0.98] disabled:opacity-60"
                            >
                              {isOpeningThis ? (
                                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                              ) : (
                                <FolderOpen className="h-4 w-4 shrink-0" />
                              )}
                              <span>{isOpeningThis ? 'جاري الفتح...' : 'فتح'}</span>
                            </button>

                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={designsActionLoading}
                                  onClick={() => {
                                    void removeSavedDesign(design.id).then((ok) => {
                                      if (ok) setConfirmDeleteId(null)
                                    })
                                  }}
                                  className="h-11 rounded-xl bg-rose-500 px-3 text-xs font-extrabold text-white transition hover:bg-rose-400 disabled:opacity-60"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="h-11 rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={designsActionLoading}
                                onClick={() => setConfirmDeleteId(design.id)}
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-50"
                                title="حذف المشروع"
                                aria-label={`حذف ${design.name}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
            </div>
          </div>
        </div>
      </div>

      {/* نافذة تكبير المعاينة السريعة (Lightbox) */}
      {previewDesign?.thumbnail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`معاينة ${previewDesign.name}`}
          onClick={() => setPreviewDesign(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-extrabold text-white sm:text-base">
                  {previewDesign.name}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {previewDesign.panelsCount} قطعة · آخر تعديل:{' '}
                  {formatDate(previewDesign.updatedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDesign(null)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-800 text-slate-300 transition hover:bg-slate-700"
                aria-label="إغلاق المعاينة"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-hidden bg-slate-950 p-4">
              <img
                src={previewDesign.thumbnail}
                alt={previewDesign.name}
                className="max-h-[65dvh] w-full rounded-xl border border-slate-800 object-contain"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-5 py-3">
              <button
                type="button"
                onClick={() => setPreviewDesign(null)}
                className="h-11 rounded-2xl border border-slate-700 bg-slate-800 px-4 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
              >
                إغلاق
              </button>
              <button
                type="button"
                disabled={designsActionLoading}
                onClick={() => {
                  const id = previewDesign.id
                  setPreviewDesign(null)
                  void handleOpenDesign(id)
                }}
                className="flex h-11 items-center gap-1.5 rounded-2xl bg-amber-500 px-5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
              >
                <FolderOpen className="h-4 w-4" />
                <span>فتح وإكمال العمل</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
