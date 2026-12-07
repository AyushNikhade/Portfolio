import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { Pool } from 'pg'

type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>
let pool: Pool | undefined
const query: Query = (sql, params) => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing')
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 5000 })
  return pool.query(sql, params)
}

function reply(body: object, status = 200, extra: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', ...extra } })
}

function referrerDomain(value: unknown, host: string) {
  if (typeof value !== 'string' || value.length > 253) return null
  const domain = value.toLowerCase()
  if (domain === host || !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(domain)) return null
  return domain
}

export async function activity(request: Request, action: 'visit' | 'approve', db: Query = query, secret = process.env.VISITOR_SECRET) {
  const url = new URL(request.url)
  if (request.method !== 'POST') return reply({}, 405, { Allow: 'POST' })
  if (request.headers.get('origin') !== url.origin) return reply({}, 403)
  if (/bot|spider|crawler|facebookexternalhit|preview|slackbot|whatsapp/i.test(request.headers.get('user-agent') ?? '')) {
    return reply({ error: 'Automated request' }, 403)
  }
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({}, 415)
  const input = await request.json().catch(() => null)
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply({}, 400)
  const body = input as Record<string, unknown>
  const project = body.projectId
  if (action === 'visit' && project !== null && (typeof project !== 'string' || !/^[1-7]$/.test(project))) return reply({}, 400)

  try {
    if (!secret || secret.length < 32) throw new Error('VISITOR_SECRET missing')
    const sign = (value: string) => createHmac('sha256', secret).update(value).digest('hex')
    const cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)portfolio_visitor=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/)
    if (!cookie || !timingSafeEqual(Buffer.from(cookie[2]), Buffer.from(sign(cookie[1])))) {
      if (action === 'approve' || body.confirm === true) return reply({ error: 'Visitor cookie required' }, 401)
      const hour = Math.floor(Date.now() / 3600000)
      const bucket = sign('limit:' + hour + ':' + (request.headers.get('x-vercel-forwarded-for') ?? 'local'))
      await db('DELETE FROM registration_limits WHERE expires_at <= now()')
      const limit = await db(`INSERT INTO registration_limits VALUES ($1, 1, now() + interval '1 hour')
        ON CONFLICT (bucket) DO UPDATE SET issued = registration_limits.issued + 1
        WHERE registration_limits.issued < 60 RETURNING issued`, [bucket])
      if (!limit.rows.length) return reply({}, 429)
      const token = randomBytes(32).toString('hex')
      const secure = url.protocol === 'https:' ? '; Secure' : ''
      return reply({ confirm: true }, 200, {
        'Set-Cookie': 'portfolio_visitor=' + token + '.' + sign(token) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000' + secure,
      })
    }

    const hash = createHash('sha256').update(cookie[1]).digest('hex')
    let newlyApproved = false
    if (action === 'visit') {
      // Touch an existing row first so repeat visits do not consume visitor numbers.
      await db(`WITH seen AS (
        UPDATE visitors SET last_seen_at = now() WHERE token_hash = $1 RETURNING id
      ), created AS (
        INSERT INTO visitors (token_hash, first_referrer_domain)
        SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM seen)
        ON CONFLICT (token_hash) DO UPDATE SET last_seen_at = now() RETURNING id
      )
      INSERT INTO visitor_projects (visitor_id, project_id)
      SELECT id, $3::text FROM (SELECT id FROM seen UNION ALL SELECT id FROM created) visitor
      WHERE $3::text IS NOT NULL
      ON CONFLICT (visitor_id, project_id) DO UPDATE SET last_viewed_at = now()`,
      [hash, referrerDomain(body.referrerDomain, url.hostname), project])
    } else {
      const updated = await db('UPDATE visitors SET approved_at = now() WHERE token_hash = $1 AND approved_at IS NULL RETURNING id', [hash])
      newlyApproved = updated.rows.length > 0
    }
    const result = await db(`SELECT id AS "visitorId", approved_at IS NOT NULL AS approved,
      (SELECT count(*)::integer FROM visitors) AS visitors,
      (SELECT count(approved_at)::integer FROM visitors) AS likes FROM visitors WHERE token_hash = $1`, [hash])
    if (!result.rows.length) return reply({}, 401)
    return reply({ ...result.rows[0], newlyApproved })
  } catch {
    return reply({ error: 'Activity temporarily unavailable' }, 503)
  }
}
