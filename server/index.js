import 'dotenv/config'
import express from 'express'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  clearSessionCookie,
  extractSessionToken,
  hashPassword,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './auth.js'
import {
  dbAll,
  dbGet,
  dbRun,
  dbTransaction,
  dbType,
  dbTargetLabel,
  DEFAULT_WORKSPACE_ID,
  ensureDefaultSeedAndMigrate,
  insertIgnoreWorkspaceUserRow,
  toDbDateTime,
  upsertDesignRow,
  upsertSettingRow,
} from './db.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT_DIR, 'dist')

const PORT = Number(process.env.PORT) || 3001
const CUSTOM_TEMPLATES_SETTING_KEY = 'custom_templates'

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
    const trimmed = val.trim()
    const normalized =
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
        ? `${trimmed.replace(' ', 'T')}Z`
        : trimmed
    const parsed = Date.parse(normalized)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return fallback
}

function toSafeUserDto(row) {
  return {
    id: row.id,
    username: row.username,
    role: row.role === 'admin' ? 'admin' : 'user',
    createdAt: toTimestampMs(row.created_at, Date.now()),
  }
}

function toWorkspaceDto(row) {
  return {
    id: row.id,
    name: row.name,
    ownerId: row.owner_id,
    ownerUsername: row.owner_username || undefined,
    createdAt: toTimestampMs(row.created_at, Date.now()),
  }
}

function toFolderDto(row) {
  return {
    id: row.id,
    name: row.name,
    workspaceId: row.workspace_id,
    createdAt: toTimestampMs(row.created_at, Date.now()),
  }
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

  const folderId =
    typeof row.folder_id === 'string' && row.folder_id.trim()
      ? row.folder_id.trim()
      : null

  return {
    ...parsed,
    id: safeId,
    workspaceId: typeof row.workspace_id === 'string' ? row.workspace_id : parsed.workspaceId,
    folderId,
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

  const folderId =
    typeof record.folderId === 'string' && record.folderId.trim()
      ? record.folderId.trim()
      : null

  return {
    id: record.id,
    workspaceId: record.workspaceId,
    folderId,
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

async function readSettingFromDb(key, tx) {
  const row = tx
    ? await tx.get(
        'SELECT setting_value, updated_at FROM app_settings WHERE setting_key = ? LIMIT 1',
        [key]
      )
    : await dbGet(
        'SELECT setting_value, updated_at FROM app_settings WHERE setting_key = ? LIMIT 1',
        [key]
      )
  if (!row) return null
  return {
    value: parseJsonColumn(row.setting_value),
    updatedAt: toTimestampMs(row.updated_at, Date.now()),
  }
}

async function writeSettingToDb(key, value, updatedAtMs = Date.now(), tx) {
  const safeMs = toTimestampMs(updatedAtMs, Date.now())
  await upsertSettingRow(tx, key, JSON.stringify(value), toDbDateTime(safeMs))
  return safeMs
}

async function readCustomTemplatesList(tx) {
  try {
    const entry = await readSettingFromDb(CUSTOM_TEMPLATES_SETTING_KEY, tx)
    if (!entry || !Array.isArray(entry.value)) return []
    return entry.value
  } catch {
    return []
  }
}

async function getWorkspacesForUser(user) {
  if (user.role === 'admin') {
    const rows = await dbAll(`
      SELECT w.id, w.name, w.owner_id, w.created_at, u.username AS owner_username
      FROM workspaces w
      LEFT JOIN users u ON u.id = w.owner_id
      ORDER BY w.created_at ASC
    `)
    return rows.map(toWorkspaceDto)
  }

  const rows = await dbAll(
    `
      SELECT DISTINCT w.id, w.name, w.owner_id, w.created_at, u.username AS owner_username
      FROM workspaces w
      LEFT JOIN users u ON u.id = w.owner_id
      LEFT JOIN workspace_users wu ON wu.workspace_id = w.id AND wu.user_id = ?
      WHERE w.owner_id = ? OR wu.user_id IS NOT NULL
      ORDER BY w.created_at ASC
    `,
    [user.id, user.id]
  )
  return rows.map(toWorkspaceDto)
}

async function getAccessibleWorkspaceRow(user, workspaceId) {
  const ws = await dbGet(
    'SELECT id, name, owner_id, created_at FROM workspaces WHERE id = ? LIMIT 1',
    [workspaceId]
  )
  if (!ws) return { exists: false, allowed: false, workspace: null }
  if (user.role === 'admin' || ws.owner_id === user.id) {
    return { exists: true, allowed: true, workspace: ws }
  }
  const link = await dbGet(
    'SELECT 1 AS ok FROM workspace_users WHERE workspace_id = ? AND user_id = ? LIMIT 1',
    [workspaceId, user.id]
  )
  return { exists: true, allowed: Boolean(link), workspace: ws }
}

async function resolveActiveWorkspaceId(req, user) {
  const queryWs = typeof req.query?.workspaceId === 'string' ? req.query.workspaceId : ''
  const headerWs =
    typeof req.headers['x-workspace-id'] === 'string' ? req.headers['x-workspace-id'] : ''
  const bodyWs =
    req.body && typeof req.body === 'object' && typeof req.body.workspaceId === 'string'
      ? req.body.workspaceId
      : ''

  const requestedRaw = (queryWs || headerWs || bodyWs).trim()
  if (requestedRaw) {
    const safeWsId = sanitizeId(requestedRaw)
    if (!safeWsId || safeWsId !== requestedRaw) {
      return { ok: false, status: 400, error: 'معرّف مساحة العمل غير صالح.' }
    }
    const access = await getAccessibleWorkspaceRow(user, safeWsId)
    if (!access.exists) {
      return { ok: false, status: 404, error: 'مساحة العمل غير موجودة.' }
    }
    if (!access.allowed) {
      return { ok: false, status: 403, error: 'ليس لديك صلاحية الوصول إلى مساحة العمل المحددة.' }
    }
    return { ok: true, workspaceId: safeWsId }
  }

  const accessible = await getWorkspacesForUser(user)
  if (accessible.length === 0) {
    return {
      ok: false,
      status: 403,
      error: 'لا توجد مساحة عمل متاحة لحسابك. يرجى التواصل مع مدير النظام.',
    }
  }
  const preferred =
    accessible.find((w) => w.id === DEFAULT_WORKSPACE_ID) ?? accessible[0]
  return { ok: true, workspaceId: preferred.id }
}

async function requireAuth(req, res, next) {
  try {
    const token = extractSessionToken(req)
    const session = verifySessionToken(token)
    if (!session) {
      res.status(401).json({ error: 'انتهت الجلسة أو لم تقم بتسجيل الدخول.' })
      return
    }

    const userRow = await dbGet(
      'SELECT id, username, role, created_at FROM users WHERE id = ? LIMIT 1',
      [session.userId]
    )
    if (!userRow) {
      clearSessionCookie(req, res)
      res.status(401).json({ error: 'حساب المستخدم غير موجود أو تم إيقافه.' })
      return
    }

    req.user = toSafeUserDto(userRow)
    next()
  } catch (err) {
    console.error('Auth verification failed:', err)
    res.status(500).json({ error: 'تعذر التحقق من جلسة المستخدم.' })
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'هذا الإجراء متاح لمدير النظام فقط.' })
    return
  }
  next()
}

const app = express()
app.use(express.json({ limit: '50mb' }))

app.get('/api/health', async (_req, res) => {
  try {
    await dbGet('SELECT 1 AS ok')
    res.json({ ok: true, db: dbType })
  } catch (err) {
    console.error('Database health check failed:', err)
    res.status(500).json({ ok: false, error: 'تعذر الوصول إلى قاعدة البيانات.' })
  }
})

// ======================================================
// 1. نقاط نهاية المصادقة (Auth)
// ======================================================
app.post('/api/auth/login', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const username = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!username || !password) {
      res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' })
      return
    }

    const userRow = await dbGet(
      'SELECT id, username, password_hash, role, created_at FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
      [username]
    )
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' })
      return
    }

    const user = toSafeUserDto(userRow)
    const token = signSessionToken(user)
    setSessionCookie(req, res, token)

    const workspaces = await getWorkspacesForUser(user)
    res.json({ user, workspaces, token })
  } catch (err) {
    console.error('Login failed:', err)
    res.status(500).json({ error: 'تعذر تسجيل الدخول حالياً.' })
  }
})

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res)
  res.json({ ok: true })
})

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const workspaces = await getWorkspacesForUser(req.user)
    res.json({ user: req.user, workspaces })
  } catch (err) {
    console.error('Failed to fetch current user profile:', err)
    res.status(500).json({ error: 'تعذر جلب بيانات المستخدم الحالي.' })
  }
})

