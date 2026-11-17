import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function source(path, dependencies = {}) {
  const input = readFileSync(new URL(`../src/features/budgets/${path}.ts`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name]
    if (name.startsWith('.')) throw new Error(`Unexpected dependency ${name}`)
    return require(name)
  }, module, module.exports)
  return module.exports
}
const types = source('types')
const money = source('formSchemas', { './types': types })
const policy = source('policy')
const uuid = 'ba38b814-91c8-4f97-b52d-a98ce00e3bfa'
const budget = override => ({ name: 'Camp', event_id: '', currency: 'USD', planned_amount: '100.30', ...override })
const entry = override => ({ budget_id: uuid, kind: 'expense', category: 'Supplies', description: 'Receipt', amount: '0.10', occurred_on: '2026-11-11', ...override })

function transport(handler) {
  const calls = []
  let version = 1
  const api = source('api', {
    '../../services/session': { getSession: () => ({ version, token: 'token' }) },
    '../../services/api': { apiRequest: async (path, options = {}) => { calls.push({ path, options }); return handler(path, options, calls.length) } },
  })
  return { api, calls, switchSession: () => { version++ } }
}

test('financial decimal helpers preserve exact cents and full NUMERIC(14,2) boundary', () => {
  assert.equal(money.moneyCents('0.10') + money.moneyCents('0.20'), money.moneyCents('0.30'))
  assert.equal(money.moneyCents('999999999999.99'), money.maxMoneyCents)
  assert.equal(money.moneyCents('-0.01'), -1n)
  assert.equal(money.formatMoney('999999999999.99', 'USD'), 'USD 999,999,999,999.99')
  assert.equal(money.formatMoney('-1000.10', 'EUR'), 'EUR -1,000.10')
  assert.equal(money.formatMoney('100000000000000000.30', 'LBP'), 'LBP 100,000,000,000,000,000.30')
  for (const value of ['NaN', 'Infinity', '1e2', '0.001', '', '1.']) assert.equal(money.moneyCents(value), null, value)
  assert.equal(money.formatMoney('NaN', 'USD'), 'USD —')
})

test('budget allows zero planned amount and supports explicit two-decimal currencies only', () => {
  for (const planned_amount of ['0', '0.01', '1.2', '999999999999.99']) assert.equal(money.budgetFormSchema.safeParse(budget({ planned_amount })).success, true, planned_amount)
  for (const currency of types.currencies) assert.equal(money.budgetFormSchema.safeParse(budget({ currency })).success, true)
  for (const currency of ['JPY', 'KWD', 'usd', '', 'US']) assert.equal(money.budgetFormSchema.safeParse(budget({ currency })).success, false)
})

test('budget and entry amounts reject negative, zero expense, nonfinite, exponent, leading zeros and silent rounding', () => {
  for (const amount of ['', ' ', '-1', '-0', 'NaN', 'Infinity', '-Infinity', '1e2', '0.001', '1.200', '1000000000000', '00', '01', '01.20', '+1', '0x10', '1,2', '1.']) {
    assert.equal(money.budgetFormSchema.safeParse(budget({ planned_amount: amount })).success, false, amount)
    assert.equal(money.entryFormSchema.safeParse(entry({ amount })).success, false, amount)
  }
  for (const amount of ['0', '0.0', '0.00']) assert.equal(money.entryFormSchema.safeParse(entry({ amount })).success, false)
  for (const amount of ['0.01', '999999999999.99']) assert.equal(money.entryFormSchema.safeParse(entry({ amount })).success, true)
})

