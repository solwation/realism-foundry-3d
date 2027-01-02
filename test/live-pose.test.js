import assert from 'node:assert/strict'
import test from 'node:test'
import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { installCanvas } from '../tools/node-canvas.js'
import { pixelRows } from '../ci/pixels.js'
import { packFigure, unpackFigure } from '../src/figure-parcel.js'
import { gazeRange } from '../src/human-face.js'
import { ankleHeight, livePose, newPose, seatedPose, seatFeet, turnHead, twistOf, withinGaze } from '../src/live-pose.js'
import { partBox } from '../src/merged-figure.js'
import { child, human } from '../src/people.js'

const v = (x, y, z) => new Vector3(x, y, z), up = v(0, 1, 0), about = (axis, angle) => new Quaternion().setFromAxisAngle(axis, angle)
const near = (a, b, by, why) => assert.ok(Math.abs(a - b) < by, `${why ?? ''} ${a} is not ${b}`)
const low = { detail: 'low', meshes: 'merged', skeleton: 'humanoid', expressions: 'live' }, seat = { height: .47 }
const made = new Map()
/** One person for each recipe, posed anew by every test. */
function person(options, { legs, lap, make = human, ...live } = {}) {
  const key = JSON.stringify([options, legs, lap, make.name])
  if (!made.has(key)) {
    const { root } = make({ ...low, ...options }), on = { height: make === child ? .3 : seat.height, legs, lap }
    made.set(key, { root, on, sits: seatedPose(root, on) })
  }
  const one = made.get(key), { root, on, sits } = one
  one.live?.reset()
  return one.live = livePose(root, { seat: { ...on, ...live.seat }, sits, ...live.round === false && { round: false } })
}
const at = (live, name) => live.root.getObjectByName(name).getWorldPosition(v())
const facing = (live, name) => live.root.getObjectByName(name).getWorldQuaternion(new Quaternion())
/** Seated with a glass before their chest, the palm toward its own side. */
function poseOf(live, change = {}) {
  const pose = Object.assign(newPose(), change)
  for (const side of ['left', 'right']) Object.assign(pose.feet[side], live.feet[side])
  for (const side of live.held) {
    const s = side === 'left' ? 1 : -1, hand = pose.hands[side]
    hand.at.set(.08*s, .95, .32); hand.turn.copy(about(up, s > 0 ? -.4 : Math.PI + .4)); hand.elbow.set(.3*s, -1, -.2)
  }
  return pose
}
const show = (live, pose) => { live.pose(pose); live.root.updateMatrixWorld(true) }
const guest = side => person({ figure: side === 'left' ? 0 : 1, hold: side, grip: .033, jacket: 'blazer', top: 'button-up' })
const other = side => side === 'left' ? 'right' : 'left'

test('a gaze stays where the eyes reach, and keeps its way', () => {
  assert.deepEqual(withinGaze(.05, -.05), [.05, -.05])
  for (const [side, high] of [[2, 0], [0, 2], [-1, -1], [.3, .2]]) {
    const [x, y] = withinGaze(side, high)
    assert.ok(Math.hypot(x/gazeRange.side, y/(y > 0 ? gazeRange.up : gazeRange.down)) < 1)
    near(Math.atan2(y, x), Math.atan2(high, side), 1e-9)
  }
})

test('the part of a turn about one axis', () => {
  const lean = about(v(1, 0, 0), .4)
  near(twistOf(about(up, .7), up), .7, 1e-9)
  near(twistOf(lean, up), 0, 1e-9)
  near(twistOf(lean.clone().multiply(about(up, -.7)), up), -.7, 1e-9)
})

test('both shoes go aside from a table’s foot, side by side, and crossed ones stay crossed', () => {
  const shoe = { sole: .09, heel: .05, ball: .14, toe: .2 }, radius = .2
  for (const x of [-.1, .05, .15]) {
    const feet = { left: v(.15, .09, .43), right: v(-.15, .09, .43) }, crossed = { left: v(-.12, .1, .5), right: v(0, .09, .4) }
    seatFeet(feet, { clear: { x, z: .5, radius } }, shoe)
    for (const foot of [feet.left, feet.right]) assert.ok(Math.abs(foot.x - x) > radius)
    assert.ok(feet.left.x - feet.right.x > .1)
    seatFeet(crossed, { clear: { x, z: .5, radius }, legs: 'left-ankle' }, shoe)
    for (const foot of [crossed.left, crossed.right]) assert.ok(Math.abs(foot.x - x) > radius)
    near(crossed.right.x - crossed.left.x, .12, 1e-9)
  }
})

test('a shoe turned either way stands on the floor', () => {
  const shoe = { sole: .09, heel: .05, ball: .14, toe: .2 }
  for (const pitch of [-.5, 0, .4, .9]) for (const flex of [0, 1]) {
    const high = ankleHeight(shoe, pitch, flex), down = z => high - shoe.sole*Math.cos(pitch) - z*Math.sin(pitch)
    near(Math.min(down(-shoe.heel), down(shoe.ball), down(shoe.ball) - (shoe.toe - shoe.ball)*Math.sin(pitch*(1 - flex))), 0, 1e-9)
  }
})

