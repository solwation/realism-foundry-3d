import { openKind, revealNavigation } from './preview.js'
// Opens the studio with a made-up history and reads versions, badges, the filter and both changelogs.
import assert from 'node:assert/strict'
import { readPages } from './library-pages.js'
import { DEFAULT_PAGE_SIZE } from '../site/library.js'
import { catalog } from './cases.js'

const day = n => `2026-01-${String(n).padStart(2, '0')}`
const release = (n, rest) => ({ version: '9.0.' + n, date: day(n + 1), kinds: [], models: [], added: {}, changes: [], ...rest })
const change = (title, rest) => ({ title, changed: [], shared: [], models: [], ...rest })
const releases = [
  release(13, { changes: [change('fix: smooth <b>paint</b> (#7)', { shared: ['clock', 'board'] })] }),
  release(12, { kinds: ['bell'], models: ['examples/bell.glb'], changes: [change('Add a bell', { changed: ['bell'] })] }),
  release(11, { added: { clock: ['frame', 'rim: gold'] }, changes: [change('Give clocks a frame (#5)', { changed: ['clock'] })] }),
  release(10, { changes: [change('Round the jug', { changed: ['jug'] })] }),
  ...Array.from({ length: 9 }, (_, i) => release(9 - i)),
  release(0, { kinds: Object.keys(catalog.recipes).filter(kind => kind !== 'bell'), models: catalog.saved.map(({ path }) => path).filter(path => path !== 'examples/bell.glb') })
]

// A shallow CI checkout has no tags. Give checks that open the changelog the same history.
export function withReleaseHistory(page) {
  return page.route(/changelog\.json/, route => route.fulfill({ json: releases }))
}

