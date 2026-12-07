/** Built Vite + real Chrome + FastAPI/JWT against verified disposable PostgreSQL. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

const database = new URL(process.env.FIELDOPS_TEST_DATABASE_URL || 'missing:')
assert.equal(database.protocol, 'postgresql+psycopg:')
assert.ok(['127.0.0.1', 'localhost'].includes(database.hostname) && database.port)
assert.match(database.pathname, /^\/fieldops_day9_test_[a-z0-9_]+$/)
assert.equal(database.search, '')

const { chromium } = await import(process.env.FIELDOPS_PLAYWRIGHT_MODULE || 'playwright')
const frontendDir = fileURLToPath(new URL('..', import.meta.url))
const backendDir = resolve(frontendDir, '../backend')
const python = process.env.FIELDOPS_TEST_PYTHON || resolve(backendDir, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const apiPort = Number(process.env.FIELDOPS_TEST_API_PORT || 8033)
const apiBase = `http://127.0.0.1:${apiPort}`
const base = 'http://127.0.0.1:5199'
const runId = randomUUID().slice(0, 8)
const screenshotDir = process.env.FIELDOPS_TEST_SCREENSHOT_DIR || resolve(tmpdir(), `fieldops-day13-${runId}`)
mkdirSync(screenshotDir, { recursive: true })
const server = spawn(python, ['-B', '-m', 'uvicorn', 'day9_server:create_app', '--factory', '--app-dir', 'tests', '--host', '127.0.0.1', '--port', String(apiPort), '--log-level', 'warning'], {
  cwd: backendDir, env: process.env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
})
server.stderr.resume()

const overviewPath = '/api/v1/analytics/overview'
const summaryPath = '/api/v1/finance/summary'
const overviewRoute = '**/backend/api/v1/analytics/overview?**'
const summaryRoute = '**/backend/api/v1/finance/summary?**'
const trail = 'Trail orientation'
const radio = 'Confirm radio coverage'
const errors = []
let frontend, browser, page
let passed = 0
function pass(label) {
  passed++
  console.log(`PASS ${label}`)
}

