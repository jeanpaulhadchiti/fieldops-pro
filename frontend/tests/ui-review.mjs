import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export async function reviewInterface({ page, browser, base, eventId, mode }) {
  assert.ok(['before', 'after'].includes(mode))
  const dir = fileURLToPath(new URL('../../docs/qa/day-13.5/' + mode + '/', import.meta.url))
  mkdirSync(dir, { recursive: true })
  const shot = (target, name) => target.screenshot({ path: resolve(dir, name + '.png') })
  const checkWidth = async (target, label) => {
    assert.ok(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ' overflows')
  }
  const login = await browser.newPage()
  await login.setViewportSize({ width: 1440, height: 960 })
  await login.goto(base + '/login')
  await login.getByLabel('Email address', { exact: true }).waitFor()
  await shot(login, 'login')
  await login.close()
  const theme = page.getByLabel('Color theme', { exact: true })
  if (mode === 'after') {
    await theme.selectOption('light')
    const account = page.getByRole('button', { name: 'Account options' })
    await account.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    assert.ok(await account.evaluate(el => el === document.activeElement))
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Expand sidebar' }).waitFor()
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Events', exact: true }).click()
    await page.waitForURL('**/events')
    await page.getByRole('button', { name: 'Expand sidebar' }).click()
    await page.goto(base + '/dashboard')
  }
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.getByText('USD 10.20', { exact: true }).waitFor()
  if (mode === 'after') {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 960 })
      await checkWidth(page, 'overview at ' + width)
    }
  }
  await shot(page, 'overview-light')
  if (mode === 'after') {
    await theme.selectOption('dark')
    await page.reload()
    await page.getByText('USD 10.20', { exact: true }).waitFor()
    assert.equal(await theme.inputValue(), 'dark')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await shot(page, 'overview-dark')
    await theme.selectOption('system')
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await page.waitForFunction(value => document.documentElement.dataset.theme === value, colorScheme)
    }
    await theme.selectOption('light')
  }
  for (const [route, label] of [['events','Events'], ['participants','Participants'], ['tasks','Tasks'], ['inventory','Inventory'], ['budgets','Budget management'], ['settings/members','Organization settings']]) {
    await page.goto(base + '/' + route)
    await page.getByRole('heading', { name: label, exact: true }).first().waitFor()
    if (route === 'tasks') await page.getByLabel('Choose an event', { exact: true }).selectOption(eventId)
    await page.waitForLoadState('networkidle')
    for (const width of mode === 'after' ? [320,390,768,1024,1440] : [1440]) {
      await page.setViewportSize({ width, height: 960 })
      await checkWidth(page, route + ' at ' + width)
    }
    await shot(page, route.split('/')[0])
    if (mode === 'after') {
      await theme.selectOption('dark')
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
      const panelColor = await page.locator('.ui-card').first().evaluate(el => getComputedStyle(el).backgroundColor)
      assert.equal(panelColor, 'rgb(25, 28, 35)', route + ' panel theme')
      await theme.selectOption('light')
    }
  }
  await page.goto(base + '/dashboard')
  await page.getByText('USD 10.20', { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await shot(page, 'mobile-overview')
  const trigger = page.getByRole('button', { name: 'Open navigation' })
  await trigger.click()
  await page.getByRole('dialog', { name: 'Navigation menu' }).waitFor()
  await shot(page, 'mobile-navigation')
  if (mode === 'after') {
    const drawer = page.getByRole('dialog', { name: 'Navigation menu' })
    await drawer.getByRole('link', { name: 'Manage organizations' }).focus()
    await page.keyboard.press('Tab')
    assert.ok(await drawer.getByRole('link', { name: 'FieldOps Pro home' }).evaluate(el => el === document.activeElement))
  }
  await page.keyboard.press('Escape')
  assert.ok(await trigger.evaluate(el => el === document.activeElement))
  await trigger.click()
  await page.getByRole('dialog').getByRole('link', { name: 'Events', exact: true }).click()
  await page.waitForURL('**/events')
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.setViewportSize({ width: 1440, height: 1050 })
  await page.goto(base + '/dashboard')
  await page.getByText('USD 10.20', { exact: true }).waitFor()
  console.log('Interface review passed (' + mode + '), screenshots in ' + dir)
}