// ======================================================
// 2. إدارة مساحات العمل (Workspaces)
// ======================================================
app.get('/api/workspaces', requireAuth, async (req, res) => {
  try {
    const workspaces = await getWorkspacesForUser(req.user)
    res.json({ workspaces })
  } catch (err) {
    console.error('Failed to list workspaces:', err)
    res.status(500).json({ error: 'تعذر جلب مساحات العمل.' })
  }
})

app.post('/api/workspaces', requireAuth, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 100) {
      res.status(400).json({ error: 'يرجى إدخال اسم صالح لمساحة العمل (100 حرف كحد أقصى).' })
      return
    }

    const nowMs = Date.now()
    const newId = `ws_${nowMs}_${Math.random().toString(36).slice(2, 7)}`
    const createdAtStr = toDbDateTime(nowMs)

    await dbTransaction(async (tx) => {
      await tx.run(
        `INSERT INTO workspaces (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)`,
        [newId, name, req.user.id, createdAtStr]
      )
      await insertIgnoreWorkspaceUserRow(tx, newId, req.user.id)
    })

    const workspaces = await getWorkspacesForUser(req.user)
    const workspace = workspaces.find((w) => w.id === newId) ?? {
      id: newId,
      name,
      ownerId: req.user.id,
      ownerUsername: req.user.username,
      createdAt: nowMs,
    }
    res.status(201).json({ workspace, workspaces })
  } catch (err) {
    console.error('Failed to create workspace:', err)
    res.status(500).json({ error: 'تعذر إنشاء مساحة العمل.' })
  }
})

