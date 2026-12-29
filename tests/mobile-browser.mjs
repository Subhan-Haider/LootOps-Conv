import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readdir, readFile, mkdir } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import axe from 'axe-core'

const base = process.env.FILEFORM_TEST_URL|| 'http://127.0.0.1:5173'
const folder = join(homedir(), '.cache/puppeteer/chrome-headless-shell')
const versions = process.platform === 'win32' ? await readdir(folder).catch(() => []) : []
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (versions.length ? join(folder, versions.at(-1), 'chrome-headless-shell-win64', 'chrome-headless-shell.exe') : undefined)
const browser = await chromium.launch({ executablePath })
const routes = ['/', '/tools', '/batch', '/tools/image', '/tools/pdf', '/tools/pdf/merge', '/tools/pdf/split', '/tools/pdf/extract', '/tools/pdf/remove', '/tools/pdf/reorder', '/tools/pdf/rotate', '/tools/pdf/number', '/tools/pdf/watermark', '/tools/pdf/compress', '/tools/video', '/tools/audio', '/tools/document', '/tools/spreadsheet', '/tools/presentation', '/tools/archive', '/studio', '/studio?sample=1', '/editor', '/editor?sample=1', '/editor?type=pdf', '/png-to-jpg', '/pdf-to-png', '/mp4-to-mp3', '/formats', '/history', '/admin', '/developer', '/api-docs', '/settings', '/utilities', '/faq', '/terms', '/unsupported-to-invalid']
const captures = new Set(['/', '/tools', '/studio?sample=1', '/editor?sample=1', '/api-docs', '/tools/pdf/merge', '/utilities', '/history'])
const artifacts = process.env.FILEFORM_SCREENSHOTS|| 'test-results'
const image = await readFile('public/alpine-lake.jpg')
const errors = []
await mkdir(artifacts, { recursive: true })

