import { Bone, Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import { drain, never } from './steps.js'

// The bones of a figure and the poses they take. At rest every bone has the axes of the
// figure: +X to its left, +Y up and +Z forward. A joint turned here turns all below it.

const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const digits = ['Index', 'Middle', 'Ring', 'Little'], limb = ['Proximal', 'Intermediate', 'Distal']

/** What a hand can hold: the radius in metres where it is held, as [least, most, default]. */
export const gripRange = [.015, .05, .035]
/** The height of a seat, floor to sitting surface, in metres. */
export const seatRange = [.38, .8, .45]

/** Builds the bones from [name, parent index] and joints in metres. */
export function buildBones(list, joints) {
  const bones = new Map(), at = joints.map(j => v(...j))
  list.forEach(([name, parent], i) => {
    const bone = new Bone()
    bone.name = name
    bone.position.copy(at[i])
    if (parent !== null) { bone.position.sub(at[parent]); bones.get(list[parent][0]).add(bone) }
    bones.set(name, bone)
  })
  bones.get(list[0][0]).updateMatrixWorld(true)
  return bones
}

/** Turns joints by where they are in the figure. */
export function poser(bones) {
  const all = [...bones.values()], hips = all[0], rest = new Map(all.map(b => [b.name, b.getWorldPosition(v())]))
  const place = name => bones.get(name).getWorldPosition(v()), facing = name => bones.get(name).getWorldQuaternion(new Quaternion())
  const face = (name, turn) => {
    const bone = bones.get(name)
    bone.quaternion.copy(bone.parent?.isBone ? bone.parent.getWorldQuaternion(new Quaternion()).invert().multiply(turn) : turn)
    bone.updateMatrixWorld(true)
  }
  const turn = (name, by) => face(name, by.clone().multiply(facing(name)))
  const bend = (name, axis, angle) => turn(name, new Quaternion().setFromAxisAngle(v(...axis).normalize(), angle))
  /** Turns a bone so that the way from its joint to one point becomes the way to another. */
  const aim = (name, from, to) => { const at = place(name); turn(name, new Quaternion().setFromUnitVectors(from.clone().sub(at).normalize(), to.clone().sub(at).normalize())) }
  const move = (x, y, z) => { hips.position.add(v(x, y, z)); hips.updateMatrixWorld(true) }
  /** Two bones reach a target, or as near as they are long, with the middle joint toward pole. */
  const reach = (upper, lower, end, target, pole) => {
    const root = place(upper), a = rest.get(upper).distanceTo(rest.get(lower)), b = rest.get(lower).distanceTo(rest.get(end))
    const line = target.clone().sub(root), d = clamp(line.length(), Math.abs(a - b)*1.001, (a + b)*.9999), u = line.normalize()
    const side = pole.clone().addScaledVector(u, -pole.dot(u)).normalize(), along = (a*a - b*b + d*d)/(2*d)
    aim(upper, place(lower), root.clone().addScaledVector(u, along).addScaledVector(side, Math.sqrt(Math.max(0, a*a - along*along))))
    aim(lower, place(end), root.addScaledVector(u, d))
  }
  return { bones, rest, place, facing, face, turn, bend, aim, move, reach }
}

/** The thigh, the shin and the foot, with the sole along heading and tilted by pitch. */
export function placeFoot(p, side, ankle, { heading, pitch = 0, knee }) {
  const ahead = v(Math.sin(heading), 0, Math.cos(heading))
  p.reach(side + 'UpperLeg', side + 'LowerLeg', side + 'Foot', ankle, knee ?? ahead)
  p.face(side + 'Foot', new Quaternion().setFromAxisAngle(v(ahead.z, 0, -ahead.x), -pitch))
}

/** The foot's own heading at rest. */
export const headingOf = ({ rest }, side) => { const d = rest.get(side + 'Toes').clone().sub(rest.get(side + 'Foot')); return Math.atan2(d.x, d.z) }

// The hand's own directions at rest: out along the fingers, from little to index finger, and out of the palm.
export function handFrame({ rest }, side) {
  const at = name => rest.get(side + name), s = side === 'left' ? 1 : -1
  const along = at('MiddleProximal').clone().sub(at('Hand')).normalize(), across = at('IndexProximal').clone().sub(at('LittleProximal'))
  across.addScaledVector(along, -across.dot(along)).normalize()
  // Left fingers forward (+Z), index edge up (+Y): the palm faces inward (-X).
  return { along, across, palm: along.clone().cross(across).multiplyScalar(s) }
}
const basis = (along, across) => new Matrix4().makeBasis(along, across, along.clone().cross(across))

/** Lays the hand along one direction, with its index side toward another. The forearm takes half of the twist. */
export function layHand(p, side, along, across) {
  const own = handFrame(p, side), to = across.clone().addScaledVector(along, -across.dot(along)).normalize()
  const wanted = new Quaternion().setFromRotationMatrix(basis(along.clone().normalize(), to).multiply(basis(own.along, own.across).transpose()))
  const arm = side + 'LowerArm', hand = side + 'Hand', way = p.place(hand).sub(p.place(arm)).normalize()
  const twist = wanted.clone().multiply(p.facing(arm).invert())
  if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w)
  p.turn(arm, new Quaternion().setFromAxisAngle(way, Math.atan2(v(twist.x, twist.y, twist.z).dot(way), twist.w)))
  p.face(hand, wanted)
}