async function request(path, { method = 'GET', actor, body, expected = 200 } = {}) {
  const response = await fetch(apiBase + path, {
    method, headers: {
      ...(actor && { Authorization: `Bearer ${actor.token}` }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  })
  assert.equal(response.status, expected, `${method} ${path}`)
  return response.status === 204 ? null : response.json()
}

async function account(role) {
  const email = `analytics-${role}-${runId}@example.com`
  const password = `A!${randomUUID()}`
  await request('/auth/register', { method: 'POST', expected: 201, body: { email, password, name: `Analytics ${role}` } })
  const auth = await request('/auth/login', { method: 'POST', body: { email, password } })
  return { email, password, token: auth.access_token }
}

const title = (target, name) => target.getByRole('heading', { name, exact: true })
const metrics = target => target.getByRole('region', { name: 'Key metrics' })
const workspace = target => target.getByLabel('Select organization', { exact: true })
const financeRegions = target => target.getByRole('region', { name: /financial totals$/ })
const isPath = (req, path) => new URL(req.url()).pathname === `/backend${path}`

async function signIn(target, actor) {
  await target.getByLabel('Email address', { exact: true }).fill(actor.email)
  await target.getByLabel('Password', { exact: true }).fill(actor.password)
  await target.getByRole('button', { name: 'Sign in', exact: true }).click()
  await title(target, 'Overview').waitFor()
}

async function assertKpis(target, values) {
  await metrics(target).waitFor()
  for (const [label, value] of Object.entries(values)) {
    const card = metrics(target).getByRole('link').filter({ has: target.getByText(label, { exact: true }) })
    assert.equal(await card.locator('dd').textContent(), value, label)
  }
}

function observeRequests(target) {
  const requests = []
  target.on('request', req => requests.push(req))
  return requests
}

async function holdResponses(target, org, paths) {
  const release = Promise.withResolvers()
  const hooks = []
  for (const path of paths) {
    const matcher = url => url.pathname === `/backend${path}` && url.searchParams.get('organization_id') === org.id
    const ready = Promise.withResolvers()
    const done = Promise.withResolvers()
    await target.route(matcher, async route => {
      try {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        ready.resolve()
        await release.promise
        // The client may already have aborted this intercepted request.
        await route.fulfill({ response }).catch(() => {})
      } catch (error) {
        ready.reject(error)
      } finally {
        done.resolve()
      }
    }, { times: 1 })
    hooks.push({ ready, done })
  }
  return {
    ready: () => Promise.all(hooks.map(hook => hook.ready.promise)),
    release: async () => {
      release.resolve()
      await Promise.all(hooks.map(hook => hook.done.promise))
    },
  }
}

async function watchForOldContent(target) {
  await target.evaluate(needles => {
    const matches = []
    const observer = new MutationObserver(() => {
      const text = document.querySelector('main')?.innerText || ''
      matches.push(...needles.filter(needle => text.includes(needle)))
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
    window.readAnalyticsLeaks = () => { observer.disconnect(); return matches }
  }, [trail, 'USD 100.30'])
}

const fail = route => route.fulfill({ status: 503, json: { detail: 'Temporary QA read failure' } })

try {
  let health
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try { health = await request('/health'); break } catch { await new Promise(done => setTimeout(done, 200)) }
    if (server.exitCode !== null) throw new Error('Isolated analytics API exited before startup')
  }
  assert.ok(health, 'Isolated analytics API did not become ready within 120 seconds')
  assert.equal(health?.test_database, database.pathname.slice(1), 'Verify exact disposable database before writes')
  assert.equal(health?.database_type, 'postgresql')

  const roles = ['Owner', 'Admin', 'Treasurer', 'Member', 'Viewer', 'Logistics']
  const actors = {}
  for (const role of roles) actors[role] = await account(role)
  const owner = actors.Owner
  const create = (path, body) => request(path, { actor: owner, method: 'POST', body, expected: 201 })
  const patch = (path, body) => request(path, { actor: owner, method: 'PATCH', body })
  const orgBody = name => ({ name: `${name} ${runId}`, organization_type: 'NGO', country: 'LB', city: 'Beirut', allow_possible_duplicate: true })
  const org = await create('/organizations', orgBody('Cedar field team'))
  const empty = await create('/organizations', orgBody('Empty training workspace'))
  for (const role of roles.slice(1)) {
    await create(`/organizations/${org.id}/members`, { email: actors[role].email, role })
  }
  const date = offsetHours => new Date(Date.now() + offsetHours * 3_600_000).toISOString()
  const event = (name, hour) => create('/api/v1/events', {
    organization_id: org.id, title: name, start_at: date(hour), end_at: date(hour + 6),
  })
  const upcoming = await event(trail, 24)
  const ongoing = await event('Riverside cleanup', -2)
  const past = await event('First aid field exercise', -48)
  const cancelled = await event('Cancelled mock briefing', 72)
  const eventStatus = (row, status) => patch(`/api/v1/events/${row.id}/status`, { status })
  await eventStatus(ongoing, 'active')
  await eventStatus(past, 'active')
  await eventStatus(cancelled, 'cancelled')

  const people = []
  for (const full_name of ['Maya Test', 'Karim Test', 'Lea Test']) {
    people.push(await create('/api/v1/participants', { organization_id: org.id, full_name }))
  }
  const register = (row, person) => create('/api/v1/registrations', { event_id: row.id, participant_id: person.id })
  const visit = await register(ongoing, people[0])
  await register(ongoing, people[1])
  const previous = await register(past, people[1])
  await register(upcoming, people[0])
  const withdrawn = await register(upcoming, people[2])
  await patch(`/api/v1/registrations/${withdrawn.id}/cancel`)
  await patch(`/api/v1/registrations/${visit.id}/attendance`)
  await patch(`/api/v1/registrations/${previous.id}/attendance`)
  await eventStatus(past, 'completed')

  const task = (title, hour) => create('/api/v1/tasks', { event_id: upcoming.id, title, due_at: date(hour) })
  await task(radio, -8)
  const active = await task('Print route maps', 20)
  const done = await task('Book meeting point', -30)
  await patch(`/api/v1/tasks/${active.id}/status`, { status: 'in_progress' })
  await patch(`/api/v1/tasks/${done.id}/status`, { status: 'done' })

  const item = (name, minimum_quantity) => create('/api/v1/inventory/items', { organization_id: org.id, name, minimum_quantity })
  const batteries = await item('Radio battery packs', '8.00')
  await item('First aid refill kits', '3.00')
  await create('/api/v1/inventory/movements', {
    organization_id: org.id, item_id: batteries.id, movement_type: 'opening', quantity_delta: '4.00',
  })

  const finance = '/api/v1/finance'
  let usd
  for (const [currency, planned_amount] of [['USD', '100.30'], ['EUR', '55.50'], ['GBP', '125.00'], ['LBP', '4500000.00']]) {
    const budget = await create(`${finance}/budgets`, {
      organization_id: org.id, name: `${currency} field allowance`, currency, planned_amount, operation_id: randomUUID(),
    })
    if (currency === 'USD') usd = budget
  }
  for (const [kind, amount] of [['expense', '0.10'], ['expense', '0.20'], ['income', '10.50']]) {
    await create(`${finance}/entries`, {
      organization_id: org.id, budget_id: usd.id, kind, amount, category: 'Field costs',
      description: 'Synthetic receipt', occurred_on: date(0).slice(0, 10), operation_id: randomUUID(),
    })
  }

  frontend = await preview({ root: frontendDir, preview: { host: '127.0.0.1', port: 5199, strictPort: true, proxy: {
    '/backend': { target: apiBase, changeOrigin: true, rewrite: path => path.replace(/^\/backend/, '') },
  } } })
  browser = await chromium.launch({ channel: process.env.FIELDOPS_BROWSER_CHANNEL || 'chrome', headless: true })
  const browserPage = async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, timezoneId: 'Asia/Beirut', locale: 'en-US' })
    const target = await context.newPage()
    target.on('pageerror', error => errors.push(error.message))
    return target
  }
  page = await browserPage()
  await page.goto(`${base}/dashboard`)
  await signIn(page, owner)
  await workspace(page).selectOption(org.id)
  const expectedKpis = { 'Upcoming events': '1', 'Organization participants': '3', 'Task completion': '33.3%', 'Low-stock items': '2' }
  await assertKpis(page, expectedKpis)
  assert.equal(await page.getByRole('link', { name: trail, exact: true }).getAttribute('href'), `/events/${upcoming.id}`)
  assert.equal(await page.getByRole('link', { name: radio, exact: true }).getAttribute('href'), `/events/${upcoming.id}#tasks`)
  assert.equal(await page.getByRole('link', { name: 'Open inventory' }).getAttribute('href'), '/inventory')
  assert.equal(await page.getByRole('link', { name: 'Create event' }).getAttribute('href'), '/events/new')
  await page.getByText('FieldOps Pro is connected', { exact: true }).waitFor()
  assert.match(await page.getByRole('main').innerText(), /2 of 3 eligible registrations checked in/)
  await page.getByText('66.7%', { exact: true }).waitFor()
  assert.equal(await page.getByText('Cancelled mock briefing', { exact: true }).count(), 0)
  await page.getByText('First aid refill kits', { exact: true }).waitFor()
  await page.getByText('Radio battery packs', { exact: true }).waitFor()
  const chart = page.getByRole('group', { name: 'Task status breakdown' })
  assert.deepEqual(await chart.locator('li').allTextContents(), ['To do 1', 'In progress 1', 'Completed 1'])
  pass('Owner KPIs and all operational panels match seeded records and preserve navigation and service status')

  const usdTotals = page.getByRole('region', { name: 'USD financial totals' })
  await usdTotals.getByText('USD 10.20', { exact: true }).waitFor()
  assert.deepEqual(await usdTotals.locator('dd').allTextContents(), ['USD 100.30', 'USD 10.50', 'USD 0.30', 'USD 100.00', 'USD 10.20'])
  assert.equal(await financeRegions(page).count(), 4)
  await page.getByText('LBP 4,500,000.00', { exact: true }).first().waitFor()
  pass('exact Day 12 totals display in four distinct currencies')

  if (process.env.FIELDOPS_UI_CAPTURE) {
    const { reviewInterface } = await import('./ui-review.mjs')
    await reviewInterface({ page, browser, base, eventId: upcoming.id, mode: process.env.FIELDOPS_UI_CAPTURE })
  }

  for (const [label, width, height] of [['desktop', 1440, 1050], ['mobile', 390, 844], ['narrow', 320, 800]]) {
    await page.setViewportSize({ width, height })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, label)
    if (label !== 'narrow') await page.screenshot({ path: resolve(screenshotDir, `day13-dashboard-${label}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1050 })
  pass('desktop and mobile widths fit with no horizontal document overflow')

  for (const role of roles.slice(1)) {
    const target = await browserPage()
    const calls = observeRequests(target)
    await target.goto(`${base}/dashboard`)
    await signIn(target, actors[role])
    await assertKpis(target, expectedKpis)
    await target.waitForLoadState('networkidle')
    const canRead = ['Admin', 'Treasurer'].includes(role)
    assert.equal(calls.filter(req => isPath(req, overviewPath)).length, 1, role)
    assert.equal(calls.filter(req => isPath(req, summaryPath)).length, Number(canRead), role)
    assert.equal(await financeRegions(target).count(), canRead ? 4 : 0, role)
    assert.equal(await title(target, 'Financial summary').count(), Number(canRead), role)
    assert.equal(await target.getByRole('link', { name: 'Create event' }).count(), Number(role === 'Admin'))
    await target.context().close()
    pass(`${role} sees permitted blocks and makes only authorized reads`)
  }

  await workspace(page).selectOption(empty.id)
  await page.getByText('No upcoming events are scheduled.', { exact: true }).waitFor()
  await assertKpis(page, { 'Upcoming events': '0', 'Organization participants': '0', 'Task completion': '0%', 'Low-stock items': '0' })
  await page.getByText('No registrations qualify for the attendance rate yet.', { exact: true }).waitFor()
  await page.getByText('Financial totals will appear when budgets are added.', { exact: true }).waitFor()
  assert.equal(await financeRegions(page).count(), 0)
  pass('organization switch shows explicit empty, zero and unavailable states')

  await workspace(page).selectOption(org.id)
  await usdTotals.getByText('USD 10.20', { exact: true }).waitFor()
  await page.route(overviewRoute, fail)
  await page.route(summaryRoute, fail)
  await page.reload()
  await title(page, 'Couldn’t load operations overview').waitFor()
  await title(page, 'Couldn’t load financial summary').waitFor()
  assert.equal(await metrics(page).count(), 0)
  assert.equal(await financeRegions(page).count(), 0)
  await page.unroute(overviewRoute, fail)
  await page.unroute(summaryRoute, fail)
  const retries = page.getByRole('button', { name: 'Try again' })
  await retries.nth(0).click()
  await page.getByRole('alert').filter({ hasText: 'Couldn’t load financial summary' }).getByRole('button', { name: 'Try again' }).click()
  await assertKpis(page, expectedKpis)
  await usdTotals.getByText('USD 10.20', { exact: true }).waitFor()
  pass('operations and finance handle read failures and retry independently')

  const switchDelay = await holdResponses(page, org, [overviewPath, summaryPath])
  await page.reload()
  await switchDelay.ready()
  await page.getByRole('status').filter({ hasText: 'Loading operations overview' }).waitFor()
  await page.getByRole('status').filter({ hasText: 'Loading financial summary' }).waitFor()
  assert.equal(await metrics(page).count(), 0)
  assert.equal(await financeRegions(page).count(), 0)
  await watchForOldContent(page)
  await workspace(page).selectOption(empty.id)
  await page.getByText('No upcoming events are scheduled.', { exact: true }).waitFor()
  await page.getByText('Financial totals will appear when budgets are added.', { exact: true }).waitFor()
  await switchDelay.release()
  await page.waitForLoadState('networkidle')
  assert.deepEqual(await page.evaluate(() => window.readAnalyticsLeaks()), [])
  assert.equal(await workspace(page).inputValue(), empty.id)
  pass('loading never renders zero placeholders and delayed reads never flash after switching organizations')

  await workspace(page).selectOption(org.id)
  await usdTotals.getByText('USD 10.20', { exact: true }).waitFor()
  const sessionDelay = await holdResponses(page, org, [overviewPath, summaryPath])
  await page.reload()
  await sessionDelay.ready()
  await page.getByRole('button', { name: 'Account options', exact: true }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByLabel('Email address', { exact: true }).waitFor()
  const replacementRequests = observeRequests(page)
  await signIn(page, actors.Member)
  await assertKpis(page, expectedKpis)
  await sessionDelay.release()
  await page.waitForLoadState('networkidle')
  assert.equal(await page.getByText('USD 100.30', { exact: true }).count(), 0)
  assert.equal(await title(page, 'Financial summary').count(), 0)
  assert.equal(replacementRequests.filter(req => isPath(req, summaryPath)).length, 0)
  assert.deepEqual(errors, [])
  pass('logout and replacement Member session discard delayed Owner responses without runtime errors')

  console.log(`DAY 13 ANALYTICS BROWSER RESULT: ${passed} scenarios passed; all data confined to ${health.test_database}`)
  console.log(`Screenshots: ${screenshotDir}`)
} catch (error) {
  if (page) await page.screenshot({ path: resolve(screenshotDir, 'day13-dashboard-failure.png'), fullPage: true }).catch(() => {})
  console.log(`Failure screenshot directory: ${screenshotDir}`)
  throw error
} finally {
  if (browser) await browser.close()
  if (frontend) await new Promise(done => frontend.httpServer.close(done))
  server.kill()
  await new Promise(done => {
    if (server.exitCode !== null) return done()
    server.once('exit', done)
    setTimeout(done, 2000)
  })
}