for (const side of ['left', 'right']) {
  test(`the ${side} hand is round the glass wherever it is within reach, and opens`, () => {
    const live = guest(side)
    for (const [x, y, z] of [[0, 0, 0], [.1, -.12, .05], [-.05, .2, -.12]]) for (const risen of [0, 1]) {
      const pose = poseOf(live, { risen, afoot: risen }), target = pose.hands[side]
      target.at.add(v(x, y + .3*risen, z))
      show(live, pose)
      assert.ok(at(live, side + 'Grip').distanceTo(target.at) < .002)
      assert.ok(up.clone().applyQuaternion(facing(live, side + 'Grip')).angleTo(up.clone().applyQuaternion(target.turn)) < .01)
    }
    const pose = poseOf(live), bent = () => 2*Math.acos(Math.abs(live.root.getObjectByName(side + 'IndexIntermediate').quaternion.w))
    show(live, pose)
    const closed = bent()
    pose.hands[side].open = 1
    show(live, pose)
    assert.ok(closed > .2 && bent() < .1, `${closed} ${bent()}`)
  })

  test(`the free hand lies flat where it is asked to beside a glass in the ${side} one, and hangs when it is not`, () => {
    const live = guest(side), free = other(side), s = free === 'left' ? 1 : -1, top = .78, pose = poseOf(live)
    const heights = () => { const { position, skinIndex } = live.mesh.geometry.attributes, all = [], own = RegExp(`^${free}(Hand|Index|Middle|Ring|Little)`); for (let i = 0; i < position.count; i++) if (own.test(live.mesh.skeleton.bones[skinIndex.getX(i)].name)) all.push(live.mesh.getVertexPosition(i, v()).applyMatrix4(live.mesh.matrixWorld).y); return all }
    Object.assign(pose.hands[free], { rests: 1, at: v(.1*s, top, .33), along: v(-.5*s, -.2, .8).normalize(), facing: v(0, -1, 0) })
    show(live, pose)
    const skin = heights()
    near(Math.min(...skin), top, .012)
    assert.ok(Math.max(...skin) < top + .09)
    pose.hands[free].rests = 0
    show(live, Object.assign(pose, { risen: 1, afoot: 1 }))
    assert.ok(at(live, free + 'UpperArm').y - at(live, free + 'Hand').y > .4)
  })
}

test('the trunk leans after a glass the arm does not reach', () => {
  const live = guest('left'), pose = poseOf(live)
  show(live, pose)
  const upright = at(live, 'neck').z
  pose.hands.left.at.set(.08, .85, .75)
  show(live, pose)
  assert.ok(at(live, 'neck').z > upright + .02)
})

test('neck, head and eyes share a look, and a host’s own head takes all of it', () => {
  const live = person({ figure: 1 }), pose = poseOf(live, { head: about(up, .6) }), yaw = name => { const to = v(0, 0, 1).applyQuaternion(facing(live, name)); return Math.atan2(to.x, to.z) }
  const eye = live.root.getObjectByName('leftEye')
  show(live, pose)
  assert.ok(yaw('neck') > .15 && yaw('neck') < yaw('head') && yaw('head') < .6 && yaw('head') > .45)
  assert.ok(Math.abs(twistOf(eye.quaternion, up)) > .05)
  live.useMouth(v(0, .02, .1))
  show(live, pose)
  near(yaw('head'), .6, 1e-6)
})

test('the lips are known before the glass is, so it can be brought there', () => {
  const live = guest('right'), pose = poseOf(live, { risen: 1, afoot: 1, head: about(v(1, 0, 0), -.3) })
  live.poseTrunk(pose)
  const lips = live.mouthAt(v()), head = live.poser.place('head')
  assert.ok(lips.z > head.z + .05 && Math.abs(lips.x - head.x) < .01, `${lips.toArray()} ${head.toArray()}`)
  live.poseLimbs(pose)
  live.root.updateMatrixWorld(true)
  assert.ok(at(live, 'head').distanceTo(head) < 1e-6)
})

test('an ankle crossed over the other uncrosses on the way up', () => {
  const live = person({ figure: 0, hold: 'right', grip: .033 }, { legs: 'left-ankle' }), pose = poseOf(live), over = () => at(live, 'leftFoot').x - at(live, 'rightFoot').x
  show(live, pose)
  assert.ok(over() < 0)
  show(live, Object.assign(pose, { risen: 1, afoot: 1 }))
  near(over(), live.feet.left.x - live.feet.right.x, .002)
})

test('the skinned sole follows the floor and requested lift through push-off (#332)', () => {
  for (const figure of [0, 1]) for (const shoeStyle of ['classic', 'heels']) {
    const live = person({ figure, shoeStyle, hold: 'left', grip: .033 }), { mesh } = live
    const { skinIndex, skinWeight } = mesh.geometry.attributes
    for (const side of ['left', 'right']) {
      const pose = poseOf(live, { risen: 1, afoot: 1 }), vertices = [], point = v()
      const shoe = new Set([side + 'Foot', side + 'Toes'])
      for (let i = 0; i < skinIndex.count; i++) for (let k = 0; k < 4; k++) {
        if (skinWeight.getComponent(i, k) > .5 && shoe.has(mesh.skeleton.bones[skinIndex.getComponent(i, k)].name)) vertices.push(i)
      }
      for (const flex of [1, 0, .5]) for (const pitch of [.6, .45, .3, .15, 0, -.2, .75]) for (const lift of [0, .06]) {
        Object.assign(pose.feet[side], { pitch, flex, lift })
        show(live, pose)
        let low = Infinity
        for (const i of vertices) low = Math.min(low, mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y)
        near(low, lift, .0005, JSON.stringify({ figure, shoeStyle, side, pitch, flex, lift }))
      }
    }
  }
})

test('a standing sole stays on the floor when its neighbour rests on a rail (#330)', () => {
  for (const figure of [0, 1]) {
    const live = person({ figure }), { mesh } = live
    const { skinIndex, skinWeight } = mesh.geometry.attributes
    for (const side of ['left', 'right']) {
      const pose = poseOf(live, { risen: 1, afoot: 1 }), sign = side === 'left' ? 1 : -1
      Object.assign(pose.feet[side], { x: .14*sign, z: .06, flex: 1 })
      const shoe = new Set([side + 'Foot', side + 'Toes'])
      for (const lift of [0, .15, 0]) {
        Object.assign(pose.feet[other(side)], { x: -.12*sign, z: lift ? .18 : 0, lift })
        show(live, pose)
        let sole = Infinity
        for (let i = 0; i < skinIndex.count; i++) for (let k = 0; k < 4; k++) {
          if (skinWeight.getComponent(i, k) > .5 && shoe.has(mesh.skeleton.bones[skinIndex.getComponent(i, k)].name)) {
            sole = Math.min(sole, mesh.getVertexPosition(i, v()).y)
          }
        }
        near(sole, 0, .0005, 'standing sole')
        near(at(live, other(side) + 'Foot').y, live.shoe.sole + lift, .0005, 'other ankle')
      }
    }
  }
})

