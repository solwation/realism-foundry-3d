import assert from 'node:assert/strict'
import test from 'node:test'
import { Quaternion, Vector3 } from 'three'
import '../tools/node-canvas.js'
import { followPose, newTargets } from '../src/follow-pose.js'
import { solveFeet } from '../src/foot-contact.js'
import { child, human } from '../src/people.js'
import { skirtHanger } from '../src/skirt.js'
import { poses, stands, targetsOf } from './follow-poses.js'

const low = { detail: 'low', meshes: 'merged', skeleton: 'humanoid' }, sides = ['left', 'right'], made = new Map()
const people = { adult: [human, {}], tall: [human, { figure: 1, height: 2 }], small: [human, { figure: 0, height: 1.55, jacket: 'blazer' }], skirt: [human, { figure: 0, bottom: 'skirt' }], child: [child, {}] }
function person(name) {
  if (!made.has(name)) { const [make, options] = people[name], { root } = make({ ...low, ...options }); made.set(name, { root, live: followPose(root, { stands }) }) }
  const one = made.get(name); one.live.reset(); return one
}
const at = (root, name) => root.getObjectByName(name).getWorldPosition(new Vector3()), facing = (root, name) => root.getObjectByName(name).getWorldQuaternion(new Quaternion())
const show = ({ root, live }, targets) => { live.pose(targets); root.updateMatrixWorld(true); return targets }
const near = (a, b, by, why) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} is not ${b}`)
/** The bend of a knee or an elbow, 0 straight. */
function bend(root, side, [upper, lower, end]) {
  const [a, b, c] = [upper, lower, end].map(name => at(root, side + name))
  return b.clone().sub(a).angleTo(c.sub(b))
}
const leg = ['UpperLeg', 'LowerLeg', 'Foot']
/** The lowest of everything drawn. */
function lowest({ root }) {
  const mesh = root.getObjectByName('Figure'), { position } = mesh.geometry.attributes, point = new Vector3(); let y = Infinity
  mesh.skeleton.update()
  for (let i = 0; i < position.count; i++) y = Math.min(y, mesh.localToWorld(mesh.getVertexPosition(i, point)).y)
  return y
}

for (const [name, pose] of Object.entries(poses)) test(`an adult takes the host's pose: ${name}`, () => {
  const one = person('adult'), { root, live } = one, targets = show(one, targetsOf(pose))
  for (const side of sides) {
    const hand = targets.hands[side], foot = targets.feet[side]
    const wrist = at(root, side + 'Hand').distanceTo(hand.at)
    if (!hand.free) assert.ok(wrist < .001, `${side} wrist ${wrist}`)
    else if (name !== 'riding' && name !== 'swimming') assert.ok(wrist < .055, `${side} wrist ${wrist}`)
    const ankle = at(root, side + 'Foot').distanceTo(foot.at.clone().add(new Vector3(0, live.thicker, 0).applyQuaternion(foot.turn)))
    if (!foot.free) assert.ok(ankle < .001, `${side} ankle ${ankle}`)
    assert.ok(facing(root, side + 'Foot').angleTo(foot.turn) < .001)
  }
  assert.ok(facing(root, 'head').angleTo(targets.head) < .02, 'head')
  assert.ok(facing(root, 'upperChest').angleTo(targets.trunk) < .05, 'trunk')
  root.traverse(bone => { if (bone.isBone) assert.ok(bone.quaternion.toArray().every(Number.isFinite), bone.name) })
})

test('the upper arm turns with the bend of the elbow while the hand holds the wheel (#315)', () => {
  const one = person('adult'), { root } = one, targets = show(one, targetsOf(poses.driving))
  for (const side of sides) {
    const [shoulder, elbow, wrist] = ['UpperArm', 'LowerArm', 'Hand'].map(part => at(root, side + part))
    const upper = elbow.clone().sub(shoulder), bendAxis = upper.clone().cross(wrist.clone().sub(elbow))
    // At rest the elbow bends about −X. Measure just the twist about the upper arm.
    const axis = new Vector3(-1, 0, 0).applyQuaternion(facing(root, side + 'UpperArm'))
    const degrees = axis.projectOnPlane(upper).angleTo(bendAxis)*180/Math.PI
    assert.ok(degrees < 5, side + ' elbow off by ' + degrees + '°')
    assert.ok(wrist.distanceTo(targets.hands[side].at) < .001, side + ' wrist')
  }
})

test('people of every size stand straight on the floor', () => {
  for (const name of Object.keys(people)) {
    const one = person(name)
    show(one, targetsOf(poses.standing))
    near(lowest(one), 0, .012, name)
    for (const side of sides) assert.ok(bend(one.root, side, leg) < .45, `${name} bends ${bend(one.root, side, leg)}`)
  }
})

