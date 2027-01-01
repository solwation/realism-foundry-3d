import { Bone, Matrix4, Quaternion, Skeleton, Vector3 } from 'three'
import { breeds, spineOf, tailOf } from './dog-body.js'

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a)*t
const ease = x => { const t = clamp(x); return t*t*(3 - 2*t) }
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0)
const turnX = a => new Quaternion().setFromAxisAngle(X, a), turnY = a => new Quaternion().setFromAxisAngle(Y, a)
const angle = (y, z) => Math.atan2(z, y)
/** The turn that brings direction a with side n to direction b with side m. */
function between(a, n, b, m) {
  const basis = (u, v) => { const x = u.clone().normalize(), z = new Vector3().crossVectors(x, v).normalize(); return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z) }
  return new Quaternion().setFromRotationMatrix(basis(b, m).multiply(basis(a, n).transpose()))
}

/** A dog that stands and looks ahead. Every movement starts from here.
 * hips and chest: 1 raised, 0 on the ground. look: 0 rests the chin on the ground. turn and tilt: the head, in radians.
 * ears: −1 to 1. wag: the tail to the side, in radians. jaw and eyes: 0 closed, 1 open. breath: how far the ribs lift, travel: how far the dog has walked, both in metres. */
export const resting = { hips: 1, chest: 1, look: 1, turn: 0, tilt: 0, ears: 0, wag: 0, jaw: 0, eyes: 1, breath: 0, travel: 0 }

/** Named joints for one breed, and poses that keep the feet on the ground. Works in
 * centimetres of a dog of ordinary size. `scale` turns them into metres. */
