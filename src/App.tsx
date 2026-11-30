import {
  AlignVerticalSpaceAround,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { SceneCanvas } from './components/canvas/SceneCanvas'
import { ViewportOverlay } from './components/canvas/ViewportOverlay'
import { AiDesignModal } from './components/AiDesignModal'
import { LoginPage } from './components/LoginPage'
import { PricingSettingsPage } from './components/PricingSettingsPage'
import { UsersModal } from './components/UsersModal'
import { WorkspacesModal } from './components/WorkspacesModal'
import { DesignsModal } from './components/ui/DesignsModal'
import { EcommerceExportModal } from './components/ui/EcommerceExportModal'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { PartsSidebar } from './components/ui/PartsSidebar'
import { PropertiesPanel } from './components/ui/PropertiesPanel'
import { QuickActionMenu } from './components/ui/QuickActionMenu'
import { ReferenceImageWindow } from './components/ui/ReferenceImageWindow'
import { TapeMeasureHud } from './components/ui/TapeMeasureHud'
import { TopToolbar } from './components/ui/TopToolbar'
import { WorkshopReportModal } from './components/ui/WorkshopReportModal'
import { useAutoSave } from './hooks/useAutoSave'
import { useAuthStore } from './store/useAuthStore'
import { useBrandLogoStore } from './store/useBrandLogoStore'
import { useDesignStore } from './store/useDesignStore'
import { usePricingStore } from './store/usePricingStore'
import { AUTH_EXPIRED_EVENT } from './utils/workspaceSession'

function WorkspaceApp() {
  useAutoSave()

  useEffect(() => {
    void useDesignStore.getState().refreshFolders()
    void useDesignStore.getState().refreshSavedDesigns()
    void useDesignStore.getState().refreshCustomTemplates()
    void usePricingStore.getState().loadFromServer()
    void useBrandLogoStore.getState().loadFromServer()
  }, [])
  const [designsModalOpen, setDesignsModalOpen] = useState(false)
  const [focusNameOnOpen, setFocusNameOnOpen] = useState(false)
  const [quickSaveStatus, setQuickSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const quickSaveTimerRef = useRef<number | null>(null)
  const [workshopReportOpen, setWorkshopReportOpen] = useState(false)
  const [pricingSettingsOpen, setPricingSettingsOpen] = useState(false)
  const [aiDesignOpen, setAiDesignOpen] = useState(false)
  const [ecommerceExportOpen, setEcommerceExportOpen] = useState(false)
  const [workspacesModalOpen, setWorkspacesModalOpen] = useState(false)
  const [usersModalOpen, setUsersModalOpen] = useState(false)
  const [refImageOpen, setRefImageOpen] = useState(false)
  const [mobilePartsOpen, setMobilePartsOpen] = useState(false)
  const [mobilePropsOpen, setMobilePropsOpen] = useState(false)
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null)

  const partsSidebarOpen = useDesignStore((s) => s.partsSidebarOpen)
  const propsSidebarOpen = useDesignStore((s) => s.propsSidebarOpen)
  const togglePartsSidebar = useDesignStore((s) => s.togglePartsSidebar)
  const togglePropsSidebar = useDesignStore((s) => s.togglePropsSidebar)
  const toggleFocusMode = useDesignStore((s) => s.toggleFocusMode)
  const showQuickActionBar = useDesignStore((s) => s.showQuickActionBar)
  const contextMenuEnabled = useDesignStore((s) => s.contextMenuEnabled)
  const keyboardShortcutsEnabled = useDesignStore((s) => s.keyboardShortcutsEnabled)

  const selectedPanelId = useDesignStore((s) => s.selectedPanelId)
  const selectedPanelIds = useDesignStore((s) => s.selectedPanelIds)
  const selectedGuideId = useDesignStore((s) => s.selectedGuideId)
  const toolMode = useDesignStore((s) => s.toolMode)
  const cameraPreset = useDesignStore((s) => s.cameraPreset)
  const activeReferenceEdge = useDesignStore((s) => s.activeReferenceEdge)
  const tapeMeasureDraft = useDesignStore((s) => s.tapeMeasureDraft)
  const panels = useDesignStore((s) => s.panels)

  const undo = useDesignStore((s) => s.undo)
  const redo = useDesignStore((s) => s.redo)
  const copySelected = useDesignStore((s) => s.copySelected)
  const cutSelected = useDesignStore((s) => s.cutSelected)
  const pasteClipboard = useDesignStore((s) => s.pasteClipboard)
  const duplicateSelected = useDesignStore((s) => s.duplicateSelected)
  const deleteSelected = useDesignStore((s) => s.deleteSelected)
  const nudgeSelectedPanels = useDesignStore((s) => s.nudgeSelectedPanels)
  const deleteGuide = useDesignStore((s) => s.deleteGuide)
  const selectGuide = useDesignStore((s) => s.selectGuide)
  const selectPanel = useDesignStore((s) => s.selectPanel)
  const selectAllPanels = useDesignStore((s) => s.selectAllPanels)
  const setToolMode = useDesignStore((s) => s.setToolMode)
  const setTransformMode = useDesignStore((s) => s.setTransformMode)
  const setActiveReferenceEdge = useDesignStore((s) => s.setActiveReferenceEdge)
  const autoDistributeSelected = useDesignStore((s) => s.autoDistributeSelected)

  const selectedPanel = panels.find((p) => p.id === selectedPanelId) ?? null

  useEffect(() => {
    return () => {
      if (quickSaveTimerRef.current !== null) {
        window.clearTimeout(quickSaveTimerRef.current)
      }
    }
  }, [])

  const handleQuickSave = useCallback(async () => {
    const state = useDesignStore.getState()
    if (!state.currentDesignId) {
      setFocusNameOnOpen(true)
      setDesignsModalOpen(true)
      return
    }
    if (quickSaveStatus === 'saving') return

    setQuickSaveStatus('saving')
    const result = await state.quickSaveCurrentDesign()
    if (result === 'saved') {
      setQuickSaveStatus('saved')
      if (quickSaveTimerRef.current !== null) {
        window.clearTimeout(quickSaveTimerRef.current)
      }
      quickSaveTimerRef.current = window.setTimeout(() => {
        setQuickSaveStatus('idle')
        quickSaveTimerRef.current = null
      }, 2000)
    } else if (result === 'needs_name') {
      setQuickSaveStatus('idle')
      setFocusNameOnOpen(true)
      setDesignsModalOpen(true)
    } else {
      setQuickSaveStatus('idle')
    }
  }, [quickSaveStatus])

  const closeAllModals = useCallback(() => {
    setDesignsModalOpen(false)
    setWorkshopReportOpen(false)
    setPricingSettingsOpen(false)
    setAiDesignOpen(false)
    setEcommerceExportOpen(false)
    setWorkspacesModalOpen(false)
    setUsersModalOpen(false)
    setContextMenuPos(null)
  }, [])

  // اختصارات لوحة المفاتيح (باستخدام e.code لدعم لوحة المفاتيح العربية والإنجليزية و Ctrl/Cmd)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if (isInput) return

      if (e.key === 'Escape') {
        if (contextMenuPos) {
          setContextMenuPos(null)
        } else if (ecommerceExportOpen) {
          setEcommerceExportOpen(false)
        } else if (aiDesignOpen) {
          setAiDesignOpen(false)
        } else if (pricingSettingsOpen) {
          setPricingSettingsOpen(false)
        } else if (workshopReportOpen) {
          setWorkshopReportOpen(false)
        } else if (designsModalOpen) {
          setDesignsModalOpen(false)
        } else if (activeReferenceEdge) {
          setActiveReferenceEdge(null)
        } else if (toolMode === 'tape') {
          setToolMode('select')
        } else if (selectedGuideId) {
          selectGuide(null)
        } else if (selectedPanelIds.length > 0) {
          selectPanel(null)
        }
        return
      }

      if (!keyboardShortcutsEnabled) return

      const mod = e.ctrlKey || e.metaKey
      const code = e.code
      const key = e.key.toLowerCase()

      const hasOpenModal =
        designsModalOpen ||
        workshopReportOpen ||
        ecommerceExportOpen ||
        pricingSettingsOpen ||
        aiDesignOpen ||
        workspacesModalOpen ||
        usersModalOpen

      // 1. حفظ سريع: Ctrl/Cmd + S
      if (mod && !e.altKey && !e.shiftKey && code === 'KeyS') {
        e.preventDefault()
        e.stopPropagation()
        if (!hasOpenModal) {
          void handleQuickSave()
        }
        return
      }

      // 2. فتح التصاميم: Ctrl/Cmd + O
      if (mod && !e.altKey && !e.shiftKey && code === 'KeyO') {
        e.preventDefault()
        e.stopPropagation()
        closeAllModals()
        setFocusNameOnOpen(false)
        setDesignsModalOpen(true)
        return
      }

      // 3. تصميم جديد: Alt + N
      if (e.altKey && !mod && !e.shiftKey && code === 'KeyN') {
        e.preventDefault()
        e.stopPropagation()
        const state = useDesignStore.getState()
        if (
          state.hasUnsavedChanges &&
          state.panels.length > 0 &&
          !window.confirm(
            'توجد تعديلات غير محفوظة في التصميم الحالي. هل تريد بدء تصميم جديد فارغ؟'
          )
        ) {
          return
        }
        closeAllModals()
        state.newEmptyDesign()
        return
      }

      // 4. صورة للمتجر: Alt + E
      if (e.altKey && !mod && !e.shiftKey && code === 'KeyE') {
        e.preventDefault()
        e.stopPropagation()
        closeAllModals()
        setEcommerceExportOpen(true)
        return
      }

      // 5. التسعير: Alt + P
      if (e.altKey && !mod && !e.shiftKey && code === 'KeyP') {
        e.preventDefault()
        e.stopPropagation()
        closeAllModals()
        setPricingSettingsOpen(true)
        return
      }

      // 6. تقرير الورشة: Alt + W
      if (e.altKey && !mod && !e.shiftKey && code === 'KeyW') {
        e.preventDefault()
        e.stopPropagation()
        closeAllModals()
        setWorkshopReportOpen(true)
        return
      }

      // تحديد جميع الألواح في المشهد عبر Shift+A أو Ctrl/Cmd+A بدون تظليل نصوص الصفحة
      const isSelectAllCombo =
        (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (code === 'KeyA' || key === 'a')) ||
        (mod && !e.altKey && (code === 'KeyA' || key === 'a'))

      if (isSelectAllCombo && !hasOpenModal) {
        e.preventDefault()
        e.stopPropagation()
        window.getSelection()?.removeAllRanges()
        selectAllPanels()
        return
      }

      if (e.key === 'Tab' && !hasOpenModal) {
        e.preventDefault()
        toggleFocusMode()
        return
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'KeyM' || e.key.toLowerCase() === 'm') {
          e.preventDefault()
          setTransformMode('move')
          return
        }
        if (e.code === 'KeyR' || e.key.toLowerCase() === 'r') {
          e.preventDefault()
          setTransformMode('resize')
          return
        }
      }

      if (mod && (code === 'KeyZ' || key === 'z')) {
        e.preventDefault()
        if (e.shiftKey) {
          redo()
        } else {
          undo()
        }
        return
      }

      if (mod && (code === 'KeyY' || key === 'y')) {
        e.preventDefault()
        redo()
        return
      }

      if (mod && (code === 'KeyC' || key === 'c')) {
        if (selectedPanelIds.length > 0) {
          e.preventDefault()
          copySelected()
        }
        return
      }

      if (mod && (code === 'KeyX' || key === 'x')) {
        if (selectedPanelIds.length > 0) {
          e.preventDefault()
          cutSelected()
        }
        return
      }

      if (mod && (code === 'KeyV' || key === 'v')) {
        if (useDesignStore.getState().clipboard.length > 0) {
          e.preventDefault()
          pasteClipboard()
        }
        return
      }

      if (mod && (code === 'KeyD' || key === 'd')) {
        e.preventDefault()
        if (selectedPanelIds.length > 0) {
          duplicateSelected()
        }
        return
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedGuideId) {
          e.preventDefault()
          deleteGuide(selectedGuideId)
          return
        }
        if (selectedPanelIds.length > 0) {
          e.preventDefault()
          deleteSelected()
          return
        }
      }

      // التحريك الدقيق بأسهم الكيبورد (0.1 سم = 1 مم، ومع Shift = 1 سم، ومع Alt أو الوضع العلوي = محور Z)
      if (
        !mod &&
        !designsModalOpen &&
        !workshopReportOpen &&
        !ecommerceExportOpen &&
        toolMode === 'select' &&
        selectedPanelIds.length > 0 &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown')
      ) {
        e.preventDefault()
        const step = e.shiftKey ? 1 : 0.1
        let dx = 0
        let dy = 0
        let dz = 0

        if (e.key === 'ArrowRight') {
          dx = step
        } else if (e.key === 'ArrowLeft') {
          dx = -step
        } else if (e.key === 'ArrowUp') {
          if (e.altKey || cameraPreset === 'top') {
            dz = -step
          } else {
            dy = step
          }
        } else if (e.key === 'ArrowDown') {
          if (e.altKey || cameraPreset === 'top') {
            dz = step
          } else {
            dy = -step
          }
        }

        nudgeSelectedPanels(dx, dy, dz)
        return
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    keyboardShortcutsEnabled,
    undo,
    redo,
    copySelected,
    cutSelected,
    pasteClipboard,
    duplicateSelected,
    deleteSelected,
    nudgeSelectedPanels,
    handleQuickSave,
    closeAllModals,
    deleteGuide,
    selectGuide,
    selectPanel,
    selectAllPanels,
    setToolMode,
    setTransformMode,
    setActiveReferenceEdge,
    toggleFocusMode,
    selectedPanelIds,
    selectedGuideId,
    toolMode,
    cameraPreset,
    activeReferenceEdge,
    designsModalOpen,
    workshopReportOpen,
    pricingSettingsOpen,
    aiDesignOpen,
    ecommerceExportOpen,
    workspacesModalOpen,
    usersModalOpen,
    contextMenuPos,
  ])

  const hideBottomFloatingActions =
    mobilePropsOpen ||
    Boolean(selectedGuideId) ||
    Boolean(activeReferenceEdge) ||
    Boolean(tapeMeasureDraft)

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-slate-950 text-slate-100 print:hidden">
      <TopToolbar
        onOpenDesignsModal={() => {
          setFocusNameOnOpen(false)
          setDesignsModalOpen(true)
        }}
        onQuickSave={() => void handleQuickSave()}
        quickSaveStatus={quickSaveStatus}
        onOpenWorkshopReport={() => setWorkshopReportOpen(true)}
        onOpenPricingSettings={() => setPricingSettingsOpen(true)}
        onOpenAiDesign={() => setAiDesignOpen(true)}
        onOpenEcommerceExport={() => setEcommerceExportOpen(true)}
        onOpenWorkspacesModal={() => setWorkspacesModalOpen(true)}
        onOpenUsersModal={() => setUsersModalOpen(true)}
        refImageOpen={refImageOpen}
        onToggleRefImage={() => setRefImageOpen((v) => !v)}
        onTogglePartsDrawer={() => {
          setMobilePartsOpen((v) => !v)
          setMobilePropsOpen(false)
        }}
        onTogglePropsDrawer={() => {
          setMobilePropsOpen((v) => !v)
          setMobilePartsOpen(false)
        }}
        isPartsOpen={mobilePartsOpen}
        isPropsOpen={mobilePropsOpen}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* القائمة اليمنى: مكتبة الأجزاء (قابلة للطي بسلاسة على الكمبيوتر والتابلت) */}
        <div
          className={`hidden h-full shrink-0 overflow-hidden transition-[width] duration-200 ease-out md:block ${
            partsSidebarOpen ? 'w-68 lg:w-72' : 'w-0'
          }`}
        >
          <div className="h-full w-68 lg:w-72">
            <PartsSidebar />
          </div>
        </div>

        {/* مساحة العمل 3D */}
        <main
          className="relative h-full min-w-0 flex-1 select-none"
          onContextMenu={(e) => {
            if (!contextMenuEnabled || toolMode !== 'select') return
            const state = useDesignStore.getState()
            if (state.selectedPanelIds.length > 0 || state.clipboard.length > 0) {
              e.preventDefault()
              setContextMenuPos({ x: e.clientX, y: e.clientY })
            }
          }}
        >
          <ErrorBoundary compact title="تعذر تشغيل مشهد العرض ثلاثي الأبعاد (3D)">
            <SceneCanvas />
          </ErrorBoundary>
          <ViewportOverlay />
          <TapeMeasureHud />

          {/* زر طي/فتح القائمة اليمنى (Chevron Toggle Tab) */}
          <button
            type="button"
            onClick={togglePartsSidebar}
            className="hidden md:flex absolute right-0 top-1/2 z-20 h-14 w-6 -translate-y-1/2 items-center justify-center rounded-l-xl border border-r-0 border-slate-700/80 bg-slate-900/90 text-slate-300 shadow-lg backdrop-blur-md transition hover:bg-slate-800 hover:text-amber-300"
            title={partsSidebarOpen ? 'طي مكتبة الأجزاء' : 'إظهار مكتبة الأجزاء'}
            aria-label={partsSidebarOpen ? 'طي مكتبة الأجزاء' : 'إظهار مكتبة الأجزاء'}
          >
            {partsSidebarOpen ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>

          {/* زر طي/فتح القائمة اليسرى (Chevron Toggle Tab) */}
          <button
            type="button"
            onClick={togglePropsSidebar}
            className="hidden md:flex absolute left-0 top-1/2 z-20 h-14 w-6 -translate-y-1/2 items-center justify-center rounded-r-xl border border-l-0 border-slate-700/80 bg-slate-900/90 text-slate-300 shadow-lg backdrop-blur-md transition hover:bg-slate-800 hover:text-amber-300"
            title={propsSidebarOpen ? 'طي لوحة الخصائص' : 'إظهار لوحة الخصائص'}
            aria-label={propsSidebarOpen ? 'طي لوحة الخصائص' : 'إظهار لوحة الخصائص'}
          >
            {propsSidebarOpen ? (
              <ChevronLeft className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          {/* الشريط العائم للإجراءات السريعة + أزرار الموبايل */}
          {!hideBottomFloatingActions && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2 px-3">
              {selectedPanelIds.length >= 2 && (
                <div className="flex justify-center gap-2 md:hidden">
                  <button
                    type="button"
                    onClick={() => autoDistributeSelected()}
                    className="pointer-events-auto flex h-11 items-center gap-2 rounded-2xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 shadow-xl transition active:scale-95"
                  >
                    <AlignVerticalSpaceAround className="h-4 w-4" />
                    <span>توزيع متساوي ({selectedPanelIds.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobilePropsOpen(true)}
                    className="pointer-events-auto flex h-11 items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/95 px-4 text-xs font-bold text-slate-100 shadow-xl backdrop-blur-md transition active:scale-95"
                  >
                    <SlidersHorizontal className="h-4 w-4 text-amber-400" />
                    <span>خيارات</span>
                  </button>
                </div>
              )}

              {selectedPanelIds.length === 1 && selectedPanel && (
                <div className="flex justify-center md:hidden">
                  <button
                    type="button"
                    onClick={() => setMobilePropsOpen(true)}
                    className="pointer-events-auto flex h-11 items-center gap-2 rounded-2xl border border-amber-500/60 bg-slate-900/95 px-4 text-xs font-bold text-amber-200 shadow-xl backdrop-blur-md transition active:scale-95"
                  >
                    <SlidersHorizontal className="h-4 w-4 text-amber-400" />
                    <span>تعديل خصائص: {selectedPanel.name}</span>
                  </button>
                </div>
              )}

              {showQuickActionBar && <QuickActionMenu />}
            </div>
          )}

          {/* قائمة الكليك يمين الموضعية على الكمبيوتر */}
          {contextMenuPos && contextMenuEnabled && (
            <QuickActionMenu
              contextMenuPosition={contextMenuPos}
              onCloseContextMenu={() => setContextMenuPos(null)}
            />
          )}
        </main>

        {/* القائمة اليسرى: خصائص العنصر (قابلة للطي بسلاسة على الكمبيوتر والتابلت) */}
        <div
          className={`hidden h-full shrink-0 overflow-hidden transition-[width] duration-200 ease-out md:block ${
            propsSidebarOpen ? 'w-68 lg:w-72' : 'w-0'
          }`}
        >
          <div className="h-full w-68 lg:w-72">
            <PropertiesPanel />
          </div>
        </div>

        {/* درج الأجزاء للموبايل والشاشات الصغيرة */}
        {mobilePartsOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
              onClick={() => setMobilePartsOpen(false)}
            />
            <div className="relative z-10 h-full w-80 max-w-[85vw] shadow-2xl">
              <PartsSidebar onCloseMobile={() => setMobilePartsOpen(false)} />
            </div>
          </div>
        )}

        {/* درج الخصائص للموبايل والشاشات الصغيرة */}
        {mobilePropsOpen && (
          <div className="fixed inset-0 z-40 flex justify-end md:hidden">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
              onClick={() => setMobilePropsOpen(false)}
            />
            <div className="relative z-10 h-full w-80 max-w-[88vw] shadow-2xl">
              <PropertiesPanel onCloseMobile={() => setMobilePropsOpen(false)} />
            </div>
          </div>
        )}
      </div>

      <DesignsModal
        open={designsModalOpen}
        focusNameOnOpen={focusNameOnOpen}
        onClose={() => {
          setDesignsModalOpen(false)
          setFocusNameOnOpen(false)
        }}
      />
      <WorkshopReportModal
        open={workshopReportOpen}
        onClose={() => setWorkshopReportOpen(false)}
        onOpenPricingSettings={() => setPricingSettingsOpen(true)}
      />
      <PricingSettingsPage
        open={pricingSettingsOpen}
        onClose={() => setPricingSettingsOpen(false)}
      />
      <AiDesignModal open={aiDesignOpen} onClose={() => setAiDesignOpen(false)} />
      <EcommerceExportModal
        open={ecommerceExportOpen}
        onClose={() => setEcommerceExportOpen(false)}
      />
      <WorkspacesModal
        open={workspacesModalOpen}
        onClose={() => setWorkspacesModalOpen(false)}
      />
      <UsersModal open={usersModalOpen} onClose={() => setUsersModalOpen(false)} />
      <ReferenceImageWindow open={refImageOpen} onClose={() => setRefImageOpen(false)} />
    </div>
  )
}

export function App() {
  const authStatus = useAuthStore((s) => s.authStatus)

  useEffect(() => {
    void useAuthStore.getState().checkSession()

    const onAuthExpired = () => {
      useAuthStore.getState().markUnauthenticated()
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired)
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired)
    }
  }, [])

  if (authStatus === 'checking') {
    return (
      <div
        dir="rtl"
        className="flex min-h-dvh w-screen items-center justify-center bg-slate-950 text-sm text-slate-400"
      >
        جاري التحقق من الجلسة...
      </div>
    )
  }

  if (authStatus === 'unauthenticated') {
    return <LoginPage />
  }

  return <WorkspaceApp />
}

export default App
