import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Triangle, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { human } from '../src/people.js'

const walk = { skeleton: 'humanoid', animation: 'walk' }
const at = (root, name) => root.getObjectByName(name).getWorldPosition(new Vector3())

test('walking requires a flat stand and the humanoid rig and stays off by default', () => {
  for (const options of [{}, { skeleton: 'humanoid' }, { animation: 'walk' }, { ...walk, stand: 'seat' }, { ...walk, stand: 'step' }]) {
    const { root } = human(options)
    assert.deepEqual(root.animations, [])
    assert.equal(root.userData.stride, undefined)
  }
  assert.throws(() => human({ animation: 'run' }), RangeError)
  assert.throws(() => human({ hold: 'mug' }), RangeError)
})

function play(root, clips) {
  const [clip] = clips
  assert.equal(clips.length, 1)
  assert.equal(clip.name, 'Walk')
  assert.ok(clip.validate() && clip.duration > 1)
  for (const track of clip.tracks) {
    const n = track.getValueSize()
    assert.deepEqual(track.values.slice(0, n), track.values.slice(-n))
  }
  const mixer = new AnimationMixer(root)
  mixer.clipAction(clip).play()
  return phase => {
    mixer.setTime(phase*clip.duration)
    root.updateMatrixWorld(true)
  }
}

function checkSteps(root, pose) {
  const sole = root.getObjectByName('Soles') ?? root.getObjectByName('Feet')
  const { position } = sole.geometry.attributes, { stride } = root.userData
  assert.ok(stride > .9 && stride < 1.5)
  const peaks = [0, 0], planted = []
  for (let i = 0; i <= 120; i++) {
    pose(i/120)
    const low = [Infinity, Infinity], point = new Vector3()
    for (let j = 0; j < position.count; j++) {
      const k = Number(position.getX(j) < 0)
      low[k] = Math.min(low[k], sole.getVertexPosition(j, point).y)
    }
    for (const [k, foot] of ['leftFoot', 'rightFoot'].entries()) {
      const phase = ((i + k*60)%120)/120
      assert.ok(low[k] > -.0015)
      if (phase <= .6) assert.ok(low[k] < .0015)
      peaks[k] = Math.max(peaks[k], low[k])
      // While flat, the ankle stays in one place as the host moves forward.
      if (phase === .15) planted[k] = at(root, foot)
      if (phase === .35) assert.ok(Math.abs(at(root, foot).z + .2*stride - planted[k].z) < .0001)
    }
  }
  assert.ok(peaks.every(y => y > .06))
  pose(.25)
  const ankle = at(root, 'rightFoot')
  pose(1.25)
  assert.ok(ankle.distanceTo(at(root, 'rightFoot')) < .00001)
}

test('heel strike, support and swing follow the height, build and actual footwear', () => {
  for (const options of [{ figure: 0, height: 1.45, shoeStyle: 'heels', heelRise: .042 },
    { height: 2.1, weight: 1, muscle: -1, age: 90, shoes: 'none' }]) {
    const { root } = human({ ...walk, ...options })
    const pose = play(root, root.animations)
    checkSteps(root, pose)
    pose(0)
    assert.ok(at(root, 'rightHand').z > at(root, 'leftHand').z)
    pose(.5)
    assert.ok(at(root, 'leftHand').z > at(root, 'rightHand').z)
  }
})

// Check against the mesh that was actually delivered. In mug space the
// handle lies in the XY plane. The index passes through it along Z.
function checkGrip(root, side) {
  root.updateMatrixWorld(true)
  const handle = root.getObjectByName('Handle'), skin = root.getObjectByName('Skin')
  assert.equal(handle.parent.parent, root.getObjectByName(side + 'Grip'))
  assert.ok(Math.abs(handle.getWorldDirection(new Vector3()).y) < .00001)
  const { index, attributes: { position } } = handle.geometry
  const triangles = []
  for (let i = 0; i < index.count; i += 3) {
    triangles.push(new Triangle(...[0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index.getX(i+k)))))
  }
  const finger = [], closest = new Vector3(), gaps = { Thumb: Infinity, Index: Infinity, Middle: Infinity }
  const { skinIndex } = skin.geometry.attributes
  for (let i = 0; i < skinIndex.count; i++) {
    const bone = skin.skeleton.bones[skinIndex.getX(i)].name
    if (!bone.startsWith(side)) continue
    const digit = bone.slice(side.length).replace(/(Proximal|Intermediate|Distal|Metacarpal)$/, '')
    if (!Object.hasOwn(gaps, digit)) continue
    const point = handle.worldToLocal(skin.getVertexPosition(i, new Vector3()))
    const { x, y, z } = point
    if (y > 0 && y < .09) assert.ok(Math.hypot(x, z) > .04)
    if (digit === 'Index' && x > .042 && Math.hypot(x-.042, y-.0495) < .024) finger.push(z)
    if (Math.abs(z) > .008) continue
    for (const tri of triangles) {
      const d = tri.closestPointToPoint(point, closest).distanceTo(point)
      if (d < gaps[digit]) gaps[digit] = d
    }
    assert.ok(Math.hypot(Math.hypot(x-.042, y-.0495)-.029, z) > .003)
  }
  assert.ok(Math.min(...finger) < -.008 && Math.max(...finger) > .008)
  for (const digit in gaps) assert.ok(gaps[digit] < .001, digit + ' gap ' + gaps[digit])
}

test('both hands hold the same mug through the opening, seated or standing, with or without a rig', () => {
  for (const [side, options] of [['left', { height: 1.45, figure: 0, weight: -1, stand: 'seat' }], ['right', { height: 2.1, muscle: 1 }]]) {
    const held = { ...options, hold: side + '-mug' }
    const { root } = human({ ...held, skeleton: 'humanoid' })
    checkGrip(root, side)
    const fixed = human(held).root
    assert.ok(at(root, 'Handle').distanceTo(at(fixed, 'Handle')) < .00001)
    const moving = root.getObjectByName('Skin'), still = fixed.getObjectByName('Skin')
    const { skinIndex } = moving.geometry.attributes
    for (let i = 0; i < skinIndex.count; i++) {
      const bone = moving.skeleton.bones[skinIndex.getX(i)].name
      if (bone.startsWith(side) && /Thumb|Index|Middle|Hand|Ring|Little/.test(bone)) {
        const point = moving.getVertexPosition(i, new Vector3())
        assert.ok(point.distanceTo(still.getVertexPosition(i, new Vector3())) < .00001, bone)
      }
    }
  }
})

test('the saved Walker GLB plays and the cup stays in the hand through the stride', async () => {
  const bytes = readFileSync(new URL('../examples/walker.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const root = scene.getObjectByName('Human'), pose = play(root, animations)
  checkSteps(root, pose)
  for (const phase of [0, .35, .72]) {
    pose(phase)
    checkGrip(root, 'right')
  }
})
