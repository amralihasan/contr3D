import type { BrandLogoConfig } from '../store/useBrandLogoStore'

const imageCache = new Map<string, HTMLImageElement>()

/**
 * يحمّل صورة الشعار من Data URL مع كاش مؤقت في الذاكرة لتسريع المعاينة والتصدير.
 */
export function loadWatermarkImage(dataUrl: string | null): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(null)
  }

  const cached = imageCache.get(dataUrl)
  if (cached && cached.complete && (cached.naturalWidth > 0 || cached.width > 0)) {
    return Promise.resolve(cached)
  }

  return new Promise((resolve) => {
    try {
      const img = new Image()
      img.onload = () => {
        const w = img.naturalWidth || img.width
        const h = img.naturalHeight || img.height
        if (w <= 0 || h <= 0) {
          resolve(null)
          return
        }
        if (imageCache.size >= 5) {
          const firstKey = imageCache.keys().next().value
          if (firstKey) imageCache.delete(firstKey)
        }
        imageCache.set(dataUrl, img)
        resolve(img)
      }
      img.onerror = () => resolve(null)
      img.src = dataUrl
    } catch {
      resolve(null)
    }
  })
}

export interface DrawWatermarkOptions {
  /** إزاحة سفلية إضافية بالبكسل لتجنب تغطية شريط البيانات السفلية في الرسم الهندسي */
  bottomInsetPx?: number
}

/**
 * يرسم شعار العلامة التجارية فوق الـ Canvas مع الحفاظ على نسبة العرض للارتفاع وهامش أمان 2.5%.
 */
export function drawBrandLogoWatermark(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  img: HTMLImageElement | null,
  config: BrandLogoConfig,
  options?: DrawWatermarkOptions
): void {
  try {
    if (!config.enabled || !config.logoDataUrl || !img) return
    if (!Number.isFinite(canvasW) || !Number.isFinite(canvasH) || canvasW <= 0 || canvasH <= 0) {
      return
    }

    const natW = img.naturalWidth || img.width || 0
    const natH = img.naturalHeight || img.height || 0
    if (natW <= 0 || natH <= 0) return

    const sizePercent = Math.min(30, Math.max(8, config.sizePercent))
    const opacity = Math.min(1, Math.max(0.2, config.opacity))
    const aspect = natW / natH

    let drawW = Math.max(24, canvasW * (sizePercent / 100))
    let drawH = drawW / aspect

    // منع الشعارات الطولية جداً من تغطية جزء كبير من ارتفاع الصورة مع الحفاظ التام على النسبة
    const maxAllowedH = canvasH * 0.28
    if (drawH > maxAllowedH) {
      drawH = maxAllowedH
      drawW = drawH * aspect
    }

    const padX = canvasW * 0.025
    const padY = canvasH * 0.025
    const bottomInset = Math.max(0, options?.bottomInsetPx ?? 0)

    let x = padX
    let y = padY

    switch (config.position) {
      case 'top-right':
        x = canvasW - padX - drawW
        y = padY
        break
      case 'top-left':
        x = padX
        y = padY
        break
      case 'bottom-right':
        x = canvasW - padX - drawW
        y = canvasH - padY - bottomInset - drawH
        break
      case 'bottom-left':
        x = padX
        y = canvasH - padY - bottomInset - drawH
        break
    }

    ctx.save()
    ctx.globalAlpha = opacity
    ctx.drawImage(img, x, y, drawW, drawH)
    ctx.restore()
  } catch (err) {
    console.warn('Failed to render brand logo watermark:', err)
  }
}
