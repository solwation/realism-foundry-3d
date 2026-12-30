import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3, Raycaster } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { stool, banquette, loungeTable } from '../src/furniture.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const box = root => new Box3().setFromObject(root, true)

function contact(root, [x, y, z]) {
  const ray = new Raycaster(new Vector3(x, y + .02, z), new Vector3(0, -1, 0))
  const [hit] = ray.intersectObject(root)
  assert.ok(hit, 'support under ' + [x, y, z])
  near(hit.point.y, y)
  assert.ok(hit.face.normal.y > .6)
}

function check(root, width, height) {
  const bounds = box(root)
  near(bounds.min.y, 0)
  near(bounds.max.y, height)
  near(bounds.min.x, -width / 2)
  near(bounds.max.x, width / 2)
  root.updateMatrixWorld(true)
  for (const { seat, feet } of root.userData.seats ?? []) {
    contact(root, seat)
    for (const foot of feet) {
      if (root.name === 'Stool') contact(root.getObjectByName('FootRing'), foot)
      else {
        near(foot[1], 0)
        assert.ok(foot[2] > bounds.max.z)
      }
    }
  }
  const top = root.userData.surface
  if (top) {
    contact(root, [0, top.y, 0])
    contact(root, [top.radius - .001, top.y, 0])
  }
}

for (const [factory, file, width, height] of [
  [stool, 'stool', .386, .76],
  [banquette, 'banquette', 4.77, 1.13],
  [loungeTable, 'lounge-table', .782, .764],
]) {
  test(file + ' keeps the measured contacts and finish in the saved GLB', async () => {
    const { root } = factory()
    check(root, width, height)
    const bytes = readFileSync(new URL('../examples/' + file + '.glb', import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
    const saved = scene.getObjectByName(root.name)
    check(saved, width, height)
    if (factory === banquette) checkEnds(saved)
    for (const key of Object.keys(root.userData)) assert.deepEqual(saved.userData[key], root.userData[key])
    saved.traverse(m => {
      if (!m.isMesh) return
      assert.equal(m.material.map.userData.width, 128)
      assert.ok(m.material.roughnessMap)
    })
  })

  test(file + ' retains support data with fewer triangles and no maps on phones', () => {
    function triangles(root) {
      let count = 0
      root.traverse(m => {
        if (m.isMesh) count += (m.geometry.index ?? m.geometry.attributes.position).count / 3
      })
      return count
    }
    const model = factory().root, phone = factory({ detail: 'low', metal: 'steel' }).root
    assert.deepEqual(phone.userData, model.userData)
    assert.ok(triangles(phone) < triangles(model) / 2)
    phone.traverse(m => { if (m.isMesh) assert.equal(m.material.map, null) })
    check(phone, factory === stool ? .381 : width, height)
  })
}

test('bar furniture scales without shifting the base or floating the feet', () => {
  const bar = stool({ height: .9, radius: .26, detail: 'low' })
  near(bar.ring.y, .3 * .9 / .76)
  check(bar.root, 2 * (.187 * .26 / .188 + .0035), .9)
  check(loungeTable({ height: .5, radius: .25 }).root, .502, .5)
  const bench = banquette({ length: 1.8, height: .9 })
  assert.equal(bench.seats.length, 3)
  check(bench.root, 1.8, .9)
  assert.equal(banquette({ length: .899 }).seats.length, 1)
  near(box(banquette({ bays: 2 }).root).max.x, .59625)
})

function checkEnds(root) {
  const count = root.userData.seats.length
  for (const sign of [-1, 1]) {
    const pad = root.getObjectByName('Cushion-' + (sign < 0 ? 1 : count))
    const bounds = box(pad)
    near(bounds.min.y, .4)
    assert.ok(bounds.min.z > -.235 && bounds.min.z < -.234)
    // Probe the visible skirt across the former overlap with the rear board.
    for (const z of [-.23, -.2, -.1, 0, .2]) {
      const ray = new Raycaster(new Vector3(sign * (Math.abs(pad.position.x) + 1), .412, z),
        new Vector3(-sign, 0, 0))
      const [hit] = ray.intersectObject(pad)
      assert.ok(hit && sign * hit.face.normal.x > .99)
      assert.ok(sign * hit.normal.x > .9)
    }
  }
}

test('both cushion ends meet the plinth and clear the raised board under load', () => {
  for (const detail of ['high', 'low']) {
    const { root, seats, setLoads } = banquette({ bays: 2, detail })
    checkEnds(root)
    setLoads(seats.map(({ seat }) => ({ x: seat[0], weight: 1 })))
    checkEnds(root)
    for (const { seat } of seats) contact(root, seat)
  }
})

test('loads flatten the 24 mm crown, taper into the next bay and recover without drift', () => {
  for (const detail of ['high', 'low']) {
    const { root, seats, setLoads } = banquette({ length: 2.4, bays: 4, detail })
    const g = root.getObjectByName('Cushion-2').geometry
    const untouched = root.getObjectByName('Cushion-4').geometry.attributes.position
    const version = untouched.version
    const rest = g.attributes.position.array.slice()
    const x = seats[1].seat[0]
    setLoads([{ x, weight: 1 }, { x, weight: .25 }, { x: seats[0].seat[0], weight: .5 }])
    near(seats[0].seat[1], .514)
    near(seats[1].seat[1], .502)
    near(seats[2].seat[1], .526)
    assert.equal(untouched.version, version)
    check(root, 2.4, 1.13)
    setLoads([{ x: x + .33, weight: 1 }])
    near(seats[1].seat[1], .514)
    check(root, 2.4, 1.13)
    setLoads([])
    assert.deepEqual(g.attributes.position.array, rest)
    assert.throws(() => setLoads([{ x, weight: -1 }]), RangeError)
    assert.throws(() => setLoads([{ x: 2, weight: 1 }]), RangeError)
    const compressed = banquette({ bays: 3, detail, compression: 1 })
    near(compressed.seats[1].seat[1], .502)
    near(compressed.seats[0].seat[1], .526)
  }
})

test('refuse impossible furniture dimensions and materials', () => {
  for (const make of [stool, banquette, loungeTable]) {
    for (const bad of [{ height: NaN }, { metal: 'red' }, { detail: 'none' }]) assert.throws(() => make(bad), RangeError)
  }
  for (const bad of [{ bays: 1.5 }, { bays: 3, length: 1 }, { length: 10 }, { compression: 1.01 }]) {
    assert.throws(() => banquette(bad), RangeError)
  }
  assert.throws(() => stool({ upholstery: 'brass' }), RangeError)
})