async function noOverflow(page, description) {
  const bounds = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth }))
  assert.ok(bounds.content <= bounds.width + 1, `${description}: content ${bounds.content}px in ${bounds.width}px viewport`)
}
async function openRoute(page, route) {
  try {
    await page.goto(base + route)
    await page.locator('h1').waitFor({ timeout: 10000 })
    if (route === '/studio?sample=1') await page.getByText('Preview ready').waitFor()
    if (route === '/editor?sample=1') await page.getByRole('region', { name: 'Editing canvas' }).locator('canvas').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
  } catch (err) { throw new Error(`Could not open ${route}: ${err.message}`) }
}
async function pickerFits(page, picker) {
  const rect = await picker.boundingBox()
  const viewport = await page.evaluate(() => ({ width: visualViewport.width, height: visualViewport.height, left: visualViewport.offsetLeft, top: visualViewport.offsetTop }))
  assert.ok(rect.x >= viewport.left && rect.y >= viewport.top && rect.x + rect.width <= viewport.left + viewport.width + 1 && rect.y + rect.height <= viewport.top + viewport.height + 1, 'format picker fits visible screen')
}
try {
  for (const [name, width, height, dark] of [['narrow', 320, 640, false], ['phone', 390, 844, false], ['landscape', 667, 375, false], ['tablet', 820, 1180, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', acceptDownloads: true })
    page.setDefaultTimeout(10000)
    page.on('pageerror', error => errors.push(`${name} ${page.url()}: ${error.message}`))
    for (const route of routes) {
      await openRoute(page, route)
      await noOverflow(page, `${name} ${route}`)
      if (captures.has(route)) await page.screenshot({ path: join(artifacts, `touch-${name}-${route.replaceAll('/', '-').replace('?', '-').slice(1) || 'home'}.png`), fullPage: true })
    }
    await openRoute(page, '/')
    const menu = page.getByRole('button', { name: 'Toggle menu' })
    if (await menu.isVisible()) {
      await menu.tap()
      const nav = page.getByRole('navigation', { name: 'Primary' })
      assert.ok(await nav.getByRole('link', { name: 'Help & support' }).isVisible())
      await nav.getByRole('link', { name: 'All tools' }).tap()
      await page.getByRole('heading', { name: 'All tools', exact: true }).waitFor()
      await openRoute(page, '/')
    }
    await page.getByRole('button', { name: /^Source format:/ }).tap()
    const picker = page.getByRole('dialog', { name: 'Source format', exact: true })
    await picker.waitFor()
    await pickerFits(page, picker)
    assert.notEqual(await page.evaluate(() => document.activeElement?.tagName), 'INPUT', 'touch format picker avoids opening keyboard automatically')
    await picker.getByRole('button', { name: 'Images', exact: true }).tap()
    await picker.getByRole('button', { name: 'JPG', exact: true }).tap()
    await picker.waitFor({ state: 'hidden' })
    await page.getByLabel('Upload files').setInputFiles({ name: 'mobile.jpg', mimeType: 'image/jpeg', buffer: image })
    await page.getByRole('button', { name: /^Output format:/ }).tap()
    const output = page.getByRole('dialog', { name: 'Output format', exact: true })
    await output.waitFor()
    await pickerFits(page, output)
    await output.getByRole('searchbox', { name: 'Search formats' }).fill('webp')
    await output.getByRole('button', { name: 'WEBP', exact: true }).tap()
    await page.getByRole('button', { name: 'Convert', exact: true }).tap()
    await page.getByRole('button', { name: 'Download file', exact: true }).waitFor()
    await noOverflow(page, `${name} completed conversion`)
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download file', exact: true }).tap()
    assert.equal((await download).suggestedFilename(), 'mobile.webp')
    await openRoute(page, '/history')
    await page.getByRole('button', { name: 'Preview mobile.webp' }).tap()
    await page.getByRole('img', { name: 'Saved preview of mobile.webp' }).waitFor()
    await page.getByRole('button', { name: 'Close dialog' }).tap()
    await noOverflow(page, `${name} conversion history`)
    await openRoute(page, '/studio?sample=1')
    await page.getByLabel('Add object').selectOption('rectangle')
    await page.getByRole('group', { name: 'Selected object actions' }).waitFor()
    await noOverflow(page, `${name} selected studio object`)
    await page.getByRole('button', { name: 'Selection opacity' }).tap()
    await page.getByRole('slider', { name: 'Object opacity' }).waitFor()
    await page.getByRole('button', { name: 'Selection opacity' }).tap()
    await page.getByRole('button', { name: 'Image settings', exact: true }).tap()
    await page.getByText('Resize', { exact: true }).tap()
    await page.getByLabel('Dimensions preset').selectOption({ label: '512 × 512' })
    await page.getByText('512 × 512 px').waitFor()
    await noOverflow(page, `${name} expanded studio settings`)
    await page.screenshot({ path: join(artifacts, `touch-${name}-studio-edit.png`), fullPage: true })
    await openRoute(page, '/editor')
    const pdf = await PDFDocument.create(); pdf.addPage([420, 600]); pdf.addPage([420, 600])
    await page.getByLabel('Upload files').setInputFiles({ name: 'mobile.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) })
    await page.getByRole('region', { name: 'Editing canvas' }).locator('canvas').first().waitFor()
    await page.getByRole('button', { name: 'Text', exact: true }).tap()
    const editor = page.getByRole('dialog')
    await editor.getByLabel('Text', { exact: true }).fill('Mobile annotation')
    await editor.getByRole('button', { name: 'Save text' }).tap()
    await page.getByRole('spinbutton', { name: 'Center X' }).waitFor()
    await noOverflow(page, `${name} PDF editor with layer`)
    await page.getByRole('button', { name: 'More layer actions' }).tap()
    await page.getByRole('menuitem', { name: 'Bring to front' }).waitFor()
    await page.keyboard.press('Escape')
    await page.screenshot({ path: join(artifacts, `touch-${name}-pdf-edit.png`), fullPage: true })
    await page.evaluate(axe.source)
    const violations = await page.evaluate(async () => (await window.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(item => [item.id, item.nodes.map(n => n.target)]))
    assert.deepEqual(violations, [], `${name} editor accessibility`)
    await page.close()
    console.log(`${name} ${width}×${height}: ${routes.length} routes, format picker, conversion, history and both editors verified`)
  }
  assert.deepEqual(errors, [])
} finally { await browser.close() }
