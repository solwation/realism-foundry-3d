import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clock } from '../src/objects.js'
import catalog from '../catalog.json' with { type: 'json' }
import { modelHash, readModel } from '../tools/share.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const saved = catalog.saved.filter(entry => entry.kind === 'clock')

function check(root, { diameter, depth = .04, second = 30, glass = 'domed' }) {
  root.updateMatrixWorld(true)
  const bounds = name => new Box3().setFromObject(name ? root.getObjectByName(name) : root, true)
  const { min, max } = bounds()
  for (const axis of ['x', 'y']) {
    near(min[axis], -diameter / 2)
    near(max[axis], diameter / 2)
  }
  near(min.z, 0)
  near(max.z, depth)
  const face = bounds('Dial'), arbor = bounds('Arbor'), cap = bounds('Pivot')
  assert.ok(bounds('Case').max.z < face.min.z && face.max.z < depth / 2)
  near(arbor.min.z, face.max.z)
  near(arbor.max.z, cap.min.z)
  const marks = [bounds('Numerals'), bounds('Index-0')]
  for (const mark of marks) assert.ok(mark.max.z > face.max.z)
  let top = Math.max(...marks.map(mark => mark.max.z))
  assert.equal(!!root.getObjectByName('Second'), second !== null)
  for (const name of second === null ? ['Hour', 'Minute'] : ['Hour', 'Minute', 'Second']) {
    const { min, max } = bounds(name)
    assert.ok(top < min.z && min.z < max.z, name)
    top = max.z
  }
  assert.ok(top < cap.min.z && cap.min.z < cap.max.z)
  const cover = root.getObjectByName('Glass')
  assert.equal(!!cover, glass === 'domed')
  if (cover) {
    const { min, max } = bounds('Glass')
    assert.ok(cap.max.z < min.z && min.z < max.z && max.z < depth)
    assert.ok(cover.material.transparent && cover.material.opacity < 1 && !cover.material.depthWrite)
  }
}

test('the hands clear each other, the dial and optional glass even at midnight', () => {
  for (const rim of ['brass', 'walnut']) for (const diameter of [.08, 3]) {
    for (const depth of [.005, diameter / 2]) for (const glass of ['domed', 'none']) {
      const options = { diameter, depth, rim, glass, second: glass === 'domed' ? 0 : null }
      const { root, setTime } = clock(options)
      setTime(0, 0, 0)
      check(root, options)
    }
  }
  for (const glass of [null, true, 'flat']) assert.throws(() => clock({ glass }), /glass/)
})

test('the saved GLBs retain the moving parts and the recessed face', async () => {
  for (const { path, options } of saved) {
    const bytes = readFileSync(new URL('../' + path, import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
    check(scene, options)
  }
})

test('earlier clock links use domed glass and new links can omit it', () => {
  const old = structuredClone(catalog)
  delete old.recipes.clock.parameters.glass
  for (const entry of [...old.saved.filter(e => e.kind === 'clock'), null]) {
    const hash = modelHash(old, 'clock', entry?.options ?? { second: null, hour: 21 }, entry)
    const previous = readModel(old, hash)
    assert.deepEqual(readModel(catalog, hash), { ...previous, options: { ...previous.options, glass: 'domed' } })
  }
  const hash = modelHash(catalog, 'clock', { glass: 'none' })
  assert.equal(readModel(catalog, hash).options.glass, 'none')
})