export function rigOf(breed, frame, scale) {
  const b = breeds[breed], { fore, hind } = b, { loin, chest } = spineOf(b), tail = tailOf(b)
  const rest = {}, parent = {}, order = []
  const define = (name, up, at) => { rest[name] = new Vector3(...at); parent[name] = up; order.push(name) }
  const nape = [mix(b.neck.base[0], b.neck.joint[0], .5), mix(b.neck.base[1], b.neck.joint[1], .5)]
  define('Hips', null, [0, hind.hip[1], hind.hip[2]])
  define('Loin', 'Hips', [0, ...loin])
  define('Chest', 'Loin', [0, ...chest])
  define('Neck', 'Chest', [0, ...b.neck.base])
  define('Nape', 'Neck', [0, ...nape])
  define('Head', 'Nape', [0, ...b.neck.joint])
  define('Jaw', 'Head', frame.jaw)
  for (let i = 0; i < 6; i++) define('Tail' + (i + 1), i ? 'Tail' + i : 'Hips', tail[i])
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    const at = p => [s*p[0], p[1], p[2]]
    define('Ear' + side, 'Head', at(frame.ear))
    define('EarTip' + side, 'Ear' + side, at(frame.earTip))
    define('UpperLid' + side, 'Head', at(frame.eyeAt))
    define('LowerLid' + side, 'Head', at(frame.eyeAt))
    define('Shoulder' + side, 'Chest', at(fore.scapula))
    define('UpperArm' + side, 'Shoulder' + side, at(fore.shoulder))
    define('Forearm' + side, 'UpperArm' + side, at(fore.elbow))
    define('Wrist' + side, 'Forearm' + side, at(fore.wrist))
    define('FrontPaw' + side, 'Wrist' + side, at(fore.paw))
    define('Thigh' + side, 'Hips', at(hind.hip))
    define('Shin' + side, 'Thigh' + side, at(hind.stifle))
    define('Hock' + side, 'Shin' + side, at(hind.hock))
    define('HindPaw' + side, 'Hock' + side, at(hind.paw))
  }
  const joints = {}, world = {}, place = {}
  for (const name of order) {
    const bone = joints[name] = new Bone()
    bone.name = name
    bone.position.copy(rest[name]).sub(parent[name] ? rest[parent[name]] : new Vector3()).multiplyScalar(scale)
    if (parent[name]) joints[parent[name]].add(bone)
  }
  joints.Hips.updateMatrixWorld(true)
  const skeleton = new Skeleton(order.map(name => joints[name]))

  // Orientation in the world. The position follows from the parent.
  function set(name, q) {
    world[name] = q
    const up = parent[name]
    place[name] = up ? rest[name].clone().sub(rest[up]).applyQuaternion(world[up]).add(place[up]) : place[name]
    joints[name].quaternion.copy(up ? world[up].clone().invert().multiply(q) : q)
  }
  const inside = (name, up, q = new Quaternion()) => set(name, world[up].clone().multiply(q))
  const S0 = new Vector3(...fore.shoulder), H0 = new Vector3(...hind.hip)

  // Two bones from joint a reach for t and bend toward the pole.
  function reach(upper, lower, end, t, pole) {
    const a = place[upper], l1 = rest[lower].distanceTo(rest[upper]), l2 = rest[end].distanceTo(rest[lower])
    const line = t.clone().sub(a), d = clamp(line.length(), Math.abs(l1 - l2) + .05, l1 + l2 - .01)
    line.normalize()
    const u = (l1*l1 - l2*l2 + d*d)/2/d, h = Math.sqrt(Math.max(0, l1*l1 - u*u)), out = pole.clone().addScaledVector(line, -pole.dot(line)).normalize()
    const knee = a.clone().addScaledVector(line, u).addScaledVector(out, h), foot = a.clone().addScaledVector(line, d)
    const was = rest[lower].clone().sub(rest[upper]), went = rest[end].clone().sub(rest[lower]), n = new Vector3().crossVectors(was, went), m = new Vector3().crossVectors(knee.clone().sub(a), foot.clone().sub(knee))
    set(upper, between(was, n, knee.clone().sub(a), m))
    set(lower, between(went, n, foot.clone().sub(knee), m))
    return foot
  }

  /** Heights found by the skin, so that the belly just touches the ground. */
  const low = { chest: 0, hips: 0, sit: 0, neck: 0, ear: 0, floor: 0 }
  function pose(state = {}) {
    const p = { ...resting, ...state }, { hips, chest: front } = p
    // Trunk: raise each end to its height, then find the slope that joins them.
    const strideLength = b.withers*1.14, step = p.travel/strideLength, walking = Math.min(1, Math.abs(step)*2), dip = .03*b.withers*walking // bent legs reach further
    const sit = front*(1 - hips)
    const shoulderY = mix(low.chest, S0.y, front) + p.breath - dip, hipY = mix(mix(low.hips, low.sit, front), H0.y, hips) - dip
    const bendLoin = .36*sit, bendChest = .3*sit
    let from = -1.4, to = 1.4
    const height = a => {
      place.Hips = new Vector3(0, hipY, 0)
      set('Hips', turnX(-a))
      set('Loin', turnX(-a + bendLoin))
      set('Chest', turnX(-a + bendLoin + bendChest))
      return S0.clone().sub(rest.Chest).applyQuaternion(world.Chest).add(place.Chest)
    }
    for (let i = 0; i < 24; i++) { const a = (from + to)/2; if (height(a).y < shoulderY) from = a; else to = a }
    const slope = (from + to)/2, shoulder = height(slope)
    const shift = S0.z - .36*(S0.z - H0.z - shoulder.z)*(1 - hips)*front - shoulder.z
    place.Hips.z = shift
    for (const name of ['Hips', 'Loin', 'Chest']) set(name, world[name])
    joints.Hips.position.copy(place.Hips).multiplyScalar(scale)
    const lean = -slope + bendLoin + bendChest

    // Neck and head. `look` 0 rests the chin on the ground.
    const down = 1 - p.look, yaw = p.turn*.9
    set('Neck', turnY(yaw*.25).multiply(turnX(lean*.35 + down*low.neck*.95)))
    set('Nape', turnY(yaw*.55).multiply(turnX(lean*.1 + down*low.neck)))
    set('Head', turnY(yaw).multiply(turnX(down*(-frame.pitch - .02))).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), p.tilt*.4)))
    inside('Jaw', 'Head', turnX(frame.open + p.jaw*.42))
    for (const [side, s] of [['Left', 1], ['Right', -1]]) {
      inside('Ear' + side, 'Head', new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), s*((b.ear.kind === 'hanging' ? (b.ear.out ?? 0) - .2 : 0) + .4*down*low.ear + .12*p.ears + p.tilt*-.2*s)).multiply(turnX((b.ear.kind === 'hanging' ? -.25 : .25)*p.ears)))
      inside('EarTip' + side, 'Ear' + side, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), s*(down*low.ear - .08)))
      for (const [lid, a] of [['UpperLid', 1], ['LowerLid', -1]]) inside(lid + side, 'Head', turnY(s*frame.yaw).multiply(turnX(a*(1 - p.eyes)*(a > 0 ? frame.lids[0] : frame.lids[1]))).multiply(turnY(-s*frame.yaw)))
    }

    // Tail.
    const up = b.tail.up, seated = 1 - hips
    // A curled tail follows the seated pelvis. Bend and wag in its frame,
    // then rotate the whole arc so its tip stays behind the rising back.
    const curl = b.tail.curl && sit ? turnX(-sit*slope) : null
    // Yaw alone twists an upright tail in place. Roll the raised arc sideways
    // in the frame of the pelvis, fading out as the tail settles on the floor.
    const high = b.tail.curl ? ease(p.look) : ease((up[5] - .5)*2)*ease((hips - .7)/.3)
    const sway = p.wag && high ? new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), high*p.wag*(b.tail.curl ? .8 : 1)) : null
    let q = world.Hips, at = 0, last = -slope
    for (let i = 0; i < 6; i++) {
      const name = 'Tail' + (i + 1), was = rest['Tail' + (i + 2)] ?? new Vector3(...tail[6]), dir = was.clone().sub(rest[name]), l = dir.length()
      set(name, q)
      const floor = .9 + b.tail.r[1], want = clamp((mix(floor, place.Hips.y, Math.max(0, .55 - i*.4)) - place[name].y)/l, -.96, .5)
      last = clamp(Math.asin(want), last - .5, last + .4)
      const flat = b.tail.curl ? mix(last, up[i]*.85, p.look) : last
      const ground = b.tail.r[0] + (b.tail.r[1] - b.tail.r[0])*((i + 1)/6)**.8 + .2
      const rise = Math.max(mix(up[i], flat, curl ? seated - sit : seated), Math.asin(clamp((ground - place[name].y)/l, -1, .9)))
      at += seated*.24*(b.tail.curl ? 1 - p.look : 1)*(i > 0)
      const swing = at + p.wag*(1 - high*(b.tail.curl ? 1 : .5))*(.25 + .75*(i/5))
      const next = new Vector3(-Math.sin(swing)*Math.cos(rise), Math.sin(rise), -Math.cos(swing)*Math.cos(rise))
      const orientation = between(dir, X, next, new Vector3(Math.cos(swing), 0, -Math.sin(swing)))
      set(name, curl ? orientation.premultiply(curl) : orientation)
      q = world[name]
    }

    if (sway) joints.Tail1.quaternion.premultiply(sway)

    // Legs. Opposite diagonals step together. The planted half cancels the travel.
    for (const [side, s] of [['Left', 1], ['Right', -1]]) {
      const gait = isFore => {
        const t = (step + ((s > 0) === isFore ? 0 : .5) + 1e4) % 1
        return { lift: t < .5 ? 0 : .13*b.withers*Math.sin((t - .5)*2*Math.PI)**2*walking, reach: (.25 - Math.min(t, 1 - t))*strideLength*walking }
      }
      const f = gait(true), h = gait(false), flip = v => new Vector3(s*v[0], v[1], v[2])
      // Front. Lying, the elbow and the forearm rest on the ground.
      set('Shoulder' + side, turnX(lean*.55))
      set('UpperArm' + side, world['Shoulder' + side])
      const arm = place['UpperArm' + side], l1 = S0.distanceTo(new Vector3(...fore.elbow)), l2 = new Vector3(...fore.elbow).distanceTo(new Vector3(...fore.wrist))
      const pastern = flip(fore.paw).sub(flip(fore.wrist)), pl = Math.hypot(pastern.y, pastern.z), elbowY = 1.75*b.bone, wristY = 1.62*b.bone
      const back = Math.sqrt(Math.max(0, l1*l1 - (arm.y - elbowY)**2)), flat = Math.sqrt(l2*l2 - (elbowY - wristY)**2)
      const lyingWrist = arm.z - back + flat, lyingPaw = lyingWrist + Math.sqrt(pl*pl - (fore.paw[1] - wristY)**2)
      const stand = fore.paw[2] + (arm.z - S0.z)*.9 + .1*b.withers*sit + f.reach, t = ease(front)
      const M = new Vector3(s*(fore.paw[0] + .5*(1 - t)), fore.paw[1] + f.lift + .06*b.withers*Math.sin(Math.PI*front)*(front < 1 ? 1 : 0), mix(lyingPaw, stand, t))
      const a0 = angle(pastern.y, pastern.z), a1 = angle(fore.paw[1] - wristY, lyingPaw - lyingWrist), a = mix(a1 < 0 ? a1 + 2*Math.PI : a1, a0, t) + Math.max(0, -f.reach)*2.2/b.withers + f.lift*.09
      const wrist = M.clone().sub(new Vector3(s*(fore.paw[0] - fore.wrist[0]), pl*Math.cos(a), pl*Math.sin(a)))
      const got = reach('UpperArm' + side, 'Forearm' + side, 'Wrist' + side, wrist, new Vector3(s*.25*(1 - t), -.1, -1))
      place['Wrist' + side] = got
      set('Wrist' + side, between(pastern, X, M.clone().sub(got), X))
      set('FrontPaw' + side, turnX(f.lift*.12))
      // Hind. Lying or sitting, the heel and the sole rest on the ground.
      world['Thigh' + side] = world.Hips
      set('Thigh' + side, world.Hips)
      const hip = place['Thigh' + side], mt = flip(hind.paw).sub(flip(hind.hock)), ml = Math.hypot(mt.y, mt.z), heelY = 2*b.bone
      const w = ease(hips), l = Math.hypot(ml), run = Math.sqrt(l*l - (hind.paw[1] - heelY)**2), thigh = H0.distanceTo(new Vector3(...hind.stifle))
      const lowPaw = hip.z + run - thigh*mix(.3, .02, front), P = new Vector3(s*(hind.paw[0] + 2.2*b.bone*(1 - w)), hind.paw[1] + h.lift + .04*b.withers*Math.sin(Math.PI*hips)*(hips < 1 ? 1 : 0), mix(lowPaw, hind.paw[2] + h.reach, w))
      const c0 = angle(mt.y, mt.z), c1 = angle(hind.paw[1] - heelY, run), c = mix(c1, c0 < 0 ? c0 + 2*Math.PI : c0, w) + h.lift*.07
      const hock = P.clone().sub(new Vector3(mt.x, l*Math.cos(c), l*Math.sin(c)))
      const foot = reach('Thigh' + side, 'Shin' + side, 'Hock' + side, hock, new Vector3(s*mix(.42, .05, w), .35, 1))
      place['Hock' + side] = foot
      set('Hock' + side, between(mt, X, P.clone().sub(foot), X))
      set('HindPaw' + side, turnY(s*.16*(1 - w)).multiply(turnX(h.lift*.1)))
    }
    joints.Hips.position.y -= low.floor*scale
    joints.Hips.updateMatrixWorld(true)
    return p
  }
  return { joints, skeleton, order, low, pose, rest, S0, H0, breed: b }
}
