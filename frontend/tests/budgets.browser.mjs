/** Real Chrome -> built Vite -> FastAPI/JWT -> verified disposable PostgreSQL. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { preview } from 'vite'

const databaseUrl = new URL(process.env.FIELDOPS_TEST_DATABASE_URL || 'missing:')
assert.equal(databaseUrl.protocol, 'postgresql+psycopg:')
assert.ok(['127.0.0.1', 'localhost'].includes(databaseUrl.hostname) && databaseUrl.port)
assert.match(databaseUrl.pathname, /^\/fieldops_day9_test_[a-z0-9_]+$/)
assert.equal(databaseUrl.search, '')
const { chromium } = await import(process.env.FIELDOPS_PLAYWRIGHT_MODULE || 'playwright')
const frontendDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const backendDir = resolve(frontendDir, '../backend')
const python = process.env.FIELDOPS_TEST_PYTHON || resolve(backendDir, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const apiPort = Number(process.env.FIELDOPS_TEST_API_PORT || 8032)
const apiBase = `http://127.0.0.1:${apiPort}`
const server = spawn(python, ['-B', '-m', 'uvicorn', 'day9_server:create_app', '--factory', '--app-dir', 'tests', '--host', '127.0.0.1', '--port', String(apiPort), '--log-level', 'warning'], {
  cwd: backendDir, env: process.env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
})
server.stderr.on('data', () => {})
const runId = randomUUID().slice(0, 8)
const screenshotDir = process.env.FIELDOPS_TEST_SCREENSHOT_DIR || resolve(tmpdir(), `fieldops-day12-${runId}`)
mkdirSync(screenshotDir, { recursive: true })
const passes = []
const pass = label => { passes.push(label); console.log(`PASS ${label}`) }
const runtimeErrors = []
let frontend, browser, page
const base = 'http://127.0.0.1:5198'
const finance = '/api/v1/finance'
const heading = (name, target = page) => target.getByRole('heading', { name, exact: true })
const formByField = (label, target = page) => target.locator('form').filter({ has: target.getByLabel(label, { exact: true }) })

async function request(path, { actor, method = 'GET', body, expected = 200 } = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    method, headers: { ...(actor ? { Authorization: `Bearer ${actor.token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000),
  })
  assert.equal(response.status, expected, `${method} ${path} HTTP status`)
  return response.status === 204 ? null : response.json()
}
async function account(label) {
  const values = { name: `Budget ${label} ${runId}`, email: `budget-browser-${label}-${runId}@example.com`, password: `A!${randomUUID()}${randomUUID()}` }
  const profile = await request('/auth/register', { method: 'POST', body: values, expected: 201 })
  const login = await request('/auth/login', { method: 'POST', body: { email: values.email, password: values.password } })
  return { ...values, id: profile.id, token: login.access_token }
}
async function signIn(target, actor, allowed = true) {
  await target.goto(`${base}/budgets`)
  await target.getByLabel('Email address', { exact: true }).fill(actor.email)
  await target.getByLabel('Password', { exact: true }).fill(actor.password)
  await target.getByRole('button', { name: 'Sign in', exact: true }).click()
  if (allowed) await heading('Budget management', target).waitFor()
  else await target.getByRole('button', { name: 'Account options', exact: true }).waitFor()
  await target.waitForLoadState('networkidle')
}
async function save(form, button, method, pathPart, expected = 200) {
  const response = page.waitForResponse(r => r.url().includes(pathPart) && r.request().method() === method)
  await form.getByRole('button', { name: button, exact: true }).click()
  const result = await response
  assert.equal(result.status(), expected, `${button}: expected HTTP ${expected}`)
  // A response arrives before query invalidation and the success callback finish.
  // Wait for the editor to close before opening the next editor of the same type.
  if (expected < 400) await form.waitFor({ state: 'hidden' })
  await page.waitForLoadState('networkidle')
  return result.json()
}

try {
  let health
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try { health = await request('/health'); break } catch { await new Promise(done => setTimeout(done, 200)) }
    if (server.exitCode !== null) throw new Error('Isolated budget API exited before startup')
  }
  assert.ok(health, 'Isolated budget API did not become ready within 120 seconds')
  assert.equal(health?.test_database, databaseUrl.pathname.slice(1), 'Verify exact disposable database before writes')
  assert.equal(health?.database_type, 'postgresql')
  const actors = {}
  for (const role of ['Owner', 'Treasurer', 'Admin', 'Member', 'Viewer', 'Logistics', 'Outsider']) actors[role] = await account(role)
  const owner = actors.Owner
  const orgBody = name => ({ name: `${runId} ${name}`, organization_type: 'NGO', country: 'LB', city: 'Beirut', allow_possible_duplicate: true })
  const org = await request('/organizations', { actor: owner, method: 'POST', body: orgBody('Budget team'), expected: 201 })
  const other = await request('/organizations', { actor: owner, method: 'POST', body: orgBody('Other budget team'), expected: 201 })
  for (const role of ['Treasurer', 'Admin', 'Member', 'Viewer', 'Logistics']) {
    await request(`/organizations/${org.id}/members`, { actor: owner, method: 'POST', expected: 201, body: { email: actors[role].email, role } })
  }
  const event = await request('/api/v1/events', { actor: owner, method: 'POST', expected: 201, body: {
    organization_id: org.id, title: `Camp ${runId}`, start_at: '2027-04-01T09:00:00+03:00', end_at: '2027-04-02T17:00:00+03:00',
  } })
  frontend = await preview({ root: frontendDir, preview: { host: '127.0.0.1', port: 5198, strictPort: true, proxy: { '/backend': { target: apiBase, changeOrigin: true, rewrite: path => path.replace(/^\/backend/, '') } } } })
  browser = await chromium.launch({ channel: process.env.FIELDOPS_BROWSER_CHANNEL || 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, timezoneId: 'Asia/Beirut' })
  page = await context.newPage()
  page.on('pageerror', error => runtimeErrors.push(error.message))
  await signIn(page, owner)
  await page.getByLabel('Select organization', { exact: true }).selectOption(org.id)
  await heading('Budget management').waitFor()
  pass('real Owner authentication, protected budget route and navigation')

  await page.getByRole('button', { name: 'Create budget', exact: true }).click()
  const budgetForm = formByField('Budget name')
  const budgetName = `Camp spending ${runId}`
  await budgetForm.getByLabel('Budget name', { exact: true }).fill(budgetName)
  await budgetForm.getByLabel('Event', { exact: true }).selectOption(event.id)
  await budgetForm.getByLabel('Currency', { exact: true }).selectOption('USD')
  await budgetForm.getByLabel('Planned amount', { exact: true }).fill('100.001')
  await budgetForm.getByRole('button', { name: 'Save budget', exact: true }).click()
  await budgetForm.getByRole('alert').first().waitFor()
  await budgetForm.getByLabel('Planned amount', { exact: true }).fill('100.30')
  const budget = await save(budgetForm, 'Save budget', 'POST', '/finance/budgets', 201)
  assert.equal(budget.event_id, event.id)
  assert.equal(budget.planned_amount, '100.30')
  await page.getByRole('button', { name: `Open budget ${budgetName}`, exact: true }).waitFor()
  pass('event budget creation rejects excess precision and persists exact currency/event/amount')

  await page.getByRole('button', { name: 'Create budget', exact: true }).click()
  await budgetForm.getByLabel('Budget name', { exact: true }).fill(`General EUR ${runId}`)
  await budgetForm.getByLabel('Event', { exact: true }).selectOption('')
  await budgetForm.getByLabel('Currency', { exact: true }).selectOption('EUR')
  await budgetForm.getByLabel('Planned amount', { exact: true }).fill('50.00')
  const general = await save(budgetForm, 'Save budget', 'POST', '/finance/budgets', 201)
  assert.equal(general.event_id, null)
  pass('organization-level general budget stays separate from event and currency totals')

  async function record(kind, description, amount) {
    await page.getByRole('button', { name: 'Record income or expense', exact: true }).click()
    const form = formByField('Amount')
    await form.getByLabel('Budget', { exact: true }).selectOption(budget.id)
    await form.getByLabel('Type', { exact: true }).selectOption(kind)
    await form.getByLabel('Category', { exact: true }).fill(kind === 'income' ? 'Donations' : 'Supplies')
    await form.getByLabel('Description', { exact: true }).fill(description)
    await form.getByLabel('Amount', { exact: true }).fill(amount)
    await form.getByLabel('Record date', { exact: true }).fill('2026-11-11')
    return save(form, 'Save record', 'POST', '/finance/entries', 201)
  }
  const expense = await record('expense', 'Transport deposit', '0.10')
  const materials = await record('expense', 'Camp materials', '0.20')
  await record('income', 'Sponsor contribution', '10.50')
  let summary = await request(`${finance}/summary?organization_id=${org.id}`, { actor: owner })
  assert.deepEqual(summary.find(row => row.currency === 'USD'), { currency: 'USD', planned_amount: '100.30', spent: '0.30', income: '10.50', remaining: '100.00', net: '10.20' })
  assert.equal(summary.find(row => row.currency === 'EUR').planned_amount, '50.00')
  assert.equal(expense.event_id, event.id)
  pass('income and expense workflows calculate exact 0.10 + 0.20, remaining and net separately')

  await page.getByRole('button', { name: 'Edit record Transport deposit', exact: true }).click()
  const editRecord = formByField('Amount')
  await editRecord.getByLabel('Amount', { exact: true }).fill('1.10')
  await editRecord.getByLabel('Reason for change', { exact: true }).fill('Correct receipt amount')
  await save(editRecord, 'Save record', 'PATCH', `/finance/entries/${expense.id}`)
  let stored = await request(`${finance}/entries/${expense.id}?organization_id=${org.id}`, { actor: owner })
  assert.equal(stored.amount, '1.10')
  assert.equal(stored.version, 2)
  pass('expense correction requires a reason and advances optimistic version')

  // A second editor updates the record while the first editor remains open.
  await page.getByRole('button', { name: 'Edit record Camp materials', exact: true }).click()
  await request(`${finance}/entries/${materials.id}?organization_id=${org.id}`, { actor: owner, method: 'PATCH', body: {
    operation_id: randomUUID(), expected_version: materials.version, reason: 'Concurrent receipt clarification', description: 'Camp materials confirmed',
  } })
  await editRecord.getByLabel('Amount', { exact: true }).fill('0.40')
  await editRecord.getByLabel('Reason for change', { exact: true }).fill('Old editor attempt')
  await save(editRecord, 'Save record', 'PATCH', `/finance/entries/${materials.id}`, 409)
  await editRecord.getByRole('alert').filter({ hasText: /changed/i }).waitFor()
  await editRecord.getByRole('button', { name: 'Cancel', exact: true }).click()
  const preserved = await request(`${finance}/entries/${materials.id}?organization_id=${org.id}`, { actor: owner })
  assert.equal(preserved.amount, '0.20')
  assert.equal(preserved.description, 'Camp materials confirmed')
  pass('stale financial editor shows conflict and preserves the other editor’s correction')

  await page.getByLabel('Search financial records', { exact: true }).fill('Transport')
  await page.getByRole('button', { name: 'Edit record Transport deposit', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Edit record Camp materials confirmed', exact: true }).count(), 0)
  await page.getByLabel('Search financial records', { exact: true }).fill('')
  await page.getByLabel('Record type', { exact: true }).selectOption('income')
  await page.getByRole('button', { name: 'Edit record Sponsor contribution', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Edit record Transport deposit', exact: true }).count(), 0)
  await page.getByLabel('Record type', { exact: true }).selectOption('')
  await page.getByLabel('Event filter', { exact: true }).selectOption(event.id)
  await page.getByRole('button', { name: 'Edit record Transport deposit', exact: true }).waitFor()
  await page.getByLabel('Event filter', { exact: true }).selectOption('')
  pass('search, record-type and event filters narrow actual financial records')

  await page.getByRole('button', { name: 'Void record Transport deposit', exact: true }).click()
  const reasonForm = formByField('Reason for change')
  await reasonForm.getByLabel('Reason for change', { exact: true }).fill('Duplicate receipt cancelled')
  await save(reasonForm, 'Confirm void', 'POST', `/entries/${expense.id}/void`)
  stored = await request(`${finance}/entries/${expense.id}?organization_id=${org.id}`, { actor: owner })
  assert.equal(stored.status, 'void')
  assert.equal(stored.amount, '1.10')
  summary = await request(`${finance}/summary?organization_id=${org.id}`, { actor: owner })
  assert.equal(summary.find(row => row.currency === 'USD').spent, '0.20')
  await page.getByLabel('Record status', { exact: true }).selectOption('void')
  await page.getByText('Transport deposit', { exact: true }).waitFor()
  await page.getByLabel('Record status', { exact: true }).selectOption('')
  pass('void preserves original record and removes it from actual expenses')

  await page.getByRole('button', { name: `Edit budget ${budgetName}`, exact: true }).click()
  await budgetForm.getByLabel('Planned amount', { exact: true }).fill('120.30')
  await budgetForm.getByLabel('Reason for change', { exact: true }).fill('Additional transport allowance')
  await save(budgetForm, 'Save budget', 'PATCH', `/budgets/${budget.id}`)
  await page.getByRole('button', { name: `Archive budget ${budgetName}`, exact: true }).click()
  await reasonForm.getByLabel('Reason for change', { exact: true }).fill('Event accounts closed')
  await save(reasonForm, 'Confirm archive', 'POST', `/budgets/${budget.id}/archive`)
  await page.getByRole('button', { name: `Restore budget ${budgetName}`, exact: true }).click()
  await reasonForm.getByLabel('Reason for change', { exact: true }).fill('Reopen accounts for review')
  await save(reasonForm, 'Confirm restore', 'POST', `/budgets/${budget.id}/restore`)
  pass('budget editing and reversible archive/restore retain financial records')

  await page.getByRole('button', { name: `View history ${budgetName}`, exact: true }).click()
  await page.getByText('Correct receipt amount', { exact: true }).waitFor()
  await page.getByText('Duplicate receipt cancelled', { exact: true }).waitFor()
  const history = await request(`${finance}/budgets/${budget.id}/history?organization_id=${org.id}`, { actor: owner })
  assert.ok(history.some(row => row.action === 'entry_update' && row.before.amount === '0.10' && row.after.amount === '1.10' && row.actor_id === owner.id))
  assert.ok(history.some(row => row.action === 'entry_void'))
  pass('auditable before/after amounts, actors and correction/void reasons are retained')

  // Simulate a committed save whose HTTP response is lost, then retry unchanged.
  await page.getByRole('button', { name: 'Record income or expense', exact: true }).click()
  const entryForm = formByField('Amount')
  await entryForm.getByLabel('Budget', { exact: true }).selectOption(budget.id)
  await entryForm.getByLabel('Type', { exact: true }).selectOption('expense')
  await entryForm.getByLabel('Category', { exact: true }).fill('Supplies')
  await entryForm.getByLabel('Description', { exact: true }).fill('Retry-safe receipt')
  await entryForm.getByLabel('Amount', { exact: true }).fill('2.00')
  await entryForm.getByLabel('Record date', { exact: true }).fill('2026-11-11')
  let firstPayload, retryPayload
  await page.route('**/backend/api/v1/finance/entries?**', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'Temporary financial refresh failure' }) }))
  await page.route('**/backend/api/v1/finance/entries', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    firstPayload = route.request().postDataJSON()
    const response = await route.fetch()
    assert.equal(response.status(), 201)
    await route.abort('failed')
  }, { times: 1 })
  await entryForm.getByRole('button', { name: 'Save record', exact: true }).click()
  await entryForm.getByRole('alert').first().waitFor()
  await heading('Unable to load complete financial records').waitFor()
  assert.equal(await entryForm.getByLabel('Description', { exact: true }).inputValue(), 'Retry-safe receipt')
  await page.unroute('**/backend/api/v1/finance/entries?**')
  const retryRequest = page.waitForRequest(r => r.url().endsWith('/finance/entries') && r.method() === 'POST')
  await save(entryForm, 'Save record', 'POST', '/finance/entries', 201)
  retryPayload = (await retryRequest).postDataJSON()
  assert.equal(retryPayload.operation_id, firstPayload.operation_id)
  const retried = await request(`${finance}/entries?organization_id=${org.id}&search=Retry-safe`, { actor: owner })
  assert.equal(retried.length, 1)
  pass('lost committed response plus failed refresh preserves editor/key and retries without duplicate expenses')

  for (const role of ['Treasurer', 'Admin', 'Member', 'Viewer', 'Logistics']) {
    const roleContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const rolePage = await roleContext.newPage()
    const financialReads = []
    rolePage.on('request', request => { if (request.url().includes('/api/v1/finance/') && request.method() === 'GET') financialReads.push(request.url()) })
    rolePage.on('pageerror', error => runtimeErrors.push(error.message))
    const allowed = ['Treasurer', 'Admin'].includes(role)
    await signIn(rolePage, actors[role], allowed)
    if (role === 'Treasurer') {
      await rolePage.getByRole('button', { name: 'Create budget', exact: true }).click()
      const treasurerForm = formByField('Budget name', rolePage)
      await treasurerForm.getByLabel('Budget name', { exact: true }).fill('Treasurer allowance')
      await treasurerForm.getByLabel('Planned amount', { exact: true }).fill('25.00')
      const response = rolePage.waitForResponse(r => r.url().includes('/finance/budgets') && r.request().method() === 'POST')
      await treasurerForm.getByRole('button', { name: 'Save budget', exact: true }).click()
      assert.equal((await response).status(), 201)
      await rolePage.waitForLoadState('networkidle')
      await rolePage.getByRole('button', { name: 'Record income or expense', exact: true }).click()
      const treasurerEntry = formByField('Amount', rolePage)
      await treasurerEntry.getByLabel('Budget', { exact: true }).selectOption(budget.id)
      await treasurerEntry.getByLabel('Type', { exact: true }).selectOption('expense')
      await treasurerEntry.getByLabel('Category', { exact: true }).fill('Transport')
      await treasurerEntry.getByLabel('Description', { exact: true }).fill('Treasurer event expense')
      await treasurerEntry.getByLabel('Amount', { exact: true }).fill('5.10')
      await treasurerEntry.getByLabel('Record date', { exact: true }).fill('2026-11-12')
      const entryResponse = rolePage.waitForResponse(r => r.url().includes('/finance/entries') && r.request().method() === 'POST')
      await treasurerEntry.getByRole('button', { name: 'Save record', exact: true }).click()
      const recorded = await entryResponse
      assert.equal(recorded.status(), 201)
      const treasurerRecord = await recorded.json()
      assert.equal(treasurerRecord.created_by, actors.Treasurer.id)
      assert.equal(treasurerRecord.event_id, event.id)
    } else {
      assert.equal(await rolePage.getByRole('button', { name: 'Create budget', exact: true }).count(), 0)
      assert.equal(await rolePage.getByRole('button', { name: 'Record income or expense', exact: true }).count(), 0)
      await request(`${finance}/summary?organization_id=${org.id}`, { actor: actors[role], expected: allowed ? 200 : 403 })
      await request(`${finance}/budgets`, { actor: actors[role], method: 'POST', expected: 403, body: {
        organization_id: org.id, operation_id: randomUUID(), name: 'Denied', currency: 'USD', planned_amount: '1.00',
      } })
      if (!allowed) {
        assert.equal(await rolePage.getByRole('link', { name: 'Budgets', exact: true }).count(), 0)
        assert.deepEqual(financialReads, [], 'Restricted roles must not fetch financial records')
      }
    }
    await roleContext.close()
    pass(`${role} financial visibility and write permissions enforced through authenticated browser and API`)
  }
  await request(`${finance}/budgets/${budget.id}?organization_id=${other.id}`, { actor: owner, expected: 404 })
  await request(`${finance}/entries/${expense.id}?organization_id=${other.id}`, { actor: owner, expected: 404 })
  await request(`${finance}/summary?organization_id=${org.id}`, { actor: actors.Outsider, expected: 404 })
  pass('cross-organization budget/entry identifiers and outsider financial access return 404')

  await request(`/organizations/${org.id}/archive`, { actor: owner, method: 'POST', body: { confirmation_name: org.name } })
  await page.reload()
  await heading(org.name).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Create budget', exact: true }).count(), 0)
  await request(`${finance}/budgets`, { actor: owner, method: 'POST', expected: 409, body: {
    organization_id: org.id, operation_id: randomUUID(), name: 'Archived write', currency: 'USD', planned_amount: '1.00',
  } })
  await request(`/organizations/${org.id}/restore`, { actor: owner, method: 'POST', body: { confirmation_name: org.name } })
  await page.reload()
  await heading('Budget management').waitFor()
  pass('archived organization gate hides finance writes and backend rejects writes until restore')

  // Delay a successful response while switching workspace.
  await page.getByRole('button', { name: 'Create budget', exact: true }).click()
  await budgetForm.getByLabel('Budget name', { exact: true }).fill('Delayed old workspace budget')
  await budgetForm.getByLabel('Planned amount', { exact: true }).fill('1.00')
  let releaseSave, markSaved, markFinished
  const released = new Promise(done => { releaseSave = done })
  const saved = new Promise(done => { markSaved = done })
  const finished = new Promise(done => { markFinished = done })
  await page.route('**/backend/api/v1/finance/budgets', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch()
    assert.equal(response.status(), 201)
    markSaved()
    await released
    await route.fulfill({ response }).catch(() => {})
    markFinished()
  })
  await budgetForm.getByRole('button', { name: 'Save budget', exact: true }).click()
  await saved
  await page.getByLabel('Select organization', { exact: true }).selectOption(other.id)
  await heading('Budget management').waitFor()
  releaseSave()
  await finished
  await page.unroute('**/backend/api/v1/finance/budgets')
  await page.waitForLoadState('networkidle')
  assert.equal(await page.getByText('Budget saved.', { exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Open budget Delayed old workspace budget', exact: true }).count(), 0)
  assert.deepEqual(await request(`${finance}/budgets?organization_id=${other.id}`, { actor: owner }), [])
  pass('late financial save cannot render old organization data or success feedback after workspace switch')

  await page.getByLabel('Select organization', { exact: true }).selectOption(org.id)
  await page.route('**/backend/api/v1/finance/entries?**', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'Temporary finance read failure' }) }))
  await page.reload()
  await heading('Unable to load complete financial records').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Create budget', exact: true }).isDisabled(), true)
  await page.unroute('**/backend/api/v1/finance/entries?**')
  await page.getByRole('button', { name: 'Refresh finances', exact: true }).click()
  await page.getByRole('button', { name: `Open budget ${budgetName}`, exact: true }).waitFor()
  pass('failed financial read hides incomplete results, blocks saves, and supports successful retry')

  await page.getByRole('button', { name: `View history ${budgetName}`, exact: true }).click()
  await page.getByText('Correct receipt amount', { exact: true }).waitFor()
  for (const [label, width, height] of [['desktop', 1280, 1050], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label} overflow`)
    await page.screenshot({ path: resolve(screenshotDir, `day12-budget-${label}.png`), fullPage: true })
  }
  pass('desktop and mobile financial page/history fit viewport without document overflow')

  await page.getByRole('button', { name: 'Create budget', exact: true }).click()
  await budgetForm.getByLabel('Budget name', { exact: true }).fill('Mobile allowance')
  await budgetForm.getByLabel('Planned amount', { exact: true }).fill('1.23')
  await save(budgetForm, 'Save budget', 'POST', '/finance/budgets', 201)
  await record('expense', 'Mobile event receipt', '0.01')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  pass('mobile forms create a budget and record an event expense with exact decimal inputs')

  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.getByRole('button', { name: 'Create budget', exact: true }).click()
  await budgetForm.getByLabel('Budget name', { exact: true }).fill('Delayed old account budget')
  await budgetForm.getByLabel('Planned amount', { exact: true }).fill('1.00')
  let releaseAccount, markAccountSaved, markAccountFinished
  const accountReleased = new Promise(done => { releaseAccount = done })
  const accountSaved = new Promise(done => { markAccountSaved = done })
  const accountFinished = new Promise(done => { markAccountFinished = done })
  await page.route('**/backend/api/v1/finance/budgets', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch()
    assert.equal(response.status(), 201)
    markAccountSaved()
    await accountReleased
    await route.fulfill({ response }).catch(() => {})
    markAccountFinished()
  })
  await budgetForm.getByRole('button', { name: 'Save budget', exact: true }).click()
  await accountSaved
  await page.getByRole('button', { name: 'Account options', exact: true }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByLabel('Email address', { exact: true }).fill(actors.Member.email)
  await page.getByLabel('Password', { exact: true }).fill(actors.Member.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await heading('Financial access restricted').waitFor()
  releaseAccount()
  await accountFinished
  await page.unroute('**/backend/api/v1/finance/budgets')
  await page.waitForLoadState('networkidle')
  assert.equal(await page.getByText('Budget saved.', { exact: true }).count(), 0)
  assert.equal(await page.getByText('Delayed old account budget', { exact: true }).count(), 0)
  assert.equal(await page.getByRole('link', { name: 'Budgets', exact: true }).count(), 0)
  assert.equal(await heading('Financial summary by currency').count(), 0)
  pass('late Owner save and cached financial data stay hidden after replacement Member login')
  assert.deepEqual(runtimeErrors, [])
  pass('no browser runtime errors')
  console.log(`DAY 12 BUDGET BROWSER RESULT: ${passes.length} scenarios passed; all data confined to ${health.test_database}`)
  console.log(`Budget screenshots: ${screenshotDir}`)
} catch (error) {
  if (page) await page.screenshot({ path: resolve(screenshotDir, 'day12-budget-failure.png'), fullPage: true }).catch(() => {})
  console.log(`Budget failure screenshot: ${resolve(screenshotDir, 'day12-budget-failure.png')}`)
  throw error
} finally {
  if (browser) await browser.close()
  if (frontend) await new Promise(done => frontend.httpServer.close(done))
  server.kill()
  await new Promise(done => { if (server.exitCode !== null) return done(); server.once('exit', done); setTimeout(done, 2000) })
}
