import test from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, Triangle, Vector3 } from 'three'
import { human } from '../src/people.js'
import { bottle } from '../src/bottle.js'
import { glass } from '../src/objects.js'
import { GLASS_SHAPES, outerRadius } from '../src/glass.ts'

const m = .001, digits = ['Thumb', 'Index', 'Middle', 'Ring', 'Little']
function heldBy(name) {
  const s = GLASS_SHAPES[name]
  return { radius: y => outerRadius(s, y/m)*m, to: s.outer.at(-1)[1]*m, at: s.hold.at*m,
    ...s.hold.part === 'handle' && { handle: { path: s.handle.path.map(p => p.map(v => v*m)), tube: s.handle.tube*m } } }
}

/** How deep (mm) each part of the hand is in the delivered glass, negative for a gap. Measured on the glass itself, not by src/grip.js. */
function depths(root, side, name) {
  const shape = GLASS_SHAPES[name], top = shape.outer.at(-1)[1], outline = [[0, 0]], triangles = []
  for (let y = 0; y <= top; y += .25) outline.push([outerRadius(shape, y), y])
  outline.push([0, top])
  // The flat ends count as well as the wall.
  for (const [r, y] of [outline[1], outline.at(-2)]) for (let x = 0; x < r; x += .5) outline.push([x, y])
  const grip = root.getObjectByName(side + 'Grip'), skin = root.getObjectByName('Skin'), { skinIndex } = skin.geometry.attributes
  const prop = glass({ shape: name }).root, handle = shape.hold.part === 'handle' && prop.getObjectByName('Handle').geometry
  if (handle) for (let i = 0; i < handle.index.count; i += 3) {
    const corners = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(handle.attributes.position, handle.index.getX(i + k)).multiplyScalar(1000))
    if (corners.some(c => c.x > shape.outer.at(-1)[0])) triangles.push(new Triangle(...corners))
  }
  root.updateMatrixWorld(true)
  const into = grip.matrixWorld.clone().invert(), found = {}, near = new Vector3(), normal = new Vector3()
  for (let i = 0; i < skinIndex.count; i++) {
    const part = skin.skeleton.bones[skinIndex.getX(i)].name.match(/^(left|right)(Hand|Thumb|Index|Middle|Ring|Little)/)
    if (part?.[1] !== side) continue
    const q = skin.getVertexPosition(i, new Vector3()).applyMatrix4(skin.matrixWorld).applyMatrix4(into).multiplyScalar(1000)
    q.y += shape.hold.at
    const r = Math.hypot(q.x, q.z), inside = q.y > 0 && q.y < top && r < outerRadius(shape, q.y)
    let deep = (inside ? 1 : -1)*Math.sqrt(Math.min(...outline.map(([a, b]) => (a - r)**2 + (b - q.y)**2)))
    if (handle && Math.abs(q.z) < 12) {
      let least = Infinity, out = 1
      for (const t of triangles) {
        const off = t.closestPointToPoint(q, near).distanceTo(q)
        if (off < least) { least = off; out = t.getNormal(normal).dot(near.clone().sub(q)) > 0 ? 1 : -1 }
      }
      deep = Math.max(deep, out*least)
    }
    found[part[2]] = Math.max(found[part[2]] ?? -Infinity, deep)
  }
  return found
}
const bodies = [{}, { figure: 0, height: 1.5 }, { height: 2.1, muscle: 1 }, { detail: 'low', stand: 'seat' }]

for (const [name, touching] of Object.entries({
  default: digits, tulip: digits, flute: digits, wine: ['Thumb', 'Index', 'Middle', 'Ring'],
  tumbler: digits, nosing: digits, beerMug: digits, irish: ['Index', 'Middle', 'Ring', 'Little']
})) test('every finger meets the ' + name + ' and none goes into it', () => {
  bodies.forEach((body, i) => {
    const side = i % 2 ? 'left' : 'right', { root } = human({ ...body, hold: side, held: heldBy(name), hair: 'none', skeleton: 'humanoid' })
    const deep = depths(root, side, name), label = [name, side, JSON.stringify(body), JSON.stringify(deep)].join(' ')
    assert.ok(new Vector3(0, 1, 0).transformDirection(root.getObjectByName(side + 'Grip').matrixWorld).y > .999, 'upright ' + label)
    for (const part of ['Hand', ...digits]) assert.ok(deep[part] < 1.6, 'goes in: ' + part + ' ' + label)
    // The largest hand spans more than the handle of an Irish coffee glass.
    if (name === 'irish' && i === 2) return
    for (const part of touching) assert.ok(deep[part] > -1.5, 'misses: ' + part + ' ' + label)
  })
})

