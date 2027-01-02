import test from 'node:test'
import assert from 'node:assert/strict'
import { additions, changelog, effect } from '../tools/changelog.js'
import { historyOf, newestFirst, optionLines, recentReleases, recentState, titleOf } from '../site/changelog.js'

const recipe = parameters => ({ parameters })
const saved = (kind, options = {}) => ({ name: kind, path: `examples/${kind}.glb`, kind, options })
const serves = { 'src/cat.js': ['cat'], 'src/pets.js': ['cat', 'dog'], 'src/paint.js': ['cat', 'dog', 'cup', 'mug', 'jug', 'bowl'], 'src/cup.js': ['cup'] }
const users = file => serves[file] ?? []

test('new options and new choices are additions, and other edits are not', () => {
  const before = { size: { min: 1, max: 2 }, colour: { enum: ['red', 'blue'] } }
  assert.deepEqual(additions(before, { size: { min: 1, max: 3 }, colour: { enum: ['blue', 'green', 'red'] }, tail: { enum: ['long'] } }), ['colour: green', 'tail'])
  assert.deepEqual(additions(before, { size: before.size }), [])
  assert.deepEqual(optionLines(['tail', 'colour: green', 'ears', 'colour: dark: grey']), ['New options: tail, ears', 'New choices for colour: green, dark: grey'])
  assert.deepEqual(optionLines(['hat: red', 'coat: red', 'shoes: blue']), ['New choices for hat, coat: red', 'New choices for shoes: blue'])
})

test('a commit changes the models it names, a small family, or only code they share', () => {
  const catalog = { recipes: { cat: recipe({}), dog: recipe({}) }, saved: [saved('cat'), saved('dog')] }, same = { before: catalog, after: catalog, users }
  assert.deepEqual(effect({ files: ['src/cat.js'], ...same }), { changed: ['cat'], shared: [], saved: [] })
  assert.deepEqual(effect({ files: ['src/pets.js'], ...same }).changed, ['cat', 'dog'])
  // A saved file is checked against its recipe, so it tells which of them the commit was about.
  assert.deepEqual(effect({ files: ['src/pets.js', 'examples/dog.glb'], ...same }), { changed: ['dog'], shared: ['cat'], saved: ['examples/dog.glb'] })
  assert.deepEqual(effect({ files: ['src/paint.js'], ...same }), { changed: [], shared: serves['src/paint.js'], saved: [] })
  assert.deepEqual(effect({ files: ['src/pets.js', 'catalog.json'], users, before: catalog, after: { ...catalog, recipes: { ...catalog.recipes, cat: recipe({ tail: {} }) } } }),
    { changed: ['cat'], shared: ['dog'], saved: [] })
  // Words to search for do not change a model, and its own options do.
  const edit = change => effect({ files: ['catalog.json'], users, before: catalog, after: { ...catalog, saved: [{ ...saved('cat'), ...change }, saved('dog')] } }).saved
  assert.deepEqual(edit({ tags: ['fur'] }), [])
  assert.deepEqual(edit({ options: { tail: 'long' } }), ['examples/cat.glb'])
})

const first = { recipes: { cat: recipe({}), old: recipe({}) }, saved: [saved('cat')] }
const second = { recipes: { cat: recipe({ tail: {} }), cup: recipe({}), dog: recipe({}) }, saved: [saved('cat'), saved('cup'), saved('dog')] }
const releases = changelog([
  { version: '1.0.0', date: '2026-01-01', after: first, commits: [{ title: 'Add a cat (#1)', files: ['src/cat.js', 'catalog.json'], after: first }] },
  { version: '1.1.0', date: '2026-01-02', before: first, after: second, commits: [{ title: 'Add a tail, a cup and a dog', files: ['catalog.json', 'src/cat.js', 'src/cup.js'], before: first, after: second }] },
  { version: '1.1.1', date: '2026-01-03', before: second, after: second, commits: [{ title: 'fix: mix paint (#3)', files: ['src/paint.js'], before: second, after: second }] },
  { version: '1.1.2', date: '2026-01-04', before: second, after: second, commits: [{ title: 'Round the cup', files: ['src/cup.js'], before: second, after: second }] },
  { version: '1.1.3', date: '2026-01-05', before: second, after: second, commits: [] }
], users, second)

test('each model has its own history, back to its first release', () => {
  assert.deepEqual(releases.map(({ version }) => version), ['1.1.3', '1.1.2', '1.1.1', '1.1.0', '1.0.0'])
  const history = entry => historyOf(releases, entry).map(({ version, state }) => version + ' ' + state)
  assert.deepEqual(history(saved('cat')), ['1.1.1 shared', '1.1.0 added', '1.0.0 new'])
  assert.deepEqual(history(saved('cup')), ['1.1.2 changed', '1.1.1 shared', '1.1.0 new'])
  assert.deepEqual(history({ kind: 'dog' }), ['1.1.1 shared', '1.1.0 new'])
  // A model that has left the catalog is gone from the list too.
  assert.ok(!JSON.stringify(releases).includes('old'))
  assert.deepEqual(historyOf([], saved('cat')), [])
})

test('the badge is the most that happened in the last releases, and shared code is no reason', () => {
  assert.equal(recentState(releases, saved('cat')), 'new')
  const later = Array.from({ length: recentReleases - 4 }, () => ({ version: '2.0.0', date: '2026-02-01', kinds: [], models: [], added: {}, changes: [] }))
  assert.equal(recentState([...later, ...releases], saved('cat')), 'added')
  assert.equal(recentState([...later, {}, ...releases].filter(r => r.version), saved('cup')), 'new')
  assert.equal(recentState([...later, later[0], ...releases], saved('cup')), 'changed')
  assert.equal(recentState([...later, later[0], ...releases], saved('dog')), null)
  assert.equal(recentState([], saved('cat')), null)
})

test('the latest new model comes first, then the latest change, then the rest in order', () => {
  const release = (version, rest) => ({ version, date: '2026-02-01', kinds: [], models: [], added: {}, changes: [], ...rest })
  const change = changed => ({ title: 'Change', changed, shared: [], models: [] })
  const list = ['old', 'mug', 'dog', 'cat', 'cup', 'bird', 'jug'].map(kind => saved(kind)), made = (...kinds) => ({ kinds, models: kinds.map(kind => `examples/${kind}.glb`) })
  const history = [
    release('1.4.0', { changes: [change(['dog', 'jug']), { title: 'Paint', changed: [], shared: ['old'], models: [] }] }),
    release('1.3.0', made('cup', 'bird')),
    release('1.2.0', { added: { mug: ['lid'] } }),
    release('1.1.0', made('dog')),
    release('1.0.0', { added: { jug: ['lid'] } }),
    release('0.9.0', made('cat'))
  ]
  // The dog is new although it has changed since, and its first day counts.
  assert.deepEqual(newestFirst(history, list).map(({ kind }) => kind), ['cup', 'bird', 'dog', 'cat', 'jug', 'mug', 'old'])
  assert.deepEqual(newestFirst([], list), list)
})

test('a title loses its prefix and keeps its issue as a link', () => {
  assert.deepEqual(titleOf('fix: keep the rim (#12)'), { title: 'Keep the rim', issue: '12' })
  assert.deepEqual(titleOf('Model library: faster'), { title: 'Model library: faster', issue: undefined })
})
