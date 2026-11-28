import { useMemo } from 'react'
import { useDesignStore } from '../store/useDesignStore'
import { usePricingStore, type PricingSettings } from '../store/usePricingStore'
import {
  getEffectiveEdgeBanding,
  getEffectivePanelHandle,
  getPanelCategory,
  type FurniturePanel,
} from '../types/furniture'
import { getPanelFaceSize } from './panelGeometry'
import { roundTo } from './snapping'

export interface PricingLineRow {
  key: string
  label: string
  detail: string
  cost: number
}

export interface DesignPricingBreakdown {
  panelCount: number
  wood18AreaSqm: number
  wood18AreaWithWasteSqm: number
  wood18SheetsApprox: number
  wood18Cost: number
  back6AreaSqm: number
  back6AreaWithWasteSqm: number
  back6SheetsApprox: number
  back6Cost: number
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

  let wood18AreaCm2 = 0
  let back6AreaCm2 = 0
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

    if (panel.role === 'back') {
      back6AreaCm2 += faceAreaCm2
    } else if (category !== 'base') {
      wood18AreaCm2 += faceAreaCm2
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

  const wood18WithWasteCm2 = wood18AreaCm2 * wasteMultiplier
  const back6WithWasteCm2 = back6AreaCm2 * wasteMultiplier

  const wood18SheetsRaw = wood18WithWasteCm2 / sheetAreaCm2
  const back6SheetsRaw = back6WithWasteCm2 / sheetAreaCm2
  const totalSheetsRaw = wood18SheetsRaw + back6SheetsRaw

  const wood18AreaSqm = roundTo(wood18AreaCm2 / 10000, 2)
  const wood18AreaWithWasteSqm = roundTo(wood18WithWasteCm2 / 10000, 2)
  const wood18SheetsApprox = roundTo(wood18SheetsRaw, 2)
  const wood18Cost = roundTo(wood18SheetsRaw * settings.sheetPrice18mm, 2)

  const back6AreaSqm = roundTo(back6AreaCm2 / 10000, 2)
  const back6AreaWithWasteSqm = roundTo(back6WithWasteCm2 / 10000, 2)
  const back6SheetsApprox = roundTo(back6SheetsRaw, 2)
  const back6Cost = roundTo(back6SheetsRaw * settings.backSheetPrice6mm, 2)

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
    wood18Cost + back6Cost + cuttingCost + edgeBandingCost + accessoriesCost,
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

  const totalManufacturingCost = roundTo(preLaborCost + laborCost, 2)
  const profitMarginPercent = roundTo(Math.max(0, settings.profitMarginPercent), 1)
  const profitAmount = roundTo(totalManufacturingCost * (profitMarginPercent / 100), 2)
  const suggestedSellingPrice = roundTo(totalManufacturingCost + profitAmount, 2)

  const rows: PricingLineRow[] = [
    {
      key: 'wood18',
      label: 'ألواح كونتر 18 مم',
      detail: `${wood18AreaWithWasteSqm} م² شاملة الهالك (~${wood18SheetsApprox} لوح)`,
      cost: wood18Cost,
    },
    {
      key: 'back6',
      label: 'ألواح ضهر 6 مم',
      detail: `${back6AreaWithWasteSqm} م² شاملة الهالك (~${back6SheetsApprox} لوح)`,
      cost: back6Cost,
    },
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
  ]

  return {
    panelCount: panels.length,
    wood18AreaSqm,
    wood18AreaWithWasteSqm,
    wood18SheetsApprox,
    wood18Cost,
    back6AreaSqm,
    back6AreaWithWasteSqm,
    back6SheetsApprox,
    back6Cost,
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
