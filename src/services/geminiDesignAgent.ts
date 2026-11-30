import {
  getPanelCategory,
  type FurniturePanel,
  type GuideLine,
  type MaterialId,
  type PanelRole,
} from '../types/furniture'
import { sanitizePanels as sanitizeStoragePanels } from '../utils/storage'

export const GEMINI_API_KEY_STORAGE_KEY = 'gemini_api_key'
export const GEMINI_MODEL_STORAGE_KEY = 'gemini_model'
export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-pro-preview'

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
])

export const GEMINI_PRESET_MODELS = [
  {
    id: 'gemini-3.1-pro-preview',
    label: 'gemini-3.1-pro-preview — (الأدق للتصاميم والصور المعقدة - مُوصى به)',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'gemini-3.8-flash — (متوازن وسريع للتصاميم الهندسية)',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'gemini-3.5-flash-lite — (الأسرع والأقل تكلفة للتصاميم البسيطة)',
  },
] as const

export interface GenerateDesignFromImageInput {
  imageBase64: string
  mimeType: string
  apiKey?: string
  model?: string
  widthCm?: number | null
  heightCm?: number | null
  depthCm?: number | null
  notes?: string
}

export interface GeneratedContr3dProject {
  format: 'contr3d-project'
  version: 1
  name: string
  panels: FurniturePanel[]
  guides: GuideLine[]
}

export function getStoredGeminiApiKey(): string {
  try {
    const localKey = window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim()
    if (localKey) return localKey
  } catch {
    // تجاهل أخطاء الوصول للتخزين المحلي
  }
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim()
  return envKey || ''
}

export function hasLocalGeminiApiKey(): boolean {
  try {
    return Boolean(window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim())
  } catch {
    return false
  }
}

export function saveGeminiApiKey(apiKey: string): void {
  const trimmed = apiKey.trim()
  try {
    if (trimmed) {
      window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed)
    } else {
      window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY)
    }
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }
}

export function getStoredGeminiModel(): string {
  try {
    const saved = window.localStorage.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim()
    if (saved) {
      if (DEPRECATED_GEMINI_MODELS.has(saved)) {
        window.localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, DEFAULT_GEMINI_MODEL)
        return DEFAULT_GEMINI_MODEL
      }
      return saved
    }
  } catch {
    // تجاهل أخطاء الوصول للتخزين المحلي
  }
  return DEFAULT_GEMINI_MODEL
}

export function saveGeminiModel(model: string): void {
  const raw = model.trim()
  const trimmed =
    !raw || DEPRECATED_GEMINI_MODELS.has(raw) ? DEFAULT_GEMINI_MODEL : raw
  try {
    window.localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, trimmed)
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }
}

