import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import catalog from '../catalog.json' with { type: 'json' }
import { winter } from '../src/winter.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const bounds = root => new Box3().setFromObject(root, true)
const meshes = root => {
  const list = []
  root.traverse(m => {
    assert.ok(!m.isLight)
    if (m.isMesh) list.push(m)
  })
  return list
}

test('winter decorations sit on Y=0, scale uniformly and use fewer triangles on phones', () => {
  for (const piece of catalog.recipes.winter.parameters.piece.enum) {
    const counts = []
    for (const detail of ['low', 'high']) {
      const { root } = winter({ piece, detail })
      const b = bounds(root)
      near(b.min.y, 0)
      if (piece !== 'tree') {
        near(b.min.x, -b.max.x)
        near(b.min.z, -b.max.z)
      }
      const scaled = bounds(winter({ piece, detail, size: .5 }).root)
      near(scaled.max.y, b.max.y * .5)
      let triangles = 0
      for (const m of meshes(root)) {
        const { position, normal } = m.geometry.attributes
        assert.ok(m.material.isMeshStandardMaterial && position.array.every(Number.isFinite))
        const v = new Vector3()
        for (let i = 0; i < normal.count; i++) near(v.fromBufferAttribute(normal, i).length(), 1)
        triangles += (m.geometry.index?.count ?? position.count) / 3 * (m.isInstancedMesh ? m.count : 1)
      }
      counts.push(triangles)
    }
    assert.ok(counts[0] < counts[1], piece)
  }
})

test('custom supports retain relative 3D positions and sag independently between each pair', () => {
  const points = [new Vector3(-1, 0, .1), [0, .2, .3], [1, 0, -.2]]
  for (const piece of ['lights', 'garland']) {
    const { anchors, root } = winter({ piece, size: .5 }, { points })
    assert.deepEqual(root.userData.supports, anchors.map(p => p.toArray()))
    for (const [i, p] of anchors.entries()) {
      const delta = i ? new Vector3(...points[i]).sub(points[0]) : new Vector3()
      near(delta.multiplyScalar(.5).distanceTo(p.clone().sub(anchors[0])), 0)
    }
    assert.deepEqual(points[0].toArray(), [-1, 0, .1])
  }
  const { root, anchors } = winter({ piece: 'lights', bays: 2, sag: .12 })
  const wire = root.getObjectByName('Fir')
  const p = wire.geometry.attributes.position
  for (const x of [-.6, .6]) {
    const middle = new Vector3(x, -.12, 0).add(anchors[1])
    // Wire and sockets share a material. Find both sides of the wire
    // cross-section even when a socket is attached at the very bottom.
    const half = new Vector3(0, .0011, 0)
    for (const sign of [-1, 1]) {
      const expected = middle.clone().addScaledVector(half, sign)
      let distance = Infinity
      for (let i = 0; i < p.count; i++) distance = Math.min(distance, wire.localToWorld(new Vector3().fromBufferAttribute(p, i)).distanceTo(expected))
      near(distance, 0)
    }
  }
})

test('tree seed changes sprig placement, ribbon colours and ornament finishes stay selectable', () => {
  const needles = seed => winter({ seed }).root.getObjectByName('Fir sprigs').instanceMatrix.array
  assert.deepEqual(needles(0), needles(0))
  assert.notDeepEqual(needles(0), needles(1))
  const bow = ribbon => winter({ piece: 'bow', ribbon }).root.getObjectByName('Velvet').geometry.attributes.color.array
  assert.notDeepEqual(bow('green'), bow('red'))
  for (const finish of ['satin', 'mirror', 'glitter']) {
    const { root } = winter({ piece: 'bauble', finish })
    assert.ok(meshes(root).some(m => m.material.name.toLowerCase() === finish))
    near(bounds(root.getObjectByName('Brass')).max.y, bounds(root).max.y)
  }
})

