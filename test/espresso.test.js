import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, DoubleSide, FrontSide, Raycaster, Vector3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bean, espresso, espressoPoints, grinder, jug, portafilter } from '../src/espresso.js'
import { mug } from '../src/mug.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const box = object => new Box3().setFromObject(object, true)
const espressoCup = { height: .06, radius: .032, bowl: .8, wall: .003, handle: .014, tube: .004, attachment: .036 }

for (const [name, options] of [['default', {}], ['single', { width: .28, groups: 1, style: 'plain' }], ['largest', { width: .9, height: .32 }], ['lowest', { width: .4, height: .21 }]]) {
  test(name + ' machine stands on its feet, with room for a cup under each group', () => {
    const { root, points } = espresso(options), { width = .44, height = .232, groups = 2 } = options, all = box(root)
    near(all.min.y, 0)
    near(box(root.getObjectByName('Housing')).max.y, height)
    assert.ok(all.max.x < width / 2 + .004 && all.min.x > -width / 2 - .004)
    assert.equal(points.groups.length, groups)
    root.updateMatrixWorld(true)
    const holders = points.groups.map((_, i) => root.getObjectByName('Portafilter-' + (i + 1)))
    for (const [i, { handle, cup, spout }] of points.groups.entries()) {
      assert.deepEqual(holders[i].position.toArray(), handle)
      const { root: made } = mug(espressoCup), filled = box(holders[i])
      made.position.set(...cup)
      made.rotation.y = Math.PI / 2
      assert.ok(box(made).max.y < filled.min.y - .003, 'the cup meets the spouts')
      near(filled.min.y, spout[1], .004)
      near(box(root.getObjectByName('Housing')).max.y, height)
    }
    // The grate carries the cup. Nothing of the machine is higher where it stands.
    const p = root.getObjectByName('Housing').geometry.attributes.position
    let grate = 0
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > .04 && p.getY(i) < .06) grate = Math.max(grate, p.getY(i))
    near(grate, points.groups[0].cup[1])
    // Wands hang clear of the portafilters and end where they say.
    for (const [i, at] of points.wands.entries()) {
      const wand = box(root.getObjectByName('Wand-' + (i + 1)))
      near(wand.min.y, at[1], .0015)
      for (const holder of holders) assert.ok(!wand.intersectsBox(box(holder)))
    }
  })
}

test('points need no geometry and equal those of the machine', () => {
  for (const options of [{}, { groups: 1, width: .3 }, { height: .3, width: .7 }]) assert.deepEqual(espresso(options).root.userData.points, JSON.parse(JSON.stringify(espressoPoints(options))))
})
test('a narrow machine has one group', () => assert.equal(espressoPoints({ width: .3 }).groups.length, 1))
test('machine refuses sizes that are impossible alone or together', () => {
  for (const bad of [{ width: .27 }, { width: NaN }, { height: .33 }, { groups: 3 }, { style: 'baroque' }, { segments: 20.5 }, { body: 'foil' }]) assert.throws(() => espresso(bad), RangeError, JSON.stringify(bad))
  assert.throws(() => espresso({ width: .39, groups: 2 }), /Two groups/)
})
test('a portafilter locks under the group and rests in the fork of the grinder', () => {
  const holder = portafilter().root, reach = box(holder)
  near(reach.max.z, .149, .001)
  const { root, points } = espresso(), group = box(root.getObjectByName('Housing'))
  assert.ok(group.max.y > points.groups[0].handle[1])
  for (const height of [.24, .26, .4]) {
    const { root: made, points: { handle, chute } } = grinder({ height })
    near(box(made).max.y, height)
    holder.position.set(...handle)
    holder.updateMatrixWorld(true)
    const bowl = box(holder.getObjectByName('Bowl')), p = made.getObjectByName('Metal').geometry.attributes.position, column = box(made.getObjectByName('Column'))
    // The fork ends just under the bowl's rim, the chute over it, the column behind it.
    let fork = -1, over = 1
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > handle[2] - .01) p.getY(i) < handle[1] ? fork = Math.max(fork, p.getY(i)) : over = Math.min(over, p.getY(i))
    assert.ok(fork < handle[1] - .012 && fork > handle[1] - .03, 'fork at ' + fork)
    near(over, chute[1], .003)
    assert.ok(over > handle[1] + .004)
    assert.ok(bowl.min.z > column.max.z - .002)
  }
})
for (const options of [{}, { height: .11, radius: .04 }, { height: .15, radius: .055 }]) {
  test('milk jug ' + JSON.stringify(options) + ' has a lip, an even wall and a clear cavity', () => {
    const { height = .08, radius = .031 } = options, { root, lip, inside } = jug(options), all = box(root)
    near(all.min.y, 0)
    near(all.max.y, height)
    near(-all.min.x, lip[0], .001)
    assert.ok(all.max.x > radius + .01)
    for (const y of [.01, height / 2, height * .8]) assert.ok(inside(y) > radius * .8 && inside(y) < radius + .001)
    // No part of the body lies inside the milk.
    const p = root.getObjectByName('Body').geometry.attributes.position, at = new Vector3()
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i)
      if (at.y > .004 && at.y < height * .5) assert.ok(Math.hypot(at.x, at.z) > inside(at.y) - 1e-5)
    }
  })
}
// A machine across a room needs none of the bevels of a grate's bars.
test('few segments also make the smallest parts plain, in the same outline', () => {
  const count = root => { let all = 0; root.traverse(part => { if (part.isMesh) all += part.geometry.index.count / 3 }); return all }
  for (const [build, most] of [[espresso, 6000], [grinder, 3500]]) {
    const far = build({ segments: 12 }).root, near = build({ segments: 32 }).root
    assert.ok(count(far) < most && count(far) < count(near) / 2, count(far) + ' triangles')
    const [a, b] = [far, near].map(root => new Box3().setFromObject(root).getSize(new Vector3()))
    assert.ok(a.distanceTo(b) < .004, a.distanceTo(b) + ' m')
  }
})

