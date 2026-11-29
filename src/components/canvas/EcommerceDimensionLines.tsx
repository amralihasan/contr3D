import { useEffect, useRef } from 'react'
import { useBrandLogoStore } from '../../store/useBrandLogoStore'
import type { DimensionPlacement } from '../../types/furniture'
import {
  DEFAULT_DIMENSION_PLACEMENT,
  drawEcommerceDimensionsOnCanvas,
  type EcommerceCaptureSnapshot,
} from '../../utils/ecommerceExport'
import { drawBrandLogoWatermark, loadWatermarkImage } from '../../utils/logoWatermark'

interface EcommerceDimensionLinesProps {
  snapshot: EcommerceCaptureSnapshot | null
  showInternalDimensions: boolean
  dimensionPlacement?: DimensionPlacement
  onRenderError?: (message: string | null) => void
}

export function EcommerceDimensionLines({
  snapshot,
  showInternalDimensions,
  dimensionPlacement = DEFAULT_DIMENSION_PLACEMENT,
  onRenderError,
}: EcommerceDimensionLinesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const logoConfig = useBrandLogoStore((s) => s.config)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !snapshot) return
    let cancelled = false

    // 1. رسم التصميم الـ 3D وخطوط المقاسات فوراً وبشكل مستقل
    try {
      if (snapshot.width <= 0 || snapshot.height <= 0) {
        throw new Error('أبعاد صورة المعاينة غير صالحة.')
      }
      canvas.width = snapshot.width
      canvas.height = snapshot.height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        throw new Error('تعذر تهيئة Canvas للمعاينة.')
      }

      drawEcommerceDimensionsOnCanvas(
        ctx,
        snapshot,
        showInternalDimensions,
        dimensionPlacement
      )
      onRenderError?.(null)
    } catch (err) {
      console.error('Failed to render ecommerce preview canvas:', err)
      onRenderError?.(
        err instanceof Error ? err.message : 'حدث خطأ أثناء رسم صورة المعاينة.'
      )
      return
    }

    // 2. تحميل ورسم شعار العلامة التجارية بعد التصميم داخل try/catch مستقل تماماً
    if (logoConfig.enabled && logoConfig.logoDataUrl) {
      void (async () => {
        try {
          const logoImg = await loadWatermarkImage(logoConfig.logoDataUrl)
          if (cancelled || !logoImg) return

          const activeCanvas = canvasRef.current
          if (!activeCanvas) return
          const ctx = activeCanvas.getContext('2d')
          if (!ctx) return

          drawEcommerceDimensionsOnCanvas(
            ctx,
            snapshot,
            showInternalDimensions,
            dimensionPlacement
          )
          drawBrandLogoWatermark(ctx, snapshot.width, snapshot.height, logoImg, logoConfig)
        } catch (logoErr) {
          console.warn('Skipped logo watermark in preview due to load/draw error:', logoErr)
        }
      })()
    }

    return () => {
      cancelled = true
    }
  }, [snapshot, showInternalDimensions, dimensionPlacement, logoConfig, onRenderError])

  if (!snapshot) return null

  return (
    <canvas
      ref={canvasRef}
      className="h-full w-full object-contain"
      aria-label="معاينة صورة المقاسات للمتجر"
    />
  )
}
