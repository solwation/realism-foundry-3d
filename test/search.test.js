import test from 'node:test'
import assert from 'node:assert/strict'
import catalog from '../catalog.json' with { type: 'json' }
import { readFileSync } from 'node:fs'
import { library, placeOf, readView, searcher, words, writeView } from '../site/search.js'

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
  assert.equal(names('couch')[0], 'Sofa with a chaise')
  assert.deepEqual(names('human'), catalog.saved.filter(e => e.kind === 'human').map(e => e.name))
  assert.deepEqual(names('animals'), ['Shark skeleton', 'Grey shark', 'Bay pony', 'River mussel', 'Peacock butterfly', 'European hedgehog', 'Curled-up hedgehog', 'Young hedgehog', 'Hedgehog nestling', 'Newborn hedgehog', 'Earthworm', 'River perch', 'Hanging trout', 'Gliding gull', 'Perched magpie', 'Red squirrel', 'Beagle', 'Sleeping spitz', 'Mallard drake', 'Mallard hen', 'Duckling', 'Mallard in flight', 'Tabby cat', 'Sleeping maine coon', 'Kitten'])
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

const browse = library(catalog), shown = view => browse(view).found.map(entry => entry.name)
test('tags are known, used, unique and true to the saved file', () => {
  const inside = { brass: /brass/i, steel: /steel/i, walnut: /walnut/i, glass: /glass/i, ceramic: /creamware|glaze/i }
  const paths = catalog.saved.map(entry => entry.path)
  assert.equal(new Set(paths).size, paths.length, 'the path is the ID')
  for (const [tag, { label, group }] of Object.entries(catalog.tags)) {
    assert.match(tag, /^[a-z]+(-[a-z]+)*$/)
    assert(label && group && catalog.saved.some(entry => entry.tags?.includes(tag)), tag)
    if (group === 'Material') assert(inside[tag], 'say how to recognize ' + tag)
  }
  for (const { name, path, tags = [], aliases = [] } of catalog.saved) {
    for (const list of [tags, aliases]) assert.equal(new Set(list).size, list.length, name)
    for (const tag of tags) assert(Object.hasOwn(catalog.tags, tag), name + ' ' + tag)
    assert(aliases.every(alias => typeof alias === 'string' && alias.trim()), name)
    const file = readFileSync(path), { materials = [] } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)))
    for (const tag of tags) if (inside[tag]) assert(materials.some(m => inside[tag].test(m.name)), name + ' has no ' + tag)
  }
})
test('tags in a group widen, groups narrow, and the counts tell what a tag would give', () => {
  assert.deepEqual(shown({ tags: ['walnut', 'seating'] }), ['Bar stool'])
  assert(shown({ tags: ['walnut', 'steel'] }).length > shown({ tags: ['walnut'] }).length)
  const { counts } = browse({ tags: ['seating'] })
  assert.equal(counts.walnut, 1)
  assert.equal(counts.lighting, browse({}).counts.lighting, 'its own group does not limit a tag')
  assert.deepEqual(shown({ query: 'glass', category: 'Bar', section: 'Equipment' })[0], 'Glass shelf')
  assert.deepEqual(shown({ tags: ['no-such-tag'] }), shown({}))
  assert.deepEqual(shown({ sort: 'name' }), shown({}).sort(new Intl.Collator('en').compare))
  assert.deepEqual(browse({}, entry => entry.kind === 'dog').found.map(e => e.name), ['Beagle', 'Sleeping spitz'])
  assert.equal(shown({ sort: 'category' })[0], 'Bar mat and tools')
  assert.equal(library({ saved: [{ path: 'x' }] })({ sort: 'name' }).found.length, 1, 'an older catalog has no tags')
})
test('an address keeps the view and nothing unknown', () => {
  const view = { query: 'räksmörgås & co', category: 'Bar', section: 'Bar tools', tags: ['steel', 'cocktail'], sort: 'name', animated: true, recent: 'added' }
  const url = writeView('https://example.test/a/?studioBuild=1#library', view)
  assert.deepEqual(readView(url.searchParams, catalog), view)
  assert.equal(url.hash, '#library')
  assert.equal(writeView(url, {}).href, 'https://example.test/a/?studioBuild=1#library')
  assert.deepEqual(readView(new URLSearchParams('category=X&section=Bar tools&tags=steel,x,steel&sort=toString'), catalog),
    { query: '', category: '', section: '', tags: ['steel'], sort: 'best', animated: false, recent: '' })
})
