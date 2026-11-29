import { ImagePlus, Stamp, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import {
  useBrandLogoStore,
  type BrandLogoPosition,
} from '../../store/useBrandLogoStore'

const POSITION_OPTIONS: { id: BrandLogoPosition; label: string }[] = [
  { id: 'top-right', label: 'أعلى اليمين' },
  { id: 'top-left', label: 'أعلى اليسار' },
  { id: 'bottom-right', label: 'أسفل اليمين' },
  { id: 'bottom-left', label: 'أسفل اليسار' },
]

const MAX_FILE_BYTES = 6 * 1024 * 1024

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('تعذر قراءة ملف الصورة.'))
      }
    }
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'))
    reader.readAsDataURL(file)
  })
}

async function normalizeLogoDataUrl(file: File, rawDataUrl: string): Promise<string> {
  // الحفاظ على SVG الأصلي دون تحويل للمحافظة على الدقة المتجهية
  if (file.type === 'image/svg+xml' || rawDataUrl.startsWith('data:image/svg+xml')) {
    return rawDataUrl
  }

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const natW = img.naturalWidth || img.width
      const natH = img.naturalHeight || img.height
      const maxDim = 1000
      if (!natW || !natH || (natW <= maxDim && natH <= maxDim)) {
        resolve(rawDataUrl)
        return
      }
      const scale = Math.min(maxDim / natW, maxDim / natH)
      const w = Math.max(1, Math.round(natW * scale))
      const h = Math.max(1, Math.round(natH * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(rawDataUrl)
        return
      }
      ctx.drawImage(img, 0, 0, w, h)
      // حفظ بصيغة PNG للحفاظ على الشفافية إذا وُجدت
      resolve(canvas.toDataURL('image/png', 0.95))
    }
    img.onerror = () => resolve(rawDataUrl)
    img.src = rawDataUrl
  })
}

export function BrandLogoControls() {
  const config = useBrandLogoStore((s) => s.config)
  const setLogoDataUrl = useBrandLogoStore((s) => s.setLogoDataUrl)
  const removeLogo = useBrandLogoStore.getState().removeLogo
  const updateConfig = useBrandLogoStore.getState().updateConfig

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    setUploadError(null)
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('حجم ملف الشعار كبير جداً (الحد الأقصى 6 ميجابايت).')
      return
    }

    const validExt = /\.(png|jpe?g|webp|svg)$/i.test(file.name)
    const validMime =
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/webp' ||
      file.type === 'image/svg+xml'

    if (!validMime && !validExt) {
      setUploadError('يرجى اختيار صورة بصيغة PNG أو JPG أو WebP أو SVG.')
      return
    }

    try {
      const rawDataUrl = await readFileAsDataUrl(file)
      if (!rawDataUrl.startsWith('data:image/')) {
        setUploadError('الملف المختار لا يحتوي على بيانات صورة صالحة.')
        return
      }
      const normalized = await normalizeLogoDataUrl(file, rawDataUrl)
      setLogoDataUrl(normalized)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'تعذر تحميل صورة الشعار.')
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Stamp className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-extrabold text-amber-300">
            شعار العلامة التجارية (Logo)
          </span>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          onClick={() => updateConfig({ enabled: !config.enabled }, { immediate: true })}
          className={`flex min-h-[38px] items-center gap-2 rounded-xl border px-3 text-[11px] font-bold transition ${
            config.enabled
              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
              : 'border-slate-700 bg-slate-800/80 text-slate-400 hover:text-slate-200'
          }`}
        >
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              config.enabled ? 'bg-emerald-400' : 'bg-slate-500'
            }`}
          />
          <span>{config.enabled ? 'إظهار اللوجو مفعّل' : 'إظهار اللوجو متوقف'}</span>
        </button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* الرفع والمعاينة */}
        <div className="flex items-center gap-2.5 lg:col-span-5">
          <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-700 bg-[linear-gradient(45deg,#1e293b_25%,#0f172a_25%,#0f172a_50%,#1e293b_50%,#1e293b_75%,#0f172a_75%,#0f172a_100%)] bg-[length:12px_12px] p-1">
            {config.logoDataUrl ? (
              <img
                src={config.logoDataUrl}
                alt="شعار المتجر"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <span className="text-[10px] font-semibold text-slate-500">لا يوجد شعار</span>
            )}
          </div>

          <div className="flex flex-1 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <ImagePlus className="h-4 w-4 shrink-0" />
              <span>{config.logoDataUrl ? 'تغيير اللوجو' : 'رفع اللوجو'}</span>
            </button>

            {config.logoDataUrl && (
              <button
                type="button"
                onClick={removeLogo}
                className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-slate-400 transition hover:border-rose-500/45 hover:bg-rose-500/15 hover:text-rose-300"
                title="حذف اللوجو"
                aria-label="حذف اللوجو"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </div>

        {/* الموضع والحجم والشفافية */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:col-span-7">
          <div>
            <div className="mb-1 text-[11px] font-bold text-slate-300">مكان اللوجو</div>
            <div className="grid grid-cols-2 gap-1.5">
              {POSITION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateConfig({ position: opt.id }, { immediate: true })}
                  className={`h-9 rounded-lg border px-2 text-[11px] font-bold transition ${
                    config.position === opt.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-center gap-2">
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-300">
                <span>حجم اللوجو</span>
                <span className="tabular-nums text-amber-300">{config.sizePercent}%</span>
              </div>
              <input
                type="range"
                min={8}
                max={30}
                step={1}
                value={config.sizePercent}
                onChange={(e) => updateConfig({ sizePercent: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-300">
                <span>الشفافية</span>
                <span className="tabular-nums text-amber-300">
                  {Math.round(config.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={Math.round(config.opacity * 100)}
                onChange={(e) => updateConfig({ opacity: Number(e.target.value) / 100 })}
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-300"
        >
          {uploadError}
        </div>
      )}
    </div>
  )
}
