import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { movingParts } from '../site/parts.js'
import { animations } from '../site/playback.js'
import { escooter } from '../src/escooter.js'
import { loftBed } from '../src/loft-bed.js'
import { secretary } from '../src/secretary.js'
import { fridge } from '../src/storage.js'
import { wardrobe } from '../src/wardrobe.js'

const models = [
  ['fridge', fridge, {}, ['Door']], ['escooter', escooter, {}, ['Hatch']], ['escooter', escooter, { hatch: 1 }, ['Hatch']],
  ['secretary', secretary, {}, ['Flap', 'Door']], ['secretary', secretary, { flap: 1, door: 0 }, ['Flap', 'Door']],
  ['wardrobe', wardrobe, { left: 0, right: 1 }, ['LeftDoor', 'RightDoor']], ['loftBed', loftBed, {}, ['Duvet']]
]
/** Where everything stands, as points on every node and how far its morphs have come. */
function pose(root) {
  root.updateMatrixWorld(true)
  const out = []
  root.traverse(node => { out.push(...new Vector3(.3, .2, .1).applyMatrix4(node.matrixWorld)); if (node.morphTargetInfluences) out.push(...node.morphTargetInfluences) })
  return out
}
const off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))

test('every part goes to both ends by itself and back to where it was made, also in a saved file', async () => {
  installCanvas()
  for (const [kind, make, options, names] of models) {
    const { root } = make(options), bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    for (const model of [root, scene]) {
      const start = pose(model), parts = movingParts(kind, options, model), what = kind + JSON.stringify(options)
      assert.deepEqual(parts.map(part => part.name), names, what)
      for (const { name, label, node, rest, states, set } of parts) {
        assert.ok(label && states.length === 2 && node === model.getObjectByName(name))
        set(0)
        const shut = pose(model)
        set(1)
        assert.ok(off(pose(model), shut) > .05, name + ' moves ' + what)
        set(rest)
        assert.ok(off(pose(model), start) < 1e-5, name + ' comes back ' + what)
      }
    }
  }
})

test('the list of animations moves the same parts as a click, from where they stand', () => {
  for (const [kind, make, options] of models) {
    const made = make(options), start = pose(made.root), parts = movingParts(kind, options, made.root)
    for (const { rest, set } of parts) set(rest > .5 ? 0 : 1)
    const other = pose(made.root)
    for (const { rest, set } of parts) set(rest)
    const demo = animations(kind, options, made).find(({ name }) => /^Open|^Service|^Make/.test(name))
    demo.sample(0)
    assert.ok(off(pose(made.root), start) < 1e-5, kind)
    demo.sample(2)
    assert.ok(off(pose(made.root), other) < 1e-5, kind)
    demo.reset()
    assert.ok(off(pose(made.root), start) < 1e-5, kind)
  }
  assert.deepEqual(movingParts('glass', {}, fridge().root), [])
})
