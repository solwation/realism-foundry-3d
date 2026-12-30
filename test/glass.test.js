import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLASS_SHAPES, fillHeight, glassHandle, glassProfile, innerRadius, outerRadius, pourGlassFor, pourProfiles, rimOf, smoothOutline } from '../src/glass.ts'
import { handleGeometry } from '../src/handle.ts'
import { mug } from '../src/mug.js'
import { glass } from '../src/objects.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const irish = GLASS_SHAPES.irish
const hash = numbers => createHash('sha256').update(new Uint8Array(Float32Array.from(numbers).buffer)).digest('hex').slice(0, 16)
function points({ attributes: { position } }) {
  return Array.from({ length: position.count }, (_, i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) }))
}

// Recorded from v0.4.0, before the handle. A change here moves every glass that projects already show.
const before = {
  default: 'e4ad30aa0ba0bfad', stout: 'c3d0a78612179618', lager: 'd7ee336e640b473c',
  weizen: '66118b65ea7be11f', ipa: '9f6a3d73ea5a296f', belgian: 'f50858e4317b1aac',
  sour: '1781e628a7d742e6', snifter: '95cb10e681e488f5', taster: 'a5c34f3aee0e3d77'
}
test('the nine older shapes and their pours are unchanged', () => {
  for (const [id, expected] of Object.entries(before)) {
    const shape = GLASS_SHAPES[id], numbers = [glassProfile(shape), smoothOutline(shape)]
    for (const ml of [60, 330, 500]) {
      const { scale, level, top } = pourGlassFor(id, ml, 10), { liquid, cap } = pourProfiles(shape, level, top)
      numbers.push(scale, level, top, liquid, cap)
    }
    for (let y = 0; y < 250; y += .5) numbers.push(innerRadius(shape, y), outerRadius(shape, y))
    assert.equal(hash(numbers.flat(3)), expected, id)
    assert.deepEqual(glass({ shape: id }).root.children.map(part => part.name), ['Vessel'])
  }
})

test('the mug handle is unchanged by the shared joint', () => {
  const round = { height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 }
  for (const [options, expected] of [[{}, '550d3239960ae13a'], [round, 'a7f9aa15c0ef89df'], [{ ...round, bowl: .5 }, 'd15b9a64f22756d7']]) {
    const { attributes, index } = mug(options).root.getObjectByName('Handle').geometry
    assert.equal(hash([...attributes.position.array, ...attributes.normal.array, ...attributes.uv.array, ...index.array]), expected)
  }
})

for (const segments of [12, 16, 30, 64, 97, 256]) test('the handle joins the glass and stays out of the cavity at ' + segments + ' segments', () => {
  const spec = glassHandle(irish, segments), { around, body } = spec, all = points(handleGeometry(spec)), ring = around + 1
  // The visible surface starts on the flat sides of the vessel, and a hidden ring lies in the wall behind it.
  for (const [hidden, edge] of [[all.slice(0, ring), all.slice(ring, 2 * ring)], [all.slice(-ring), all.slice(-2 * ring, -ring)]]) {
    for (const p of edge) near(p.x, body.across(outerRadius(irish, p.y), p.z), 1e-3)
    for (const p of hidden) assert.ok(p.x < body.across(outerRadius(irish, p.y), p.z) - .5, 'open joint')
  }
  for (const p of all) assert.ok(Math.hypot(p.x, p.z) > innerRadius(irish, p.y) + .4, `in the cavity at ${p.y}`)
  // Between the joints it leaves room for the fingers and clears the foot and the rim.
  const free = all.slice((spec.steps + 3) * ring, -(spec.steps + 3) * ring)
  for (const p of free) assert.ok(p.x > body.across(outerRadius(irish, p.y), p.z) + 1.5, 'touches the bowl at ' + p.y)
  const middle = all.filter(p => p.y > 70 && p.y < 90)
  assert.ok(Math.min(...middle.map(p => p.x)) - outerRadius(irish, 90) > 25)
  assert.ok(Math.min(...all.map(p => p.y)) > 20 && Math.max(...all.map(p => p.y)) < 120)
})