test('form schemas trim text, preserve money strings and reject invalid IDs, text bounds and NUL', () => {
  assert.deepEqual(money.budgetFormSchema.parse(budget({ name: ' Camp ', planned_amount: ' 0.30 ', event_id: uuid })), budget({ name: 'Camp', planned_amount: '0.30', event_id: uuid }))
  for (const override of [{ name: '' }, { name: 'x'.repeat(151) }, { name: 'x\0' }, { event_id: 'foreign' }]) assert.equal(money.budgetFormSchema.safeParse(budget(override)).success, false)
  for (const override of [{ budget_id: '' }, { category: ' ' }, { category: 'x'.repeat(101) }, { description: ' ' }, { description: 'x'.repeat(1001) }, { description: 'x\0' }, { kind: 'refund' }]) assert.equal(money.entryFormSchema.safeParse(entry(override)).success, false)
  assert.equal(money.entryFormSchema.safeParse(entry({ description: 'x'.repeat(1000) })).success, true)
})

test('record dates reject impossible dates and change reasons are required and bounded', () => {
  for (const occurred_on of ['', '2026-02-30', '2026-13-01', '2026-11-11T00:00:00Z', '11/11/2026']) assert.equal(money.entryFormSchema.safeParse(entry({ occurred_on })).success, false)
  assert.equal(money.entryFormSchema.safeParse(entry({ occurred_on: '2028-02-29' })).success, true)
  for (const reason of ['', ' ', 'x'.repeat(501), '\0']) assert.equal(money.reasonSchema.safeParse(reason).success, false)
  assert.equal(money.reasonSchema.parse(' Correct receipt '), 'Correct receipt')
})

test('least privilege financial matrix handles all roles and inactive memberships', () => {
  for (const role of ['Owner', 'Treasurer', 'Admin', 'Logistics', 'Member', 'Viewer', 'owner', '', undefined]) {
    assert.equal(policy.canReadFinance(role), ['Owner', 'Treasurer', 'Admin'].includes(role), String(role))
    assert.equal(policy.canWriteFinance(role), ['Owner', 'Treasurer'].includes(role), String(role))
    assert.equal(policy.canReadFinance(role, 'inactive'), false)
    assert.equal(policy.canWriteFinance(role, 'pending'), false)
  }
})

test('operation tracker retains the same ID for unchanged retries and changes IDs with payload/version', () => {
  let next = 0
  const operation = money.createOperationTracker(() => `operation-${++next}`)
  const original = { amount: '0.10', expected_version: 1 }
  assert.equal(operation(original), 'operation-1')
  assert.equal(operation({ ...original }), 'operation-1')
  assert.equal(operation({ ...original, amount: '0.20' }), 'operation-2')
  assert.equal(operation({ ...original, expected_version: 2 }), 'operation-3')
  assert.equal(operation(original), 'operation-1')
})

test('financial budgets, entries and audit history retrieve every page without omitting archived records', async () => {
  const rows = Array.from({ length: 201 }, (_, i) => ({ id: String(i), organization_id: 'org', budget_id: 'budget' }))
  const harness = transport(path => { const params = new URL(path, 'http://unit').searchParams; return rows.slice(Number(params.get('offset')), Number(params.get('offset')) + Number(params.get('limit'))) })
  assert.deepEqual(await harness.api.getBudgets('org'), rows)
  assert.deepEqual(harness.calls.map(call => new URL(call.path, 'http://unit').searchParams.get('offset')), ['0', '100', '200'])
  assert.ok(harness.calls.every(call => !call.path.includes('archived=')))
  assert.deepEqual(await harness.api.getEntries('org'), rows)
  assert.deepEqual(await harness.api.getHistory('org', 'budget'), rows)
  assert.match(harness.calls.at(-1).path, /budgets\/budget\/history\?organization_id=org&limit=100&offset=200/)
})

test('event options paginate beyond100, validate organization, and discard late session responses', async () => {
  const rows = Array.from({ length: 201 }, (_, i) => ({ id: String(i), organization_id: 'org' }))
  const harness = transport(path => { const params = new URL(path, 'http://unit').searchParams; const start = (Number(params.get('page')) - 1) * 100; return rows.slice(start, start + 100) })
  assert.deepEqual(await harness.api.getBudgetEvents('org'), rows)
  assert.equal(harness.calls.length, 3)
  const foreign = transport(() => [{ id: '1', organization_id: 'other' }])
  await assert.rejects(foreign.api.getBudgetEvents('org'), /workspace/)
  const changed = transport(() => { changed.switchSession(); return [] })
  await assert.rejects(changed.api.getBudgetEvents('org'), /session changed/)
})

