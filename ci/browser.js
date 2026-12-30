// node ci/browser.js [desktop|phone|both] [screenshot folder]
// Opens the built studio, tries every saved model, control and export, and looks at the pixels.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalog } from './cases.js'
import { checkSharing } from './sharing.js'
import { checkPan } from './pan.js'
import { inspect } from './glb.js'
import { listen, preview, root } from './preview.js'

const [wanted = 'both', shots = 'out/browser'] = process.argv.slice(2)
const views = {
  desktop: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
}
const names = wanted === 'both' ? Object.keys(views) : [wanted]
if (!names.every(name => Object.hasOwn(views, name))) throw Error('Choose desktop, phone or both')
const folder = join(root, shots)
mkdirSync(folder, { recursive: true })

async function check(browser, base, view) {
  const page = await (await browser.newContext({ ...views[view], acceptDownloads: true })).newPage()
  page.setDefaultTimeout(30000)
  const problems = []
  let step = 'start'
  const note = text => problems.push(step + ': ' + text)
  listen(page, note)

  // The canvas has no fixed background, so a visible model shows as opaque, varied pixels.
  const look = () => page.evaluate(() => {
    const from = document.querySelector('canvas'), to = document.createElement('canvas')
    to.width = to.height = 96
    const context = to.getContext('2d')
    context.drawImage(from, 0, 0, 96, 96)
    const { data } = context.getImageData(0, 0, 96, 96), corner = data.slice(0, 4).join()
    let model = 0
    const tones = new Set()
    for (let i = 0; i < data.length; i += 4) {
      if (data.slice(i, i + 4).join() === corner) continue
      model++
      tones.add(data[i] >> 3)
    }
    return { share: model / 9216, tones: tones.size }
  })
  async function visible() {
    const seen = await look()
    if (seen.share < .003 || seen.tones < 3) note(`nothing recognizable on screen (${seen.share.toFixed(4)} of the pixels, ${seen.tones} tones)`)
  }
  async function download() {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
    const result = await inspect(readFileSync(await file.path()))
    result.problems.forEach(note)
    return result
  }
  // The studio's own picture of the face stands in for a photo, so nobody's face is needed here.
  async function photoSkin() {
    step = 'skin from photos'
    const photo = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png').split(',')[1])
    await page.click('#photo-skin')
    await page.setInputFiles('#photo-file', { name: 'front.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') })
    const canvas = page.locator('#photo-canvas')
    await canvas.waitFor()
    if (await page.locator('#make-skin').isEnabled()) note('a skin without points')
    // Mark both pairs backwards, correct them in place and retry.
    assert.match(await page.locator('#photo-hint').textContent(), /right eye.*left of the photo/)
    const box = await canvas.boundingBox(), size = Math.min(box.width, box.height) / 330
    for (const [x, y] of [[29, 0], [-29, 0], [0, 43], [24, 73], [-24, 73], [0, 112]]) await canvas.click({ position: { x: box.width / 2 + x * size, y: box.height * .4 + y * size } })
    await page.click('#make-skin')
    await page.locator('#fix-points').waitFor()
    assert.match(await page.locator('#photo-hint').textContent(), /pupils and mouth corners/)
    await shoot('photos')
    await page.click('#fix-points')
    assert.equal(await page.locator('#move-point option').count(), 7)
    await page.click('#make-skin')
    await page.locator('#photos').waitFor({ state: 'hidden' })
    if (!/made from photos/.test(await page.locator('#status').textContent())) note('no skin was made')
    if (/skinMap/.test(await page.locator('#recipe').textContent())) note('the recipe carries the photo skin')
    assert.equal(new URL(page.url()).hash, '#tools')
    assert(await page.isDisabled('#share'))
    assert(await page.isVisible('#private'))
    await visible()
    await download()
    await page.click('#plain-skin')
    assert(await page.isEnabled('#share'))
    assert.match(new URL(page.url()).hash, /^#model=1\./)
    if (await page.locator('#plain-skin').isVisible()) note('the photo skin stays')
  }
  const shoot = (name, where = page) => where.screenshot({ path: join(folder, view + '-' + name + '.png') })

  step = 'library'
  for (const path of ['studio.js', 'site/playback.js', 'site/drag.js', 'catalog.json', 'tools/share.js']) assert.deepEqual(Buffer.from(await (await fetch(base + '/' + path)).arrayBuffer()), readFileSync(join(root, 'dist', path)))
  await page.goto(base)
  await page.waitForFunction(() => !document.getElementById('download').disabled, null, { timeout: 120000 })
  assert.equal(await page.locator('#saved button').count(), catalog.saved.length)
  step = 'camera pan'
  await checkPan(page, view === 'phone')
  step = 'animation review'
  await page.getByRole('button', { name: 'Drinks fridge' }).click()
  assert.match(await page.textContent('#animation-source'), /Studio demo/)
  const pixels = () => page.evaluate(() => document.querySelector('canvas').toDataURL())
  const initial = await pixels()
  await page.click('#play')
  await page.waitForFunction(() => document.getElementById('stage').dataset.playing === 'true')
  await page.waitForFunction(start => document.querySelector('canvas').toDataURL() !== start, initial)
  await shoot('playback')
  await page.click('#play') // Replay
  await page.click('#stop')
  assert.ok(await pixels() === initial, 'the door must return to the initial pose')
  await page.click('#play')
  await page.getByRole('button', { name: 'Stemmed goblet' }).click()
  assert.equal(await page.getAttribute('#stage', 'data-playing'), 'false')
  assert.equal(await page.textContent('#animation-source'), 'No animations')
  assert.equal(await page.isVisible('#play'), false)
  step = 'live cloth'
  await page.getByRole('button', { name: 'Walker', exact: true }).click()
  assert.match(await page.textContent('#animation-source'), /GLB clip/)
  const rest = await pixels()
  await page.click('#drag')
  assert.equal(await page.getAttribute('#stage', 'data-playing'), 'true')
  assert.equal(await page.isVisible('#play'), false)
  const box = await page.locator('#stage canvas').boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  if (view === 'phone') {
    const client = await page.context().newCDPSession(page)
    for (const [type, touchPoints] of [['touchStart', [{ x, y }]], ['touchMove', [{ x: x + 40, y }]], ['touchEnd', []]]) {
      await client.send('Input.dispatchTouchEvent', { type, touchPoints })
    }
    await client.detach()
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 80, y)
    await page.mouse.up()
  }
  await page.waitForFunction(() => document.getElementById('animation-source').textContent.includes('At rest'))
  assert.ok(await pixels() !== rest, 'the released model stays where it was moved')
  await page.click('#stop')
  assert.ok(await pixels() === rest, 'stop restores the model and cloth without orbiting the camera')
  await page.click('#drag')
  await page.getByRole('button', { name: 'Stemmed goblet' }).click()
  assert.equal(await page.getAttribute('#stage', 'data-playing'), 'false')
  assert.equal(await page.isVisible('#drag'), false)
  step = 'share a model'
  await checkSharing(browser, page, views[view], shoot, note)
  if (process.argv[4] === '--sharing') {
    await photoSkin()
    assert.deepEqual(problems, [])
    console.log(view, 'sharing passed')
    return
  }
  await page.click('.sections a[href="#library"]')
  step = 'filtered library'
  await page.selectOption('#category', 'Kitchen')
  await page.selectOption('#subcategory', 'Coffee equipment')
  const grinder = catalog.saved.find(entry => entry.kind === 'grinder')
  const item = page.getByRole('button', { name: grinder.name, exact: true })
  await item.focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('#title').textContent(), grinder.name)
  for (const selector of ['footer', '#customize', '#download']) {
    assert(await page.locator(selector).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1))
  }
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
  assert.deepEqual(readFileSync(await file.path()), readFileSync(join(root, grinder.path)))
  await page.click('#customize')
  assert.equal(await page.inputValue('#kind'), grinder.kind)
  await page.click('.sections a[href="#library"]')
  await page.waitForSelector('#customize:enabled')
  assert.equal(await item.getAttribute('aria-pressed'), 'true')
  await page.selectOption('#category', '')
  for (const [i, { name }] of catalog.saved.entries()) {
    step = 'saved ' + name
    await page.locator('#saved button').nth(i).click()
    assert.equal(await page.locator('#title').textContent(), name)
    await visible()
    await download()
  }
  await shoot('library')

  step = 'tools'
  await page.click('.sections a[href="#tools"]')
  const offered = await page.locator('#kind option').evaluateAll(all => all.map(o => o.value))
  assert.deepEqual([...offered].sort(), Object.keys(catalog.recipes).sort(), 'studio and catalog list the same recipes')
  for (const kind of offered) {
    step = kind
    await page.selectOption('#kind', kind === offered[0] ? offered[1] : offered[0])
    await page.selectOption('#kind', kind)
    await visible()
    await download()
    await shoot(kind)
    for (const [key, p] of Object.entries(catalog.recipes[kind].parameters)) {
      const control = page.locator('#option-' + key)
      step = `${kind} ${key}`
      if (!await control.count()) { note('no control'); continue }
      const set = (name, value) => page.locator('#option-' + name).evaluate((e, value) => {
        e.value = value
        e.dispatchEvent(new Event('input', { bubbles: true }))
        e.dispatchEvent(new Event('change', { bubbles: true }))
      }, String(value))
      const start = await control.inputValue(), before = {}
      // An option without anything to do is shown but cannot be moved.
      const needs = Object.entries(p.when ?? {}), idle = await Promise.all(needs.map(([other]) => page.locator('#option-' + other).inputValue()))
      for (const [other, choices] of needs) {
        const off = catalog.recipes[kind].parameters[other].enum.find(value => !choices.includes(value))
        await set(other, off)
      }
      if (needs.length && !await control.isDisabled()) note('can be moved without effect')
      for (const [other, choices] of needs) await set(other, choices[0])
      if (await control.isDisabled()) note('cannot be moved')
      for (const other of Object.keys({ ...p.minWith, ...p.maxWith })) before[other] = await page.locator('#option-' + other).inputValue() / 1000
      const values = p.samples?.map(text => [text]) ?? await control.evaluate(e => e.tagName === 'SELECT' ? [...e.options].map(o => [o.value]) : [[e.min, 'minWith'], [e.max, 'maxWith']])
      for (const [value, extra] of [...values, [start, 'start']]) {
        step = `${kind} ${key}=${value}`
        // Sizes that depend on each other pass through states that do not fit, so set the value last.
        for (const [other, size] of Object.entries(extra === 'start' ? before : p[extra] ?? {})) await set(other, size * 1000)
        await set(key, value)
        if (extra === 'start') for (const [other, size] of Object.entries(before)) await set(other, size * 1000)
        const status = await page.locator('#status').textContent()
        if (!status.startsWith('Drag to orbit')) note('the studio says "' + status + '"')
        const used = JSON.parse(await page.locator('#recipe').textContent()).options[key]
        const shown = typeof used === 'number' && !p.integer && !p.enum ? used * 1000 : used
        if (typeof used === 'number' ? Math.abs(shown - value) > 1e-6 : shown !== value) note('the recipe says ' + used)
        await visible()
      }
      for (const [i, [other]] of needs.entries()) await set(other, idle[i])
    }
    if (kind === 'human') {
      step = 'face view'
      const whole = await look()
      await page.click('#face')
      const near = await look()
      if (!(near.share > whole.share * 1.5)) note(`the face does not fill the view (${near.share.toFixed(3)} against ${whole.share.toFixed(3)})`)
      await shoot('face')
      await page.click('#reset')
      step = 'random skin'
      const seed = () => page.locator('#recipe').textContent().then(text => JSON.parse(text).options.seed), first = await seed()
      await page.click('#random-skin')
      if (await seed() === first) note('the seed did not change')
      await visible()
      await photoSkin()
    } else if (await page.locator('#face').isVisible()) note('a face button without a face')
    step = kind + ' after all controls'
    await download()
  }
  step = 'layout'
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 0) note('page is ' + overflow + ' px too wide')
  assert.deepEqual(problems, [])
  console.log(view, 'studio passed:', catalog.saved.length, 'saved models and', offered.length, 'recipes')
}

await preview(names, check)
