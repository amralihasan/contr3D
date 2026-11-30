import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Coins,
  Layers,
  Loader2,
  PackageCheck,
  RotateCcw,
  Save,
  Scissors,
  Truck,
  Wrench,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDesignStore } from '../store/useDesignStore'
import {
  usePricingStore,
  type LaborMode,
  type PricingSettings,
} from '../store/usePricingStore'
import { formatCurrencyEgp, useLiveDesignPricing } from '../utils/pricingCalculator'

interface PricingSettingsPageProps {
  open: boolean
  onClose: () => void
}

interface NumberInputFieldProps {
  id: string
  label: string
  unit: string
  value: number
  min?: number
  step?: number
  onChange: (val: number) => void
}

function NumberInputField({
  id,
  label,
  unit,
  value,
  min = 0,
  step = 1,
  onChange,
}: NumberInputFieldProps) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/65 px-3 py-2">
      <label htmlFor={id} className="text-xs font-semibold text-slate-200">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="number"
          min={min}
          step={step}
          value={value}
          onChange={(e) => {
            const parsed = Number.parseFloat(e.target.value)
            if (Number.isFinite(parsed) && parsed >= min) {
              onChange(parsed)
            } else if (e.target.value === '') {
              onChange(min)
            }
          }}
          className="tabular-nums h-10 w-24 rounded-lg border border-slate-700 bg-slate-900 px-2 text-center text-xs font-extrabold text-white outline-none transition focus:border-amber-400"
        />
        <span className="w-8 text-[11px] font-bold text-slate-400">{unit}</span>
      </div>
    </div>
  )
}

const LABOR_MODES: { id: LaborMode; label: string }[] = [
  { id: 'per_sheet', label: 'لكل لوح' },
  { id: 'percentage', label: 'نسبة %' },
  { id: 'fixed', label: 'مبلغ ثابت' },
]

