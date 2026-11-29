import crypto from 'node:crypto'

export const SESSION_COOKIE_NAME = 'contr3d_session'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

const AUTH_SECRET =
  process.env.AUTH_SECRET?.trim() ||
  crypto.createHash('sha256').update(`contr3d:${process.cwd()}:session-key`).digest('hex')

export function hashPassword(plainPassword) {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    throw new Error('Password must be a non-empty string')
  }
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

export function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string') {
    return false
  }
  const parts = storedHash.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false
  }
  const [, salt, hexHash] = parts
  if (!salt || !hexHash) return false

  try {
    const expectedBuf = Buffer.from(hexHash, 'hex')
    const actualBuf = crypto.scryptSync(plainPassword, salt, expectedBuf.length)
    if (actualBuf.length !== expectedBuf.length) return false
    return crypto.timingSafeEqual(actualBuf, expectedBuf)
  } catch {
    return false
  }
}

function signPayloadSegment(encodedPayload) {
  return crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url')
}

export function signSessionToken(user) {
  const payload = {
    uid: user.id,
    username: user.username,
    role: user.role === 'admin' ? 'admin' : 'user',
    exp: Date.now() + SESSION_TTL_MS,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = signPayloadSegment(encoded)
  return `${encoded}.${sig}`
}

export function verifySessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return null
  }
  const dotIdx = token.indexOf('.')
  if (dotIdx <= 0 || dotIdx >= token.length - 1) return null

  const encoded = token.slice(0, dotIdx)
  const signature = token.slice(dotIdx + 1)
  const expectedSig = signPayloadSegment(encoded)

  try {
    const sigBuf = Buffer.from(signature, 'utf8')
    const expectedBuf = Buffer.from(expectedSig, 'utf8')
    if (sigBuf.length !== expectedBuf.length) return null
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null
    }

    return {
      userId: parsed.uid,
      username: typeof parsed.username === 'string' ? parsed.username : '',
      role: parsed.role === 'admin' ? 'admin' : 'user',
    }
  } catch {
    return null
  }
}

export function parseCookies(cookieHeader) {
  const map = new Map()
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
    return map
  }
  const pairs = cookieHeader.split(';')
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=')
    if (eqIdx <= 0) continue
    const key = pair.slice(0, eqIdx).trim()
    const val = pair.slice(eqIdx + 1).trim()
    if (!key) continue
    try {
      map.set(key, decodeURIComponent(val))
    } catch {
      map.set(key, val)
    }
  }
  return map
}

export function extractSessionToken(req) {
  const authHeader = req.headers.authorization
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) return token
  }
  const cookies = parseCookies(req.headers.cookie)
  return cookies.get(SESSION_COOKIE_NAME) || null
}

function isSecureRequest(req) {
  if (req.secure) return true
  const forwardedProto = req.headers['x-forwarded-proto']
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim() === 'https'
  }
  return false
}

export function setSessionCookie(req, res, token) {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000)
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ]
  if (isSecureRequest(req)) {
    parts.push('Secure')
  }
  res.setHeader('Set-Cookie', parts.join('; '))
}

export function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ]
  if (isSecureRequest(req)) {
    parts.push('Secure')
  }
  res.setHeader('Set-Cookie', parts.join('; '))
}
