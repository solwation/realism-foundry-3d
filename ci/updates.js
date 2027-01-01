// node ci/updates.js [desktop|phone|both] [screenshot folder]
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview, root } from './preview.js'
import { inspect } from './glb.js'
import { modelHash } from '../tools/share.js'
import { catalog } from './cases.js'

const [view = 'both', folder = 'out/updates'] = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
const fixture = mkdtempSync(join(tmpdir(), 'studio-'))
const read = (dir, file) => readFileSync(join(dir, 'dist', file))
async function check(browser, base, mode) {
  // Build the second deployment only after the preview has built the first.
  if (!existsSync(join(fixture,'dist'))) execFileSync(process.execPath, ['tools/build.js'], {cwd: fixture})
  const site = base + '/realism-foundry-3d/'
  const before = JSON.parse(read(root, 'build.json')), after = JSON.parse(read(fixture, 'build.json'))
  assert.deepEqual(await (await fetch(base + '/build.json')).json(), before)
  assert.notEqual(before.id, after.id)
  const phone = mode === 'phone'
  const page = await browser.newPage(phone ?
    { viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2 } :
    { viewport:{width:1280,height:800} })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let deployed = root, fail = false, asleep, open = 0, stale = false, hold, reloads = 0
  // Serve two real builds beneath the Pages project path. Check even the
  // nested imports. A new entry script alone can still reuse cached modules.
  await page.route(site + '**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.slice('/realism-foundry-3d/'.length) || 'index.html'
    if (path === 'build.json' && fail) { open++; await asleep; return route.abort() }
    if (url.searchParams.has('studioBuild') && req.isNavigationRequest()) {
      reloads++
      if (stale) return route.fulfill({ path:join(root, 'dist/index.html') })
    }
    const version = url.searchParams.get('v')
    if (/\.(js|css|glb|webp)$/.test(path) || path === 'catalog.json') {
      if (![before.id, after.id].includes(version)) errors.push('Unversioned ' + path)
      if (path.endsWith('.glb') && hold) await hold
    }
    return route.fulfill({ path:join(version === before.id ? root : deployed, 'dist', path) })
  })
  await page.clock.install()
  // Keep the six-second toast visible even when two WebGL pages render slowly.
  await page.clock.pauseAt(new Date(Date.now() + 10000))
  const shoot = name => page.screenshot({path:join(folder, mode + '-' + name + '.png')})
  const prompt = page.locator('#update'), toast = page.locator('#updated')
  const advance = ms => page.clock.fastForward(ms)
  const ready = () => page.waitForFunction(() => !document.getElementById('download').disabled)
  const notice = async () => {
    deployed = fixture
    await advance(121000)
    await prompt.waitFor()
  }
  async function updated(model = true) {
    await page.locator('html[data-build="' + after.id + '"][data-materials="new"]').waitFor()
    if (model) await ready()
    await toast.waitFor()
    assert.equal(await toast.textContent(), 'Studion är uppdaterad')
    assert(!page.url().includes('studioBuild'))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  await page.goto(site + '#tools')
  await ready()
  assert.equal(await toast.textContent(), '')
  fail = true
  await advance(121000)
  assert(await prompt.isHidden())
  fail = false
  await page.locator('#option-diameter').evaluate(el => {
    el.value = 297
    el.dispatchEvent(new Event('input'))
    el.dispatchEvent(new Event('change'))
  })
  await page.locator('#stage canvas').press('ArrowRight')
  const pixels = () => page.locator('#stage canvas').evaluate(c => c.toDataURL())
  const image = await pixels(), link = page.url()
  await notice()
  await shoot('prompt')
  await page.click('#update-now')
  await updated()
  assert.equal(await page.inputValue('#option-diameter'), '297')
  assert.equal(await page.locator('#option-numbers option').first().getAttribute('value'), 'none')
  assert.equal(page.url(), link)
  assert.equal(await pixels() === image, true, 'camera changed')
  await shoot('toast')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
  assert.deepEqual((await inspect(readFileSync(await file.path()))).problems, [])
  await advance(7000)
  assert.equal(await toast.textContent(), '')
  await page.reload()
  await ready()
  assert(await page.isVisible('#edit'))
  assert.equal(await toast.textContent(), '')

  // Fabric can still be settling when there is no clip to pause.
  deployed = root
  await page.goto(site + '?case=cloth' + modelHash(catalog, 'winter', { piece:'bow' }))
  await ready()
  await notice()
  await page.locator('#stage canvas').press('Space+ArrowRight')
  await advance(1010)
  await page.click('#update-now')
  await updated()
  assert.equal(reloads, 2)

  // The start page has no model to save, and can still update.
  deployed = root
  await page.goto(site + '?case=start')
  await page.waitForFunction(() => document.getElementById('stage').ariaBusy === 'false' && !document.getElementById('browse-prompt').hidden)
  await notice()
  await page.click('#update-now')
  await updated(false)
  assert.equal(reloads, 3)

  deployed = root
  const clock = catalog.saved.find(e => e.name === 'Walnut clock')
  const saved = site + modelHash(catalog, clock.kind, clock.options, clock)
  // The button works while something plays.
  await page.goto(site + '?case=playing' + new URL(saved).hash)
  await ready()
  await page.click('#play')
  await notice()
  assert.equal(await page.getAttribute('#stage', 'data-playing'), 'true')
  await shoot('playing')
  await page.click('#update-now')
  await updated()
  assert.equal(await page.textContent('#title'), 'Walnut clock')
  assert.equal(reloads, 4)

  // A page that comes back after a while updates at once. The browser had put it to sleep, so it did not know.
  const leave = hidden => page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    if (hidden === false && window.busyHands) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
  }, hidden)
  for (const hands of [true, false]) {
    deployed = root
    await page.goto(site + '?case=return' + hands + new URL(saved).hash)
    await ready()
    await page.evaluate(hands => { window.busyHands = hands }, hands)
    deployed = fixture
    fail = true
    let wake
    open = 0
    asleep = new Promise(resolve => { wake = resolve })
    await leave(true)
    await advance(hands ? 130000 : 86400000)
    // A request can still be open when the page comes back.
    while (open < 2) {
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    fail = false
    await leave(false)
    wake()
    // Whoever is already doing something gets the prompt instead.
    if (hands) await prompt.waitFor()
    else await updated()
    assert.equal(reloads, hands ? 4 : 5)
  }

  deployed = root
  await page.goto(site + '?case=idle' + new URL(saved).hash)
  await ready()
  await notice()
  await page.click('#update-later')
  await advance(122000)
  assert(await prompt.isHidden())
  await page.click('#play')
  assert.equal(await page.getAttribute('#stage', 'data-playing'), 'true')
  // Without anyone there the page updates even if something plays, and says so first.
  await advance(310000)
  await prompt.waitFor()
  await page.keyboard.press('Shift')
  await advance(16000)
  assert.equal(reloads, 5)
  await page.click('#stop')
  await page.evaluate(() => {
    document.getElementById('photos').showModal()
  })
  await advance(330000)
  assert.equal(reloads, 5)
  await page.evaluate(() => document.getElementById('photos').close())
  let done
  hold = new Promise(resolve => { done = resolve })
  const downloading = page.waitForEvent('download')
  await page.evaluate(() => document.getElementById('download').click())
  assert(await page.isDisabled('#animation'))
  assert(await page.isDisabled('#play'))
  await advance(330000)
  assert.equal(reloads, 5)
  done()
  await downloading
  // A late answer may have started the countdown already. Start it over.
  await page.keyboard.press('Shift')
  await advance(310000)
  await prompt.waitFor()
  await shoot('warning')
  await page.keyboard.press('Escape')
  await advance(16000)
  assert.equal(reloads, 5)
  await advance(310000)
  await prompt.waitFor()
  await advance(16000)
  await updated()
  assert.equal(await page.textContent('#title'), 'Walnut clock')
  assert.equal(reloads, 6)

  // A stale document cannot confirm the update or cause a reload loop.
  deployed = root
  await page.goto(site + '?case=stale#tools')
  await ready()
  stale = true
  await notice()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value:true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await Promise.all([page.waitForEvent('load'), advance(121000)])
  await ready()
  assert.equal(await toast.textContent(), '')
  await advance(600000)
  assert(await prompt.isHidden())
  assert.equal(reloads, 7)
  assert.deepEqual(errors, [])
  console.log(mode, before.id, after.id, 'updates passed')
}
try {
  for (const dir of ['tools','site','src','icons']) cpSync(join(root,dir), join(fixture,dir), {recursive:true})
  for (const dir of ['examples','thumbnails','node_modules']) symlinkSync(join(root,dir), join(fixture,dir), 'junction')
  for (const file of ['package.json','catalog.json','LICENSE','icon.png']) cpSync(join(root,file), join(fixture,file))
  appendFileSync(join(fixture,'src/materials.js'), "\ndocument.documentElement.dataset.materials='new'\n")
  const changed = structuredClone(catalog)
  changed.recipes.clock.parameters.numbers.enum.reverse()
  writeFileSync(join(fixture,'catalog.json'), JSON.stringify(changed))
  await preview(view === 'both' ? ['desktop','phone'] : [view], check)
} finally {
  rmSync(fixture, {recursive:true,force:true})
}
