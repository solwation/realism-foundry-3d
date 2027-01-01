import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pony } from '../src/pony.js'

test('pony sizes and coats use one rig and the muzzle reaches grazing height', () => {
  let names
  for (const detail of ['full', 'light']) {
    for (const [size, coat, height] of [
      ['small', 'grey', 1.12],
      ['medium', 'bay', 1.32],
      ['large', 'chestnut', 1.46],
    ]) {
      const { root, body, skeleton } = pony({ detail, coat, size, pose: 'graze' })
      names ??= skeleton.bones.map((b) => b.name)
      assert.equal(names.length, 22)
      assert.deepEqual(
        skeleton.bones.map((b) => b.name),
        names,
      )
      assert.equal(root.scale.x, height / 1.32)
      assert.ok(body.geometry.index.count / 3 <= (detail === 'light' ? 3200 : 10000))
      let low = Infinity
      for (let i = 0; i < body.geometry.attributes.position.count; i++) {
        if (names[body.geometry.attributes.skinIndex.getX(i)] === 'Joint_Head')
          low = Math.min(low, body.getVertexPosition(i, new Vector3()).y)
      }
      assert.ok(low >= 0 && low < 0.02, low)
    }
  }
})

test('in-place pony loops stay near the ground and close cleanly', () => {
  for (const pose of ['look', 'walk', 'trot', 'graze', 'rest']) {
    const { root } = pony({ pose, detail: 'light' })
    const mixer = new AnimationMixer(root)
    const [clip] = root.animations
    mixer.clipAction(clip).play()
    for (const track of clip.tracks)
      for (let j = 0; j < 4; j++) assert.ok(Math.abs(track.values[j] - track.values.at(j - 4)) < 1e-6)
    for (let i = 0; i < 24; i++) {
      mixer.setTime((clip.duration * i) / 24)
      root.updateMatrixWorld(true)
      const y = new Box3().setFromObject(root, true).min.y
      assert.ok(y >= -0.003 && y < 0.04, pose + ' ' + y)
    }
  }
})

test('the exported winter rug follows the body and the walk drives the knees', async () => {
  const bytes = readFileSync(new URL('../examples/pony.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  const rug = scene.getObjectByName('WinterBlanket')
  assert.equal(rug.parent, scene.getObjectByName('Joint_Body'))
  const knee = scene.getObjectByName('Joint_Knee_Front_L')
  const q = knee.quaternion.clone()
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  mixer.update(0.3)
  assert.ok(knee.quaternion.angleTo(q) > 0.3)
})
