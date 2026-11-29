import 'dotenv/config'
import Database from 'better-sqlite3'
import mysql from 'mysql2/promise'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword } from './auth.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')

export const DEFAULT_WORKSPACE_ID = 'ws_main_default'
export const DEFAULT_WORKSPACE_NAME = 'مساحة العمل الرئيسية'
export const DEFAULT_ADMIN_ID = 'usr_admin_default'

const DB_HOST = process.env.DB_HOST?.trim() || ''
const DB_CLIENT = process.env.DB_CLIENT?.trim().toLowerCase() || ''
export const isMysql = Boolean(DB_HOST) || DB_CLIENT === 'mysql'
export const dbType = isMysql ? 'mysql' : 'sqlite'

const rawDbPath = process.env.SQLITE_DB_PATH?.trim() || 'data/contr3d.db'
export const DB_FILE_PATH = path.isAbsolute(rawDbPath)
  ? rawDbPath
  : path.resolve(ROOT_DIR, rawDbPath)

let sqliteDb = null
let mysqlPool = null
let sqliteTxQueue = Promise.resolve()

if (isMysql) {
  const host = DB_HOST || '127.0.0.1'
  const port = Number(process.env.DB_PORT) || 3306
  const database = process.env.DB_NAME?.trim() || 'contr3d'
  const user = process.env.DB_USER?.trim() || 'root'
  const password = process.env.DB_PASSWORD ?? ''

  mysqlPool = mysql.createPool({
    host,
    port,
    database,
    user,
    password,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4',
    timezone: 'Z',
  })
} else {
  fs.mkdirSync(path.dirname(DB_FILE_PATH), { recursive: true })
  sqliteDb = new Database(DB_FILE_PATH)
  sqliteDb.pragma('journal_mode = WAL')
  sqliteDb.pragma('busy_timeout = 5000')
  sqliteDb.pragma('foreign_keys = ON')
}

export const dbTargetLabel = isMysql
  ? `MySQL: ${DB_HOST || '127.0.0.1'}:${Number(process.env.DB_PORT) || 3306}/${process.env.DB_NAME?.trim() || 'contr3d'}`
  : `SQLite: ${DB_FILE_PATH}`

export function toDbDateTime(ms = Date.now()) {
  const safeMs = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : Date.now()
  const iso = new Date(safeMs).toISOString()
  if (isMysql) {
    return iso.slice(0, 19).replace('T', ' ')
  }
  return iso
}

function makeQueryApi(runner) {
  return {
    async all(sql, params = []) {
      if (isMysql) {
        const [rows] = await runner.query(sql, params)
        return Array.isArray(rows) ? rows : []
      }
      return runner.prepare(sql).all(...params)
    },
    async get(sql, params = []) {
      if (isMysql) {
        const [rows] = await runner.query(sql, params)
        return Array.isArray(rows) && rows.length > 0 ? rows[0] : null
      }
      return runner.prepare(sql).get(...params) ?? null
    },
    async run(sql, params = []) {
      if (isMysql) {
        const [result] = await runner.query(sql, params)
        const affected =
          result && typeof result === 'object' && 'affectedRows' in result
            ? Number(result.affectedRows) || 0
            : 0
        return { changes: affected }
      }
      const info = runner.prepare(sql).run(...params)
      return { changes: Number(info?.changes) || 0 }
    },
  }
}

const rootQueries = makeQueryApi(isMysql ? mysqlPool : sqliteDb)

export async function dbAll(sql, params = []) {
  return rootQueries.all(sql, params)
}

export async function dbGet(sql, params = []) {
  return rootQueries.get(sql, params)
}

export async function dbRun(sql, params = []) {
  return rootQueries.run(sql, params)
}

export async function dbTransaction(callback) {
  if (isMysql) {
    const conn = await mysqlPool.getConnection()
    const tx = makeQueryApi(conn)
    try {
      await conn.beginTransaction()
      const result = await callback(tx)
      await conn.commit()
      return result
    } catch (err) {
      try {
        await conn.rollback()
      } catch {
        // ignore rollback error
      }
      throw err
    } finally {
      conn.release()
    }
  }

  const runNext = sqliteTxQueue.then(async () => {
    const tx = makeQueryApi(sqliteDb)
    sqliteDb.exec('BEGIN IMMEDIATE')
    try {
      const result = await callback(tx)
      sqliteDb.exec('COMMIT')
      return result
    } catch (err) {
      try {
        sqliteDb.exec('ROLLBACK')
      } catch {
        // ignore rollback error
      }
      throw err
    }
  })

  sqliteTxQueue = runNext.catch(() => {})
  return runNext
}