app.put('/api/workspaces/:id', requireAuth, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف مساحة العمل غير صالح.' })
    return
  }

  try {
    const existing = await dbGet(
      'SELECT id, name, owner_id, created_at FROM workspaces WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!existing) {
      res.status(404).json({ error: 'مساحة العمل غير موجودة.' })
      return
    }
    if (req.user.role !== 'admin' && existing.owner_id !== req.user.id) {
      res.status(403).json({ error: 'يمكن لمالك مساحة العمل أو المدير فقط تعديلها.' })
      return
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 100) {
      res.status(400).json({ error: 'يرجى إدخال اسم صالح لمساحة العمل.' })
      return
    }

    await dbRun('UPDATE workspaces SET name = ? WHERE id = ?', [name, safeId])
    const workspaces = await getWorkspacesForUser(req.user)
    const workspace = workspaces.find((w) => w.id === safeId)
    res.json({ workspace, workspaces })
  } catch (err) {
    console.error('Failed to update workspace:', err)
    res.status(500).json({ error: 'تعذر تحديث مساحة العمل.' })
  }
})

app.delete('/api/workspaces/:id', requireAuth, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف مساحة العمل غير صالح.' })
    return
  }

  try {
    const existing = await dbGet(
      'SELECT id, name, owner_id FROM workspaces WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!existing) {
      res.status(404).json({ error: 'مساحة العمل غير موجودة.' })
      return
    }
    if (req.user.role !== 'admin' && existing.owner_id !== req.user.id) {
      res.status(403).json({ error: 'يمكن لمالك مساحة العمل أو المدير فقط حذفها.' })
      return
    }

    const countRow = await dbGet('SELECT COUNT(*) AS cnt FROM workspaces')
    if (Number(countRow?.cnt || 0) <= 1) {
      res.status(400).json({ error: 'لا يمكن حذف مساحة العمل الوحيدة المتبقية في النظام.' })
      return
    }

    let fallbackWsId = null
    await dbTransaction(async (tx) => {
      const fallback =
        (await tx.get(
          'SELECT id FROM workspaces WHERE id = ? AND id <> ? LIMIT 1',
          [DEFAULT_WORKSPACE_ID, safeId]
        )) ||
        (await tx.get('SELECT id FROM workspaces WHERE id <> ? ORDER BY created_at ASC LIMIT 1', [
          safeId,
        ]))

      if (fallback) {
        fallbackWsId = fallback.id
        await tx.run('UPDATE designs SET workspace_id = ?, folder_id = NULL WHERE workspace_id = ?', [
          fallback.id,
          safeId,
        ])
      }
      await tx.run('DELETE FROM workspaces WHERE id = ?', [safeId])
    })

    const workspaces = await getWorkspacesForUser(req.user)
    res.json({ ok: true, id: safeId, reassignedToWorkspaceId: fallbackWsId, workspaces })
  } catch (err) {
    console.error('Failed to delete workspace:', err)
    res.status(500).json({ error: 'تعذر حذف مساحة العمل.' })
  }
})

// ======================================================
// 3. إدارة المستخدمين (Users - Admin Only)
// ======================================================
async function loadAllUsersWithWorkspaces() {
  const userRows = await dbAll(
    'SELECT id, username, role, created_at FROM users ORDER BY created_at ASC'
  )
  const linkRows = await dbAll('SELECT workspace_id, user_id FROM workspace_users')
  const wsRows = await dbAll('SELECT id, owner_id FROM workspaces')

  const map = new Map()
  for (const row of linkRows) {
    if (!map.has(row.user_id)) map.set(row.user_id, new Set())
    map.get(row.user_id).add(row.workspace_id)
  }
  for (const ws of wsRows) {
    if (!map.has(ws.owner_id)) map.set(ws.owner_id, new Set())
    map.get(ws.owner_id).add(ws.id)
  }

  return userRows.map((row) => ({
    ...toSafeUserDto(row),
    workspaceIds: Array.from(map.get(row.id) ?? []),
  }))
}

async function sanitizeWorkspaceIdsList(rawIds) {
  if (!Array.isArray(rawIds)) return []
  const cleaned = Array.from(
    new Set(rawIds.map((id) => sanitizeId(id)).filter((id) => id.length > 0))
  )
  if (cleaned.length === 0) return []
  const allWs = await dbAll('SELECT id FROM workspaces')
  const validSet = new Set(allWs.map((w) => w.id))
  return cleaned.filter((id) => validSet.has(id))
}

app.get('/api/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const users = await loadAllUsersWithWorkspaces()
    res.json({ users })
  } catch (err) {
    console.error('Failed to list users:', err)
    res.status(500).json({ error: 'تعذر جلب قائمة المستخدمين.' })
  }
})

