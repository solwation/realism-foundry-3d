import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { openSecretary, secretary, secretaryFinishes } from '../src/secretary.js'
import { animations } from '../site/playback.js'
import { pixelRows } from '../ci/pixels.js'
import catalog from '../catalog.json' with { type: 'json' }

const box = object => { object.updateWorldMatrix(true, true); return new Box3().setFromObject(object, true) }
const near = (a, b, within = .002) => assert.ok(Math.abs(a - b) <= within, `${a} instead of ${b}`)
const end = (root, name, y) => root.getObjectByName(name).localToWorld(new Vector3(0, y, 0))
const load = async name => {
  const file = readFileSync(new URL(`../examples/${name}.glb`, import.meta.url))
  return (await new GLTFLoader().register(pixelRows).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene
}

test('the cabinet keeps its measurements, and only the grips reach out when it is closed', () => {
  for (const detail of ['high', 'low']) for (const [width, height, depth] of [[1.1, 1.4, .45], [1.1, 1.35, .4], [1.5, 1.6, .6]]) for (const computer of ['none', 'desktop']) {
    const { min, max } = box(secretary({ width, height, depth, computer, detail }).root)
    near(max.x - min.x, width); near(min.y, 0, 1e-6); near(max.y, height); near(min.z, -depth / 2); near(max.z, depth / 2 + .028, .001)
  }
})

test('everything stands in its own room without touching a board or a neighbour', () => {
  for (const [width, height, depth] of [[1.1, 1.4, .45], [1.1, 1.35, .4], [1.5, 1.6, .6]]) for (const detail of ['high', 'low']) {
    const { root } = secretary({ width, height, depth, detail, computer: 'desktop' })
    const back = -depth / 2 + .008, front = depth / 2 - .016, side = width / 2 - .016, door = .42 - width / 2
    const rooms = { Station: [-side, .716, side, height - .016], Computer: [-side, .116, door - .008, .7], Shelves: [door + .008, .116, side, .7] }
    for (const [name, [x0, y0, x1, y1]] of Object.entries(rooms)) {
      const { min, max } = box(root.getObjectByName(name)), e = 1e-5
      assert.ok(min.x >= x0 - e && max.x <= x1 + e && min.y >= y0 - e && max.y <= y1 + e && min.z >= back - e && max.z <= front + e, name + JSON.stringify([width, min, max]))
    }
    const things = [...root.getObjectByName('Shelves').children, ...root.getObjectByName('Station').children.filter(o => !['Wash', 'Accessories'].includes(o.name))].map(o => [o.name, box(o)])
    for (const [i, [a, one]] of things.entries()) for (const [b, two] of things.slice(i + 1)) assert.ok(!one.intersectsBox(two), `${a} in ${b} at ${width}`)
    // The shelf and the two walls between the compartments stay free.
    for (const [name, b] of things.slice(0, 4)) {
      for (const y of [.4, .416]) assert.ok(!(b.min.y < y - 1e-5 && b.max.y > y + 1e-5), name)
      const middle = (door + side) / 2
      assert.ok(b.max.x < middle - .008 || b.min.x > middle + .008, name)
    }
  }
})

test('the flap becomes a level desk held by its arms, and the door swings clear', () => {
  const { root, open } = secretary({ computer: 'desktop' }), { userData } = root, down = (x, z) => new Raycaster(new Vector3(x, 1.2, z), new Vector3(0, -1, 0)).intersectObject(root.getObjectByName('Flap'))[0]?.point.y
  assert.deepEqual(userData.surfaces.map(s => s.part), ['Top'])
  for (let flap = 0; flap <= 1; flap += .1) {
    open({ flap })
    root.updateMatrixWorld(true)
    for (const side of ['Left', 'Right']) {
      // The far end of the second arm meets its ear on the flap, and the elbow stays inside until the flap has passed.
      const ear = root.getObjectByName('Flap').localToWorld(new Vector3(0, .3, -.024)), tip = end(root, 'StayArm' + side, .24), elbow = end(root, 'StayArm' + side, 0)
      near(tip.y, ear.y, 1e-6); near(tip.z, ear.z, 1e-6)
      const inner = root.getObjectByName('Flap').worldToLocal(elbow.clone())
      assert.ok(inner.z < -.016 && elbow.y > .73, 'elbow through the board at ' + flap)
    }
  }
  open({ flap: 1 })
  root.updateMatrixWorld(true)
  const desk = userData.surfaces.find(s => s.part === 'Flap')
  for (const x of [desk.x0 + .05, desk.x1 - .05]) for (const z of [desk.z0, desk.z1]) near(down(x, z), desk.y, 1e-4)
  near(box(root).max.z, .225 + .697)
  open({ door: 1 })
  assert.ok(box(root.getObjectByName('Door')).max.x < -.52, 'the door stands clear of the compartment')
  assert.equal(userData.surfaces.length, 2, 'the flap was left as it was')
  for (const bad of [{ flap: 2 }, { door: -1 }, { flap: NaN }]) assert.throws(() => open(bad), RangeError)
})

test('boards, colours and refused options follow the catalog', () => {
  const { board } = catalog.recipes.secretary.parameters
  assert.deepEqual(board.enum, Object.keys(secretaryFinishes))
  for (const options of [{ width: 1.05 }, { height: 2 }, { depth: .3 }, { board: 'pink' }, { computer: 'laptop' }, { power: 'half' }, { flap: 1.1 }, { door: NaN }, { detail: 'medium' }]) assert.throws(() => secretary(options), RangeError, JSON.stringify(options))
  const wood = new MeshStandardMaterial(), { root } = secretary({}, { wood })
  assert.equal(root.children.find(m => m.isMesh && m.material === wood).name, 'Secretary-')
  const lit = power => { let n = 0; secretary({ computer: 'desktop', power }).root.traverse(o => { if (o.material?.emissive?.getHex()) n++ }); return n }
  assert.ok(lit('on') > 5); assert.equal(lit('off'), 0)
})

test('saved cabinets reload, open and close', async () => {
  const closed = await load('secretary'), station = await load('secretary-computer')
  near(box(closed).max.z, .253); near(box(station).max.z, .922)
  assert.ok(station.getObjectByName('UprightMonitor') && !closed.getObjectByName('Station'))
  openSecretary(station, { flap: 0, door: 0 })
  near(box(station).max.z, .253)
  assert.deepEqual(station.getObjectByName('Secretary').userData.surfaces.map(s => s.part), ['Top'])
  openSecretary(closed, { flap: 1 })
  near(box(closed).max.z, .922)
  // The studio's demonstration starts and ends in the saved pose.
  const saved = await load('secretary-computer'), [demo] = animations('secretary', {}, { root: saved }), flap = saved.getObjectByName('Flap')
  demo.sample(2); near(flap.rotation.x, 0, 1e-6)
  demo.sample(0); near(flap.rotation.x, Math.PI / 2, 1e-6)
  demo.reset(); near(flap.rotation.x, Math.PI / 2, 1e-6)
})
