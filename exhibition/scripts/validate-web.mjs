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
  cases.push({ id: 'upendo_love @25,-20', query: 'validate=upendo_love&aim=25,-20' })
  cases.push({ id: 'uhuru_freedom @-35,35', query: 'validate=uhuru_freedom&aim=-35,35' })
  cases.push({ id: 'live MAJI @-30,30', query: 'validate=live&words=MAJI,WATER&aim=-30,30' })
  // One source and a mirror.
  cases.push({ id: '1 light upendo_love', query: 'validate=upendo_love&setup=one&aim=0,0&turn=0' })
  cases.push({ id: '1 light upendo @20', query: 'validate=upendo_love&setup=one&aim=20,0&turn=-6' })
  cases.push({ id: '1 light uhuru_freedom', query: 'validate=uhuru_freedom&setup=one&aim=0,0&turn=0' })
  cases.push({ id: '1 light tumaini @-15', query: 'validate=tumaini_hope&setup=one&aim=-15,0&turn=8' })
  cases.push({ id: '1 light live MAJI', query: 'validate=live&words=MAJI,WATER&setup=one&aim=10,0&turn=0' })
  // One source, mirror pieces: one word in shadow, the other in reflected light.
  cases.push({ id: 'mirrors upendo_love', query: 'validate=upendo_love&setup=pieces' })
  cases.push({ id: 'mirrors uhuru (swap)', query: 'validate=uhuru_freedom&setup=pieces' })
  cases.push({ id: 'mirrors upendo @20', query: 'validate=upendo_love&setup=pieces&aim=20,0' })
  cases.push({ id: 'mirrors tumaini @-25', query: 'validate=tumaini_hope&setup=pieces&aim=-25,0' })
  cases.push({ id: 'mirrors live MAJI', query: 'validate=live&words=MAJI,WATER&setup=pieces' })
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
    for (const [name, q] of [['web_rays_both', 'rays=1'], ['web_rays_swahili', 'rays=1&light=a'], ['web_no_webgl', 'webgl=0'],
      ['web_aimed_rays', 'aim=25,-20&rays=1'], ['web_material_shiny', 'material=shiny'], ['web_material_glass', 'material=glass'],
      ['web_material_frosted', 'material=frosted'], ['web_one_light', 'setup=one'], ['web_one_light_rays', 'setup=one&rays=1'],
      ['web_one_light_uhuru', 'setup=one&morph=upendo_love,uhuru_freedom&t=1.2'],
      ['web_mirror_pieces', 'setup=pieces'], ['web_mirror_pieces_rays', 'setup=pieces&rays=1']]) {
      await page.goto(`http://localhost:${PORT}/?${q}`)
      await page.waitForTimeout(3500)
      await page.locator('.viewport').screenshot({ path: join(out, `${name}.png`) })
    }
    // Drive the real controls: hold the Swahili angle slider, move it, look, let go, look again.
    await page.goto(`http://localhost:${PORT}/`)
    await page.waitForTimeout(3000)
    const slider = page.getByRole('slider', { name: 'Angle' }).first()
    await slider.scrollIntoViewIfNeeded()
    const box = await slider.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.86, box.y + box.height / 2, { steps: 8 })
    await page.waitForTimeout(800)
    await page.locator('.viewport').screenshot({ path: join(out, 'web_drag_broken.png') })
    const held = await page.evaluate(() => document.querySelector('output[for=angle-a]')?.textContent)
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent?.startsWith('Built'), null, { timeout: 60_000 })
    await page.waitForTimeout(6000)
    await page.locator('.viewport').screenshot({ path: join(out, 'web_drag_rebuilt.png') })
    console.log('slider angle while held:', held, '| status after release:', await page.textContent('[role=status]'))

    // One light: swinging the single flashlight must break and rebuild BOTH words.
    await page.goto(`http://localhost:${PORT}/?setup=one`)
    await page.waitForFunction(() => document.querySelector('canvas'), null, { timeout: 30_000 })
    await page.waitForTimeout(3500)
    const source = page.getByRole('slider', { name: 'Angle' }).first()
    await source.scrollIntoViewIfNeeded()
    const sb = await source.boundingBox()
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
    await page.mouse.down()
    await page.mouse.move(sb.x + sb.width * 0.25, sb.y + sb.height / 2, { steps: 8 })
    await page.waitForTimeout(800)
    await page.locator('.viewport').screenshot({ path: join(out, 'web_one_light_broken.png') })
    const during = await page.evaluate(() => [document.querySelector('output[for=angle-a]')?.textContent, document.querySelector('.light .note')?.textContent])
    await page.mouse.up()
    await page.waitForFunction(() => /Built|turned/.test(document.querySelector('[role=status]')?.textContent ?? ''), null, { timeout: 60_000 })
    await page.waitForTimeout(6000)
    await page.locator('.viewport').screenshot({ path: join(out, 'web_one_light_rebuilt.png') })
    console.log('one light, while held:', during.join(' | '), '| after release:', await page.textContent('[role=status]'))

    // Mirror pieces: swinging the source moves the shadow word and the word of light.
    await page.goto(`http://localhost:${PORT}/?setup=pieces`)
    await page.waitForFunction(() => /Built/.test(document.querySelector('[role=status]')?.textContent ?? ''), null, { timeout: 60_000 })
    await page.waitForTimeout(5500)
    const src = page.getByRole('slider', { name: 'Angle' }).first()
    await src.scrollIntoViewIfNeeded()
    const bb = await src.boundingBox()
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
    await page.mouse.down()
    await page.mouse.move(bb.x + bb.width * 0.72, bb.y + bb.height / 2, { steps: 8 })
    await page.waitForTimeout(800)
    await page.locator('.viewport').screenshot({ path: join(out, 'web_mirror_pieces_broken.png') })
    const angle = await page.evaluate(() => document.querySelector('output[for=angle-src]')?.textContent)
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent?.includes('@') === false && /Built/.test(document.querySelector('[role=status]')?.textContent ?? ''), null, { timeout: 60_000 })
    await page.waitForTimeout(6000)
    await page.locator('.viewport').screenshot({ path: join(out, 'web_mirror_pieces_rebuilt.png') })
    console.log('mirror pieces, source held at', angle, '| after release:', await page.textContent('[role=status]'))
    await page.goto(`http://localhost:${PORT}/`)
    await page.waitForTimeout(1500)
    for (let y = 0; y < 9000; y += 600) { await page.mouse.wheel(0, 600); await page.waitForTimeout(120) }
    await page.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 30_000 })
    const broken = await page.evaluate(() => [...document.images].filter(i => !i.naturalWidth).map(i => i.src))
    if (broken.length) { console.log('BROKEN IMAGES', broken); failed = true }
    console.log('images loaded:', await page.evaluate(() => document.images.length))
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: join(out, 'web_full_page.png'), fullPage: true })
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
