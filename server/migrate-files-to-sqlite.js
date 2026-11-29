import 'dotenv/config'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DB_FILE_PATH, db, ensureDatabaseTables, toSqliteDateTime } from './db.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')
const DATA_DIR = path.join(ROOT_DIR, 'data')
const DESIGNS_DIR = path.join(DATA_DIR, 'designs')
const CUSTOM_TEMPLATES_FILE = path.join(DATA_DIR, 'custom-templates.json')

function sanitizeId(rawId) {
  if (typeof rawId !== 'string') return ''
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '')
}

async function migrate() {
  console.log(`Opening SQLite database at ${DB_FILE_PATH}...`)
  ensureDatabaseTables()

  const insertDesignStmt = db.prepare(`
    INSERT OR IGNORE INTO designs (id, name, data, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `)

  let totalFiles = 0
  let insertedCount = 0
  let skippedCount = 0
  let errorCount = 0

  if (existsSync(DESIGNS_DIR)) {
    const entries = await fs.readdir(DESIGNS_DIR, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue
      totalFiles += 1

      const safeFileId = sanitizeId(entry.name.slice(0, -5))
      const filePath = path.join(DESIGNS_DIR, entry.name)

      try {
        const raw = await fs.readFile(filePath, 'utf8')
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') {
          errorCount += 1
          console.warn(`Skipped invalid JSON object in ${entry.name}`)
          continue
        }

        const safeId = sanitizeId(parsed.id) || safeFileId
        if (!safeId) {
          errorCount += 1
          console.warn(`Skipped file without valid id: ${entry.name}`)
          continue
        }

        const now = Date.now()
        const updatedAt =
          typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) && parsed.updatedAt > 0
            ? parsed.updatedAt
            : now
        const createdAt =
          typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt) && parsed.createdAt > 0
            ? parsed.createdAt
            : updatedAt
        const name =
          typeof parsed.name === 'string' && parsed.name.trim()
            ? parsed.name.trim()
            : 'تصميم بدون اسم'

        const fullData = {
          format: 'contr3d-project',
          version: 1,
          ...parsed,
          id: safeId,
          name,
          createdAt,
          updatedAt,
          panels: Array.isArray(parsed.panels) ? parsed.panels : [],
          guides: Array.isArray(parsed.guides) ? parsed.guides : [],
        }

        const info = insertDesignStmt.run(
          safeId,
          name.slice(0, 255),
          JSON.stringify(fullData),
          toSqliteDateTime(createdAt),
          toSqliteDateTime(updatedAt)
        )

        if (info.changes > 0) {
          insertedCount += 1
          console.log(`Migrated design: ${safeId} (${name})`)
        } else {
          skippedCount += 1
          console.log(`Already exists in SQLite (kept existing): ${safeId}`)
        }
      } catch (err) {
        errorCount += 1
        console.error(`Failed to migrate ${entry.name}:`, err instanceof Error ? err.message : err)
      }
    }
  } else {
    console.log(`Directory not found (${DESIGNS_DIR}), skipping designs file scan.`)
  }

  // نقل القوالب المخصصة القديمة إلى app_settings بدون حذف الملفات
  if (existsSync(CUSTOM_TEMPLATES_FILE)) {
    try {
      const rawTemplates = await fs.readFile(CUSTOM_TEMPLATES_FILE, 'utf8')
      const parsedTemplates = JSON.parse(rawTemplates)
      if (Array.isArray(parsedTemplates) && parsedTemplates.length > 0) {
        const tplInfo = db
          .prepare(
            `INSERT OR IGNORE INTO app_settings (setting_key, setting_value, updated_at)
             VALUES (?, ?, ?)`
          )
          .run(
            'custom_templates',
            JSON.stringify(parsedTemplates),
            toSqliteDateTime(Date.now())
          )
        if (tplInfo.changes > 0) {
          console.log(`Migrated ${parsedTemplates.length} custom template(s) into app_settings.`)
        }
      }
    } catch (err) {
      console.warn('Could not migrate custom-templates.json:', err instanceof Error ? err.message : err)
    }
  }

  console.log('\n--- SQLite Migration Summary ---')
  console.log(`Database file: ${DB_FILE_PATH}`)
  console.log(`Files scanned: ${totalFiles}`)
  console.log(`Inserted into SQLite: ${insertedCount}`)
  console.log(`Skipped (already in DB): ${skippedCount}`)
  console.log(`Errors: ${errorCount}`)
  console.log('Original JSON files were preserved as backup (not deleted).')

  db.close()
}

migrate().catch((err) => {
  console.error('Migration failed:', err)
  try {
    db.close()
  } catch {
    // ignore
  }
  process.exit(1)
})

