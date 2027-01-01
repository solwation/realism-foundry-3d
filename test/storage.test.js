import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fridge, glassShelf } from '../src/storage.js'
import { pixelRows } from '../ci/pixels.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const box = root => new Box3().setFromObject(root, true)

function checkPlaces(root, width, height, levels, rows, columns, pitch) {
  const { places } = root.userData
  const { min, max } = box(root)
  near(min.y, 0)
  near(max.y, height)
  near(min.x, -width / 2)
  near(max.x, width / 2)
  assert.equal(places.length, levels.length * rows.length * columns)
  root.updateMatrixWorld(true)
  for (const [i, { x, y, z, shelf, row, column }] of places.entries()) {
    assert.equal(i, (shelf * rows.length + row) * columns + column)
    near(x, (column - (columns - 1) / 2) * pitch)
    near(y, levels[shelf])
    near(z, rows[row])
    const ray = new Raycaster(new Vector3(x, y + .02, z), new Vector3(0, -1, 0))
    const [surface] = ray.intersectObject(root)
    near(surface.point.y, y)
    near(surface.face.normal.y, 1)
  }
}

function checkPulls(root, height, finish) {
  const door = root.getObjectByName('Door'), handle = door.getObjectByName('Handle')
  const trim = root.getObjectByName('Fixed').getObjectByName('FixedBead')
  assert.equal(trim.material, handle.material)
  assert.equal(trim.material.name, finish)
  // The fixed pull shares its mesh with the 2 mm glazing bead.
  root.updateMatrixWorld(true)
  const left = new Box3(), point = new Vector3()
  const { position } = trim.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    if (position.getZ(i) > .00201) left.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(trim.matrixWorld))
  }
  const angle = door.rotation.y
  door.rotation.y = 0
  root.updateMatrixWorld(true)
  const right = box(handle)
  near(left.getCenter(point).x, -.04)
  near(left.getCenter(point).y, height - .23)
  near(left.max.x, -right.min.x)
  near(left.min.x, -right.max.x)
  near(left.min.y, right.min.y)
  near(left.max.y, right.max.y)
  near(left.max.z, right.max.z)
  // Include Studio playback starting from the fully open recipe.
  for (const turn of [0, .35, .7, 1.15, 1.85]) {
    door.rotation.y = turn
    root.updateMatrixWorld(true)
    assert.ok(box(handle).min.x - left.max.x >= .056 - 1e-6)
    near(box(trim).max.z, .434)
  }
  door.rotation.y = angle
  root.updateMatrixWorld(true)
}

// A ray sees one broad face from either side. glTF multiplies material
// opacity by vertex alpha, so check the same effective coverage after load.
function checkGlass(mesh, axis, thickness, alpha) {
  const { material, geometry } = mesh
  assert.ok(material.transparent && !material.depthWrite && material.vertexColors)
  assert.ok(material.roughness < .1)
  const { color } = geometry.attributes
  assert.equal(color.itemSize, 4)
  assert.ok(Array.from({ length: color.count }, (_, i) => i).some(i =>
    color.getW(i) > .85 && color.getY(i) > 2 * color.getX(i)))
  const bounds = box(mesh), center = bounds.getCenter(new Vector3())
  near(bounds.getSize(new Vector3())[axis], thickness)
  for (const sign of [-1, 1]) {
    const direction = new Vector3()
    direction[axis] = sign
    const ray = new Raycaster(center.clone().addScaledVector(direction, -.08).add(new Vector3(.02, 0, 0)), direction)
    const hits = ray.intersectObject(mesh)
    assert.equal(hits.length, 1)
    near(hits[0].distance, .08 - thickness / 2)
    for (const index of ['a', 'b', 'c']) near(material.opacity * color.getW(hits[0].face[index]), alpha)
  }
}

function checkDoor(root, open) {
  const door = root.getObjectByName('Door'), fixed = root.getObjectByName('Fixed')
  near(door.position.distanceTo(new Vector3(.42, 0, .325)), 0)
  near(door.rotation.y, open * .7)
  door.rotation.y = 0
  root.updateMatrixWorld(true)
  for (const part of [door, fixed]) {
    const pane = part.getObjectByName(part.name + 'Pane')
    checkGlass(pane, 'z', .006, .17)
    const seal = part.getObjectByName(part === door ? 'Gasket' : 'FixedGasket')
    assert.ok(seal.material.color.r < .03 && box(seal).max.z > box(pane).max.z)
  }
  const lamp = root.getObjectByName('LED')
  assert.ok(lamp.material.emissive.r > .9)
  assert.ok(box(lamp).min.z < -.26 && box(lamp).min.y < .13)
  assert.ok(root.getObjectByName('Liner').material.emissive.b > 0)
  const grip = door.getObjectByName('Handle')
  for (const angle of [0, .35, .7]) {
    door.rotation.y = angle
    root.updateMatrixWorld(true)
    // The top and bottom poles belong to the grip, clear of the standoffs.
    const { position } = grip.geometry.attributes
    const poles = new Box3(), vertex = new Vector3()
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getY(i) - .65) > .149999) poles.expandByPoint(vertex.fromBufferAttribute(position, i))
    }
    const centre = grip.localToWorld(poles.getCenter(new Vector3()))
    near(centre.x, .42 - .38 * Math.cos(angle) + .1 * Math.sin(angle))
    near(centre.y, .65)
    near(centre.z, .325 + .38 * Math.sin(angle) + .1 * Math.cos(angle))
    near(box(fixed).max.x, 0)
  }
}

