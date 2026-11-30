import * as THREE from 'three'
import { create } from 'zustand'
import {
  ALL_PRESETS,
  MAX_CLEARANCE_CM,
  MAX_PANEL_DIM_CM,
  MIN_CLEARANCE_CM,
  MIN_PANEL_DIM_CM,
} from '../constants/presets'
import { FURNITURE_TEMPLATES } from '../constants/templates'
import {
  getDefaultEdgeBanding,
  getEffectiveEdgeBanding,
  getEffectivePanelHandle,
  isInterfaceRole,
  type Axis,
  type CameraPreset,
  type CornerCutout,
  type CornerRadius,
  type CustomTemplate,
  type DesignFolder,
  type DimensionPlacement,
  type EdgeBanding,
  type EdgeSide,
  type FurniturePanel,
  type GuideLine,
  type HingeSide,
  type HumanScalePreset,
  type MaterialId,
  type MetalBaseColor,
  type PanelCutout,
  type PanelDimensions,
  type PanelHandleConfig,
  type PanelRole,
  type SavedDesign,
  type SavedDesignSummary,
  type SnapFeedback,
  type TapeMeasureDraft,
  type TapeMode,
  type ToolMode,
  type TransformMode,
  type Vec3,
} from '../types/furniture'
import { computeAutoDistribution, type DistributeAxis } from '../utils/distribution'
import { computeOverallDimensions } from '../utils/dimensions'
import { clampCornerCutout, clampCornerRadius } from '../utils/panelGeometry'
import { clampPanelAboveFloor, getWorldHalfExtents, roundTo } from '../utils/snapping'
import {
  createFolderOnServer,
  deepClone,
  deleteCustomTemplate,
  deleteCustomTemplateFromServer,
  deleteDesignFromServer,
  deleteFolderOnServer,
  fetchCustomTemplatesFromServer,
  fetchDesignByIdFromServer,
  fetchDesignsFromServer,
  fetchFoldersFromServer,
  loadCustomTemplates,
  loadUiPreferences,
  moveDesignToFolderOnServer,
  renameFolderOnServer,
  sanitizeGuides,
  sanitizePanels,
  saveAutosave,
  saveCustomTemplate,
  saveCustomTemplateToServer,
  saveDesignToServer,
  saveUiPreferences,
} from '../utils/storage'
import {
  buildGuideLineGeometry,
  buildPointGuideGeometry,
  updatePointGuideDistance,
  type ReferenceEdge,
} from '../utils/tapeMeasure'
import { captureSceneThumbnail } from '../utils/thumbnail'

const MAX_HISTORY = 50

interface HistorySnapshot {
  panels: FurniturePanel[]
  guides: GuideLine[]
}

function createId(prefix = 'panel'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

function cloneSnapshot(panels: FurniturePanel[], guides: GuideLine[]): HistorySnapshot {
  return {
    panels: deepClone(panels),
    guides: deepClone(guides),
  }
}

function clampDim(val: number): number {
  if (!Number.isFinite(val)) return MIN_PANEL_DIM_CM
  return roundTo(Math.min(MAX_PANEL_DIM_CM, Math.max(MIN_PANEL_DIM_CM, val)), 2)
}

function clampClearance(val: number): number {
  if (!Number.isFinite(val)) return 0.2
  return roundTo(Math.min(MAX_CLEARANCE_CM, Math.max(MIN_CLEARANCE_CM, val)), 2)
}

function createStarterPanels(): FurniturePanel[] {
  return [
    {
      id: 'starter_left',
      name: 'جنب أيسر',
      role: 'vertical',
      category: 'panel',
      dimensions: { width: 1.8, height: 80, depth: 40 },
      position: [-49.1, 40, 0],
      rotation: [0, 0, 0],
      thicknessAxis: 'x',
      materialId: 'light_oak',
      edgeBanding: getDefaultEdgeBanding('vertical'),
    },
    {
      id: 'starter_right',
      name: 'جنب أيمن',
      role: 'vertical',
      category: 'panel',
      dimensions: { width: 1.8, height: 80, depth: 40 },
      position: [49.1, 40, 0],
      rotation: [0, 0, 0],
      thicknessAxis: 'x',
      materialId: 'light_oak',
      edgeBanding: getDefaultEdgeBanding('vertical'),
    },
    {
      id: 'starter_top',
      name: 'قرصة علوية',
      role: 'horizontal',
      category: 'panel',
      dimensions: { width: 100, height: 1.8, depth: 40 },
      position: [0, 80.9, 0],
      rotation: [0, 0, 0],
      thicknessAxis: 'y',
      materialId: 'light_oak',
      edgeBanding: { top: true, bottom: false, right: true, left: true },
    },
    {
      id: 'starter_shelf',
      name: 'رف داخلي 1',
      role: 'shelf',
      category: 'panel',
      dimensions: { width: 96.4, height: 1.8, depth: 38 },
      position: [0, 40, 0.7],
      rotation: [0, 0, 0],
      thicknessAxis: 'y',
      materialId: 'light_oak',
      edgeBanding: getDefaultEdgeBanding('shelf'),
    },
    {
      id: 'starter_back',
      name: 'ضهر',
      role: 'back',
      category: 'panel',
      dimensions: { width: 100, height: 80, depth: 0.6 },
      position: [0, 40, -20.3],
      rotation: [0, 0, 0],
      thicknessAxis: 'z',
      materialId: 'white',
      edgeBanding: getDefaultEdgeBanding('back'),
    },
  ]
}

function rotateEulerWorld90(rotation: Vec3, axis: Axis): Vec3 {
  const qCurrent = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rotation[0], rotation[1], rotation[2], 'XYZ')
  )
  const axisVec =
    axis === 'x'
      ? new THREE.Vector3(1, 0, 0)
      : axis === 'y'
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(0, 0, 1)
  const qDelta = new THREE.Quaternion().setFromAxisAngle(axisVec, Math.PI / 2)
  const qNext = qDelta.multiply(qCurrent)
  const nextEuler = new THREE.Euler().setFromQuaternion(qNext, 'XYZ')

  const snapAngle = (rad: number) => {
    const quarterTurns = Math.round(rad / (Math.PI / 2))
    return quarterTurns * (Math.PI / 2)
  }

  return [snapAngle(nextEuler.x), snapAngle(nextEuler.y), snapAngle(nextEuler.z)]
}

function computeDesignSignature(panels: FurniturePanel[], guides: GuideLine[]): string {
  return JSON.stringify({ panels, guides })
}

// يبدأ التطبيق دائماً بمشهد فارغ دون استعادة تلقائية لآخر مسودة، وتُجلب التصاميم من السيرفر
const EMPTY_DESIGN_SIGNATURE = computeDesignSignature([], [])
const initialUiPrefs = loadUiPreferences()

export type ImageExportMode = 'clean' | 'transparent' | 'three_angles' | 'sketch' | 'ecommerce'
export type RenderMode = 'normal' | 'sketch' | 'ecommerce_white'
export type ShortcutPreferenceKey =
  | 'showQuickActionBar'
  | 'showTopShortcutButtons'
  | 'contextMenuEnabled'
  | 'keyboardShortcutsEnabled'

interface DesignState {
  panels: FurniturePanel[]
  guides: GuideLine[]
  guidesVisible: boolean
  selectedGuideId: string | null

  selectedPanelId: string | null
  selectedPanelIds: string[]
  multiSelectMode: boolean
  clipboard: FurniturePanel[]

  toolMode: ToolMode
  transformMode: TransformMode
  tapeMode: TapeMode
  isDraggingTape: boolean
  isResizingHandle: boolean
  liveResizePreview: { id: string; dimensions: PanelDimensions; position: Vec3 } | null
  activeReferenceEdge: ReferenceEdge | null
  draftGuideDistanceCm: number
  draftGuideDirection: 1 | -1
  tapeMeasureDraft: TapeMeasureDraft | null

  snappingEnabled: boolean
  isDraggingGizmo: boolean
  snapFeedback: SnapFeedback

  interfacesOpen: boolean
  interfacesHidden: boolean
  showDimensions: boolean
  dimensionPlacement: DimensionPlacement
  showHumanReference: boolean
  humanScalePreset: HumanScalePreset
  humanPosition: [number, number]
  isDraggingHuman: boolean
  isExporting: boolean
  exportMode: ImageExportMode | null
  renderMode: RenderMode
  exportRequestTick: number
  partsSidebarOpen: boolean
  propsSidebarOpen: boolean
  focusMode: boolean
  preFocusPartsOpen: boolean
  preFocusPropsOpen: boolean
  showQuickActionBar: boolean
  showTopShortcutButtons: boolean
  contextMenuEnabled: boolean
  keyboardShortcutsEnabled: boolean
  statusToast: string | null

  cameraPreset: CameraPreset
  cameraRequestTick: number
  cameraFocusTarget: { position: Vec3; target: Vec3 } | null
  cameraFocusTick: number

  past: HistorySnapshot[]
  future: HistorySnapshot[]
  dragSnapshot: HistorySnapshot | null

  // Selection actions
  selectPanel: (id: string | null, additive?: boolean) => void
  togglePanelSelection: (id: string) => void
  setMultiSelectMode: (enabled: boolean) => void
  selectAllByRole: (roles: PanelRole[]) => void
  selectAllPanels: () => void
  clearSelection: () => void

  // Tape measure & Guide actions
  setToolMode: (mode: ToolMode) => void
  setTransformMode: (mode: TransformMode) => void
  setTapeMode: (mode: TapeMode) => void
  setIsDraggingTape: (dragging: boolean) => void
  toggleGuidesVisible: () => void
  selectGuide: (id: string | null) => void
  setActiveReferenceEdge: (edge: ReferenceEdge | null) => void
  setDraftGuideParams: (distanceCm: number, direction: 1 | -1) => void
  commitDraftGuide: () => void
  setTapeMeasureDraft: (draft: TapeMeasureDraft | null) => void
  addPointGuide: (
    start: Vec3,
    end: Vec3,
    lockedAxis?: Axis | null,
    unitDir?: Vec3
  ) => void
  commitTapeDraftDistance: (distanceCm: number) => void
  addGuideFromEdge: (edge: ReferenceEdge, distanceCm: number, direction: 1 | -1) => void
  updateGuideDistance: (id: string, distanceCm: number) => void
  flipGuideDirection: (id: string) => void
  deleteGuide: (id: string) => void
  clearAllGuides: () => void