export async function checkChanges(browser, base, options, shoot = async () => {}) {
  const page = await (await browser.newContext(options)).newPage(), dialog = page.locator('#changelog'), cards = page.locator('#saved button')
  page.setDefaultTimeout(30000)
  await withReleaseHistory(page)
  const names = kind => catalog.saved.filter(entry => entry.kind === kind).map(({ name }) => name)
  await page.goto(base + '/#library')
  await page.locator('[data-change]').first().waitFor()
  assert.equal(await page.textContent('#version'), 'v9.0.13')
  const badges = await readPages(page, catalog.saved.length, cards => cards.evaluateAll(list =>
    list.filter(b => b.querySelector('[data-change]')).map(b => [
      b.textContent, b.querySelector('[data-change]').dataset.change + '/' + b.ariaLabel + '/' + b.getAttribute('aria-description')
    ])
  ))
  const expected = (kind, label) => names(kind).map(name => [name, `${label}/${name}/${label}`])
  assert.deepEqual(badges.sort(), [...expected('bell', 'New'), ...expected('clock', 'Additions'), ...expected('jug', 'Changed')].sort())
  await shoot(page, 'changes-library')

  for (const [value, kinds] of [['any', ['bell', 'clock', 'jug']], ['new', ['bell']], ['added', ['clock']], ['changed', ['jug']]]) {
    await page.click('#filters-open')
    await page.selectOption('#recent', value)
    await page.click('#filters-done')
    const matches = kinds.flatMap(names)
    assert.deepEqual((await readPages(page, matches.length)).sort(), matches.sort(), value)
  }
  assert.match(page.url(), /recent=changed/)
  await page.reload()
  await page.waitForFunction(count => document.querySelectorAll('#saved button').length === count, Math.min(names('jug').length, DEFAULT_PAGE_SIZE))
  await page.click('#clear')
  // The clock and the jug both count as changed and keep the catalog's order.
  const place = ({ kind }) => kind === 'bell' ? 0 : ['clock', 'jug'].includes(kind) ? 1 : 2
  assert.deepEqual(await readPages(page, catalog.saved.length), [0, 1, 2].flatMap(n => catalog.saved.filter(entry => place(entry) === n)).map(({ name }) => name))
  assert.equal(await page.locator('#sort option:checked').textContent(), 'New first')
  await page.fill('#search', 'clock')
  assert.equal(await page.locator('#sort option:checked').textContent(), 'Best match')
  await page.fill('#search', '')

  // Foundry's own list, with the keyboard.
  await revealNavigation(page)
  await page.focus('#version')
  await page.keyboard.press('Enter')
  await dialog.waitFor()
  const first = dialog.locator('ol > li').first()
  assert.match(await first.textContent(), /v9\.0\.13.*Smooth <b>paint<\/b> #7.*Release notes/)
  assert.match(await dialog.locator('ol > li').nth(1).textContent(), /New Reception bell/)
  assert.equal(await dialog.locator('ol > li').count(), 10)
  await shoot(page, 'changes-foundry')
  await dialog.locator('.older').click()
  assert.equal(await dialog.locator('ol > li').count(), releases.length)
  assert.ok(!await dialog.locator('.older').isVisible())
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => document.activeElement.id), await page.isVisible('#menu-button') ? 'menu-button' : 'version')

  await cards.filter({ hasText: names('clock')[0] }).first().click()
  await page.locator('#model-version').waitFor()
  await page.waitForFunction(() => !document.getElementById('download').disabled)
  assert.equal(await page.textContent('#model-version'), 'v9.0.13')
  await page.click('#model-version')
  assert.deepEqual(await dialog.locator('ol > li h3').allTextContents(), ['v9.0.13 14 Jan 2026 Shared code', 'v9.0.11 12 Jan 2026 Additions', 'v9.0.0 1 Jan 2026 New'])
  assert.match(await dialog.textContent(), /New options: frame.*New choices for rim: gold/)
  const box = await dialog.boundingBox(), { width } = page.viewportSize()
  assert.ok(box.x >= 0 && box.x + box.width <= width && await dialog.evaluate(d => d.scrollWidth <= d.clientWidth), 'the changelog fits the screen')
  await shoot(page, 'changes-model')
  await dialog.locator('.close-btn').click()
  // A version may not cover the model below it. On a phone the name stands beside the tools.
  await openKind(page, 'clock')
  await page.locator('#model-version').waitFor()
  await page.waitForFunction(() => !document.getElementById('download').disabled)
  const [caption, tools] = await Promise.all(['.caption', '.stage-tools'].map(at => page.locator(at).boundingBox()))
  assert.ok(Math.abs(caption.y - tools.y) < 12 && caption.x + caption.width <= tools.x + 1, 'the name and version stand beside the tools')
  await page.context().close()

  // A slow history only adds badges. The cards stay where they are until the next choice.
  const slow = await (await browser.newContext(options)).newPage()
  let arrive
  const waiting = new Promise(done => { arrive = done })
  await slow.route(/changelog\.json/, async route => { await waiting; await route.fulfill({ json: releases }) })
  await slow.goto(base + '/#library')
  await slow.locator('#saved button').first().waitFor()
  const inCatalog = catalog.saved.map(({ name }) => name).slice(0, DEFAULT_PAGE_SIZE), shown = slow.locator('#saved button')
  assert.deepEqual(await shown.allTextContents(), inCatalog)
  arrive()
  await slow.locator('[data-change]').first().waitFor({ state: 'attached' })
  assert.deepEqual(await shown.allTextContents(), inCatalog, 'the cards do not move')
  await slow.context().close()

  // A build without tags says so and has nothing else to show.
  const local = await (await browser.newContext(options)).newPage()
  await local.route(/changelog\.json/, route => route.fulfill({ json: [] }))
  await local.goto(base + '/#library')
  await local.locator('#saved button').first().waitFor()
  await revealNavigation(local)
  await local.click('#version')
  await local.waitForFunction(() => /without release history/.test(document.getElementById('status').textContent))
  assert.ok(!await local.locator('#recent').isVisible() && !await local.locator('#model-version').isVisible() && !await local.locator('#changelog').isVisible())
  await local.context().close()
}
