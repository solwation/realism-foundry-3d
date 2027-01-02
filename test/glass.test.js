import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLASS_SHAPES, fillHeight, glassHandle, glassProfile, innerRadius, outerRadius, pourGlassFor, pourProfiles, rimOf, smoothOutline, vesselGeometry, vesselSegments } from '../src/glass.ts'
import { handleGeometry } from '../src/handle.ts'
import { mug, mugInside } from '../src/mug.js'
import { glass, shadeGlass } from '../src/objects.js'
import { pixelRows } from '../ci/pixels.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const { irish, beerMug } = GLASS_SHAPES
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

const wholeHash = ({ attributes, index }) => hash([...attributes.position.array, ...attributes.normal.array, ...attributes.uv.array, ...index.array])
// The two glasses still carry the shared handle as it is.
test('the shared handle is unchanged by the mug’s own', () => {
  for (const [shape, expected] of [[irish, '85d4da6d75f4deb3'], [beerMug, '064b66c45e6bf210']]) assert.equal(wholeHash(handleGeometry(glassHandle(shape, 64))), expected)
})

// Recorded as issue 207 shaped it: a strap pulled wide at the grip.
test('the mug handle is unchanged, meets the wall and stays out of the cavity', () => {
  const round = { height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 }
  for (const [options, expected] of [[{}, 'ac9348feb19babb4'], [round, '2dc26ef2ddcc26b8'], [{ ...round, bowl: .5 }, 'f9f8ca59e0aebd01']]) {
    const { geometry } = mug(options).root.getObjectByName('Handle'), all = points(geometry)
    assert.equal(wholeHash(geometry), expected)
    const { radius = .04, handle = .026, tube = .007, attachment = .0495, wall = .004 } = options
    const over = p => Math.hypot(p.x, p.z) - mugInside(p.y, options)
    for (const p of all) assert.ok(over(p) > .3 * wall, `in the cavity at ${p.y}`)
    // The rings at both ends lie hidden in the wall.
    for (const p of [all[0], all.at(-1)]) assert.ok(over(p) < wall, 'open joint')
    // And the fingers have their room.
    const inner = Math.min(...all.filter(p => Math.abs(p.y - attachment) < 1e-6).map(p => p.x))
    near(inner, radius + .002 + handle - tube)
  }
})

for (const [name, shape] of Object.entries({ irish, beerMug })) for (const segments of [12, 16, 30, 64, 97, 256]) test(`the ${name} handle joins the glass and stays out of the cavity at ${segments} segments`, () => {
  const spec = glassHandle(shape, segments), { around, body, tube, fillet, path } = spec, all = points(handleGeometry(spec)), ring = around + 1
  const wall = p => body.across(body.at(p.y), p.z, p.y)
  // The visible surface starts on the flat sides of the vessel, and a hidden ring lies in the wall behind it.
  for (const [hidden, edge] of [[all.slice(0, ring), all.slice(ring, 2 * ring)], [all.slice(-ring), all.slice(-2 * ring, -ring)]]) {
    for (const p of edge) near(p.x, wall(p), .03)
    for (const p of hidden) assert.ok(p.x < wall(p) - .5, 'open joint')
  }
  for (const p of all) assert.ok(Math.hypot(p.x, p.z) > innerRadius(shape, p.y) + .4, `in the cavity at ${p.y}`)
  // Between the joints it leaves room for the fingers and clears the foot and the rim.
  const free = all.slice((spec.steps + 3) * ring, -(spec.steps + 3) * ring)
  for (const p of free) assert.ok(p.x > wall(p) + 1.5, 'touches the bowl at ' + p.y)
  const middle = all.filter(p => p.y > shape.hold.at - 10 && p.y < shape.hold.at + 10)
  assert.ok(Math.min(...middle.map(p => p.x)) - outerRadius(shape, shape.hold.at) > 25)
  const heights = path.map(([, y]) => y), reach = tube + fillet
  assert.ok(Math.min(...all.map(p => p.y)) > Math.min(...heights) - reach - 5 && Math.min(...all.map(p => p.y)) > 9)
  assert.ok(Math.max(...all.map(p => p.y)) < Math.min(rimOf(shape), Math.max(...heights) + reach + 5))
})

