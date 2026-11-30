import { create } from 'zustand'

export type LaborMode = 'per_sheet' | 'percentage' | 'fixed'

export interface PricingSettings {
  sheetWidth: number
  sheetHeight: number
  wastePercent: number
  backSheetPrice6mm: number
  sheetPrice8mm: number
  sheetPrice18mm: number
  sheetPrice22mm: number
  cuttingPricePerSheet: number
  edgeBandingPricePerMeter: number
  hingePrice: number
  drawerSlidePrice: number
  handlePrice: number
  legSetPrice: number
  consumablesFixed: number
  marketingCost: number
  packagingCost: number
  shippingCost: number
  laborMode: LaborMode
  laborValue: number
  profitMarginPercent: number
}

const PRICING_STORE_KEY = 'contr3d_pricing_settings_v1'
const PRICING_API_ENDPOINT = '/api/settings/pricing_config'

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  sheetWidth: 122,
  sheetHeight: 244,
  wastePercent: 15,
  backSheetPrice6mm: 600,
  sheetPrice8mm: 750,
  sheetPrice18mm: 1800,
  sheetPrice22mm: 2200,
  cuttingPricePerSheet: 150,
  edgeBandingPricePerMeter: 15,
  hingePrice: 45,
  drawerSlidePrice: 150,
  handlePrice: 35,
  legSetPrice: 120,
  consumablesFixed: 150,
  marketingCost: 0,
  packagingCost: 0,
  shippingCost: 0,
  laborMode: 'per_sheet',
  laborValue: 500,
  profitMarginPercent: 30,
}

function readNum(raw: unknown, fallback: number, min = 0): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= min ? raw : fallback
}

function sanitizePricingSettings(raw: unknown): PricingSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PRICING_SETTINGS }
  }
  const obj = raw as Record<string, unknown>
  const laborMode: LaborMode =
    obj.laborMode === 'percentage' || obj.laborMode === 'fixed' ? obj.laborMode : 'per_sheet'

  return {
    sheetWidth: readNum(obj.sheetWidth, DEFAULT_PRICING_SETTINGS.sheetWidth, 10),
    sheetHeight: readNum(obj.sheetHeight, DEFAULT_PRICING_SETTINGS.sheetHeight, 10),
    wastePercent: readNum(obj.wastePercent, DEFAULT_PRICING_SETTINGS.wastePercent, 0),
    backSheetPrice6mm: readNum(obj.backSheetPrice6mm, DEFAULT_PRICING_SETTINGS.backSheetPrice6mm, 0),
    sheetPrice8mm: readNum(obj.sheetPrice8mm, DEFAULT_PRICING_SETTINGS.sheetPrice8mm, 0),
    sheetPrice18mm: readNum(obj.sheetPrice18mm, DEFAULT_PRICING_SETTINGS.sheetPrice18mm, 0),
    sheetPrice22mm: readNum(obj.sheetPrice22mm, DEFAULT_PRICING_SETTINGS.sheetPrice22mm, 0),
    cuttingPricePerSheet: readNum(
      obj.cuttingPricePerSheet,
      DEFAULT_PRICING_SETTINGS.cuttingPricePerSheet,
      0
    ),
    edgeBandingPricePerMeter: readNum(
      obj.edgeBandingPricePerMeter,
      DEFAULT_PRICING_SETTINGS.edgeBandingPricePerMeter,
      0
    ),
    hingePrice: readNum(obj.hingePrice, DEFAULT_PRICING_SETTINGS.hingePrice, 0),
    drawerSlidePrice: readNum(obj.drawerSlidePrice, DEFAULT_PRICING_SETTINGS.drawerSlidePrice, 0),
    handlePrice: readNum(obj.handlePrice, DEFAULT_PRICING_SETTINGS.handlePrice, 0),
    legSetPrice: readNum(obj.legSetPrice, DEFAULT_PRICING_SETTINGS.legSetPrice, 0),
    consumablesFixed: readNum(obj.consumablesFixed, DEFAULT_PRICING_SETTINGS.consumablesFixed, 0),
    marketingCost: readNum(obj.marketingCost, DEFAULT_PRICING_SETTINGS.marketingCost, 0),
    packagingCost: readNum(obj.packagingCost, DEFAULT_PRICING_SETTINGS.packagingCost, 0),
    shippingCost: readNum(obj.shippingCost, DEFAULT_PRICING_SETTINGS.shippingCost, 0),
    laborMode,
    laborValue: readNum(obj.laborValue, DEFAULT_PRICING_SETTINGS.laborValue, 0),
    profitMarginPercent: readNum(
      obj.profitMarginPercent,
      DEFAULT_PRICING_SETTINGS.profitMarginPercent,
      0
    ),
  }
}

