import type { ViteDevServer } from 'vite'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { activity } from './activity'

// Keep the local database outside Vite's served files and separate per checkout.
async function openLocalDatabase() {
  const checkout = createHash('sha256').update(process.cwd()).digest('hex').slice(0, 16)
  const dir = join(homedir(), '.portfolio-dev', checkout)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const keyFile = join(dir, 'visitor.key')
  try {
    await writeFile(keyFile, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  const secret = await readFile(keyFile, 'utf8')
  const db = new PGlite(join(dir, 'database'))
  const schema = await db.query<{ existing: string | null }>("SELECT to_regclass('visitors') AS existing")
  if (!schema.rows[0].existing) await db.exec(await readFile('db/migrations/001_portfolio_activity.sql', 'utf8'))
  return { db, secret }
}

export function configureActivity(server: ViteDevServer) {
  const useNeon = server.config.mode === 'neon'
  if (useNeon) process.loadEnvFile('.env.local')
  let local: ReturnType<typeof openLocalDatabase> | undefined
  server.httpServer?.once('close', () => { void local?.then(({ db }) => db.close()) })
  server.middlewares.use(async (req, res, next) => {
    const action = req.url?.split('?')[0].match(/^\/api\/(visit|approve)$/)?.[1]
    if (action !== 'visit' && action !== 'approve') return next()
    try {
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > 4096) { res.writeHead(413).end(); return }
        chunks.push(chunk)
      }
      const headers = new Headers()
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') headers.set(name, value)
      }
      headers.set('x-vercel-forwarded-for', req.socket.remoteAddress ?? 'local')
      const protocol = server.config.server.https ? 'https' : 'http'
      const request = new Request(protocol + '://' + req.headers.host + req.url, {
        method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(chunks).toString() : undefined,
      })
      let response: Response
      if (useNeon) {
        response = await activity(request, action)
      } else {
        local ??= openLocalDatabase().catch(error => { local = undefined; throw error })
        const { db, secret } = await local
        response = await activity(request, action, (sql, params) => db.query(sql, params), secret)
      }
      res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text())
    } catch {
      res.writeHead(503, { 'Cache-Control': 'private, no-store' }).end()
    }
  })
}