test('twinkle follows absolute time, respects dimming and resets after reduced motion', () => {
  for (const piece of ['tree', 'garland', 'lights', 'wreath', 'bridge', 'candlestick', 'paperStar']) {
    const { root, twinkle } = winter({ piece })
    const lamps = meshes(root).filter(m => m.material.emissive.getHex() !== 0)
    const levels = () => lamps.map(m => m.material.emissive.r * m.material.emissiveIntensity)
    const initial = levels()
    assert.ok(initial.length && initial.every(x => x > 0))
    twinkle(5)
    if (piece !== 'paperStar') assert.notDeepEqual(levels(), initial)
    twinkle(5, true)
    assert.ok(levels().every(x => x === 0))
    assert.ok(lamps.every(m => m.material.emissive.getHex() === 0))
    twinkle(0, false, .5)
    assert.ok(lamps.every(m => m.material.emissive.getHex() !== 0))
    assert.deepEqual(levels(), initial.map(x => x / 2))
    twinkle(0, false, 0)
    assert.ok(levels().every(x => x === 0))
    twinkle(0)
    assert.deepEqual(levels(), initial)
    assert.throws(() => twinkle(NaN), RangeError)
    assert.throws(() => twinkle(1, false, 2), RangeError)
  }
  for (const lights of ['off', 'steady']) {
    const { root, twinkle } = winter({ piece: 'lights', lights })
    const bulb = root.getObjectByName('Fairy lights 0')
    const start = bulb.material.emissive.r * bulb.material.emissiveIntensity
    assert.equal(start === 0, lights === 'off')
    twinkle(35)
    near(bulb.material.emissive.r * bulb.material.emissiveIntensity, start)
  }
})

test('four candles burn down independently, with named pivots at the wicks', () => {
  for (let lit = 0; lit <= 4; lit++) {
    const { root, twinkle } = winter({ piece: 'candlestick', lit }, { reducedMotion: true })
    const flames = meshes(root).filter(m => m.name.startsWith('Flame'))
    assert.equal(flames.length, lit)
    twinkle(3)
    assert.ok(flames.every(m => !m.visible && m.rotation.z === 0))
    twinkle(0, false)
    flames.forEach((f, i) => {
      assert.ok(f.visible)
      near(f.position.y, .193 - .024 * (lit - i))
      const pivot = f.getWorldPosition(new Vector3())
      twinkle(4 + i, false)
      near(f.getWorldPosition(new Vector3()).distanceTo(pivot), 0)
    })
  }
})

test('GLB preserves the tree sprays, candle pivots and garland supports', async () => {
  installCanvas()
  for (const [piece, name] of [['tree', 'Fir sprigs'], ['bridge', 'Flame 7'], ['garland', 'Tinsel']]) {
    const { root } = winter({ piece })
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    assert.deepEqual(scene.children[0].userData.supports, root.userData.supports)
    const mesh = scene.getObjectByName(name.replaceAll(' ', '_'))
    assert.ok(mesh?.isMesh)
    if (piece === 'tree') assert.equal(mesh.count, root.getObjectByName(name).count)
    near(bounds(scene).min.y, 0)
    near(bounds(scene).max.y, bounds(root).max.y)
  }
})

test('reduced motion also exports an unlit GLB for viewers without light strength support', async () => {
  installCanvas()
  for (const piece of ['lights', 'candlestick']) {
    const { root } = winter({ piece }, { reducedMotion: true })
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    assert.ok(meshes(scene).every(m => m.material.emissive.getHex() === 0))
    assert.ok(!scene.getObjectByName('Flame_1'))
  }
})

test('invalid support paths and recipe choices fail before building', () => {
  for (const points of [[], [[0, 0, 0]], [[0, 0, 0], [1, 0]], [[0, 0, 0], [NaN, 0, 0]],
    [[0, 0, 0], [0, 0, 0]], [[0, 0, 0], [13, 0, 0]]]) {
    assert.throws(() => winter({ piece: 'garland' }, { points }), RangeError)
  }
  for (const options of [{ size: .4 }, { lit: 5 }, { seed: .1 }, { piece: 'unknown' }, { sag: -1 }, { ribbon: 'none' }]) {
    assert.throws(() => winter(options), RangeError)
  }
})

