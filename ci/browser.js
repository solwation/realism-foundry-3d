// node ci/browser.js [desktop|phone|both] [screenshot folder]
// Opens the built studio, tries every saved model, control and export, and looks at the pixels.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalog } from './cases.js'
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
  const shoot = name => page.screenshot({ path: join(folder, view + '-' + name + '.png') })

  step = 'library'
  await page.goto(base)
  await page.waitForFunction(() => !document.getElementById('download').disabled)
  assert.equal(await page.locator('#saved button').count(), catalog.saved.length)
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
      for (const other of Object.keys({ ...p.minWith, ...p.maxWith })) before[other] = await page.locator('#option-' + other).inputValue() / 1000
      const values = await control.evaluate(e => e.tagName === 'SELECT' ? [...e.options].map(o => [o.value]) : [[e.min, 'minWith'], [e.max, 'maxWith']])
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
    }
    if (kind === 'human') {
      step = 'face view'
      const whole = await look()
      await page.click('#face')
      const near = await look()
      if (!(near.share > whole.share * 1.5)) note(`the face does not fill the view (${near.share.toFixed(3)} against ${whole.share.toFixed(3)})`)
      await shoot('face')
      await page.click('#reset')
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
