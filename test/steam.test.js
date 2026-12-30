import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { espresso, espressoSteam } from '../src/espresso.js'
import { animations } from '../site/playback.js'

test('both steam outlets follow the moved machine and swivel, with independent clocks and cleanup', () => {
  for (const options of [{ width:.28, height:.21, segments:12 }, { width:.9, height:.32, segments:96 }]) {
    const { root, points } = espresso(options)
    root.position.set(1, 2, -3)
    root.rotation.set(.16, 1, -.2)
    root.scale.setScalar(1.3)
    for (const wand of [1, 2]) {
      const light = options.segments === 12
      const action = espressoSteam(root, { wand, light })
      const joint = root.getObjectByName('Wand-' + wand)
      const tip = new Vector3(...points.wands[wand - 1]).sub(joint.position)
      assert.ok(!root.getObjectByName('Steam'))
      action.sample(.5)
      const jet = joint.getObjectByName('Steam')
      assert.equal(jet.geometry.instanceCount, light ? 22 : 38)
      for (const angle of [0, -.5, .6]) {
        joint.rotation.z = angle
        action.sample(2)
        assert.ok(jet.getWorldPosition(new Vector3()).distanceTo(joint.localToWorld(tip.clone())) < 1e-7)
      }
      let disposed = 0
      for (const part of [jet.geometry, jet.material]) part.addEventListener('dispose', () => disposed++)
      action.reset()
      action.reset()
      assert.equal(disposed, 2)
      assert.ok(!root.getObjectByName('Steam'))
      action.sample(0)
      assert.notEqual(root.getObjectByName('Steam'), jet)
      action.reset()
    }
    assert.throws(() => espressoSteam(root, { wand:3 }), RangeError)
  }
})

test('Steam is optional after GLB reload and independent of a second machine', async () => {
  const bytes = readFileSync(new URL('../examples/espresso.glb', import.meta.url))
  const { scene: root, animations: clips } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const action = reduced => animations('espresso', {}, { root, clips }, reduced).find(a => a.name === 'Steam')
  assert.equal(action(true), undefined)
  const first = action(false), other = espresso().root, second = espressoSteam(other)
  assert.equal(first.source, 'Library action')
  first.sample(1)
  second.sample(.25)
  assert.equal(root.getObjectByName('Steam').material.uniforms.seconds.value, 1)
  first.reset()
  assert.equal(root.getObjectByName('Steam'), undefined)
  assert.equal(other.getObjectByName('Steam').material.uniforms.seconds.value, .25)
  second.reset()
})