test('financial pagination rejects foreign tenants/budgets and oversized pages', async () => {
  const foreign = transport(() => [{ id: 'foreign', organization_id: 'other', budget_id: 'budget' }])
  await assert.rejects(foreign.api.getBudgets('org'), /workspace/)
  await assert.rejects(foreign.api.getEntries('org'), /workspace/)
  const wrongBudget = transport(() => [{ id: 'foreign', organization_id: 'org', budget_id: 'other' }])
  await assert.rejects(wrongBudget.api.getHistory('org', 'budget'), /budget/)
  const oversized = transport(() => Array.from({ length: 101 }, (_, i) => ({ id: String(i), organization_id: 'org' })))
  await assert.rejects(oversized.api.getEntries('org'), /workspace/)
})

test('partial financial pages are not published after page failure, abort or session replacement', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: String(i), organization_id: 'org' }))
  const failing = transport((_path, _options, count) => { if (count === 2) throw new Error('page failed'); return rows })
  await assert.rejects(failing.api.getEntries('org'), /page failed/)
  const switching = transport(() => { switching.switchSession(); return rows })
  await assert.rejects(switching.api.getBudgets('org'), /session changed/)
  assert.equal(switching.calls.length, 1)
  const controller = new AbortController()
  const aborted = transport((_path, options) => { assert.equal(options.signal, controller.signal); controller.abort(); return rows })
  await assert.rejects(aborted.api.getEntries('org', controller.signal), { name: 'AbortError' })
  assert.equal(aborted.calls.length, 1)
})

test('summary preserves separate currency rows and rejects malformed or replaced-session results', async () => {
  const rows = [{ currency: 'USD', planned_amount: '1.00' }, { currency: 'EUR', planned_amount: '2.00' }]
  const harness = transport(() => rows)
  assert.deepEqual(await harness.api.getSummary('org'), rows)
  assert.match(harness.calls[0].path, /summary\?organization_id=org$/)
  const malformed = transport(() => ({}))
  await assert.rejects(malformed.api.getSummary('org'), /summary could not be read/)
  const switched = transport(() => { switched.switchSession(); return rows })
  await assert.rejects(switched.api.getSummary('org'), /session changed/)
})

test('financial writes retain exact strings, operation/version fields and scoped non-destructive endpoints', async () => {
  const harness = transport(() => ({}))
  const create = { ...budget(), event_id: null, organization_id: 'org a', operation_id: 'operation' }
  const change = { operation_id: 'op', expected_version: 2, reason: 'Correction' }
  await harness.api.createBudget(create)
  await harness.api.updateBudget('budget/id', 'org a', { ...change, name: 'Camp', planned_amount: '0.30' })
  await harness.api.changeBudgetStatus('budget/id', 'org a', 'archive', change)
  await harness.api.changeBudgetStatus('budget/id', 'org a', 'restore', change)
  await harness.api.createEntry({ ...entry(), organization_id: 'org a', operation_id: 'operation' })
  await harness.api.updateEntry('entry/id', 'org a', { ...change, amount: '0.20' })
  await harness.api.voidEntry('entry/id', 'org a', change)
  assert.deepEqual(harness.calls[0].options.body, create)
  assert.deepEqual(harness.calls.map(call => call.options.method), ['POST', 'PATCH', 'POST', 'POST', 'POST', 'PATCH', 'POST'])
  assert.match(harness.calls[1].path, /budgets\/budget%2Fid\?organization_id=org\+a$/)
  assert.match(harness.calls[2].path, /\/archive\?organization_id=org\+a$/)
  assert.match(harness.calls[3].path, /\/restore\?organization_id=org\+a$/)
  assert.match(harness.calls[6].path, /entries\/entry%2Fid\/void\?organization_id=org\+a$/)
  assert.equal(harness.calls[5].options.body.amount, '0.20')
  assert.deepEqual(harness.calls[6].options.body, change)
})

