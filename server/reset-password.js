import 'dotenv/config'
import { hashPassword } from './auth.js'
import {
  closeDatabase,
  dbGet,
  dbRun,
  dbTargetLabel,
  ensureDefaultSeedAndMigrate,
  toDbDateTime,
} from './db.js'

async function main() {
  const args = process.argv.slice(2)
  const username =
    (args.length >= 2 ? args[0] : process.env.ADMIN_DEFAULT_USERNAME)?.trim() || 'admin'
  const newPassword =
    args.length >= 2
      ? args[1]
      : args.length === 1
        ? args[0]
        : process.env.ADMIN_DEFAULT_PASSWORD || ''

  if (!newPassword || newPassword.length < 4) {
    console.error(
      'Error: Password must be at least 4 characters. Pass <username> <password>, <password>, or set ADMIN_DEFAULT_PASSWORD in .env.'
    )
    process.exitCode = 1
    return
  }

  await ensureDefaultSeedAndMigrate()

  const existing = await dbGet(
    'SELECT id, username, role FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
    [username]
  )
  const passwordHash = hashPassword(newPassword)

  if (existing) {
    await dbRun('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, existing.id])
    console.log(
      `Updated password for "${existing.username}" (${existing.role}) in ${dbTargetLabel}.`
    )
  } else {
    const nowMs = Date.now()
    const newId = `usr_${nowMs}_${Math.random().toString(36).slice(2, 7)}`
    await dbRun(
      `INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)`,
      [newId, username, passwordHash, 'admin', toDbDateTime(nowMs)]
    )
    console.log(`Created admin user "${username}" in ${dbTargetLabel}.`)
  }
}

main()
  .catch((err) => {
    console.error('Failed to reset password:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeDatabase().catch(() => {})
  })