  // Workspace view & toggles
  setSnappingEnabled: (enabled: boolean) => void
  setCameraPreset: (preset: CameraPreset) => void
  toggleInterfacesOpen: () => void
  toggleInterfacesHidden: () => void
  toggleShowDimensions: () => void
  setDimensionPlacement: (patch: Partial<DimensionPlacement>) => void
  toggleHumanReference: () => void
  setHumanScalePreset: (preset: HumanScalePreset) => void
  setHumanPosition: (x: number, z: number) => void
  setIsDraggingHuman: (dragging: boolean) => void
  triggerExportImage: (mode: ImageExportMode) => void
  finishExportImage: (success: boolean, customMessage?: string) => void
  setPartsSidebarOpen: (open: boolean) => void
  setPropsSidebarOpen: (open: boolean) => void
  togglePartsSidebar: () => void
  togglePropsSidebar: () => void
  toggleFocusMode: () => void
  clearStatusToast: () => void

  // Panel CRUD & Clipboard
  addPresetPanel: (
    role: Exclude<PanelRole, 'custom'>,
    options?: {
      presetId?: string
      dimensions?: PanelDimensions
      quantity?: number
      hasMirror?: boolean
    }
  ) => void
  duplicatePanel: (id: string) => void
  deletePanel: (id: string) => void
  deleteSelectedPanels: () => void
  copySelected: () => void
  cutSelected: () => void
  pasteClipboard: () => void
  duplicateSelected: () => void
  deleteSelected: () => void
  nudgeSelectedPanels: (dx: number, dy: number, dz: number) => void

  // Panel properties
  updatePanelDimension: (id: string, key: keyof PanelDimensions, value: number) => void
  setPanelThickness: (id: string, thicknessCm: number) => void
  setPanelClearance: (id: string, clearanceCm: number) => void
  setPanelHasHandle: (id: string, hasHandle: boolean) => void
  setPanelHandle: (id: string, patch: Partial<PanelHandleConfig>) => void
  applyHandleToAllFronts: (sourceId: string) => void
  setPanelHingeSide: (id: string, side: HingeSide) => void
  setPanelHasMirror: (id: string, hasMirror: boolean) => void
  togglePanelEdgeBanding: (id: string, side: EdgeSide) => void
  setPanelEdgeBanding: (id: string, edgeBanding: EdgeBanding) => void
  setPanelCornerRadius: (id: string, cornerRadius: CornerRadius) => void
  setPanelCornerCutout: (id: string, cornerCutout: CornerCutout | null) => void
  addPanelCutout: (id: string) => void
  updatePanelCutout: (id: string, cutoutId: string, patch: Partial<PanelCutout>) => void
  removePanelCutout: (id: string, cutoutId: string) => void
  rotatePanel90: (id: string, axis: Axis) => void
  setPanelMaterial: (id: string, materialId: MaterialId) => void
  updateSelectedPanelsMaterial: (materialId: MaterialId) => void
  setPanelMetalColor: (id: string, metalColor: MetalBaseColor) => void
  renamePanel: (id: string, name: string) => void

  // Auto-distribute shelves/dividers
  autoDistributeSelected: (axisOverride?: DistributeAxis) => void

  // Gizmo transform lifecycle
  beginTransformDrag: () => void
  setSnapFeedback: (feedback: SnapFeedback) => void
  endTransformDrag: (
    finalMoves?:
      | { id: string; position: Vec3 }
      | { id: string; position: Vec3 }[]
  ) => void
  beginResizeDrag: () => void
  setLiveResizePreview: (
    preview: { id: string; dimensions: PanelDimensions; position: Vec3 } | null
  ) => void
  endResizeDrag: (finalResize?: {
    id: string
    dimensions: PanelDimensions
    position: Vec3
  }) => void

  // History
  undo: () => void
  redo: () => void

  // Persistence
  currentDesignId: string | null
  currentDesignFolderId: string | null
  currentDesignName: string
  savedDesigns: SavedDesignSummary[]
  folders: DesignFolder[]
  foldersLoading: boolean
  designsLoading: boolean
  designsActionLoading: boolean
  designsError: string | null
  customTemplates: CustomTemplate[]
  lastSavedAt: number | null
  lastSaveKind: 'manual' | 'auto' | null
  autoSaveEnabled: boolean
  savedSignature: string
  hasUnsavedChanges: boolean
  toggleAutoSave: () => void
  toggleShortcutPreference: (key: ShortcutPreferenceKey) => void
  setAllShortcutPreferences: (enabled: boolean) => void
  performAutoSave: () => Promise<boolean>
  clearDesignsError: () => void
  refreshSavedDesigns: () => Promise<SavedDesignSummary[]>
  refreshFolders: () => Promise<DesignFolder[]>
  createFolder: (name: string) => Promise<DesignFolder | null>
  renameFolder: (id: string, name: string) => Promise<boolean>
  deleteFolder: (id: string) => Promise<boolean>
  moveDesignToFolder: (designId: string, folderId: string | null) => Promise<boolean>
  setCurrentDesignFolderId: (folderId: string | null) => void
  handleWorkspaceChanged: () => Promise<void>
  refreshCustomTemplates: () => Promise<void>
  newEmptyDesign: () => void
  resetToStarterTemplate: () => void
  applyFurnitureTemplate: (templateId: string, mode: 'replace' | 'append') => void
  saveAsCustomTemplate: (name: string, scope: 'all' | 'selected') => CustomTemplate | null
  applyCustomTemplate: (templateId: string, mode: 'replace' | 'append') => void
  removeCustomTemplate: (templateId: string) => void
  saveCurrentDesign: (
    name: string,
    asNew?: boolean,
    folderId?: string | null
  ) => Promise<SavedDesign | null>
  quickSaveCurrentDesign: () => Promise<'saved' | 'needs_name' | 'error'>
  importDesignProject: (data: {
    name: string
    panels: FurniturePanel[]
    guides: GuideLine[]
    createdAt?: number
    thumbnail?: string
  }) => Promise<SavedDesign | null>
  loadDesign: (id: string) => Promise<boolean>
  removeSavedDesign: (id: string) => Promise<boolean>
}

function pushPast(
  past: HistorySnapshot[],
  panels: FurniturePanel[],
  guides: GuideLine[]
): HistorySnapshot[] {
  const next = [...past, cloneSnapshot(panels, guides)]
  if (next.length > MAX_HISTORY) {
    return next.slice(next.length - MAX_HISTORY)
  }
  return next
}