const SYSTEM_PROMPT = `أنت مهندس أثاث ونجارة خشب كونتر محترف متخصص في تحويل صور الأثاث إلى نماذج ثلاثية الأبعاد دقيقة بصيغة JSON لمحرك Three.js.

المطلوب منك إرجاع كائن JSON صافي فقط (بدون أي شرح أو علامات Markdown) مطابق تماماً لهيكل "contr3d-project":
{
  "format": "contr3d-project",
  "version": 1,
  "name": "اسم القطعة بالعربي",
  "panels": [
    {
      "id": "panel_1",
      "name": "اسم اللوح بالعربي (مثل: قرصة علوية، جنب أيسر، ضهر)",
      "role": "horizontal | vertical | shelf | divider | back | hinged_door | sliding_door | drawer | tv_short_legs | plinth_base | wood_legs | metal_legs",
      "category": "panel | front | base",
      "dimensions": { "width": 120, "height": 1.8, "depth": 40 },
      "position": [0, 74.1, 0],
      "rotation": [0, 0, 0],
      "thicknessAxis": "y",
      "materialId": "light_oak",
      "edgeBanding": { "top": true, "bottom": false, "right": false, "left": false }
    }
  ],
  "guides": []
}

القواعد الهندسية الإلزامية (جميع المقاسات والإحداثيات بالسنتيمتر cm):
1. السُمك القياسي والحد الأدنى للأبعاد:
   - جميع الألواح الأساسية والأرفف والقواطع والضلف والأدراج بسُمك 1.8 سم.
   - لوح الظهر (role: "back") بسُمك 0.6 سم.
   - ممنوع منعاً باتاً توليد أي قطعة بأي بُعد (width أو height أو depth) أقل من 0.5 سم (لا ترسم خطوطاً أو أسلاكاً أو حوافاً رفيعة جداً).
2. منع الألواح المائلة والرجول الفردية:
   - قيمة rotation يجب أن تكون دائماً [0, 0, 0] لجميع العناصر بلا استثناء. يُمنع تماماً تدوير أو إمالة أي لوح بزاوية.
   - يُمنع تماماً رسم الرجول كألواح خشبية منفصلة أو أرجل فردية رفيعة/مائلة! إذا كانت القطعة في الصورة لها رجول أو قاعدة، استخدم عنصراً واحداً فقط يشمل عرض وعمق القاعدة بالكامل من نوع category: "base" و role: "tv_short_legs" (أو أحد أنواع القواعد الرسمية: "wood_legs" | "metal_legs" | "plinth_base" | "plinth_recessed" | "metal_frame" | "metal_u_legs" | "metal_x_legs" | "wood_pillars" | "wood_arch").
3. الالتزام بالأدوار الرسمية فقط:
   - يُسمح فقط باستخدام أحد الأدوار (role) الرسمية التالية ولا يُسمح باختراع أي role جديد أو استخدام "custom":
     "horizontal" | "vertical" | "shelf" | "divider" | "back" | "hinged_door" | "sliding_door" | "drawer" | "tv_short_legs" | "plinth_base" | "plinth_recessed" | "wood_legs" | "metal_legs" | "metal_frame" | "metal_u_legs" | "metal_x_legs" | "wood_pillars" | "wood_arch"
4. نظام الإحداثيات (Center Origin):
   - position = [x, y, z] هو مركز الصندوق المحيط (Center of Bounding Box) وليس الزاوية.
   - محور Y يبدأ من الأرضية Y = 0 للأعلى (+Y). أي جزء ملامس للأرض يكون y = height / 2.
   - محور X متمركز حول X = 0 (-X يسار، +X يمين).
   - الواجهة الأمامية باتجاه +Z والخلفية باتجاه -Z.
5. محور السُمك (thicknessAxis):
   - الألواح الأفقية (قرصة علوية/سفلية، رف): role = "horizontal" أو "shelf"، category = "panel"، thicknessAxis = "y"، و dimensions.height = 1.8.
   - الأجناب والقواطع الرأسية: role = "vertical" أو "divider"، category = "panel"، thicknessAxis = "x"، و dimensions.width = 1.8.
   - الظهر: role = "back"، category = "panel"، thicknessAxis = "z"، و dimensions.depth = 0.6، وموقعه عند z = -depthTotal/2 + 0.3.
   - الضلف والأدراج: role = "hinged_door" أو "sliding_door" أو "drawer"، category = "front"، thicknessAxis = "z"، و dimensions.depth = 1.8، وموقعها في الأمام عند z = depthTotal/2 - 0.9 أو أمام البدن عند z = bodyDepth/2 + 0.9.
   - القواعد والرجول: عنصر واحد فقط category = "base" (مثلاً role = "tv_short_legs" بارتفاع 5-12 سم أو "wood_legs" بارتفاع 12-20 سم).
6. منع التداخل وتطابق المفاصل:
   - لا تجعل الألواح تتقاطع أو تتداخل في نفس الحيز.
   - مثال لوحدة بعرض W=120 وعمق D=40 وارتفاع بدن H=60 على قاعدة بارتفاع B=15 (إجمالي الارتفاع 75):
     * قاعدة/رجول واحدة: role: "wood_legs", category: "base", dimensions { width: 116, height: 15, depth: 36 }, position [0, 7.5, 0], rotation [0, 0, 0]
     * قاع أفقي: dimensions { width: 120, height: 1.8, depth: 40 }, position [0, 15 + 0.9, 0], rotation [0, 0, 0]
     * قرصة علوية: dimensions { width: 120, height: 1.8, depth: 40 }, position [0, 75 - 0.9, 0], rotation [0, 0, 0]
     * جنب أيسر: dimensions { width: 1.8, height: 56.4, depth: 40 }, position [-59.1, 16.8 + 28.2, 0], rotation [0, 0, 0]
     * جنب أيمن: dimensions { width: 1.8, height: 56.4, depth: 40 }, position [59.1, 16.8 + 28.2, 0], rotation [0, 0, 0]
     * ضهر: dimensions { width: 120, height: 56.4, depth: 0.6 }, position [0, 45, -19.7], rotation [0, 0, 0]
7. الخامات المسموحة لـ materialId فقط:
   - "white" (أبيض)
   - "light_oak" (خشب فاتح / أرو)
   - "dark_walnut" (خشب غامق / جوز)
   - "e2764" (خشب فاتح E2764)
   - "e2770" (خشب بني دافئ E2770)
   - "grey" (رمادي)
   - "black" (أسود)`

