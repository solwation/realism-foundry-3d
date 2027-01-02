import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { houseplant, houseplants, potFinishes } from '../src/houseplant.js'
import { animations } from '../site/playback.js'

const species = Object.keys(houseplants), blooming = ['pelargonium', 'orchid', 'violet', 'cactus'], trailing = ['ivy', 'pothos'], details = ['full', 'medium', 'light']
const box = object => new Box3().setFromObject(object, true), part = (made, name) => made.root.getObjectByName(name)
const count = made => made.root.children.reduce((n, { geometry: g }) => n + (g.index ?? g.attributes.position).count / 3, 0)
const living = made => ['Plant', 'Flowers'].map(name => part(made, name)).filter(Boolean)

test('every species has sound surfaces, stands on its base and keeps to a budget', () => {
  for (const kind of species) for (const detail of details) {
    const made = houseplant({ species: kind, detail }), what = kind + ' ' + detail
    assert.deepEqual(made.root.children.map(m => m.name), ['Pot', 'Soil', 'Plant', ...blooming.includes(kind) ? ['Flowers'] : []])
    assert.ok(Math.abs(box(part(made, 'Pot')).min.y) < 1e-6, what)
    for (const { name, geometry: g } of made.root.children) {
      assert.ok(g.attributes.position.array.every(Number.isFinite), what)
      const { normal } = g.attributes
      let flat = 0
      for (let i = 0; i < normal.count; i++) if (Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) > 1e-3) flat++
      assert.ok(flat < normal.count * .002, `${what} ${name}: ${flat} of ${normal.count} normals`)
      if (g.attributes.sway) assert.ok(g.attributes.sway.array.every((x, i) => i % 2 || x >= 0 && x < .02), what)
    }
    assert.ok(part(made, 'Soil').geometry.attributes.normal.getY(0) > .5, what)
    assert.ok(count(made) <= { full: 45000, medium: 17000, light: 4200 }[detail], `${what}: ${count(made)} triangles`)
  }
})

test('every level of detail is as large as the full one', () => {
  for (const kind of species) {
    const [a, ...others] = details.map(detail => box(houseplant({ species: kind, detail }).root).getSize(new Vector3()))
    for (const b of others) for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(a[k] - b[k]) < .08, `${kind} ${k}: ${a[k]} and ${b[k]}`)
  }
})

test('a plant keeps off the wall behind it', () => {
  for (const kind of species) for (const seed of [1, 7, 4000]) for (const wall of [houseplants[kind].pot / 2, .15, .4]) {
    if (wall < houseplants[kind].pot / 2) continue
    for (const mesh of living(houseplant({ species: kind, detail: 'light', seed, wall }))) assert.ok(box(mesh).min.z > -wall, `${kind} ${seed} ${wall}`)
  }
})

test('trailing plants lie round the pot, or hang over the edge as far as asked', () => {
  for (const kind of trailing) for (const detail of details) for (const seed of [1, 2, 9]) {
    const hangs = options => box(part(houseplant({ species: kind, detail, seed, ...options }), 'Plant')).min.y
    assert.ok(hangs({}) > -.1, kind)
    assert.ok(hangs({ ledge: .1, drop: 0 }) > -.1, kind)
    const low = hangs({ ledge: .1, drop: .6 })
    assert.ok(low < -.4 && low > -.75, `${kind} hangs to ${low}`)
  }
})

test('nothing grows through the table, with or without a saucer', () => {
  for (const kind of species) for (const detail of details) for (const base of ['saucer', 'none']) for (const options of [{}, { size: 1.6, pot: .08, seed: 4000 }, { size: 1.6, seed: 7 }]) {
    const { root } = houseplant({ species: kind, detail, base, ...options })
    assert.ok(Math.abs(box(root).min.y) < 1e-6, `${kind} ${detail} ${base}: ${box(root).min.y}`)
  }
  for (const kind of trailing) assert.ok(Math.abs(box(part(houseplant({ species: kind, ledge: .1, base: 'none' }), 'Pot')).min.y) < 1e-6)
})