test('the handle bends evenly and points outward', () => {
  const spec = glassHandle(irish), geometry = handleGeometry(spec), all = points(geometry), ring = spec.around + 1, middles = []
  const { normal } = geometry.attributes
  for (let i = spec.steps + 3; i <= spec.steps + 3 + spec.bends; i++) {
    const row = all.slice(i * ring, (i + 1) * ring - 1), mean = key => row.reduce((sum, p) => sum + p[key], 0) / row.length
    const m = { x: mean('x'), y: mean('y'), z: mean('z') }
    middles.push(m)
    near(m.z, 0, 1e-4)
    row.forEach((p, j) => {
      near(Math.hypot(p.x - m.x, p.y - m.y, p.z), irish.handle.tube, 1e-3)
      const k = i * ring + j
      near((p.x - m.x) * normal.getX(k) + (p.y - m.y) * normal.getY(k) + p.z * normal.getZ(k), irish.handle.tube, 1e-3)
    })
  }
  const heading = middles.slice(1).map((p, i) => Math.atan2(p.y - middles[i].y, p.x - middles[i].x))
  heading.slice(1).forEach((a, i) => {
    const turned = Math.atan2(Math.sin(a - heading[i]), Math.cos(a - heading[i]))
    assert.ok(turned > -.01 && turned < .16, 'a kink of ' + turned)
  })
})

test('a hot drink glass holds 24 cl in a round, thick-walled cavity', () => {
  const full = fillHeight(irish, 240)
  assert.ok(full > rimOf(irish) - 12 && full < rimOf(irish) - 6, String(full))
  near(innerRadius(irish, 120), outerRadius(irish, 120) - irish.wall)
  near(innerRadius(irish, irish.floor), 0)
  const line = glassProfile(irish), low = line.findIndex((p, i) => i && p[1] < line[i - 1][1])
  const outside = line.slice(0, low), inside = line.slice(low).filter(([, y]) => y < rimOf(irish) - 4)
  assert.deepEqual(line.at(-1), [0, irish.floor])
  inside.slice(1).forEach(([r, y], i) => assert.ok(r <= inside[i][0] && y <= inside[i][1], 'the cavity folds at ' + y))
  for (const [r, y] of inside) for (const [a, b] of outside) assert.ok(Math.hypot(r - a, y - b) > 2, `thin wall at ${y}`)
})

test('coffee and cream meet the wall without passing it', () => {
  const level = fillHeight(irish, 170), top = fillHeight(irish, 205), { liquid, cap } = pourProfiles(irish, level, top)
  assert.ok(level > irish.floor && top > level && top < rimOf(irish))
  assert.equal(liquid.at(-1)[1], level)
  assert.deepEqual(cap[0], liquid.at(-1))
  assert.equal(cap.at(-1)[1], top)
  for (const [r, y] of [...liquid, ...cap]) assert.ok(r <= innerRadius(irish, y), 'through the wall at ' + y)
  for (const [r, y] of liquid.slice(1)) near(r, innerRadius(irish, y) - .1)
})

test('the saved glass reloads with both parts, and only this shape has a handle', async () => {
  const bytes = readFileSync(new URL('../examples/irish.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const root of [scene, glass({ shape: 'irish' }).root]) {
    const { min, max } = new Box3().setFromObject(root, true)
    near(min.y, 0)
    near(max.y, .143)
    near(min.x, -.035, 1e-4)
    near(max.x, .069, 1e-4)
    for (const name of ['Vessel', 'Handle']) assert.equal(root.getObjectByName(name).material.name, 'glass')
  }
  // The handle scales with the glass.
  near(new Box3().setFromObject(glass({ shape: 'irish', height: .286 }).root, true).max.x, .1381, 2e-4)
  assert.throws(() => glassHandle(GLASS_SHAPES.ipa), /no handle/)
  assert.throws(() => glass({ shape: 'toString' }), RangeError)
})
