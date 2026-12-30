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