for (const [name, shape] of Object.entries({ irish, beerMug })) test(`the ${name} handle bends evenly and points outward`, () => {
  const spec = glassHandle(shape), geometry = handleGeometry(spec), all = points(geometry), ring = spec.around + 1, middles = []
  const { normal } = geometry.attributes
  for (let i = spec.steps + 3; i <= spec.steps + 3 + spec.bends; i++) {
    const row = all.slice(i * ring, (i + 1) * ring - 1), mean = key => row.reduce((sum, p) => sum + p[key], 0) / row.length
    const m = { x: mean('x'), y: mean('y'), z: mean('z') }
    middles.push(m)
    near(m.z, 0, 1e-4)
    row.forEach((p, j) => {
      near(Math.hypot(p.x - m.x, p.y - m.y, p.z), shape.handle.tube, 1e-3)
      const k = i * ring + j
      near((p.x - m.x) * normal.getX(k) + (p.y - m.y) * normal.getY(k) + p.z * normal.getZ(k), shape.handle.tube, 1e-3)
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

test('the saved glass reloads with both parts', async () => {
  const bytes = readFileSync(new URL('../examples/irish.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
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

/** The largest bend, in degrees, between neighbouring stretches of a line above `from`. */
function sharpestBend(line, from) {
  let worst = 0
  for (let i = 1; i < line.length - 1; i++) {
    if (line[i][1] <= from) continue
    const [a, b] = [i, i + 1].map(j => Math.atan2(line[j][1] - line[j - 1][1], line[j][0] - line[j - 1][0]))
    worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * 180 / Math.PI)
  }
  return worst
}
const cavity = shape => glassProfile(shape).slice(smoothOutline(shape).length + 4)

// UntappdBolaget's own rule for a glass that looks round.
for (const [name, shape] of Object.entries(GLASS_SHAPES)) test(`the ${name} glass is round, closed and within its budget`, () => {
  const outline = smoothOutline(shape), rim = rimOf(shape), radii = line => line.map(([r]) => r)
  for (const [r, y] of shape.outer) assert.ok(outline.some(([a, b]) => Math.abs(a - r) < 1e-9 && Math.abs(b - y) < 1e-9), `misses ${r},${y}`)
  assert.equal(outline.at(-1)[1], rim)
  outline.slice(1).forEach(([, y], i) => assert.ok(y >= outline[i][1]))
  assert.ok(outline.length > shape.outer.length)
  assert.ok(sharpestBend(outline, shape.floor) < 6, 'a corner outside')
  assert.ok(sharpestBend(cavity(shape).filter(([, y]) => y > shape.floor).reverse(), shape.floor) < 6, 'a corner inside')
  // A stem is never thinner than its own points.
  assert.ok(Math.min(...radii(outline)) >= Math.min(...radii(shape.outer)) - .5)
  assert.deepEqual(cavity(shape).at(-1), [0, shape.floor])
  // The glass and its drink, drawn with 96 segments.
  const { liquid, cap } = pourProfiles(shape, rim - 25, rim - 4)
  assert.ok([glassProfile(shape), liquid, cap].reduce((sum, line) => sum + line.length - 1, 0) * 96 * 2 < 30000)
})

test('every glass says where a hand holds it', () => {
  for (const [name, shape] of Object.entries(GLASS_SHAPES)) {
    const { part, at, from, to } = shape.hold
    assert.ok(from > 0 && from < at && at < to && to < rimOf(shape), name)
    assert.equal(part === 'handle', Boolean(shape.handle), name)
    for (let y = from; y <= to; y++) {
      if (part === 'stem') assert.ok(outerRadius(shape, y) < 8, `${name} is no stem at ${y}`)
      if (part === 'wall') assert.ok(outerRadius(shape, y) > 18, name)
    }
    if (part === 'bowl') assert.ok(outerRadius(shape, at) > 25, name)
  }
  const { wine, whiteWine, coupe } = GLASS_SHAPES
  assert.deepEqual(wine.hold, whiteWine.hold)
  assert.deepEqual(wine.hold, coupe.hold)
})

// Outside [height, radius], inside floor and wall of UntappdBolaget's guest glasses at 764d67ef. The drinks and hands there are made for these.
const bar = {
  tulip: [47, 1.5, [46, 18], [55, 30], [67, 38], [82, 41], [98, 39.5], [114, 35.5], [126, 34], [138, 35.5], [147, 38]],
  beerMug: [11, 4, [5, 41], [120, 41], [130, 41.5]],
  wine: [94, 1, [94, 12], [100, 23], [108, 32], [118, 38.5], [130, 42], [144, 43], [160, 41.5], [178, 38], [196, 34], [209, 31.5]],
  whiteWine: [94, 1, [94, 11], [100, 19.5], [108, 26.5], [118, 31.5], [129, 34], [142, 34.5], [158, 33], [174, 30], [186, 27.5]],
  coupe: [94, 1, [94, 15], [99, 27], [105, 36], [113, 42], [123, 45], [135, 46.5]],
  flute: [84, 1.5, [124, 34], [208, 28], [216, 28]],
  tumbler: [12, 1.8, [3, 38], [96, 41.5]],
  highball: [10, 1.5, [3, 30], [152, 33]],
  nosing: [19, 1.5, [15, 19], [20, 28], [28, 35], [36, 39], [48, 39.5], [59, 38], [73, 33], [91, 26], [105, 23], [115, 24]]
}
test('the bar glasses keep the size that their drinks and hands fit', () => {
  for (const [name, [floor, wall, ...line]] of Object.entries(bar)) {
    const shape = GLASS_SHAPES[name], off = name === 'flute' ? 1.2 : 1
    assert.equal(rimOf(shape), line.at(-1)[0], name)
    assert.ok(floor - shape.floor >= 0 && floor - shape.floor <= 4, name)
    for (const [i, [y1, r1]] of line.slice(1).entries()) {
      const [y0, r0] = line[i]
      for (let y = y0; y <= y1; y += .5) {
        const r = r0 + (r1 - r0) * (y - y0) / (y1 - y0)
        near(outerRadius(shape, y), r, off)
        if (y > shape.floor + shape.round) near(innerRadius(shape, y), r - wall, off)
      }
    }
    assert.ok(shape.full > shape.floor + shape.round && shape.full < rimOf(shape), name)
  }
  const { shot } = GLASS_SHAPES
  near(fillHeight(shot, 40), shot.full, 1)
})

test('the newer glasses have an even wall that never folds or thins', () => {
  for (const name of [...Object.keys(bar), 'shot']) {
    const shape = GLASS_SHAPES[name], outside = smoothOutline(shape), inside = cavity(shape)
    for (const [r, y] of inside) for (let i = 1; i < outside.length; i++) {
      const [a, b] = outside[i - 1], [c, d] = outside[i], t = Math.min(1, Math.max(0, ((r - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1)))
      assert.ok(Math.hypot(r - a - t * (c - a), y - b - t * (d - b)) > .94 * shape.wall, `${name} is thin at ${y}`)
    }
    const closing = inside.filter(([, y]) => y < shape.floor + shape.round)
    closing.slice(1).forEach(([r, y], i) => assert.ok(r <= closing[i][0] && y <= closing[i][1], `${name} folds at ${y}`))
  }
})

for (const segments of [12, 24, 64, 256]) test('the beer mug has flat sides and a round cavity at ' + segments + ' segments', () => {
  const geometry = vesselGeometry(beerMug, segments), all = points(geometry), { normal } = geometry.attributes, columns = vesselSegments(beerMug, segments)
  const rows = all.length / (columns + 1), { count } = beerMug.panels
  assert.ok(columns >= segments && columns >= 4 * count && columns % count === 0)
  assert.equal(vesselSegments(irish, segments), segments)
  let flat = 0
  all.forEach((p, k) => {
    const out = Math.hypot(p.x, p.z), n = [normal.getX(k), normal.getY(k), normal.getZ(k)]
    near(Math.hypot(...n), 1, 1e-5)
    if (p.y > beerMug.panels.from && p.y < beerMug.panels.to && out > innerRadius(beerMug, p.y) + 1) {
      assert.ok(out <= outerRadius(beerMug, p.y) + 1e-4 && out - innerRadius(beerMug, p.y) > 1.9, 'thin wall')
      assert.ok(n[0] * p.x + n[2] * p.z > .9 * out)
      // The side toward the handle is one plane.
      if (p.x > 0 && Math.abs(p.z) < 11 && p.y > 20 && p.y < 106) {
        near(p.x, 39.1, .06)
        assert.ok(n[0] > .999)
        flat++
      }
    } else if (p.y > 25 && p.y < beerMug.panels.to) near(out, innerRadius(beerMug, p.y), 1e-4)
  })
  assert.ok(flat > 2)
  for (let j = 0; j < rows; j++) for (const axis of ['x', 'y', 'z']) near(all[j][axis], all[columns * rows + j][axis], 1e-4)
  // Every triangle faces the way its corners do.
  const { index } = geometry
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(j => all[index.getX(i + j)]), k = index.getX(i)
    const u = [b.x - a.x, b.y - a.y, b.z - a.z], v = [c.x - a.x, c.y - a.y, c.z - a.z]
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...face)
    const sum = [0, 1, 2].reduce((all, j) => all + face[0] * normal.getX(index.getX(i + j)) + face[1] * normal.getY(index.getX(i + j)) + face[2] * normal.getZ(index.getX(i + j)), 0)
    if (size > 1e-3) assert.ok(sum > 0, `inside out at ${a.x},${a.y} ${k}`)
  }
})

test('a light vessel keeps its shape on a fraction of the triangles', () => {
  const size = g => (g.index?.count ?? g.attributes.position.count) / 3
  for (const [name, shape] of Object.entries(GLASS_SHAPES)) for (const single of [false, true]) {
    const light = vesselGeometry(shape, 20, 1, { deviation: .1, single }), full = vesselGeometry(shape, 20)
    assert.ok(size(light) < (single ? .45 : .75) * size(full), `${name}: ${size(light)} of ${size(full)}`)
    near(Math.max(...points(light).map(p => p.y)), rimOf(shape) + 1, .1)
    near(Math.min(...points(light).map(p => p.y)), 0)
    // The first column, on +Z: every row on the curve, and the curve within reach between them.
    if (shape.panels) continue
    const { points: profile } = light.parameters, top = profile.findIndex(p => p.y >= rimOf(shape))
    for (let i = 2; i <= top; i++) for (const t of [.25, .5, .75, 1]) {
      const [a, b] = [profile[i - 1], profile[i]], y = a.y + (b.y - a.y) * t
      if (b.y - a.y > .5) near(a.x + (b.x - a.x) * t, outerRadius(shape, y), .1 * Math.hypot(1, (b.x - a.x) / (b.y - a.y)) + 1e-6)
    }
  }
  for (const [name, shape] of Object.entries(GLASS_SHAPES)) assert.ok(size(vesselGeometry(shape, 14, 1, { deviation: .2, single: true })) < 1000, name)
  assert.equal(vesselSegments(beerMug, 20, true), 20)
})

test('the saved beer mug and coupe reload', async () => {
  for (const [file, shape, parts] of [['beer-mug', 'beerMug', ['Vessel', 'Handle']], ['coupe', 'coupe', ['Vessel']]]) {
    const bytes = readFileSync(new URL(`../examples/${file}.glb`, import.meta.url)), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
    const made = new Box3().setFromObject(glass({ shape }).root, true), saved = new Box3().setFromObject(scene, true)
    near(made.min.distanceTo(saved.min) + made.max.distanceTo(saved.max), 0, 1e-6)
    near(saved.max.y, (rimOf(GLASS_SHAPES[shape]) + 1) / 1000)
    for (const name of parts) assert.equal(scene.getObjectByName(name).material.name, 'glass')
  }
})

test('thickness follows the rolled lip, two walls, foot and solid handle without changing the mesh', () => {
  for (const [shape, profile] of Object.entries(GLASS_SHAPES)) {
    const { root } = glass({ shape }), { material, geometry } = root.getObjectByName('Vessel')
    const plain = vesselGeometry(profile, 64, .001)
    for (const key of ['position', 'normal']) assert.deepEqual(plain.attributes[key].array, geometry.attributes[key].array)
    assert.deepEqual(plain.index.array, geometry.index.array)
    const { width, height, data } = material.thicknessMap.image
    const { points } = geometry.parameters
    assert.deepEqual([width, height], [1, points.length])
    const path = i => data[4*i + 1] / 255 * material.thickness
    const lip = points.findIndex(p => p.y > rimOf(profile) / 1000 + .0009)
    const wall = (profile.wall ?? 2) / 1000
    near(path(lip - 2), 2 * wall, material.thickness / 510 + 1e-7)
    assert.ok(path(lip) > 2 * wall && material.thickness > 4 * wall, shape)
    for (let i = 0; i < height; i++) near(geometry.attributes.uv.getY(i), (i + .5) / height)
    if (profile.handle) {
      const handle = root.getObjectByName('Handle').material
      near(handle.thickness, 2 * profile.handle.tube / 1000)
      assert.equal(handle.thicknessMap, null)
    }
    const light = glass({ shape, segments: 32 }).root
    for (const { material } of light.children) {
      assert.equal(material.thicknessMap, null)
      assert.equal(material.userData.glassWall, undefined)
    }
  }
})

test('the thickness of the base ends at the floor, not further up the wall', () => {
  for (const [shape, profile] of Object.entries(GLASS_SHAPES)) {
    const { material, geometry } = glass({ shape }).root.getObjectByName('Vessel'), { points } = geometry.parameters
    const { data } = material.thicknessMap.image, wall = profile.wall ?? 2
    const top = points.findIndex(p => p.y > rimOf(profile) / 1000 - 1e-7)
    // Thickness runs straight between the rows of the outer wall.
    const path = y => {
      const i = points.findIndex((p, j) => j && j <= top && p.y >= y / 1000), [a, b] = [points[i - 1].y, points[i].y]
      return (data[4*i - 3] + (data[4*i + 1] - data[4*i - 3]) * (y / 1000 - a) / (b - a)) / 255 * material.thickness * 1000
    }
    // From 2.2 walls and down the shader treats the glass as a hollow bowl.
    for (let y = profile.floor + 2.5 * wall + 3; y < rimOf(profile) - 1; y += .5) assert.ok(path(y) < 2.2 * wall, `${shape}: ${path(y)} at ${y}`)
  }
})

test('a stemmed glass stands on a thin, flat foot', () => {
  for (const [shape, profile] of Object.entries(GLASS_SHAPES)) {
    const { material, geometry } = glass({ shape }).root.getObjectByName('Vessel'), { points } = geometry.parameters
    const { data } = material.thicknessMap.image, { normal } = geometry.attributes, flat = []
    points.forEach(({ y }, i) => {
      const at = data[4*i + 1] / 255 * material.thickness * 1000
      if (data[4*i] === 255) return
      // Through the foot and down to the table, and only where the surface faces up.
      assert.ok(normal.getY(i) > .85 && y * 1000 < profile.floor, `${shape} ${y}`)
      if (!data[4*i]) assert.ok(at < 2 * y * 1000 + 3, `${shape}: ${at} at ${y * 1000}`), flat.push(i)
    })
    const stemmed = points.some(({ x, y }) => x && x < .007 && y < profile.floor / 1000)
    if (stemmed) assert.ok(flat.length > 1, shape)
  }
})

test('the beer mug carries its depth in glTF and restores the inside reflection once', async () => {
  const bytes = readFileSync(new URL('../examples/beer-mug.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const { material } = scene.getObjectByName('Vessel')
  const { data, height } = glass({ shape: 'beerMug' }).root.getObjectByName('Vessel').material.thicknessMap.image
  const { rows } = material.thicknessMap.userData
  // One RGB pixel and its PNG filter byte per row.
  for (let i = 0; i < height; i++) assert.equal(rows[4*i + 2], data[4*i + 1])
  near(scene.getObjectByName('Handle').material.thickness, .014)
  const first = material.onBeforeCompile
  shadeGlass(scene)
  assert.notEqual(material.onBeforeCompile, first)
  const version = material.version
  shadeGlass(scene)
  assert.equal(material.version, version)
})