app.post('/api/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const username = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const role = body.role === 'admin' ? 'admin' : 'user'

    if (username.length < 2 || username.length > 64) {
      res.status(400).json({ error: 'يجب أن يتراوح اسم المستخدم بين حرفين و 64 حرفاً.' })
      return
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 4 أحرف على الأقل.' })
      return
    }

    const dup = await dbGet(
      'SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
      [username]
    )
    if (dup) {
      res.status(409).json({ error: 'اسم المستخدم مسجّل بالفعل.' })
      return
    }

    const workspaceIds = await sanitizeWorkspaceIdsList(body.workspaceIds)
    const nowMs = Date.now()
    const newId = `usr_${nowMs}_${Math.random().toString(36).slice(2, 7)}`
    const passwordHash = hashPassword(password)
    const createdAtStr = toDbDateTime(nowMs)

    await dbTransaction(async (tx) => {
      await tx.run(
        `INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)`,
        [newId, username, passwordHash, role, createdAtStr]
      )
      for (const wsId of workspaceIds) {
        await insertIgnoreWorkspaceUserRow(tx, wsId, newId)
      }
    })

    const users = await loadAllUsersWithWorkspaces()
    const createdUser = users.find((u) => u.id === newId)
    res.status(201).json({ user: createdUser, users })
  } catch (err) {
    console.error('Failed to create user:', err)
    res.status(500).json({ error: 'تعذر إنشاء المستخدم الجديد.' })
  }
})

app.put('/api/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف المستخدم غير صالح.' })
    return
  }

  try {
    const existing = await dbGet(
      'SELECT id, username, role, created_at FROM users WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!existing) {
      res.status(404).json({ error: 'المستخدم غير موجود.' })
      return
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const username =
      typeof body.username === 'string' && body.username.trim()
        ? body.username.trim()
        : existing.username
    const nextRole = body.role === 'admin' ? 'admin' : body.role === 'user' ? 'user' : existing.role
    const newPassword = typeof body.password === 'string' ? body.password : ''

    if (username.length < 2 || username.length > 64) {
      res.status(400).json({ error: 'يجب أن يتراوح اسم المستخدم بين حرفين و 64 حرفاً.' })
      return
    }
    if (newPassword.length > 0 && newPassword.length < 4) {
      res.status(400).json({ error: 'يجب أن تتكون كلمة المرور الجديدة من 4 أحرف على الأقل.' })
      return
    }
    if (safeId === req.user.id && nextRole !== 'admin') {
      res.status(400).json({ error: 'لا يمكنك تخفيض صلاحية حسابك الحالي من مدير إلى مستخدم.' })
      return
    }

    const dup = await dbGet(
      'SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id <> ? LIMIT 1',
      [username, safeId]
    )
    if (dup) {
      res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل لحساب آخر.' })
      return
    }

    const hasWorkspaceIds = Array.isArray(body.workspaceIds)
    const workspaceIds = hasWorkspaceIds ? await sanitizeWorkspaceIdsList(body.workspaceIds) : null

    await dbTransaction(async (tx) => {
      if (newPassword.length > 0) {
        const passwordHash = hashPassword(newPassword)
        await tx.run(
          'UPDATE users SET username = ?, password_hash = ?, role = ? WHERE id = ?',
          [username, passwordHash, nextRole, safeId]
        )
      } else {
        await tx.run('UPDATE users SET username = ?, role = ? WHERE id = ?', [
          username,
          nextRole,
          safeId,
        ])
      }

      if (workspaceIds !== null) {
        await tx.run('DELETE FROM workspace_users WHERE user_id = ?', [safeId])
        for (const wsId of workspaceIds) {
          await insertIgnoreWorkspaceUserRow(tx, wsId, safeId)
        }
      }
    })

    const users = await loadAllUsersWithWorkspaces()
    const updatedUser = users.find((u) => u.id === safeId)
    res.json({ user: updatedUser, users })
  } catch (err) {
    console.error('Failed to update user:', err)
    res.status(500).json({ error: 'تعذر تحديث بيانات المستخدم.' })
  }
})

app.delete('/api/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف المستخدم غير صالح.' })
    return
  }

  if (safeId === req.user.id) {
    res.status(400).json({ error: 'لا يمكنك حذف حسابك الحالي أثناء تسجيل الدخول.' })
    return
  }

  try {
    const existing = await dbGet('SELECT id, role FROM users WHERE id = ? LIMIT 1', [safeId])
    if (!existing) {
      res.status(404).json({ error: 'المستخدم غير موجود أو تم حذفه مسبقاً.' })
      return
    }

    await dbTransaction(async (tx) => {
      // نقل ملكية أي مساحات عمل يمتلكها المستخدم إلى المدير المنفّذ قبل الحذف حتى لا تُحذف مساحات العمل أو تصاميمها
      await tx.run('UPDATE workspaces SET owner_id = ? WHERE owner_id = ?', [req.user.id, safeId])
      await tx.run('DELETE FROM users WHERE id = ?', [safeId])
    })

    const users = await loadAllUsersWithWorkspaces()
    res.json({ ok: true, id: safeId, users })
  } catch (err) {
    console.error('Failed to delete user:', err)
    res.status(500).json({ error: 'تعذر حذف المستخدم.' })
  }
})

