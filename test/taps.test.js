import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { taps } from '../src/taps.js'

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
      if (Math.abs(v.y) > 1e-6 || v.length() > .011) continue
      assert.ok(v.length() > .0079)
      if (Math.abs(v.length() - .01) < 1e-6) rim++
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