test('bar dimensions, shelf contacts and moving door survive a GLB round trip', async () => {
  for (const [make, file] of [[fridge, 'fridge'], [glassShelf, 'glass-shelf']]) {
    const { root, places } = make()
    const bytes = readFileSync(new URL('../examples/' + file + '.glb', import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
    const saved = scene.getObjectByName(root.name)
    assert.deepEqual(saved.userData.places, places)
    for (const model of [root, saved]) {
      if (make === fridge) {
        checkPlaces(model, .84, .88, [.11, .37, .58], [.235, .125], 11, .072)
        near(box(model).min.z, -.325)
        near(box(model).max.z, .434)
        checkPulls(model, .88, 'brass')
        checkDoor(model, 0)
      } else {
        checkGlass(model.getObjectByName('Base'), 'y', .012, .29)
        checkPlaces(model, .95, .066, [.066], [.0975, -.0025, -.0975], 9, .105)
        near(box(model.getObjectByName('Base')).max.z, .1525)
      }
    }
  }
})

test('matching pulls clear the seam at both width limits and throughout the door swing', () => {
  for (const detail of ['high', 'low']) {
    for (const finish of ['brass', 'steel']) {
      for (const [width, height] of [[.55, .68], [1.2, 1.2]]) {
        checkPulls(fridge({ width, height, detail, finish, open: 1 }).root, height, finish)
      }
    }
  }
})

test('custom storage sizes preserve spacing and support, including on phones', () => {
  for (const detail of ['high', 'low']) {
    checkDoor(fridge({ detail, open: 1 }).root, 1)
    const cooler = fridge({ width: .55, height: .68, shelves: 4, detail, finish: 'steel' })
    checkPlaces(cooler.root, .55, .68, [.11, .2375, .365, .4925], [.235, .125], 6, .072)
    const rack = glassShelf({ width: .32, height: .56, shelves: 3, detail, finish: 'steel' })
    checkPlaces(rack.root, .32, .56, [.066, .313, .56], [.0975, -.0025, -.0975], 3, .105)
    near(box(glassShelf({ shelves: 2, detail }).root).max.y, .366)
    near(box(glassShelf({ height: .036, detail }).root).min.y, 0)
  }
})

test('a clear opening under each glass plate lets the other shelves show through', () => {
  for (const detail of ['high', 'low']) {
    const { root } = glassShelf({ shelves: 3, detail })
    root.updateMatrixWorld(true)
    const panes = root.children.filter(m => m.name === 'Base')
    assert.equal(panes.length, 3)
    for (const plate of panes) checkGlass(plate, 'y', .012, .29)
    for (const sign of [-1, 1]) {
      const ray = new Raycaster(new Vector3(.02, -sign, 0), new Vector3(0, sign, 0))
      assert.deepEqual(ray.intersectObject(root).map(hit => hit.object), sign > 0 ? panes : panes.toReversed())
    }
  }
})

test('low detail cuts triangles without changing the support layout', () => {
  function triangles(root) {
    let count = 0
    root.traverse(m => {
      if (m.isMesh) count += (m.geometry.index ?? m.geometry.attributes.position).count / 3
    })
    return count
  }
  for (const make of [fridge, glassShelf]) {
    const model = make(), phone = make({ detail: 'low' })
    assert.deepEqual(model.places, phone.places)
    assert.ok(triangles(phone.root) < triangles(model.root) / 2)
    assert.ok(triangles(phone.root) <= (make === fridge ? 1250 : 100))
    for (const bad of [{ width: .1 }, { height: NaN }, { shelves: 1.5 }, { finish: 'red' }, { detail: null }]) {
      assert.throws(() => make(bad), RangeError)
    }
  }
  assert.throws(() => fridge({ open: 1.1 }), RangeError)
  assert.throws(() => glassShelf({ height: .2, shelves: 2 }), RangeError)
})