test('no colour passes what a GLB can hold', () => {
  for (const kind of species) for (const flower of blooming.includes(kind) ? ['natural', 'red', 'pink', 'coral', 'white', 'purple', 'magenta'] : ['natural']) for (const detail of details) {
    for (const { geometry: g, name } of houseplant({ species: kind, flower, detail }).root.children) if (g.attributes.color) assert.ok(g.attributes.color.array.every(x => x >= 0 && x <= 1), `${kind} ${flower} ${detail} ${name}`)
  }
})

test('the same options give the same plant, and another seed another one', () => {
  for (const kind of species) {
    const at = seed => part(houseplant({ species: kind, detail: 'light', seed }), 'Plant').geometry.attributes.position.array
    assert.deepEqual(at(3), at(3))
    assert.notDeepEqual(at(3), at(4), kind)
  }
})

test('pots are as wide as asked in every finish, and flowers can be left out', () => {
  for (const finish of potFinishes) for (const pot of [.1, .3]) {
    const { min, max } = box(part(houseplant({ finish, pot, base: 'none', detail: 'light' }), 'Pot'))
    assert.ok(Math.abs(max.x - min.x - pot) < .01 * pot, finish)
  }
  for (const kind of blooming) assert.ok(!part(houseplant({ species: kind, flower: 'none', detail: 'light' }), 'Flowers'))
  const petal = flower => part(houseplant({ flower, detail: 'light' }), 'Flowers').geometry.attributes.color.array
  assert.notDeepEqual(petal('white'), petal('red'))
  assert.deepEqual(petal('natural'), petal('red'))
})

test('wrong options are refused', () => {
  for (const bad of [{ species: 'rose' }, { species: 'fern', flower: 'red' }, { flower: 'green' }, { size: 1.7 }, { pot: .75 }, { wall: .05 }, { ledge: .05 }, { drop: 2 }, { finish: 'glass' }, { base: true }, { seed: 1.5 }, { detail: 'far' }, { colour: 1 }]) assert.throws(() => houseplant(bad), RangeError, JSON.stringify(bad))
  assert.ok(houseplant({ pot: null, wall: null, ledge: null, detail: 'light' }))
})

test('a draught moves the leaves and stops', () => {
  const made = houseplant({ detail: 'light' }), [draught] = animations('houseplant', {}, made)
  made.sway(2, 1)
  assert.equal(made.wind.strength.value, 1)
  assert.match(draught.name, /Draught/)
})

test('an agave is armed, a banana leaf is torn and a yucca stands on bare canes', () => {
  const plant = (species, detail = 'full') => part(houseplant({ species, detail }), 'Plant').geometry
  const reds = g => { const c = g.attributes.color.array; let n = 0; for (let i = 0; i < c.length; i += 3) if (c[i] < .06 && c[i] > c[i + 1] * 2) n++; return n }
  // Teeth and spines are horn brown, and the light plant keeps its spines.
  assert.ok(reds(plant('agave')) > 27 * 30 * 4 && reds(plant('agave', 'light')) > 19 * 4)
  // A tear opens the edge of the sheet: more of its edges belong to one triangle only than round a whole leaf.
  const open = g => { const seen = new Map(), { array: i } = g.index; for (let k = 0; k < i.length; k += 3) for (const [a, b] of [[i[k], i[k + 1]], [i[k + 1], i[k + 2]], [i[k + 2], i[k]]]) { const key = Math.min(a, b) + '/' + Math.max(a, b); seen.set(key, (seen.get(key) ?? 0) + 1) } return [...seen.values()].filter(n => n === 1).length }
  assert.ok(open(plant('banana')) > 8 * 2 * (2 * 34 + 10) * 1.1)
  // Between the soil and the lowest head there is only bark near the axis.
  const p = plant('yucca').attributes.position, low = Array.from({ length: p.count }, (_, i) => [Math.hypot(p.getX(i), p.getZ(i)), p.getY(i)]).filter(([, y]) => y > .01 && y < .05)
  assert.ok(low.length > 50 && low.filter(([r]) => r < .08).length > low.length * .9)
})
