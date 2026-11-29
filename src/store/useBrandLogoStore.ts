import { create } from 'zustand'

export type BrandLogoPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'

export interface BrandLogoConfig {
  logoDataUrl: string | null
  enabled: boolean
  position: BrandLogoPosition
  sizePercent: number
  opacity: number
}

const BRAND_LOGO_STORAGE_KEY = 'contr3d_brand_logo_config_v1'
const BRAND_LOGO_API_ENDPOINT = '/api/settings/brand_logo_config'

export const DEFAULT_BRAND_LOGO_CONFIG: BrandLogoConfig = {
  logoDataUrl: null,
  enabled: true,
  position: 'top-right',
  sizePercent: 15,
  opacity: 0.95,
}

const VALID_POSITIONS: ReadonlySet<BrandLogoPosition> = new Set([
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
])

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}

function isValidImageDataUrl(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.startsWith('data:image/')
}

export function sanitizeBrandLogoConfig(raw: unknown): BrandLogoConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BRAND_LOGO_CONFIG }
  }
  const obj = raw as Record<string, unknown>

  const position: BrandLogoPosition =
    typeof obj.position === 'string' && VALID_POSITIONS.has(obj.position as BrandLogoPosition)
      ? (obj.position as BrandLogoPosition)
      : DEFAULT_BRAND_LOGO_CONFIG.position

  const sizePercent =
    typeof obj.sizePercent === 'number' && Number.isFinite(obj.sizePercent)
      ? Math.round(clamp(obj.sizePercent, 8, 30))
      : DEFAULT_BRAND_LOGO_CONFIG.sizePercent

  const opacity =
    typeof obj.opacity === 'number' && Number.isFinite(obj.opacity)
      ? Math.round(clamp(obj.opacity, 0.2, 1) * 100) / 100
      : DEFAULT_BRAND_LOGO_CONFIG.opacity

  return {
    logoDataUrl: isValidImageDataUrl(obj.logoDataUrl) ? obj.logoDataUrl : null,
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_BRAND_LOGO_CONFIG.enabled,
    position,
    sizePercent,
    opacity,
  }
}

function hasStoredLocalBrandLogo(): boolean {
  try {
    return Boolean(window.localStorage.getItem(BRAND_LOGO_STORAGE_KEY))
  } catch {
    return false
  }
}

function loadInitialBrandLogoConfig(): BrandLogoConfig {
  try {
    const raw = window.localStorage.getItem(BRAND_LOGO_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_BRAND_LOGO_CONFIG }
    return sanitizeBrandLogoConfig(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_BRAND_LOGO_CONFIG }
  }
}

function persistLocalBrandLogo(config: BrandLogoConfig): void {
  try {
    window.localStorage.setItem(BRAND_LOGO_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // تجاهل أخطاء امتلاء التخزين المحلي
  }
}

async function putBrandLogoConfigToServer(config: BrandLogoConfig): Promise<boolean> {
  const res = await fetch(BRAND_LOGO_API_ENDPOINT, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: config }),
  })
  return res.ok
}

let syncTimer: number | null = null

function scheduleServerSync(config: BrandLogoConfig, immediate: boolean, onStatus: (err: string | null) => void): void {
  if (syncTimer !== null) {
    window.clearTimeout(syncTimer)
    syncTimer = null
  }
  const run = () => {
    void putBrandLogoConfigToServer(config)
      .then((ok) => {
        onStatus(ok ? null : 'تم الحفظ محلياً، تعذر الحفظ في قاعدة البيانات.')
      })
      .catch(() => {
        onStatus('تم الحفظ محلياً، تعذر الاتصال بالسيرفر.')
      })
  }
  if (immediate) {
    run()
  } else {
    syncTimer = window.setTimeout(run, 300)
  }
}

interface BrandLogoStoreState {
  config: BrandLogoConfig
  isSyncing: boolean
  lastSyncError: string | null
  loadFromServer: () => Promise<void>
  updateConfig: (patch: Partial<BrandLogoConfig>, options?: { immediate?: boolean }) => void
  setLogoDataUrl: (dataUrl: string) => void
  removeLogo: () => void
}

export const useBrandLogoStore = create<BrandLogoStoreState>((set, get) => ({
  config: loadInitialBrandLogoConfig(),
  isSyncing: false,
  lastSyncError: null,

  loadFromServer: async () => {
    const hadLocalCache = hasStoredLocalBrandLogo()
    set({ isSyncing: true, lastSyncError: null })

    try {
      const res = await fetch(BRAND_LOGO_API_ENDPOINT)
      if (!res.ok) {
        set({ isSyncing: false })
        return
      }
      const data = (await res.json()) as { exists?: boolean; value?: unknown }

      if (data.exists && data.value && typeof data.value === 'object') {
        const clean = sanitizeBrandLogoConfig(data.value)
        persistLocalBrandLogo(clean)
        set({ config: clean, isSyncing: false, lastSyncError: null })
        return
      }

      if (hadLocalCache) {
        await putBrandLogoConfigToServer(get().config)
      }
      set({ isSyncing: false, lastSyncError: null })
    } catch {
      set({ isSyncing: false })
    }
  },

  updateConfig: (patch, options) => {
    const next = sanitizeBrandLogoConfig({ ...get().config, ...patch })
    persistLocalBrandLogo(next)
    set({ config: next, lastSyncError: null })
    scheduleServerSync(next, options?.immediate ?? false, (err) => {
      set({ lastSyncError: err })
    })
  },

  setLogoDataUrl: (dataUrl) => {
    const next = sanitizeBrandLogoConfig({
      ...get().config,
      logoDataUrl: dataUrl,
      enabled: true,
    })
    persistLocalBrandLogo(next)
    set({ config: next, lastSyncError: null })
    scheduleServerSync(next, true, (err) => {
      set({ lastSyncError: err })
    })
  },

  removeLogo: () => {
    const next = sanitizeBrandLogoConfig({
      ...get().config,
      logoDataUrl: null,
    })
    persistLocalBrandLogo(next)
    set({ config: next, lastSyncError: null })
    scheduleServerSync(next, true, (err) => {
      set({ lastSyncError: err })
    })
  },
}))
