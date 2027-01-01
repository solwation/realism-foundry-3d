import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, InstancedMesh, Matrix4, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { butterfly } from '../src/butterfly.js'
import { mussel } from '../src/mussel.js'
const bounds = (root) => new Box3().setFromObject(root, true)
const size = (root) => bounds(root).getSize(new Vector3())
test('butterflies fold both wings without moving the head or changing the wing length', () => {
  for (const detail of ['light', 'full'])
    for (const [species, span] of [
      ['brimstone', 0.056],
      ['peacock', 0.06],
      ['tortoiseshell', 0.05],
    ]) {
      const { root, mesh, fold } = butterfly({ species, detail })
      assert.ok(Math.abs(size(root).x - span) < 1e-6)
      const p = mesh.geometry.attributes.position
      assert.ok(p.count / 3 <= (detail === 'light' ? 380 : 770))
      const point = (i) => mesh.getVertexPosition(i, new Vector3())
      const head = point(p.count - 1)
      const edge = () => point(3).distanceTo(point(4))
      const length = edge()
      for (const amount of [0.25, 0.5, 1]) {
        fold(amount)
        assert.ok(point(p.count - 1).equals(head))
        assert.ok(Math.abs(edge() - length) < 1e-7)
      }
      assert.ok(size(root).x < span * 0.16 && size(root).y > span * 0.45)
      assert.throws(() => fold(-1))
      assert.throws(() => fold(NaN))
    }
})
test('the exported butterfly opens halfway through the flap loop', async () => {
  const b = readFileSync(new URL('../examples/butterfly.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    '',
  )
  const mixer = new AnimationMixer(scene)
  const [clip] = animations
  mixer.clipAction(clip).play()
  mixer.update(0)
  assert.ok(size(scene).x < 0.01)
  mixer.update(clip.duration / 2)
  assert.ok(size(scene).x > 0.059)
})
test('a bed of 64 mussels shares one geometry and material per pose and detail', () => {
  for (const detail of ['light', 'full'])
    for (const pose of ['shut', 'ajar']) {
      const { mesh, root } = mussel({ pose, detail })
      const g = mesh.geometry
      const n = g.attributes.normal
      for (let i = 0; i < n.count; i++) assert.ok(Math.abs(new Vector3().fromBufferAttribute(n, i).length() - 1) < 1e-5)
      assert.equal(mesh.material.map, null)
      assert.ok((g.index ?? g.attributes.position).count / 3 <= (detail === 'light' ? 400 : 3010))
      assert.ok(Math.abs(bounds(root).min.y) < 1e-6)
      if (pose === 'shut') assert.ok(Math.abs(size(root).x - 0.075) < 1e-6)
      else assert.ok(size(root).y > 0.04)
      const bed = new InstancedMesh(g, mesh.material, 64)
      for (let i = 0; i < 64; i++)
        bed.setMatrixAt(i, new Matrix4().makeTranslation((i % 8) * 0.1, 0, Math.floor(i / 8) * 0.1))
      bed.computeBoundingBox()
      assert.ok(bed.boundingBox.max.x > 0.73)
    }
})
