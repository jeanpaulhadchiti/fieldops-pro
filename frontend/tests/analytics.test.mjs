import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

function load(file, dependencies = {}) {
  const input = readFileSync(new URL(`../src/features/analytics/${file}.ts`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(input, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(name => {
    if (!Object.hasOwn(dependencies, name)) throw new Error(`Unexpected dependency ${name}`)
    return dependencies[name]
  }, exports)
  return exports
}

const { formatPercentage, statusShare } = load('format')

function transport(apiRequest) {
  let version = 1
  const { getAnalyticsOverview } = load('api', {
    '../../services/api': { apiRequest },
    '../../services/session': { getSession: () => ({ version }) },
  })
  return { getAnalyticsOverview, replaceSession: () => { version++ } }
}

test('segmented task chart scales each status by the full task count', () => {
  assert.deepEqual([statusShare(2, 10), statusShare(3, 10), statusShare(5, 10)], [20, 30, 50])
  assert.equal(statusShare(0, 10), 0)
  assert.equal(statusShare(10, 10), 100)
})

test('zero task counts produce an empty bar and an undefined attendance rate uses a dash', () => {
  assert.equal(statusShare(0, 0), 0)
  assert.equal(formatPercentage(null), '—')
  assert.equal(formatPercentage(0), '0%')
  assert.equal(formatPercentage(66.7), `${new Intl.NumberFormat(undefined).format(66.7)}%`)
})

test('overview client requests the selected organization and forwards the cancellation signal', async () => {
  const signal = new AbortController().signal
  const { getAnalyticsOverview } = transport(async (path, options) => {
    assert.equal(path, '/api/v1/analytics/overview?organization_id=organization-a')
    assert.equal(options.signal, signal)
    return { organization_id: 'organization-a' }
  })
  assert.deepEqual(await getAnalyticsOverview('organization-a', signal), { organization_id: 'organization-a' })
})

test('overview client rejects a response with a different organization ID', async () => {
  const { getAnalyticsOverview } = transport(async () => ({ organization_id: 'organization-b' }))
  await assert.rejects(getAnalyticsOverview('organization-a', new AbortController().signal), /current workspace/)
})

test('overview client rejects an old session response even if transport resolves', async () => {
  const response = Promise.withResolvers()
  const { getAnalyticsOverview, replaceSession } = transport(() => response.promise)
  const request = getAnalyticsOverview('organization-a', new AbortController().signal)
  replaceSession()
  response.resolve({ organization_id: 'organization-a' })
  await assert.rejects(request, /current workspace/)
})

test('overview client rejects a response received after cancellation', async () => {
  const response = Promise.withResolvers()
  const controller = new AbortController()
  const { getAnalyticsOverview } = transport(() => response.promise)
  const request = getAnalyticsOverview('organization-a', controller.signal)
  controller.abort()
  response.resolve({ organization_id: 'organization-a' })
  await assert.rejects(request, { name: 'AbortError' })
})
