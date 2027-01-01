import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { bicycle, bicycleFleet, fullLock, poseCycle } from '../src/bicycle.js'
import { escooter, escooterFleet, scooterLock } from '../src/escooter.js'
import catalog from '../catalog.json' with { type: 'json' }

installCanvas()
const load = async bytes => (await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')).scene
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, a + ' vs ' + b)

function height(root, name) {
  const box = new Box3()
  root.getObjectByName(name).traverse(mesh => {
    if (mesh.isMesh && !mesh.name.endsWith('Spokes')) box.expandByObject(mesh, true)
  })
  return box.min.y
}

function checkMotion(model, scene) {
  const leg = scene.getObjectByName('Stand'), { start } = leg.userData
  const hinge = leg.position.clone(), original = leg.matrixWorld.clone()
  near(hinge.distanceTo(new Vector3(...model.pivots.stand.at)), 0)
  assert.equal(start, model.nodes.Stand.userData.start)
  assert.ok(leg.getObjectByName('Stand-Trim'))
  for (const stand of [0, .5, .9, 1, 0, 1, start]) {
    model.turn({ stand })
    poseCycle(scene, { stand })
    model.root.updateMatrixWorld(true)
    scene.updateMatrixWorld(true)
    near(leg.position.distanceTo(hinge), 0)
    leg.matrixWorld.elements.forEach((v, i) => near(v, model.nodes.Stand.matrixWorld.elements[i]))
    for (const wheel of ['RearWheel', 'FrontWheel']) near(height(scene, wheel), 0, .0005)
    const foot = height(scene, 'Stand')
    if (stand === 1) near(foot, 0, .0005)
    else assert.ok(foot > .005)
  }
  leg.matrixWorld.elements.forEach((v, i) => near(v, original.elements[i]))
}

for (const { name, kind, path, options } of catalog.saved.filter(s => ['bicycle', 'escooter'].includes(s.kind))) {
  test(name + ' saved stand follows the generator and resets without drift', async () => {
    const scene = await load(Uint8Array.from(readFileSync(new URL('../' + path, import.meta.url))).buffer)
    scene.updateMatrixWorld(true)
    checkMotion((kind === 'bicycle' ? bicycle : escooter)(options), scene)
  })
}

for (const [factory, fleet] of [[bicycle, bicycleFleet], [escooter, escooterFleet]]) {
  test(factory.name + ' light models keep stand motion after export and the same fleet draws', async () => {
    for (const detail of ['low', 'far']) {
      const model = factory({ detail, stand: 'down' })
      const scene = await load(await new GLTFExporter().parseAsync(model.root, { binary: true }))
      scene.updateMatrixWorld(true)
      checkMotion(model, scene)
      const layers = stand => fleet({ detail, stand }).layers.map(layer => layer.name)
      assert.deepEqual(layers('down'), layers('none'))
    }
  })

  test(factory.name + ' omitted legs stay absent and invalid poses are rejected', () => {
    for (const options of [{ detail: 'low', stand: 'none' }, { detail: 'far', stand: 'folded' }]) {
      const { root, turn } = factory(options)
      turn({ stand: 1 })
      assert.equal(root.getObjectByName('Stand'), undefined)
      near(root.rotation.x, 0)
      for (const stand of [-1, 1.1, NaN, 'down']) assert.throws(() => turn({ stand }), RangeError)
    }
  })
}

test('the wheel holder supports the upright bicycle independently of its stand', () => {
  const { root, turn } = bicycle({ detail: 'low', stand: 'wheel-rack' })
  root.updateMatrixWorld(true)
  const rail = height(root, 'WheelRack')
  turn({ stand: 1, steer: fullLock })
  root.updateMatrixWorld(true)
  near(root.rotation.x, 0)
  near(height(root, 'WheelRack'), rail)
  near(rail, 0, .0005)
  near(height(root, 'FrontWheel'), 0, .0005)
  assert.ok(height(root, 'Stand') > .02)
})

test('the folded scooter foot clears the underside of the deck', () => {
  for (const detail of ['high', 'low', 'far']) {
    const { turn, nodes } = escooter({ detail, stand: 'down' })
    turn({ stand: 0 })
    nodes.Stand.updateWorldMatrix(true, true)
    const p = new Vector3(), leg = nodes.Stand.children[0]
    const { position } = leg.geometry.attributes
    let tips = 0
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(leg.matrixWorld)
      if (p.x > -.14) continue
      assert.ok(p.y < .082 && p.z < -.084)
      tips++
    }
    assert.ok(tips)
  }
})

test('stand reset preserves the placement of a loaded vehicle under a host transform', async () => {
  for (const name of ['bicycle', 'bicycle-basket', 'escooter']) {
    const scene = await load(Uint8Array.from(readFileSync(new URL('../examples/' + name + '.glb', import.meta.url))).buffer)
    scene.position.set(1, -.4, 3)
    scene.scale.setScalar(.6)
    scene.rotation.set(.1, -.8, .2)
    scene.updateMatrixWorld(true)
    const leg = scene.getObjectByName('Stand'), original = leg.matrixWorld.clone()
    const { start } = leg.userData
    for (let i = 0; i < 4; i++) {
      poseCycle(scene, { stand: 1 - start })
      poseCycle(scene, { stand: start })
    }
    scene.updateMatrixWorld(true)
    leg.matrixWorld.elements.forEach((v, i) => near(v, original.elements[i]))
  }
})

test('both tyres and the lowered stand touch at either lock, also after loading and posing', async () => {
  for (const [factory, lock] of [[bicycle, fullLock], [escooter, scooterLock]]) {
    for (const detail of ['high', 'low', 'far']) {
      const model = factory({ detail, stand: 'down', steer: 1 })
      const scene = await load(await new GLTFExporter().parseAsync(model.root, { binary: true }))
      for (const root of [model.root, scene]) {
        const parked = down => {
          root.updateMatrixWorld(true)
          const feet = ['RearWheel', 'FrontWheel', ...down ? ['Stand'] : []].map(name => height(root, name))
          near(Math.min(...feet), 0, 1e-5)
          for (const h of feet) near(h, 0, .0005)
        }
        parked(true)
        const leg = root.getObjectByName('Stand'), original = leg.matrixWorld.clone()
        for (const steer of [-lock, 0, lock/2, lock]) {
          poseCycle(root, { steer })
          parked(true)
          poseCycle(root, { stand: 0 })
          parked(false)
          poseCycle(root, { stand: .999 })
          parked(false)
          const lean = leg.parent.rotation.x
          poseCycle(root, { stand: 1 })
          parked(true)
          near(leg.parent.rotation.x, lean, .001)
        }
        leg.matrixWorld.elements.forEach((v, i) => near(v, original.elements[i]))
      }
    }
  }
})
