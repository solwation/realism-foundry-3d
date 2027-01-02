import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { corkscrew, jigger, scoop, shaker, strainer, toolMat } from '../src/objects.js'
import { TEETH, rounded, turnedMetal } from '../src/metalwork.js'

const near = (a, b, off = 1e-6) => assert.ok(Math.abs(a - b) <= off, a + ' vs ' + b)
const meshes = root => { root.updateMatrixWorld(true); return root.getObjectsByProperty('isMesh', true) }
const points = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrixWorld))
const triangles = root => meshes(root).reduce((sum, m) => sum + m.geometry.index.count / 3, 0)
const tools = {
  strainer: [strainer, {}, { detail: 'low' }],
  scoop: [scoop, {}, { detail: 'low' }, { length: .06 }, { length: .18, detail: 'low' }],
  corkscrew: [corkscrew, {}, { detail: 'low' }, { shaft: 'rack', drive: .5 }, { shaft: 'rack', detail: 'low' }],
  jigger: [jigger, {}, { segments: 12 }, { segments: 24 }, { height: .18, segments: 100 }],
  shaker: [shaker, {}, { segments: 12 }, { segments: 24 }, { height: .12, segments: 100 }]
}

test('no tool has a flat triangle or a normal that leaves its surface', () => {
  const [a, b, c, n, m] = Array.from({ length: 5 }, () => new Vector3())
  for (const [kind, [make, ...cases]] of Object.entries(tools)) for (const options of cases) for (const mesh of meshes(make(options).root)) {
    const { index, attributes: { position, normal } } = mesh.geometry, name = kind + JSON.stringify(options) + ' ' + mesh.name
    for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1, 1e-5)
    for (let i = 0; i < index.count; i += 3) {
      const ids = [0, 1, 2].map(k => index.getX(i + k))
      a.fromBufferAttribute(position, ids[0])
      b.fromBufferAttribute(position, ids[1]).sub(a)
      c.fromBufferAttribute(position, ids[2]).sub(a)
      m.crossVectors(b, c)
      assert.ok(m.length() > 1e-13, name + ' has a flat triangle')
      m.normalize()
      for (const id of ids) assert.ok(m.dot(n.fromBufferAttribute(normal, id)) > .18, name + ' is lit from the wrong side at ' + a.toArray())
    }
  }
})

test('the tools keep their sizes', () => {
  // [min, max] in millimetres, as before the parts were rebuilt. The strainer's ears end where its round plate did.
  const sizes = [
    [strainer, {}, [-43.7, 0, -44.5], [91, 7.5, 44.5]], [strainer, { detail: 'low' }, [-43.7, 0, -44.5], [91, 7.4, 44.5]],
    [corkscrew, {}, [-34.7, 0, -18.5], [34.7, 165, 18.5]],
    [jigger, {}, [-20.5, 0, -20.5], [20.5, 108, 20.5]], [jigger, { segments: 24 }, [-20.5, 0, -20.5], [20.5, 108, 20.5]],
    [shaker, {}, [-44.8, 0, -44.8], [44.8, 216.5, 44.8]], [shaker, { segments: 24 }, [-44.8, 0, -44.8], [44.8, 216.5, 44.8]],
    [scoop, {}, [-28, 0, -114], [28, null, 114]]
  ]
  for (const [make, options, min, max] of sizes) {
    const box = new Box3().setFromObject(make(options).root, true)
    for (const [k, axis] of ['x', 'y', 'z'].entries()) {
      near(box.min[axis] * 1000, min[k], .25)
      if (max[k] !== null) near(box.max[axis] * 1000, max[k], .25)
    }
  }
  near(strainer().seat, .0047, 1e-4)
  near(new Box3().setFromObject(corkscrew({ shaft: 'rack' }).root, true).max.y, .217)
})

for (const detail of ['low', 'high']) {
  test('the spring shows round the strainer, whose ears reach over the rim, at ' + detail + ' detail', () => {
    const [plate, , spring] = meshes(strainer({ detail }).root), step = Math.PI / 90, far = new Map()
    const radius = v => Math.hypot(v.x, v.z), around = v => Math.round(Math.atan2(v.z, v.x) / step)
    const { index } = plate.geometry, all = points(plate)
    for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
      const [p, q] = [all[index.getX(i + k)], all[index.getX(i + (k + 1) % 3)]]
      for (let s = 0; s <= 10; s++) {
        const v = p.clone().lerp(q, s / 10), a = around(v)
        far.set(a, Math.max(far.get(a) ?? 0, radius(v)))
      }
    }
    // Count the runs of angles where the plate would rest on a 40 mm rim.
    const resting = Array.from({ length: 180 }, (_, i) => (far.get(i - 89) ?? far.get(i - 90)) > .042)
    assert.equal(resting.filter((on, i) => on && !resting.at(i - 1)).length, 5)
    const wound = points(spring).filter(v => far.get(around(v)) < .037 && radius(v) > .038)
    assert.ok(wound.length > points(spring).length / 12, 'the coil stands out past the disc')
    // Long triangles across the dome smear the light over it.
    if (detail === 'high') for (let i = 0; i < index.count; i += 3) {
      const t = [0, 1, 2].map(k => all[index.getX(i + k)])
      if (t.every(v => radius(v) < .031)) assert.ok(Math.max(...t.map((v, k) => v.distanceTo(t[(k + 1) % 3]))) < .006)
    }
  })
}

