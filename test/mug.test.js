import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mug } from '../src/mug.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const espresso = { height: .06, radius: .031, taper: .004, wall: .003, handle: .015, tube: .005, attachment: .033 }
function points(root, name) {
  const { position } = root.getObjectByName(name).geometry.attributes
  return Array.from({ length: position.count }, (_, i) => {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    return { x, y, z, r: Math.hypot(x, z) }
  })
}
// Radius of the straight wall at a height, from the two vertices that bound it.
function wallOf(root, name) {
  const all = points(root, name).filter(p => Math.abs(p.z) < 1e-9 && p.x > 0).sort((a, b) => a.y - b.y)
  let [low, high] = [all[0], all[1]]
  for (let i = 1; i < all.length; i++) if (all[i].y - all[i - 1].y > high.y - low.y) [low, high] = [all[i - 1], all[i]]
  const slope = (high.r - low.r) / (high.y - low.y)
  return { at: y => low.r + slope * (y - low.y), slope }
}

test('default mug keeps the documented silhouette', () => {
  const { root } = mug(), { min, max } = new Box3().setFromObject(root, true)
  near(min.y, 0)
  near(max.y, .09)
  near(max.x, .075)
  near(min.x, -.04)
  near(max.z, .04)
  near(wallOf(root, 'Body').at(0), .0368)
  near(Math.min(...points(root, 'Cavity').map(p => p.y)), .004)
  const handle = points(root, 'Handle'), tip = handle.reduce((a, b) => a.x > b.x ? a : b)
  near(tip.y, .0495)
})

for (const [name, options] of [['default', {}], ['espresso', espresso]]) {
  test(name + ' mug joins the handle inside the wall and leaves room for fingers', () => {
    const { wall = .004, handle = .026, tube = .007, attachment = .0495 } = options
    const { root } = mug(options), outer = wallOf(root, 'Body'), inner = wallOf(root, 'Cavity')
    near((outer.at(.03) - inner.at(.03)) / Math.hypot(1, outer.slope), wall)
    const all = points(root, 'Handle'), ring = 25
    for (const p of all) assert.ok(p.r > inner.at(p.y) + wall * .3, 'handle in the cavity')
    for (const p of [...all.slice(0, ring), ...all.slice(-ring)]) assert.ok(p.r < outer.at(p.y) - wall * .3, 'open joint')
    const inside = Math.min(...all.filter(p => Math.abs(p.y - attachment) < .001).map(p => p.x))
    assert.ok(inside - outer.at(attachment) > (handle - tube) * .9)
  })
  test(name + ' mug is closed at the rim and base', () => {
    const { root } = mug(options), rim = options.height ?? .09
    const row = (part, y) => points(root, part).filter(p => Math.abs(p.y - y) < 1e-7)
    const same = (a, b) => {
      assert.ok(a.length > 90)
      for (const p of a) assert.ok(b.some(q => Math.hypot(p.x - q.x, p.z - q.z) < 1e-7))
    }
    same(row('Body', rim), row('Cavity', rim))
    same(row('Body', 0), row('Base', 0))
    for (const part of ['Base', 'Cavity']) assert.ok(points(root, part).some(p => p.r === 0), part + ' reaches the axis')
  })
}

test('exterior and interior take separate finishes and usable UVs', () => {
  const { root } = mug({ glaze: 'celadon' }), part = name => root.getObjectByName(name)
  assert.equal(part('Cavity').material.roughness, .3)
  assert.notEqual(part('Body').material, part('Cavity').material)
  assert.equal(part('Body').material, part('Handle').material)
  assert.notEqual(part('Body').material.color.getHex(), part('Cavity').material.color.getHex())
  const { uv, position } = part('Body').geometry.attributes
  for (let i = 0; i < uv.count; i++) near(uv.getY(i), position.getY(i) / .09)
  near(Math.max(...uv.array.filter((_, i) => i % 2 === 0)), 1)
})

test('mug refuses sizes that are impossible alone or together', () => {
  for (const bad of [{ radius: NaN }, { height: Infinity }, { wall: .03 }, { floor: 0 }, { taper: -.001 }, { segments: 40.5 }, { radius: '0.04' }, { glaze: 'foil' }]) {
    assert.throws(() => mug(bad), RangeError, JSON.stringify(bad))
  }
  assert.throws(() => mug({ height: .08 }), /passes the rim/)
  assert.throws(() => mug({ attachment: .03 }), /passes the base/)
  assert.throws(() => mug({ handle: .014, tube: .0095 }), RangeError)
  assert.throws(() => mug({ handle: .014, tube: .009 }), { message: /opening is too small/ })
})

test('saved mug reloads at its exact size with both materials', async () => {
  const bytes = readFileSync(new URL('../examples/mug.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  const { min, max } = new Box3().setFromObject(scene, true)
  near(max.x, .075)
  near(max.y, .09)
  near(min.y, 0)
  assert.equal(scene.getObjectByName('Body').material.name, 'Exterior creamware')
  assert.equal(scene.getObjectByName('Cavity').material.name, 'Interior creamware')
})