/**
 * Closes a hand round an upright stem, glass or mug of the given radius until the skin
 * touches it. skin() gives the points of the hand as posed, as [bone name, points].
 * Returns an empty object at the middle of the grip, with +Y along what is held.
 */
export function closeHand(p, side, radius, size, skin) { return drain(closeHandSteps(p, side, radius, size, skin)) }

export function* closeHandSteps(p, side, radius, size, skin, spent = never) {
  const own = handFrame(p, side), turned = p.facing(side + 'Hand'), [along, axis, palm] = [own.along, own.across, own.palm].map(d => d.clone().applyQuaternion(turned))
  const knuckle = p.place(side + 'MiddleProximal'), thumb = ['Metacarpal', 'Proximal', 'Distal'].map(part => side + 'Thumb' + part)
  const fingers = digits.map(digit => limb.map(part => side + digit + part)), rooms = new Map([...fingers, thumb].map(names => [names, .008*size]))
  let deep = .012*size, middle
  const flat = q => { const d = q.clone().sub(middle); return [d.dot(along), d.dot(palm), d.dot(axis)] }
  // The end of each bone lies on a circle round what is held. The fingers go round it, the thumb the other way.
  const wrap = (names, way, level) => {
    const long = names.slice(1).map((name, i) => p.rest.get(name).distanceTo(p.rest.get(names[i])))
    long.push(long.at(-1)*.95)
    for (const name of names) p.bones.get(name).quaternion.identity()
    let before = way < 0 ? 0 : null
    names.forEach((name, i) => {
      const at = p.place(name), [x, y, z] = flat(at), d = Math.hypot(x, y), rise = clamp(level(z) - z, -.6*long[i], .6*long[i]), l = Math.sqrt(long[i]**2 - rise*rise), to = radius + rooms.get(names)
      let angle = Math.atan2(-y, -x) + way*Math.acos(clamp((d*d + l*l - to*to)/(2*d*l), -1, 1))
      // No joint bends further than a finger can, or backwards.
      if (before !== null) { const by = Math.atan2(Math.sin(angle - before), Math.cos(angle - before)); angle = before - way*clamp(-way*by, -.05, way < 0 ? [1.5, 1.7, 1.1][i] : .9) }
      before = angle
      const next = at.clone().addScaledVector(along, l*Math.cos(angle)).addScaledVector(palm, l*Math.sin(angle)).addScaledVector(axis, rise)
      // The way the bone points now: to the next joint, or straight on from the last one.
      const tip = i < names.length - 1 ? p.place(names[i + 1]) : at.clone().add(p.rest.get(name).clone().sub(p.rest.get(names[i - 1])).applyQuaternion(p.facing(name)))
      p.aim(name, tip, next)
    })
  }
  // A small radius can make the thumb jump from one side of the surface
  // to the other. Bracket contact once the palm has settled.
  let lo = 0, hi = .03*size
  for (let pass = 0; pass < 13; pass++) {
    if (spent()) yield
    middle = knuckle.clone().addScaledVector(palm, radius + deep).addScaledVector(along, -Math.min(.012*size, radius*.6))
    if (pass <= 5) for (const names of fingers) wrap(names, -1, z => z)
    const index = flat(p.place(side + 'IndexProximal'))[2]
    wrap(thumb, 1, () => index*.9)
    if (pass === 12) break
    const gaps = new Map(skin().map(([name, points]) => [name, Math.min(...points.map(q => { const [x, y, z] = flat(v(...q)); return Math.abs(z) < .08*size ? Math.hypot(x, y) - radius : Infinity })) + .0005]))
    const least = names => Math.min(...names.map(name => gaps.get(name) ?? Infinity))
    // The ball of the thumb belongs to the palm, which moves what is held.
    const room = rooms.get(thumb), gap = least(thumb.slice(1))
    if (pass >= 5) {
      if (Math.abs(gap) < .00025) break
      if (gap < 0) lo = room
      else hi = room
      rooms.set(thumb, (lo + hi) / 2)
    } else {
      for (const names of fingers) rooms.set(names, clamp(rooms.get(names) - .8*least(names), .001, .03*size))
      deep = clamp(deep - .8*least([side + 'Hand', thumb[0]]), .002, .04*size)
    }
  }
  const grip = new Object3D()
  grip.name = side + 'Grip'
  grip.quaternion.setFromUnitVectors(v(0, 1, 0), axis)
  grip.position.copy(middle)
  return grip
}

