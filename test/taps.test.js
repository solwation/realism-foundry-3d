import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Raycaster, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { animations } from '../site/playback.js'
import { pixelRows } from '../ci/pixels.js'
import { digitShape } from '../src/numerals.js'
import { tapOutlet, taps } from '../src/taps.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const box = root => new Box3().setFromObject(root, true)

function inspectTower(root, count, height) {
  const bounds = box(root), points = root.userData.points
  near(bounds.min.y, 0)
  near(bounds.max.y, height)
  near(bounds.min.x, -bounds.max.x)
  assert.equal(points.length, count)
  const faucets = root.getObjectByName('Faucets').geometry.attributes.position
  for (const [i, { spout, knob, pivot }] of points.entries()) {
    const lever = root.getObjectByName('Lever-' + (i + 1))
    near(lever.position.distanceTo(new Vector3(...pivot)), 0)
    near(pivot[0], .214 * (i - (count - 1) / 2))
    near(knob[1] - pivot[1], .183)
    near(spout[0], pivot[0])
    near(spout[1], pivot[1] - .063)
    near(spout[2], -.091)
    // The point must lie in the actual tilted outlet, centred in an open lip.
    const tip = new Vector3(...spout)
    let rim = 0
    for (let j = 0; j < faucets.count; j++) {
      const v = new Vector3().fromBufferAttribute(faucets, j).sub(tip).applyAxisAngle(new Vector3(1, 0, 0), -.28)
      if (Math.abs(v.y) > 1e-6 || v.length() > .0125) continue
      // A turn-down spout is 12 mm wide. Nothing of it reaches into a stream 3.3 mm in radius.
      assert.ok(v.length() > .005 && v.length() < .007)
      if (Math.abs(v.length() - .0062) < 1e-6) rim++
    }
    assert.ok(rim >= 10)
  }
}

test('the chosen height includes the tallest pull at each tap count and finish', () => {
  for (const [count, lever, height] of [[1, 'round', .45], [2, 'mixed', .5], [3, 'mixed', .467], [4, 'tall', .65], [5, 'round', .6], [6, 'mixed', .45]]) {
    const { root } = taps({ count, lever, height, finish: count % 2 ? 'brass' : 'steel' })
    inspectTower(root, count, height)
  }
})