for (const segments of [12, 23, 24, 32, 96]) test(`the gauge has a glass inside its bezel, clear of the needle, at ${segments} segments`, () => {
  for (const options of [{}, { width: .28, groups: 1 }]) {
    const { root, points: { needle: [x, y] } } = espresso({ ...options, segments })
    root.updateMatrixWorld(true)
    const cover = root.getObjectByName('Gauge-glass'), pane = box(cover), out = new Vector3(0, 0, 1), at = new Vector3()
    // Its edge is held in the metal, under the crest of the bezel.
    const ray = new Raycaster(), hit = (part, px, py) => { ray.set(new Vector3(px, py, 1), new Vector3(0, 0, -1)); return ray.intersectObject(part)[0]?.point.z }
    const trim = root.getObjectByName('Trim')
    let crest = 0
    for (let i = 0, p = trim.geometry.attributes.position; i < p.count; i++) {
      at.fromBufferAttribute(p, i)
      const r = Math.hypot(at.x - x, at.y - y)
      if (r > .02 && r < .0225) crest = Math.max(crest, at.z)
    }
    assert.ok(pane.min.z < crest - .0005, 'the edge stands over the bezel')
    assert.ok(pane.max.x - x < .0205)
    const edge = Array.from({ length: 41 }, (_, i) => pane.min.x + (x - pane.min.x) * i / 400).find(px => hit(cover, px, y + 1e-5))
    assert.ok(hit(trim, edge, y + 1e-5) > hit(cover, edge, y + 1e-5) + .0001, 'a gap at the edge')
    // The needle clears it over the whole scale, and so do the marks and the dial.
    const pointer = root.getObjectByName('Pointer'), clear = part => {
      const p = part.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        at.fromBufferAttribute(p, i).applyMatrix4(part.matrixWorld)
        if (Math.hypot(at.x - x, at.y - y) > .0185) continue
        const z = hit(cover, at.x, at.y)
        assert.ok(z > at.z + .0002, `${part.name} is ${z - at.z} m under the glass`)
      }
    }
    for (let turn = -2.2; turn <= 2.21; turn += .11) {
      root.getObjectByName('Needle').rotation.z = turn
      root.updateMatrixWorld(true)
      clear(pointer)
    }
    for (const name of ['Marks', 'Red marks', 'Dial']) clear(root.getObjectByName(name))
    // It faces out, and the scale is seen through it.
    const n = cover.geometry.attributes.normal
    for (let i = 0; i < n.count; i++) assert.ok(at.fromBufferAttribute(n, i).dot(out) > .9)
    assert.ok(cover.material.transparent && cover.material.opacity < .25 && !cover.material.depthWrite)
  }
})

