import assert from 'node:assert/strict'
import { DEFAULT_PAGE_SIZE } from '../site/library.js'

// Read cards through the visible controls. Bound the walk by the expected total
// so a stuck Next button fails instead of keeping a runner busy.
export async function readPages(page, total, read = cards => cards.allTextContents()) {
  const values = [], cards = page.locator('#saved button:visible')
  const pages = Math.max(1, Math.ceil(total / DEFAULT_PAGE_SIZE))
  for (let i = 0; i < pages; i++) {
    if (i) await page.click('#page-next')
    const start = i * DEFAULT_PAGE_SIZE, end = Math.min(start + DEFAULT_PAGE_SIZE, total)
    assert.equal(await cards.count(), end - start)
    assert.equal(await page.isVisible('#pagination'), pages > 1)
    if (pages > 1) {
      assert.equal(await page.textContent('#page-info'), `${start + 1}–${end} of ${total}`)
      assert.equal(await page.isDisabled('#page-prev'), i === 0)
      assert.equal(await page.isDisabled('#page-next'), i === pages - 1)
    }
    values.push(...await read(cards))
  }
  for (let i = 1; i < pages; i++) await page.click('#page-prev')
  return values
}

/** The card with this name, on the page of the library that has it. The library opens where it was left, and which model comes first changes with each release, so look both ways. */
export async function findCard(page, name) {
  const card = page.getByRole('button', { name, exact: true })
  for (const way of ['#page-next', '#page-prev']) while (!await card.count() && await page.locator(way + ':visible:enabled').count()) await page.click(way)
  return card
}