test('a low glass is held with a level hand, clear of what it stands on and with the thumb under the rim', () => {
  for (const name of ['tumbler', 'nosing', 'shot']) for (const body of bodies.slice(0, 2)) {
    const shape = GLASS_SHAPES[name], { root } = human({ ...body, hold: 'left', held: heldBy(name), hair: 'none', skeleton: 'humanoid' }), skin = root.getObjectByName('Skin'), { skinIndex } = skin.geometry.attributes
    root.updateMatrixWorld(true)
    const into = root.getObjectByName('leftGrip').matrixWorld.clone().invert(), least = { arm: Infinity, hand: Infinity }, label = name + ' ' + JSON.stringify(body)
    for (let i = 0; i < skinIndex.count; i++) {
      const [, part] = skin.skeleton.bones[skinIndex.getX(i)].name.match(/^left(LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/) ?? []
      if (part) least[part === 'LowerArm' ? 'arm' : 'hand'] = Math.min(least[part === 'LowerArm' ? 'arm' : 'hand'], skin.getVertexPosition(i, new Vector3()).applyMatrix4(skin.matrixWorld).applyMatrix4(into).y*1000 + shape.hold.at)
    }
    assert.ok(least.arm > -.5, 'forearm in the table: ' + least.arm + ' ' + label)
    // A shot glass is shorter than a hand is wide.
    if (name !== 'shot') assert.ok(least.hand > 0, 'hand in the table: ' + least.hand + ' ' + label)
    assert.ok(depths(root, 'left', name).Thumb > -1.5, 'misses: Thumb ' + label)
  }
})

test('both hands mirror each other, and a statue holds like a rig', () => {
  const held = heldBy('beerMug'), look = { hair: 'none', held }
  const { root } = human({ ...look, hold: 'both', skeleton: 'humanoid' }), still = human({ ...look, hold: 'both' }).root
  root.updateMatrixWorld(true)
  const [left, right] = ['left', 'right'].map(side => root.getObjectByName(side + 'Grip').getWorldPosition(new Vector3()))
  assert.ok(Math.abs(left.x + right.x) < .004 && left.distanceTo(right) > 2*held.radius(held.at), 'room for two')
  for (const side of ['left', 'right']) assert.ok(still.getObjectByName(side + 'Grip').getWorldPosition(new Vector3()).distanceTo(root.getObjectByName(side + 'Grip').getWorldPosition(new Vector3())) < 1e-5)
})

test('a seated guest holds a stem, and what cannot be held is refused', () => {
  const { root } = human({ hold: 'left', held: heldBy('wine'), stand: 'seat', hair: 'none', skeleton: 'humanoid' })
  const deep = depths(root, 'left', 'wine')
  for (const part of digits) assert.ok(deep[part] < 1.6, part + ' ' + deep[part])
  const good = heldBy('wine')
  for (const bad of [{ held: {} }, { held: { ...good, at: 1 } }, { held: { ...good, to: 0 } }, { held: { ...good, radius: () => NaN } }, { held: { ...good, handle: { path: [], tube: .004 } } }]) {
    assert.throws(() => human({ hold: 'right', ...bad }), RangeError)
  }
  for (const hold of ['none', 'right-mug']) assert.throws(() => human({ hold, held: good }), RangeError)
})

test('the fingers close against the real facets of the whisky bottle at each detail', () => {
  for (const profile of [{ shape: 'triangular', radius: .04428 }, { shape: 'square', height: .261, radius: .038, depth: .054 }]) for (const detail of ['high', 'low', 'shelf']) {
    const { held, root: prop } = bottle({ ...profile, detail })
    const { root } = human({ hold: 'right', held, hair: 'none', skeleton: 'humanoid', detail: 'low' })
    const skin = root.getObjectByName('Skin'), { skinIndex } = skin.geometry.attributes
    root.updateMatrixWorld(true)
    prop.updateMatrixWorld(true)
    const into = root.getObjectByName('rightGrip').matrixWorld.clone().invert(), found = {}
    const body = [prop.getObjectByName('Glass'), prop.getObjectByName('Label')]
    for (let i = 0; i < skinIndex.count; i++) {
      const part = skin.skeleton.bones[skinIndex.getX(i)].name.match(/^right(Hand|Thumb|Index|Middle|Ring|Little)/)
      if (!part) continue
      const q = skin.getVertexPosition(i, new Vector3()).applyMatrix4(skin.matrixWorld).applyMatrix4(into)
      q.y += held.at
      const r = Math.hypot(q.x, q.z)
      if (r > .065) continue
      const way = new Vector3(q.x, 0, q.z).normalize()
      const [hit] = new Raycaster(way.clone().multiplyScalar(.2).setY(q.y), way.negate()).intersectObjects(body)
      if (hit) found[part[1]] = Math.max(found[part[1]] ?? -Infinity, .2 - hit.distance - r)
    }
    for (const part of ['Hand', ...digits]) assert.ok(found[part] < .0016, detail + ' ' + part)
    for (const part of digits) assert.ok(found[part] > -.0015, detail + ' ' + part)
  }
})
