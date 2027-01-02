// Walks through the studio in both languages. Measures what a finger can hit, runs axe and looks for words in the other language.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { withReleaseHistory } from './changes.js'
import { covered, listen, openKind, revealNavigation, tool } from './preview.js'
import { choiceWords, phrases, settingWords } from '../site/words.js'

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const FINGER = 44

/** The controls that are less than 44 px wide or high to a finger. What is drawn can be smaller. */
export const tooSmall = page => page.evaluate(async finger => {
  const small = [], top = document.querySelector('dialog[open]') ?? document.querySelector(':popover-open') ?? document.body
  for (const node of top.querySelectorAll('button, a, input, select, summary, textarea')) {
    if (!node.checkVisibility({ visibilityProperty: true, opacityProperty: false }) || node.disabled || node.clientWidth <= 1 && node.offsetWidth <= 1) continue
    // The search for settings covers the top of the panel.
    if (node.closest('#settings, aside')) node.style.scrollMarginTop = '120px'
    node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const box = node.getBoundingClientRect(), x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2, d = finger / 2 - .5
    const hits = (x, y) => { const hit = document.elementFromPoint(x, y); return hit && (node.contains(hit) || [...node.labels ?? []].some(label => label.contains(hit))) }
    const wide = box.width >= finger - .5 || hits(x - d, y) && hits(x + d, y), high = box.height >= finger - .5 || hits(x, y - d) && hits(x, y + d)
    if (!hits(x, y) || !wide || !high) small.push(`${node.id ? '#' + node.id : node.localName} “${(node.ariaLabel ?? node.textContent ?? '').trim().slice(0, 30)}” is ${Math.round(box.width)} × ${Math.round(box.height)}`)
  }
  return small
}, FINGER)

/** Phrases that are on the page in the other language, in text and in what a screen reader says. */
const foreign = (page, language) => page.evaluate(({ others }) => {
  const other = new Set(others), found = new Set()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const look = text => { const plain = text?.trim().replace(/\s+/g, ' '); if (other.has(plain)) found.add(plain) }
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('script, pre, #language, [lang]:not(html)')) look(walker.currentNode.data)
  for (const name of ['title', 'aria-label', 'placeholder', 'data-label', 'data-change', 'aria-description', 'label']) for (const node of document.querySelectorAll(`[${name}]`)) look(node.getAttribute(name))
  return [...found]
}, {
  others: [...phrases].map(([key, swedish]) => [key.split('|')[0], swedish]).flatMap(([english, swedish]) => english === swedish ? [] : language === 'sv' ? [english] : [swedish])
    // Some words are good in both, such as Front.
    .filter(text => !(language === 'sv' ? [phrases, settingWords, choiceWords].flatMap(words => [...words.values()]) : [...phrases.keys()].map(key => key.split('|')[0])).includes(text))
})

const faults = async page => {
  if (!await page.evaluate(() => 'axe' in globalThis)) await page.addScriptTag({ path: axe })
  const { violations } = await page.evaluate(() => globalThis.axe.run(document, { resultTypes: ['violations'] }))
  return violations.filter(({ impact }) => impact === 'serious' || impact === 'critical').flatMap(({ id, help, nodes }) => nodes.slice(0, 5).map(node => `${id}: ${help} at ${node.target.join(' ')} ${node.any[0]?.message ?? ''}`))
}

export async function checkAccessible(browser, base, options, shoot = async () => {}) {
  for (const language of ['en', 'sv']) {
    const page = await (await browser.newContext({ ...options, locale: language === 'sv' ? 'sv-SE' : 'en-GB' })).newPage(), problems = []
    page.setDefaultTimeout(30000)
    listen(page, text => problems.push(text))
    const look = async where => {
      await page.waitForTimeout(200)
      await shoot(page, `words-${language}-${where}`)
      for (const problem of [...await foreign(page, language), ...await faults(page), ...options.hasTouch ? await tooSmall(page) : []]) problems.push(where + ': ' + problem)
    }
    await withReleaseHistory(page)
    await page.goto(base + '/#library')
    await page.locator('#saved button').first().waitFor()
    assert.equal(await page.getAttribute('html', 'lang'), language)
    await look('library')
    if (await page.isVisible('#menu-button')) { await revealNavigation(page); await look('menu'); await page.keyboard.press('Escape') }
    await page.click('#filters-open')
    await look('filters')
    await page.click('#view-list')
    await page.click('#filters-done')
    await look('list')
    for (const kind of ['clock', 'espresso', 'chest', 'child', 'human']) {
      await openKind(page, kind)
      await page.evaluate(() => document.querySelectorAll('details').forEach(node => { node.open = true }))
      await look(kind)
      if (kind === 'human') {
        // Undo all shares a row with Reset view only after an edit.
        await page.click('#random-skin')
        await page.locator('#reset-params').waitFor()
        const sizes = options.hasTouch ? [[320, 568], [393, 659]] : [[768, 900], [1024, 768], [1440, 900], [1536, 864]]
        problems.push(...await covered(page, sizes))
        await page.click('#reset-params')
        await page.locator('#source').waitFor({ state: 'hidden' })
        for (const tab of await page.locator('#setting-tabs button').all()) { await tab.click(); await look(kind + '-' + await tab.getAttribute('data-group')) }
      }
    }
    await tool(page, '#help-toggle')
    await look('help')
    await page.keyboard.press('Escape')
    await page.evaluate(() => document.getElementById('photo-skin').click())
    await look('photos')
    await page.keyboard.press('Escape')
    await page.evaluate(() => { location.hash = 'library' })
    await revealNavigation(page)
    await page.click('#version')
    await page.locator('#changelog[open]').waitFor()
    await look('news')
    await page.keyboard.press('Escape')
    // The menu overrides the browser and is remembered.
    const other = language === 'sv' ? 'en' : 'sv'
    await revealNavigation(page)
    await Promise.all([page.waitForEvent('load'), page.selectOption('#language', other)])
    await page.locator('#saved button').first().waitFor()
    assert.equal(await page.getAttribute('html', 'lang'), other)
    assert.equal(await page.inputValue('#language'), other)
    assert.deepEqual(problems, [], language)
    await page.context().close()
  }
}