export function PricingSettingsPage({ open, onClose }: PricingSettingsPageProps) {
  const settings = usePricingStore((s) => s.settings)
  const isSaving = usePricingStore((s) => s.isSaving)
  const lastSyncError = usePricingStore((s) => s.lastSyncError)
  const updateSettings = usePricingStore((s) => s.updateSettings)
  const saveSettings = usePricingStore((s) => s.saveSettings)
  const resetDefaults = usePricingStore((s) => s.resetDefaults)
  const currentDesignName = useDesignStore((s) => s.currentDesignName)
  const pricing = useLiveDesignPricing()

  const [savedNotice, setSavedNotice] = useState(false)
  const noticeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current)
      }
    }
  }, [])

  if (!open) return null

  const setNumField = (key: keyof PricingSettings, val: number) => {
    updateSettings({ [key]: val })
  }

  const handleSave = async () => {
    const ok = await saveSettings()
    if (ok) {
      setSavedNotice(true)
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current)
      }
      noticeTimerRef.current = window.setTimeout(() => {
        setSavedNotice(false)
      }, 2400)
    }
  }

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-slate-100 backdrop-blur-md"
    >
      {/* الشريط العلوي للصفحة */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-white sm:text-lg">
              إعدادات التسعير وحساب التكلفة (ج.م)
            </h1>
            <p className="text-xs text-slate-400">
              تُطبّق الأسعار تلقائياً لحساب تكلفة التصنيع وسعر البيع المقترح للتصميم الحالي
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              <span>تم حفظ الإعدادات</span>
            </span>
          )}
          {lastSyncError && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200">
              {lastSyncError}
            </span>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void resetDefaults()}
            className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4 text-slate-300" />
            <span>استعادة الافتراضي</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="flex h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{isSaving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة للتصميم</span>
          </button>
        </div>
      </header>

      {/* المحتوى: 4 بطاقات إعدادات + لوحة المعاينة الحية */}
      <div className="custom-scrollbar flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-5 xl:grid-cols-12">
          {/* البطاقات الأربع */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:col-span-7">
            {/* 1. أسعار الألواح والهالك */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <Layers className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-extrabold text-white">1. أسعار الألواح والهالك</h2>
              </div>
              <div className="space-y-2">
                <NumberInputField
                  id="pricing-sheet-width"
                  label="عرض اللوح القياسي"
                  unit="سم"
                  value={settings.sheetWidth}
                  min={10}
                  onChange={(v) => setNumField('sheetWidth', v)}
                />
                <NumberInputField
                  id="pricing-sheet-height"
                  label="طول اللوح القياسي"
                  unit="سم"
                  value={settings.sheetHeight}
                  min={10}
                  onChange={(v) => setNumField('sheetHeight', v)}
                />
                <NumberInputField
                  id="pricing-waste"
                  label="نسبة الهالك المتوقعة"
                  unit="%"
                  value={settings.wastePercent}
                  step={1}
                  onChange={(v) => setNumField('wastePercent', v)}
                />
                <NumberInputField
                  id="pricing-sheet-6"
                  label="سعر لوح 6 مم (0.6 سم)"
                  unit="ج.م"
                  value={settings.backSheetPrice6mm}
                  step={25}
                  onChange={(v) => setNumField('backSheetPrice6mm', v)}
                />
                <NumberInputField
                  id="pricing-sheet-8"
                  label="سعر لوح 8 مم (0.8 سم)"
                  unit="ج.م"
                  value={settings.sheetPrice8mm}
                  step={25}
                  onChange={(v) => setNumField('sheetPrice8mm', v)}
                />
                <NumberInputField
                  id="pricing-sheet-18"
                  label="سعر لوح 18 مم (1.8 سم)"
                  unit="ج.م"
                  value={settings.sheetPrice18mm}
                  step={50}
                  onChange={(v) => setNumField('sheetPrice18mm', v)}
                />
                <NumberInputField
                  id="pricing-sheet-22"
                  label="سعر لوح 22 مم (2.2 سم)"
                  unit="ج.م"
                  value={settings.sheetPrice22mm}
                  step={50}
                  onChange={(v) => setNumField('sheetPrice22mm', v)}
                />
              </div>
            </section>

            {/* 2. التقطيع وشريط الحرف */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <Scissors className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-extrabold text-white">2. التقطيع وشريط الحرف</h2>
              </div>
              <div className="space-y-2">
                <NumberInputField
                  id="pricing-cutting-sheet"
                  label="تكلفة تقطيع اللوح"
                  unit="ج.م"
                  value={settings.cuttingPricePerSheet}
                  step={10}
                  onChange={(v) => setNumField('cuttingPricePerSheet', v)}
                />
                <NumberInputField
                  id="pricing-edge-meter"
                  label="سعر متر الشريط شامل اللزق"
                  unit="ج.م"
                  value={settings.edgeBandingPricePerMeter}
                  step={1}
                  onChange={(v) => setNumField('edgeBandingPricePerMeter', v)}
                />
              </div>

              <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/50 p-3 text-[11px] leading-relaxed text-slate-400">
                يُحسب إجمالي أمتار الشريط تلقائياً من الحروف المفعّلة لكل لوح، وتُحسب تكلفة
                التقطيع بناءً على إجمالي الألواح المستهلكة شاملة نسبة الهالك.
              </div>
            </section>

            {/* 3. الإكسسوارات والخامات المساعدة */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <PackageCheck className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-extrabold text-white">3. الإكسسوارات والتشطيب</h2>
              </div>
              <div className="space-y-2">
                <NumberInputField
                  id="pricing-hinge"
                  label="سعر المفصلة الواحدة"
                  unit="ج.م"
                  value={settings.hingePrice}
                  step={5}
                  onChange={(v) => setNumField('hingePrice', v)}
                />
                <NumberInputField
                  id="pricing-drawer-slide"
                  label="سعر طقم مجرى الدرج"
                  unit="ج.م"
                  value={settings.drawerSlidePrice}
                  step={10}
                  onChange={(v) => setNumField('drawerSlidePrice', v)}
                />
                <NumberInputField
                  id="pricing-handle"
                  label="سعر المقبض الواحد"
                  unit="ج.م"
                  value={settings.handlePrice}
                  step={5}
                  onChange={(v) => setNumField('handlePrice', v)}
                />
                <NumberInputField
                  id="pricing-legs"
                  label="سعر طقم الرجول / القاعدة"
                  unit="ج.م"
                  value={settings.legSetPrice}
                  step={10}
                  onChange={(v) => setNumField('legSetPrice', v)}
                />
                <NumberInputField
                  id="pricing-consumables"
                  label="مسامير وغراء وتغليف (ثابت)"
                  unit="ج.م"
                  value={settings.consumablesFixed}
                  step={25}
                  onChange={(v) => setNumField('consumablesFixed', v)}
                />
              </div>
            </section>

            {/* 4. المصنعية وهامش الربح */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <Wrench className="h-4 w-4 text-violet-400" />
                <h2 className="text-sm font-extrabold text-white">4. المصنعية وهامش الربح</h2>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 text-xs font-bold text-slate-300">طريقة حساب المصنعية</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {LABOR_MODES.map((m) => {
                      const active = settings.laborMode === m.id
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateSettings({ laborMode: m.id })}
                          className={`h-10 rounded-xl border text-xs font-bold transition ${
                            active
                              ? 'border-violet-400 bg-violet-500/20 text-violet-200'
                              : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <NumberInputField
                  id="pricing-labor-value"
                  label={
                    settings.laborMode === 'per_sheet'
                      ? 'قيمة المصنعية لكل لوح'
                      : settings.laborMode === 'percentage'
                        ? 'نسبة المصنعية من التكلفة'
                        : 'قيمة المصنعية الثابتة'
                  }
                  unit={settings.laborMode === 'percentage' ? '%' : 'ج.م'}
                  value={settings.laborValue}
                  step={settings.laborMode === 'percentage' ? 1 : 50}
                  onChange={(v) => setNumField('laborValue', v)}
                />

                <NumberInputField
                  id="pricing-profit-margin"
                  label="هامش الربح المقترح"
                  unit="%"
                  value={settings.profitMarginPercent}
                  step={1}
                  onChange={(v) => setNumField('profitMarginPercent', v)}
                />
              </div>
            </section>

            {/* 5. مصاريف ثابتة لكل منتج */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg md:col-span-2">
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-cyan-400" />
                  <h2 className="text-sm font-extrabold text-white">5. مصاريف ثابتة لكل منتج</h2>
                </div>
                <span className="text-[11px] font-semibold text-slate-400">
                  تُضاف للتكلفة الإجمالية قبل حساب هامش الربح
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <NumberInputField
                  id="pricing-marketing-cost"
                  label="التسويق (ج.م)"
                  unit="ج.م"
                  value={settings.marketingCost}
                  step={10}
                  onChange={(v) => setNumField('marketingCost', v)}
                />
                <NumberInputField
                  id="pricing-packaging-cost"
                  label="التغليف (ج.م)"
                  unit="ج.م"
                  value={settings.packagingCost}
                  step={10}
                  onChange={(v) => setNumField('packagingCost', v)}
                />
                <NumberInputField
                  id="pricing-shipping-cost"
                  label="الشحن (ج.م)"
                  unit="ج.م"
                  value={settings.shippingCost}
                  step={10}
                  onChange={(v) => setNumField('shippingCost', v)}
                />
              </div>
            </section>
          </div>

          {/* المعاينة الحية للتصميم الحالي */}
          <aside className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-xl xl:col-span-5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Coins className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="text-sm font-extrabold text-white">
                    معاينة حية لتسعير التصميم الحالي
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {currentDesignName} · {pricing.panelCount} عنصر (~{pricing.totalSheetsApprox} لوح)
                  </p>
                </div>
              </div>
            </div>

            {pricing.panelCount === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                المشهد فارغ حالياً. أضف ألواحاً في التصميم لتظهر تفاصيل التكلفة وسعر البيع المقترح هنا مباشرة.
              </div>
            ) : (
              <div className="space-y-4">
                {/* بطاقتا الملخص النهائي */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5">
                    <div className="text-[11px] font-bold text-amber-200">إجمالي تكلفة التصنيع</div>
                    <div className="tabular-nums mt-1 text-2xl font-extrabold text-amber-300">
                      {formatCurrencyEgp(pricing.totalManufacturingCost)}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-emerald-500/45 bg-emerald-500/15 p-3.5">
                    <div className="text-[11px] font-bold text-emerald-200">
                      سعر البيع المقترح ({pricing.profitMarginPercent}% ربح)
                    </div>
                    <div className="tabular-nums mt-1 text-2xl font-extrabold text-emerald-300">
                      {formatCurrencyEgp(pricing.suggestedSellingPrice)}
                    </div>
                    <div className="tabular-nums mt-0.5 text-[11px] font-semibold text-emerald-200/80">
                      صافي الربح: {formatCurrencyEgp(pricing.profitAmount)}
                    </div>
                  </div>
                </div>

                {/* جدول بنود التكلفة التفصيلي */}
                <div className="overflow-hidden rounded-xl border border-slate-800">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-950 text-slate-300">
                      <tr>
                        <th className="px-3 py-2.5 font-bold">البند</th>
                        <th className="px-3 py-2.5 font-bold">التفاصيل المحسوبة</th>
                        <th className="px-3 py-2.5 text-left font-bold">التكلفة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 bg-slate-950/40">
                      {pricing.rows.map((row) => (
                        <tr key={row.key} className={row.cost === 0 ? 'opacity-50' : ''}>
                          <td className="px-3 py-2 font-bold text-slate-100">{row.label}</td>
                          <td className="px-3 py-2 text-[11px] text-slate-400">{row.detail}</td>
                          <td className="tabular-nums px-3 py-2 text-left font-extrabold text-amber-200">
                            {formatCurrencyEgp(row.cost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}
