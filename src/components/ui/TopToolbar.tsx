import {
  Box,
  Building2,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  DoorClosed,
  DoorOpen,
  DraftingCompass,
  Eye,
  EyeOff,
  FilePlus,
  FileSpreadsheet,
  FolderOpen,
  ImageDown,
  Images,
  Layers,
  Loader2,
  LogOut,
  Magnet,
  Maximize2,
  Menu,
  Minimize2,
  PictureInPicture2,
  Redo2,
  Ruler,
  Save,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  User,
  Users,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuthStore } from '../../store/useAuthStore'
import { useDesignStore, type ShortcutPreferenceKey } from '../../store/useDesignStore'
import { DimensionPlacementControls } from './DimensionPlacementControls'

const SHORTCUT_TOGGLE_ITEMS: {
  key: ShortcutPreferenceKey
  label: string
  description: string
}[] = [
  {
    key: 'showQuickActionBar',
    label: 'شريط الإجراءات العائم',
    description: 'الأزرار العائمة أسفل المشهد عند تحديد قطعة',
  },
  {
    key: 'showTopShortcutButtons',
    label: 'أزرار الاختصارات السريعة',
    description: 'تصميم جديد، حفظ سريع، وفتح التصاميم في الشريط العلوي',
  },
  {
    key: 'contextMenuEnabled',
    label: 'قائمة الكليك يمين',
    description: 'القائمة الموضعية عند النقر بالزر الأيمن على المشهد',
  },
  {
    key: 'keyboardShortcutsEnabled',
    label: 'اختصارات لوحة المفاتيح',
    description: 'اختصارات Ctrl+S، Ctrl+O، Alt+N، النسخ والحذف',
  },
]

interface TopToolbarProps {
  onOpenDesignsModal: () => void
  onQuickSave: () => void
  quickSaveStatus: 'idle' | 'saving' | 'saved'
  onOpenWorkshopReport: () => void
  onOpenPricingSettings: () => void
  onOpenEcommerceExport: () => void
  onOpenAiDesign: () => void
  onOpenWorkspacesModal: () => void
  onOpenUsersModal: () => void
  refImageOpen: boolean
  onToggleRefImage: () => void
  onTogglePartsDrawer: () => void
  onTogglePropsDrawer: () => void
  isPartsOpen: boolean
  isPropsOpen: boolean
}

