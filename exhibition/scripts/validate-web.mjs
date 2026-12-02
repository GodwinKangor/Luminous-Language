// Measure real browser shadows and take screenshots, using the installed Chrome.
//   npm run build && node scripts/validate-web.mjs [--chrome <path>] [--screens]
// Writes test-output/web_validation.json; exits 1 if any artwork fails or any control passes.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const args = process.argv.slice(2)
const flag = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const chrome = flag('--chrome') ?? process.env.LULA_CHROME ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(existsSync)
if (!chrome) throw new Error('Chrome not found: pass --chrome or set LULA_CHROME')
const MIN_IOU = 0.95, MAX_SEAM = 0.001
const PORT = 4317

const index = JSON.parse(readFileSync(join(root, 'dist/data/index.json'), 'utf8'))
const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'],
  { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (String(d).includes(String(PORT))) ok() })
  vite.on('exit', code => fail(new Error(`vite preview exited ${code}`)))
})

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const results = []
let failed = false
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  page.on('pageerror', e => console.error('page error:', e.message))
  const measure = async query => {
    await page.goto(`http://localhost:${PORT}/?${query}`)
    await page.waitForFunction(() => window.__lula?.status, null, { timeout: 120_000 })
    return page.evaluate(() => window.__lula)
  }
  const cases = index.artworks.map(a => ({ id: a.id, query: `validate=${a.id}` }))
  cases.push({ id: 'live MAJI / WATER', query: 'validate=live&words=MAJI,WATER' })
  for (const c of cases) {
    for (const wall of ['a', 'b']) {
      const t = Date.now()
      const main = await measure(`${c.query}&wall=${wall}`)
      if (main.status !== 'done') throw new Error(`${c.id} ${wall}: ${main.error}`)
      const controls = {}
      for (const control of ['mirror', 'absent']) controls[control] = (await measure(`${c.query}&wall=${wall}&control=${control}`)).score
      const s = main.score
      const ok = s.iou >= MIN_IOU && (s.interiorSeamFraction ?? 0) <= MAX_SEAM &&
        Object.values(controls).every(x => x.iou === null || x.iou < Math.min(s.iou, MIN_IOU))
      failed ||= !ok
      results.push({ case: c.id, wall, ok, score: s, controls, renderer: main.renderer, size: main.size, seconds: (Date.now() - t) / 1000 })
      console.log(`${ok ? 'PASS' : 'FAIL'} ${c.id.padEnd(18)} wall ${wall}  IoU ${s.iou.toFixed(4)}  seams ${(s.interiorSeamFraction ?? 0).toFixed(4)}  ` +
        `max interior light ${(s.interiorMaxLight ?? 0).toFixed(3)}  controls ${Object.entries(controls).map(([k, v]) => `${k} ${v.iou === null ? '-' : v.iou.toFixed(3)}`).join(', ')}`)
    }
  }
  console.log('renderer:', results[0]?.renderer)
  if (args.includes('--screens')) {
    const out = resolve(root, '../renders/previews')
    mkdirSync(out, { recursive: true })
    const shots = [['web_upendo_love', ''], ['web_morph_mid', 'morph=upendo_love,tumaini_hope&t=0.5'],
      ['web_tumaini_hope', 'morph=upendo_love,tumaini_hope&t=1.2']]
    for (const [name, q] of shots) {
      await page.goto(`http://localhost:${PORT}/?${q}`)
      await page.waitForSelector('canvas')
      await page.waitForTimeout(2500)
      await page.screenshot({ path: join(out, `${name}.png`) })
    }
    await page.goto(`http://localhost:${PORT}/`)
    await page.waitForTimeout(1500)
    await page.getByRole('textbox', { name: 'Swahili' }).fill('maji')
    await page.getByRole('textbox', { name: 'English' }).fill('water')
    await page.getByRole('button', { name: 'Cast' }).click()
    await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent?.startsWith('Built'), null, { timeout: 60_000 })
    await page.waitForTimeout(6000)
    await page.screenshot({ path: join(out, 'web_live_maji_water.png') })
    console.log('status after cast:', await page.textContent('[role=status]'))
  }
} finally {
  await browser.close()
  vite.kill()
}
mkdirSync(join(root, 'test-output'), { recursive: true })
writeFileSync(join(root, 'test-output/web_validation.json'), JSON.stringify(results, null, 1))
process.exit(failed ? 1 : 0)
