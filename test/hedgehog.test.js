import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readFileSync } from 'node:fs'
import { hedgehog } from '../src/hedgehog.js'

const size = root => new Box3().setFromObject(root, true).getSize(new Vector3())
for (const detail of ['full', 'light']) test('hedgehog on the lawn at ' + detail, () => {
  const { root, mesh, seek, mouth } = hedgehog({ detail })
  assert.equal(mesh.skeleton.bones.length, 13)
  assert.equal(root.animations.length, 9)
  assert.ok(mesh.geometry.index.count/3 < (detail === 'light' ? 7000 : 24000))
  assert.ok(Math.abs(size(root).z - .22) < .006)
  for (const { name } of root.animations) for (let i = 0; i <= 32; i++) {
    seek(name, i/32)
    const floor = new Box3().setFromObject(root, true).min.y
    assert.ok(Math.abs(floor) < .0005, name + ' ' + i + ': ' + floor)
  }
  seek('eat', .25)
  const low = mouth.getWorldPosition(new Vector3()).y
  assert.ok(low > 0 && low < .005)
  seek('eat', .75)
  assert.ok(mouth.getWorldPosition(new Vector3()).y > low + .02)
  seek('curl', 1)
  const ball = size(root)
  assert.ok(ball.z < .14 && ball.x > .12 && ball.y > .12)
  assert.equal(mesh.morphTargetInfluences[0], 1)
  seek('uncurl', 1)
  assert.equal(mesh.morphTargetInfluences[0], 0)
  assert.throws(() => seek('walk', -1))
  assert.throws(() => hedgehog({ detail: 'mini' }))
})

test('the saved hedgehog curls, rests and walks again on its original skeleton', async () => {
  const bytes = readFileSync(new URL('../examples/hedgehog.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  assert.ok(scene.getObjectByName('Mouth'))
  const mixer = new AnimationMixer(scene)
  for (const [name, short] of [['curl', true], ['ball', true], ['uncurl', false], ['walk', false]]) {
    const clip = animations.find(a => a.name === name)
    mixer.stopAllAction()
    mixer.clipAction(clip).play()
    mixer.update(clip.duration*.99)
    scene.updateMatrixWorld(true)
    assert.equal(size(scene).z < .14, short, name)
  }
})