export function TopToolbar({
  onOpenDesignsModal,
  onQuickSave,
  quickSaveStatus,
  onOpenWorkshopReport,
  onOpenPricingSettings,
  onOpenEcommerceExport,
  onOpenAiDesign,
  onOpenWorkspacesModal,
  onOpenUsersModal,
  refImageOpen,
  onToggleRefImage,
  onTogglePartsDrawer,
  onTogglePropsDrawer,
  isPartsOpen,
  isPropsOpen,
}: TopToolbarProps) {
  const pastCount = useDesignStore((s) => s.past.length)
  const futureCount = useDesignStore((s) => s.future.length)
  const undo = useDesignStore((s) => s.undo)
  const redo = useDesignStore((s) => s.redo)

  const snappingEnabled = useDesignStore((s) => s.snappingEnabled)
  const setSnappingEnabled = useDesignStore((s) => s.setSnappingEnabled)

  const toolMode = useDesignStore((s) => s.toolMode)
  const setToolMode = useDesignStore((s) => s.setToolMode)
  const guidesCount = useDesignStore((s) => s.guides.length)
  const guidesVisible = useDesignStore((s) => s.guidesVisible)
  const toggleGuidesVisible = useDesignStore((s) => s.toggleGuidesVisible)
  const clearAllGuides = useDesignStore((s) => s.clearAllGuides)

  const interfacesOpen = useDesignStore((s) => s.interfacesOpen)
  const toggleInterfacesOpen = useDesignStore((s) => s.toggleInterfacesOpen)

  const interfacesHidden = useDesignStore((s) => s.interfacesHidden)
  const toggleInterfacesHidden = useDesignStore((s) => s.toggleInterfacesHidden)

  const showDimensions = useDesignStore((s) => s.showDimensions)
  const toggleShowDimensions = useDesignStore((s) => s.toggleShowDimensions)
  const dimensionPlacement = useDesignStore((s) => s.dimensionPlacement)
  const setDimensionPlacement = useDesignStore((s) => s.setDimensionPlacement)

  const showHumanReference = useDesignStore((s) => s.showHumanReference)
  const toggleHumanReference = useDesignStore((s) => s.toggleHumanReference)
  const humanScalePreset = useDesignStore((s) => s.humanScalePreset)
  const setHumanScalePreset = useDesignStore((s) => s.setHumanScalePreset)

  const focusMode = useDesignStore((s) => s.focusMode)
  const toggleFocusMode = useDesignStore((s) => s.toggleFocusMode)

  const triggerExportImage = useDesignStore((s) => s.triggerExportImage)
  const isExporting = useDesignStore((s) => s.isExporting)

  const currentDesignName = useDesignStore((s) => s.currentDesignName)
  const hasUnsavedChanges = useDesignStore((s) => s.hasUnsavedChanges)
  const lastSavedAt = useDesignStore((s) => s.lastSavedAt)
  const lastSaveKind = useDesignStore((s) => s.lastSaveKind)
  const autoSaveEnabled = useDesignStore((s) => s.autoSaveEnabled)
  const toggleAutoSave = useDesignStore((s) => s.toggleAutoSave)
  const newEmptyDesign = useDesignStore((s) => s.newEmptyDesign)
  const panelsCount = useDesignStore((s) => s.panels.length)
  const selectedPanelIds = useDesignStore((s) => s.selectedPanelIds)
  const showQuickActionBar = useDesignStore((s) => s.showQuickActionBar)
  const showTopShortcutButtons = useDesignStore((s) => s.showTopShortcutButtons)
  const contextMenuEnabled = useDesignStore((s) => s.contextMenuEnabled)
  const keyboardShortcutsEnabled = useDesignStore((s) => s.keyboardShortcutsEnabled)
  const toggleShortcutPreference = useDesignStore((s) => s.toggleShortcutPreference)
  const setAllShortcutPreferences = useDesignStore((s) => s.setAllShortcutPreferences)

  const shortcutPrefValues: Record<ShortcutPreferenceKey, boolean> = {
    showQuickActionBar,
    showTopShortcutButtons,
    contextMenuEnabled,
    keyboardShortcutsEnabled,
  }
  const enabledShortcutsCount = SHORTCUT_TOGGLE_ITEMS.filter(
    (item) => shortcutPrefValues[item.key]
  ).length

  const formatSaveTime = (ts: number) => {
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts))
    } catch {
      return ''
    }
  }

  const authUser = useAuthStore((s) => s.user)
  const workspaces = useAuthStore((s) => s.workspaces)
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId)
  const switchWorkspace = useAuthStore((s) => s.switchWorkspace)
  const logout = useAuthStore((s) => s.logout)
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null

  const [mainMenuOpen, setMainMenuOpen] = useState(false)
  const [mainMenuPos, setMainMenuPos] = useState<{ top: number; left: number } | null>(null)
  const [exportSubOpen, setExportSubOpen] = useState(false)
  const mainMenuBtnRef = useRef<HTMLButtonElement | null>(null)
  const mainMenuPopoverRef = useRef<HTMLDivElement | null>(null)

  const [displayMenuOpen, setDisplayMenuOpen] = useState(false)
  const [displayMenuPos, setDisplayMenuPos] = useState<{ top: number; left: number } | null>(null)
  const displayMenuBtnRef = useRef<HTMLButtonElement | null>(null)
  const displayMenuPopoverRef = useRef<HTMLDivElement | null>(null)

  const [systemMenuOpen, setSystemMenuOpen] = useState(false)
  const [systemMenuPos, setSystemMenuPos] = useState<{ top: number; left: number } | null>(null)
  const systemMenuBtnRef = useRef<HTMLButtonElement | null>(null)
  const systemMenuPopoverRef = useRef<HTMLDivElement | null>(null)

  const [dimsMenuOpen, setDimsMenuOpen] = useState(false)
  const [dimsMenuPos, setDimsMenuPos] = useState<{ top: number; left: number } | null>(null)
  const dimsMenuRef = useRef<HTMLDivElement | null>(null)
  const dimsBtnRef = useRef<HTMLButtonElement | null>(null)
  const dimsPopoverRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!mainMenuOpen && !dimsMenuOpen && !systemMenuOpen && !displayMenuOpen) return
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node
      if (
        mainMenuOpen &&
        (!mainMenuBtnRef.current || !mainMenuBtnRef.current.contains(target)) &&
        (!mainMenuPopoverRef.current || !mainMenuPopoverRef.current.contains(target))
      ) {
        setMainMenuOpen(false)
        setExportSubOpen(false)
      }
      if (
        displayMenuOpen &&
        (!displayMenuBtnRef.current || !displayMenuBtnRef.current.contains(target)) &&
        (!displayMenuPopoverRef.current || !displayMenuPopoverRef.current.contains(target))
      ) {
        setDisplayMenuOpen(false)
      }
      if (
        systemMenuOpen &&
        (!systemMenuBtnRef.current || !systemMenuBtnRef.current.contains(target)) &&
        (!systemMenuPopoverRef.current || !systemMenuPopoverRef.current.contains(target))
      ) {
        setSystemMenuOpen(false)
      }
      if (
        dimsMenuOpen &&
        dimsMenuRef.current &&
        !dimsMenuRef.current.contains(target) &&
        (!dimsPopoverRef.current || !dimsPopoverRef.current.contains(target))
      ) {
        setDimsMenuOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mainMenuOpen) {
          e.stopPropagation()
          setMainMenuOpen(false)
          setExportSubOpen(false)
        }
        if (displayMenuOpen) {
          e.stopPropagation()
          setDisplayMenuOpen(false)
        }
        if (systemMenuOpen) {
          e.stopPropagation()
          setSystemMenuOpen(false)
        }
        if (dimsMenuOpen) {
          e.stopPropagation()
          setDimsMenuOpen(false)
        }
      }
    }
    window.addEventListener('pointerdown', onOutside)
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', onOutside)
      window.removeEventListener('keydown', onKeyDown, { capture: true })
    }
  }, [mainMenuOpen, dimsMenuOpen, systemMenuOpen, displayMenuOpen])

  const closeMainMenu = () => {
    setMainMenuOpen(false)
    setExportSubOpen(false)
  }

  const closeDisplayMenu = () => {
    setDisplayMenuOpen(false)
  }

  const closeSystemMenu = () => {
    setSystemMenuOpen(false)
  }

  const handleStartNewDesign = () => {
    if (
      hasUnsavedChanges &&
      panelsCount > 0 &&
      !window.confirm(
        'توجد تعديلات غير محفوظة في التصميم الحالي. هل تريد بدء تصميم جديد فارغ؟'
      )
    ) {
      return
    }
    newEmptyDesign()
  }

  return (
    <header className="z-30 flex h-[52px] min-h-[52px] select-none items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/95 px-2.5 backdrop-blur-md">
      {/* اليمين: قائمة الأجزاء (للموبايل) + اسم المشروع + التراجع والإعادة */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onTogglePartsDrawer}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition md:hidden ${
            isPartsOpen
              ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
              : 'border-slate-700/80 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
          }`}
          title="مكتبة الأجزاء"
          aria-label="مكتبة الأجزاء"
        >
          <Layers className="h-4 w-4" />
        </button>

        <button
          ref={mainMenuBtnRef}
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            if (mainMenuOpen) {
              closeMainMenu()
              return
            }
            setDimsMenuOpen(false)
            setDisplayMenuOpen(false)
            setSystemMenuOpen(false)
            const rect = (mainMenuBtnRef.current ?? e.currentTarget).getBoundingClientRect()
            const menuWidth = 288
            const left = Math.max(
              8,
              Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth)
            )
            const top = rect.bottom + 8
            setMainMenuPos({ top, left })
            setMainMenuOpen(true)
          }}
          aria-expanded={mainMenuOpen}
          className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-[0.98] ${
            mainMenuOpen
              ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-md'
              : 'border-slate-700/90 bg-slate-800/90 text-slate-100 hover:bg-slate-800'
          }`}
          title="القائمة الرئيسية (الحفظ، المشاريع، التقرير، التسعير، التصدير)"
        >
          <Menu className="h-4 w-4" />
          <span>القائمة</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${mainMenuOpen ? 'rotate-180' : ''}`}
          />
          {hasUnsavedChanges && !mainMenuOpen && (
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-amber-400 ring-2 ring-slate-900"
              title="توجد تعديلات غير محفوظة"
            />
          )}
        </button>

        <button
          ref={displayMenuBtnRef}
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            if (displayMenuOpen) {
              closeDisplayMenu()
              return
            }
            setDimsMenuOpen(false)
            closeMainMenu()
            closeSystemMenu()
            const rect = (displayMenuBtnRef.current ?? e.currentTarget).getBoundingClientRect()
            const menuWidth = 304
            const left = Math.max(
              8,
              Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth)
            )
            const top = rect.bottom + 8
            setDisplayMenuPos({ top, left })
            setDisplayMenuOpen(true)
          }}
          aria-expanded={displayMenuOpen}
          className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-[0.98] ${
            displayMenuOpen
              ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-md'
              : 'border-slate-700/90 bg-slate-800/90 text-slate-100 hover:bg-slate-800'
          }`}
          title="العرض (التحكم في إظهار وإخفاء قوائم وأزرار الاختصارات)"
        >
          <Eye className="h-4 w-4 text-sky-400" />
          <span>العرض</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${displayMenuOpen ? 'rotate-180' : ''}`}
          />
          {enabledShortcutsCount < SHORTCUT_TOGGLE_ITEMS.length && !displayMenuOpen && (
            <span
              className="tabular-nums rounded-md bg-slate-950/75 px-1.5 py-0.5 text-[10px] text-amber-300"
              title={`${enabledShortcutsCount} من ${SHORTCUT_TOGGLE_ITEMS.length} مفعّل`}
            >
              {enabledShortcutsCount}/{SHORTCUT_TOGGLE_ITEMS.length}
            </span>
          )}
        </button>

        <button
          ref={systemMenuBtnRef}
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            if (systemMenuOpen) {
              closeSystemMenu()
              return
            }
            setDimsMenuOpen(false)
            closeMainMenu()
            closeDisplayMenu()
            const rect = (systemMenuBtnRef.current ?? e.currentTarget).getBoundingClientRect()
            const menuWidth = 280
            const left = Math.max(
              8,
              Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth)
            )
            const top = rect.bottom + 8
            setSystemMenuPos({ top, left })
            setSystemMenuOpen(true)
          }}
          aria-expanded={systemMenuOpen}
          className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-[0.98] ${
            systemMenuOpen
              ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-md'
              : 'border-slate-700/90 bg-slate-800/90 text-slate-100 hover:bg-slate-800'
          }`}
          title={
            activeWorkspace
              ? `النظام — المساحة النشطة: ${activeWorkspace.name}`
              : 'النظام (مساحات العمل، المستخدمين، الحساب)'
          }
        >
          <Shield className="h-4 w-4 text-amber-400" />
          <span>النظام</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${systemMenuOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <button
          type="button"
          onClick={onOpenDesignsModal}
          className="flex min-w-0 items-center gap-2 rounded-xl px-1.5 py-1 text-right transition hover:bg-slate-800/70"
          title={
            hasUnsavedChanges
              ? `${currentDesignName} (توجد تعديلات غير محفوظة — اضغط لفتح المشاريع)`
              : `${currentDesignName} — اضغط لإدارة المشاريع`
          }
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Box className="h-4 w-4" />
          </div>
          <span className="hidden max-w-[130px] truncate text-xs font-bold text-slate-100 sm:inline lg:max-w-[175px]">
            {currentDesignName}
          </span>
          {hasUnsavedChanges && (
            <span
              className="hidden h-2 w-2 shrink-0 rounded-full bg-amber-400 ring-2 ring-amber-400/25 sm:inline-block"
              title="توجد تعديلات غير محفوظة"
            />
          )}
        </button>

        <div className="mx-1 hidden h-5 w-px bg-slate-800 sm:block" />

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={pastCount === 0}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/70 text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-35"
            title="تراجع (Ctrl+Z)"
            aria-label="تراجع"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={futureCount === 0}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/70 text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-35"
            title="إعادة (Ctrl+Y)"
            aria-label="إعادة"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        {showTopShortcutButtons && (
          <>
            <div className="mx-0.5 h-5 w-px shrink-0 bg-slate-800" />

            {/* اختصارات المشروع السريعة: تصميم جديد، حفظ سريع، التصاميم */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleStartNewDesign}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/70 text-slate-200 transition hover:bg-slate-700"
                title="تصميم جديد (Alt+N)"
                aria-label="تصميم جديد"
              >
                <FilePlus className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onQuickSave}
                disabled={quickSaveStatus === 'saving'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/70 text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-35"
                title="حفظ سريع (Ctrl+S)"
                aria-label="حفظ سريع"
              >
                {quickSaveStatus === 'saving' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                ) : quickSaveStatus === 'saved' ? (
                  <Check className="h-4 w-4 text-emerald-300" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onOpenDesignsModal}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-800/70 text-slate-200 transition hover:bg-slate-700"
                title="فتح التصاميم (Ctrl+O)"
                aria-label="فتح التصاميم"
              >
                <FolderOpen className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* المنتصف: أدوات التصميم الأساسية كأيقونات نظيفة مع Tooltips */}
      <div className="flex items-center gap-1 overflow-x-auto px-1 py-0.5 [scrollbar-width:none]">
        <button
          type="button"
          onClick={() => setSnappingEnabled(!snappingEnabled)}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            snappingEnabled
              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700/80 bg-slate-800/70 text-slate-400 hover:text-slate-200'
          }`}
          title="المغناطيس الذكي (0.5 سم + الالتصاق بالأسطح والعلامات)"
          aria-label="المغناطيس الذكي"
        >
          <Magnet className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => setToolMode(toolMode === 'tape' ? 'select' : 'tape')}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            toolMode === 'tape'
              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
              : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
          }`}
          title="أداة المتر والعلام (عمل خطوط إرشادية وقياس المسافات)"
          aria-label="أداة المتر والعلام"
        >
          <Ruler className="h-4 w-4" />
        </button>

        {guidesCount > 0 && (
          <>
            <button
              type="button"
              onClick={toggleGuidesVisible}
              className={`flex h-9 items-center gap-1 rounded-xl border px-2 text-[11px] font-bold transition ${
                guidesVisible
                  ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-700/80 bg-slate-800/70 text-slate-400'
              }`}
              title={guidesVisible ? 'إخفاء العلامات' : 'إظهار العلامات'}
            >
              {guidesVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span className="tabular-nums">{guidesCount}</span>
            </button>
            <button
              type="button"
              onClick={clearAllGuides}
              className="flex h-9 shrink-0 items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-2.5 text-[11px] font-bold text-rose-200 transition hover:bg-rose-500/25"
              title="مسح كل العلامات"
              aria-label="مسح كل العلامات"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">مسح كل العلامات</span>
            </button>
          </>
        )}

        <div ref={dimsMenuRef} className="relative flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => {
              if (showDimensions) {
                setDimsMenuOpen(false)
              }
              toggleShowDimensions()
            }}
            className={`flex h-9 w-9 shrink-0 items-center justify-center border transition ${
              showDimensions
                ? 'rounded-r-xl border-sky-500/50 bg-sky-500/15 text-sky-200'
                : 'rounded-xl border-slate-700/80 bg-slate-800/70 text-slate-400 hover:text-slate-200'
            }`}
            title="إظهار / إخفاء خطوط المقاسات 3D"
            aria-label="المقاسات 3D"
          >
            <DraftingCompass className="h-4 w-4" />
          </button>

          {showDimensions && (
            <button
              ref={dimsBtnRef}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                if (dimsMenuOpen) {
                  setDimsMenuOpen(false)
                  return
                }
                closeMainMenu()
                closeDisplayMenu()
                closeSystemMenu()
                const rect = (dimsBtnRef.current ?? e.currentTarget).getBoundingClientRect()
                const popoverW = 264
                const left = Math.max(8, Math.min(window.innerWidth - popoverW - 8, rect.left))
                const top = rect.bottom + 8
                setDimsMenuPos({ top, left })
                setDimsMenuOpen(true)
              }}
              className={`flex h-9 w-6 shrink-0 items-center justify-center rounded-l-xl border-y border-l transition ${
                dimsMenuOpen
                  ? 'border-sky-400 bg-sky-500/30 text-sky-100'
                  : 'border-sky-500/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
              }`}
              title="أماكن خطوط المقاسات (يسار / يمين / أمام / أعلى / خلف)"
              aria-label="خيارات أماكن خطوط المقاسات"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          )}

          {showDimensions &&
            dimsMenuOpen &&
            dimsMenuPos &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={dimsPopoverRef}
                dir="rtl"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{ top: dimsMenuPos.top, left: dimsMenuPos.left }}
                className="fixed z-[9999] w-[264px] rounded-2xl border border-slate-700 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-md"
              >
                <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-xs font-extrabold text-sky-300">
                    مواضع خطوط المقاسات 3D
                  </span>
                </div>
                <DimensionPlacementControls
                  placement={dimensionPlacement}
                  onChange={setDimensionPlacement}
                  compact
                />
              </div>,
              document.body
            )}
        </div>

        <div className="mx-0.5 hidden h-5 w-px bg-slate-800 sm:block" />

        <button
          type="button"
          onClick={toggleInterfacesOpen}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            interfacesOpen
              ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
              : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
          }`}
          title={interfacesOpen ? 'إغلاق الضلف والأدراج' : 'فتح الضلف والأدراج'}
          aria-label="فتح / إغلاق الواجهات"
        >
          {interfacesOpen ? <DoorOpen className="h-4 w-4" /> : <DoorClosed className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={toggleInterfacesHidden}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            interfacesHidden
              ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
              : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
          }`}
          title={interfacesHidden ? 'إظهار الضلف والأدراج' : 'إخفاء الضلف والأدراج مؤقتاً'}
          aria-label="إخفاء / إظهار الضلف"
        >
          {interfacesHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>

        <div className="mx-0.5 hidden h-5 w-px bg-slate-800 sm:block" />

        <button
          type="button"
          onClick={toggleHumanReference}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            showHumanReference
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
          }`}
          title="إظهار / إخفاء المجسم البشري المرجعي"
          aria-label="المقياس البشري"
        >
          <User className="h-4 w-4" />
        </button>

        {showHumanReference && (
          <button
            type="button"
            onClick={() =>
              setHumanScalePreset(humanScalePreset === 'adult' ? 'child' : 'adult')
            }
            className="tabular-nums h-9 shrink-0 rounded-xl border border-amber-400/40 bg-slate-950/80 px-2 text-[11px] font-bold text-amber-200 hover:bg-slate-800"
            title="اضغط للتبديل بين شخص بالغ (175 سم) وطفل (110 سم)"
          >
            {humanScalePreset === 'adult' ? '175 سم' : '110 سم'}
          </button>
        )}

        <button
          type="button"
          onClick={toggleFocusMode}
          className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition md:flex ${
            focusMode
              ? 'border-amber-400 bg-amber-500 text-slate-950'
              : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
          }`}
          title="وضع التركيز / ملء الشاشة (Tab)"
          aria-label="وضع التركيز"
        >
          {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>

      {/* اليسار: مؤشر حالة الحفظ + القائمة المنسدلة المجمعة + قفل التطبيق */}
      <div className="flex shrink-0 items-center gap-1.5">
        {hasUnsavedChanges ? (
          <div
            className="hidden items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] font-bold text-amber-300 lg:flex"
            title="توجد تعديلات لم تُحفظ بعد"
          >
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span>تعديلات غير محفوظة</span>
          </div>
        ) : (
          lastSavedAt !== null && (
            <div
              className="hidden items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 lg:flex"
              title="آخر حفظ للتصميم"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="tabular-nums">
                {lastSaveKind === 'auto' ? 'تم الحفظ تلقائياً' : 'تم الحفظ'}{' '}
                {formatSaveTime(lastSavedAt)}
              </span>
            </div>
          )
        )}

        <button
          type="button"
          onClick={onOpenAiDesign}
          className="flex h-9 items-center gap-1.5 rounded-xl border border-violet-400/50 bg-gradient-to-l from-violet-500/25 to-amber-500/20 px-2.5 text-xs font-extrabold text-violet-100 shadow-sm transition hover:brightness-110 active:scale-[0.98]"
          title="تحويل صورة أثاث إلى تصميم 3D بالذكاء الاصطناعي (Gemini AI)"
        >
          <Sparkles className="h-4 w-4 text-amber-300" />
          <span className="hidden sm:inline">تصميم بالذكاء الاصطناعي</span>
        </button>

        {mainMenuOpen &&
          mainMenuPos &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={mainMenuPopoverRef}
              dir="rtl"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{ top: mainMenuPos.top, left: mainMenuPos.left }}
              className="custom-scrollbar fixed z-[9999] max-h-[calc(100dvh-72px)] w-[288px] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-md"
            >
              {/* القسم 1: المشروع والحفظ */}
              <div className="space-y-1 border-b border-slate-800 pb-2">
                <div className="px-2 py-0.5 text-[10px] font-bold text-slate-400">
                  المشروع والحفظ
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={quickSaveStatus === 'saving'}
                    onClick={() => {
                      onQuickSave()
                      closeMainMenu()
                    }}
                    className={`flex h-10 flex-1 items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold transition disabled:opacity-70 ${
                      quickSaveStatus === 'saved'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-slate-100 hover:bg-slate-800'
                    }`}
                    title="حفظ سريع للتعديلات (Ctrl+S / Cmd+S)"
                  >
                    {quickSaveStatus === 'saving' ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
                    ) : quickSaveStatus === 'saved' ? (
                      <Check className="h-4 w-4 shrink-0 text-emerald-300" />
                    ) : (
                      <Save className="h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                    <span className="flex-1">
                      {quickSaveStatus === 'saving'
                        ? 'جاري الحفظ...'
                        : quickSaveStatus === 'saved'
                          ? 'تم الحفظ'
                          : 'حفظ'}
                    </span>
                    <kbd
                      dir="ltr"
                      className="rounded border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
                    >
                      Ctrl+S
                    </kbd>
                  </button>

                  <button
                    type="button"
                    onClick={toggleAutoSave}
                    aria-pressed={autoSaveEnabled}
                    className={`flex h-10 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                      autoSaveEnabled
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'border-slate-700 bg-slate-800/80 text-slate-400 hover:text-slate-200'
                    }`}
                    title={
                      autoSaveEnabled
                        ? 'الحفظ التلقائي كل 5 دقائق: مفعّل (اضغط للإيقاف)'
                        : 'الحفظ التلقائي: متوقف (اضغط للتفعيل كل 5 دقائق)'
                    }
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>{autoSaveEnabled ? 'تلقائي' : 'يدوي'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleStartNewDesign()
                    closeMainMenu()
                  }}
                  title="بدء تصميم جديد فارغ (Alt+N)"
                  className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-slate-100 transition hover:bg-slate-800"
                >
                  <FilePlus className="h-4 w-4 shrink-0 text-sky-400" />
                  <span className="flex-1">تصميم جديد</span>
                  <kbd
                    dir="ltr"
                    className="rounded border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
                  >
                    Alt+N
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenDesignsModal()
                    closeMainMenu()
                  }}
                  title="فتح نافذة التصاميم المحفوظة (Ctrl+O / Cmd+O)"
                  className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-amber-200 transition hover:bg-amber-500/15"
                >
                  <FolderOpen className="h-4 w-4 shrink-0 text-amber-400" />
                  <span className="flex flex-1 items-center gap-1.5">
                    <span>التصاميم</span>
                    {hasUnsavedChanges && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" />
                    )}
                  </span>
                  <kbd
                    dir="ltr"
                    className="rounded border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
                  >
                    Ctrl+O
                  </kbd>
                </button>
              </div>

              {/* القسم 2: الورشة والتسعير */}
              <div className="mt-2 space-y-1 border-b border-slate-800 pb-2">
                <div className="px-2 py-0.5 text-[10px] font-bold text-slate-400">
                  الورشة والتسعير
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onOpenWorkshopReport()
                    closeMainMenu()
                  }}
                  title="فتح تقرير الورشة وكشف التقطيع (Alt+W)"
                  className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/15"
                >
                  <ClipboardList className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="flex-1">تقرير الورشة وكشف التقطيع</span>
                  <kbd
                    dir="ltr"
                    className="rounded border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
                  >
                    Alt+W
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenPricingSettings()
                    closeMainMenu()
                  }}
                  title="فتح التسعير وإعدادات التكلفة (Alt+P)"
                  className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-amber-200 transition hover:bg-amber-500/15"
                >
                  <Calculator className="h-4 w-4 shrink-0 text-amber-400" />
                  <span className="flex-1">التسعير وإعدادات التكلفة</span>
                  <kbd
                    dir="ltr"
                    className="rounded border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
                  >
                    Alt+P
                  </kbd>
                </button>
              </div>

              {/* القسم 3: التصدير والأدوات */}
              <div className="mt-2 space-y-1">
                <div className="px-2 py-0.5 text-[10px] font-bold text-slate-400">
                  التصدير والأدوات
                </div>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    onOpenEcommerceExport()
                    closeMainMenu()
                  }}
                  title="تصدير صورة مقاسات للمتجر (Alt+E)"
                  className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-indigo-200 transition hover:bg-indigo-500/15 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4 shrink-0 text-indigo-400" />
                  <span className="flex-1">صورة للمتجر</span>
                  <kbd
                    dir="ltr"
                    className="rounded border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400"
                  >
                    Alt+E
                  </kbd>
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setExportSubOpen((v) => !v)}
                  className="flex h-10 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-sky-200 transition hover:bg-sky-500/15 disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <ImageDown className="h-4 w-4 shrink-0 text-sky-400" />
                    <span>تصدير صورة (PNG)</span>
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-sky-300 transition-transform ${
                      exportSubOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {exportSubOpen && (
                  <div className="mr-3 space-y-1 border-r border-slate-800 pr-2">
                    <button
                      type="button"
                      onClick={() => {
                        triggerExportImage('clean')
                        closeMainMenu()
                      }}
                      className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-slate-100 transition hover:bg-slate-800"
                    >
                      <Camera className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                      <div>
                        <div>صورة بالزاوية الحالية</div>
                        <div className="text-[10px] font-normal text-slate-400">
                          خلفية استوديو نظيفة بدون شبكة
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerExportImage('transparent')
                        closeMainMenu()
                      }}
                      className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-slate-100 transition hover:bg-slate-800"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <div>
                        <div>صورة بخلفية شفافة (PNG)</div>
                        <div className="text-[10px] font-normal text-slate-400">
                          شفافة تماماً للتركيب والتصميم
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerExportImage('three_angles')
                        closeMainMenu()
                      }}
                      className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-slate-100 transition hover:bg-slate-800"
                    >
                      <Images className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <div>
                        <div>تصدير 3 زوايا تلقائياً</div>
                        <div className="text-[10px] font-normal text-slate-400">
                          أمامي + جانبي + 3D دفعة واحدة
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerExportImage('sketch')
                        closeMainMenu()
                      }}
                      className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-right text-xs font-bold text-slate-100 transition hover:bg-slate-800"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-slate-200" />
                      <div>
                        <div>رسم هندسي بالمقاسات (أبيض وأسود)</div>
                        <div className="text-[10px] font-normal text-slate-400">
                          اسكتش تنفيذي بخطوط وأسهم الأبعاد
                        </div>
                      </div>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onToggleRefImage()
                    closeMainMenu()
                  }}
                  aria-pressed={refImageOpen}
                  className={`flex h-10 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-right text-xs font-bold transition ${
                    refImageOpen
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-cyan-200 hover:bg-cyan-500/15'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <PictureInPicture2 className="h-4 w-4 shrink-0 text-cyan-400" />
                    <span>صورة مرجعية</span>
                  </span>
                  {refImageOpen && (
                    <span className="rounded-md bg-cyan-400/20 px-1.5 py-0.5 text-[10px] text-cyan-200">
                      مفعّل
                    </span>
                  )}
                </button>
              </div>
            </div>,
            document.body
          )}

        {displayMenuOpen &&
          displayMenuPos &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={displayMenuPopoverRef}
              dir="rtl"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{ top: displayMenuPos.top, left: displayMenuPos.left }}
              className="custom-scrollbar fixed z-[9999] max-h-[calc(100dvh-72px)] w-[304px] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900/95 p-2.5 shadow-2xl backdrop-blur-md"
            >
              <div className="mb-2 flex items-center justify-between px-1.5">
                <span className="text-[11px] font-extrabold text-slate-300">
                  التحكم في قوائم وأزرار الاختصارات
                </span>
                <span className="tabular-nums text-[10px] font-bold text-amber-300">
                  {enabledShortcutsCount}/{SHORTCUT_TOGGLE_ITEMS.length}
                </span>
              </div>

              <div className="space-y-1.5">
                {SHORTCUT_TOGGLE_ITEMS.map((item) => {
                  const enabled = shortcutPrefValues[item.key]
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => toggleShortcutPreference(item.key)}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-xl border px-2.5 py-2 text-right transition ${
                        enabled
                          ? 'border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15'
                          : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-slate-100">{item.label}</div>
                        <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                          {item.description}
                        </div>
                      </div>
                      <span
                        className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          enabled ? 'bg-emerald-500 justify-start' : 'bg-slate-700 justify-end'
                        }`}
                      >
                        <span className="h-5 w-5 rounded-full bg-white shadow" />
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-800 pt-2">
                <button
                  type="button"
                  onClick={() => setAllShortcutPreferences(true)}
                  className="flex h-9 flex-1 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/20"
                >
                  تفعيل الكل
                </button>
                <button
                  type="button"
                  onClick={() => setAllShortcutPreferences(false)}
                  className="flex h-9 flex-1 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
                >
                  إيقاف الكل
                </button>
              </div>
            </div>,
            document.body
          )}

        {systemMenuOpen &&
          systemMenuPos &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={systemMenuPopoverRef}
              dir="rtl"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{ top: systemMenuPos.top, left: systemMenuPos.left }}
              className="custom-scrollbar fixed z-[9999] max-h-[calc(100dvh-72px)] w-[280px] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-md"
            >
              {authUser && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-extrabold text-white">
                      {authUser.username}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {activeWorkspace ? activeWorkspace.name : 'بدون مساحة عمل'}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                      authUser.role === 'admin'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {authUser.role === 'admin' ? 'مدير' : 'مستخدم'}
                  </span>
                </div>
              )}

              {workspaces.length > 0 && (
                <div className="space-y-1 border-b border-slate-800 pb-2">
                  <div className="px-2 py-0.5 text-[10px] font-bold text-slate-400">
                    مساحات العمل (التبديل السريع)
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {workspaces.map((ws) => {
                      const isActive = ws.id === activeWorkspaceId
                      return (
                        <button
                          key={ws.id}
                          type="button"
                          onClick={() => {
                            void switchWorkspace(ws.id)
                            closeSystemMenu()
                          }}
                          className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-2.5 text-right text-xs font-bold transition ${
                            isActive
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{ws.name}</span>
                          {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="mt-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    closeSystemMenu()
                    onOpenWorkspacesModal()
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 text-right text-xs font-bold text-slate-100 transition hover:bg-slate-800"
                >
                  <Building2 className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>إدارة مساحات العمل</span>
                </button>

                {authUser?.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => {
                      closeSystemMenu()
                      onOpenUsersModal()
                    }}
                    className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 text-right text-xs font-bold text-slate-100 transition hover:bg-slate-800"
                  >
                    <Users className="h-4 w-4 shrink-0 text-sky-400" />
                    <span>إدارة المستخدمين</span>
                  </button>
                )}

                <div className="my-1 border-t border-slate-800" />

                <button
                  type="button"
                  onClick={() => {
                    closeSystemMenu()
                    void logout()
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 text-right text-xs font-bold text-rose-300 transition hover:bg-rose-500/15"
                >
                  <LogOut className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            </div>,
            document.body
          )}

        <button
          type="button"
          onClick={onTogglePropsDrawer}
          className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition md:hidden ${
            isPropsOpen
              ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
              : 'border-slate-700/80 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
          }`}
          title="خصائص العنصر"
          aria-label="خصائص العنصر"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {selectedPanelIds.length > 0 && (
            <span className="absolute -top-1 -left-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-slate-900" />
          )}
        </button>
      </div>
    </header>
  )
}
