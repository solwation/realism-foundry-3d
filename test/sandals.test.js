import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { child, human, humanActions } from '../src/people.js'
import { installCanvas } from '../tools/node-canvas.js'
import { pixelRows } from '../ci/pixels.js'

const bounds = mesh => new Box3().setFromObject(mesh, true)
const near = (a, b, tol = .00001) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`)

function check(root, scale) {
  const sandal = root.getObjectByName('Shoes'), foot = root.getObjectByName('Instep'), sole = root.getObjectByName('Soles')
  assert.equal(sandal.material.name, 'sandals')
  assert.equal(foot.material.name, 'skin')
  const bed = bounds(sole), skin = bounds(foot)
  near(bed.min.y, 0)
  near(bed.max.y, .018*scale)
  near(skin.min.y, bed.max.y - .001*scale)
  assert.ok(bed.max.z > skin.max.z && skin.max.z > bounds(sandal).max.z + .02*scale)
  // Look straight down near each big toe. The exposed skin must come
  // first and the sole must continue underneath it to the toe edge.
  for (const sign of [-1, 1]) {
    const { position } = foot.geometry.attributes
    let tip = new Vector3(0, 0, -Infinity)
    for (let i = 0; i < position.count; i++) {
      const v = foot.getVertexPosition(i, new Vector3())
      if (v.x*sign > 0 && v.z > tip.z) tip = v
    }
    const ray = new Raycaster(new Vector3(tip.x, .2, tip.z - .008*scale), new Vector3(0, -1, 0))
    const hits = ray.intersectObjects([foot, sandal, sole])
    assert.equal(hits[0]?.object.name, 'Instep')
    assert.ok(hits.some(hit => hit.object === sole))
    // Crossing the foot lengthwise at this toe should meet the two
    // straps, with a patch of exposed skin between them.
    for (const [share, name] of [[.575, 'Shoes'], [.67, 'Instep'], [.765, 'Shoes']]) {
      ray.ray.origin.z = skin.min.z + share*(skin.max.z - skin.min.z)
      assert.equal(ray.intersectObjects([foot, sandal])[0]?.object.name, name)
    }
    const ankle = root.getObjectByName(sign > 0 ? 'leftFoot' : 'rightFoot').getWorldPosition(new Vector3())
    ankle.y += .02*scale
    const band = new Raycaster(ankle, new Vector3(sign, 0, 0)).intersectObject(sandal)
    assert.ok(band.length && band[0].distance < .07*scale)
  }
}

test('sandals leave both toes exposed, sit on a closed sole and follow the foot through GLB', async () => {
  installCanvas()
  for (const [make, height, seat, options] of [
    [human, 1.75, .45, { shoeEU: 42, shoes: '#8a4c26' }],
    [child, 1, .28, { age: 4, shoeSize: .92, shoes: 'wine' }]
  ]) for (const detail of ['high', 'low']) {
    const { root } = make({ ...options, height, detail, bottom: 'shorts', shoeStyle: 'sandals', skeleton: 'humanoid' })
    check(root, height/1.75)
    for (const action of humanActions(root, { seat })) {
      for (const t of [.125, .25, .75, 1]) {
        action.sample(t*action.duration)
        root.updateMatrixWorld(true)
        const floor = bounds(root.getObjectByName('Soles')).min.y
        assert.ok(floor > -.0015)
        assert.ok(bounds(root.getObjectByName('Instep')).min.y > floor)
      }
      action.reset()
    }
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    check(scene, height/1.75)
  }
})
