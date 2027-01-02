import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, PerspectiveCamera } from 'three'
import { fallenLeaves, leafField, leafKinds, leafPicture, leafShape, leafSquare } from '../src/fallen-leaves.js'

const names = Object.keys(leafKinds), box = o => new Box3().setFromObject(o, true)
const camera = (x = 0, z = 0, down = .5) => { const c = new PerspectiveCamera(70, 1.6, .1, 100); c.position.set(x, 1.65, z); c.rotation.x = -down; return c }

test('leaves of every kind lie on the ground inside their patch, at every level', () => {
  for (const species of [...names, 'mixed']) for (const [detail, most] of [['full', 56], ['light', 30], ['far', 2]]) {
    const { root, leaves: { geometry: g }, places } = fallenLeaves({ species, size: .8, detail }), { min, max } = box(root), what = `${species} ${detail}`
    assert.ok(g.index.count/3/places.length <= most, what + ' triangles')
    assert.ok(min.y >= 0 && min.y < .006 && max.y > .003 && max.y < .09, `${what} ${min.y} ${max.y}`)
    assert.ok(Math.max(-min.x, -min.z, max.x, max.z) < .4 + .15, what + ' width')
    for (const [name, a] of Object.entries(g.attributes)) assert.ok(a.array.every(Number.isFinite), `${what} ${name}`)
    for (const name of ['color', 'uv']) assert.ok(g.attributes[name].array.every(v => v >= 0 && v <= 1.0001), `${what} ${name}`)
    assert.ok(g.index.array.every(i => i < g.attributes.position.count))
  }
})

test('a level covers as much ground as the one before', () => {
  for (const species of names) {
    const area = detail => { const { geometry: { index, attributes: { position: p } } } = fallenLeaves({ species, size: .5, density: .2, detail }).leaves; let sum = 0; for (let i = 0; i < index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => index.getX(i + k)); sum += Math.abs((p.getX(b) - p.getX(a))*(p.getZ(c) - p.getZ(a)) - (p.getZ(b) - p.getZ(a))*(p.getX(c) - p.getX(a)))/2 } return sum }
    const [full, light, far] = ['full', 'light', 'far'].map(area)
    for (const a of [light, far]) assert.ok(a/full > .7 && a/full < 1.35, `${species} ${full} ${light} ${far}`)
  }
})

test('leaves turn brown with age, and a seed repeats them', () => {
  const bright = age => { const c = fallenLeaves({ age, detail: 'far' }).leaves.geometry.attributes.color.array; return c.reduce((a, b) => a + b)/c.length }
  assert.ok(bright(0) > 1.4*bright(1))
  const at = seed => fallenLeaves({ seed, detail: 'light' }).leaves.geometry.attributes.position.array
  assert.deepEqual(at(3), at(3)); assert.notDeepEqual(at(3), at(4))
  for (const bad of [{ species: 'rose' }, { species: {} }, { species: { oak: -1 } }, { age: 2 }, { density: 0 }, { size: 9 }, { seed: .5 }, { detail: 'low' }, { colour: 'red' }]) assert.throws(() => fallenLeaves(bad), RangeError)
})

test('a field keeps its limit and its places, and leaves nothing where none lie', () => {
  const field = leafField({ where: x => x < 0 ? 0 : 1, ground: (x, z) => .1*x, triangles: 9000, density: 2 }), c = camera(1, 0)
  field.update(c)
  const seen = () => field.root.children.flatMap(mesh => Array.from({ length: mesh.count }, (_, i) => Array.from(mesh.instanceMatrix.array.slice(16*i, 16*i + 16))))
  const first = seen()
  assert.ok(field.cost().triangles > 5000 && field.cost().triangles <= 9000 && field.cost().draws <= 3, JSON.stringify(field.cost()))
  assert.ok(first.every(m => m[12] > -.15 && Math.abs(m[13] - .1*m[12]) < .08), 'on the slope, and only where they lie')
  c.position.x = 30; field.update(c); assert.notDeepEqual(seen(), first)
  c.position.x = 1; field.update(c); assert.deepEqual(seen(), first, 'the same when it comes back')
  c.position.x = -40; field.update(c); assert.deepEqual(field.cost(), { triangles: 0, draws: 0 })
  for (const bad of [{ near: 9 }, { far: 99 }, { triangles: 10 }, { age: 3 }, { size: 1 }]) assert.throws(() => leafField(bad), RangeError)
  field.dispose()
})

test('a field can be laid over several pictures', () => {
  const whole = leafField({}), slow = leafField({ lay: 100 }), c = camera()
  whole.update(c); slow.update(c)
  assert.ok(slow.cost().triangles < whole.cost().triangles)
  for (let k = 0; k < 8; k++) slow.update(c)
  assert.deepEqual(slow.cost(), whole.cost())
  assert.throws(() => leafField({ lay: 0 }), RangeError)
})

test('a square gives another engine the same leaves', () => {
  const leaves = leafSquare({ size: 2, seed: 3 }), smooth = x => { const t = Math.min(1, Math.max(0, (x - .15)/.7)); return t*t*(3 - 2*t) }
  assert.ok(leaves.length > 150 && leaves.length <= 360, leaves.length)
  assert.deepEqual(leafSquare({ size: 2, seed: 3 }), leaves)
  for (const l of leaves) {
    assert.ok(l.x >= 0 && l.x < 2 && l.z >= 0 && l.z < 2 && l.cover >= 0 && l.cover < 1)
    const t = smooth(1.3*.4 - .15 + .6*(l.late - .5))
    l.colour.forEach((v, i) => assert.ok(Math.abs(v - (l.fresh[i] + (l.old[i] - l.fresh[i])*t)) < 1e-9))
    const g = leafShape(l.kind, l.variant, 'light').applyMatrix4(l.matrix); g.computeBoundingBox()
    assert.ok(g.boundingBox.min.y > -.02 && g.boundingBox.max.y < .09)
  }
  assert.equal(leafPicture().image.width, 512)
  assert.throws(() => leafSquare({ size: 9 }), RangeError); assert.throws(() => leafSquare({ length: 1 }), RangeError)
})

test('a field gets older without moving a leaf', () => {
  const field = leafField({ age: 0 }), c = camera()
  field.update(c)
  const mesh = field.root.children[1], copy = a => a.array.slice(0, a.itemSize*mesh.count), at = copy(mesh.instanceMatrix), colour = copy(mesh.instanceColor)
  field.refresh({ age: 1 }); field.update(c)
  assert.deepEqual(copy(mesh.instanceMatrix), at); assert.notDeepEqual(copy(mesh.instanceColor), colour)
})
