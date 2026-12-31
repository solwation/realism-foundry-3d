import test from 'node:test'
import assert from 'node:assert/strict'
import catalog from '../catalog.json' with { type: 'json' }
import { placeOf, searcher, words } from '../site/search.js'

const search = searcher(catalog), names = query => search(query).map(entry => entry.name)

test('every recipe has a place in the library', () => {
  for (const kind of Object.keys(catalog.recipes)) assert.notEqual(placeOf(kind)[0], 'Other', kind)
  assert.deepEqual(placeOf('unknown'), ['Other', 'Unclassified'])
})
test('every saved model is found by its own name, and an empty search lists all in order', () => {
  for (const entry of catalog.saved) assert.equal(search(entry.name)[0], entry, entry.name)
  for (const empty of ['', '  ', '–&!']) assert.deepEqual(search(empty), catalog.saved)
})
test('names, kinds, categories and choices are searched, the closest first', () => {
  assert.equal(names('walnut')[0], 'Walnut clock')
  assert(names('walnut').includes('Armchair'), 'walnut legs')
  assert.deepEqual(names('clock').slice(0, 2), ['Brass clock', 'Walnut clock'])
  assert.deepEqual(names('human'), catalog.saved.filter(e => e.kind === 'human').map(e => e.name))
  assert.deepEqual(names('animals'), ['Beagle', 'Sleeping spitz'])
  assert(names('glass').length > 5)
  assert.equal(names('lime wheel')[0], 'Long drink with lime')
})
test('case, accents, punctuation, word order and a plural do not matter', () => {
  for (const query of ['WALNUT clock', 'clock, walnut', 'wálnut clöck', 'clocks waln']) assert.deepEqual(names(query), ['Walnut clock'], query)
  assert.deepEqual(words('Crème-brûlée limeWheel'), ['creme', 'brulee', 'lime', 'wheel'])
})
test('every word has to match', () => {
  assert.deepEqual(names('walnut beagle'), [])
  assert.deepEqual(names('zzzz'), [])
})
test('incomplete entries, equal names and a thousand models', () => {
  const saved = Array.from({ length: 1000 }, (_, i) => ({ name: i % 2 ? 'Chair' : 'Table ' + i, path: i + '.glb', kind: 'thing' + i }))
  saved.push({ path: 'bare.glb' }, { name: 'Lone', kind: 'clock' })
  const find = searcher({ saved }), start = performance.now()
  const chairs = find('chair')
  assert(performance.now() - start < 100)
  assert.equal(chairs.length, 500)
  assert.deepEqual(chairs, saved.filter(e => e.name === 'Chair'), 'equal names keep the catalog order')
  assert.deepEqual(find('table 998').map(e => e.path), ['998.glb'])
  assert.equal(find('').length, 1002)
  assert.deepEqual(find('lone'), [saved.at(-1)])
})