function hasStoredLocalSettings(): boolean {
  try {
    return Boolean(window.localStorage.getItem(PRICING_STORE_KEY))
  } catch {
    return false
  }
}

function loadInitialSettings(): PricingSettings {
  try {
    const raw = window.localStorage.getItem(PRICING_STORE_KEY)
    if (!raw) return { ...DEFAULT_PRICING_SETTINGS }
    return sanitizePricingSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_PRICING_SETTINGS }
  }
}

function persistSettings(settings: PricingSettings): void {
  try {
    window.localStorage.setItem(PRICING_STORE_KEY, JSON.stringify(settings))
  } catch {
    // تجاهل أخطاء امتلاء التخزين المحلي
  }
}

async function putPricingSettingsToServer(settings: PricingSettings): Promise<boolean> {
  const res = await fetch(PRICING_API_ENDPOINT, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: settings }),
  })
  return res.ok
}

interface PricingStoreState {
  settings: PricingSettings
  isSyncing: boolean
  isSaving: boolean
  lastSyncError: string | null
  updateSettings: (patch: Partial<PricingSettings>) => void
  loadFromServer: () => Promise<void>
  saveSettings: () => Promise<boolean>
  resetDefaults: () => Promise<void>
}

export const usePricingStore = create<PricingStoreState>((set, get) => ({
  settings: loadInitialSettings(),
  isSyncing: false,
  isSaving: false,
  lastSyncError: null,

  updateSettings: (patch) => {
    const next = sanitizePricingSettings({ ...get().settings, ...patch })
    persistSettings(next)
    set({ settings: next, lastSyncError: null })
  },

  loadFromServer: async () => {
    const hadLocalCache = hasStoredLocalSettings()
    set({ isSyncing: true, lastSyncError: null })

    try {
      const res = await fetch(PRICING_API_ENDPOINT)
      if (!res.ok) {
        set({ isSyncing: false })
        return
      }
      const data = (await res.json()) as { exists?: boolean; value?: unknown }

      if (data.exists && data.value && typeof data.value === 'object') {
        const clean = sanitizePricingSettings(data.value)
        persistSettings(clean)
        set({ settings: clean, isSyncing: false, lastSyncError: null })
        return
      }

      // إذا كانت قاعدة البيانات فارغة وتوجد إعدادات قديمة في localStorage، ارفعها مرة واحدة تلقائياً
      if (hadLocalCache) {
        const localSettings = get().settings
        await putPricingSettingsToServer(localSettings)
      }
      set({ isSyncing: false, lastSyncError: null })
    } catch {
      set({ isSyncing: false })
    }
  },

  saveSettings: async () => {
    const current = get().settings
    persistSettings(current)
    set({ isSaving: true, lastSyncError: null })

    try {
      const ok = await putPricingSettingsToServer(current)
      if (!ok) {
        set({
          isSaving: false,
          lastSyncError: 'تم الحفظ محلياً، لكن تعذر الحفظ في قاعدة البيانات.',
        })
        return false
      }
      set({ isSaving: false, lastSyncError: null })
      return true
    } catch {
      set({
        isSaving: false,
        lastSyncError: 'تم الحفظ محلياً، لكن تعذر الاتصال بالسيرفر.',
      })
      return false
    }
  },

  resetDefaults: async () => {
    const next = { ...DEFAULT_PRICING_SETTINGS }
    persistSettings(next)
    set({ settings: next, lastSyncError: null })
    try {
      await putPricingSettingsToServer(next)
    } catch {
      // محفوظ محلياً كـ Cache احتياطي
    }
  },
}))
