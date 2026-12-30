import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { winter, winterParts, ribbonSections } from '../src/winter.js'
import { clothMotion } from '../src/cloth.js'
import { triangleCount, winterRoom } from '../ci/winter-room.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-6, a.toArray() + ' vs ' + b.toArray())
const arch = [[1, 1, .2], [1, 2, .2], [1.32, 2.45, .35], [1.66, 2, .5], [1.66, 1, .5]]

test('curved runs preserve supports, wire endpoints and continuous ribbon frames', () => {
  const room = winterParts({ externalLights: true, garlandSprigs: false })
  const points = arch.map(a => new Vector3(...a))
  room.garland(points)
  const bulbs = room.string(points)
  room.ribbon(points, 0x9e1022, .014)
  room.pineCone(...arch[2])
  room.ball(...arch[1])
  const sections = ribbonSections(points, .014)
  const { root, anchors } = room.build()
  assert.deepEqual(anchors, [...points, ...points, ...points])
  assert.deepEqual(root.userData.supports, [...arch, ...arch, ...arch])
  assert.equal(root.getObjectByName('Fir sprigs'), undefined)
  near(bulbs[0], points[0])
  near(bulbs.at(-1), points.at(-1))
  const p = root.getObjectByName('Velvet').geometry.attributes.position
  assert.equal(p.count, (sections.length - 1) * 6)
  const centre = ([a, b]) => a.clone().lerp(b, .5)
  near(centre(sections[0]), points[0])
  near(centre(sections.at(-1)), points.at(-1))
  let previous
  for (const [i, [a, b]] of sections.entries()) {
    const across = a.clone().sub(b)
    if (previous) assert.ok(previous.dot(across) > 0)
    previous = across
    assert.ok(Math.abs(across.length() - .014) < 1e-7)
    if (i) near(new Vector3().fromBufferAttribute(p, 6 * i - 1), a)
  }
  assert.deepEqual(points.map(p => p.toArray()), arch)
  assert.throws(() => room.build(), /already built/)
  assert.throws(() => room.place('tree', [1, 0, 0]), /already built/)
})

test('placement transforms the wicks, bow attachments and loose tails in one batch', () => {
  const room = winterParts({ reducedMotion: true })
  room.place('bow', [3, 2, 1], { yaw: Math.PI / 2, size: .5 })
  room.place('bridge', [3, 1, 1], { yaw: Math.PI / 2 })
  room.place('candlestick', [1, 2, 3], { lit: 2, size: 2 })
  room.ribbon([[2, 2, 2], [2, 1.94, 2.01], [2.05, 1.91, 2]], undefined, .018, 0, 0, true)
  room.swag(arch, .06, 'lights')
  const { root, anchors, bulbs, wicks, twinkle } = room.build()
  assert.deepEqual(anchors.slice(-5).map(p => p.toArray()), arch)
  near(bulbs[0], new Vector3(1, .983, .2))
  near(bulbs.at(-1), new Vector3(1.66, .983, .5))
  assert.equal(wicks.length, 9)
  near(wicks[0], new Vector3(3, 1.1, 1.15))
  near(wicks[7], new Vector3(1 - .081 * 2, 2 + .145 * 2, 3))
  const flame = root.getObjectByName('Flame 8')
  near(flame.position, wicks[7])
  assert.equal(flame.visible, false)
  near(flame.scale, new Vector3(2, 2, 2))
  twinkle(1, false)
  assert.ok(flame.visible)
  twinkle(1, true)
  assert.ok(!flame.visible && root.children.every(m => !m.material.emissive.getHex()))
  const panels = root.userData.cloth
  assert.equal(panels.length, 3)
  near(new Vector3(...panels[0].tip), new Vector3(3, 1.915, 1.025))
  assert.deepEqual(panels[2].edge, [2, 2, 2])
  const cloth = clothMotion(root)
  root.position.x += .03
  assert.ok(cloth.update(1/60))
  cloth.reset()
})

test('room batching preserves seeded tips, bulbs and materials under the mobile allowance', () => {
  const full = winterRoom('low', { lightTrees: false, garlandSprigs: true })
  const low = winterRoom('low'), repeat = winterRoom('low')
  const high = winterRoom('high')
  assert.ok(triangleCount(low.root) < 72000)
  assert.ok(triangleCount(low.root) < triangleCount(full.root))
  assert.ok(triangleCount(high.root) > triangleCount(low.root))
  assert.deepEqual(low.bulbs, full.bulbs)
  assert.equal(full.root.children.filter(m => m.name === 'Fir sprigs').length, 1)
  assert.equal(low.wicks.length, 32)
  assert.equal(low.bulbs.length, 304)
  assert.equal(high.bulbs.length, 465)
  assert.equal(low.root.getObjectByName('Bulbs').count, low.bulbs.length)
  assert.ok(low.root.children.length <= 16)
  assert.ok(!low.root.children.some(m => /^(Flame |Fairy lights )/.test(m.name)))
  assert.deepEqual(low.root.children.map(m => m.name), repeat.root.children.map(m => m.name))
  for (const [i, m] of low.root.children.entries()) {
    const other = repeat.root.children[i]
    for (const [key, a] of Object.entries(m.geometry.attributes)) assert.deepEqual(a.array, other.geometry.attributes[key].array)
    if (m.isInstancedMesh) assert.deepEqual(m.instanceMatrix.array, other.instanceMatrix.array)
  }
  // With no room options the same tree and the same tint sequence remain.
  const room = winterParts({ detail: 'low' })
  room.place('tree', [0, 0, 0])
  const old = winter({ detail: 'low' }).root, current = room.build().root
  assert.equal(triangleCount(old), triangleCount(current))
  assert.deepEqual(old.getObjectByName('Fir sprigs').instanceColor.array, current.getObjectByName('Fir sprigs').instanceColor.array)
})

test('a room GLB retains the room frame, instanced lights and cloth anchors', async () => {
  installCanvas()
  const { root } = winterRoom('low')
  const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  assert.equal(triangleCount(scene), triangleCount(root))
  const copy = scene.children[0]
  assert.deepEqual(copy.userData.cloth, JSON.parse(JSON.stringify(root.userData.cloth)))
  assert.deepEqual(copy.userData.supports, root.userData.supports)
  const bounds = object => new Box3().setFromObject(object, true)
  near(bounds(root).min, bounds(scene).min)
  near(bounds(root).max, bounds(scene).max)
})

test('bad dimensions and paths fail before sampling', () => {
  const room = winterParts()
  for (const make of [
    () => winterParts({ lightTrees: 3 }), () => room.place('bridge', [0, 1, NaN]),
    () => room.place('garland', [0, 1, 2]), () => room.swag(arch, -.1),
    () => room.ribbon(arch, 1, -.02), () => room.pineCone(0, 0, 0, 0),
    () => room.ball(0, 0, 0, -1), () => room.garland(arch, []),
    () => room.garland(arch, undefined, 1, 0), () => room.string(arch, 0),
    () => ribbonSections(arch, .014, 0, 0, 0),
  ]) assert.throws(make, RangeError)
})
