import 'dotenv/config'
import express from 'express'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DB_FILE_PATH, db, ensureDatabaseTables, toSqliteDateTime } from './db.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT_DIR, 'dist')

const PORT = Number(process.env.PORT) || 3001
const CUSTOM_TEMPLATES_SETTING_KEY = 'custom_templates'

ensureDatabaseTables()

function sanitizeId(rawId) {
  if (typeof rawId !== 'string') return ''
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '')
}

function sanitizeSettingKey(rawKey) {
  if (typeof rawKey !== 'string') return ''
  return rawKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 191)
}

function parseJsonColumn(raw) {
  if (typeof raw === 'string') {
    return JSON.parse(raw)
  }
  if (raw && typeof raw === 'object') {
    return raw
  }
  return null
}

function toTimestampMs(val, fallback) {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val
  }
  if (val instanceof Date && Number.isFinite(val.getTime())) {
    return val.getTime()
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return fallback
}

function normalizeDesignRow(row) {
  const parsed = parseJsonColumn(row.data)
  if (!parsed || typeof parsed !== 'object') return null

  const safeId = sanitizeId(row.id) || sanitizeId(parsed.id)
  if (!safeId) return null

  const fallbackUpdated = toTimestampMs(row.updated_at, 0)
  const updatedAt = toTimestampMs(parsed.updatedAt, fallbackUpdated)
  const fallbackCreated = toTimestampMs(row.created_at, updatedAt)
  const createdAt = toTimestampMs(parsed.createdAt, fallbackCreated)
  const name =
    typeof parsed.name === 'string' && parsed.name.trim()
      ? parsed.name.trim()
      : typeof row.name === 'string' && row.name.trim()
        ? row.name.trim()
        : 'تصميم بدون اسم'

  return {
    ...parsed,
    id: safeId,
    name,
    createdAt,
    updatedAt,
    panels: Array.isArray(parsed.panels) ? parsed.panels : [],
    guides: Array.isArray(parsed.guides) ? parsed.guides : [],
  }
}

function toDesignSummary(record) {
  const updatedAt =
    typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
      ? record.updatedAt
      : 0
  const createdAt =
    typeof record.createdAt === 'number' &&
    Number.isFinite(record.createdAt) &&
    record.createdAt > 0
      ? record.createdAt
      : updatedAt

  return {
    id: record.id,
    name: typeof record.name === 'string' && record.name.trim() ? record.name : 'تصميم بدون اسم',
    createdAt,
    updatedAt,
    panelsCount: Array.isArray(record.panels) ? record.panels.length : 0,
    thumbnail:
      typeof record.thumbnail === 'string' && record.thumbnail.startsWith('data:image/')
        ? record.thumbnail
        : undefined,
  }
}

const stmtSelectAllDesigns = db.prepare(
  'SELECT id, name, data, created_at, updated_at FROM designs ORDER BY updated_at DESC'
)
const stmtSelectDesignById = db.prepare(
  'SELECT id, name, data, created_at, updated_at FROM designs WHERE id = ? LIMIT 1'
)
const stmtUpsertDesign = db.prepare(`
  INSERT INTO designs (id, name, data, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    data = excluded.data,
    updated_at = excluded.updated_at
`)
const stmtDeleteDesign = db.prepare('DELETE FROM designs WHERE id = ?')

const stmtSelectSetting = db.prepare(
  'SELECT setting_value, updated_at FROM app_settings WHERE setting_key = ? LIMIT 1'
)
const stmtUpsertSetting = db.prepare(`
  INSERT INTO app_settings (setting_key, setting_value, updated_at)
  VALUES (?, ?, ?)
  ON CONFLICT(setting_key) DO UPDATE SET
    setting_value = excluded.setting_value,
    updated_at = excluded.updated_at
`)

function readSettingFromDb(key) {
  const row = stmtSelectSetting.get(key)
  if (!row) return null
  return {
    value: parseJsonColumn(row.setting_value),
    updatedAt: toTimestampMs(row.updated_at, Date.now()),
  }
}

function writeSettingToDb(key, value, updatedAtMs = Date.now()) {
  const safeMs = toTimestampMs(updatedAtMs, Date.now())
  stmtUpsertSetting.run(key, JSON.stringify(value), toSqliteDateTime(safeMs))
  return safeMs
}

function readCustomTemplatesList() {
  try {
    const entry = readSettingFromDb(CUSTOM_TEMPLATES_SETTING_KEY)
    if (!entry || !Array.isArray(entry.value)) return []
    return entry.value
  } catch {
    return []
  }
}

const app = express()
app.use(express.json({ limit: '50mb' }))