test('the low-detail spring is wound close, with no gap that shows round the plate', () => {
  const { root } = strainer({ detail: 'low' }), ray = new Raycaster(), spring = root.getObjectByName('Spring')
  root.updateMatrixWorld(true)
  // All the way round, apart from the opening for the spoon on the -X side.
  for (let degrees = -168; degrees <= 168; degrees++) for (const from of [1, -1]) {
    const a = degrees * Math.PI / 180
    ray.set(new Vector3(.0378 * Math.cos(a), from, .0378 * Math.sin(a)), new Vector3(0, -from, 0))
    assert.ok(ray.intersectObject(spring).length, [degrees, from].join())
  }
})

// The rack as heights and radii, and the gear beside it as an outline in the plane through both axes.
function meshing(options) {
  const made = corkscrew(options), { root, arms } = made
  const [rack, gears] = [root.getObjectByName('Rack'), arms.map(arm => arm.getObjectByName('Hinge'))]
  const line = rack.geometry.parameters.points
  const inside = (x, y) => {
    // How deep a point is under the surface of the grooved shaft, along the radius. Negative is clear of it.
    let r = 0
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]]
      if (q.y > p.y && y >= p.y && y <= q.y) r = Math.max(r, p.x + (q.x - p.x) * (y - p.y) / (q.y - p.y))
    }
    return r - x
  }
  return { ...made, check() {
    root.updateMatrixWorld(true)
    const at = rack.getWorldPosition(new Vector3()).y
    return gears.map((gear, side) => {
      let deep = -1, reach = 0
      for (const v of points(gear)) {
        const x = side ? v.x : -v.x
        deep = Math.max(deep, inside(x, v.y - at))
        reach = Math.max(reach, .0034 + TEETH.out - x)
      }
      return { deep, reach }
    })
  } }
}
for (const detail of ['low', 'high']) test('the gears of the wings roll on the rack without cutting into it at ' + detail + ' detail', () => {
  const { pose, check, root, travel } = meshing({ shaft: 'rack', detail })
  for (let i = 0; i <= 60; i++) {
    // Screwing in, and pressing the wings down again without turning.
    for (const turned of [i / 60, 1]) {
      pose(i / 60, turned)
      for (const { deep, reach } of check()) {
        assert.ok(deep < 1.5e-4, `${deep * 1000} mm into the rack at ${i / 60}`)
        assert.ok(reach > .0012, `only ${reach * 1000} mm of the teeth engage at ${i / 60}`)
      }
    }
  }
  // A tooth passes for each pitch of the rack.
  const radius = root.getObjectByName('Right').position.x - .0034
  near(radius * 2.5, travel)
  // The same teeth out of step do collide, so the check above can fail.
  pose(.5)
  root.getObjectByName('Worm').position.y += TEETH.pitch / 2
  assert.ok(check().some(({ deep }) => deep > .001))
})

test('the rims of the jigger are rolled and the measure lines are inside at full detail', () => {
  const line = segments => jigger({ segments }).root.children[0].geometry.parameters.points.map(p => [p.x * 1000, p.y * 1000])
  const full = line(64), few = line(24)
  for (const profile of [full, few]) for (const [rim, y] of [[20.5, 107.1], [19, .9]]) {
    const beads = profile.filter(([r, h]) => Math.abs(h - y) < 1 && r > rim - 2)
    near(Math.max(...beads.map(([r]) => r)), rim, 1e-6)
    assert.ok(Math.max(...beads.map(([r]) => r)) - Math.min(...beads.map(([r]) => r)) > 1.5)
  }
  const grooves = profile => profile.filter(([r, y], i) => i && i < profile.length - 1 && r - profile[i - 1][0] > .25 && r - .25 > profile.slice(i + 1).find(p => Math.abs(p[1] - y) > .01)[0] && Math.abs(y - profile[i - 1][1]) < .4)
  assert.equal(grooves(full).filter(([, y]) => y > 60 && y < 100).length, 2)
  assert.equal(few.filter(([, y]) => y > 60 && y < 100).length, 0)
})

test('segments decide the cost and the low mat is no dearer than before', () => {
  for (const make of [jigger, shaker]) {
    const costs = [12, 24, 32, 64, 128, 256].map(segments => triangles(make({ segments }).root))
    costs.forEach((n, i) => assert.ok(!i || n > costs[i - 1]))
    // Past 64 only the circle grows.
    assert.equal(costs[4], 2 * costs[3])
    assert.equal(costs[5], 4 * costs[3])
  }
  const { root } = toolMat({ detail: 'low' })
  assert.ok(triangles(root) <= 10028, triangles(root) + ' triangles')
  assert.equal(meshes(root).length, 25)
})

test('a rounded corner keeps its tangents, and its normals follow the curve', () => {
  const square = [[0, 0, .2], [1, 0, .2], [1, 1, .2], [0, 1, .2]], line = rounded(square, { closed: true, miss: 1e-3 })
  for (const [x, y, u, v] of line) {
    near(Math.hypot(u, v), 1)
    // Every point lies .2 from the inner square, along its normal.
    for (const at of [x - .2 * u, y - .2 * v]) assert.ok(at > .2 - 1e-6 && at < .8 + 1e-6)
  }
  assert.equal(rounded([[0, 0], [1, 0], [1, 1]]).length, 4)
  assert.equal(rounded([[0, 0], [1, 0, 0, 32], [1, 1]], { sides: 24 }).length, 2)
  // Fillets that do not fit share the side between them.
  for (const [x, y] of rounded([[0, 0], [1, 0, 5], [1, 1, 5], [0, 1]])) assert.ok(x > -1e-9 && x < 1 + 1e-9 && y > -1e-9 && y < 1 + 1e-9)
  const { position, normal } = turnedMetal([[0, 0], [.02, 0, .005], [.02, .04, .02], [0, .04]], 32).attributes
  for (let i = 0; i < position.count; i++) if (Math.hypot(position.getX(i), position.getZ(i)) < 1e-9) near(Math.abs(normal.getY(i)), 1)
})
