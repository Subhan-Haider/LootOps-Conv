import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { homedir } from 'node:os'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
const cache = join(homedir(), '.cache/puppeteer/chrome-headless-shell')
const versions = await readdir(cache)
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || join(cache, versions.at(-1), 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')
const browser = await chromium.launch({ executablePath })
const base = process.env.FILEFORM_TEST_URL|| 'http://127.0.0.1:5173'
const errors = [], uploads = []
const input = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#ffffff' } }).png().toBuffer()
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: mobile, isMobile: mobile, acceptDownloads: true })
    page.on('pageerror', e => errors.push(e.message))
    page.on('request', r => { if (r.method() === 'POST') uploads.push(r.url()) })
    await page.goto(base + '/studio')
    await page.locator('input[type=file]').first().setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: input })
    await page.getByText('Preview ready').waitFor()
    const canvas = page.getByRole('region', { name: 'Editing canvas' })
    await canvas.locator('canvas').first().waitFor()
    await page.getByLabel('Add object').selectOption('rectangle')
    const x = page.getByRole('spinbutton', { name: 'Center X' })
    const y = page.getByRole('spinbutton', { name: 'Center Y' })
    await x.waitFor()
    assert.equal(Number(await x.inputValue()), 320)
    {
      const box = await canvas.boundingBox(), scale = Number(await canvas.getAttribute('data-canvas-scale'))
      const originX = Number(await canvas.getAttribute('data-document-origin-x')), originY = Number(await canvas.getAttribute('data-document-origin-y'))
      const cx = box.x + originX + 320 * scale, cy = box.y + originY + 240 * scale
      if (mobile) {
        await canvas.scrollIntoViewIfNeeded()
        const bounds = await canvas.boundingBox()
        const touchX = bounds.x + originX + 320 * scale, touchY = bounds.y + originY + 240 * scale
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchX, y: touchY }] })
        for (let i = 1; i <= 8; i++)await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchX - i * 4, y: touchY + i * 2 }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 60, cy + 34, { steps: 10 }); await page.mouse.up()
      }
      assert.ok(Number(await x.inputValue()) < 300, 'drag changes document X')
      await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
      assert.equal(await page.getByRole('button', { name: 'Fit to screen' }).innerText(), '125%')
      await page.getByRole('button', { name: 'Fit to screen' }).click()
    }
    await x.fill('200'); await y.fill('180')
    await page.getByRole('spinbutton', { name: 'Width', exact: true }).fill('100')
    await page.getByRole('spinbutton', { name: 'Height', exact: true }).fill('60')
    await page.getByLabel('Layer color').fill('#ff0000')
    await page.getByRole('button', { name: 'Rotate selection 90 degrees' }).click()
    assert.equal(Number(await page.getByRole('spinbutton', { name: 'Layer rotation' }).inputValue()), 90)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.equal(Number(await page.getByRole('spinbutton', { name: 'Layer rotation' }).inputValue()), 0)
    await page.getByRole('button', { name: 'Duplicate layer', exact: true }).click()
    assert.equal(await page.locator('.studio-layer-row').count(), 2)
    await page.getByRole('button', { name: 'Delete layer', exact: true }).click()
    assert.equal(await page.locator('.studio-layer-row').count(), 1)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.equal(await page.locator('.studio-layer-row').count(), 2)
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    assert.equal(await page.locator('.studio-layer-row').count(), 1)
    await page.getByRole('button', { name: 'Image settings', exact: true }).click()
    await page.getByLabel('Export format').selectOption('png')
    await page.getByText('Preview ready').waitFor()
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Convert & download' }).click()
    const download = await downloading
    const { data, info } = await sharp(await readFile(await download.path())).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    assert.equal(info.width, 640); assert.equal(info.height, 480)
    const pixel = (x, y) => Array.from(data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4))
    assert.deepEqual(pixel(200, 180), [255, 0, 0, 255])
    assert.deepEqual(pixel(40, 40), [255, 255, 255, 255])
    await page.close()
  }
  assert.deepEqual(errors, []); assert.deepEqual(uploads, [])
  console.log('Studio desktop and mobile layers, position, export pixels, undo/redo, and local processing verified.')
} finally { await browser.close() }