app.get('/api/health', (_req, res) => {
  try {
    db.prepare('SELECT 1 AS ok').get()
    res.json({ ok: true, db: 'sqlite' })
  } catch (err) {
    console.error('Database health check failed:', err)
    res.status(500).json({ ok: false, error: 'تعذر الوصول إلى قاعدة بيانات SQLite.' })
  }
})

// 1. جلب قائمة التصاميم المحفوظة من SQLite مرتبة بالأحدث
app.get('/api/designs', (_req, res) => {
  try {
    const rows = stmtSelectAllDesigns.all()
    const summaries = []
    for (const row of rows) {
      try {
        const record = normalizeDesignRow(row)
        if (record) summaries.push(toDesignSummary(record))
      } catch {
        // تجاهل أي سجل تالف
      }
    }
    summaries.sort((a, b) => b.updatedAt - a.updatedAt)
    res.json({ designs: summaries })
  } catch (err) {
    console.error('Failed to list designs:', err)
    res.status(500).json({ error: 'تعذر قراءة قائمة التصاميم من قاعدة البيانات.' })
  }
})

// 1ب. تنزيل نسخة احتياطية كاملة لكل التصاميم والقوالب المخصصة في ملف واحد
app.get('/api/designs/backup', (_req, res) => {
  try {
    const rows = stmtSelectAllDesigns.all()
    const designs = []
    for (const row of rows) {
      try {
        const record = normalizeDesignRow(row)
        if (record) designs.push(record)
      } catch {
        // تجاهل السجل التالف
      }
    }
    designs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))

    const customTemplates = readCustomTemplatesList()
    const dateStr = new Date().toISOString().slice(0, 10)

    const payload = {
      format: 'contr3d-backup',
      exportedAt: Date.now(),
      totalDesigns: designs.length,
      designs,
      customTemplates,
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="designs-backup-${dateStr}.json"`
    )
    res.send(JSON.stringify(payload, null, 2))
  } catch (err) {
    console.error('Failed to export backup:', err)
    res.status(500).json({ error: 'تعذر تجهيز النسخة الاحتياطية من قاعدة البيانات.' })
  }
})

// 2. جلب بيانات تصميم كامل بواسطة ID
app.get('/api/designs/:id', (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
    return
  }

  try {
    const row = stmtSelectDesignById.get(safeId)
    if (!row) {
      res.status(404).json({ error: 'التصميم غير موجود.' })
      return
    }

    const record = normalizeDesignRow(row)
    if (!record) {
      res.status(404).json({ error: 'التصميم غير موجود.' })
      return
    }

    res.json({ design: record })
  } catch (err) {
    console.error('Failed to read design:', err)
    res.status(500).json({ error: 'تعذر تحميل بيانات التصميم من قاعدة البيانات.' })
  }
})

function handleUpsertDesign(req, res, forcedId) {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const now = Date.now()

    const requestedId = forcedId ?? sanitizeId(body.id)
    if (forcedId && forcedId !== req.params.id) {
      res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
      return
    }

    const safeId =
      requestedId || `design_${now}_${Math.random().toString(36).slice(2, 7)}`
    if (!safeId) {
      res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
      return
    }

    let existing = null
    const existingRow = stmtSelectDesignById.get(safeId)
    if (existingRow) {
      try {
        existing = normalizeDesignRow(existingRow)
      } catch {
        existing = null
      }
    }

    const cleanName =
      typeof body.name === 'string' && body.name.trim().length > 0
        ? body.name.trim()
        : existing && typeof existing.name === 'string' && existing.name.trim()
          ? existing.name.trim()
          : 'تصميم بدون اسم'

    const existingCreatedAt =
      existing &&
      typeof existing.createdAt === 'number' &&
      Number.isFinite(existing.createdAt) &&
      existing.createdAt > 0
        ? existing.createdAt
        : existing &&
            typeof existing.updatedAt === 'number' &&
            Number.isFinite(existing.updatedAt) &&
            existing.updatedAt > 0
          ? existing.updatedAt
          : null

    const bodyCreatedAt =
      typeof body.createdAt === 'number' &&
      Number.isFinite(body.createdAt) &&
      body.createdAt > 0
        ? body.createdAt
        : null

    const createdAt = existingCreatedAt ?? bodyCreatedAt ?? now
    const updatedAt = now

    const thumbnail =
      typeof body.thumbnail === 'string' && body.thumbnail.startsWith('data:image/')
        ? body.thumbnail
        : existing && typeof existing.thumbnail === 'string'
          ? existing.thumbnail
          : undefined

    const record = {
      format: 'contr3d-project',
      version: 1,
      id: safeId,
      name: cleanName,
      createdAt,
      updatedAt,
      panels: Array.isArray(body.panels) ? body.panels : [],
      guides: Array.isArray(body.guides) ? body.guides : [],
      ...(thumbnail ? { thumbnail } : {}),
    }

    stmtUpsertDesign.run(
      safeId,
      cleanName.slice(0, 255),
      JSON.stringify(record),
      toSqliteDateTime(createdAt),
      toSqliteDateTime(updatedAt)
    )

    res.status(existing ? 200 : 201).json({
      design: record,
      summary: toDesignSummary(record),
    })
  } catch (err) {
    console.error('Failed to save design:', err)
    res.status(500).json({ error: 'تعذر حفظ التصميم في قاعدة البيانات.' })
  }
}

// 3. حفظ تصميم جديد أو تحديثه في SQLite
app.post('/api/designs', (req, res) => {
  handleUpsertDesign(req, res, null)
})

// 3ب. استعادة نسخة احتياطية كاملة إلى SQLite داخل Transaction
app.post('/api/designs/restore', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    if (!Array.isArray(body.designs)) {
      res.status(400).json({
        error: 'بيانات النسخة الاحتياطية غير صالحة: لا تحتوي على مصفوفة تصاميم.',
      })
      return
    }

    const now = Date.now()

    const runRestore = db.transaction(() => {
      let restoredCount = 0

      for (let idx = 0; idx < body.designs.length; idx += 1) {
        const item = body.designs[idx]
        if (!item || typeof item !== 'object') continue

        const rawId = sanitizeId(item.id)
        const safeId =
          rawId || `design_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`
        if (!safeId) continue

        let existing = null
        const existingRow = stmtSelectDesignById.get(safeId)
        if (existingRow) {
          try {
            existing = normalizeDesignRow(existingRow)
          } catch {
            existing = null
          }
        }

        const cleanName =
          typeof item.name === 'string' && item.name.trim().length > 0
            ? item.name.trim()
            : existing && typeof existing.name === 'string' && existing.name.trim()
              ? existing.name.trim()
              : 'مشروع مستعاد'

        const existingCreatedAt =
          existing &&
          typeof existing.createdAt === 'number' &&
          Number.isFinite(existing.createdAt) &&
          existing.createdAt > 0
            ? existing.createdAt
            : null

        const itemCreatedAt =
          typeof item.createdAt === 'number' &&
          Number.isFinite(item.createdAt) &&
          item.createdAt > 0
            ? item.createdAt
            : null

        const itemUpdatedAt =
          typeof item.updatedAt === 'number' &&
          Number.isFinite(item.updatedAt) &&
          item.updatedAt > 0
            ? item.updatedAt
            : now

        const createdAt = existingCreatedAt ?? itemCreatedAt ?? itemUpdatedAt
        const updatedAt = itemUpdatedAt

        const thumbnail =
          typeof item.thumbnail === 'string' && item.thumbnail.startsWith('data:image/')
            ? item.thumbnail
            : existing && typeof existing.thumbnail === 'string'
              ? existing.thumbnail
              : undefined

        const record = {
          format: 'contr3d-project',
          version: 1,
          id: safeId,
          name: cleanName,
          createdAt,
          updatedAt,
          panels: Array.isArray(item.panels) ? item.panels : [],
          guides: Array.isArray(item.guides) ? item.guides : [],
          ...(thumbnail ? { thumbnail } : {}),
        }

        stmtUpsertDesign.run(
          safeId,
          cleanName.slice(0, 255),
          JSON.stringify(record),
          toSqliteDateTime(createdAt),
          toSqliteDateTime(updatedAt)
        )
        restoredCount += 1
      }

      let customTemplatesRestored = 0
      if (Array.isArray(body.customTemplates) && body.customTemplates.length > 0) {
        const existingTemplates = readCustomTemplatesList()
        const mergedMap = new Map()
        for (const tpl of existingTemplates) {
          if (tpl && typeof tpl === 'object' && typeof tpl.id === 'string') {
            mergedMap.set(tpl.id, tpl)
          }
        }
        for (const tpl of body.customTemplates) {
          if (tpl && typeof tpl === 'object' && typeof tpl.id === 'string' && typeof tpl.name === 'string') {
            mergedMap.set(tpl.id, tpl)
            customTemplatesRestored += 1
          }
        }
        const mergedList = Array.from(mergedMap.values()).sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        )
        writeSettingToDb(CUSTOM_TEMPLATES_SETTING_KEY, mergedList)
      }

      return { restoredCount, customTemplatesRestored }
    })

    const summary = runRestore()
    res.json(summary)
  } catch (err) {
    console.error('Failed to restore designs backup:', err)
    res.status(500).json({ error: 'تعذر استعادة النسخة الاحتياطية على السيرفر.' })
  }
})

app.put('/api/designs/:id', (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
    return
  }
  handleUpsertDesign(req, res, safeId)
})

// 4. حذف تصميم من قاعدة البيانات
app.delete('/api/designs/:id', (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
    return
  }

  try {
    const info = stmtDeleteDesign.run(safeId)
    if (info.changes === 0) {
      res.status(404).json({ error: 'التصميم غير موجود أو تم حذفه مسبقاً.' })
      return
    }
    res.json({ ok: true, id: safeId })
  } catch (err) {
    console.error('Failed to delete design:', err)
    res.status(500).json({ error: 'تعذر حذف التصميم من قاعدة البيانات.' })
  }
})

// 5. القوالب المخصصة عبر جدول app_settings في SQLite
app.get('/api/custom-templates', (_req, res) => {
  try {
    const templates = readCustomTemplatesList()
    res.json({ templates })
  } catch (err) {
    console.error('Failed to read custom templates:', err)
    res.status(500).json({ error: 'تعذر قراءة القوالب المخصصة من قاعدة البيانات.' })
  }
})

app.post('/api/custom-templates', (req, res) => {
  try {
    const template = req.body && typeof req.body === 'object' ? req.body : null
    if (!template || typeof template.id !== 'string' || typeof template.name !== 'string') {
      res.status(400).json({ error: 'بيانات القالب المخصص غير صالحة.' })
      return
    }
    const existing = readCustomTemplatesList()
    const nextList = [template, ...existing.filter((t) => t && t.id !== template.id)]
    writeSettingToDb(CUSTOM_TEMPLATES_SETTING_KEY, nextList)
    res.status(201).json({ template, templates: nextList })
  } catch (err) {
    console.error('Failed to save custom template:', err)
    res.status(500).json({ error: 'تعذر حفظ القالب المخصص في قاعدة البيانات.' })
  }
})

app.delete('/api/custom-templates/:id', (req, res) => {
  try {
    const safeId = sanitizeId(req.params.id)
    if (!safeId || safeId !== req.params.id) {
      res.status(400).json({ error: 'معرّف القالب غير صالح.' })
      return
    }
    const existing = readCustomTemplatesList()
    const nextList = existing.filter((t) => t && t.id !== safeId)
    writeSettingToDb(CUSTOM_TEMPLATES_SETTING_KEY, nextList)
    res.json({ ok: true, templates: nextList })
  } catch (err) {
    console.error('Failed to delete custom template:', err)
    res.status(500).json({ error: 'تعذر حذف القالب المخصص.' })
  }
})

// 6. نقاط نهاية إعدادات التطبيق (app_settings)
app.get('/api/settings/:key', (req, res) => {
  const safeKey = sanitizeSettingKey(req.params.key)
  if (!safeKey || safeKey !== req.params.key) {
    res.status(400).json({ error: 'مفتاح الإعدادات غير صالح.' })
    return
  }

  try {
    const entry = readSettingFromDb(safeKey)
    if (!entry) {
      res.json({ key: safeKey, value: null, exists: false })
      return
    }
    res.json({
      key: safeKey,
      value: entry.value,
      exists: true,
      updatedAt: entry.updatedAt,
    })
  } catch (err) {
    console.error(`Failed to read setting "${safeKey}":`, err)
    res.status(500).json({ error: 'تعذر قراءة الإعدادات من قاعدة البيانات.' })
  }
})

app.put('/api/settings/:key', (req, res) => {
  const safeKey = sanitizeSettingKey(req.params.key)
  if (!safeKey || safeKey !== req.params.key) {
    res.status(400).json({ error: 'مفتاح الإعدادات غير صالح.' })
    return
  }

  const body = req.body && typeof req.body === 'object' ? req.body : null
  const value = body && 'value' in body ? body.value : body
  if (value === undefined || value === null || typeof value !== 'object') {
    res.status(400).json({ error: 'بيانات الإعدادات المرسلة غير صالحة.' })
    return
  }

  try {
    const updatedAt = writeSettingToDb(safeKey, value)
    res.json({ ok: true, key: safeKey, value, updatedAt })
  } catch (err) {
    console.error(`Failed to save setting "${safeKey}":`, err)
    res.status(500).json({ error: 'تعذر حفظ الإعدادات في قاعدة البيانات.' })
  }
})

// معالجة أخطاء حجم الملف أو صيغة JSON غير الصالحة برد JSON واضح
app.use((err, _req, res, next) => {
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({ error: 'حجم البيانات أكبر من الحد المسموح (50 ميجابايت).' })
    return
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'تنسيق بيانات JSON المرسلة غير صالح.' })
    return
  }
  next(err)
})

// تقديم واجهة الإنتاج المبنية في مجلد dist/ على نفس البورت
if (existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR))
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      next()
      return
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'))
  })
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Contr3D Server (SQLite: ${DB_FILE_PATH}) running on http://localhost:${PORT}`)
})