/** Lifts a hand in front of the chest to hold something upright. */
export function liftHand(p, side, size, separation = 0) {
  const s = side === 'left' ? 1 : -1, shoulder = p.place(side + 'UpperArm'), lean = p.facing('upperChest')
  const wrist = shoulder.clone().add(v(-s*.035, -.235, .255).multiplyScalar(size).applyQuaternion(lean))
  // Leave room between the two objects as both palms face the centre.
  wrist.x += s*separation
  p.reach(side + 'UpperArm', side + 'LowerArm', side + 'Hand', wrist, v(s*.55, -1, -.6))
  const way = p.place(side + 'Hand').sub(p.place(side + 'LowerArm')).normalize()
  layHand(p, side, v(way.x - s*.12, way.y*.35, way.z).normalize(), v(0, 1, 0))
}

/** Lifts a hand and closes its fingers round a cylinder. */
export function holdUp(p, side, radius, size, skin, both = false) { return drain(holdUpSteps(p, side, radius, size, skin, both)) }

export function* holdUpSteps(p, side, radius, size, skin, both = false, spent = never) {
  liftHand(p, side, size, both ? radius : 0)
  return yield* closeHandSteps(p, side, radius, size, skin, spent)
}

/**
 * Sits down with the soles on the floor, or hanging when the seat is too high for them.
 * under() gives the lowest point of the lap as posed, over(x, z) its height at a place, and
 * gaps(side) how far each part of the hand is from the cloth, as a map from bone to metres.
 * rested() are steps to take once the legs lie still. In a skirt knees is how far from the middle they go when the legs meet. Its cloth spans the thighs and carries the thumbs too.
 */
export function sit(p, seat, size, { gaps, ...surfaces }) {
  drain(sitSteps(p, seat, size, { ...surfaces, * gaps(side) { return gaps(side) } }))
}

