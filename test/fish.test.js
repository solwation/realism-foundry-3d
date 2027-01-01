import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Vector3 } from 'three'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fish } from '../src/fish.js'
import catalog from '../catalog.json' with { type: 'json' }

test('a host can drive both densities from an absolute phase without moving the mouth', () => {
  const params = catalog.recipes.fish.parameters
  for (const species of params.species.enum) for (const detail of params.detail.enum) {
    for (const pose of params.pose.enum) {
      const { mesh, root, bend, grip } = fish({ species, detail, pose })
      const g = mesh.geometry
      assert.ok(g.index.count / 3 <= (detail === 'light' ? 520 : 5600))
      assert.equal(root.animations.length, pose === 'hang' ? 0 : 1)
      const point = i => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)
      const nose = g.attributes.position.array.findIndex((v,i) => i % 3 === 2 && v === g.boundingBox.max.z && g.attributes.position.array[i-2] === 0 && g.attributes.position.array[i-1] === 0)
      const tail = g.attributes.position.array.findIndex((v,i) => i % 3 === 2 && v === g.boundingBox.min.z)
      const still = point(Math.floor(tail / 3))
      bend(2)
      assert.ok(point(Math.floor(nose / 3)).distanceTo(grip) < 1e-6)
      assert.ok(point(Math.floor(tail / 3)).distanceTo(still) > .01)
      bend(1, 0)
      assert.ok(point(Math.floor(tail / 3)).distanceTo(still) < 1e-7)
      assert.throws(() => bend(NaN))
    }
  }
})

test('the saved perch carries a working swim clip', async () => {
  const data = readFileSync(new URL('../examples/perch.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  mixer.setTime(animations[0].duration / 4)
  const fish = scene.getObjectByName('RiverFish')
  assert.ok(Math.abs(fish.morphTargetInfluences[1] - 1) < 1e-6)
})
