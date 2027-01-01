import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { child, human, humanActions, humanFace } from '../src/people.js'
import { figurePart } from '../src/merged-figure.js'
import { installCanvas } from '../tools/node-canvas.js'

installCanvas()
const dressed = { skeleton: 'humanoid', expressions: 'live', top: 'button-up', shirt: 'white', shoeStyle: 'trainers' }
const glb = root => new GLTFExporter().parseAsync(root, { binary: true })
const triangles = root => root.children.reduce((sum, mesh) => sum + (mesh.isMesh ? mesh.geometry.index.count/3 : 0), 0)

for (const make of [human, child]) {
  test(make.name + ' at medium detail keeps the eyes and face while reducing triangles and GLB size', async () => {
    const [high, medium, low] = ['high', 'medium', 'low'].map(detail => make({ ...dressed, detail }).root)
    for (const name of ['Eyes', 'Lashes', 'Mouth', 'Bristles']) {
      const [a, b] = [high, medium].map(r => r.getObjectByName(name).geometry)
      assert.deepEqual(a.attributes.position.array, b.attributes.position.array, name)
      assert.deepEqual(a.index.array, b.index.array, name)
    }
    const [a, b] = [high, medium].map(r => r.getObjectByName('Skin'))
    assert.deepEqual(a.morphTargetDictionary, b.morphTargetDictionary)
    for (const i of Object.values(a.morphTargetDictionary)) {
      assert.deepEqual(a.geometry.morphAttributes.position[i].array, b.geometry.morphAttributes.position[i].array)
    }
    for (const name of ['Shirt', 'Trousers', 'Shoes']) {
      const [a, b] = [medium, low].map(r => r.getObjectByName(name).geometry)
      assert.deepEqual(a.index.array, b.index.array, name)
    }
    const sizes = []
    for (const root of [high, medium, low]) sizes.push((await glb(root)).byteLength)
    for (const [a, b, c] of [sizes, [high, medium, low].map(triangles)]) assert.ok(a > b && b > c, [a, b, c].join(', '))
  })

  test(make.name + ' at medium detail keeps a live face through poses and GLB in either mesh layout', async () => {
    for (const meshes of ['parts', 'merged']) {
      const { root } = make({ ...dressed, detail: 'medium', meshes, weight: -1 })
      const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(await glb(root), '')
      assert.equal(Boolean(scene.getObjectByName('Figure')), meshes === 'merged')
      for (const name of ['Skin', 'Eyes', 'Lashes', 'Mouth']) assert.ok(figurePart(scene, name))
      for (const model of [root, scene]) {
        const face = humanFace(model)
        face.set({ smile: .8, speech: .3, blink: .4 })
        face.look(.2, -.1)
        for (const action of humanActions(model)) {
          action.sample(.75*action.duration)
          assert.equal(face.get().smile, .8)
          assert.equal(face.get().blink, .4)
          assert.equal(face.get().speech, .3)
          const { min, max } = new Box3().setFromObject(model, true)
          assert.ok([...min, ...max].every(Number.isFinite))
        }
      }
    }
  })
}