/** The same in steps. Here gaps(side) is made in steps too. */
export function* sitSteps(p, seat, size, { under, over, gaps, hands, knees, rested }, spent = never) {
  const sides = ['left', 'right'], ankle = p.rest.get('leftFoot').y, start = p.place('hips')
  p.bend('hips', [1, 0, 0], -.16)
  for (const [name, by] of [['spine', .05], ['chest', .06], ['upperChest', .05], ['neck', .02]]) p.bend(name, [1, 0, 0], by)
  const legs = () => {
    for (const side of sides) {
      const s = side === 'left' ? 1 : -1, hip = p.place(side + 'UpperLeg'), at = name => p.rest.get(side + name)
      const thigh = at('UpperLeg').distanceTo(at('LowerLeg')), shin = at('LowerLeg').distanceTo(at('Foot'))
      const rise = clamp(ankle + shin*.995 - hip.y, -.12*thigh, .6*thigh), out = Math.sqrt(thigh*thigh - rise*rise), x = hip.x + s*.03*size
      const skirted = knees !== undefined, stance = skirted ? s*Math.max(knees, .055*size) : x + s*.01*size
      const foot = v(stance, Math.max(ankle, hip.y + rise - shin*.999), hip.z + out + .015*size)
      placeFoot(p, side, foot, { heading: s*(skirted ? .05 : .12), knee: skirted ? v(s*knees - hip.x, rise, out) : v(s*.10, 1, 1) })
    }
  }
  legs()
  // Down until the lap rests on the seat, which gives a little.
  for (let i = 0; i < 3; i++) { if (spent()) yield; p.move(0, seat - .012 - under(), 0); legs() }
  p.move(start.x - p.place('hips').x, 0, 0)
  if (rested) yield* rested()
  for (const side of hands) {
    const s = side === 'left' ? 1 : -1, hip = p.place(side + 'UpperLeg'), knee = p.place(side + 'LowerLeg'), on = hip.clone().lerp(knee, .52)
    const way = knee.clone().sub(hip).normalize(), along = v(way.x - s*(knees === undefined ? .22 : .1), 0, way.z).normalize(), wrist = on.clone()
    const top = t => { const q = on.clone().addScaledVector(along, t); return over(q.x, q.z) }
    // With the knees together the hands lie further out, clear of each other.
    if (knees !== undefined) { on.x += s*.018*size; wrist.copy(on) }
    if (spent()) yield
    const near = top(.03*size)
    if (spent()) yield
    const far = top(.13*size), slope = clamp((far - near)/(.1*size), -.5, .5)
    along.y = slope; along.normalize()
    let height = near - .03*size*slope + .026*size
    // The palm lies down first, then each finger until its skin meets the cloth.
    const bends = new Map(digits.flatMap(digit => limb.map((part, i) => [side + digit + part, [.12, .30, .16][i]])))
    // Cut cloth stands further off the thigh than a fitted one, so the fingers need more passes to settle.
    let lift = 0
    for (let pass = 0; pass < 22; pass++) {
      if (spent()) yield
      for (const name of bends.keys()) p.bones.get(name).quaternion.identity()
      p.reach(side + 'UpperArm', side + 'LowerArm', side + 'Hand', wrist.setY(height), v(s*.7, -.6, -1))
      // The palm down: the index finger lies on the inside.
      layHand(p, side, along, v(-s, 0, 0))
      const across = handFrame(p, side).across.applyQuaternion(p.facing(side + 'Hand')).toArray()
      for (const [name, by] of bends) p.bend(name, across, s*by)
      if (knees !== undefined) p.bend(side + 'ThumbProximal', along.toArray(), -s*lift)
      if (pass === 21) break
      const gap = yield* gaps(side), palm = Math.min(gap.get(side + 'Hand'), gap.get(side + 'ThumbMetacarpal'))
      height -= .7*palm
      if (knees !== undefined) lift = clamp(lift - .5*(gap.get(side + 'ThumbDistal') - .001)/(.05*size), 0, .9)
      // A joint lifts all that lies too deep beyond it.
      for (const digit of digits) limb.forEach((part, i) => {
        const name = side + digit + part, ahead = Math.min(...limb.slice(i).map(part => gap.get(side + digit + part)))
        bends.set(name, clamp(bends.get(name) - .5*clamp((ahead < 0 ? ahead : gap.get(name) - .001)/(.045*size), -.5, .4), -.15, .8))
      })
    }
  }
}
