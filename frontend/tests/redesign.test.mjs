import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const boot = readFileSync(new URL('../public/appearance.js', import.meta.url), 'utf8')
function appearance(value, systemDark, blocked = false) {
  const dataset = {}
  vm.runInNewContext(boot, {
    document: { documentElement: { dataset } },
    localStorage: { getItem: () => { if (blocked) throw new Error('Storage disabled'); return value } },
    matchMedia: () => ({ matches: systemDark }),
  })
  return dataset
}
test('theme boot respects the explicit preference before React loads', () => {
  assert.deepEqual(appearance('light', true), { theme: 'light', preference: 'light' })
  assert.deepEqual(appearance('dark', false), { theme: 'dark', preference: 'dark' })
})
test('theme boot follows the system with absent, invalid or inaccessible storage', () => {
  for (const value of ['system', 'unknown', null]) {
    assert.equal(appearance(value, true).theme, 'dark')
    assert.equal(appearance(value, false).theme, 'light')
  }
  assert.equal(appearance(null, true, true).theme, 'dark')
})

const source = readFileSync(new URL('../src/features/budgets/SpendingMeter.tsx', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} })
const exports = {}
new Function('require','exports',outputText)(createRequire(import.meta.url), exports)
const meter = (planned_amount, spent) => renderToStaticMarkup(exports.SpendingMeter({ totals: { planned_amount, spent } }))

test('spending meter distinguishes zero plan with and without expenses', () => {
  assert.match(meter('0.00','0.00'), /No planned spending/)
  assert.match(meter('0.00','0.01'), /Spending with no planned budget/)
})
test('overspending stays within the track and is identified in text', () => {
  assert.match(meter('1.00','1.01'), /Spending exceeds plan/)
  assert.match(meter('1.00','1.01'), /width:100%/)
})
test('spending display preserves exact comparisons above floating point precision', () => {
  assert.match(meter('100000000000000000.01','100000000000000000.00'), /99% of plan spent/)
  assert.match(meter('100.00','0.01'), /&lt;1% of plan spent/)
})