test('adults and children sit with both feet on the floor and rise to their own height', () => {
  for (const live of [person({ figure: 1 }), person({ figure: 0, bottom: 'skirt' }), person({}, { make: child })]) {
    const pose = poseOf(live), sole = live.poser.rest.get('leftFoot').y, stands = live.poser.rest.get('leftUpperLeg').y
    show(live, pose)
    const sits = at(live, 'leftUpperLeg').y
    assert.ok(sits < stands - .1)
    for (const side of ['left', 'right']) near(at(live, side + 'Foot').y, sole, .01, 'seated')
    show(live, Object.assign(pose, { risen: 1, afoot: 1 }))
    near(at(live, 'leftUpperLeg').y, stands, .002)
    for (const side of ['left', 'right']) near(at(live, side + 'Foot').y, sole, .002, 'standing')
  }
})

test('a hand lies on its own thigh, as that thigh goes up, and comes down onto it from a table', () => {
  for (const options of [{ figure: 1 }, { figure: 0, bottom: 'skirt' }]) {
    const live = person({ ...options, hold: 'left', grip: .033 }), pose = poseOf(live), hand = Object.assign(pose.hands.right, { rests: 1, at: v(-.12, .76, .36), along: v(0, 0, 1), facing: v(0, -1, 0) })
    show(live, pose)
    const table = at(live, 'rightHand').y
    assert.ok(table > .76)
    hand.lap = 1
    show(live, pose)
    const from = () => at(live, 'rightHand').sub(at(live, 'rightUpperLeg')), lap = from()
    assert.ok(at(live, 'rightHand').y < table - .05 && lap.z > .1)
    show(live, Object.assign(pose, { risen: .2 }))
    near(from().length(), lap.length(), .02)
  }
})

test('every finger lies flat in a hand on a table, each its own way, and the hand is down on it', () => {
  for (const figure of [0, 1]) for (const side of ['left', 'right']) {
    const live = person({ figure }), pose = poseOf(live), s = side === 'left' ? 1 : -1, ways = []
    Object.assign(pose.hands[side], { rests: 1, at: v(.16*s, .76, .36), along: v(0, 0, 1), facing: v(0, -1, 0) })
    show(live, pose)
    for (const digit of ['Index', 'Middle', 'Ring', 'Little']) {
      const [a, b, c] = ['Proximal', 'Intermediate', 'Distal'].map(joint => at(live, side + digit + joint))
      for (const [from, to] of [[a, b], [b, c]]) {
        const down = -Math.asin(to.clone().sub(from).normalize().y)*180/Math.PI
        assert.ok(down > 0 && down < 20, `${side} ${digit} points ${down}° down`)
      }
      const way = c.sub(a)
      ways.push(Math.atan2(s*way.x, way.z))
    }
    // From the index finger out to the little one, on the hand's outer side.
    for (let i = 1; i < ways.length; i++) assert.ok(ways[i] > ways[i - 1], ways.join())
    // The palm, every finger and the thumb come down together.
    const lows = new Map(), { position, skinIndex } = live.mesh.geometry.attributes, bones = live.mesh.skeleton.bones
    for (let i = 0; i < position.count; i++) {
      const part = RegExp(`^${side}(Hand|Thumb|Index|Middle|Ring|Little)`).exec(bones[skinIndex.getX(i)].name)?.[1]
      if (part) lows.set(part, Math.min(lows.get(part) ?? Infinity, live.mesh.getVertexPosition(i, v()).applyMatrix4(live.mesh.matrixWorld).y))
    }
    assert.equal(lows.size, 6)
    for (const [part, low] of lows) assert.ok(low > .759 && low < .767, `${part} is ${low - .76} m off the table`)
  }
})

test('feet stand on a stool’s ring', () => {
  const live = person({ figure: 1 }, { seat: { ring: { y: .15, radius: .2 } } })
  show(live, poseOf(live))
  for (const side of ['left', 'right']) near(at(live, side + 'Foot').y - live.shoe.sole, .15, .01)
})

// How deep the free hand is in the body or its clothes: along the normal of what is nearest. Beside a hem is not inside it.
function deepest(live, free, sleeve = false) {
  const cell = .03, cells = new Map(), p = v(), n = v(), turn = new Matrix4()
  const key = (x, y, z) => [x, y, z].map(c => Math.floor(c/cell)).join(), hand = RegExp(`^${free}(${sleeve ? 'LowerArm|' : ''}Hand|Index|Middle|Ring|Little|Thumb)`), arms = /(Shoulder|Arm|Hand|Index|Middle|Ring|Little|Thumb)|head|neck|Eye/
  const touching = []
  for (const mesh of live.mesh.parent.children) {
    if (!mesh.isSkinnedMesh) continue
    const { bones, boneInverses } = mesh.skeleton, { position, normal, skinIndex } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const at = skinIndex.getX(i), { name } = bones[at], own = hand.test(name)
      if (!own && arms.test(name)) continue
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld)
      if (own) { touching.push(p.clone()); continue }
      n.fromBufferAttribute(normal, i)
      // The lining of a coat faces in.
      if (!/Leg$/.test(name) && n.x*position.getX(i) + n.z*position.getZ(i) < 0) continue
      n.transformDirection(turn.multiplyMatrices(bones[at].matrixWorld, boneInverses[at]))
      const of = key(p.x, p.y, p.z)
      if (!cells.has(of)) cells.set(of, [])
      cells.get(of).push([p.clone(), n.clone()])
    }
  }
  let deep = 0
  for (const q of touching) {
    let best = cell, gap = 0
    for (const x of [-cell, 0, cell]) for (const y of [-cell, 0, cell]) for (const z of [-cell, 0, cell]) for (const [b, n] of cells.get(key(q.x + x, q.y + y, q.z + z)) ?? []) {
      const far = b.distanceTo(q)
      if (far < best) { best = far; gap = p.subVectors(q, b).dot(n); if (gap > -.7*far) gap = Math.max(gap, 0) }
    }
    deep = Math.max(deep, -gap)
  }
  return deep
}

