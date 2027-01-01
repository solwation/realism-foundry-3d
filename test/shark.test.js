import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shark } from '../src/shark.js'

test('the shark keeps its head at the hinge during a tail beat', () => {
  for (const detail of ['light', 'full']) {
    const { root, body, lower, bend, setJaw } = shark({ detail })
    const points = body.geometry.attributes.position
    assert.ok(Math.abs(new Box3().setFromObject(root, true).getSize(new Vector3()).x - 3.2) < 1e-5)
    assert.ok((points.count > 0) && (body.geometry.index.count + lower.geometry.index.count) / 3 <=
      (detail === 'light' ? 1600 : 9200))
    const pivot = lower.position.clone()
    setJaw(1)
    assert.ok(lower.rotation.x > .7)
    bend(1.1)
    let moved = 0
    for (let i = 0; i < points.count; i++) {
      const offset = body.getVertexPosition(i, new Vector3()).distanceTo(new Vector3().fromBufferAttribute(points, i))
      if (points.getZ(i) >= .8) assert.ok(offset < 1e-6)
      moved = Math.max(moved, offset)
    }
    assert.ok(moved > .15)
    setJaw(0)
    assert.ok(lower.rotation.x < 0 && lower.position.equals(pivot))
    assert.throws(() => setJaw(1.01))
    assert.throws(() => bend(NaN))
  }
})

test('the exported shark can bite while swimming', async () => {
  const data = readFileSync(new URL('../examples/shark.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')
  const mixer = new AnimationMixer(scene)
  for (const clip of animations) mixer.clipAction(clip).play()
  mixer.setTime(.4)
  assert.ok(scene.getObjectByName('LowerJaw').rotation.x > .7)
  assert.ok(scene.getObjectByName('Shark').morphTargetInfluences[1] > .9)
  mixer.setTime(.9)
  assert.ok(scene.getObjectByName('LowerJaw').rotation.x < 0)
})
