import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  ImagePlus,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_PRESET_MODELS,
  generateDesignFromImage,
  getStoredGeminiApiKey,
  getStoredGeminiModel,
  hasLocalGeminiApiKey,
  saveGeminiApiKey,
  saveGeminiModel,
} from '../services/geminiDesignAgent'
import { useDesignStore } from '../store/useDesignStore'

interface AiDesignModalProps {
  open: boolean
  onClose: () => void
}

export function AiDesignModal({ open, onClose }: AiDesignModalProps) {
  if (!open) return null
  return <AiDesignModalContent onClose={onClose} />
}

function readImageFileAsBase64(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIdx = result.indexOf(',')
      if (commaIdx === -1) {
        reject(new Error('تعذر قراءة ملف الصورة المختار.'))
        return
      }
      resolve({
        dataUrl: result,
        base64: result.slice(commaIdx + 1),
        mimeType: file.type || 'image/jpeg',
      })
    }
    reader.onerror = () => reject(new Error('فشل قراءة الصورة، يرجى اختيار ملف صالح.'))
    reader.readAsDataURL(file)
  })
}

function AiDesignModalContent({ onClose }: { onClose: () => void }) {
  const importDesignProject = useDesignStore((s) => s.importDesignProject)

  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const [imageBase64, setImageBase64] = useState<string | null>(null)
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg')
  const [imageName, setImageName] = useState<string>('')
  const [isDragOver, setIsDragOver] = useState(false)

  const [widthCm, setWidthCm] = useState('')
  const [heightCm, setHeightCm] = useState('')
  const [depthCm, setDepthCm] = useState('')
  const [notes, setNotes] = useState('')

  const [apiKeyInput, setApiKeyInput] = useState(() => getStoredGeminiApiKey())
  const [hasSavedKey, setHasSavedKey] = useState(() => Boolean(getStoredGeminiApiKey()))
  const [editingApiKey, setEditingApiKey] = useState(() => !getStoredGeminiApiKey())

  const initialSavedModel = getStoredGeminiModel()
  const isInitialPreset = GEMINI_PRESET_MODELS.some((m) => m.id === initialSavedModel)
  const [modelSelect, setModelSelect] = useState<string>(() =>
    isInitialPreset ? initialSavedModel : '__custom__'
  )
  const [customModelName, setCustomModelName] = useState<string>(() =>
    isInitialPreset ? '' : initialSavedModel
  )

  const [isGenerating, setIsGenerating] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isGenerating, onClose])

  const handleSelectedFile = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setErrorMessage('يرجى اختيار ملف صورة صالح (PNG / JPG / WEBP).')
      return
    }
    setErrorMessage(null)
    try {
      const parsed = await readImageFileAsBase64(file)
      setImagePreviewUrl(parsed.dataUrl)
      setImageBase64(parsed.base64)
      setImageMimeType(parsed.mimeType)
      setImageName(file.name)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر تحميل الصورة.')
    }
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragOver(false)
    const file = e.dataTransfer.files?.[0]
    void handleSelectedFile(file)
  }

  const parseOptionalDim = (raw: string): number | null => {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const val = Number.parseFloat(trimmed)
    return Number.isFinite(val) && val > 0 ? val : null
  }

  const handleGenerate = async () => {
    if (!imageBase64) {
      setErrorMessage('يرجى رفع صورة قطعة الأثاث أولاً.')
      return
    }

    const activeKey = apiKeyInput.trim() || getStoredGeminiApiKey()
    if (!activeKey) {
      setEditingApiKey(true)
      setErrorMessage('يرجى إدخال مفتاح Gemini API قبل بدء التحويل.')
      return
    }

    const resolvedModel =
      modelSelect === '__custom__'
        ? customModelName.trim() || DEFAULT_GEMINI_MODEL
        : modelSelect
    if (modelSelect === '__custom__' && !customModelName.trim()) {
      setErrorMessage('يرجى كتابة اسم الموديل المخصص أو اختيار موديل من القائمة.')
      return
    }
    saveGeminiModel(resolvedModel)

    if (apiKeyInput.trim()) {
      saveGeminiApiKey(apiKeyInput.trim())
      setHasSavedKey(true)
      setEditingApiKey(false)
    }

    setErrorMessage(null)
    setIsGenerating(true)
    try {
      const generated = await generateDesignFromImage({
        imageBase64,
        mimeType: imageMimeType,
        apiKey: activeKey,
        model: resolvedModel,
        widthCm: parseOptionalDim(widthCm),
        heightCm: parseOptionalDim(heightCm),
        depthCm: parseOptionalDim(depthCm),
        notes,
      })

      if (!generated.panels || generated.panels.length === 0) {
        throw new Error('لم يتم توليد ألواح صالحة من هذه الصورة.')
      }

      await importDesignProject({
        name: generated.name,
        panels: generated.panels,
        guides: generated.guides,
      })

      onClose()
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء تحليل الصورة.'
      )
    } finally {
      setIsGenerating(false)
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      dir="rtl"
      onClick={() => {
        if (!isGenerating) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl"
      >
        {/* رأس النافذة */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/25 to-amber-500/25 text-amber-300 ring-1 ring-violet-400/40">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white sm:text-lg">
                الوكيل الذكي للتصميم (Gemini AI)
              </h2>
              <p className="text-xs text-slate-400">
                ارفع صورة أي قطعة أثاث وسيتم تحويلها إلى تصميم 3D قابل للتعديل والتقطيع
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-300 transition hover:bg-slate-700 disabled:opacity-40"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* المحتوى */}
        <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* منطقة رفع الصورة */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handleSelectedFile(e.target.files?.[0])
                e.currentTarget.value = ''
              }}
            />

            {imagePreviewUrl ? (
              <div className="relative overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/70 p-2.5">
                <img
                  src={imagePreviewUrl}
                  alt="معاينة الصورة المرفوعة"
                  className="mx-auto max-h-56 w-auto rounded-xl object-contain"
                />
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
                  <span className="truncate text-xs font-semibold text-slate-300">
                    {imageName || 'صورة مختارة'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                    >
                      تغيير الصورة
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => {
                        setImagePreviewUrl(null)
                        setImageBase64(null)
                        setImageName('')
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-300 transition hover:bg-rose-500/25 disabled:opacity-50"
                      aria-label="إزالة الصورة"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    fileInputRef.current?.click()
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragOver(true)
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 text-center transition ${
                  isDragOver
                    ? 'border-amber-400 bg-amber-500/10'
                    : 'border-slate-700 bg-slate-950/60 hover:border-violet-400/70 hover:bg-slate-950'
                }`}
              >
                <div className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-300">
                  <ImagePlus className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-slate-100">
                  اسحب صورة قطعة الأثاث هنا أو اضغط لاختيار ملف
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  يفضل صورة واضحة من زاوية أمامية أو ثلاثية الأبعاد (PNG / JPG / WEBP)
                </p>
              </div>
            )}
          </div>

          {/* المقاسات الاختيارية */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/55 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">
                المقاسات المطلوبة (اختياري)
              </span>
              <span className="text-[11px] text-slate-400">
                اتركها فارغة ليقدّرها الذكاء الاصطناعي تلقائياً
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="ai-dim-width"
                  className="mb-1 block text-[11px] font-semibold text-slate-400"
                >
                  العرض (سم)
                </label>
                <input
                  id="ai-dim-width"
                  type="number"
                  min={10}
                  max={400}
                  placeholder="تلقائي"
                  value={widthCm}
                  disabled={isGenerating}
                  onChange={(e) => setWidthCm(e.target.value)}
                  className="tabular-nums h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-center text-xs font-bold text-white outline-none focus:border-violet-400"
                />
              </div>
              <div>
                <label
                  htmlFor="ai-dim-height"
                  className="mb-1 block text-[11px] font-semibold text-slate-400"
                >
                  الارتفاع (سم)
                </label>
                <input
                  id="ai-dim-height"
                  type="number"
                  min={10}
                  max={400}
                  placeholder="تلقائي"
                  value={heightCm}
                  disabled={isGenerating}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="tabular-nums h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-center text-xs font-bold text-white outline-none focus:border-violet-400"
                />
              </div>
              <div>
                <label
                  htmlFor="ai-dim-depth"
                  className="mb-1 block text-[11px] font-semibold text-slate-400"
                >
                  العمق (سم)
                </label>
                <input
                  id="ai-dim-depth"
                  type="number"
                  min={10}
                  max={400}
                  placeholder="تلقائي"
                  value={depthCm}
                  disabled={isGenerating}
                  onChange={(e) => setDepthCm(e.target.value)}
                  className="tabular-nums h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-center text-xs font-bold text-white outline-none focus:border-violet-400"
                />
              </div>
            </div>
          </div>

          {/* ملاحظات إضافية */}
          <div>
            <label
              htmlFor="ai-notes-input"
              className="mb-1.5 block text-xs font-bold text-slate-200"
            >
              ملاحظات وتعليمات إضافية (اختياري)
            </label>
            <textarea
              id="ai-notes-input"
              rows={2}
              disabled={isGenerating}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder='مثال: "استخدم لون خشبي مع أبيض"، "أضف 4 أرفف داخلية ودرجين بالأسفل"'
              className="w-full resize-none rounded-2xl border border-slate-700 bg-slate-950/70 px-3 py-2.5 text-xs font-medium text-white outline-none placeholder:text-slate-500 focus:border-violet-400"
            />
          </div>

          {/* اختيار الموديل المستخدم (AI Model) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/55 p-3">
            <label
              htmlFor="ai-model-select"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-200"
            >
              <Cpu className="h-3.5 w-3.5 text-violet-400" />
              <span>الموديل المستخدم (AI Model)</span>
            </label>
            <select
              id="ai-model-select"
              disabled={isGenerating}
              value={modelSelect}
              onChange={(e) => {
                const next = e.target.value
                setModelSelect(next)
                if (next !== '__custom__') {
                  saveGeminiModel(next)
                }
              }}
              className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-white outline-none transition focus:border-violet-400"
            >
              {GEMINI_PRESET_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              <option value="__custom__">موديل مخصص...</option>
            </select>

            {modelSelect === '__custom__' && (
              <input
                type="text"
                dir="ltr"
                disabled={isGenerating}
                value={customModelName}
                onChange={(e) => {
                  const val = e.target.value
                  setCustomModelName(val)
                  if (val.trim()) {
                    saveGeminiModel(val)
                  }
                }}
                placeholder="مثال: gemini-2.5-pro-preview-03-25"
                className="mt-2 h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 font-mono text-xs text-white outline-none focus:border-violet-400"
              />
            )}
          </div>

          {/* إعداد مفتاح Gemini API */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/55 p-3">
            {hasSavedKey && !editingApiKey ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {hasLocalGeminiApiKey()
                      ? 'مفتاح Gemini API محفوظ محلياً وجاهز للاستخدام'
                      : 'مفتاح Gemini API مفعّل من إعدادات البيئة'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setEditingApiKey(true)}
                  className="h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-700"
                >
                  تعديل المفتاح
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="ai-gemini-key"
                    className="flex items-center gap-1.5 text-xs font-bold text-amber-300"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>مفتاح Gemini API</span>
                  </label>
                  {hasSavedKey && (
                    <button
                      type="button"
                      onClick={() => setEditingApiKey(false)}
                      className="text-[11px] font-semibold text-slate-400 hover:text-slate-200"
                    >
                      إلغاء التعديل
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="ai-gemini-key"
                    type="password"
                    dir="ltr"
                    value={apiKeyInput}
                    disabled={isGenerating}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="AIzaSy..."
                    className="h-10 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-mono text-white outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    disabled={isGenerating || !apiKeyInput.trim()}
                    onClick={() => {
                      saveGeminiApiKey(apiKeyInput)
                      setHasSavedKey(Boolean(apiKeyInput.trim()))
                      setEditingApiKey(false)
                    }}
                    className="h-10 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
                  >
                    حفظ المفتاح
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* رسالة الخطأ */}
          {errorMessage && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-semibold text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* التذييل */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 px-5 py-3.5">
          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            className="h-11 rounded-2xl border border-slate-700 bg-slate-800 px-4 text-xs font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
          >
            إلغاء
          </button>

          <button
            type="button"
            disabled={isGenerating || !imageBase64}
            onClick={() => void handleGenerate()}
            className="flex h-11 items-center gap-2 rounded-2xl bg-gradient-to-l from-violet-500 to-amber-500 px-5 text-xs font-extrabold text-slate-950 shadow-lg transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري تحليل الصورة وبناء التصميم...</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                <span>تحويل إلى تصميم 3D</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