test('compact ornaments and candles stay within their original triangle budgets', () => {
  for (const [piece, budget] of Object.entries({
    bauble: 176, bow: 92, wreath: 3516, candlestick: 1068, bridge: 1092, tree: 21110, garland: 7980,
  })) {
    const { root } = winter({ piece, detail: 'low' })
    const count = meshes(root).reduce((sum, m) => sum +
      (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1), 0)
    assert.ok(count <= budget, piece)
  }
})

test('every bauble finish keeps the sphere smooth and the hook at the same height', () => {
  for (const finish of ['mirror', 'satin', 'glitter']) {
    const { root } = winter({ piece: 'bauble', finish })
    const { geometry } = meshes(root).find(m => m.name.toLowerCase() === finish)
    const { position, normal } = geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i)
      near(p.length(), .035)
      near(p.normalize().dot(new Vector3().fromBufferAttribute(normal, i)), 1)
    }
    near(bounds(root).max.y, .035 * (1 + 1.34 + .17 + .035))
  }
})

test('moss stands in many small shoots, clear of the candles and within its budget', () => {
  const { root } = winter({ piece: 'candlestick' }), { position: p, color: c } = root.getObjectByName('Fir').geometry.attributes
  const count = meshes(root).reduce((sum, m) => sum + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0)
  assert.ok(count <= 11096, `${count}`)
  // Each leaf is a triangle of its own after the cushion's 105 corners. Its point is darker than its foot.
  let leaves = 0, high = 0
  for (let i = 105; i < p.count; i += 3) {
    const a = new Vector3().fromBufferAttribute(p, i), b = new Vector3().fromBufferAttribute(p, i + 1), tip = new Vector3().fromBufferAttribute(p, i + 2), foot = a.clone().add(b).multiplyScalar(.5)
    leaves++
    assert.ok(foot.distanceTo(tip) < .009 && a.distanceTo(b) < .004, `leaf ${leaves}`)
    assert.ok(c.getY(i + 2) < c.getY(i) * 1.1 + .1)
    assert.ok(b.sub(a).cross(tip.clone().sub(a)).y > 0, 'faces up')
    for (let k = 0; k < 4; k++) assert.ok(Math.hypot(foot.x - (k - 1.5) * .054, foot.z) > .012)
    if (tip.y > foot.y + .001) high++
  }
  assert.ok(leaves > 2400 && high > .1 * leaves, `${high} of ${leaves}`)
})

test('the candle bridge has even paint without a grain', () => {
  const { map, roughnessMap } = winter({ piece: 'bridge' }).root.getObjectByName('Painted wood').material
  for (const [{ image: { data } }, k, most] of [[map, 0, 10], [roughnessMap, 1, 26]]) {
    let low = 255, high = 0
    for (let i = k; i < data.length; i += 4) { low = Math.min(low, data[i]); high = Math.max(high, data[i]) }
    assert.ok(high - low <= most, `${low} to ${high}`)
  }
})

test('the wax has a recessed pool, its flame core fades, and bridge paint survives export', async () => {
  installCanvas()
  for (const piece of ['candlestick', 'bridge']) {
    const { root, twinkle } = winter({ piece })
    const wax = root.getObjectByName('Wax')
    assert.ok(wax.material.transmission > 0 && wax.material.transmission < .3)
    const p = wax.geometry.attributes.position
    assert.ok(p.getY(5) - p.getY(9) > .001)
    const flame = root.getObjectByName('Flame 1'), core = flame.getObjectByName('Core 1')
    assert.ok(core.material.emissiveIntensity > flame.material.emissiveIntensity)
    // The flame lights the wax below it, and only there.
    const { uv } = wax.geometry.attributes, glow = Array.from({ length: uv.count }, (_, i) => uv.getY(i))
    assert.ok(wax.material.emissive.getHex() && Math.max(...glow) > .5 && Math.min(...glow) === 0)
    twinkle(1, true)
    assert.equal(core.material.emissive.getHex(), 0)
    assert.equal(wax.material.emissive.getHex(), 0)
    twinkle(1, false)
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    assert.ok(scene.getObjectByName('Flame_1').getObjectByName('Core_1'))
    if (piece === 'bridge') assert.ok(scene.getObjectByName('Painted_wood').material.roughnessMap)
  }
})
