import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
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
      for (let j = 0; j < track.getValueSize(); j++)
        assert.ok(Math.abs(track.values[j] - track.values.at(j - track.getValueSize())) < 1e-6)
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
  const { scene, animations } = await new GLTFLoader().register(pixelRows).parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  const rug = scene.getObjectByName('WinterBlanket')
  assert.equal(scene.getObjectByName('PonyMesh').parent.userData.stride, 0.84)
  assert.equal(rug.parent, scene.getObjectByName('Joint_Body'))
  const knee = scene.getObjectByName('Joint_Knee_Front_L')
  const q = knee.quaternion.clone()
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  mixer.update(0.3)
  assert.ok(knee.quaternion.angleTo(q) > 0.3)
})

test('each build has one closed hide with no exposed boundary at shoulders or hips', () => {
  for (const build of ['gotland', 'shetland', 'riding', 'foal'])
    for (const detail of ['full', 'light']) {
      const { root, body, skeleton } = pony({ build, detail, season: 'winter', pose: 'graze' })
      const {
        index,
        attributes: { position, skinWeight, normal },
      } = body.geometry
      assert.equal(root.getObjectByName('PonyDetails').skeleton, skeleton)
      const meshes = root.children.filter((child) => child.isMesh)
      assert.equal(meshes.length, 2)
      const triangles = meshes.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0)
      assert.ok(triangles <= (detail === 'light' ? 4800 : 19000))
      const edges = new Map()
      for (let i = 0; i < index.count; i++) {
        const a = index.getX(i),
          b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
        const key = Math.min(a, b) * position.count + Math.max(a, b)
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
      assert.ok([...edges.values()].every((n) => n === 2))
      for (let i = 0; i < position.count; i++) {
        assert.ok(
          Math.abs(skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i) - 1) < 1e-6,
        )
        assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
      }
      assert.ok(new Box3().setFromObject(root, true).min.y >= -0.003)
    }
})

test('hoof contact follows host travel at keys and between keys', () => {
  for (const build of ['gotland', 'shetland', 'riding', 'foal'])
    for (const pose of ['walk', 'trot']) {
      const { root, stride } = pony({ build, pose, detail: 'light' })
      const [clip] = root.animations,
        mixer = new AnimationMixer(root),
        first = new Map()
      mixer.clipAction(clip).play()
      const trot = pose === 'trot'
      for (let i = 0; i < 96; i++) {
        mixer.setTime((clip.duration * i) / 96)
        root.updateMatrixWorld(true)
        for (const [n, label] of ['Front_L', 'Back_R', 'Front_R', 'Back_L'].entries()) {
          const foot = root.getObjectByName('Joint_Hoof_' + label)
          const phase = (i / 96 + (trot ? 0.75 + Math.floor(n / 2) / 2 : 0.8125 + n / 4)) % 1
          if (phase > (trot ? 0.5 : 0.625)) continue
          const world = foot.localToWorld(new Vector3(0, -foot.userData.rest.y, 0))
          const forward = world.z + phase * stride
          if (!first.has(label)) first.set(label, forward)
          assert.ok(Math.abs(forward - first.get(label)) < 0.0002)
          assert.ok(Math.abs(world.y) < 0.0006)
        }
      }
    }
})