test('financial query keys bind organization, account generation and budget history', () => {
  const query = source('queries', {
    react: { useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot() },
    '@tanstack/react-query': { useQuery: options => options },
    '../../services/session': { subscribeSession() {}, getSession: () => ({ version: 3, token: 'token' }) },
    './api': {},
  })
  assert.deepEqual(query.useFinanceData('org').budgets.queryKey, ['finance', 'budgets', 'org', 3])
  assert.deepEqual(query.useBudgetHistory('org', 'budget').queryKey, ['finance', 'history', 'org', 3, 'budget'])
  for (const value of Object.values(query.useFinanceData(undefined))) assert.equal(value.enabled, false)
})

test('financial mutations recheck workspace, role, active membership and archive state', async () => {
  let scope
  let writes = 0
  const invalidations = []
  const mutation = source('useFinanceMutation', {
    '@tanstack/react-query': { useQueryClient: () => ({ cancelQueries: async () => {}, invalidateQueries: async options => invalidations.push(options) }) },
    '../../hooks/useScopedMutation': { useScopedMutation: options => options },
    '../../services/session': { getSession: () => ({ version: 1 }) },
    '../organizations/useOrganization': { useOrganization: () => scope },
    './policy': policy,
  })
  const active = { organization: { id: 'a', archived_at: null }, membership: { role: 'Treasurer', status: 'active' } }
  for (const change of [{ isLoading: true }, { error: new Error('roles unavailable') }, { organization: { id: 'other' } }, { organization: { id: 'a', archived_at: 'today' } }, ...['Admin', 'Member', 'Viewer', 'Logistics', 'treasurer'].map(role => ({ membership: { role, status: 'active' } })), { membership: { role: 'Owner', status: 'inactive' } }]) {
    scope = { ...active, ...change }
    await assert.rejects(mutation.useFinanceMutation({ organizationId: 'a', mutationFn: async () => { writes++ } }).mutationFn({}), /active Owner or Treasurer/)
  }
  assert.equal(writes, 0)
  scope = active
  await mutation.useFinanceMutation({ organizationId: 'a', mutationFn: async () => { writes++ } }).mutationFn({})
  assert.equal(writes, 1)
  assert.equal(invalidations[0].predicate({ queryKey: ['finance', 'budgets', 'a', 1] }), true)
  assert.equal(invalidations[0].predicate({ queryKey: ['finance', 'budgets', 'b', 1] }), false)
})

test('initial financial reads are cancelled before invalidation and replacement sessions suppress refetch', async () => {
  const events = []
  let version = 1
  let replace = false
  const mutation = source('useFinanceMutation', {
    '@tanstack/react-query': { useQueryClient: () => ({ cancelQueries: async () => { events.push('cancel'); if (replace) version++ }, invalidateQueries: async () => { events.push('invalidate') } }) },
    '../../hooks/useScopedMutation': { useScopedMutation: options => options },
    '../../services/session': { getSession: () => ({ version }) },
    '../organizations/useOrganization': { useOrganization: () => ({ organization: { id: 'a' }, membership: { role: 'Owner', status: 'active' } }) },
    './policy': policy,
  })
  await mutation.useFinanceMutation({ organizationId: 'a', mutationFn: async () => { events.push('write') } }).mutationFn({})
  assert.deepEqual(events, ['write', 'cancel', 'invalidate'])
  replace = true
  events.length = 0
  await mutation.useFinanceMutation({ organizationId: 'a', mutationFn: async () => { events.push('write') } }).mutationFn({})
  assert.deepEqual(events, ['write', 'cancel'])
})