// ======================================================
// 3ب. إدارة مجلدات التصاميم المرتبطة بمساحة العمل (Folders)
// ======================================================
async function listFoldersForWorkspace(workspaceId) {
  const rows = await dbAll(
    'SELECT id, name, workspace_id, created_at FROM design_folders WHERE workspace_id = ? ORDER BY created_at ASC',
    [workspaceId]
  )
  return rows.map(toFolderDto)
}

async function resolveFolderIdForWorkspace(rawFolderId, workspaceId) {
  if (rawFolderId === null || rawFolderId === '') {
    return { ok: true, folderId: null }
  }
  if (typeof rawFolderId !== 'string') {
    return { ok: false, status: 400, error: 'معرّف المجلد غير صالح.' }
  }
  const safeFolderId = sanitizeId(rawFolderId)
  if (!safeFolderId || safeFolderId !== rawFolderId) {
    return { ok: false, status: 400, error: 'معرّف المجلد غير صالح.' }
  }
  const folderRow = await dbGet(
    'SELECT id FROM design_folders WHERE id = ? AND workspace_id = ? LIMIT 1',
    [safeFolderId, workspaceId]
  )
  if (!folderRow) {
    return { ok: false, status: 404, error: 'المجلد غير موجود في مساحة العمل الحالية.' }
  }
  return { ok: true, folderId: safeFolderId }
}

app.get('/api/folders', requireAuth, async (req, res) => {
  try {
    const wsRes = await resolveActiveWorkspaceId(req, req.user)
    if (!wsRes.ok) {
      res.status(wsRes.status).json({ error: wsRes.error })
      return
    }
    const folders = await listFoldersForWorkspace(wsRes.workspaceId)
    res.json({ folders, workspaceId: wsRes.workspaceId })
  } catch (err) {
    console.error('Failed to list folders:', err)
    res.status(500).json({ error: 'تعذر جلب قائمة المجلدات.' })
  }
})

app.post('/api/folders', requireAuth, async (req, res) => {
  try {
    const wsRes = await resolveActiveWorkspaceId(req, req.user)
    if (!wsRes.ok) {
      res.status(wsRes.status).json({ error: wsRes.error })
      return
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 100) {
      res.status(400).json({ error: 'يرجى إدخال اسم صالح للمجلد (100 حرف كحد أقصى).' })
      return
    }

    const dup = await dbGet(
      'SELECT id FROM design_folders WHERE workspace_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
      [wsRes.workspaceId, name]
    )
    if (dup) {
      res.status(409).json({ error: 'يوجد مجلد بنفس هذا الاسم في مساحة العمل الحالية.' })
      return
    }

    const nowMs = Date.now()
    const newId = `fld_${nowMs}_${Math.random().toString(36).slice(2, 7)}`
    await dbRun(
      'INSERT INTO design_folders (id, name, workspace_id, created_at) VALUES (?, ?, ?, ?)',
      [newId, name, wsRes.workspaceId, toDbDateTime(nowMs)]
    )

    const folders = await listFoldersForWorkspace(wsRes.workspaceId)
    const folder = folders.find((f) => f.id === newId) ?? {
      id: newId,
      name,
      workspaceId: wsRes.workspaceId,
      createdAt: nowMs,
    }
    res.status(201).json({ folder, folders })
  } catch (err) {
    console.error('Failed to create folder:', err)
    res.status(500).json({ error: 'تعذر إنشاء المجلد.' })
  }
})

app.put('/api/folders/:id', requireAuth, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف المجلد غير صالح.' })
    return
  }

  try {
    const existing = await dbGet(
      'SELECT id, name, workspace_id, created_at FROM design_folders WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!existing) {
      res.status(404).json({ error: 'المجلد غير موجود.' })
      return
    }

    const access = await getAccessibleWorkspaceRow(req.user, existing.workspace_id)
    if (access.exists && !access.allowed) {
      res.status(403).json({ error: 'ليس لديك صلاحية تعديل هذا المجلد.' })
      return
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 100) {
      res.status(400).json({ error: 'يرجى إدخال اسم صالح للمجلد.' })
      return
    }

    const dup = await dbGet(
      'SELECT id FROM design_folders WHERE workspace_id = ? AND LOWER(name) = LOWER(?) AND id <> ? LIMIT 1',
      [existing.workspace_id, name, safeId]
    )
    if (dup) {
      res.status(409).json({ error: 'يوجد مجلد آخر بنفس هذا الاسم.' })
      return
    }

    await dbRun('UPDATE design_folders SET name = ? WHERE id = ?', [name, safeId])
    const folders = await listFoldersForWorkspace(existing.workspace_id)
    const folder = folders.find((f) => f.id === safeId)
    res.json({ folder, folders })
  } catch (err) {
    console.error('Failed to update folder:', err)
    res.status(500).json({ error: 'تعذر تعديل اسم المجلد.' })
  }
})