// How far along the thigh, from hip to knee, a hand lies, and how near the cloth it is.
function rested(live, free) {
  const hip = at(live, free + 'UpperLeg'), thigh = at(live, free + 'LowerLeg').sub(hip), cloth = [], hand = []
  for (const mesh of live.mesh.parent.children) {
    if (!mesh.isSkinnedMesh) continue
    const { position, skinIndex } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const { name } = mesh.skeleton.bones[skinIndex.getX(i)], own = name.startsWith(free) && /Hand|Index|Middle|Ring|Little/.test(name)
      if (own || /Leg$|^Skirt/.test(name)) (own ? hand : cloth).push(mesh.getVertexPosition(i, v()).applyMatrix4(mesh.matrixWorld))
    }
  }
  return { share: at(live, free + 'MiddleProximal').sub(hip).dot(thigh)/thigh.lengthSq(), off: Math.min(...hand.map(p => Math.min(...cloth.map(q => q.distanceTo(p))))) }
}
for (const [side, options, legs] of [['left', { figure: 1, jacket: 'blazer', top: 'button-up' }], ['right', { figure: 0, jacket: 'blazer', top: 'button-up' }], ['left', { figure: 1, jacket: 'blazer', top: 'button-up' }, 'right-ankle'], ['right', { figure: 0, jacket: 'blazer', top: 'button-up' }, 'left-ankle'], ['left', { figure: 1, height: 1.95, jacket: 'blazer' }, 'right-ankle'], ['left', { figure: 0, bottom: 'skirt' }, 'right-ankle'], ['left', { figure: 0, bottom: 'skirt' }]]) {
  test(`a hand rests as far along the thigh as the host says ${JSON.stringify(options)} ${legs ?? ''}`, () => {
    const free = other(side), [near, own] = [options.bottom ? .4 : legs ? .2 : .28, undefined].map(lap => {
      const live = person({ hold: side, grip: .033, ...options }, { legs, lap }), pose = poseOf(live)
      Object.assign(pose.hands[free], { rests: 1, lap: 1 })
      show(live, pose)
      const { share, off } = rested(live, free)
      assert.ok(off < (options.bottom ? .012 : .008), `${lap}: ${off} m off the cloth`)
      if (!options.bottom) assert.ok(deepest(live, free) < .006, `${lap}: ${deepest(live, free)} m in the clothes`)
      return share
    })
    assert.ok(near < own - .03, `${near} of the thigh, not ${own}`)
  })
}

for (const [side, options] of [['left', { figure: 1, jacket: 'blazer', top: 'button-up' }], ['right', { figure: 0, jacket: 'blazer', bottom: 'skirt' }], ['left', { figure: 1, height: 1.5, weight: 1 }], ['right', { figure: 1, height: 2.05, weight: -1, jacket: 'blazer' }]]) {
  test(`an empty hand keeps clear of the clothes from table or lap to walking away ${JSON.stringify(options)}`, () => {
    const free = other(side), s = free === 'left' ? 1 : -1
    for (const lap of [false, true]) {
      const live = person({ hold: side, grip: .033, ...options }), pose = poseOf(live), hand = pose.hands[free], arm = free + 'UpperArm'
      Object.assign(hand, lap ? { lap: 1 } : { at: v(.12*s, .76, .36), along: v(-.5*s, -.2, .8).normalize(), facing: v(0, -1, 0) })
      let before = null
      for (let k = 0; k <= 40; k++) {
        const go = k/16
        Object.assign(pose, { risen: Math.min(1, Math.max(0, 1.25*go - .25)), afoot: Math.min(1, Math.max(0, 1.5*go - .3)) })
        hand.rests = 1 - Math.min(1, 1.6*go)
        // And then the first steps.
        const walks = Math.max(0, k - 16)/24
        hand.swing = .4*Math.sin(2*Math.PI*walks)
        for (const of of ['left', 'right']) pose.feet[of].z = live.feet[of].z + (of === free ? -1 : 1)*.2*Math.sin(2*Math.PI*walks)
        show(live, pose)
        // Resting, it lies on the cloth. From there on it is clear of it.
        if (go > .1) assert.ok(deepest(live, free) < .006, `${lap ? 'lap' : 'table'} ${k}: ${deepest(live, free)}`)
        const now = at(live, free + 'Hand').sub(at(live, arm))
        if (before) assert.ok(now.distanceTo(before) < .16, `it jumps ${now.distanceTo(before)} m at ${k}`)
        before = now
      }
    }
  })
}

for (const [side, options, make] of [['left', { figure: 1, jacket: 'blazer', top: 'button-up' }], ['right', { figure: 0, bottom: 'dress' }], ['right', { figure: 1, height: 2.05, weight: -1 }], ['left', { figure: 0, height: 1.55, weight: 1, jacket: 'blazer', bottom: 'skirt' }], ['left', {}, child]]) {
  test(`an empty hand asked to go through its own body goes round it ${make?.name ?? 'human'} ${JSON.stringify(options)}`, () => {
    const live = person({ hold: side, grip: .033, ...options }, { make }), free = other(side), s = free === 'left' ? 1 : -1, pose = poseOf(live), hand = pose.hands[free], tall = live.poser.rest.get('head').y/1.55
    const sits = (show(live, pose), at(live, 'leftUpperLeg').y)
    // Over the thigh and down through it, in front of the chest and into it, and by the hip and into that.
    const ways = [[0, v(.09*s, sits + .25, .2), v(.09*s, sits + .06*tall, .2)], [0, v(.05*s, sits + .3, .4), v(.05*s, sits + .25, .08)], [1, v(.35*s, .85*tall, .05), v(.1*s, .85*tall, .03)], [1, v(.1*s, 1.15*tall, .35), v(.07*s, 1.15*tall, .08)]]
    for (const [risen, from, to] of ways) {
      let before = null
      for (let k = 0; k <= 20; k++) {
        Object.assign(pose, { risen, afoot: risen })
        Object.assign(hand, { rests: 1, swing: 0, along: v(-.3*s, -.1, 1).normalize(), facing: v(-.3*s, -1, 0).normalize() })
        hand.at.copy(from).lerp(to, k/20)
        show(live, pose)
        assert.ok(deepest(live, free) < .006, `${risen} ${to.toArray()} ${k}: ${deepest(live, free)}`)
        const now = at(live, free + 'Hand')
        // A shoe beneath a seated thigh must not lift a hand above the chest.
        if (!risen && k === 0 && from.z === .2) assert.ok(now.y < from.y + .1, `hand lifted ${now.y - from.y} m`)
        if (before) assert.ok(now.distanceTo(before) < .08, `it jumps ${now.distanceTo(before)} m`)
        before = now
      }
    }
    // Beside them on a seat, and swinging as they turn.
    hand.rests = 0
    for (const [risen, yaw, swing] of [[0, 0, 0], [0, .3*s, 0], [1, .3, .3], [1, -.3, .3], [1, .3, -.3], [1, -.3, -.3]]) {
      Object.assign(pose, { risen, afoot: risen, trunk: about(up, yaw) })
      hand.swing = swing
      for (const of of ['left', 'right']) pose.feet[of].z = live.feet[of].z - (of === free ? 1 : -1)*.5*swing*tall
      show(live, pose)
      assert.ok(deepest(live, free) < .006, `hanging ${risen} ${yaw} ${swing}: ${deepest(live, free)}`)
    }
  })
}

