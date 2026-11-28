import 'dotenv/config'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')

const rawDbPath = process.env.SQLITE_DB_PATH?.trim() || 'data/contr3d.db'
export const DB_FILE_PATH = path.isAbsolute(rawDbPath)
  ? rawDbPath
  : path.resolve(ROOT_DIR, rawDbPath)

fs.mkdirSync(path.dirname(DB_FILE_PATH), { recursive: true })

export const db = new Database(DB_FILE_PATH)
db.pragma('journal_mode = WAL')
db.pragma('busy_timeout = 5000')

export function toSqliteDateTime(ms = Date.now()) {
  const safeMs = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : Date.now()
  return new Date(safeMs).toISOString()
}

export function ensureDatabaseTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS designs (
      id TEXT NOT NULL PRIMARY KEY,
      name TEXT NOT NULL,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_designs_updated_at ON designs (updated_at);

    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key TEXT NOT NULL PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
}