test('jug and grinder refuse bad sizes', () => {
  assert.throws(() => jug({ radius: .055 }), /too low/)
  assert.throws(() => jug({ height: .16 }), RangeError)
  assert.throws(() => grinder({ height: .23 }), RangeError)
  assert.throws(() => grinder({ hopper: 'foil' }), RangeError)
})
test('saved machine reloads with its moving parts and points', async () => {
  const bytes = readFileSync(new URL('../examples/espresso.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const name of ['Portafilter-1', 'Portafilter-2', 'Paddle-1', 'Paddle-2', 'Wand-1', 'Wand-2', 'Needle', 'Lamp', 'Gauge-glass']) assert.ok(scene.getObjectByName(name), name)
  const { material: glaze } = scene.getObjectByName('Gauge-glass')
  assert.ok(glaze.transparent && !glaze.depthWrite)
  near(glaze.opacity, .16)
  near(scene.getObjectByName('Espresso_machine').userData.points.groups[1].handle[0], .44 * .2273)
})

test('the grinder\'s chute is an open metal pipe seen from below, never see-through', () => {
  for (const segments of [12, 32, 96]) {
    const { root, points: { chute } } = grinder({ segments, height: .26 }), mouth = new Vector3(...chute)
    root.updateMatrixWorld(true)
    let into = 0
    // From below and in front, over and round the mouth: what one sees first faces the eye and is metal wherever the back of it would be.
    for (const from of [[0, .06, .1], [.04, .09, .12], [-.05, .1, .1], [0, .1, .16], [0, .12, .085]]) {
      const eye = new Vector3(...from)
      for (let i = 0; i < 400; i++) {
        const r = .012 * Math.sqrt(i / 400), a = i * 2.39996
        const way = mouth.clone().add(new Vector3(r * Math.cos(a), 0, r * Math.sin(a))).sub(eye).normalize()
        const sides = new Raycaster(eye, way), metal = root.getObjectByName('Metal')
        metal.material.side = DoubleSide
        const [first] = sides.intersectObject(metal)
        metal.material.side = FrontSide
        if (!first) continue
        const [seen] = sides.intersectObject(metal)
        near(first.distance, seen?.distance ?? Infinity, 1e-6)
        if (r < .005 && first.point.distanceTo(mouth) > .012) into++
      }
    }
    // It is a pipe, not a plug: the eye gets into it.
    assert.ok(into > 20, into + ' looks into the bore')
  }
})

for (const options of [{}, { segments: 8 }, { length: .02, roast: 'light', segments: 64 }]) {
  test('coffee bean ' + JSON.stringify(options) + ' lies on its back, closed, with a crease in its flat face', () => {
    const { length = .0105 } = options, { root } = bean(options), { min, max } = box(root), mesh = root.getObjectByName('Bean')
    near(max.x - min.x, length)
    near(min.y, 0, length / 100)
    // Roasted arabica: 8.25 mm wide for 10.95 mm of length, over 2,100 beans (doi 10.1016/j.fochx.2022.100325).
    near((max.z - min.z) / length, .76, .02)
    assert.ok( max.y > .28 * length && max.y < .36 * length)
    const { index, attributes: { position, normal } } = mesh.geometry, at = i => new Vector3().fromBufferAttribute(position, i)
    // Every edge has two faces, and every face looks outward.
    const edges = new Map(), key = i => at(i).toArray().map(n => Math.round(n * 1e8)).join()
    let volume = 0
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map(k => index.getX(i + k)), [a, b, c] = corners.map(at)
      volume += a.dot(b.cross(c)) / 6
      for (let k = 0; k < 3; k++) { const edge = [key(corners[k]), key(corners[(k + 1) % 3])].sort().join('|'); edges.set(edge, (edges.get(edge) ?? 0) + 1) }
    }
    assert.ok([...edges.values()].every(n => n === 2))
    assert.ok(volume > .25 * length ** 3 * .4 && volume < length ** 3 * .2, volume / length ** 3)
    for (let i = 0; i < normal.count; i++) near(new Vector3().fromBufferAttribute(normal, i).length(), 1, 1e-5)
    // The crease: across the middle, its floor is well under the face on both sides.
    root.updateMatrixWorld(true)
    const height = z => new Raycaster(new Vector3(0, 1, z * length), new Vector3(0, -1, 0)).intersectObject(mesh)[0].point.y / length
    const line = Array.from({ length: 61 }, (_, i) => height((i - 30) / 100)), low = Math.min(...line.slice(20, 41))
    assert.ok(Math.max(...line.slice(0, 25)) - low > .05 && Math.max(...line.slice(36)) - low > .05)
  })
}
test('coffee bean refuses bad options', () => {
  assert.throws(() => bean({ length: .03 }), RangeError)
  assert.throws(() => bean({ roast: 'burnt' }), RangeError)
  assert.throws(() => bean({ segments: 8.5 }), RangeError)
})

test('both fork arms touch the basket and leave room for the outlets', () => {
  for (const [height, segments] of [[.24, 12], [.26, 16], [.4, 32]]) {
    const { root, points: { handle } } = grinder({ height, segments })
    const filter = portafilter({ segments }).root
    filter.position.set(...handle)
    filter.updateMatrixWorld(true)
    const metal = root.getObjectByName('Metal'), bowl = filter.getObjectByName('Bowl')
    for (const side of [-1, 1]) {
      const probe = (x, y, direction) => new Raycaster(new Vector3(side * x, handle[1] + y, handle[2]), new Vector3(0, direction, 0))
      const arm = probe(.0158, 0, -1).intersectObject(metal)[0]
      const basket = probe(.0158, -.03, 1).intersectObject(bowl)[0]
      near(arm.point.y, basket.point.y, .00005)
      for (const x of [.0074, .011, .0146]) assert.equal(probe(x, 0, -1).intersectObject(metal).length, 0)
    }
  }
})

test('beans stay behind even the flats of the glass, in the taper and at the top', () => {
  for (const [height, segments, limit] of [[.24, 12, 2996], [.26, 16, 3468], [.4, 24], [.26, 32]]) {
    const { root } = grinder({ segments, height }), beans = root.getObjectByName('Beans')
    const p = beans.geometry.attributes.position
    let atWall = 0, atTop = 0
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) - height + .26, r = Math.hypot(p.getX(i), p.getZ(i))
      const inside = y < .189 ? .0265 + 1.5 * (y - .187) : y < .2125 ? .0295 + (y - .189) * .0176 / .0235 : Math.min(.0476, .0471 + .25 * (y - .2125))
      assert.ok(r < inside * Math.cos(Math.PI / segments) && y < .2375)
      if (y > .214 && y < .226 && r > .043) atWall++
      if (y > .2295 && r > .005) atTop++
    }
    assert.ok(atWall > 10 && atTop > 3)
    if (limit) {
      assert.ok(root.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0) <= limit)
      assert.equal(beans.geometry.attributes.color, undefined)
    }
  }
})

