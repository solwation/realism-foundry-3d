import test from 'node:test'
import assert from 'node:assert/strict'
import catalog from '../catalog.json' with { type: 'json' }
import { readFileSync } from 'node:fs'
import { swedish } from '../site/swedish.js'
import { library, placeOf, readView, searcher, words, writeView } from '../site/search.js'

const search = searcher(catalog), names = query => search(query).found.map(entry => entry.name)

test('every recipe has a place in the library', () => {
  for (const kind of Object.keys(catalog.recipes)) assert.notEqual(placeOf(kind)[0], 'Other', kind)
  assert.deepEqual(placeOf('unknown'), ['Other', 'Unclassified'])
})
test('every saved model is found by its own name, and an empty search lists all in order', () => {
  for (const entry of catalog.saved) assert.equal(search(entry.name).found[0], entry, entry.name)
  for (const empty of ['', '  ', '–&!']) assert.deepEqual(search(empty), { found: catalog.saved, left: [] })
})
test('names, kinds, categories and choices are searched, the closest first', () => {
  assert.equal(names('walnut')[0], 'Walnut clock')
  assert(names('walnut').includes('Armchair'), 'walnut legs')
  assert.deepEqual(names('clock').slice(0, 2), ['Brass clock', 'Walnut clock'])
  assert.equal(names('couch')[0], 'Sofa with a chaise')
  assert.deepEqual(names('human'), catalog.saved.filter(e => e.kind === 'human').map(e => e.name))
  assert.deepEqual(names('animals'), ['Shark skeleton', 'Grey shark', 'Bay pony', 'River mussel', 'Peacock butterfly', 'Brimstone butterfly', 'Common blue butterfly', 'European hedgehog', 'Curled-up hedgehog', 'Young hedgehog', 'Hedgehog nestling', 'Newborn hedgehog', 'Earthworm', 'River perch', 'Hanging trout', 'Gliding gull', 'Perched magpie', 'Walking hooded crow', 'House sparrow', 'Blue tit', 'Robin', 'Blackbird hen', 'Bullfinch', 'Landing pigeon', 'Red squirrel', 'Beagle', 'Sleeping spitz', 'Mallard drake', 'Mallard hen', 'Duckling', 'Mallard in flight', 'Tabby cat', 'Sleeping maine coon', 'Kitten'])
  assert(names('glass').length > 5)
  assert.equal(names('lime wheel')[0], 'Long drink with lime')
})
test('case, accents, punctuation, word order and a plural do not matter', () => {
  for (const query of ['WALNUT clock', 'clock, walnut', 'wálnut clöck', 'clocks waln']) assert.deepEqual(names(query), ['Walnut clock'], query)
  assert.deepEqual(words('Crème-brûlée limeWheel'), ['creme', 'brulee', 'lime', 'wheel'])
})
test('every word has to match, or the closest are shown with the words they lack', () => {
  const answer = query => { const { found, left } = search(query); return [found.map(entry => entry.name), left] }
  const chairs = ['Shell desk chair', 'Bar stool', 'Armchair']
  assert.deepEqual(answer('walnut beagle'), [['Beagle'], ['walnut']])
  assert.deepEqual(answer('purple chair'), [chairs, ['purple']])
  assert.deepEqual(answer('red chair'), [chairs, ['red']], 'the thing before its colour')
  assert.deepEqual(answer('chair with wheels'), [chairs, ['wheels']])
  assert.deepEqual(answer('zzzz'), [[], ['zzzz']])
  assert.deepEqual(answer('x '.repeat(50))[0], [])
})
test('every saved model has a Swedish name that finds it, and every kind a saved model', () => {
  const files = catalog.saved.map(({ path }) => path.match(/([^/]+)\.glb$/)[1])
  assert.deepEqual(Object.keys(swedish), files, 'site/swedish.js follows the catalog')
  for (const [i, file] of files.entries()) assert.equal(search(swedish[file].name).found[0], catalog.saved[i], swedish[file].name)
  for (const kind of Object.keys(catalog.recipes)) assert(catalog.saved.some(entry => entry.kind === kind), kind)
})
test('Swedish words, materials and plurals', () => {
  assert.deepEqual(names('stol').sort(), ['Armchair', 'Bar stool', 'Shell desk chair'], 'and no pistol')
  assert.deepEqual(names('stolar'), names('stol'))
  assert.deepEqual(names('katt'), ['Tabby cat', 'Cat tracks in snow', 'Sleeping maine coon', 'Kitten'])
  assert.deepEqual(names('wooden chair'), ['Bar stool', 'Armchair'])
  assert.deepEqual(names('stol i trä'), names('wooden chair'))
  assert.deepEqual(names('djur'), names('animals'))
  assert.deepEqual(names('metal lamp').sort(), ['Copper-lined lampshade', 'Opal pendant'])
})
test('incomplete entries, equal names and a thousand models', () => {
  const saved = Array.from({ length: 1000 }, (_, i) => ({ name: i % 2 ? 'Chair' : 'Table ' + i, path: i + '.glb', kind: 'thing' + i }))
  saved.push({ path: 'bare.glb' }, { name: 'Lone', kind: 'clock' })
  const search = searcher({ saved }), find = query => search(query).found, start = performance.now()
  const chairs = find('chair')
  assert(performance.now() - start < 100)
  assert.equal(chairs.length, 500)
  assert.deepEqual(chairs, saved.filter(e => e.name === 'Chair'), 'equal names keep the catalog order')
  assert.deepEqual(find('table 998').map(e => e.path), ['998.glb'])
  assert.equal(find('').length, 1002)
  assert.deepEqual(find('lone'), [saved.at(-1)])
})

test('no hit in a category tells how many there are elsewhere', () => {
  const { found, left, wide } = library(catalog)({ query: 'chair', category: 'Characters' })
  assert.deepEqual([found.length, left.length, wide], [0, 0, 3])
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
test('the order of the history holds until there are words or another order', () => {
  const saved = [{ name: 'Old' }, { name: 'Added' }, { name: 'New' }, { name: 'Old too' }, { name: 'Changed' }, { name: 'New too' }]
  const first = new Map([5, 2, 4, 1, 0, 3].map((i, place) => [saved[i], place]))
  const list = view => library({ saved })(view, undefined, first).found.map(({ name }) => name)
  assert.deepEqual(list({}), ['New too', 'New', 'Changed', 'Added', 'Old', 'Old too'])
  assert.deepEqual(list({ query: 'old' }), ['Old', 'Old too'])
  assert.deepEqual(list({ query: 'new too' }), ['New too'])
  assert.deepEqual(list({ sort: 'name' }), ['Added', 'Changed', 'New', 'New too', 'Old', 'Old too'])
  assert.deepEqual(library({ saved })({}).found, saved, 'no history, no change')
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