test('the saved tower keeps its outlet positions, artwork and independent pivots', async () => {
  const bytes = readFileSync(new URL('../examples/taps.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const root = scene.getObjectByName('Taps')
  inspectTower(root, 3, .467)
  inspectHangers(root)
  near(box(root).max.x, .352)
  for (const name of ['Plate', 'Label-2', 'Tag-2-1']) assert.ok(root.getObjectByName(name).material.map)
  const lever = root.getObjectByName('Lever-2'), hanging = lever.getObjectByName('Hanger-2-1')
  const tag = hanging.getObjectByName('Tag-2-1'), start = box(tag), fixed = box(root.getObjectByName('Faucets'))
  assert.ok(hanging.getObjectByName('Chain-2-1'))
  lever.rotation.x = -.3
  root.updateMatrixWorld(true)
  assert.ok(box(tag).max.z < start.max.z)
  near(root.getObjectByName('Lever-1').rotation.x, 0)
  assert.deepEqual(box(root.getObjectByName('Faucets')), fixed)
})

// The inner edges of adjacent links touch on the vertical load axis.
function inspectLinks(mesh) {
  const vertices = mesh.geometry.attributes.position
  const perRing = vertices.count / 4
  let contact = .0015 // top of the rail
  for (let i = 0; i < 4; i++) {
    const axis = []
    for (let j = i * perRing; j < (i + 1) * perRing; j++) {
      if (Math.hypot(vertices.getX(j), vertices.getZ(j)) < 1e-7) axis.push(vertices.getY(j))
    }
    const heights = [...new Set(axis)].sort((a, b) => b - a)
    near(heights[1], contact)
    contact = heights[2]
  }
}

function inspectHangers(root) {
  inspectLinks(root.getObjectByName('Chain-1-1'))
  const [motion] = animations('taps', {}, { root })
  for (const t of [0, .5, 1, 1.5, 2, 2.4, 2.8]) {
    motion.sample(t)
    root.updateMatrixWorld(true)
    for (const lever of root.children.filter(node => node.name.startsWith('Lever-'))) {
      const rail = lever.children.find(node => node.name.startsWith('Loop-'))
      let edge = -Infinity
      for (const hanger of lever.children.filter(node => node.name.startsWith('Hanger-'))) {
        const id = hanger.name.slice(7), tag = root.getObjectByName('Tag-' + id)
        const anchor = hanger.getWorldPosition(new Vector3()), centre = tag.getWorldPosition(new Vector3())
        const chain = box(root.getObjectByName('Chain-' + id)), sign = box(tag)
        // The support is on the rail, the last ring bites into the tag,
        // and the load hangs plumb throughout the stroke.
        assert.ok(box(rail).containsPoint(anchor))
        near(centre.x, anchor.x)
        near(centre.z, anchor.z)
        assert.ok(centre.y < anchor.y && chain.containsPoint(anchor) && chain.intersectsBox(sign))
        assert.ok(sign.min.x > edge)
        edge = sign.max.x
        // Above the oval badge, in front of the wooden grip and stem.
        assert.ok(sign.min.y > lever.position.y + .074)
        const back = lever.worldToLocal(new Vector3(centre.x, sign.min.y, sign.min.z))
        assert.ok(back.z > (back.y < .089 ? .011 : .015))
      }
    }
  }
  motion.reset()
}

test('single, mixed and multiple signs hang below their own bearings at either detail', () => {
  for (const detail of ['low', 'high']) {
    const hangers = [['card'], ['star'], ['barrel', 'glass'], ['card', 'card', 'card'],
      ['card', 'card', 'clock', 'star'], ['card', 'card', 'card', 'card']]
      .map(row => row.map((shape, i) => ({ shape, face: String(i + 1) })))
    const { root } = taps({ count: hangers.length, detail }, { hangers })
    inspectHangers(root)
  }
})

test('phone detail keeps moving parts and contact points with fewer triangles', () => {
  const full = taps(), phone = taps({ detail: 'low' })
  const triangles = root => {
    let count = 0
    root.traverse(m => {
      if (m.isMesh) count += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
    })
    return count
  }
  assert.deepEqual(full.points, phone.points)
  inspectTower(phone.root, 3, .467)
  assert.ok(triangles(phone.root) < triangles(full.root) / 2)
  assert.ok(triangles(phone.root) <= 7076)
  assert.equal(phone.levers.length, 3)
  for (const arm of phone.levers) assert.ok(arm.children.some(m => m.name.startsWith('Hanger-')))
})

test('runtime text and textures, card fan, castings and empty hooks', () => {
  const image = new Texture()
  const { root } = taps({}, {
    plate: image, labels: ['Å Ä Ö', image, '3'],
    hangers: [[{ shape: 'card', face: 'A' }, { shape: 'card', face: 'B' }, { shape: 'glass', face: image }, { shape: 'star', face: 'VERK 4' }], []]
  })
  for (const name of ['Plate', 'Label-2', 'Tag-1-3']) assert.equal(root.getObjectByName(name).material.map, image)
  assert.ok(root.getObjectByName('Label-1').material.map.isDataTexture)
  assert.ok(root.getObjectByName('Tag-1-1').rotation.z < 0)
  assert.ok(!root.getObjectByName('Loop-2'))
  assert.ok(root.getObjectByName('Loop-3'))
  assert.throws(() => taps({}, { plate: '☀' }), /texture/)
  assert.throws(() => taps({}, { hangers: [Array(3).fill({ shape: 'star', face: '1' })] }), /two cast/)
  for (const options of [{ count: 0 }, { count: 2.5 }, { count: 7 }, { height: .44 }, { detail: 'small' }, { lever: 'short' }, { finish: 'lead' }]) {
    assert.throws(() => taps(options), RangeError)
  }
})

test('one outlet for a close view is the tower\'s own, with a stream clear of its lip', () => {
  const tower = taps({ lever: 'tall' }), sideOf = (root, name) => box(root.getObjectByName(name))
  for (const segments of [10, 24, 40, 128]) {
    const { root, tip, flow } = tapOutlet({ segments })
    assert.deepEqual(tip, tower.points[1].spout)
    assert.deepEqual(root.userData.points, { tip, flow })
    for (const mesh of root.children) for (const name of ['position', 'normal']) assert.ok(mesh.geometry.attributes[name].array.every(Number.isFinite))
    // The rim lies in one plane through the tip, across the flow.
    const p = root.getObjectByName('Outlet').geometry.attributes.position, down = new Vector3(...flow), from = new Vector3(...tip)
    near(down.length(), 1)
    let rim = 0, past = -1
    for (let i = 0; i < p.count; i++) {
      const v = new Vector3().fromBufferAttribute(p, i).sub(from), along = v.dot(down)
      past = Math.max(past, along)
      if (Math.abs(along) < 1e-6 && Math.abs(v.length() - .0062) < 1e-6) rim++
    }
    assert.ok(rim >= segments && past < 1e-6)
    // Looking up the middle of the outlet one sees its own bore, and nothing is in the stream's way below.
    root.updateMatrixWorld(true)
    const look = (at, way) => new Raycaster(at, way).intersectObject(root)
    assert.equal(look(from.clone().addScaledVector(down, .001), new Vector3(0, -1, 0)).length, 0)
    assert.equal(look(from.clone().addScaledVector(down, .05), down.clone().negate())[0].object.name, 'Outlet')
    // Same metal as in the tower, but one mesh each.
    assert.notEqual(root.getObjectByName('Crossbar').material, root.getObjectByName('Outlet').material)
  }
  const { root } = tapOutlet(), whole = sideOf(tower.root, 'Faucets'), one = sideOf(root, 'Outlet'), bar = sideOf(root, 'Crossbar')
  near(bar.max.x, .352)
  near(bar.max.x, sideOf(tower.root, 'Tower').max.x)
  assert.ok(whole.min.y - 1e-4 < one.min.y && one.max.z < whole.max.z)
  for (const options of [{ segments: 9 }, { segments: 40.5 }, { finish: 'lead' }]) assert.throws(() => tapOutlet(options), RangeError)
})

test('metal stands clear around the round and tall porcelain pulls', () => {
  for (const detail of ['low', 'high']) {
    const { root } = taps({ detail, tags: 'none' })
    root.updateMatrixWorld(true)
    for (const n of [1, 2]) {
      const metal = root.getObjectByName('Stem-' + n), pull = root.getObjectByName('Pull-' + n)
      const [x, y, z] = root.userData.points[n - 1].knob
      let clearance = Infinity
      // Sample both edges of the straight band and the bulge between them.
      // 192 directions include the vertices and midpoints of 12, 16, 32 and 48 sides.
      for (const offset of [0, -.0029, .0019]) {
        for (let i = 0; i < 192; i++) {
          const angle = i * Math.PI / 96
          const outward = new Vector3(Math.sin(angle), 0, Math.cos(angle))
          const from = new Vector3(x, y + offset, z).addScaledVector(outward, .05)
          const ray = new Raycaster(from, outward.negate())
          const gap = ray.intersectObject(pull)[0].distance - ray.intersectObject(metal)[0].distance
          clearance = Math.min(clearance, gap)
        }
      }
      assert.ok(clearance > .0003, `${detail} pull ${n} clearance: ${clearance * 1000} mm`)
    }
  }
})

test('the raised rims clear the enamel and the turned brass catches light at the joints', () => {
  for (const detail of ['low', 'high']) {
    const { root } = taps({ detail })
    const tower = root.getObjectByName('Tower')
    assert.ok(tower.material.vertexColors)
    assert.ok(tower.geometry.attributes.color.array.some(x => x < 200))
    assert.equal(!!tower.material.roughnessMap, detail === 'high')
    assert.equal(tower.material.roughnessMap, tower.material.metalnessMap)
    for (const i of [1, 2]) {
      const pull = root.getObjectByName('Pull-' + i)
      assert.ok(pull.geometry.parameters.segments >= (detail === 'high' ? 48 : 16))
      const { position, normal, uv } = root.getObjectByName('Tag-' + i + '-1').geometry.attributes
      let face = -Infinity, rim = -Infinity
      for (let j = 0; j < position.count; j++) {
        if (uv.getX(j) > .05) {
          near(normal.getZ(j), 1)
          face = Math.max(face, position.getZ(j))
        } else rim = Math.max(rim, position.getZ(j))
      }
      near(rim - face, .002)
    }
  }
})

test('the numerals keep their counters and the enamel shows through both bowls of 8', () => {
  for (const c of '0123456789') {
    const shape = digitShape(c)
    assert.equal(shape.holes.length, c === '8' ? 2 : '0469'.includes(c) ? 1 : 0)
    assert.ok(shape.getPoints().every(p => p.x >= 0 && p.x <= 60 && p.y >= 0 && p.y <= 100))
  }
  const { root } = taps({ count: 1 }, { labels: ['8'] })
  const { data, width } = root.getObjectByName('Label-1').material.map.image
  const red = y => data[4*(y*width + width/2)]
  assert.equal(red(105), 255)
  assert.equal(red(128), 0x66)
  assert.equal(red(150), 255)
})