test('a person from a worker is posed the same, wherever the host puts them', () => {
  const { root } = human({ ...low, figure: 0, bottom: 'skirt', hold: 'right', grip: .033 }), sits = structuredClone(seatedPose(root, seat)), parcel = packFigure(root)
  const twin = unpackFigure(structuredClone(parcel, { transfer: [parcel.buffer] }))
  twin.position.set(2, .5, -1); twin.rotation.y = 1.2; twin.scale.setScalar(1.1)
  const [a, b] = [root, twin].map(figure => livePose(figure, { seat, sits })), pose = poseOf(a, { smile: .5, blink: .2, browLift: .5 })
  show(a, pose); show(b, pose)
  twin.updateMatrixWorld(true)
  for (let i = 0; i < a.mesh.geometry.attributes.position.count; i += 97) {
    const here = a.mesh.getVertexPosition(i, v()).applyMatrix4(a.mesh.matrixWorld), there = twin.worldToLocal(b.mesh.getVertexPosition(i, v()).applyMatrix4(b.mesh.matrixWorld))
    assert.ok(here.distanceTo(there) < 1e-5)
  }
})

test('reset gives back the person as made, and what cannot be posed is refused', () => {
  const { root } = human({ ...low, figure: 1 }), bones = root.getObjectByName('Figure').skeleton.bones, was = bones.map(b => [...b.position.toArray(), ...b.quaternion.toArray()])
  const live = livePose(root)
  show(live, poseOf(live, { trunk: about(v(1, 0, 0), .3), smile: 1 }))
  assert.notDeepEqual(bones.map(b => [...b.position.toArray(), ...b.quaternion.toArray()]), was)
  live.reset()
  bones.forEach((b, i) => [...b.position.toArray(), ...b.quaternion.toArray()].forEach((x, k) => near(x, was[i][k], 1e-9, b.name)))
  assert.throws(() => livePose(human({ detail: 'low' }).root), TypeError)
  assert.throws(() => livePose(human({ ...low, stand: 'seat' }).root), TypeError)
  assert.throws(() => livePose(root, { seat }), TypeError)
  assert.throws(() => seatedPose(root, { height: 2 }), RangeError)
  for (const at of [{ lap: .2 }, { lap: .7 }, { lap: NaN }, { lap: null }, { lap: .1, legs: 'left-ankle' }, { lap: .4, legs: 'left-knee' }]) assert.throws(() => seatedPose(root, { ...seat, ...at }), RangeError)
  assert.throws(() => seatedPose(human({ ...low, bottom: 'skirt' }).root, { ...seat, lap: .3 }), RangeError)
})

// Sample the skin after all joint weights, also between vertices. A coarse edge
// can pass through a narrow handle while both ends are outside it.
function clearance(live, side, target) {
  const { mesh } = live, { geometry, skeleton } = mesh, { skinIndex } = geometry.attributes
  const fingers = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'], least = fingers.map(() => Infinity)
  const points = new Map(), back = target.turn.clone().invert(), sample = v()
  const gap = p => Math.hypot(p.x, p.z) - target.radius - target.taper*p.y
  let clear = Infinity
  for (let i = 0; i < skinIndex.count; i++) {
    const name = skeleton.bones[skinIndex.getX(i)].name
    if (!name.startsWith(side)) continue
    const finger = fingers.findIndex(d => name.startsWith(side + d))
    if (finger < 0 && name !== side + 'Hand') continue
    const point = mesh.getVertexPosition(i, v()).applyMatrix4(mesh.matrixWorld).sub(target.at).applyQuaternion(back)
    points.set(i, { point, finger })
    clear = Math.min(clear, gap(point))
    if (finger >= 0) least[finger] = Math.min(least[finger], gap(point))
  }
  const vertices = clear, index = geometry.index.array
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = points.get(index[i+k]), b = points.get(index[i+(k+1)%3])
    if (!a || !b) continue
    for (let n = 1; n < 8; n++) {
      const d = gap(sample.lerpVectors(a.point, b.point, n/8))
      clear = Math.min(clear, d)
      if (a.finger >= 0 && a.finger === b.finger) least[a.finger] = Math.min(least[a.finger], d)
    }
  }
  return { clear, least, fingers, vertices }
}

function contact(live, side, target, closed) {
  const { clear, least, fingers } = clearance(live, side, target)
  assert.ok(clear >= 0, side + ' crossed the wall by ' + -clear)
  if (closed) for (const [i, d] of least.entries()) assert.ok(d < .002, side + fingers[i] + ' off wall ' + d)
}

