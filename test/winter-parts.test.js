import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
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

test('ribbon keeps its width when it is wound round something', () => {
  const ring = Array.from({ length: 25 }, (_, i) => [.13 * Math.cos(i * Math.PI / 12), .13 * Math.sin(i * Math.PI / 12), 0])
  for (const [points, width, turns, radius] of [[ring, .014, 7, .028], [[[0, 0, 0], [.6, 0, 0], [1.2, 0, 0]], .014, 9, .023], [[[0, 0, 0], [0, .5, 0], [0, 1, 0]], .03, -3, .04]]) {
    const edges = ribbonSections(points, width, turns, radius, .004), middle = edges.map(([a, b]) => a.clone().lerp(b, .5))
    for (let i = 4; i < edges.length - 4; i++) {
      const way = middle[i + 1].clone().sub(middle[i - 1]).normalize(), flat = edges[i][0].clone().sub(edges[i][1])
      const across = flat.addScaledVector(way, -flat.dot(way)).length()
      assert.ok(across > .96 * width && across < 1.001 * width, width + ' becomes ' + across)
    }
  }
})

test('a bow shows the face of its ribbon: closed loops, gathered at the knot, and notched tails', () => {
  for (const detail of ['low', 'high']) {
    const { root } = winter({ piece: 'bow', detail }), mesh = root.getObjectByName('Velvet')
    root.updateMatrixWorld(true)
    const size = new Box3().setFromObject(root, true), knot = (size.min.x + size.max.x) / 2
    // Looking straight at it, from top to bottom of a loop there is cloth all the way.
    const seen = x => Array.from({ length: 90 }, (_, i) => size.max.y - .001 * i).filter(y => new Raycaster(new Vector3(knot + x, y, 1), new Vector3(0, 0, -1)).intersectObject(mesh).length)
    const tall = [.03, .08].map(x => [-x, x].map(at => {
      const rows = seen(at), loop = rows.filter((y, i) => y > rows[0] - .0011 * (i + 1))
      return loop.length
    }))
    assert.ok(tall[0].every((h, i) => h > 15 && h < .85 * tall[1][i]), detail + ' ' + tall)
    assert.ok(tall[1].every(h => h > 36 && h < 50), detail + ' ' + tall)
  }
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

test('phone foliage and lights fit the previous standalone budgets, counting every instance', () => {
  for (const [piece, budget] of Object.entries({
    tree: 21110, wreath: 3516, garland: 7980, lights: 1976, paperStar: 96,
  })) {
    const { root } = winter({ piece, detail: 'low' })
    assert.ok(triangleCount(root) <= budget, piece)
  }
  assert.ok(triangleCount(winterRoom('low').root) <= 66077)
})

test('shoots show separate needles with lighter undersides and leave the tree open', () => {
  for (const detail of ['low', 'high']) {
    const { root } = winter({ detail })
    const { material, geometry } = root.getObjectByName('Fir sprigs')
    const { normal, color } = geometry.attributes
    for (let i = 0; i < color.count; i += 8) {
      assert.ok(normal.getY(i) > 0 && normal.getY(i + 4) < 0)
      assert.ok(color.getY(i) < color.getY(i + 4))
    }
    const { data, width, height } = material.map.image
    const alpha = x => data[4 * (width * height * .75 + x) + 3] / 255
    let tips = 0
    for (let x = 1; x < width; x++) {
      if (alpha(x) > material.alphaTest && alpha(x - 1) < material.alphaTest) tips++
    }
    assert.ok(tips >= 10)
    // Only cable and sockets share the untextured fir batch on the tree.
    const wire = root.getObjectByName('Fir').geometry
    const p = wire.attributes.position
    for (let i = 0; i < p.count; i++) {
      const offset = new Vector3().fromBufferAttribute(p, i)
      assert.ok(Math.hypot(offset.x, offset.z) > .05)
    }
  }
})

test('small lamps meet the sockets and the sockets reach the wire', () => {
  for (const detail of ['low', 'high']) {
    const room = winterParts({ detail })
    const [p] = room.string([[0, 0, 0], [.07, 0, 0]], .07, false, true)
    const { root } = room.build()
    const lamp = new Box3().setFromObject(root.getObjectByName('Fairy lights 0'), true)
    const size = lamp.getSize(new Vector3())
    assert.ok(size.x < .008 && size.y > .013 && size.y < .015)
    near(p, new Vector3(0, -.017, 0))
    const wire = new Box3().setFromObject(root.getObjectByName('Fir'), true)
    assert.ok(wire.min.y < lamp.max.y && wire.max.y > 0)
  }
})

test('paper points have punched outer faces and a separately mapped diffuser', () => {
  const { root, twinkle } = winter({ piece: 'paperStar' })
  const { geometry, material } = root.getObjectByName('Folded paper')
  const { position, uv } = geometry.attributes
  const map = material.emissiveMap.image
  assert.ok(material.alphaTest > 0 && map.data.some((v, i) => i % 4 === 3 && !v))
  const half = position.count / 2
  for (let i = 0; i < half; i++) {
    const at = j => new Vector3().fromBufferAttribute(position, j)
    near(at(i).multiplyScalar(.96), at(i + half))
    assert.equal(uv.getX(i + half), uv.getX(half))
    assert.equal(uv.getY(i + half), uv.getY(half))
  }
  twinkle(1, true)
  assert.equal(material.emissive.getHex(), 0)
})
