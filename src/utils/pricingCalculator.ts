import { useMemo } from 'react'
import { MATERIALS } from '../constants/materials'
import { useDesignStore } from '../store/useDesignStore'
import { usePricingStore, type PricingSettings } from '../store/usePricingStore'
import {
  getEffectiveEdgeBanding,
  getEffectivePanelHandle,
  getPanelCategory,
  type FurniturePanel,
  type MaterialId,
} from '../types/furniture'
import { getPanelFaceSize } from './panelGeometry'
import { roundTo } from './snapping'

export type SheetThicknessKey = '6mm' | '8mm' | '18mm' | '22mm'

export interface SheetThicknessSummary {
  key: SheetThicknessKey
  label: string
  materialLabels: string[]
  areaSqm: number
  areaWithWasteSqm: number
  sheetsApprox: number
  unitPrice: number
  cost: number
}

export interface PricingLineRow {
  key: string
  label: string
  detail: string
  cost: number
}

export interface DesignPricingBreakdown {
  panelCount: number
  sheetGroups: SheetThicknessSummary[]
  totalWoodCost: number
  totalSheetsApprox: number
  cuttingCost: number
  edgeBandingMeters: number
  edgeBandingCost: number
  doorCount: number
  hingeCount: number
  hingesCost: number
  drawerCount: number
  drawerSlidesCost: number
  handleCount: number
  handlesCost: number
  hasBase: boolean
  legsCost: number
  consumablesCost: number
  accessoriesCost: number
  laborCost: number
  marketingCost: number
  packagingCost: number
  shippingCost: number
  fixedProductCosts: number
  totalManufacturingCost: number
  profitMarginPercent: number
  profitAmount: number
  suggestedSellingPrice: number
  rows: PricingLineRow[]
}

