import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { lamp } from '../src/lamp.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const bounds = root => new Box3().setFromObject(root, true)
const fixtures = [
  ['pendant', .605, .12, 5, 'Opal'],
  ['sconce', .56, .36, 3.5, 'Glass'],
  ['table', .477, .36, 5, 'Shade'],
  ['votive', .1121, .1, 1.31, 'Flame'],
]

test('lamps stand at zero with a light anchor inside the luminous part and no scene lights', () => {
  for (const [style, height, y, range, part] of fixtures) {
    for (const size of [.5, 1, 2]) {
      const counts = []
      for (const detail of ['low', 'high']) {
        const { root, light } = lamp({ style, size, detail })
        const box = bounds(root)
        near(box.min.y, 0)
        near(box.max.y, style === 'pendant' ? .285 * size + .32 : height * size)
        near(box.min.x, -box.max.x)
        if (style === 'sconce') near(box.min.z, -.095 * size)
        else near(box.min.z, -box.max.z)
        assert.deepEqual(light.position, [0, y * size, 0])
        near(light.range, range * size)
        assert.equal(root.userData.light, light)
        assert(bounds(root.getObjectByName(part)).containsPoint(new Vector3(...light.position)))
        let triangles = 0
        root.traverse(m => {
          assert(!m.isLight)
          if (m.isMesh) triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
        })
        counts.push(triangles)
      }
      assert(counts[0] < counts[1] && counts[0] < 1800)
    }
  }
})

test('the ceiling plate stays above the pendant pivot at either rod length', () => {
  for (const drop of [.04, 1.5]) {
    const { root } = lamp({ drop })
    const pivot = root.getObjectByName('Pendant')
    near(pivot.position.y, drop + .25)
    near(bounds(root).max.y, drop + .285)
    near(bounds(root.getObjectByName('Canopy')).min.y, pivot.position.y)
    pivot.rotation.z = .1
    near(bounds(root.getObjectByName('Opal')).getCenter(new Vector3()).z, 0)
    assert(bounds(root.getObjectByName('Opal')).min.x > -.098)
  }
})

test('the flame turns at the wick and an extinguished candle has no flame', () => {
  const { root, flame } = lamp({ style: 'votive' })
  near(flame.position.y, .083)
  assert(bounds(root.getObjectByName('Wick')).containsPoint(flame.position))
  flame.rotation.z = .04
  near(flame.getWorldPosition(new Vector3()).y, .083)
  const off = lamp({ style: 'votive', glow: 0 })
  assert.equal(off.root.getObjectByName('Flame'), undefined)
  assert.equal(off.root.getObjectByName('Votive').material.emissiveIntensity, 0)
})

test('the saved pendant and exported lamps carry anchor, range, colour and glow', async () => {
  installCanvas()
  const loader = new GLTFLoader().register(pixelRows)
  const saved = readFileSync(new URL('../examples/lamp.glb', import.meta.url))
  const { scene } = await loader.parseAsync(Uint8Array.from(saved).buffer, '')
  assert.deepEqual(scene.getObjectByName('Lamp').userData.light, lamp().light)
  for (const [style, , , , part] of fixtures) {
    const { root, light } = lamp({ style, colour: 'ivory', glow: .5, finish: 'steel' })
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await loader.parseAsync(bytes, '')
    assert.deepEqual(scene.getObjectByName('Lamp').userData.light, light)
    const mesh = scene.getObjectByName(part)
    assert.equal(light.colour, 0xffebce)
    assert.equal(mesh.material.emissive.getHex(), light.colour)
    near(mesh.material.emissiveIntensity, lamp({ style }).root.getObjectByName(part).material.emissiveIntensity * .5)
    assert(bounds(mesh).containsPoint(new Vector3(...light.position)))
    assert.equal(mesh.material.emissiveMap.userData.height, style === 'table' ? 4 : 8)
    if (style === 'votive') near(mesh.position.y, .083)
  }
})

test('invalid lamp options are rejected without resizing or dimming', () => {
  for (const options of [{ size: .499 }, { size: 2.01 }, { drop: .035 }, { drop: NaN }, { glow: 1.1 },
    { glow: -1 }, { finish: 'wood' }, { style: 'floor' }, { colour: 'blue' }, { detail: 'phone' }]) {
    assert.throws(() => lamp(options), RangeError)
  }
})

test('silk retains a separate weave, including a valid tangent at the closed pole', () => {
  for (const size of [.5, 2]) {
    const shade = lamp({ style: 'table', size }).root.getObjectByName('Shade')
    const { tangent, uv, uv1 } = shade.geometry.attributes
    assert.equal(shade.material.normalMap.channel, 1)
    assert.equal(shade.material.emissiveMap.channel, 0)
    assert.ok(uv1 && tangent && uv.count === uv1.count)
    for (let i = 0; i < tangent.count; i++) near(new Vector3().fromBufferAttribute(tangent, i).length(), 1)
  }
  assert.equal(lamp({ style: 'table', detail: 'low' }).root.getObjectByName('Shade').material.normalMap, null)
})

test('the flame is blue and thin at its foot, with a hotter core and the wick inside it', () => {
  const { root, flame } = lamp({ style: 'votive' }), { emissiveMap: map } = flame.material, [core] = flame.children
  const texel = (y, k) => map.image.data[4 * y + k]
  assert.ok(texel(0, 2) > 2 * texel(0, 0), 'blue foot')
  assert.ok(texel(7, 0) > 2 * texel(7, 2), 'orange tip')
  assert.ok(texel(0, 3) < texel(3, 3) && texel(7, 3) < texel(3, 3), 'solid only in the middle')
  assert.equal(core.name, 'Core')
  assert.ok(core.material.transparent && core.material.emissiveIntensity > flame.material.emissiveIntensity)
  assert.ok(bounds(flame).containsBox(bounds(core)))
  assert.ok(bounds(root.getObjectByName('Wick')).max.y > flame.position.y + .004)
  // Phones draw one opaque flame, in the same colours.
  const phone = lamp({ style: 'votive', detail: 'low' }).flame
  assert.ok(!phone.children.length && !phone.material.transparent && !phone.material.map)
  near(lamp({ style: 'votive', glow: .5 }).flame.children[0].material.emissiveIntensity, 3.5)
})

test('the bars of the sconce and the votive sit in the glass all the way', () => {
  for (const [style, metal, count] of [['sconce', 'Sconce', 10], ['votive', 'Holder', 20]]) for (const detail of ['low', 'high']) {
    const { position } = lamp({ style, detail }).root.getObjectByName(metal).geometry.attributes
    // The bars come last, 24 corners each. The first faces +Z.
    const first = position.count - 24 * count, inner = [-1, 1].map(end => {
      let best = [0, 9]
      for (let i = first; i < first + 24; i++) { const middle = style === 'sconce' ? 0 : .048; if (Math.sign(position.getY(i) - middle) === end && position.getZ(i) < best[1]) best = [position.getY(i), position.getZ(i)] }
      return best
    })
    for (const [, r] of inner) assert.ok(r < (style === 'sconce' ? .0585 : .0396), `${style} ${detail} ${r}`)
    if (style === 'sconce') assert.ok(inner[0][1] < .054 && inner[1][1] < .058, `${inner}`)
  }
})