export const useDesignStore = create<DesignState>((rawSet, get) => {
  const set: typeof rawSet = (partial, replace) => {
    const resolved =
      typeof partial === 'function'
        ? (partial as (state: DesignState) => Partial<DesignState> | DesignState)(get())
        : partial

    if (
      resolved &&
      typeof resolved === 'object' &&
      ('panels' in resolved || 'guides' in resolved) &&
      !('hasUnsavedChanges' in resolved)
    ) {
      const curr = get()
      const nextPanels =
        'panels' in resolved && resolved.panels !== undefined ? resolved.panels : curr.panels
      const nextGuides =
        'guides' in resolved && resolved.guides !== undefined ? resolved.guides : curr.guides
      const sig =
        'savedSignature' in resolved && typeof resolved.savedSignature === 'string'
          ? resolved.savedSignature
          : curr.savedSignature
      const dirty = computeDesignSignature(nextPanels, nextGuides) !== sig
      const enriched = { ...resolved, hasUnsavedChanges: dirty }
      if (replace) {
        rawSet(enriched as DesignState, true)
      } else {
        rawSet(enriched)
      }
      return
    }

    if (replace) {
      rawSet(resolved as DesignState, true)
    } else {
      rawSet(resolved)
    }
  }

  return {
  panels: [],
  guides: [],
  guidesVisible: true,
  selectedGuideId: null,

  selectedPanelId: null,
  selectedPanelIds: [],
  multiSelectMode: false,
  clipboard: [],

  toolMode: 'select',
  transformMode: 'move',
  tapeMode: 'measure',
  isDraggingTape: false,
  isResizingHandle: false,
  liveResizePreview: null,
  activeReferenceEdge: null,
  draftGuideDistanceCm: 30,
  draftGuideDirection: 1,
  tapeMeasureDraft: null,

  snappingEnabled: true,
  isDraggingGizmo: false,
  snapFeedback: { x: false, y: false, z: false, floor: false, guide: false },

  interfacesOpen: false,
  interfacesHidden: false,
  showDimensions: true,
  dimensionPlacement: {
    heightSide: 'left',
    widthSide: 'front',
    depthSide: 'right',
  },
  showHumanReference: false,
  humanScalePreset: 'adult',
  humanPosition: [-95, 0],
  isDraggingHuman: false,
  isExporting: false,
  exportMode: null,
  renderMode: 'normal',
  exportRequestTick: 0,
  partsSidebarOpen: initialUiPrefs.partsSidebarOpen,
  propsSidebarOpen: initialUiPrefs.propsSidebarOpen,
  focusMode: false,
  preFocusPartsOpen: initialUiPrefs.partsSidebarOpen,
  preFocusPropsOpen: initialUiPrefs.propsSidebarOpen,
  showQuickActionBar: initialUiPrefs.showQuickActionBar,
  showTopShortcutButtons: initialUiPrefs.showTopShortcutButtons,
  contextMenuEnabled: initialUiPrefs.contextMenuEnabled,
  keyboardShortcutsEnabled: initialUiPrefs.keyboardShortcutsEnabled,
  statusToast: null,

  cameraPreset: 'perspective',
  cameraRequestTick: 0,
  cameraFocusTarget: null,
  cameraFocusTick: 0,

  past: [],
  future: [],
  dragSnapshot: null,

  currentDesignId: null,
  currentDesignFolderId: null,
  currentDesignName: 'تصميم جديد',
  savedDesigns: [],
  folders: [],
  foldersLoading: false,
  designsLoading: false,
  designsActionLoading: false,
  designsError: null,
  customTemplates: loadCustomTemplates(),
  lastSavedAt: null,
  lastSaveKind: null,
  autoSaveEnabled: initialUiPrefs.autoSaveEnabled,
  savedSignature: EMPTY_DESIGN_SIGNATURE,
  hasUnsavedChanges: false,

  selectPanel: (id, additive = false) => {
    const { focusMode, partsSidebarOpen } = get()
    if (!id) {
      if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: false })
      set({
        selectedPanelId: null,
        selectedPanelIds: [],
        selectedGuideId: null,
        propsSidebarOpen: false,
      })
      return
    }
    const { multiSelectMode, selectedPanelIds } = get()
    if (additive || multiSelectMode) {
      const exists = selectedPanelIds.includes(id)
      const nextIds = exists
        ? selectedPanelIds.filter((x) => x !== id)
        : [...selectedPanelIds, id]
      const nextPropsOpen = focusMode ? false : nextIds.length > 0
      if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: nextPropsOpen })
      set({
        selectedPanelIds: nextIds,
        selectedPanelId: nextIds[nextIds.length - 1] ?? null,
        selectedGuideId: null,
        propsSidebarOpen: nextPropsOpen,
      })
      return
    }
    const nextPropsOpen = !focusMode
    if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: nextPropsOpen })
    set({
      selectedPanelId: id,
      selectedPanelIds: [id],
      selectedGuideId: null,
      propsSidebarOpen: nextPropsOpen,
    })
  },

  togglePanelSelection: (id) => {
    const { selectedPanelIds, focusMode, partsSidebarOpen } = get()
    const exists = selectedPanelIds.includes(id)
    const nextIds = exists
      ? selectedPanelIds.filter((x) => x !== id)
      : [...selectedPanelIds, id]
    const nextPropsOpen = focusMode ? false : nextIds.length > 0
    if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: nextPropsOpen })
    set({
      selectedPanelIds: nextIds,
      selectedPanelId: nextIds[nextIds.length - 1] ?? null,
      selectedGuideId: null,
      propsSidebarOpen: nextPropsOpen,
    })
  },

  setMultiSelectMode: (enabled) => set({ multiSelectMode: enabled }),

  selectAllByRole: (roles) => {
    const { panels, focusMode, partsSidebarOpen } = get()
    const matching = panels.filter((p) => roles.includes(p.role)).map((p) => p.id)
    const nextPropsOpen = focusMode ? false : matching.length > 0
    if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: nextPropsOpen })
    set({
      selectedPanelIds: matching,
      selectedPanelId: matching[matching.length - 1] ?? null,
      selectedGuideId: null,
      propsSidebarOpen: nextPropsOpen,
    })
  },

  selectAllPanels: () => {
    const { panels, focusMode, partsSidebarOpen, interfacesHidden } = get()
    const targetPanels = interfacesHidden
      ? panels.filter((p) => !isInterfaceRole(p.role))
      : panels
    const allIds = targetPanels.map((p) => p.id)
    if (allIds.length === 0) return

    const nextPropsOpen = focusMode ? false : true
    if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: nextPropsOpen })
    set({
      selectedPanelIds: allIds,
      selectedPanelId: allIds[allIds.length - 1] ?? null,
      selectedGuideId: null,
      toolMode: 'select',
      transformMode: 'move',
      propsSidebarOpen: nextPropsOpen,
      statusToast: `تم تحديد جميع الألواح (${allIds.length})`,
    })
  },

  clearSelection: () => {
    const { focusMode, partsSidebarOpen } = get()
    if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: false })
    set({
      selectedPanelId: null,
      selectedPanelIds: [],
      selectedGuideId: null,
      propsSidebarOpen: false,
    })
  },

  setToolMode: (mode) =>
    set({
      toolMode: mode,
      isDraggingTape: false,
      isResizingHandle: false,
      activeReferenceEdge: null,
      tapeMeasureDraft: null,
      selectedGuideId: null,
      selectedPanelId: mode === 'tape' ? null : get().selectedPanelId,
      selectedPanelIds: mode === 'tape' ? [] : get().selectedPanelIds,
    }),

  setTransformMode: (mode) =>
    set({
      transformMode: mode,
      isResizingHandle: false,
      toolMode: 'select',
      tapeMeasureDraft: null,
      statusToast:
        mode === 'resize'
          ? 'وضع تمديد المقاس: اسحب أطراف اللوح لتغيير مقاسه'
          : 'وضع التحريك (M)',
    }),

  setTapeMode: (mode) =>
    set({
      tapeMode: mode,
      activeReferenceEdge: null,
      tapeMeasureDraft: null,
      isDraggingTape: false,
    }),

  setIsDraggingTape: (dragging) => set({ isDraggingTape: dragging }),

  toggleGuidesVisible: () =>
    set((state) => ({
      guidesVisible: !state.guidesVisible,
      selectedGuideId: state.guidesVisible ? null : state.selectedGuideId,
    })),

  selectGuide: (id) =>
    set({
      selectedGuideId: id,
      selectedPanelId: id ? null : get().selectedPanelId,
      selectedPanelIds: id ? [] : get().selectedPanelIds,
      activeReferenceEdge: null,
      tapeMeasureDraft: null,
    }),

  setActiveReferenceEdge: (edge) =>
    set({
      activeReferenceEdge: edge,
      draftGuideDirection: edge ? edge.defaultDirection : 1,
      draftGuideDistanceCm: edge ? 30 : get().draftGuideDistanceCm,
      selectedGuideId: null,
    }),

  setDraftGuideParams: (distanceCm, direction) =>
    set({
      draftGuideDistanceCm: Math.max(0, roundTo(distanceCm, 2)),
      draftGuideDirection: direction,
    }),

  commitDraftGuide: () => {
    const { activeReferenceEdge, draftGuideDistanceCm, draftGuideDirection } = get()
    if (!activeReferenceEdge) return
    get().addGuideFromEdge(activeReferenceEdge, draftGuideDistanceCm, draftGuideDirection)
    set({ activeReferenceEdge: null })
  },

  setTapeMeasureDraft: (draft) => set({ tapeMeasureDraft: draft }),

  addPointGuide: (start, end, lockedAxis = null, unitDir) => {
    const { panels, guides, past, currentDesignName, currentDesignId } = get()
    const newGuide = buildPointGuideGeometry({
      id: createId('guide'),
      start,
      end,
      lockedAxis,
      unitDir,
    })
    if (newGuide.distanceCm < 0.05) return

    const nextGuides = [...guides, newGuide]
    saveAutosave(panels, nextGuides, currentDesignName, currentDesignId)

    set({
      guides: nextGuides,
      guidesVisible: true,
      selectedGuideId: newGuide.id,
      tapeMeasureDraft: null,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast: `تم تثبيت علام بطول ${newGuide.distanceCm} سم`,
    })
  },

  commitTapeDraftDistance: (distanceCm) => {
    const draft = get().tapeMeasureDraft
    if (!draft) return
    const safe = Math.max(0.1, roundTo(distanceCm, 2))
    const dir = draft.unitDir
    const nextEnd: Vec3 = [
      roundTo(draft.start[0] + dir[0] * safe, 2),
      roundTo(draft.start[1] + dir[1] * safe, 2),
      roundTo(draft.start[2] + dir[2] * safe, 2),
    ]
    get().addPointGuide(draft.start, nextEnd, draft.lockedAxis, dir)
  },

  addGuideFromEdge: (edge, distanceCm, direction) => {
    const { panels, guides, past, currentDesignName, currentDesignId } = get()
    const newGuide = buildGuideLineGeometry({
      id: createId('guide'),
      panelId: edge.panelId,
      panelName: edge.panelName,
      edgeLabel: edge.edgeLabel,
      lineAxis: edge.lineAxis,
      offsetAxis: edge.offsetAxis,
      normalAxis: edge.normalAxis,
      surfaceCoord: edge.surfaceCoord,
      surfaceSign: edge.surfaceSign,
      referenceEdgeCoord: edge.referenceEdgeCoord,
      direction,
      distanceCm,
      spanMin: edge.spanMin,
      spanMax: edge.spanMax,
    })

    const nextGuides = [...guides, newGuide]
    saveAutosave(panels, nextGuides, currentDesignName, currentDesignId)

    set({
      guides: nextGuides,
      guidesVisible: true,
      selectedGuideId: newGuide.id,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast: `تم تثبيت علام على بُعد ${newGuide.distanceCm} سم`,
    })
  },

  updateGuideDistance: (id, distanceCm) => {
    const { panels, guides, past, currentDesignName, currentDesignId } = get()
    const target = guides.find((g) => g.id === id)
    if (!target) return

    const safe = Math.max(0, roundTo(distanceCm, 2))
    if (target.distanceCm === safe) return

    const nextGuides = guides.map((g) => {
      if (g.id !== id) return g
      if (g.kind === 'point') {
        return updatePointGuideDistance(g, safe)
      }
      return buildGuideLineGeometry({ ...g, distanceCm: safe })
    })
    saveAutosave(panels, nextGuides, currentDesignName, currentDesignId)

    set({
      guides: nextGuides,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  flipGuideDirection: (id) => {
    const { panels, guides, past, currentDesignName, currentDesignId } = get()
    const target = guides.find((g) => g.id === id)
    if (!target) return

    const nextGuides = guides.map((g) => {
      if (g.id !== id) return g
      if (g.kind === 'point') {
        const start = g.measureStart ?? g.spanStart
        const prevDir = g.unitDir ?? [1, 0, 0]
        const flippedDir: Vec3 = [-prevDir[0], -prevDir[1], -prevDir[2]]
        const nextEnd: Vec3 = [
          roundTo(start[0] + flippedDir[0] * g.distanceCm, 2),
          roundTo(start[1] + flippedDir[1] * g.distanceCm, 2),
          roundTo(start[2] + flippedDir[2] * g.distanceCm, 2),
        ]
        return buildPointGuideGeometry({
          id: g.id,
          start,
          end: nextEnd,
          unitDir: flippedDir,
          lockedAxis: g.lockedAxis ?? null,
        })
      }
      const nextDir: 1 | -1 = g.direction === 1 ? -1 : 1
      return buildGuideLineGeometry({ ...g, direction: nextDir })
    })
    saveAutosave(panels, nextGuides, currentDesignName, currentDesignId)

    set({
      guides: nextGuides,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  deleteGuide: (id) => {
    const { panels, guides, past, selectedGuideId, currentDesignName, currentDesignId } = get()
    if (!guides.some((g) => g.id === id)) return

    const nextGuides = guides.filter((g) => g.id !== id)
    saveAutosave(panels, nextGuides, currentDesignName, currentDesignId)

    set({
      guides: nextGuides,
      selectedGuideId: selectedGuideId === id ? null : selectedGuideId,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  clearAllGuides: () => {
    const { panels, guides, past, currentDesignName, currentDesignId } = get()
    if (guides.length === 0) return

    saveAutosave(panels, [], currentDesignName, currentDesignId)
    set({
      guides: [],
      selectedGuideId: null,
      activeReferenceEdge: null,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast: 'تم مسح جميع العلامات',
    })
  },

  setSnappingEnabled: (enabled) => set({ snappingEnabled: enabled }),

  setCameraPreset: (preset) =>
    set((state) => ({
      cameraPreset: preset,
      cameraRequestTick: state.cameraRequestTick + 1,
    })),

  toggleInterfacesOpen: () =>
    set((state) => ({ interfacesOpen: !state.interfacesOpen })),

  toggleInterfacesHidden: () =>
    set((state) => ({ interfacesHidden: !state.interfacesHidden })),

  toggleShowDimensions: () =>
    set((state) => ({ showDimensions: !state.showDimensions })),

  setDimensionPlacement: (patch) =>
    set((state) => ({
      dimensionPlacement: { ...state.dimensionPlacement, ...patch },
    })),

  toggleHumanReference: () =>
    set((state) => ({ showHumanReference: !state.showHumanReference })),

  setHumanScalePreset: (preset) => set({ humanScalePreset: preset }),

  setHumanPosition: (x, z) => set({ humanPosition: [x, z] }),

  setIsDraggingHuman: (dragging) => set({ isDraggingHuman: dragging }),

  triggerExportImage: (mode) =>
    set((state) => ({
      isExporting: true,
      exportMode: mode,
      renderMode: mode === 'sketch' ? 'sketch' : 'normal',
      exportRequestTick: state.exportRequestTick + 1,
    })),

  finishExportImage: (success, customMessage) =>
    set({
      isExporting: false,
      exportMode: null,
      renderMode: 'normal',
      statusToast: success
        ? (customMessage ?? 'تم حفظ الصورة بنجاح')
        : 'تعذر تصدير الصورة',
    }),

  setPartsSidebarOpen: (open) => {
    const { propsSidebarOpen } = get()
    saveUiPreferences({ partsSidebarOpen: open, propsSidebarOpen })
    set({ partsSidebarOpen: open, focusMode: open || propsSidebarOpen ? false : get().focusMode })
  },

  setPropsSidebarOpen: (open) => {
    const { partsSidebarOpen } = get()
    saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: open })
    set({ propsSidebarOpen: open, focusMode: partsSidebarOpen || open ? false : get().focusMode })
  },

  togglePartsSidebar: () => {
    const next = !get().partsSidebarOpen
    const { propsSidebarOpen } = get()
    saveUiPreferences({ partsSidebarOpen: next, propsSidebarOpen })
    set({ partsSidebarOpen: next, focusMode: false })
  },

  togglePropsSidebar: () => {
    const next = !get().propsSidebarOpen
    const { partsSidebarOpen } = get()
    saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: next })
    set({ propsSidebarOpen: next, focusMode: false })
  },

  toggleFocusMode: () => {
    const {
      focusMode,
      partsSidebarOpen,
      propsSidebarOpen,
      preFocusPartsOpen,
      preFocusPropsOpen,
      selectedPanelIds,
    } = get()
    if (!focusMode) {
      set({
        focusMode: true,
        preFocusPartsOpen: partsSidebarOpen,
        preFocusPropsOpen: propsSidebarOpen,
        partsSidebarOpen: false,
        propsSidebarOpen: false,
      })
    } else {
      const nextProps = preFocusPropsOpen || selectedPanelIds.length > 0
      saveUiPreferences({
        partsSidebarOpen: preFocusPartsOpen,
        propsSidebarOpen: nextProps,
      })
      set({
        focusMode: false,
        partsSidebarOpen: preFocusPartsOpen,
        propsSidebarOpen: nextProps,
      })
    }
  },

  clearStatusToast: () => set({ statusToast: null }),

  addPresetPanel: (role, options) => {
    const preset =
      (options?.presetId
        ? ALL_PRESETS.find((p) => p.id === options.presetId)
        : undefined) ?? ALL_PRESETS.find((p) => p.role === role)
    if (!preset) return

    const { panels, guides, past } = get()
    const countOfRole = panels.filter((p) => p.role === role).length

    const dims: PanelDimensions = {
      width: clampDim(options?.dimensions?.width ?? preset.dimensions.width),
      height: clampDim(options?.dimensions?.height ?? preset.dimensions.height),
      depth: clampDim(options?.dimensions?.depth ?? preset.dimensions.depth),
    }
    const quantity = Math.min(20, Math.max(1, Math.round(options?.quantity ?? 1)))

    const [, hy] = getWorldHalfExtents(dims, [0, 0, 0])

    let basePosition: Vec3
    if (preset.defaultPosition) {
      const shiftX = role === 'hinged_door' && countOfRole % 2 === 1 ? -25 : 0
      const shiftY = role === 'drawer' ? countOfRole * (dims.height + 1) : 0
      const shiftXSliding = role === 'sliding_door' && countOfRole % 2 === 1 ? 24 : 0
      basePosition = [
        roundTo(preset.defaultPosition[0] + shiftX + shiftXSliding, 2),
        roundTo(Math.max(hy, preset.defaultPosition[1] + shiftY), 2),
        preset.defaultPosition[2],
      ]
    } else {
      const offsetStep = (panels.length % 4) * 8
      const baseZ = role === 'back' ? -25 : offsetStep
      const baseY = role === 'horizontal' && panels.length === 0 ? Math.max(hy, 40) : hy
      basePosition = [offsetStep, roundTo(baseY, 2), baseZ]
    }

    const createdPanels: FurniturePanel[] = []
    for (let i = 0; i < quantity; i += 1) {
      let pos: Vec3 = [...basePosition]
      if (i > 0) {
        if (role === 'shelf') {
          pos = [basePosition[0], roundTo(basePosition[1] + i * (dims.height + 18), 2), basePosition[2]]
        } else if (role === 'drawer') {
          pos = [basePosition[0], roundTo(basePosition[1] + i * (dims.height + 1), 2), basePosition[2]]
        } else if (preset.thicknessAxis === 'x') {
          pos = [
            roundTo(basePosition[0] + i * Math.max(dims.width + 12, 16), 2),
            basePosition[1],
            basePosition[2],
          ]
        } else if (preset.thicknessAxis === 'y') {
          pos = [
            basePosition[0],
            basePosition[1],
            roundTo(basePosition[2] + i * Math.min(Math.max(dims.depth + 8, 14), 45), 2),
          ]
        } else {
          pos = [
            roundTo(basePosition[0] + i * Math.max(dims.width + 4, 24), 2),
            basePosition[1],
            basePosition[2],
          ]
        }
      }

      createdPanels.push({
        id: createId('panel'),
        name: `${preset.shortLabel} ${countOfRole + i + 1}`,
        role: preset.role,
        category: preset.category,
        dimensions: { ...dims },
        position: pos,
        rotation: [0, 0, 0],
        thicknessAxis: preset.thicknessAxis,
        materialId: preset.defaultMaterial,
        edgeBanding: getDefaultEdgeBanding(preset.role),
        ...(preset.clearanceCm !== undefined ? { clearanceCm: preset.clearanceCm } : {}),
        ...(preset.hasHandle !== undefined ? { hasHandle: preset.hasHandle } : {}),
        ...(preset.hingeSide !== undefined ? { hingeSide: preset.hingeSide } : {}),
        ...((options?.hasMirror ?? preset.hasMirror) !== undefined
          ? { hasMirror: options?.hasMirror ?? preset.hasMirror }
          : {}),
        ...(preset.metalColor !== undefined ? { metalColor: preset.metalColor } : {}),
      })
    }

    const createdIds = createdPanels.map((p) => p.id)
    const nextPanels = [...panels, ...createdPanels]
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      toolMode: 'select',
      selectedPanelId: createdIds[createdIds.length - 1] ?? null,
      selectedPanelIds: createdIds,
      selectedGuideId: null,
      propsSidebarOpen: !get().focusMode,
      interfacesHidden: preset.category === 'front' ? false : get().interfacesHidden,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast:
        quantity === 1
          ? `تم إضافة ${createdPanels[0].name}`
          : `تم إضافة ${quantity} × ${preset.shortLabel}`,
    })
  },

  duplicatePanel: (id) => {
    const { panels, guides, past } = get()
    const source = panels.find((p) => p.id === id)
    if (!source) return

    const [hx] = getWorldHalfExtents(source.dimensions, source.rotation)
    const offset = Math.max(hx * 2 + 2, 10)

    const copy: FurniturePanel = {
      ...deepClone(source),
      id: createId('panel'),
      name: `${source.name} (نسخة)`,
      position: [roundTo(source.position[0] + offset, 2), source.position[1], source.position[2]],
    }

    const nextPanels = [...panels, copy]
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      selectedPanelId: copy.id,
      selectedPanelIds: [copy.id],
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  deletePanel: (id) => {
    const { panels, guides, past, selectedPanelIds } = get()
    if (!panels.some((p) => p.id === id)) return

    const nextPanels = panels.filter((p) => p.id !== id)
    const nextSelectedIds = selectedPanelIds.filter((x) => x !== id)
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      selectedPanelIds: nextSelectedIds,
      selectedPanelId: nextSelectedIds[nextSelectedIds.length - 1] ?? null,
      propsSidebarOpen: nextSelectedIds.length > 0 && !get().focusMode,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  deleteSelectedPanels: () => {
    const { panels, guides, past, selectedPanelIds, focusMode, partsSidebarOpen } = get()
    if (selectedPanelIds.length === 0) return

    const nextPanels = panels.filter((p) => !selectedPanelIds.includes(p.id))
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)
    if (!focusMode) saveUiPreferences({ partsSidebarOpen, propsSidebarOpen: false })

    set({
      panels: nextPanels,
      selectedPanelIds: [],
      selectedPanelId: null,
      propsSidebarOpen: false,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  copySelected: () => {
    const { panels, selectedPanelIds } = get()
    if (selectedPanelIds.length === 0) return
    const selected = panels.filter((p) => selectedPanelIds.includes(p.id))
    if (selected.length === 0) return

    set({
      clipboard: deepClone(selected),
      statusToast:
        selected.length === 1
          ? `تم نسخ: ${selected[0].name}`
          : `تم نسخ ${selected.length} عناصر إلى الحافظة`,
    })
  },

  cutSelected: () => {
    const { panels, guides, past, selectedPanelIds } = get()
    if (selectedPanelIds.length === 0) return
    const selected = panels.filter((p) => selectedPanelIds.includes(p.id))
    if (selected.length === 0) return

    const nextPanels = panels.filter((p) => !selectedPanelIds.includes(p.id))
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      clipboard: deepClone(selected),
      panels: nextPanels,
      selectedPanelIds: [],
      selectedPanelId: null,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast:
        selected.length === 1
          ? `تم قص: ${selected[0].name}`
          : `تم قص ${selected.length} عناصر إلى الحافظة`,
    })
  },

  pasteClipboard: () => {
    const { clipboard, panels, guides, past } = get()
    if (clipboard.length === 0) return

    const pasted: FurniturePanel[] = clipboard.map((item) => ({
      ...deepClone(item),
      id: createId('panel'),
      name: item.name.endsWith('(نسخة)') ? item.name : `${item.name} (نسخة)`,
      position: [roundTo(item.position[0] + 5, 2), item.position[1], item.position[2]],
    }))

    const pastedIds = pasted.map((p) => p.id)
    const nextPanels = [...panels, ...pasted]
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      clipboard: deepClone(pasted),
      toolMode: 'select',
      selectedPanelIds: pastedIds,
      selectedPanelId: pastedIds[pastedIds.length - 1] ?? null,
      selectedGuideId: null,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast:
        pasted.length === 1
          ? `تم لصق: ${pasted[0].name}`
          : `تم لصق ${pasted.length} عناصر`,
    })
  },

  duplicateSelected: () => {
    const { panels, guides, past, selectedPanelIds } = get()
    if (selectedPanelIds.length === 0) return
    const selected = panels.filter((p) => selectedPanelIds.includes(p.id))
    if (selected.length === 0) return

    const copies: FurniturePanel[] = selected.map((item) => ({
      ...deepClone(item),
      id: createId('panel'),
      name: item.name.endsWith('(نسخة)') ? item.name : `${item.name} (نسخة)`,
      position: [roundTo(item.position[0] + 5, 2), item.position[1], item.position[2]],
    }))

    const copyIds = copies.map((c) => c.id)
    const nextPanels = [...panels, ...copies]
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      selectedPanelIds: copyIds,
      selectedPanelId: copyIds[copyIds.length - 1] ?? null,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  deleteSelected: () => {
    get().deleteSelectedPanels()
  },

  nudgeSelectedPanels: (dx, dy, dz) => {
    const { panels, guides, past, selectedPanelIds } = get()
    if (selectedPanelIds.length === 0) return
    if (dx === 0 && dy === 0 && dz === 0) return

    const selectedSet = new Set(selectedPanelIds)
    let changed = false

    const nextPanels = panels.map((p) => {
      if (!selectedSet.has(p.id)) return p
      const nextX = Math.round((p.position[0] + dx) * 100) / 100
      const nextYRaw = Math.round((p.position[1] + dy) * 100) / 100
      const nextZ = Math.round((p.position[2] + dz) * 100) / 100

      const [, hy] = getWorldHalfExtents(p.dimensions, p.rotation)
      const minCenterY = Math.round(hy * 100) / 100
      const nextY = nextYRaw < minCenterY ? minCenterY : nextYRaw

      if (nextX === p.position[0] && nextY === p.position[1] && nextZ === p.position[2]) {
        return p
      }
      changed = true
      return {
        ...p,
        position: [nextX, nextY, nextZ] as Vec3,
      }
    })

    if (!changed) return

    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)
    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  updatePanelDimension: (id, key, value) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const clamped =
      target.role === 'tv_short_legs' && key === 'height'
        ? roundTo(Math.min(15, Math.max(2, Number.isFinite(value) ? value : 5)), 2)
        : clampDim(value)
    if (target.dimensions[key] === clamped) return

    const nextPanels = panels.map((p) => {
      if (p.id !== id) return p
      const updated: FurniturePanel = {
        ...p,
        dimensions: {
          ...p.dimensions,
          [key]: clamped,
        },
      }
      updated.position = clampPanelAboveFloor(updated)
      return updated
    })

    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)
    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelThickness: (id, thicknessCm) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const axisToDimKey: Record<Axis, keyof PanelDimensions> = {
      x: 'width',
      y: 'height',
      z: 'depth',
    }
    const dimKey = axisToDimKey[target.thicknessAxis]
    const nextThickness = clampDim(thicknessCm)
    if (target.dimensions[dimKey] === nextThickness) return

    const nextPanels = panels.map((p) => {
      if (p.id !== id) return p
      const updated: FurniturePanel = {
        ...p,
        dimensions: {
          ...p.dimensions,
          [dimKey]: nextThickness,
        },
      }
      updated.position = clampPanelAboveFloor(updated)
      return updated
    })

    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)
    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelClearance: (id, clearanceCm) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const clamped = clampClearance(clearanceCm)
    if ((target.clearanceCm ?? 0.2) === clamped) return

    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, clearanceCm: clamped } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelHasHandle: (id, hasHandle) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) => {
      if (p.id !== id) return p
      const current = getEffectivePanelHandle(p)
      const fallbackType = p.role === 'sliding_door' ? 'recessed' : 'bar'
      const nextHandle: PanelHandleConfig = {
        ...current,
        type: hasHandle ? (current.type === 'none' ? fallbackType : current.type) : 'none',
      }
      return { ...p, hasHandle, handle: nextHandle }
    })
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelHandle: (id, patch) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) => {
      if (p.id !== id) return p
      const current = getEffectivePanelHandle(p)
      const nextHandle: PanelHandleConfig = {
        ...current,
        ...patch,
      }
      return {
        ...p,
        handle: nextHandle,
        hasHandle: nextHandle.type !== 'none',
      }
    })
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  applyHandleToAllFronts: (sourceId) => {
    const { panels, guides, past } = get()
    const source = panels.find((p) => p.id === sourceId)
    if (!source) return

    const sourceHandle = getEffectivePanelHandle(source)
    let updatedCount = 0

    const nextPanels = panels.map((p) => {
      if (!isInterfaceRole(p.role)) return p
      updatedCount += 1

      if (sourceHandle.type === 'none') {
        return {
          ...p,
          hasHandle: false,
          handle: { ...sourceHandle, type: 'none' as const },
        }
      }

      if (p.role === 'drawer') {
        return {
          ...p,
          hasHandle: true,
          handle: {
            ...sourceHandle,
            position: sourceHandle.position === 'top' ? ('top' as const) : ('center' as const),
            orientation: 'horizontal' as const,
          },
        }
      }

      const doorPosition =
        sourceHandle.position === 'top' ||
        sourceHandle.position === 'bottom' ||
        sourceHandle.position === 'center'
          ? sourceHandle.position
          : p.hingeSide === 'left'
            ? ('right' as const)
            : ('left' as const)

      return {
        ...p,
        hasHandle: true,
        handle: {
          ...sourceHandle,
          position: doorPosition,
        },
      }
    })

    if (updatedCount === 0) return

    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)
    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast: 'تم تطبيق المقبض على كل الضلف والأدراج',
    })
  },

  setPanelHingeSide: (id, side) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, hingeSide: side } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelHasMirror: (id, hasMirror) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, hasMirror } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast: hasMirror ? 'تم تفعيل المرايا على الضلفة' : 'تم إلغاء المرايا من الضلفة',
    })
  },

  togglePanelEdgeBanding: (id, side) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const current = getEffectiveEdgeBanding(target)
    const nextEdgeBanding: EdgeBanding = {
      ...current,
      [side]: !current[side],
    }

    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, edgeBanding: nextEdgeBanding } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelEdgeBanding: (id, edgeBanding) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, edgeBanding } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelCornerRadius: (id, cornerRadius) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const clamped = clampCornerRadius(cornerRadius, target.dimensions, target.thicknessAxis)
    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, cornerRadius: clamped } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelCornerCutout: (id, cornerCutout) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const clamped = cornerCutout
      ? clampCornerCutout(cornerCutout, target.dimensions, target.thicknessAxis)
      : null
    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, cornerCutout: clamped } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  addPanelCutout: (id) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const newCutout: PanelCutout = {
      id: createId('cutout'),
      shape: 'circle',
      x: 0,
      y: 0,
      width: 6,
      height: 6,
      diameter: 6,
    }

    const nextPanels = panels.map((p) =>
      p.id === id ? { ...p, cutouts: [...(p.cutouts ?? []), newCutout] } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  updatePanelCutout: (id, cutoutId, patch) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) => {
      if (p.id !== id) return p
      const nextCutouts = (p.cutouts ?? []).map((c) =>
        c.id === cutoutId ? { ...c, ...patch } : c
      )
      return { ...p, cutouts: nextCutouts }
    })
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  removePanelCutout: (id, cutoutId) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) =>
      p.id === id
        ? { ...p, cutouts: (p.cutouts ?? []).filter((c) => c.id !== cutoutId) }
        : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  rotatePanel90: (id, axis) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target) return

    const nextPanels = panels.map((p) => {
      if (p.id !== id) return p
      const nextRotation = rotateEulerWorld90(p.rotation, axis)
      const updated: FurniturePanel = {
        ...p,
        rotation: nextRotation,
      }
      updated.position = clampPanelAboveFloor(updated)
      return updated
    })

    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)
    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelMaterial: (id, materialId) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target || target.materialId === materialId) return

    const nextPanels = panels.map((p) => (p.id === id ? { ...p, materialId } : p))
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  updateSelectedPanelsMaterial: (materialId) => {
    const { panels, guides, past, selectedPanelIds } = get()
    if (selectedPanelIds.length === 0) return

    const selectedSet = new Set(selectedPanelIds)
    const hasAnyChange = panels.some(
      (p) => selectedSet.has(p.id) && p.materialId !== materialId
    )
    if (!hasAnyChange) return

    const nextPanels = panels.map((p) =>
      selectedSet.has(p.id) ? { ...p, materialId } : p
    )
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  setPanelMetalColor: (id, metalColor) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target || target.metalColor === metalColor) return

    const nextPanels = panels.map((p) => (p.id === id ? { ...p, metalColor } : p))
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  renamePanel: (id, name) => {
    const { panels, guides, past } = get()
    const target = panels.find((p) => p.id === id)
    if (!target || target.name === name) return

    const nextPanels = panels.map((p) => (p.id === id ? { ...p, name } : p))
    saveAutosave(nextPanels, guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: nextPanels,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  autoDistributeSelected: (axisOverride) => {
    const { panels, guides, selectedPanelIds, past } = get()
    const result = computeAutoDistribution(panels, selectedPanelIds, axisOverride)

    if (!result.applied) {
      set({ statusToast: result.message })
      return
    }

    saveAutosave(result.panels, guides, get().currentDesignName, get().currentDesignId)
    set({
      panels: result.panels,
      past: pushPast(past, panels, guides),
      future: [],
      statusToast: result.message,
    })
  },

  beginTransformDrag: () => {
    const { panels, guides } = get()
    set({
      isDraggingGizmo: true,
      dragSnapshot: cloneSnapshot(panels, guides),
      snapFeedback: { x: false, y: false, z: false, floor: false, guide: false },
    })
  },

  setSnapFeedback: (feedback) => {
    const prev = get().snapFeedback
    if (
      prev.x === feedback.x &&
      prev.y === feedback.y &&
      prev.z === feedback.z &&
      prev.floor === feedback.floor &&
      Boolean(prev.guide) === Boolean(feedback.guide)
    ) {
      return
    }
    set({ snapFeedback: feedback })
  },

  endTransformDrag: (finalMoves) => {
    const { dragSnapshot, panels, guides, past, currentDesignName, currentDesignId } = get()
    const movesList = !finalMoves
      ? []
      : Array.isArray(finalMoves)
        ? finalMoves
        : [finalMoves]
    const moveMap = new Map<string, Vec3>(movesList.map((m) => [m.id, m.position]))

    const nextPanels =
      moveMap.size > 0
        ? panels.map((p) => {
            const nextPos = moveMap.get(p.id)
            return nextPos ? { ...p, position: nextPos } : p
          })
        : panels

    const changed =
      dragSnapshot !== null &&
      JSON.stringify(dragSnapshot.panels) !== JSON.stringify(nextPanels)

    if (changed) {
      saveAutosave(nextPanels, guides, currentDesignName, currentDesignId)
    }

    set({
      panels: nextPanels,
      isDraggingGizmo: false,
      dragSnapshot: null,
      snapFeedback: { x: false, y: false, z: false, floor: false, guide: false },
      past: changed && dragSnapshot ? pushPast(past, dragSnapshot.panels, dragSnapshot.guides) : past,
      future: changed ? [] : get().future,
    })
  },

  beginResizeDrag: () => {
    const { panels, guides } = get()
    set({
      isResizingHandle: true,
      liveResizePreview: null,
      dragSnapshot: cloneSnapshot(panels, guides),
      snapFeedback: { x: false, y: false, z: false, floor: false, guide: false },
    })
  },

  setLiveResizePreview: (preview) => set({ liveResizePreview: preview }),

  endResizeDrag: (finalResize) => {
    const { dragSnapshot, panels, guides, past, currentDesignName, currentDesignId } = get()
    const cleanFeedback: SnapFeedback = { x: false, y: false, z: false, floor: false, guide: false }

    if (!finalResize) {
      set({
        isResizingHandle: false,
        liveResizePreview: null,
        dragSnapshot: null,
        snapFeedback: cleanFeedback,
      })
      return
    }

    const prevPanel = panels.find((p) => p.id === finalResize.id)
    if (!prevPanel) {
      set({
        isResizingHandle: false,
        liveResizePreview: null,
        dragSnapshot: null,
        snapFeedback: cleanFeedback,
      })
      return
    }

    const changed =
      Math.abs(prevPanel.dimensions.width - finalResize.dimensions.width) > 0.001 ||
      Math.abs(prevPanel.dimensions.height - finalResize.dimensions.height) > 0.001 ||
      Math.abs(prevPanel.dimensions.depth - finalResize.dimensions.depth) > 0.001 ||
      Math.abs(prevPanel.position[0] - finalResize.position[0]) > 0.001 ||
      Math.abs(prevPanel.position[1] - finalResize.position[1]) > 0.001 ||
      Math.abs(prevPanel.position[2] - finalResize.position[2]) > 0.001

    if (!changed) {
      set({
        isResizingHandle: false,
        liveResizePreview: null,
        dragSnapshot: null,
        snapFeedback: cleanFeedback,
      })
      return
    }

    const nextPanels = panels.map((p) =>
      p.id === finalResize.id
        ? {
            ...p,
            dimensions: { ...finalResize.dimensions },
            position: [...finalResize.position] as Vec3,
          }
        : p
    )
    saveAutosave(nextPanels, guides, currentDesignName, currentDesignId)

    set({
      panels: nextPanels,
      isResizingHandle: false,
      liveResizePreview: null,
      dragSnapshot: null,
      snapFeedback: cleanFeedback,
      past: dragSnapshot ? pushPast(past, dragSnapshot.panels, dragSnapshot.guides) : past,
      future: [],
    })
  },

  undo: () => {
    const { past, panels, guides, future, selectedPanelIds, selectedGuideId } = get()
    if (past.length === 0) return

    const previous = past[past.length - 1]
    const nextPast = past.slice(0, past.length - 1)
    const nextFuture = [cloneSnapshot(panels, guides), ...future].slice(0, MAX_HISTORY)
    const nextSelectedIds = selectedPanelIds.filter((id) =>
      previous.panels.some((p) => p.id === id)
    )
    const guideStillExists = previous.guides.some((g) => g.id === selectedGuideId)

    saveAutosave(previous.panels, previous.guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: deepClone(previous.panels),
      guides: deepClone(previous.guides),
      past: nextPast,
      future: nextFuture,
      selectedPanelIds: nextSelectedIds,
      selectedPanelId: nextSelectedIds[nextSelectedIds.length - 1] ?? null,
      selectedGuideId: guideStillExists ? selectedGuideId : null,
    })
  },

  redo: () => {
    const { past, panels, guides, future, selectedPanelIds, selectedGuideId } = get()
    if (future.length === 0) return

    const next = future[0]
    const nextFuture = future.slice(1)
    const nextPast = pushPast(past, panels, guides)
    const nextSelectedIds = selectedPanelIds.filter((id) =>
      next.panels.some((p) => p.id === id)
    )
    const guideStillExists = next.guides.some((g) => g.id === selectedGuideId)

    saveAutosave(next.panels, next.guides, get().currentDesignName, get().currentDesignId)

    set({
      panels: deepClone(next.panels),
      guides: deepClone(next.guides),
      past: nextPast,
      future: nextFuture,
      selectedPanelIds: nextSelectedIds,
      selectedPanelId: nextSelectedIds[nextSelectedIds.length - 1] ?? null,
      selectedGuideId: guideStillExists ? selectedGuideId : null,
    })
  },

  toggleAutoSave: () => {
    const next = !get().autoSaveEnabled
    saveUiPreferences({ autoSaveEnabled: next })
    set({
      autoSaveEnabled: next,
      statusToast: next ? 'تم تفعيل الحفظ التلقائي كل 5 دقائق' : 'تم إيقاف الحفظ التلقائي',
    })
  },

  toggleShortcutPreference: (key) => {
    const next = !get()[key]
    saveUiPreferences({ [key]: next })
    set({ [key]: next } as Partial<DesignState>)
  },

  setAllShortcutPreferences: (enabled) => {
    const patch = {
      showQuickActionBar: enabled,
      showTopShortcutButtons: enabled,
      contextMenuEnabled: enabled,
      keyboardShortcutsEnabled: enabled,
    }
    saveUiPreferences(patch)
    set(patch)
  },

  clearDesignsError: () => set({ designsError: null }),

  refreshSavedDesigns: async () => {
    set({ designsLoading: true, designsError: null })
    try {
      const list = await fetchDesignsFromServer()
      set({ savedDesigns: list, designsLoading: false })
      return list
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'تعذر الاتصال بالسيرفر لجلب التصاميم.'
      set({ designsLoading: false, designsError: message })
      return get().savedDesigns
    }
  },

  handleWorkspaceChanged: async () => {
    const { currentDesignId, hasUnsavedChanges } = get()
    if (currentDesignId !== null && !hasUnsavedChanges) {
      get().newEmptyDesign()
    } else if (currentDesignId !== null) {
      set({ currentDesignId: null, currentDesignFolderId: null, lastSavedAt: null })
    } else {
      set({ currentDesignFolderId: null })
    }
    await Promise.all([get().refreshFolders(), get().refreshSavedDesigns()])
  },

  refreshFolders: async () => {
    set({ foldersLoading: true })
    try {
      const list = await fetchFoldersFromServer()
      set({ folders: list, foldersLoading: false })
      return list
    } catch {
      set({ foldersLoading: false })
      return get().folders
    }
  },

  createFolder: async (name) => {
    set({ foldersLoading: true, designsError: null })
    try {
      const { folder, folders } = await createFolderOnServer(name)
      set({
        folders,
        foldersLoading: false,
        statusToast: folder ? `تم إنشاء مجلد: ${folder.name}` : 'تم إنشاء المجلد',
      })
      return folder
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر إنشاء المجلد.'
      set({ foldersLoading: false, designsError: message, statusToast: message })
      return null
    }
  },

  renameFolder: async (id, name) => {
    set({ foldersLoading: true, designsError: null })
    try {
      const { folders } = await renameFolderOnServer(id, name)
      set({
        folders,
        foldersLoading: false,
        statusToast: 'تم تعديل اسم المجلد',
      })
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تعديل اسم المجلد.'
      set({ foldersLoading: false, designsError: message, statusToast: message })
      return false
    }
  },

  deleteFolder: async (id) => {
    set({ foldersLoading: true, designsError: null })
    try {
      const folders = await deleteFolderOnServer(id)
      set((state) => ({
        folders,
        foldersLoading: false,
        currentDesignFolderId: state.currentDesignFolderId === id ? null : state.currentDesignFolderId,
        savedDesigns: state.savedDesigns.map((d) =>
          d.folderId === id ? { ...d, folderId: null } : d
        ),
        statusToast: 'تم حذف المجلد ونقل تصاميمه إلى "بدون مجلد"',
      }))
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر حذف المجلد.'
      set({ foldersLoading: false, designsError: message, statusToast: message })
      return false
    }
  },

  moveDesignToFolder: async (designId, folderId) => {
    set({ designsActionLoading: true, designsError: null })
    try {
      const savedFolderId = await moveDesignToFolderOnServer(designId, folderId)
      set((state) => ({
        designsActionLoading: false,
        currentDesignFolderId:
          state.currentDesignId === designId ? savedFolderId : state.currentDesignFolderId,
        savedDesigns: state.savedDesigns.map((d) =>
          d.id === designId ? { ...d, folderId: savedFolderId } : d
        ),
        statusToast: savedFolderId ? 'تم نقل التصميم إلى المجلد' : 'تم نقل التصميم إلى بدون مجلد',
      }))
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر نقل التصميم.'
      set({ designsActionLoading: false, designsError: message, statusToast: message })
      return false
    }
  },

  setCurrentDesignFolderId: (folderId) => set({ currentDesignFolderId: folderId }),

  refreshCustomTemplates: async () => {
    const serverTemplates = await fetchCustomTemplatesFromServer()
    if (serverTemplates) {
      set({ customTemplates: serverTemplates })
    }
  },

  performAutoSave: async () => {
    const {
      autoSaveEnabled,
      panels,
      guides,
      hasUnsavedChanges,
      currentDesignId,
      currentDesignName,
    } = get()

    if (!autoSaveEnabled || panels.length === 0 || !hasUnsavedChanges) {
      return false
    }

    const thumbnail = captureSceneThumbnail()
    const isExisting = currentDesignId !== null

    let targetName = currentDesignName
    if (!isExisting) {
      let stamp = ''
      try {
        stamp = new Intl.DateTimeFormat('ar-EG', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date())
      } catch {
        stamp = new Date().toLocaleTimeString()
      }
      targetName = `مسودة تلقائية - ${stamp}`
    }

    try {
      const { design, summary } = await saveDesignToServer({
        id: isExisting ? currentDesignId : null,
        name: targetName,
        panels,
        guides,
        thumbnail,
        asNew: !isExisting,
      })

      const latest = get()
      const nextSignature = computeDesignSignature(panels, guides)
      const stillMatchesCurrent =
        computeDesignSignature(latest.panels, latest.guides) === nextSignature
      const nextDesigns = [
        summary,
        ...latest.savedDesigns.filter((d) => d.id !== summary.id),
      ].sort((a, b) => b.updatedAt - a.updatedAt)

      saveAutosave(panels, guides, design.name, design.id)

      set({
        savedDesigns: nextDesigns,
        currentDesignId: design.id,
        currentDesignName: design.name,
        lastSavedAt: design.updatedAt,
        lastSaveKind: 'auto',
        savedSignature: nextSignature,
        hasUnsavedChanges: !stillMatchesCurrent,
      })
      return true
    } catch {
      // في حالة انقطاع الاتصال بالسيرفر، نحافظ على حالة التعديلات للمحاولة في الدورة القادمة
      return false
    }
  },

  newEmptyDesign: () => {
    const { panels, guides, past } = get()
    const nextSignature = computeDesignSignature([], [])
    saveAutosave([], [], 'تصميم جديد', null)
    set({
      panels: [],
      guides: [],
      selectedPanelId: null,
      selectedPanelIds: [],
      selectedGuideId: null,
      activeReferenceEdge: null,
      currentDesignId: null,
      currentDesignFolderId: null,
      currentDesignName: 'تصميم جديد',
      lastSavedAt: null,
      lastSaveKind: null,
      savedSignature: nextSignature,
      hasUnsavedChanges: false,
      past: panels.length > 0 || guides.length > 0 ? pushPast(past, panels, guides) : past,
      future: [],
    })
  },

  resetToStarterTemplate: () => {
    const { panels, guides, past } = get()
    const starter = createStarterPanels()
    const nextSignature = computeDesignSignature(starter, [])
    saveAutosave(starter, [], 'وحدة كونتر أساسية', null)
    set({
      panels: starter,
      guides: [],
      selectedPanelId: null,
      selectedPanelIds: [],
      selectedGuideId: null,
      activeReferenceEdge: null,
      currentDesignId: null,
      currentDesignName: 'وحدة كونتر أساسية',
      savedSignature: nextSignature,
      hasUnsavedChanges: false,
      past: pushPast(past, panels, guides),
      future: [],
    })
  },

  applyFurnitureTemplate: (templateId, mode) => {
    const template = FURNITURE_TEMPLATES.find((t) => t.id === templateId)
    if (!template) return

    const { panels, guides, past, currentDesignName, currentDesignId, focusMode, cameraFocusTick } =
      get()
    const rawBlueprints = template.buildPanels()
    const span = Math.max(
      template.dimensions.width,
      template.dimensions.height,
      template.dimensions.depth,
      50
    )
    const camDist = Math.min(460, Math.max(135, span * 1.65))
    const targetY = roundTo(Math.max(20, template.dimensions.height * 0.45), 1)
    const camY = roundTo(Math.max(targetY + 35, template.dimensions.height + 38, camDist * 0.46), 1)

    if (mode === 'replace' || panels.length === 0) {
      const nextPanels: FurniturePanel[] = rawBlueprints.map((bp) => ({
        ...deepClone(bp),
        id: createId('panel'),
      }))
      const nextSignature = computeDesignSignature(nextPanels, [])
      saveAutosave(nextPanels, [], template.name, null)

      set({
        panels: nextPanels,
        guides: [],
        selectedPanelId: null,
        selectedPanelIds: [],
        selectedGuideId: null,
        activeReferenceEdge: null,
        propsSidebarOpen: false,
        currentDesignId: null,
        currentDesignName: template.name,
        savedSignature: nextSignature,
        hasUnsavedChanges: false,
        past: panels.length > 0 || guides.length > 0 ? pushPast(past, panels, guides) : past,
        future: [],
        cameraFocusTarget: {
          position: [roundTo(camDist * 0.58, 1), camY, roundTo(camDist * 0.78, 1)],
          target: [0, targetY, 0],
        },
        cameraFocusTick: cameraFocusTick + 1,
        statusToast: `تم إضافة ${template.name}`,
      })
      return
    }

    // الإضافة بجانب القطع الموجودة لتصميم وحدات مجمعة
    const existingOverall = computeOverallDimensions(panels)
    const offsetX = existingOverall
      ? roundTo(existingOverall.maxX + 15 + template.dimensions.width / 2, 1)
      : 0

    const appendedPanels: FurniturePanel[] = rawBlueprints.map((bp) => ({
      ...deepClone(bp),
      id: createId('panel'),
      position: [
        roundTo(bp.position[0] + offsetX, 2),
        bp.position[1],
        bp.position[2],
      ],
    }))

    const appendedIds = appendedPanels.map((p) => p.id)
    const nextPanels = [...panels, ...appendedPanels]
    saveAutosave(nextPanels, guides, currentDesignName, currentDesignId)

    set({
      panels: nextPanels,
      selectedPanelIds: appendedIds,
      selectedPanelId: appendedIds[appendedIds.length - 1] ?? null,
      selectedGuideId: null,
      propsSidebarOpen: focusMode ? false : appendedIds.length > 0,
      past: pushPast(past, panels, guides),
      future: [],
      cameraFocusTarget: {
        position: [roundTo(offsetX + camDist * 0.58, 1), camY, roundTo(camDist * 0.78, 1)],
        target: [roundTo(offsetX, 1), targetY, 0],
      },
      cameraFocusTick: cameraFocusTick + 1,
      statusToast: `تم إضافة "${template.name}" بجانب التصميم`,
    })
  },

  saveAsCustomTemplate: (name, scope) => {
    const { panels, selectedPanelIds } = get()
    const targetPanels =
      scope === 'selected'
        ? panels.filter((p) => selectedPanelIds.includes(p.id))
        : panels

    if (targetPanels.length === 0) return null

    const thumbnail = captureSceneThumbnail()
    const saved = saveCustomTemplate(name, targetPanels, thumbnail)
    if (!saved) return null

    void saveCustomTemplateToServer(saved.template)

    set({
      customTemplates: saved.allTemplates,
      statusToast: `تم حفظ القالب المخصص: ${saved.template.name}`,
    })
    return saved.template
  },

  applyCustomTemplate: (templateId, mode) => {
    const {
      customTemplates,
      panels,
      guides,
      past,
      currentDesignName,
      currentDesignId,
      focusMode,
      cameraFocusTick,
    } = get()
    const template = customTemplates.find((t) => t.id === templateId)
    if (!template) return

    const span = Math.max(
      template.dimensions.width,
      template.dimensions.height,
      template.dimensions.depth,
      50
    )
    const camDist = Math.min(460, Math.max(135, span * 1.65))
    const targetY = roundTo(Math.max(20, template.dimensions.height * 0.45), 1)
    const camY = roundTo(Math.max(targetY + 35, template.dimensions.height + 38, camDist * 0.46), 1)

    if (mode === 'replace' || panels.length === 0) {
      const nextPanels: FurniturePanel[] = template.panels.map((bp) => ({
        ...deepClone(bp),
        id: createId('panel'),
      }))
      const nextSignature = computeDesignSignature(nextPanels, [])
      saveAutosave(nextPanels, [], template.name, null)

      set({
        panels: nextPanels,
        guides: [],
        selectedPanelId: null,
        selectedPanelIds: [],
        selectedGuideId: null,
        activeReferenceEdge: null,
        propsSidebarOpen: false,
        currentDesignId: null,
        currentDesignName: template.name,
        savedSignature: nextSignature,
        hasUnsavedChanges: false,
        past: panels.length > 0 || guides.length > 0 ? pushPast(past, panels, guides) : past,
        future: [],
        cameraFocusTarget: {
          position: [roundTo(camDist * 0.58, 1), camY, roundTo(camDist * 0.78, 1)],
          target: [0, targetY, 0],
        },
        cameraFocusTick: cameraFocusTick + 1,
        statusToast: `تم إضافة ${template.name}`,
      })
      return
    }

    const existingOverall = computeOverallDimensions(panels)
    const offsetX = existingOverall
      ? roundTo(existingOverall.maxX + 15 + template.dimensions.width / 2, 1)
      : 0

    const appendedPanels: FurniturePanel[] = template.panels.map((bp) => ({
      ...deepClone(bp),
      id: createId('panel'),
      position: [
        roundTo(bp.position[0] + offsetX, 2),
        bp.position[1],
        bp.position[2],
      ],
    }))

    const appendedIds = appendedPanels.map((p) => p.id)
    const nextPanels = [...panels, ...appendedPanels]
    saveAutosave(nextPanels, guides, currentDesignName, currentDesignId)

    set({
      panels: nextPanels,
      selectedPanelIds: appendedIds,
      selectedPanelId: appendedIds[appendedIds.length - 1] ?? null,
      selectedGuideId: null,
      propsSidebarOpen: focusMode ? false : appendedIds.length > 0,
      past: pushPast(past, panels, guides),
      future: [],
      cameraFocusTarget: {
        position: [roundTo(offsetX + camDist * 0.58, 1), camY, roundTo(camDist * 0.78, 1)],
        target: [roundTo(offsetX, 1), targetY, 0],
      },
      cameraFocusTick: cameraFocusTick + 1,
      statusToast: `تم إضافة "${template.name}" بجانب التصميم`,
    })
  },

  removeCustomTemplate: (templateId) => {
    const nextList = deleteCustomTemplate(templateId)
    void deleteCustomTemplateFromServer(templateId)
    set({
      customTemplates: nextList,
      statusToast: 'تم حذف القالب المخصص',
    })
  },

  saveCurrentDesign: async (name, asNew = false, folderIdOverride) => {
    const { panels, guides, currentDesignId, currentDesignFolderId } = get()
    const targetFolderId =
      folderIdOverride !== undefined ? folderIdOverride : currentDesignFolderId
    const thumbnail = captureSceneThumbnail()
    set({ designsActionLoading: true, designsError: null })

    try {
      const { design, summary } = await saveDesignToServer({
        id: asNew ? null : currentDesignId,
        name,
        panels,
        guides,
        thumbnail,
        asNew,
        folderId: targetFolderId,
      })

      const nextSignature = computeDesignSignature(panels, guides)
      const nextList = [
        summary,
        ...get().savedDesigns.filter((d) => d.id !== summary.id),
      ].sort((a, b) => b.updatedAt - a.updatedAt)

      saveAutosave(panels, guides, design.name, design.id)
      set({
        savedDesigns: nextList,
        designsActionLoading: false,
        currentDesignId: design.id,
        currentDesignFolderId: design.folderId ?? targetFolderId ?? null,
        currentDesignName: design.name,
        lastSavedAt: design.updatedAt,
        lastSaveKind: 'manual',
        savedSignature: nextSignature,
        hasUnsavedChanges: false,
        statusToast: asNew ? `تم حفظ نسخة جديدة: ${design.name}` : `تم حفظ التعديلات: ${design.name}`,
      })
      return design
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'تعذر حفظ التصميم على السيرفر.'
      set({
        designsActionLoading: false,
        designsError: message,
        statusToast: message,
      })
      return null
    }
  },

  quickSaveCurrentDesign: async () => {
    const { currentDesignId, currentDesignName } = get()
    if (!currentDesignId) {
      return 'needs_name'
    }
    const saved = await get().saveCurrentDesign(currentDesignName, false)
    return saved ? 'saved' : 'error'
  },

  importDesignProject: async (data) => {
    const { panels, guides, past } = get()
    const cleanPanels = sanitizePanels(deepClone(data.panels))
    const cleanGuides = sanitizeGuides(deepClone(data.guides))
    const nextSignature = computeDesignSignature(cleanPanels, cleanGuides)

    // فتح المشروع المستورد في المشهد مباشرةً ثم حفظه على السيرفر
    set({
      panels: cleanPanels,
      guides: cleanGuides,
      selectedPanelId: null,
      selectedPanelIds: [],
      selectedGuideId: null,
      activeReferenceEdge: null,
      currentDesignId: null,
      currentDesignName: data.name,
      savedSignature: nextSignature,
      hasUnsavedChanges: true,
      past: pushPast(past, panels, guides),
      future: [],
      designsActionLoading: true,
      designsError: null,
    })

    const thumbnail = data.thumbnail ?? captureSceneThumbnail()
    try {
      const { design, summary } = await saveDesignToServer({
        id: null,
        name: data.name,
        panels: cleanPanels,
        guides: cleanGuides,
        thumbnail,
        asNew: true,
      })
      const nextList = [
        summary,
        ...get().savedDesigns.filter((d) => d.id !== summary.id),
      ].sort((a, b) => b.updatedAt - a.updatedAt)

      saveAutosave(cleanPanels, cleanGuides, design.name, design.id)
      set({
        savedDesigns: nextList,
        designsActionLoading: false,
        currentDesignId: design.id,
        currentDesignName: design.name,
        lastSavedAt: design.updatedAt,
        lastSaveKind: 'manual',
        hasUnsavedChanges: false,
        statusToast: `تم استيراد وحفظ المشروع: ${design.name}`,
      })
      return design
    } catch (err) {
      const serverReason =
        err instanceof Error ? err.message : 'تعذر الاتصال بالسيرفر.'
      const message = `تم فتح التصميم في المشهد، لكن تعذر حفظه على السيرفر: ${serverReason}`
      set({
        designsActionLoading: false,
        designsError: message,
        statusToast: 'تم فتح التصميم في المشهد (تعذر الحفظ على السيرفر)',
      })
      return null
    }
  },

  loadDesign: async (id) => {
    const { panels, guides, past } = get()
    set({ designsActionLoading: true, designsError: null })

    try {
      const found = await fetchDesignByIdFromServer(id)
      const loadedPanels = sanitizePanels(deepClone(found.panels))
      const loadedGuides = sanitizeGuides(deepClone(found.guides ?? []))
      const nextSignature = computeDesignSignature(loadedPanels, loadedGuides)
      saveAutosave(loadedPanels, loadedGuides, found.name, found.id)

      set({
        panels: loadedPanels,
        guides: loadedGuides,
        selectedPanelId: null,
        selectedPanelIds: [],
        selectedGuideId: null,
        activeReferenceEdge: null,
        currentDesignId: found.id,
        currentDesignFolderId: found.folderId ?? null,
        currentDesignName: found.name,
        lastSavedAt: found.updatedAt || null,
        lastSaveKind: 'manual',
        savedSignature: nextSignature,
        hasUnsavedChanges: false,
        designsActionLoading: false,
        past: pushPast(past, panels, guides),
        future: [],
        statusToast: `تم فتح المشروع: ${found.name}`,
      })
      return true
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'تعذر فتح التصميم من السيرفر.'
      set({
        designsActionLoading: false,
        designsError: message,
        statusToast: message,
      })
      return false
    }
  },

  removeSavedDesign: async (id) => {
    set({ designsActionLoading: true, designsError: null })
    try {
      await deleteDesignFromServer(id)
      set((state) => ({
        savedDesigns: state.savedDesigns.filter((d) => d.id !== id),
        designsActionLoading: false,
        currentDesignId: state.currentDesignId === id ? null : state.currentDesignId,
        hasUnsavedChanges: state.currentDesignId === id ? true : state.hasUnsavedChanges,
        statusToast: 'تم حذف التصميم من السيرفر',
      }))
      return true
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'تعذر حذف التصميم من السيرفر.'
      set({
        designsActionLoading: false,
        designsError: message,
        statusToast: message,
      })
      return false
    }
  },
  }
})
