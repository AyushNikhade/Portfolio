import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { activity } from '../server/activity'

const origin = 'https://portfolio.test'
let database: PGlite
let folder: string
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'portfolio-activity-'))
  database = new PGlite(folder)
  await database.exec(await readFile('db/migrations/001_portfolio_activity.sql', 'utf8'))
  vi.stubEnv('VISITOR_SECRET', 'a long signing secret only used in these tests')
}, 60000)
beforeEach(async () => {
  await database.exec('TRUNCATE visitor_projects, visitors, registration_limits RESTART IDENTITY')
})
afterAll(async () => {
  vi.unstubAllEnvs()
  await database?.close()
  if (folder) await rm(folder, { recursive: true, force: true })
})

function call(action: 'visit' | 'approve', cookie = '', body: object = { projectId: null }, headers = {}) {
  return activity(new Request(origin + '/api/' + action, {
    method: 'POST', headers: { origin, cookie, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  }), action, (sql, params) => database.query(sql, params))
}
async function issue() {
  const response = await call('visit')
  const cookie = response.headers.get('set-cookie')!
  expect(cookie).toContain('HttpOnly')
  expect(cookie).toContain('Secure')
  return cookie.split(';')[0]
}

it('shares counts across browsers and persists approvals after reopening the database', async () => {
  const a = await issue()
  const b = await issue()
  const project = { projectId: '6', referrerDomain: 'linkedin.com' }
  const first = await (await call('visit', a, project)).json()
  expect(first).toEqual({ visitorId: 1, approved: false, visitors: 1, likes: 0, newlyApproved: false })
  await call('visit', a, project)
  const approvals = await Promise.all(Array.from({ length: 4 }, async () => (await call('approve', a)).json()))
  expect(approvals.filter(row => row.newlyApproved)).toHaveLength(1)
  expect(await (await call('visit', b)).json()).toMatchObject({ visitorId: 2, approved: false, visitors: 2, likes: 1 })
  await call('approve', b)
  await database.close()
  database = new PGlite(folder)
  expect(await (await call('visit', a)).json()).toMatchObject({ visitorId: 1, approved: true, visitors: 2, likes: 2 })
  expect((await database.query('SELECT project_id FROM visitor_projects')).rows).toEqual([{ project_id: '6' }])
  const stored = (await database.query('SELECT token_hash, first_referrer_domain FROM visitors WHERE id = 1')).rows[0]
  expect(stored).toMatchObject({ first_referrer_domain: 'linkedin.com', token_hash: expect.stringMatching(/^[a-f0-9]{64}$/) })
  expect(a).not.toContain((stored as { token_hash: string }).token_hash)
}, 30000)

it('does not count missing cookies, known previews, cross-origin posts or invalid projects', async () => {
  await issue()
  expect((await call('visit', '', { projectId: null, confirm: true })).status).toBe(401)
  expect((await call('approve')).status).toBe(401)
  expect((await call('visit', '', {}, { origin: 'https://other.test' })).status).toBe(403)
  expect((await call('visit', '', {}, { 'user-agent': 'Slackbot-LinkExpanding' })).status).toBe(403)
  expect((await call('visit', '', { projectId: 'unknown' })).status).toBe(400)
  expect((await database.query('SELECT id FROM visitors')).rows).toHaveLength(0)
})
it('limits new cookies while existing visitors can still return', async () => {
  const a = await issue()
  await database.exec('UPDATE registration_limits SET issued = 60')
  expect((await call('visit')).status).toBe(429)
  const response = await call('visit', a)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toContain('no-store')
})
it('returns an unavailable response for a database failure', async () => {
  const response = await activity(new Request(origin + '/api/visit', { method: 'POST',
    headers: { origin, 'content-type': 'application/json' }, body: '{"projectId":null}' }), 'visit',
    async () => { throw Error('private details') })
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain('private details')
})