app.delete('/api/folders/:id', requireAuth, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف المجلد غير صالح.' })
    return
  }

  try {
    const existing = await dbGet(
      'SELECT id, workspace_id FROM design_folders WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!existing) {
      res.status(404).json({ error: 'المجلد غير موجود أو تم حذفه مسبقاً.' })
      return
    }

    const access = await getAccessibleWorkspaceRow(req.user, existing.workspace_id)
    if (access.exists && !access.allowed) {
      res.status(403).json({ error: 'ليس لديك صلاحية حذف هذا المجلد.' })
      return
    }

    await dbTransaction(async (tx) => {
      await tx.run('UPDATE designs SET folder_id = NULL WHERE folder_id = ?', [safeId])
      await tx.run('DELETE FROM design_folders WHERE id = ?', [safeId])
    })

    const folders = await listFoldersForWorkspace(existing.workspace_id)
    res.json({ ok: true, id: safeId, folders })
  } catch (err) {
    console.error('Failed to delete folder:', err)
    res.status(500).json({ error: 'تعذر حذف المجلد.' })
  }
})

// ======================================================
// 4. نقاط نهاية التصاميم المرتبطة بمساحة العمل (Designs)
// ======================================================
app.get('/api/designs', requireAuth, async (req, res) => {
  try {
    const wsRes = await resolveActiveWorkspaceId(req, req.user)
    if (!wsRes.ok) {
      res.status(wsRes.status).json({ error: wsRes.error })
      return
    }

    const rows = await dbAll(
      'SELECT id, workspace_id, folder_id, name, data, created_at, updated_at FROM designs WHERE workspace_id = ? ORDER BY updated_at DESC',
      [wsRes.workspaceId]
    )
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
    res.json({ designs: summaries, workspaceId: wsRes.workspaceId })
  } catch (err) {
    console.error('Failed to list designs:', err)
    res.status(500).json({ error: 'تعذر قراءة قائمة التصاميم من قاعدة البيانات.' })
  }
})