function normalizeMaterial(raw: unknown): MaterialId {
  if (typeof raw !== 'string') return 'light_oak'
  const val = raw.trim().toLowerCase()
  if (val === 'white') return 'white'
  if (val === 'black') return 'black'
  if (val === 'grey' || val === 'gray') return 'grey'
  if (val === 'e2764' || val.includes('e2764')) return 'e2764'
  if (val === 'e2770' || val.includes('e2770')) return 'e2770'
  if (val === 'dark_walnut' || val === 'walnut') return 'dark_walnut'
  if (val === 'light_oak' || val === 'oak') return 'light_oak'
  return 'light_oak'
}

const SUPPORTED_AI_ROLES = new Set<string>([
  'horizontal',
  'vertical',
  'shelf',
  'divider',
  'back',
  'hinged_door',
  'sliding_door',
  'drawer',
  'plinth_base',
  'plinth_recessed',
  'wood_legs',
  'metal_legs',
  'tv_short_legs',
  'metal_frame',
  'metal_u_legs',
  'metal_x_legs',
  'wood_pillars',
  'wood_arch',
])

function resolveSupportedAiRole(raw: unknown): PanelRole | null {
  if (typeof raw !== 'string') return null
  const val = raw.trim().toLowerCase()
  if (val === 'door') return 'hinged_door'
  if (SUPPORTED_AI_ROLES.has(val)) return val as PanelRole
  return null
}

function stripJsonCodeFences(text: string): string {
  const trimmed = text.trim()
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim()
  }
  return trimmed
}

/**
 * تنظيف وتصفية مخرجات الوكيل الذكي لمنع أي أبعاد أقل من 0.5 سم أو أدوار غير مدعومة أو ألواح مائلة
 */
export function sanitizePanels(rawPanels: unknown[]): FurniturePanel[] {
  const seenIds = new Set<string>()
  const filtered: Record<string, unknown>[] = []

  for (let idx = 0; idx < rawPanels.length; idx += 1) {
    const item = rawPanels[idx]
    if (!item || typeof item !== 'object') continue
    const p = item as Record<string, unknown>

    // 1. التحقق من وجود دور رسمي مدعوم فقط (رفض العناصر الغريبة أو غير المدعومة)
    const role = resolveSupportedAiRole(p.role)
    if (!role) continue

    // 2. التحقق من صلاحية الأبعاد وتصفية أي بُعد أصغر من 0.5 سم
    const dims =
      p.dimensions && typeof p.dimensions === 'object'
        ? (p.dimensions as Record<string, unknown>)
        : null
    if (!dims) continue
    const w = dims.width
    const h = dims.height
    const d = dims.depth
    if (
      typeof w !== 'number' ||
      !Number.isFinite(w) ||
      w < 0.5 ||
      typeof h !== 'number' ||
      !Number.isFinite(h) ||
      h < 0.5 ||
      typeof d !== 'number' ||
      !Number.isFinite(d) ||
      d < 0.5
    ) {
      continue
    }

    const derivedCat = getPanelCategory({
      role,
      category:
        p.category === 'panel' || p.category === 'front' || p.category === 'base'
          ? p.category
          : undefined,
    })

    // 3. ضمان معرف فريد وصالح لكل لوح ليقبل التحديد والحذف
    let id =
      typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `ai_panel_${idx + 1}`
    while (seenIds.has(id)) {
      id = `${id}_${idx + 1}`
    }
    seenIds.add(id)

    let pos: [number, number, number] = [0, h / 2, 0]
    if (
      Array.isArray(p.position) &&
      p.position.length === 3 &&
      p.position.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      pos = [
        p.position[0] as number,
        Math.max(h / 2, p.position[1] as number),
        p.position[2] as number,
      ]
    }

    filtered.push({
      ...p,
      id,
      role,
      category: derivedCat,
      dimensions: { width: w, height: h, depth: d },
      materialId: normalizeMaterial(p.materialId),
      position: pos,
      // تصفير الدوران دائماً لمنع أي ألواح مائلة
      rotation: [0, 0, 0],
    })
  }

  return sanitizeStoragePanels(filtered)
}

