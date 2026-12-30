import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { human, humanActions } from '../src/people.js'
import { animations } from '../site/playback.js'

const rig = { skeleton: 'humanoid' }
const pose = root => root.getObjectByName('Skin').skeleton.bones.map(b => [...b.position, ...b.quaternion])
const at = (root, name) => root.getObjectByName(name).getWorldPosition(new Vector3())
const near = (a, b, delta = 1e-5) => assert.ok(Math.abs(a - b) < delta, a + ' expected near ' + b)

function soles(root) {
  const mesh = root.getObjectByName('Soles') ?? root.getObjectByName('Feet')
  const { position } = mesh.geometry.attributes, low = [Infinity, Infinity], v = new Vector3()
  root.updateMatrixWorld(true)
  for (let i = 0; i < position.count; i++) {
    const side = Number(position.getX(i) < 0)
    low[side] = Math.min(low[side], mesh.getVertexPosition(i, v).y)
  }
  return low
}

test('actions require a standing flat humanoid and leave it at rest until sampled', () => {
  for (const options of [{}, { ...rig, stand: 'seat' }, { ...rig, stand: 'step' }]) {
    assert.deepEqual(humanActions(human(options).root), [])
  }
  const { root } = human(rig), initial = pose(root)
  assert.throws(() => humanActions(root, { seat: .81 }), RangeError)
  const actions = humanActions(root)
  assert.deepEqual(actions.map(a => a.name), ['Idle', 'Walk', 'Run', 'Sit'])
  assert.deepEqual(actions.map(a => a.loop), [true, true, true, false])
  assert.deepEqual(pose(root), initial)
  const chest = at(root, 'chest')
  actions[0].sample(1.6)
  near(at(root, 'chest').y - chest.y, .003)
  near(at(root, 'chest').z - chest.z, .005)
  for (const y of soles(root)) near(y, 0)
  for (const action of actions.slice(0, 3)) {
    action.sample(.12)
    const frame = pose(root)
    action.sample(.12 + 5*action.duration)
    pose(root).forEach((row, i) => row.forEach((value, j) => near(value, frame[i][j])))
    action.reset()
    assert.deepEqual(pose(root), initial)
  }
  assert.deepEqual(root.animations, [])
})

test('running has two flight phases, a planted support and opposing arm swing', () => {
  const { root } = human(rig), [, walk, run] = humanActions(root)
  assert.ok(run.stride > walk.stride && run.duration < walk.duration)
  let flights = 0, air = false, peak = 0, ankle
  for (let i = 0; i < 120; i++) {
    run.sample(i/120*run.duration)
    const feet = soles(root)
    feet.forEach((y, side) => {
      if ((i + 60*side)%120 <= 42) near(y, 0, .0015)
      assert.ok(y > -.0015)
    })
    const above = Math.min(...feet) > .0015
    if (above && !air) flights++
    air = above
    peak = Math.max(peak, ...feet)
    if (i === 12) ankle = at(root, 'leftFoot').z
    if (i === 24) near(ankle - at(root, 'leftFoot').z, run.stride*.1)
    if (i === 0 || i === 60) {
      const arms = at(root, 'leftHand').z - at(root, 'rightHand').z
      const legs = at(root, 'leftFoot').z - at(root, 'rightFoot').z
      assert.ok(arms*legs < -.15)
    }
  }
  assert.equal(flights, 2)
  assert.ok(peak > .24)
  run.reset()
})

test('different builds settle on the chosen seat, with their clothes and grip', () => {
  for (const options of [
    { height: 1.45, figure: 0, weight: 1, shoeStyle: 'heels', heelRise: .042, hold: 'right-mug', seat: .8 },
    { height: 2.1, weight: -1, muscle: 1, shoes: 'none', seat: .38 }
  ]) {
    const { root } = human({ ...rig, ...options }), initial = pose(root)
    const [idle, , run, sit] = humanActions(root, { seat: options.seat })
    near(run.stride, 1.94*options.height/1.75)
    const handle = root.getObjectByName('Handle')
    const trousers = root.getObjectByName('Trousers'), v = new Vector3()
    for (const motion of [run, sit]) for (let i = 0; i <= 20; i++) {
      motion.sample(i*motion.duration/20)
      const floor = Math.min(...soles(root))
      assert.ok(floor > -.002)
      if (motion === sit) {
        if (i <= 10) near(floor, 0, .002)
        // The moving thigh must clear the front edge before landing.
        const z = root.getObjectByName('Seat').position.z + .02
        for (let j = 0; j < trousers.geometry.attributes.position.count; j++) {
          trousers.getVertexPosition(j, v)
          if (Math.hypot(v.x, v.z - z) < .18) assert.ok(v.y > options.seat - .016)
        }
      }
      if (handle) near(handle.getWorldDirection(new Vector3()).y, 0)
      const shirt = new Box3().setFromObject(root.getObjectByName('Shirt'), true)
      assert.ok(shirt.containsPoint(at(root, 'chest')))
    }
    const settled = pose(root)
    sit.sample(10)
    assert.deepEqual(pose(root), settled)
    const prop = root.getObjectByName('Seat')
    near(new Box3().setFromObject(prop, true).max.y, options.seat)
    let lap = Infinity
    for (let i = 0; i < trousers.geometry.attributes.position.count; i++) {
      trousers.getVertexPosition(i, v)
      if (v.z < prop.position.z + .22) lap = Math.min(lap, v.y)
    }
    near(lap, options.seat - .012, .004)
    for (const y of soles(root)) assert.equal(y > .1, options.seat === .8)
    idle.sample(0)
    assert.equal(root.getObjectByName('Seat'), undefined)
    assert.deepEqual(pose(root), initial)
    sit.sample(.6)
    sit.reset()
    assert.deepEqual(pose(root), initial)
  }
})

test('Studio keeps the original Walk exactly once on a live model and a reloaded GLB', async () => {
  const bytes = readFileSync(new URL('../examples/walker.glb', import.meta.url))
  const gltf = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const model of [human({ ...rig, animation: 'walk' }), { root: gltf.scene, clips: gltf.animations }]) {
    const { root, clips } = model, initial = pose(root)
    const shirt = root.getObjectByName('Shirt').geometry.attributes.position.array
    const original = shirt.slice()
    const list = animations('human', { seat: .49 }, model)
    assert.deepEqual(list.slice(0, 4).map(a => a.name), ['Walk', 'Idle', 'Run', 'Sit'])
    assert.equal(list.filter(a => a.name === 'Walk').length, 1)
    assert.equal(list[0].source, clips ? 'GLB clip' : 'Model clip')
    for (const action of list.slice(0, 4)) {
      if (action !== list[0]) assert.equal(action.source, 'Library action')
      action.sample(.2)
      action.sample(.23)
      assert.notDeepEqual(pose(root), initial)
      if (action.name === 'Sit') {
        action.sample(2)
        near(new Box3().setFromObject(root.getObjectByName('Seat'), true).max.y, .49)
      }
      action.reset()
      assert.equal(root.getObjectByName('Seat'), undefined)
      assert.deepEqual(pose(root), initial)
      assert.deepEqual(shirt, original)
    }
    assert.deepEqual((clips ?? root.animations).map(c => c.name), ['Walk'])
  }
})
