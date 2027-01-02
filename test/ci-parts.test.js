import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { casesFor, catalog, changes, dealer, rejectedFor, studioPart } from '../ci/cases.js'

test('the machines in CI run every recipe check exactly once between them', () => {
  const workflow = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
  const rows = [...workflow.matchAll(/kind: recipes, three: (\S+), part: '(\d+\/\d+)'/g)]
  const parts = rows.filter(([, version]) => version === 'locked').map(([, , part]) => part)
  assert.deepEqual(rows.filter(([, version]) => version === "'0.170.0'").map(([, , part]) => part), parts)
  assert.equal(rows.length, 2*parts.length)
  assert.ok(parts.length > 1)
  const everything = [...Object.keys(catalog.recipes).flatMap(kind => [casesFor(kind), rejectedFor(kind)]), catalog.saved]
  const hands = parts.map(part => { const deal = dealer(part); return everything.map(deal) })
  everything.forEach((list, i) => {
    const dealt = hands.flatMap(hand => hand[i])
    assert.equal(dealt.length, list.length)
    assert.equal(new Set(dealt).size, list.length)
  })
  const sizes = hands.map(hand => hand.flat().length)
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, 'the parts are equally large')
})

test('without a part one machine runs everything, and a wrong part stops it', () => {
  assert.deepEqual(dealer()([1, 2, 3]), [1, 2, 3])
  for (const part of ['0/3', '4/3', '3', 'x/y', '1.5/3', '']) assert.throws(() => dealer(part), /Expected a part/)
})

test('the machines in CI try the library once and every option of every recipe once in each view of the studio', () => {
  const workflow = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
  const rows = [...workflow.matchAll(/kind: browser, view: (\w+), part: ([\w-]+)/g)]
  assert.equal(rows.length, workflow.split('kind: browser').length - 1)
  assert.match(workflow, /PART: \$\{\{ matrix\.part \}\}[^]*node ci\/browser\.js|node ci\/browser\.js[^]*PART: \$\{\{ matrix\.part \}\}/)
  for (const view of ['desktop', 'phone']) {
    const parts = rows.filter(row => row[1] === view).map(row => studioPart(row[2]))
    assert.equal(parts.filter(part => part.library).length, 1, view)
    const kinds = Object.keys(catalog.recipes)
    const groups = rows.filter(row => row[1] === view && row[2].startsWith('recipes'))
      .map(row => kinds.filter(studioPart(row[2]).takes))
    assert.ok(groups.length > 1, view)
    assert.deepEqual(groups.flat().sort(), kinds.filter(studioPart('recipes').takes).sort(), view)
    const sizes = groups.map(group => group.length)
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, view)
    for (const [kind, { parameters }] of Object.entries(catalog.recipes)) {
      const takers = parts.filter(part => part.takes(kind))
      assert.equal(takers.filter(part => part.rest).length, 1, view + ' ' + kind)
      for (const key of Object.keys(parameters)) assert.equal(takers.filter(part => part.changes(kind, key)).length, 1, `${view} ${kind} ${key}`)
      const work = takers.map(part => Object.entries(parameters).reduce((sum, [key, p]) => sum + (part.changes(kind, key) ? changes(p) : 0), 0))
      assert.ok(Math.max(...work) - Math.min(...work) <= 5, `${kind} is split evenly: ${work}`)
      // About 0.6 s for each change on a slow machine and a phone. More than this comes near the limit of 25 minutes.
      if (takers.length > 1 || kind === 'child') assert.ok(Math.max(...work) <= 1400, `${kind} needs more machines: ${work}`)
    }
  }
  const whole = studioPart()
  assert.ok(whole.library && Object.keys(catalog.recipes).every(whole.takes))
  for (const wrong of ['recipes-0of2', 'recipes-3of2', 'people', 'human-0of3', 'human-4of3', 'clock', 'human-1/3']) assert.throws(() => studioPart(wrong), /Expected library/)
})