function normalizeGeneratedProject(raw: unknown): GeneratedContr3dProject {
  if (!raw || typeof raw !== 'object') {
    throw new Error('استجابة الذكاء الاصطناعي لم تحتوِ على كائن JSON صالح.')
  }

  const obj = raw as Record<string, unknown>
  const rawPanels = Array.isArray(obj.panels) ? obj.panels : []
  if (rawPanels.length === 0) {
    throw new Error('لم يتمكن الذكاء الاصطناعي من استخراج ألواح من هذه الصورة، جرّب صورة أوضح.')
  }

  const cleanPanels = sanitizePanels(rawPanels)
  if (cleanPanels.length === 0) {
    throw new Error('لم تحتوي الاستجابة على ألواح صالحة بمقاسات وأدوار مدعومة، يرجى المحاولة مرة أخرى.')
  }

  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim()
      : 'تصميم بالذكاء الاصطناعي'

  return {
    format: 'contr3d-project',
    version: 1,
    name,
    panels: cleanPanels,
    guides: [],
  }
}

export async function generateDesignFromImage(
  input: GenerateDesignFromImageInput
): Promise<GeneratedContr3dProject> {
  const apiKey = input.apiKey?.trim() || getStoredGeminiApiKey()
  if (!apiKey) {
    throw new Error('يرجى إدخال مفتاح Gemini API أولاً للمتابعة.')
  }

  const dimHints: string[] = []
  if (input.widthCm && input.widthCm > 0) dimHints.push(`العرض الكلي المطلوب: ${input.widthCm} سم`)
  if (input.heightCm && input.heightCm > 0) dimHints.push(`الارتفاع الكلي المطلوب: ${input.heightCm} سم`)
  if (input.depthCm && input.depthCm > 0) dimHints.push(`العمق الكلي المطلوب: ${input.depthCm} سم`)

  const promptParts = [
    'حلّل قطعة الأثاث الموجودة في الصورة وحوّلها بدقة إلى تصميم ثلاثي الأبعاد من خشب الكونتر بصيغة contr3d-project JSON.',
  ]
  if (dimHints.length > 0) {
    promptParts.push(`المقاسات المحددة من المستخدم (التزم بها بدقة): ${dimHints.join('، ')}.`)
  } else {
    promptParts.push('قدّر المقاسات الإجمالية القياسية المناسبة لهذا النوع من الأثاث بالسنتيمتر.')
  }
  if (input.notes?.trim()) {
    promptParts.push(`ملاحظات وتعليمات إضافية من المستخدم: ${input.notes.trim()}`)
  }

  const resolvedModel = input.model?.trim() || getStoredGeminiModel() || DEFAULT_GEMINI_MODEL
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent?key=${encodeURIComponent(apiKey)}`

  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              { text: promptParts.join('\n') },
              {
                inlineData: {
                  mimeType: input.mimeType,
                  data: input.imageBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      }),
    })
  } catch {
    throw new Error('تعذر الاتصال بخدمة Gemini API. تحقق من اتصال الإنترنت ثم أعد المحاولة.')
  }

  if (!response.ok) {
    let apiErrorMsg = ''
    try {
      const errJson = (await response.json()) as { error?: { message?: string } }
      apiErrorMsg = errJson.error?.message ?? ''
    } catch {
      // تجاهل فشل قراءة تفاصيل الخطأ
    }

    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error(
        `مفتاح Gemini API غير صالح أو مرفوض (${response.status}). تأكد من المفتاح وحاول مرة أخرى.`
      )
    }
    if (response.status === 429) {
      throw new Error('تم تجاوز حد الطلبات المسموح على Gemini API مؤقتاً، انتظر لحظة ثم أعد المحاولة.')
    }
    throw new Error(apiErrorMsg || `فشل طلب التحليل من Gemini (رمز ${response.status}).`)
  }

  const payload = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const rawText = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim()

  if (!rawText) {
    throw new Error('لم يُرجع الذكاء الاصطناعي أي بيانات للتصميم. حاول بصورة أوضح.')
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(stripJsonCodeFences(rawText))
  } catch {
    throw new Error('تعذر قراءة استجابة JSON الناتجة من الذكاء الاصطناعي. يرجى المحاولة مرة أخرى.')
  }

  return normalizeGeneratedProject(parsedJson)
}
