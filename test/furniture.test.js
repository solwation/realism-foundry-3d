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
      const veneered = m.name === 'Plinth' || m.name === 'Top'
      const painted = veneered ? [256, 512] : file === 'stool' && { Cushion: [256, 256], Frame: [64, 512], FootRing: [1024, 64] }[m.name]
      const { width, height } = m.material.map.userData
      assert.deepEqual([width, height], painted || [128, 128])
      assert.ok(m.material.roughnessMap || veneered)
      assert.equal(!!m.material.normalMap, !!root.getObjectByName(m.name).material.normalMap)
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

const parts = root => Object.fromEntries(root.children.map(m => [m.name, m]))
const triangles = root => root.children.reduce((sum, m) => sum + m.geometry.index.count / 3, 0)

test('wear marks the stool without moving it, and zero leaves it factory new', () => {
  for (const detail of ['high', 'low']) for (const upholstery of ['oxblood', 'green']) {
    const fresh = stool({ detail, upholstery, wear: 0 }).root, used = stool({ detail, upholstery }).root, worn = parts(used)
    assert.deepEqual(used.userData, fresh.userData)
    assert.deepEqual(used.children.map(m => m.name), fresh.children.map(m => m.name))
    assert.equal(triangles(used), triangles(fresh))
    for (const m of fresh.children) for (const key of ['position', 'normal', 'index']) {
      const [a, b] = [m, worn[m.name]].map(({ geometry }) => (geometry.attributes[key] ?? geometry.index).array)
      assert.deepEqual(a, b, m.name + ' ' + key)
    }
    // The shared trim keeps its finish on nails and ferrules.
    assert.equal(worn.Nailheads.material, worn.Ferrules.material)
    assert.notEqual(worn.FootRing.material, worn.Ferrules.material)
    assert.notDeepEqual(worn.Cushion.geometry.attributes.color.array, parts(fresh).Cushion.geometry.attributes.color.array)
    if (detail === 'low') for (const { material } of used.children) {
      for (const key of ['map', 'roughnessMap', 'metalnessMap', 'normalMap']) assert.equal(material[key], null)
    }
  }
  assert.equal(stool({ wear: 0 }).root.getObjectByName('FootRing').material.map.image.width, 128)
  for (const wear of [-.01, 1.01, NaN, '1', null]) assert.throws(() => stool({ wear }), RangeError)
})

test('worn stools repeat exactly and never share a texture that a host may dispose', () => {
  const [a, b] = [stool().root, stool().root].map(parts)
  for (const name of Object.keys(a)) for (const key of ['map', 'roughnessMap', 'normalMap']) {
    const [one, two] = [a, b].map(set => set[name].material[key])
    if (!one) continue
    assert.notEqual(one, two)
    assert.deepEqual(one.image.data, two.image.data)
  }
})

test('worn maps have no join around the seat, ring or legs and no pinched centre', () => {
  for (const options of [{}, { upholstery: 'green', metal: 'steel', radius: .26 }]) {
    const { Cushion, FootRing, Frame } = parts(stool({ wear: 1, ...options }).root)
    // The seat is one flat sheet: the lathe's first and last columns meet.
    const { uv, position } = Cushion.geometry.attributes, rows = position.count / 145
    for (let j = 0; j < rows; j++) for (const axis of ['getX', 'getY']) near(uv[axis](j), uv[axis](144 * rows + j))
    for (let i = rows - 1; i < uv.count; i += rows) assert.deepEqual([uv.getX(i), uv.getY(i)], [.5, .5])
    // From above one metre is about as many pixels in both directions everywhere.
    for (let i = 0; i < uv.count; i++) {
      const r = Math.hypot(position.getX(i), position.getZ(i)), d = Math.hypot(uv.getX(i) - .5, uv.getY(i) - .5)
      if (r > .01 && position.getY(i) > .7) assert.ok(d / r * .56 * (options.radius ?? .188) / .188 < 1.25 && d / r > 1)
    }
    // The other maps wrap. Across the border they change no more than inside.
    for (const [mesh, sides] of [[FootRing, [0, 1]], [Frame, [0]]]) for (const key of ['map', 'roughnessMap']) {
      const { data, width, height } = mesh.material[key].image, at = (x, y) => data[4 * (y * width + x) + 1]
      for (const side of sides) {
        const step = k => {
          let sum = 0
          const [across, along] = side ? [height, width] : [width, height]
          for (let n = 0; n < along; n++) sum += Math.abs(side ? at(n, k) - at(n, (k + 1) % across) : at(k, n) - at((k + 1) % across, n))
          return sum / along
        }
        const inside = Array.from({ length: (side ? height : width) - 1 }, (_, k) => step(k))
        assert.ok(step(inside.length) <= Math.max(...inside), `${mesh.name} ${key} joins`)
      }
    }
  }
})

test('close up the leather folds at the nails, the seats swell and the wood has grain of its own', () => {
  // The cover stays inside the nails however it folds.
  const seat = stool({ wear: 0 }).root.getObjectByName('Cushion').geometry.attributes, turns = []
  for (let i = 0; i < seat.position.count; i++) {
    const [x, y, z] = [seat.position.getX(i), seat.position.getY(i) - .76 + .082, seat.position.getZ(i)], r = Math.hypot(x, z)
    assert.ok(r <= .188 + 1e-6 && y <= .082 + 1e-6)
    if (Math.abs(y - .032) < .002) turns.push(r)
  }
  const deep = Math.max(...turns) - Math.min(...turns)
  assert.ok(deep > .0015 && deep < .004, 'folds ' + deep)
  // A seat is higher at its middle than half way to each side, and lower again at the edge.
  const { root } = banquette({ bays: 1 }), pad = root.getObjectByName('Cushion-1'), height = (x, z) => {
    const [hit] = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0)).intersectObject(pad)
    return hit.point.y
  }
  root.updateMatrixWorld(true)
  for (const at of [height(.15, .02), height(-.15, .02), height(0, .2)]) assert.ok(at < .525 && at > .512, 'swell ' + at)
  assert.ok(height(.27, .02) < .506)
  for (const { geometry } of root.children) assert.ok(geometry.attributes.color?.array.every(v => v >= 0 && v <= 1) ?? true)
  // The worn rim of a table is lighter than its middle.
  const { color, position } = loungeTable().root.getObjectByName('Top').geometry.attributes, rim = [], middle = []
  for (let i = 0; i < color.count; i++) {
    assert.ok(color.getX(i) >= 0 && color.getX(i) <= 1)
    const r = Math.hypot(position.getX(i), position.getZ(i))
    if (position.getY(i) > .763) (r > .38 ? rim : r < .01 ? middle : []).push(color.getX(i))
  }
  assert.ok(Math.max(...rim) > 1.3 * Math.max(...middle))
})