for (const detail of ['low', 'high']) test('one hand takes a handle while the other changes glasses at ' + detail + ' detail', () => {
  const live = livePose(human({ ...low, detail, hold: 'left' }).root), pose = poseOf(live)
  for (const [side, s] of [['left', 1], ['right', -1]]) {
    const hand = pose.hands[side]
    hand.at.set(.115*s, 1.22, .34)
    hand.turn.setFromAxisAngle(v(1, 0, 0), s*.22)
    hand.elbow.set(.3*s, -1, -.2)
  }
  for (const [left, right, taper] of [[.02, .06, 0], [.042, .022, .16], [.06, .033, -.12], [.01, .042, 0]]) {
    Object.assign(pose.hands.left, { radius: left, taper, round: left !== .01 })
    Object.assign(pose.hands.right, { radius: right })
    for (const amount of [.5, .75, 1]) {
      pose.hands.left.grasp = pose.hands.right.grasp = amount
      show(live, pose)
      for (const side of ['left', 'right']) {
        const hand = pose.hands[side]
        assert.ok(live.grips[side].at.distanceTo(hand.at) < .00001)
        contact(live, side, hand, amount === 1)
      }
    }
  }
})

test('the wrist and fingertips return the same way, the index points and an impossible size fails', () => {
  const live = livePose(human(low).root), pose = poseOf(live), hand = pose.hands.left
  hand.at.set(.115, 1.22, .34)
  const path = [], tip = () => at(live, 'leftIndexDistal')
  for (let i = 0; i <= 100; i++) {
    hand.grasp = i/100
    show(live, pose)
    if (i) assert.ok(tip().distanceTo(path[i-1]) < .02)
    path.push(tip())
  }
  for (let i = 100; i >= 0; i--) {
    hand.grasp = i/100
    show(live, pose)
    assert.ok(tip().distanceTo(path[i]) < 1e-6)
  }
  hand.rests = 1
  hand.facing.set(-1, 0, 0)
  hand.along.set(0, 0, 1)
  const reach = gesture => {
    hand.gesture = gesture
    show(live, pose)
    return at(live, 'leftMiddleDistal').z
  }
  const open = reach('open'), relaxed = reach('relaxed'), pointing = reach('point')
  assert.ok(open > relaxed && relaxed > pointing && tip().z > pointing + .035)
  hand.grasp = 1
  for (const radius of [NaN, .009, .061]) {
    hand.radius = radius
    assert.throws(() => live.pose(pose), RangeError)
  }
  hand.radius = .035
  hand.taper = .21
  assert.throws(() => live.pose(pose), RangeError)
})

test('both sleeves clear a blazer even with elbows aimed inward', () => {
  const live = livePose(human({ ...low, jacket: 'blazer', top: 'button-up' }).root), pose = poseOf(live)
  for (const [side, s] of [['left', 1], ['right', -1]]) {
    const hand = pose.hands[side]
    hand.grasp = 1
    hand.at.set(.11*s, 1.22, .34)
    hand.elbow.set(-s*.42, -1, -.15)
  }
  show(live, pose)
  for (const side of ['left', 'right']) {
    assert.ok(live.grips[side].at.distanceTo(pose.hands[side].at) < .00001)
    assert.ok(deepest(live, side, true) < .001)
  }
})

test('a hand clears a separately drawn blazer before and after GLB export', async () => {
  installCanvas()
  for (const [make, detail, height] of [[human, 'high', 1.04], [child, 'low', .87]]) {
    const { root } = make({ detail, skeleton: 'humanoid', jacket: 'blazer', top: 'button-up' })
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    for (const model of [root, scene]) {
      const live = livePose(model), pose = poseOf(live), hand = pose.hands.left, start = at(live, 'leftHand')
      assert.ok(model.getObjectByName('Jacket').isSkinnedMesh)
      hand.rests = 1
      hand.at.set(.09, height, .02)
      show(live, pose)
      assert.ok(deepest(live, 'left') < .006, make.name + ' hand in blazer')
      assert.ok(at(live, 'leftHand').x > .15)
      hand.at.set(.32, height, .28)
      show(live, pose)
      near(at(live, 'leftHand').x, .32, .001)
      live.reset()
      assert.ok(start.distanceTo(at(live, 'leftHand')) < 1e-6)
    }
  }
})

test('pull a free wrist with the hand following the forearm, then release it', () => {
  for (const [make, detail, height] of [[human, 'low', 1.04], [child, 'high', .87]]) {
    const { root } = make({ detail, skeleton: 'humanoid', jacket: 'blazer', top: 'button-up' })
    const live = livePose(root), pose = poseOf(live)
    const wrist = side => at(live, side + 'Hand')
    const start = wrist('left')
    const angle = (side, a, b, c) => {
      const joint = at(live, side + b)
      return joint.clone().sub(at(live, side + a)).angleTo(at(live, side + c).sub(joint))
    }
    const check = side => {
      assert.ok(angle(side, 'LowerArm', 'Hand', 'MiddleProximal') < .45)
      assert.ok(angle(side, 'UpperArm', 'LowerArm', 'Hand') < 2.5)
      assert.ok(deepest(live, side) < .006, side + ' in jacket')
    }
    show(live, pose)
    const hanging = wrist('left')
    const near = v(.32, height + .14, .26), far = v(-1.5, height + .4, .65)
    const shoulder = at(live, 'rightUpperArm')
    pose.hands.left.wrist = near.clone()
    pose.hands.right.wrist = far.clone()
    show(live, pose)
    assert.ok(wrist('left').distanceTo(near) < .001)
    const raised = at(live, 'rightUpperArm')
    assert.ok(raised.distanceTo(shoulder) > .005)
    assert.ok(angle('right', 'UpperArm', 'LowerArm', 'Hand') < .04)
    assert.ok(wrist('right').sub(raised).angleTo(far.clone().sub(raised)) < .001)
    for (const side of ['left', 'right']) check(side)
    assert.ok(near.equals(pose.hands.left.wrist) && far.equals(pose.hands.right.wrist))
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? 1 : -1
      pose.hands[side].wrist.set(.09 * sign, height, .02)
      live.pull(pose)
      live.root.updateMatrixWorld(true)
      check(side)
      show(live, pose)
      check(side)
      pose.hands[side].wrist.copy(live.poser.rest.get(side + 'UpperArm'))
      show(live, pose)
      check(side)
      pose.hands[side].wrist = null
    }
    show(live, pose)
    assert.ok(wrist('left').distanceTo(hanging) < 1e-6)
    live.reset()
    assert.ok(wrist('left').distanceTo(start) < 1e-6)
  }
})