export async function upsertDesignRow(txOrRoot, designRow) {
  const runner = txOrRoot ?? rootQueries
  const { id, workspaceId, folderId = null, name, dataJson, createdAt, updatedAt } = designRow

  if (isMysql) {
    return runner.run(
      `INSERT INTO designs (id, workspace_id, folder_id, name, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         workspace_id = VALUES(workspace_id),
         folder_id = VALUES(folder_id),
         name = VALUES(name),
         data = VALUES(data),
         updated_at = VALUES(updated_at)`,
      [id, workspaceId, folderId, name, dataJson, createdAt, updatedAt]
    )
  }

  return runner.run(
    `INSERT INTO designs (id, workspace_id, folder_id, name, data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       workspace_id = excluded.workspace_id,
       folder_id = excluded.folder_id,
       name = excluded.name,
       data = excluded.data,
       updated_at = excluded.updated_at`,
    [id, workspaceId, folderId, name, dataJson, createdAt, updatedAt]
  )
}

export async function insertIgnoreDesignRow(txOrRoot, designRow) {
  const runner = txOrRoot ?? rootQueries
  const { id, workspaceId, folderId = null, name, dataJson, createdAt, updatedAt } = designRow

  if (isMysql) {
    return runner.run(
      `INSERT IGNORE INTO designs (id, workspace_id, folder_id, name, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, workspaceId, folderId, name, dataJson, createdAt, updatedAt]
    )
  }

  return runner.run(
    `INSERT OR IGNORE INTO designs (id, workspace_id, folder_id, name, data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, workspaceId, folderId, name, dataJson, createdAt, updatedAt]
  )
}

export async function upsertSettingRow(txOrRoot, key, valueJson, updatedAt) {
  const runner = txOrRoot ?? rootQueries
  if (isMysql) {
    return runner.run(
      `INSERT INTO app_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         setting_value = VALUES(setting_value),
         updated_at = VALUES(updated_at)`,
      [key, valueJson, updatedAt]
    )
  }
  return runner.run(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(setting_key) DO UPDATE SET
       setting_value = excluded.setting_value,
       updated_at = excluded.updated_at`,
    [key, valueJson, updatedAt]
  )
}

export async function insertIgnoreSettingRow(txOrRoot, key, valueJson, updatedAt) {
  const runner = txOrRoot ?? rootQueries
  if (isMysql) {
    return runner.run(
      `INSERT IGNORE INTO app_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)`,
      [key, valueJson, updatedAt]
    )
  }
  return runner.run(
    `INSERT OR IGNORE INTO app_settings (setting_key, setting_value, updated_at)
     VALUES (?, ?, ?)`,
    [key, valueJson, updatedAt]
  )
}

export async function insertIgnoreWorkspaceUserRow(txOrRoot, workspaceId, userId) {
  const runner = txOrRoot ?? rootQueries
  if (isMysql) {
    return runner.run(
      `INSERT IGNORE INTO workspace_users (workspace_id, user_id) VALUES (?, ?)`,
      [workspaceId, userId]
    )
  }
  return runner.run(
    `INSERT OR IGNORE INTO workspace_users (workspace_id, user_id) VALUES (?, ?)`,
    [workspaceId, userId]
  )
}

export async function ensureDatabaseTables() {
  if (isMysql) {
    await dbRun(`
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(128) NOT NULL PRIMARY KEY,
        username VARCHAR(191) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('admin', 'user') NOT NULL DEFAULT 'user',
        created_at DATETIME NOT NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `)

    await dbRun(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id VARCHAR(128) NOT NULL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        owner_id VARCHAR(128) NOT NULL,
        created_at DATETIME NOT NULL,
        CONSTRAINT fk_workspaces_owner
          FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `)

    await dbRun(`
      CREATE TABLE IF NOT EXISTS workspace_users (
        workspace_id VARCHAR(128) NOT NULL,
        user_id VARCHAR(128) NOT NULL,
        PRIMARY KEY (workspace_id, user_id),
        CONSTRAINT fk_wu_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        CONSTRAINT fk_wu_user
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `)

    await dbRun(`
      CREATE TABLE IF NOT EXISTS design_folders (
        id VARCHAR(128) NOT NULL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        workspace_id VARCHAR(128) NOT NULL,
        created_at DATETIME NOT NULL,
        INDEX idx_design_folders_workspace_id (workspace_id),
        CONSTRAINT fk_df_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `)

    await dbRun(`
      CREATE TABLE IF NOT EXISTS designs (
        id VARCHAR(128) NOT NULL PRIMARY KEY,
        workspace_id VARCHAR(128) NULL,
        folder_id VARCHAR(128) NULL,
        name VARCHAR(255) NOT NULL,
        data LONGTEXT NOT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        INDEX idx_designs_updated_at (updated_at),
        INDEX idx_designs_workspace_id (workspace_id),
        INDEX idx_designs_folder_id (folder_id)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `)

    const wsColRows = await dbAll(`SHOW COLUMNS FROM designs LIKE 'workspace_id'`)
    if (wsColRows.length === 0) {
      await dbRun(`ALTER TABLE designs ADD COLUMN workspace_id VARCHAR(128) NULL AFTER id`)
      try {
        await dbRun(`CREATE INDEX idx_designs_workspace_id ON designs (workspace_id)`)
      } catch {
        // index may already exist
      }
    }

    const folderColRows = await dbAll(`SHOW COLUMNS FROM designs LIKE 'folder_id'`)
    if (folderColRows.length === 0) {
      await dbRun(`ALTER TABLE designs ADD COLUMN folder_id VARCHAR(128) NULL AFTER workspace_id`)
      try {
        await dbRun(`CREATE INDEX idx_designs_folder_id ON designs (folder_id)`)
      } catch {
        // index may already exist
      }
    }

    await dbRun(`
      CREATE TABLE IF NOT EXISTS app_settings (
        setting_key VARCHAR(191) NOT NULL PRIMARY KEY,
        setting_value LONGTEXT NOT NULL,
        updated_at DATETIME NOT NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `)
    return
  }

  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT NOT NULL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT NOT NULL PRIMARY KEY,
      name TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workspace_users (
      workspace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      PRIMARY KEY (workspace_id, user_id),
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS design_folders (
      id TEXT NOT NULL PRIMARY KEY,
      name TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_design_folders_workspace_id ON design_folders (workspace_id);

    CREATE TABLE IF NOT EXISTS designs (
      id TEXT NOT NULL PRIMARY KEY,
      workspace_id TEXT NULL,
      folder_id TEXT NULL,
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

  const designCols = sqliteDb.prepare('PRAGMA table_info(designs)').all()
  const hasWorkspaceCol = designCols.some((c) => c && c.name === 'workspace_id')
  if (!hasWorkspaceCol) {
    sqliteDb.exec(`ALTER TABLE designs ADD COLUMN workspace_id TEXT NULL;`)
  }
  const hasFolderCol = designCols.some((c) => c && c.name === 'folder_id')
  if (!hasFolderCol) {
    sqliteDb.exec(`ALTER TABLE designs ADD COLUMN folder_id TEXT NULL;`)
  }
  sqliteDb.exec(`CREATE INDEX IF NOT EXISTS idx_designs_workspace_id ON designs (workspace_id);`)
  sqliteDb.exec(`CREATE INDEX IF NOT EXISTS idx_designs_folder_id ON designs (folder_id);`)
}

export async function ensureDefaultSeedAndMigrate() {
  await ensureDatabaseTables()

  const adminUsername = process.env.ADMIN_DEFAULT_USERNAME?.trim() || 'admin'
  const adminPassword = process.env.ADMIN_DEFAULT_PASSWORD || 'admin123'
  const nowStr = toDbDateTime(Date.now())

  await dbTransaction(async (tx) => {
    const userCountRow = await tx.get('SELECT COUNT(*) AS cnt FROM users')
    const userCount = Number(userCountRow?.cnt || 0)

    if (userCount === 0) {
      const passwordHash = hashPassword(adminPassword)
      await tx.run(
        `INSERT INTO users (id, username, password_hash, role, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [DEFAULT_ADMIN_ID, adminUsername, passwordHash, 'admin', nowStr]
      )
      console.log(`Seeded default admin user: "${adminUsername}"`)
    }

    const adminUser =
      (await tx.get(`SELECT id, username, role FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1`)) ||
      (await tx.get(`SELECT id, username, role FROM users ORDER BY created_at ASC LIMIT 1`))

    const wsCountRow = await tx.get('SELECT COUNT(*) AS cnt FROM workspaces')
    const wsCount = Number(wsCountRow?.cnt || 0)

    if (wsCount === 0 && adminUser) {
      await tx.run(
        `INSERT INTO workspaces (id, name, owner_id, created_at)
         VALUES (?, ?, ?, ?)`,
        [DEFAULT_WORKSPACE_ID, DEFAULT_WORKSPACE_NAME, adminUser.id, nowStr]
      )
      await insertIgnoreWorkspaceUserRow(tx, DEFAULT_WORKSPACE_ID, adminUser.id)
      console.log(`Seeded default workspace: "${DEFAULT_WORKSPACE_NAME}" (${DEFAULT_WORKSPACE_ID})`)
    }

    const primaryWs =
      (await tx.get('SELECT id FROM workspaces WHERE id = ? LIMIT 1', [DEFAULT_WORKSPACE_ID])) ||
      (await tx.get('SELECT id FROM workspaces ORDER BY created_at ASC LIMIT 1'))

    if (primaryWs) {
      const legacyResult = await tx.run(
        `UPDATE designs SET workspace_id = ? WHERE workspace_id IS NULL OR workspace_id = ''`,
        [primaryWs.id]
      )
      if (legacyResult.changes > 0) {
        console.log(
          `Attached ${legacyResult.changes} legacy design(s) to workspace "${primaryWs.id}".`
        )
      }
    }
  })
}

export async function closeDatabase() {
  if (isMysql && mysqlPool) {
    await mysqlPool.end()
  }
  if (!isMysql && sqliteDb) {
    sqliteDb.close()
  }
}
