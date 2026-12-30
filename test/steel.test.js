import test from 'node:test'
import assert from 'node:assert/strict'
import { SRGBColorSpace, RepeatWrapping } from 'three'
import { material } from '../src/materials.js'
import { shaker, jigger, scoop, strainer, spoon } from '../src/objects.js'
import { espresso, jug } from '../src/espresso.js'
import { taps } from '../src/taps.js'
import { oktoberfest } from '../src/oktoberfest.js'

test('steel keeps the plain finish, with deterministic directional and polished options', () => {
  const plain = material('steel')
  assert.equal(plain.color.getHex(), 0xa2adb2)
  assert.equal(plain.roughness, .31)
  assert.equal(plain.map, null)
  const brushed = material('steel', { resolution: 128 })
  const polished = material('steel', { resolution: 128, polish: 'polished' })
  assert.equal(brushed.map.colorSpace, SRGBColorSpace)
  assert.equal(brushed.map.wrapS, RepeatWrapping)
  assert.equal(brushed.roughnessMap.wrapT, RepeatWrapping)
  assert.equal(brushed.roughnessMap, brushed.metalnessMap)
  assert.deepEqual(brushed.map.image.data, material('steel', { resolution: 128 }).map.image.data)
  assert.throws(() => material('steel', { resolution: 128, polish: 'paint' }), RangeError)
  const data = brushed.roughnessMap.image.data
  let along = 0, across = 0
  for (let i = 0; i < data.length; i += 4) {
    assert.equal(data[i + 2], 255)
    assert.ok(polished.roughnessMap.image.data[i + 1] < data[i + 1])
    along += Math.abs(data[i + 1] - data[(i + 5) % data.length])
    across += Math.abs(data[i + 1] - data[(i + 513) % data.length])
  }
  assert.ok(across > 2 * along)
})

test('shaker grain follows the turning at the same pitch, with a continuous seam and poles', () => {
  for (const height of [.12, .2165, .36]) {
    const { geometry } = shaker({ height }).root.getObjectByName('Tin')
    const { position: p, uv } = geometry.attributes, rows = geometry.parameters.points.length
    for (let i = 0; i < rows; i++) {
      const j = p.count - rows + i
      assert.ok(Math.abs(uv.getX(i) - uv.getX(j)) < 1e-6)
      assert.ok(Math.abs(uv.getY(i) - uv.getY(j)) < 1e-6)
      if (!i) continue
      const length = Math.hypot(p.getY(i) - p.getY(i - 1), p.getZ(i) - p.getZ(i - 1))
      assert.ok(Math.abs((uv.getY(i) - uv.getY(i - 1)) * .064 - length) < 1e-6)
    }
    for (let j = 0; j < p.count; j += rows) {
      assert.ok(uv.getX(j) === 0)
      assert.ok(Math.abs(uv.getY(j + 3) - uv.getY(3)) < 1e-6)
    }
  }
})

test('equipment maps only its full-detail steel, preserving cheaper variants and other finishes', () => {
  for (const [factory, part] of [[jug, 'Body'], [espresso, 'Housing'], [shaker, 'Tin'], [jigger, 'Measure'],
    [scoop, 'Grip'], [strainer, 'Plate'], [spoon, 'Twist'], [taps, 'Tray'], [oktoberfest, 'Lid']]) {
    const options = factory === spoon ? { style: 'bar' } : {}
    const high = factory(options).root.getObjectByName(part)
    const low = factory({ ...options, detail: 'low', segments: 16 }).root.getObjectByName(part)
    assert.equal(high.material.map.image.width, 128)
    assert.ok(high.geometry.attributes.uv.array.every(Number.isFinite))
    assert.equal(low.material.map, null)
    assert.equal(low.material.roughnessMap, null)
  }
  for (const finish of ['glass', 'brass']) {
    assert.equal(shaker({ finish }).root.getObjectByName('Tin').material.map, null)
  }
})