test('a grip takes priority over a dragged wrist until let go', () => {
  const live = guest('left'), pose = poseOf(live), hand = pose.hands.left
  const wrist = () => at(live, 'leftHand')
  for (const grasp of [null, .25, 1]) {
    Object.assign(hand, { grasp, wrist: null })
    show(live, pose)
    const holding = wrist()
    hand.wrist = v(.44, 1.15, .12)
    show(live, pose)
    assert.ok(holding.distanceTo(wrist()) < 1e-6)
  }
  hand.grasp = 0
  hand.gesture = 'point'
  show(live, pose)
  assert.ok(wrist().distanceTo(hand.wrist) < .001)
  const tip = at(live, 'leftMiddleDistal')
  hand.gesture = 'open'
  show(live, pose)
  assert.ok(at(live, 'leftMiddleDistal').distanceTo(tip) > .02)
  hand.gesture = 'unknown'
  assert.throws(() => live.pose(pose), /gesture/)
  hand.gesture = null
  hand.wrist.z = Infinity
  assert.throws(() => live.pose(pose), /wrist/)
})

test('drag either ankle within reach and let go without moving the planted foot', () => {
  for (const [make, detail] of [[human, 'low'], [child, 'high']]) {
    const { root } = make({ detail, skeleton: 'humanoid' })
    const live = livePose(root), pose = poseOf(live)
    show(live, pose)
    for (const side of ['left', 'right']) {
      const foot = pose.feet[side], sign = side === 'left' ? 1 : -1
      const joint = name => at(live, side + name)
      const hip = joint('UpperLeg'), rest = joint('Foot'), planted = at(live, other(side) + 'Foot')
      const length = hip.distanceTo(rest), near = hip.clone().add(v(.1*sign, -.72, .24).multiplyScalar(length))
      const pull = target => {
        foot.ankle = target.clone()
        show(live, pose)
        const knee = joint('LowerLeg'), ankle = joint('Foot')
        const thigh = knee.clone().sub(hip), shin = ankle.clone().sub(knee)
        assert.ok(thigh.angleTo(shin) < 2.3)
        assert.ok(thigh.angleTo(v(0, -1, 0)) < 1.94)
        assert.ok(root.getObjectByName(side + 'Foot').quaternion.angleTo(new Quaternion()) < .8)
        const soles = partBox(root, 'Soles') ?? partBox(root, 'Shoes')
        assert.ok(soles.min.y >= -.001)
        assert.ok(at(live, other(side) + 'Foot').distanceTo(planted) < 1e-6)
        assert.ok(foot.ankle.equals(target))
        return ankle
      }
      assert.ok(pull(near).distanceTo(near) < .001)
      assert.ok(pull(hip.clone().add(v(2*sign, 0, 0))).distanceTo(hip) >= length)
      const far = hip.clone().add(v(.2*sign, -.5, 1.7))
      const reach = pull(far).sub(hip)
      assert.ok(reach.length() >= length && reach.angleTo(far.sub(hip)) < .001)
      for (const delta of [[0, 0, 0], [0, -.1, -.28], [0, .1, .05], [2*sign, -1, 0], [0, -4, 0]]) pull(hip.clone().add(v(...delta)))
      foot.ankle = v(NaN, 0, 0)
      assert.throws(() => live.pose(pose), /ankle/)
      foot.ankle = null
      show(live, pose)
      assert.ok(joint('Foot').distanceTo(rest) < 1e-6)
    }
    pose.feet.left.ankle = v(.2, .4, .25)
    show(live, pose)
    live.reset()
    assert.ok(at(live, 'leftFoot').distanceTo(live.poser.rest.get('leftFoot')) < 1e-6)
  }
})

test('turn a head from the trunk without adding up three extreme turns', () => {
  for (const make of [human, child]) {
    const live = livePose(make(low).root), pose = poseOf(live)
    const trunk = about(up, .59).multiply(about(v(1, 0, 0), -.14))
    pose.trunk.copy(trunk)
    const head = pose.head
    const check = (side, above, tilt, scale) => {
      turnHead(pose, side, above, tilt)
      assert.equal(pose.head, head)
      assert.ok(pose.trunk.equals(trunk))
      const expected = trunk.clone().multiply(new Quaternion().setFromEuler(new Euler(-above*scale, side*scale, tilt*scale, 'YXZ')))
      near(head.angleTo(expected), 0, 1e-6)
      show(live, pose)
      for (const [name, share] of [['neck', .4], ['head', .86]]) {
        near(facing(live, name).angleTo(trunk.clone().slerp(expected, share)), 0, 1e-6)
      }
    }
    check(.4, .18, -.07, 1)
    for (const sign of [-1, 1]) {
      check(5*sign, 0, 0, 1.25/5)
      check(0, 5*sign, 0, (sign > 0 ? .6 : .78)/5)
      check(0, 0, 5*sign, .5/5)
      check(1.25*sign, .6, -.5*sign, 1/Math.sqrt(3))
      assert.ok(live.root.getObjectByName('leftEye').quaternion.angleTo(new Quaternion()) > .05)
    }
    check(0, 0, 0, 1)
    for (const bad of [NaN, Infinity, '0']) {
      assert.throws(() => turnHead(pose, .4, bad), /angle/)
      assert.ok(head.equals(trunk))
    }
    live.reset()
  }
})