export function formatCurrencyEgp(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe)} ج.م`
}

function getEffectivePanelThicknessCm(panel: FurniturePanel): number {
  const { thickness } = getPanelFaceSize(panel.dimensions, panel.thicknessAxis)
  if (Number.isFinite(thickness) && thickness > 0) {
    return thickness
  }
  return Math.min(
    panel.dimensions.width,
    panel.dimensions.height,
    panel.dimensions.depth
  )
}

function classifyThicknessBucket(thicknessCm: number): SheetThicknessKey {
  if (thicknessCm <= 0.7) return '6mm'
  if (thicknessCm <= 1.2) return '8mm'
  if (thicknessCm <= 2.0) return '18mm'
  return '22mm'
}

const SHEET_BUCKET_META: {
  key: SheetThicknessKey
  label: string
  priceKey: keyof Pick<
    PricingSettings,
    'backSheetPrice6mm' | 'sheetPrice8mm' | 'sheetPrice18mm' | 'sheetPrice22mm'
  >
}[] = [
  { key: '6mm', label: 'ألواح 6 مم (0.6 سم)', priceKey: 'backSheetPrice6mm' },
  { key: '8mm', label: 'ألواح 8 مم (0.8 سم)', priceKey: 'sheetPrice8mm' },
  { key: '18mm', label: 'ألواح 18 مم (1.8 سم)', priceKey: 'sheetPrice18mm' },
  { key: '22mm', label: 'ألواح 22 مم (2.2 سم)', priceKey: 'sheetPrice22mm' },
]

function getEdgeMetersForPanel(panel: FurniturePanel): number {
  const eb = getEffectiveEdgeBanding(panel)
  const { width, height, depth } = panel.dimensions
  let primaryCm = width
  let secondaryCm = height
  if (panel.thicknessAxis === 'y') {
    primaryCm = width
    secondaryCm = depth
  } else if (panel.thicknessAxis === 'x') {
    primaryCm = height
    secondaryCm = depth
  }
  const cm =
    (eb.top ? primaryCm : 0) +
    (eb.bottom ? primaryCm : 0) +
    (eb.right ? secondaryCm : 0) +
    (eb.left ? secondaryCm : 0)
  return cm / 100
}

export function calculateDesignPricing(
  panels: FurniturePanel[],
  settings: PricingSettings
): DesignPricingBreakdown {
  const sheetAreaCm2 = Math.max(100, settings.sheetWidth * settings.sheetHeight)
  const wasteMultiplier = 1 + Math.max(0, settings.wastePercent) / 100

  const areaByBucketCm2: Record<SheetThicknessKey, number> = {
    '6mm': 0,
    '8mm': 0,
    '18mm': 0,
    '22mm': 0,
  }
  const materialsByBucket: Record<SheetThicknessKey, Set<MaterialId>> = {
    '6mm': new Set<MaterialId>(),
    '8mm': new Set<MaterialId>(),
    '18mm': new Set<MaterialId>(),
    '22mm': new Set<MaterialId>(),
  }

  let edgeMetersRaw = 0
  let doorCount = 0
  let hingeCount = 0
  let drawerCount = 0
  let handleCount = 0
  let hasBase = false

  for (const panel of panels) {
    const category = getPanelCategory(panel)
    const { faceW, faceH } = getPanelFaceSize(panel.dimensions, panel.thicknessAxis)
    const faceAreaCm2 = Math.max(0, faceW * faceH)

    if (category !== 'base') {
      const thicknessCm = getEffectivePanelThicknessCm(panel)
      const bucket = classifyThicknessBucket(thicknessCm)
      areaByBucketCm2[bucket] += faceAreaCm2
      materialsByBucket[bucket].add(panel.materialId)
    }

    edgeMetersRaw += getEdgeMetersForPanel(panel)

    const roleStr = panel.role as string
    const handleCfg = getEffectivePanelHandle(panel)

    if (panel.role === 'hinged_door' || roleStr === 'door') {
      doorCount += 1
      hingeCount += panel.dimensions.height > 120 ? 3 : 2
      if (handleCfg.type !== 'none') {
        handleCount += 1
      }
    } else if (panel.role === 'sliding_door') {
      doorCount += 1
      if (handleCfg.type !== 'none') {
        handleCount += 1
      }
    } else if (panel.role === 'drawer') {
      drawerCount += 1
      if (handleCfg.type !== 'none') {
        handleCount += 1
      }
    }

    if (category === 'base') {
      hasBase = true
    }
  }

  let totalSheetsRaw = 0
  let totalWoodCostRaw = 0
  const sheetGroups: SheetThicknessSummary[] = []

  for (const meta of SHEET_BUCKET_META) {
    const rawAreaCm2 = areaByBucketCm2[meta.key]
    if (rawAreaCm2 <= 0) continue

    const withWasteCm2 = rawAreaCm2 * wasteMultiplier
    const sheetsRaw = withWasteCm2 / sheetAreaCm2
    const unitPrice = settings[meta.priceKey]
    const cost = roundTo(sheetsRaw * unitPrice, 2)

    totalSheetsRaw += sheetsRaw
    totalWoodCostRaw += cost

    sheetGroups.push({
      key: meta.key,
      label: meta.label,
      materialLabels: Array.from(materialsByBucket[meta.key]).map(
        (matId) => MATERIALS[matId]?.label ?? matId
      ),
      areaSqm: roundTo(rawAreaCm2 / 10000, 2),
      areaWithWasteSqm: roundTo(withWasteCm2 / 10000, 2),
      sheetsApprox: roundTo(sheetsRaw, 2),
      unitPrice,
      cost,
    })
  }

  const totalWoodCost = roundTo(totalWoodCostRaw, 2)
  const totalSheetsApprox = roundTo(totalSheetsRaw, 2)
  const cuttingCost = roundTo(totalSheetsRaw * settings.cuttingPricePerSheet, 2)

  const edgeBandingMeters = roundTo(edgeMetersRaw, 2)
  const edgeBandingCost = roundTo(edgeBandingMeters * settings.edgeBandingPricePerMeter, 2)

  const hingesCost = roundTo(hingeCount * settings.hingePrice, 2)
  const drawerSlidesCost = roundTo(drawerCount * settings.drawerSlidePrice, 2)
  const handlesCost = roundTo(handleCount * settings.handlePrice, 2)
  const legsCost = hasBase ? roundTo(settings.legSetPrice, 2) : 0
  const consumablesCost = panels.length > 0 ? roundTo(settings.consumablesFixed, 2) : 0

  const accessoriesCost = roundTo(
    hingesCost + drawerSlidesCost + handlesCost + legsCost + consumablesCost,
    2
  )

  const preLaborCost = roundTo(
    totalWoodCost + cuttingCost + edgeBandingCost + accessoriesCost,
    2
  )

  let laborCost = 0
  if (panels.length > 0) {
    if (settings.laborMode === 'per_sheet') {
      laborCost = roundTo(totalSheetsRaw * settings.laborValue, 2)
    } else if (settings.laborMode === 'percentage') {
      laborCost = roundTo(preLaborCost * (settings.laborValue / 100), 2)
    } else {
      laborCost = roundTo(settings.laborValue, 2)
    }
  }

  const marketingCost =
    panels.length > 0 ? roundTo(Math.max(0, settings.marketingCost), 2) : 0
  const packagingCost =
    panels.length > 0 ? roundTo(Math.max(0, settings.packagingCost), 2) : 0
  const shippingCost =
    panels.length > 0 ? roundTo(Math.max(0, settings.shippingCost), 2) : 0
  const fixedProductCosts = roundTo(marketingCost + packagingCost + shippingCost, 2)

  const totalManufacturingCost = roundTo(preLaborCost + laborCost + fixedProductCosts, 2)
  const profitMarginPercent = roundTo(Math.max(0, settings.profitMarginPercent), 1)
  const profitAmount = roundTo(totalManufacturingCost * (profitMarginPercent / 100), 2)
  const suggestedSellingPrice = roundTo(totalManufacturingCost + profitAmount, 2)

  const woodRows: PricingLineRow[] = sheetGroups.map((g) => ({
    key: `wood_${g.key}`,
    label: g.label,
    detail: `${g.materialLabels.length > 0 ? `${g.materialLabels.join(' + ')} · ` : ''}${g.areaWithWasteSqm} م² شاملة الهالك (~${g.sheetsApprox} لوح)`,
    cost: g.cost,
  }))

  const rows: PricingLineRow[] = [
    ...woodRows,
    {
      key: 'cutting',
      label: 'تكلفة التقطيع',
      detail: `~${totalSheetsApprox} لوح × ${settings.cuttingPricePerSheet} ج.م`,
      cost: cuttingCost,
    },
    {
      key: 'edgeBanding',
      label: 'شريط الحرف واللزق',
      detail: `${edgeBandingMeters} متر × ${settings.edgeBandingPricePerMeter} ج.م`,
      cost: edgeBandingCost,
    },
    {
      key: 'hinges',
      label: 'مفصلات الضلف',
      detail: `${hingeCount} مفصلة (${doorCount} ضلفة)`,
      cost: hingesCost,
    },
    {
      key: 'slides',
      label: 'مجاري الأدراج',
      detail: `${drawerCount} طقم × ${settings.drawerSlidePrice} ج.م`,
      cost: drawerSlidesCost,
    },
    {
      key: 'handles',
      label: 'المقابض',
      detail: `${handleCount} مقبض × ${settings.handlePrice} ج.م`,
      cost: handlesCost,
    },
    {
      key: 'legs',
      label: 'طقم الرجول / القاعدة',
      detail: hasBase ? 'مضمن قاعدة أو طقم رجول' : 'لا توجد قاعدة',
      cost: legsCost,
    },
    {
      key: 'consumables',
      label: 'مسامير وغراء وتغليف',
      detail: panels.length > 0 ? 'مبلغ ثابت للتشطيب والتغليف' : 'المشهد فارغ',
      cost: consumablesCost,
    },
    {
      key: 'labor',
      label: 'المصنعية والتجميع',
      detail:
        settings.laborMode === 'per_sheet'
          ? `~${totalSheetsApprox} لوح × ${settings.laborValue} ج.م`
          : settings.laborMode === 'percentage'
            ? `${settings.laborValue}% من التكلفة`
            : 'مبلغ ثابت',
      cost: laborCost,
    },
    ...(marketingCost > 0
      ? [
          {
            key: 'marketing',
            label: 'التسويق',
            detail: 'تكلفة ثابتة لكل منتج',
            cost: marketingCost,
          },
        ]
      : []),
    ...(packagingCost > 0
      ? [
          {
            key: 'packaging',
            label: 'التغليف',
            detail: 'تكلفة ثابتة لكل منتج',
            cost: packagingCost,
          },
        ]
      : []),
    ...(shippingCost > 0
      ? [
          {
            key: 'shipping',
            label: 'الشحن',
            detail: 'تكلفة ثابتة لكل منتج',
            cost: shippingCost,
          },
        ]
      : []),
  ]

  return {
    panelCount: panels.length,
    sheetGroups,
    totalWoodCost,
    totalSheetsApprox,
    cuttingCost,
    edgeBandingMeters,
    edgeBandingCost,
    doorCount,
    hingeCount,
    hingesCost,
    drawerCount,
    drawerSlidesCost,
    handleCount,
    handlesCost,
    hasBase,
    legsCost,
    consumablesCost,
    accessoriesCost,
    laborCost,
    marketingCost,
    packagingCost,
    shippingCost,
    fixedProductCosts,
    totalManufacturingCost,
    profitMarginPercent,
    profitAmount,
    suggestedSellingPrice,
    rows,
  }
}

export function useLiveDesignPricing(): DesignPricingBreakdown {
  const panels = useDesignStore((s) => s.panels)
  const settings = usePricingStore((s) => s.settings)
  return useMemo(() => calculateDesignPricing(panels, settings), [panels, settings])
}
