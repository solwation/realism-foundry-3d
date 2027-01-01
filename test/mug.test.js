import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mug, mugInside } from '../src/mug.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const cappuccino = { height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 }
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

// Radius and height of each row, from the side opposite the handle's seam.
function rows(root, name, segments) {
  return points(root, name).filter((_, i) => i % (segments + 1) === segments / 2)
}
function distance(p, line) {
  return Math.min(...line.slice(1).map((b, i) => {
    const a = line[i], x = b.r - a.r, y = b.y - a.y
    const t = Math.max(0, Math.min(1, ((p.r - a.r) * x + (p.y - a.y) * y) / (x * x + y * y || 1)))
    return Math.hypot(p.r - a.r - t * x, p.y - a.y - t * y)
  }))
}

test('no bowl leaves the saved mug untouched', async () => {
  const bytes = readFileSync(new URL('../examples/mug.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const part of mug({ bowl: 0 }).root.children) {
    const { geometry: saved, material } = scene.getObjectByName(part.name)
    for (const map of [material.map, material.roughnessMap]) {
      assert.equal(map.channel, 1)
      assert.deepEqual([map.userData.width, map.userData.height], [3, 2])
    }
    assert.deepEqual([...part.geometry.index.array], [...saved.index.array])
    for (const [name, { array }] of Object.entries(part.geometry.attributes)) {
      assert.equal(array.length, saved.attributes[name].array.length)
      array.forEach((x, i) => near(x, saved.attributes[name].array[i], 1e-7))
    }
  }
})

const large = { height: .07, radius: .056, bowl: 1, handle: .0185, tube: .006, attachment: .041 }
for (const [name, options] of [['slight', { ...cappuccino, bowl: .05 }], ['half', { ...cappuccino, bowl: .5 }], ['cappuccino', cappuccino],
  ['coarse', { ...cappuccino, segments: 24 }], ['large', large], ['default size', { bowl: 1 }], ['thick', { bowl: 1, wall: .008, floor: .002 }]]) {
  test(name + ' bowl is round, even and closed with a joined handle', () => {
    const { height = .09, radius = .04, wall = .004, floor = .004, taper = .0032, bowl, tube = .007, attachment = .0495, handle = .026, segments = 96 } = options
    const { root } = mug(options), body = rows(root, 'Body', segments), cavity = rows(root, 'Cavity', segments), base = rows(root, 'Base', segments)
    near(body.at(-1).y, height)
    near(Math.max(...body.map(p => p.r)), radius)
    near(body.find(p => p.y > .0014).r, (radius - taper) * (1 - .46 * bowl), .0004)
    // Both surfaces only widen on the way up to the rim, and share its rows and the foot.
    for (const line of [body, cavity.toReversed()]) for (let i = 1; i < line.length && line[i].y < height - wall / 2; i++) {
      assert.ok(line[i].y > line[i - 1].y - 1e-7 && line[i].r > line[i - 1].r - 1e-7, name + ' folds at ' + line[i].y)
    }
    near(cavity[0].r, body.at(-1).r)
    near(base.at(-1).r, body[0].r)
    assert.equal(cavity.at(-1).r, 0)
    near(cavity.at(-1).y, floor)
    // An even wall down to the bottom, which is never thinner than the raised base.
    for (const p of cavity.filter(p => p.y < height - 2 * wall)) {
      const gap = distance(p, [...base, ...body])
      if (p.y > .5 * height) near(gap, wall, wall * .03)
      else assert.ok(gap > Math.min(wall, floor * .75) * .97, `${gap} at ${p.y}`)
    }
    const all = points(root, 'Handle'), ring = 25, inside = y => mugInside(Math.min(height, Math.max(floor, y)), options)
    const outside = y => { const i = body.findIndex(p => p.y > y), a = body[i - 1], b = body[i]; return a.r + (b.r - a.r) * (y - a.y) / (b.y - a.y) }
    for (const p of all) assert.ok(p.r > inside(p.y) + wall * .25, 'handle in the cavity')
    for (const p of [...all.slice(0, ring), ...all.slice(-ring)]) assert.ok(p.r < outside(p.y) && distance(p, body) > wall * .25, 'open joint')
    assert.ok(Math.min(...all.map(p => p.y)) > attachment - handle - tube * 1.4 - 1e-6)
    near(new Box3().setFromObject(root, true).max.x, radius + .002 + handle + tube)
  })
}

test('the cavity bottom of a full bowl has no flat corner', () => {
  const line = rows(mug(cappuccino).root, 'Cavity', 96).filter(p => p.y < .05)
  for (let i = 2; i < line.length; i++) {
    const angle = k => Math.atan2(line[k].y - line[k + 1].y, line[k].r - line[k + 1].r)
    if (i < line.length - 1) assert.ok(Math.abs(angle(i) - angle(i - 1)) < .12, 'corner at ' + line[i].y)
  }
})

test('the inside radius places a drink against the wall', () => {
  for (const options of [{}, espresso, cappuccino, { ...cappuccino, segments: 24 }]) {
    const { height = .09, wall = .004, radius = .04, segments = 96 } = options, { root } = mug(options)
    near(mugInside(height, options), radius - wall / 2)
    for (const p of rows(root, 'Cavity', segments)) if (p.y > .0041) near(mugInside(Math.min(p.y, height), options), p.r)
    assert.ok(mugInside(.004, options) >= 0)
  }
  near(mugInside(.05), wallOf(mug().root, 'Cavity').at(.05))
  for (const y of [.0039, .0601, NaN, '0.05']) assert.throws(() => mugInside(y, cappuccino), /Expected a height from 0.004 to 0.06/)
  assert.throws(() => mugInside(.05, { bowl: 2 }), /Expected bowl/)
})

test('exterior and interior take separate finishes and usable UVs', () => {
  const { root } = mug({ glaze: 'celadon' }), part = name => root.getObjectByName(name)
  assert.equal(part('Cavity').material.roughnessMap.channel, 1)
  assert.notEqual(part('Body').material, part('Cavity').material)
  assert.equal(part('Body').material, part('Handle').material)
  assert.notEqual(part('Body').material.color.getHex(), part('Cavity').material.color.getHex())
  const { uv, position } = part('Body').geometry.attributes
  for (let i = 0; i < uv.count; i++) near(uv.getY(i), position.getY(i) / .09)
  near(Math.max(...uv.array.filter((_, i) => i % 2 === 0)), 1)
})

test('mug refuses sizes that are impossible alone or together', () => {
  for (const bad of [{ radius: NaN }, { height: Infinity }, { wall: .03 }, { floor: 0 }, { taper: -.001 }, { bowl: -.01 }, { bowl: 1.01 }, { bowl: '1' }, { segments: 40.5 }, { radius: '0.04' }, { glaze: 'foil' }]) {
    assert.throws(() => mug(bad), RangeError, JSON.stringify(bad))
  }
  assert.throws(() => mug({ height: .08 }), /passes the rim/)
  assert.throws(() => mug({ attachment: .03 }), /passes the base/)
  // The foot ring of a round cup needs more room than a straight wall.
  mug({ ...cappuccino, bowl: 0, attachment: .025 })
  assert.throws(() => mug({ ...cappuccino, attachment: .025 }), /passes the base/)
  assert.throws(() => mug({ handle: .014, tube: .0095 }), RangeError)
  assert.throws(() => mug({ handle: .014, tube: .009 }), { message: /opening is too small/ })
})

test('saved mug reloads at its exact size with both materials', async () => {
  const bytes = readFileSync(new URL('../examples/mug.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const { min, max } = new Box3().setFromObject(scene, true)
  near(max.x, .075)
  near(max.y, .09)
  near(min.y, 0)
  assert.equal(scene.getObjectByName('Body').material.name, 'Exterior creamware')
  assert.equal(scene.getObjectByName('Cavity').material.name, 'Interior creamware')
})

test('saved cappuccino cup reloads at its exact size', async () => {
  const bytes = readFileSync(new URL('../examples/cappuccino.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const { min, max } = new Box3().setFromObject(scene, true)
  near(max.x, .07)
  near(min.x, -.048)
  near(max.y, .06)
  near(min.y, 0)
})

test('the pulled handle broadens across the grip without moving its inner or outer edge', () => {
  for (const options of [{ segments: 32 }, cappuccino, { handle: .029, tube: .004 }]) {
    const { tube = .007, radius = .04, handle = .026, attachment = .0495 } = options
    const handlePoints = points(mug(options).root, 'Handle')
    const centre = radius + .002 + handle
    const grip = handlePoints.filter(p => Math.abs(p.y - attachment) < 1e-6)
    near(Math.min(...grip.map(p => p.x)), centre - tube)
    near(Math.max(...grip.map(p => p.x)), centre + tube)
    const span = Math.max(...grip.map(p => p.z))
    if (tube > .004) assert.ok(span > tube * 1.12)
    else near(span, tube)
    const neck = handlePoints.filter(p => Math.abs(p.x - radius - .002) < 1e-6 && p.y > attachment)
    assert.ok(neck.length && Math.max(...neck.map(p => p.z)) < span * .9)
  }
})
