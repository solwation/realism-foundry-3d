import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { human, skinPicture } from '../src/people.js'
import { figurePart } from '../src/merged-figure.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const base = { hair: 'none', skeleton: 'humanoid' }
// A made-up drawing: two bars.
const bars = { width: 16, height: 24, data: Uint8Array.from({ length: 4*16*24 }, (_, i) => i % 4 < 3 ? 255 : (i >> 2) % 16 % 8 < 4 ? 230 : 0) }
const placed = (mesh, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)

test('a picture lies on the skin of the forearm however it turns, in parts and merged, at both levels of detail', () => {
  for (const o of [{ detail: 'high' }, { detail: 'low' }, { detail: 'low', meshes: 'merged' }, { detail: 'low', figure: 0, height: 1.5 }]) for (const side of ['left', 'right']) {
    const { root } = human({ ...base, ...o }), laid = skinPicture(root, { picture: bars, side }), what = JSON.stringify({ ...o, side })
    const mesh = root.getObjectByName('Skin') ?? root.getObjectByName('Figure'), { index, attributes: { position } } = mesh.geometry, { position: own, uv } = laid.geometry.attributes
    // The corner of the skin each of its corners was copied from.
    const from = Array.from({ length: own.count }, (_, n) => { let best = Infinity, at; for (const i of new Set(index.array)) { const d = (position.getX(i) - own.getX(n))**2 + (position.getY(i) - own.getY(n))**2 + (position.getZ(i) - own.getZ(n))**2; if (d < best) { best = d; at = i } } return at })
    for (const [x, z] of [[0, 0], [-.8, .4], [.5, -.6]]) {
      root.getObjectByName(side + 'Hand').rotation.set(x, 0, z)
      root.getObjectByName(side + 'LowerArm').rotation.set(2*x, .5, 0)
      root.updateMatrixWorld(true)
      from.forEach((i, n) => assert.ok(placed(laid, n).distanceTo(placed(mesh, i)) < .0006, what))
    }
    const reach = k => { const all = Array.from({ length: uv.count }, (_, i) => uv.getComponent(i, k)); return Math.min(...all) < 0 && Math.max(...all) > 1 }
    assert.ok(reach(0) && reach(1), 'all of the picture shows ' + what)
    assert.ok(own.getX(0)*(side === 'left' ? 1 : -1) > 0, what)
  }
})

test('the picture is the host\'s: its colour and its clear parts, kept in a GLB', async () => {
  installCanvas()
  const { root } = human({ ...base, detail: 'low', meshes: 'merged' }), before = Uint8Array.from(bars.data), laid = skinPicture(root, { picture: bars, colour: '#252b33' }), { map, color } = laid.material
  assert.deepEqual(bars.data, before)
  assert.equal(color.getHexString(), '252b33')
  const alpha = (x, y) => map.image.data[4*(16*y + x) + 3]
  assert.deepEqual([alpha(2, 5), alpha(6, 5), alpha(0, 5), alpha(2, 23)], [230, 0, 0, 0])
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(await new GLTFExporter().parseAsync(root, { binary: true }), '')
  const kept = figurePart(scene, 'Skin_picture') ?? figurePart(scene, 'Skin picture')
  assert.ok(kept.isSkinnedMesh && kept.material.transparent && kept.material.map)
  assert.deepEqual(kept.geometry.attributes.position.array, laid.geometry.attributes.position.array)
})

test('no picture under a sleeve, and wrong requests are refused', () => {
  assert.equal(skinPicture(human({ ...base, top: 'button-up', shirt: 'white', sleeves: 'long' }).root, { picture: bars }), null)
  const { root } = human({ ...base, detail: 'low' }), count = root.children.length
  for (const o of [{ side: 'both' }, { colour: 'red' }, { from: .5, to: .5 }, { width: 9 }, { turn: NaN }, { place: 1 }, { picture: { ...bars, width: 15 } }, { picture: undefined }]) assert.throws(() => skinPicture(root, { picture: bars, ...o }), RangeError, JSON.stringify(o))
  assert.throws(() => skinPicture(human({ hair: 'none' }).root, { picture: bars }), RangeError)
  assert.equal(root.children.length, count)
})
