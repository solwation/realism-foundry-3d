import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { casesFor, catalog, dealer, rejectedFor } from '../ci/cases.js'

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
