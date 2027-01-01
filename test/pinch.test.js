import test from 'node:test'
import assert from 'node:assert/strict'
import { Triangle, Vector3 } from 'three'
import { child, human } from '../src/people.js'
import { livePose, newPose } from '../src/live-pose.js'
import { pinchRange } from '../src/pinch.js'

const people = [[human, { detail: 'high' }, 1], [human, { detail: 'low', meshes: 'merged' }, 1], [human, { detail: 'low', figure: 0, height: 1.55 }, .9], [child, { detail: 'low' }, .68]]
const stand = (make, options) => { const { root } = make({ ...options, skeleton: 'humanoid', stand: 'flat' }); return { root, live: livePose(root) } }
function reaching(side, h, more) {
  const motion = newPose(), s = side === 'left' ? 1 : -1, hand = Object.assign(motion.hands[side], { rests: 1 }, more)
  hand.at.set(.18*s*h, 1.15*h, .33*h); hand.along.set(-.1*s, .3, 1).normalize(); hand.facing.set(-s, -.2, 0).normalize()
  return { motion, hand }
}
/** The skin of a finger as posed, in triangles. */
function finger({ mesh }, name) {
  const { geometry: { index, attributes: { skinIndex } }, skeleton } = mesh, bones = new Set(skeleton.bones.flatMap((bone, i) => bone.name.startsWith(name) ? [i] : [])), all = []
  mesh.parent.updateMatrixWorld(true)
  const at = i => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)
  for (let t = 0; t < index.count; t += 3) { const c = [0, 1, 2].map(k => index.getX(t + k)); if (c.every(i => bones.has(skinIndex.getX(i)))) all.push(new Triangle(...c.map(at))) }
  return all
}
const off = (triangles, point) => Math.min(...triangles.map(t => t.closestPointToPoint(point, new Vector3()).distanceTo(point)))

test('thumb and index finger meet on what they hold, at the point the host gives', () => {
  for (const [make, options, h] of people) {
    const { live } = stand(make, options)
    for (const side of ['left', 'right']) for (const thickness of [.002, .006, .012]) {
      const { motion, hand } = reaching(side, h, { pinch: 1, thickness })
      live.pose(motion)
      for (const digit of ['Index', 'Thumb']) { const gap = off(finger(live, side + digit), hand.at) - thickness/2; assert.ok(gap > -.001 && gap < .0015, `${make.name} ${JSON.stringify(options)} ${side}${digit} ${thickness}: ${gap}`) }
      for (const digit of ['Middle', 'Ring', 'Little']) assert.ok(off(finger(live, side + digit), hand.at) > .012*h, digit + ' beside it')
    }
  }
})

test('it opens and closes without a jump, both hands the same, and clamps what it is asked', () => {
  const { live } = stand(human, { detail: 'low' }), places = side => live.mesh.skeleton.bones.filter(({ name }) => name.startsWith(side)).map(bone => bone.getWorldPosition(new Vector3()))
  const tip = (side, more) => { live.pose(reaching(side, 1, more).motion); live.mesh.parent.updateMatrixWorld(true); return places(side) }
  let before
  for (let i = -50; i <= 50; i++) {
    const now = tip('left', { pinch: i/50, thickness: .002 + .01*Math.max(0, i)/50 })
    if (before) now.forEach((p, k) => assert.ok(p.distanceTo(before[k]) < .004))
    before = now
  }
  const right = tip('right', { pinch: 1, thickness: .012 })
  before.forEach(({ x, y, z }, k) => assert.ok(right[k].distanceTo(new Vector3(-x, y, z)) < .004))
  assert.deepEqual(tip('left', { pinch: 3, thickness: 1 }), tip('left', { pinch: 1, thickness: pinchRange[1] }))
  // A hand with room for it: both tips are well apart.
  live.pose(reaching('left', 1, { pinch: 0 }).motion)
  const [index, thumb] = ['leftIndex', 'leftThumb'].map(name => finger(live, name)), at = reaching('left', 1).hand.at
  assert.ok(off(index, at) > .01 && off(thumb, at) > .01)
})

test('without it a hand lies flat as before, and it lets go on the way back to the side', () => {
  const { live } = stand(human, { detail: 'low' }), joints = more => { const { motion, hand } = reaching('left', 1, more); Object.assign(hand, more); live.pose(motion); return live.mesh.skeleton.bones.map(({ quaternion }) => quaternion.toArray()) }
  const flat = joints({}), hangs = joints({ rests: 0 })
  assert.notDeepEqual(joints({ pinch: 1 }), flat)
  assert.deepEqual(joints({ pinch: -1 }), flat)
  assert.deepEqual(joints({ pinch: 1, rests: 0 }), hangs)
})