for (const side of ['left', 'right']) test('a fitted grip rests on the open palm and returns without changing its fit on the ' + side, () => {
  const live = guest(side), pose = poseOf(live), hand = pose.hands[side], sign = side === 'left' ? 1 : -1
  const bones = ['Hand', 'ThumbDistal', 'IndexDistal', 'LittleDistal', 'Grip']
  const sample = () => bones.map(name => at(live, side + name))
  show(live, pose)
  const closed = sample(), start = hand.at.clone()
  const palm = v(.18*sign, .76, .32), path = []
  // The host carries the open hand over the surface before setting it down.
  Object.assign(hand, { fitted: true, rests: 1, facing: v(0, -1, 0), along: v(0, 0, 1) })
  const mesh = live.mesh, { skinIndex, skinWeight } = mesh.geometry.attributes, skin = []
  for (let i = 0; i < skinIndex.count; i++) {
    const name = mesh.skeleton.bones[skinIndex.getX(i)].name
    if (skinWeight.getX(i) > .5 && name.startsWith(side) && /Hand|Thumb|Index|Middle|Ring|Little/.test(name)) skin.push(i)
  }
  const frame = i => {
    hand.grasp = 1 - i/100
    const t = Math.max(0, i/50 - 1)
    hand.at.lerpVectors(start, palm, t)
    show(live, pose)
    return sample()
  }
  for (let i = 0; i <= 100; i++) {
    const points = frame(i), previous = i ? path[i - 1] : closed
    points.forEach((point, k) => assert.ok(point.distanceTo(previous[k]) < (i ? .02 : 1e-6), bones[k] + ' at ' + i))
    const low = Math.min(...skin.map(k => mesh.getVertexPosition(k, v()).applyMatrix4(mesh.matrixWorld).y))
    assert.ok(low > palm.y - .001, 'fingers at ' + i + ': ' + low)
    if (i === 100) near(low, palm.y, .001, 'fingers on the table')
    path.push(points)
  }
  for (let i = 100; i >= 0; i--) frame(i).forEach((point, k) => near(point.distanceTo(path[i][k]), 0, 1e-6))
  Object.assign(pose.hands[other(side)], { fitted: true, grasp: 1 })
  assert.throws(() => show(live, pose), /fitted grip/)
})

test('the thumb and fingers release a stationary glass and recover their fitted contact (#333)', () => {
  for (const figure of [0, 1]) for (const side of ['left', 'right']) {
    const live = person({ figure, hold: side, grip: .033 }), pose = poseOf(live), hand = pose.hands[side]
    hand.radius = .033
    const centre = hand.at.clone(), path = []
    for (let step = 0; step <= 40; step++) {
      const i = Math.min(step, 40 - step)
      hand.open = i/20
      show(live, pose)
      near(at(live, side + 'Grip').distanceTo(centre), 0, 1e-5)
      const { clear, least, vertices } = clearance(live, side, hand)
      // closeHandSteps allows half a millimetre of give in the skin. A coarse
      // thumb edge can sit deeper than its ends when the grip is fully closed.
      assert.ok(vertices >= -.001, side + ' skin at ' + i + ': ' + vertices)
      if (!step) for (const d of least) assert.ok(d < .002)
      if (step) assert.ok(clear >= Math.min(-.001, path[0].clear) - 1e-6)
      if (i === 20) for (const d of least) assert.ok(d > .005)
      if (step <= 20) path.push({ clear, least })
      else least.forEach((d, k) => near(d, path[i].least[k], 1e-6))
    }
  }
})

test('a standing reach moves the hips over planted feet and leaves the targets alone', () => {
  const live = livePose(human(low).root), pose = poseOf(live, { risen: 1, afoot: 1 })
  const { left, right } = pose.hands
  left.grasp = 1
  left.at.set(.15, 1.25, .9)
  right.grasp = 0
  right.rests = 1
  right.at.set(-.25, 1.1, .35)
  right.along.set(0, 0, -1)
  right.facing.set(0, -1, 0)
  const before = JSON.stringify(pose)
  const bend = () => at(live, 'rightHand').sub(at(live, 'rightLowerArm')).angleTo(at(live, 'rightMiddleProximal').sub(at(live, 'rightHand')))
  const miss = () => live.grips.left.at.distanceTo(left.at)
  const hips = () => at(live, 'hips').z
  const wrists = { limit: 1.5, toward: 1.2, right: 1 }
  const give = { most: .14, pace: .7, ease: .25 }
  live.pose(pose)
  const stood = hips(), feet = ['leftFoot', 'rightFoot'].map(name => at(live, name))
  assert.ok(miss() > .06 && bend() > 2)
  live.pose(pose, { wrists, give })
  assert.ok(miss() < .002, 'reached the grip')
  assert.ok(bend() < 1.25, 'turned the free palm back toward the forearm')
  assert.ok(hips() > stood + .06 && hips() <= stood + give.most)
  feet.forEach((point, i) => near(point.distanceTo(at(live, ['leftFoot', 'rightFoot'][i])), 0, .0001))
  assert.equal(JSON.stringify(pose), before)
  live.pose(pose, { give: { ...give, forward: false } })
  near(hips(), stood, 1e-8)
  live.pose(pose, { give, elapsed: .02 })
  near(hips() - stood, .014, 1e-8)
  left.at.z = .3
  live.pose(pose, { give, elapsed: .02 })
  near(hips() - stood, .009, 1e-8)
  left.at.z = .08
  live.pose(pose, { give: { ...give, above: 1.3 } })
  near(hips(), stood, 1e-8)
  live.pose(pose, { give })
  assert.ok(hips() < stood - .08 && hips() >= stood - give.most)
  live.pose(pose)
  near(hips(), stood, 1e-8)
})

test('a hip allowance needs a standing figure and a wrist limit needs a finite angle', () => {
  const live = guest('left'), pose = poseOf(live), give = { most: .1, pace: .7, ease: .25 }
  assert.throws(() => live.pose(pose, { give }), /standing/)
  pose.risen = pose.afoot = 1
  assert.throws(() => live.pose(pose, { give: { ...give, pace: -1 } }), /nonnegative/)
  assert.throws(() => live.pose(pose, { give, elapsed: -1 }), /elapsed/)
  for (const wrists of [{ limit: NaN }, { limit: 1.5, toward: 2 }, { limit: 1, right: -1 }])
    assert.throws(() => live.pose(pose, { wrists }), /wrist angles/)
})