app.get('/api/designs/backup', requireAuth, async (req, res) => {
  try {
    const wsRes = await resolveActiveWorkspaceId(req, req.user)
    if (!wsRes.ok) {
      res.status(wsRes.status).json({ error: wsRes.error })
      return
    }

    const rows = await dbAll(
      'SELECT id, workspace_id, folder_id, name, data, created_at, updated_at FROM designs WHERE workspace_id = ? ORDER BY updated_at DESC',
      [wsRes.workspaceId]
    )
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

    const customTemplates = await readCustomTemplatesList()
    const dateStr = new Date().toISOString().slice(0, 10)

    const payload = {
      format: 'contr3d-backup',
      workspaceId: wsRes.workspaceId,
      exportedAt: Date.now(),
      totalDesigns: designs.length,
      designs,
      customTemplates,
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="designs-backup-${dateStr}.json"`)
    res.send(JSON.stringify(payload, null, 2))
  } catch (err) {
    console.error('Failed to export backup:', err)
    res.status(500).json({ error: 'تعذر تجهيز النسخة الاحتياطية من قاعدة البيانات.' })
  }
})

app.get('/api/designs/:id', requireAuth, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
    return
  }

  try {
    const row = await dbGet(
      'SELECT id, workspace_id, folder_id, name, data, created_at, updated_at FROM designs WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!row) {
      res.status(404).json({ error: 'التصميم غير موجود.' })
      return
    }

    if (row.workspace_id) {
      const access = await getAccessibleWorkspaceRow(req.user, row.workspace_id)
      if (access.exists && !access.allowed) {
        res.status(403).json({ error: 'ليس لديك صلاحية فتح هذا التصميم.' })
        return
      }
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

async function handleUpsertDesign(req, res, forcedId) {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const wsRes = await resolveActiveWorkspaceId(req, req.user)
    if (!wsRes.ok) {
      res.status(wsRes.status).json({ error: wsRes.error })
      return
    }

    const now = Date.now()
    const requestedId = forcedId ?? sanitizeId(body.id)
    if (forcedId && forcedId !== req.params.id) {
      res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
      return
    }

    const safeId = requestedId || `design_${now}_${Math.random().toString(36).slice(2, 7)}`
    if (!safeId) {
      res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
      return
    }

    let existing = null
    const existingRow = await dbGet(
      'SELECT id, workspace_id, folder_id, name, data, created_at, updated_at FROM designs WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (existingRow) {
      if (existingRow.workspace_id) {
        const existingAccess = await getAccessibleWorkspaceRow(req.user, existingRow.workspace_id)
        if (existingAccess.exists && !existingAccess.allowed) {
          res.status(403).json({ error: 'ليس لديك صلاحية تعديل هذا التصميم في مساحة عمله.' })
          return
        }
      }
      try {
        existing = normalizeDesignRow(existingRow)
      } catch {
        existing = null
      }
    }

    const targetWorkspaceId = wsRes.workspaceId
    let targetFolderId = existing?.folderId ?? null
    const hasFolderInput = 'folderId' in body || 'folder_id' in body
    if (hasFolderInput) {
      const rawFolderVal = 'folderId' in body ? body.folderId : body.folder_id
      const folderCheck = await resolveFolderIdForWorkspace(rawFolderVal, targetWorkspaceId)
      if (!folderCheck.ok) {
        res.status(folderCheck.status).json({ error: folderCheck.error })
        return
      }
      targetFolderId = folderCheck.folderId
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
      workspaceId: targetWorkspaceId,
      folderId: targetFolderId,
      name: cleanName,
      createdAt,
      updatedAt,
      panels: Array.isArray(body.panels) ? body.panels : [],
      guides: Array.isArray(body.guides) ? body.guides : [],
      ...(thumbnail ? { thumbnail } : {}),
    }

    await upsertDesignRow(null, {
      id: safeId,
      workspaceId: targetWorkspaceId,
      folderId: targetFolderId,
      name: cleanName.slice(0, 255),
      dataJson: JSON.stringify(record),
      createdAt: toDbDateTime(createdAt),
      updatedAt: toDbDateTime(updatedAt),
    })

    res.status(existing ? 200 : 201).json({
      design: record,
      summary: toDesignSummary(record),
    })
  } catch (err) {
    console.error('Failed to save design:', err)
    res.status(500).json({ error: 'تعذر حفظ التصميم في قاعدة البيانات.' })
  }
}

app.post('/api/designs', requireAuth, (req, res) => {
  void handleUpsertDesign(req, res, null)
})

app.post('/api/designs/restore', requireAuth, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    if (!Array.isArray(body.designs)) {
      res.status(400).json({
        error: 'بيانات النسخة الاحتياطية غير صالحة: لا تحتوي على مصفوفة تصاميم.',
      })
      return
    }

    const wsRes = await resolveActiveWorkspaceId(req, req.user)
    if (!wsRes.ok) {
      res.status(wsRes.status).json({ error: wsRes.error })
      return
    }

    const targetWorkspaceId = wsRes.workspaceId
    const now = Date.now()

    const summary = await dbTransaction(async (tx) => {
      let restoredCount = 0

      for (let idx = 0; idx < body.designs.length; idx += 1) {
        const item = body.designs[idx]
        if (!item || typeof item !== 'object') continue

        const rawId = sanitizeId(item.id)
        let safeId =
          rawId || `design_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`
        if (!safeId) continue

        let existing = null
        const existingRow = await tx.get(
          'SELECT id, workspace_id, folder_id, name, data, created_at, updated_at FROM designs WHERE id = ? LIMIT 1',
          [safeId]
        )
        if (existingRow) {
          if (
            existingRow.workspace_id &&
            existingRow.workspace_id !== targetWorkspaceId &&
            req.user.role !== 'admin'
          ) {
            safeId = `design_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`
          } else {
            try {
              existing = normalizeDesignRow(existingRow)
            } catch {
              existing = null
            }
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
          workspaceId: targetWorkspaceId,
          folderId: existing?.folderId ?? null,
          name: cleanName,
          createdAt,
          updatedAt,
          panels: Array.isArray(item.panels) ? item.panels : [],
          guides: Array.isArray(item.guides) ? item.guides : [],
          ...(thumbnail ? { thumbnail } : {}),
        }

        await upsertDesignRow(tx, {
          id: safeId,
          workspaceId: targetWorkspaceId,
          folderId: existing?.folderId ?? null,
          name: cleanName.slice(0, 255),
          dataJson: JSON.stringify(record),
          createdAt: toDbDateTime(createdAt),
          updatedAt: toDbDateTime(updatedAt),
        })
        restoredCount += 1
      }

      let customTemplatesRestored = 0
      if (Array.isArray(body.customTemplates) && body.customTemplates.length > 0) {
        const existingTemplates = await readCustomTemplatesList(tx)
        const mergedMap = new Map()
        for (const tpl of existingTemplates) {
          if (tpl && typeof tpl === 'object' && typeof tpl.id === 'string') {
            mergedMap.set(tpl.id, tpl)
          }
        }
        for (const tpl of body.customTemplates) {
          if (
            tpl &&
            typeof tpl === 'object' &&
            typeof tpl.id === 'string' &&
            typeof tpl.name === 'string'
          ) {
            mergedMap.set(tpl.id, tpl)
            customTemplatesRestored += 1
          }
        }
        const mergedList = Array.from(mergedMap.values()).sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        )
        await writeSettingToDb(CUSTOM_TEMPLATES_SETTING_KEY, mergedList, Date.now(), tx)
      }

      return { restoredCount, customTemplatesRestored }
    })

    res.json(summary)
  } catch (err) {
    console.error('Failed to restore designs backup:', err)
    res.status(500).json({ error: 'تعذر استعادة النسخة الاحتياطية على السيرفر.' })
  }
})

app.put('/api/designs/:id', requireAuth, (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
    return
  }
  void handleUpsertDesign(req, res, safeId)
})

async function handleMoveDesignFolder(req, res) {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
    return
  }

  try {
    const existingRow = await dbGet(
      'SELECT id, workspace_id, folder_id FROM designs WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!existingRow) {
      res.status(404).json({ error: 'التصميم غير موجود.' })
      return
    }

    const targetWorkspaceId = existingRow.workspace_id
    if (targetWorkspaceId) {
      const access = await getAccessibleWorkspaceRow(req.user, targetWorkspaceId)
      if (access.exists && !access.allowed) {
        res.status(403).json({ error: 'ليس لديك صلاحية تعديل هذا التصميم.' })
        return
      }
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const rawFolderVal = 'folderId' in body ? body.folderId : body.folder_id
    const folderCheck = targetWorkspaceId
      ? await resolveFolderIdForWorkspace(rawFolderVal ?? null, targetWorkspaceId)
      : { ok: true, folderId: null }

    if (!folderCheck.ok) {
      res.status(folderCheck.status).json({ error: folderCheck.error })
      return
    }

    await dbRun('UPDATE designs SET folder_id = ? WHERE id = ?', [folderCheck.folderId, safeId])
    res.json({ ok: true, id: safeId, folderId: folderCheck.folderId })
  } catch (err) {
    console.error('Failed to move design to folder:', err)
    res.status(500).json({ error: 'تعذر نقل التصميم إلى المجلد.' })
  }
}

app.patch('/api/designs/:id/folder', requireAuth, (req, res) => {
  void handleMoveDesignFolder(req, res)
})

app.put('/api/designs/:id/folder', requireAuth, (req, res) => {
  void handleMoveDesignFolder(req, res)
})

app.delete('/api/designs/:id', requireAuth, async (req, res) => {
  const safeId = sanitizeId(req.params.id)
  if (!safeId || safeId !== req.params.id) {
    res.status(400).json({ error: 'معرّف التصميم غير صالح.' })
    return
  }

  try {
    const existingRow = await dbGet(
      'SELECT id, workspace_id FROM designs WHERE id = ? LIMIT 1',
      [safeId]
    )
    if (!existingRow) {
      res.status(404).json({ error: 'التصميم غير موجود أو تم حذفه مسبقاً.' })
      return
    }

    if (existingRow.workspace_id) {
      const access = await getAccessibleWorkspaceRow(req.user, existingRow.workspace_id)
      if (access.exists && !access.allowed) {
        res.status(403).json({ error: 'ليس لديك صلاحية حذف هذا التصميم.' })
        return
      }
    }

    const info = await dbRun('DELETE FROM designs WHERE id = ?', [safeId])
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

// ======================================================
// 5. القوالب المخصصة (Custom Templates) وإعدادات التطبيق
// ======================================================
app.get('/api/custom-templates', requireAuth, async (_req, res) => {
  try {
    const templates = await readCustomTemplatesList()
    res.json({ templates })
  } catch (err) {
    console.error('Failed to read custom templates:', err)
    res.status(500).json({ error: 'تعذر قراءة القوالب المخصصة من قاعدة البيانات.' })
  }
})

app.post('/api/custom-templates', requireAuth, async (req, res) => {
  try {
    const template = req.body && typeof req.body === 'object' ? req.body : null
    if (!template || typeof template.id !== 'string' || typeof template.name !== 'string') {
      res.status(400).json({ error: 'بيانات القالب المخصص غير صالحة.' })
      return
    }
    const existing = await readCustomTemplatesList()
    const nextList = [template, ...existing.filter((t) => t && t.id !== template.id)]
    await writeSettingToDb(CUSTOM_TEMPLATES_SETTING_KEY, nextList)
    res.status(201).json({ template, templates: nextList })
  } catch (err) {
    console.error('Failed to save custom template:', err)
    res.status(500).json({ error: 'تعذر حفظ القالب المخصص في قاعدة البيانات.' })
  }
})

app.delete('/api/custom-templates/:id', requireAuth, async (req, res) => {
  try {
    const safeId = sanitizeId(req.params.id)
    if (!safeId || safeId !== req.params.id) {
      res.status(400).json({ error: 'معرّف القالب غير صالح.' })
      return
    }
    const existing = await readCustomTemplatesList()
    const nextList = existing.filter((t) => t && t.id !== safeId)
    await writeSettingToDb(CUSTOM_TEMPLATES_SETTING_KEY, nextList)
    res.json({ ok: true, templates: nextList })
  } catch (err) {
    console.error('Failed to delete custom template:', err)
    res.status(500).json({ error: 'تعذر حذف القالب المخصص.' })
  }
})

app.get('/api/settings/:key', requireAuth, async (req, res) => {
  const safeKey = sanitizeSettingKey(req.params.key)
  if (!safeKey || safeKey !== req.params.key) {
    res.status(400).json({ error: 'مفتاح الإعدادات غير صالح.' })
    return
  }

  try {
    const entry = await readSettingFromDb(safeKey)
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

app.put('/api/settings/:key', requireAuth, async (req, res) => {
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
    const updatedAt = await writeSettingToDb(safeKey, value)
    res.json({ ok: true, key: safeKey, value, updatedAt })
  } catch (err) {
    console.error(`Failed to save setting "${safeKey}":`, err)
    res.status(500).json({ error: 'تعذر حفظ الإعدادات في قاعدة البيانات.' })
  }
})

// معالجة أخطاء حجم الملف أو صيغة JSON غير الصالحة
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

async function startServer() {
  await ensureDefaultSeedAndMigrate()
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Contr3D Server (${dbTargetLabel}) running on http://localhost:${PORT}`)
  })
}

startServer().catch((err) => {
  console.error('Failed to start Contr3D Server:', err)
  process.exit(1)
})