test('brushed housing has level grain and the roast has a pale skin along its crease', () => {
  const { roughnessMap } = espresso().root.getObjectByName('Housing').material
  const lines = roughnessMap.image.data.filter((_, i) => i % 4 === 1)
  assert.ok(new Set(lines).size > 8)
  for (let i = 0; i < lines.length; i++) assert.equal(lines[i], lines[i - i % 128])
  for (const roast of ['light', 'medium', 'dark']) {
    const m = bean({ roast }).root.children[0].material
    // One third of the way round, where the floor of the crease is. It is there along most of the bean, in one piece on a light roast.
    const { data, width, height } = m.map.image, red = (row, column) => data[4 * (row * width + column)]
    const rows = Array.from({ length: height / 2 }, (_, i) => height / 4 + i), face = rows.reduce((sum, row) => sum + red(row, width / 8), 0) / rows.length
    const pale = rows.filter(row => red(row, Math.round(width / 3)) > 1.25 * face).length / rows.length
    assert.ok(roast === 'light' ? pale === 1 : pale > .5 && (roast === 'medium' || pale < 1), roast + ' ' + pale)
    assert.ok(m.roughness >= .7 && m.roughnessMap)
    assert.equal(bean({ roast, segments: 16 }).root.children[0].material.map, null)
  }
})