test('hips stay on a seat, whoever sits there', () => {
  for (const name of Object.keys(people)) {
    const one = person(name)
    show(one, targetsOf(poses.riding))
    near(at(one.root, 'leftUpperLeg').y, poses.riding.hips[0], .001, name)
  }
})

test('the pelvis lies down with the trunk, and a free foot keeps the bend of the host’s knee', () => {
  const one = person('tall'), lying = targetsOf(poses.lying)
  show(one, lying)
  assert.ok(facing(one.root, 'hips').angleTo(lying.trunk) < .1)
  const loose = bend(one.root, 'left', leg)
  for (const side of sides) lying.feet[side].free = 0
  show(one, lying)
  assert.ok(bend(one.root, 'left', leg) > loose + .2, 'a fixed foot bends longer legs more')
  lying.hips.follow = 0
  show(one, lying)
  assert.ok(facing(one.root, 'hips').angleTo(lying.hips.turn) < 1e-3, 'the hips as given')
})

test('an empty hand on its own thigh lies flat on the cloth, and one that holds something stays', () => {
  for (const name of ['adult', 'small', 'skirt']) {
    const one = person(name), targets = show(one, targetsOf(poses.riding)), { root } = one
    if (name === 'skirt') { skirtHanger(root, root.getObjectByName('Figure').skeleton).hang(); root.updateMatrixWorld(true) }
    const mesh = root.getObjectByName('Figure'), { position, skinIndex } = mesh.geometry.attributes, names = mesh.skeleton.bones.map(bone => bone.name), point = new Vector3()
    mesh.skeleton.update()
    const from = at(root, 'leftUpperLeg'), axis = at(root, 'leftLowerLeg').sub(from).normalize(), palm = at(root, 'leftMiddleProximal'), along = palm.clone().sub(from).dot(axis)
    // The top of the thigh under the knuckles, and the underside of the hand there.
    let top = -Infinity, under = Infinity
    for (let i = 0; i < position.count; i++) {
      const bone = names[skinIndex.getX(i)]
      mesh.localToWorld(mesh.getVertexPosition(i, point))
      if (Math.abs(point.clone().sub(from).dot(axis) - along) > .045) continue
      if ((bone === 'leftUpperLeg' || /^Skirt/.test(bone)) && Math.abs(point.x - palm.x) < .05) top = Math.max(top, point.y)
      if (/^left(Hand|Middle|Index|Ring)/.test(bone)) under = Math.min(under, point.y)
    }
    assert.ok(under - top > -.02 && under - top < .03, `${name}: the hand is ${under - top} over the thigh`)
    for (const side of sides) targets.hands[side].free = 0
    show(one, targets)
    if (name === 'adult') assert.ok(at(root, 'leftHand').distanceTo(targets.hands.left.at) < .001)
  }
})

test('nothing jumps when a hand comes to the thigh and leaves it, or when somebody lies down', () => {
  const one = person('adult'), last = new Vector3()
  const sweep = (change, steps, most) => {
    for (let i = 0; i <= steps; i++) {
      const targets = targetsOf(poses.riding); change(targets, i/steps); show(one, targets)
      const now = at(one.root, 'leftHand')
      if (i) assert.ok(now.distanceTo(last) < most, `it jumps ${now.distanceTo(last)} m at ${i/steps}`)
      last.copy(now)
    }
  }
  sweep((t, k) => t.hands.left.at.set(.15, .58 + .5*k, .28 + .1*k), 200, .008)
  sweep((t, k) => t.hands.left.at.set(.15 + .3*k, .58, .28), 200, .008)
  sweep((t, k) => t.trunk.slerp(targetsOf(poses.lying).trunk, k), 200, .008)
})

test('an unposed person, and heights that say nothing, are refused', () => {
  assert.throws(() => followPose(human({ detail: 'low' }).root), /humanoid/)
  assert.throws(() => followPose(person('adult').root, { stands: { hips: .1, ankles: .2 } }), RangeError)
  assert.equal(newTargets().hands.left.free, 1)
})

test('on a stair edge a host may keep the foot on the tread under its ankle', () => {
  const ground = (x, z) => z > .03 ? .18 : 0, feet = [{ ankle: [0, .08, 0] }]
  near(solveFeet({ feet, ground }).feet[0].offset[1], .18, 1e-9, 'most of the sole is on the next tread')
  near(solveFeet({ feet, ground, edge: 'ankle' }).feet[0].offset[1], 0, 1e-9, 'the ankle is not')
  const ramp = (x, z) => .2*z
  assert.deepEqual(solveFeet({ feet, ground: ramp, edge: 'ankle' }), solveFeet({ feet, ground: ramp }))
  assert.equal(solveFeet({ feet, ground: (x, z) => Math.abs(z) < .02 ? null : 0, edge: 'ankle' }).feet[0].supported, false)
  assert.throws(() => solveFeet({ feet, ground, edge: 'toe' }), RangeError)
})
