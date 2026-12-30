import { AnimationClip, MathUtils, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three'
import { placeFoot } from './skeleton.js'

const { smoothstep } = MathUtils
const duty = .6, samples = 60, duration = 1.1

// Floor to ankle for each pitch of the actual sole. The derivative of
// the ankle's forward shift as it rolls is minus that same height.
function roll(sole, ankle) {
  const section = []
  for (let i = 0; i < sole.count; i++) if (sole.getX(i)*ankle.x > 0) section.push([ankle.y - sole.getY(i), ankle.z - sole.getZ(i)])
  const height = angle => {
    const c = Math.cos(angle), s = Math.sin(angle)
    let top = -Infinity
    for (const [y, z] of section) top = Math.max(top, y*c + z*s)
    return top
  }
  return (travel, lift, pitch) => {
    let dz = 0
    for (let i = 0; i < 6; i++) dz -= pitch/6*height((i+.5)*pitch/6)
    return new Vector3(ankle.x, height(pitch) + lift, ankle.z + travel + dz)
  }
}

// The supporting foot moves back at the host's forward speed. The other
// foot swings forward and rejoins the ground at that same backward speed.
function step(q, stride, size, foot) {
  const swing = Math.max(0, (q-duty)/(1-duty)), heel = .18, toe = .36
  const pitch = heel*(1 - smoothstep(q, 0, .12)) - toe*smoothstep(q, .36, duty) + (toe + heel)*smoothstep(swing, .06, .86)
  const lift = .078*size*Math.sin(Math.PI*swing)**2
  const travel = stride*(duty/2 - q + smoothstep(swing, 0, 1))
  return { ankle: foot(travel, lift, pitch), pitch }
}

/** Bake a forward walk on the existing skeleton, leaving its initial pose intact. */
export function walk(root, p, size, held) {
  const stride = 1.16*size, hips = p.bones.get('hips'), start = hips.position.clone()
  const sole = (root.getObjectByName('Soles') ?? root.getObjectByName('Feet')).geometry.attributes.position
  const legs = ['left', 'right'].map((side, i) => {
    const [hip, knee, ankle] = ['UpperLeg', 'LowerLeg', 'Foot'].map(joint => p.rest.get(side + joint))
    return { side, sign: i ? -1 : 1, foot: roll(sole, ankle), reach: .997*(hip.distanceTo(knee) + knee.distanceTo(ankle)) }
  })
  const turns = ['hips', 'spine', 'chest', 'upperChest', 'neck']
  for (const { side } of legs) {
    turns.push(side + 'UpperLeg', side + 'LowerLeg', side + 'Foot')
    if (!held.includes(side)) turns.push(side + 'UpperArm', side + 'LowerArm')
  }
  const tracks = turns.map(name => ({ bone: p.bones.get(name), values: [] }))
  const positions = [], times = [], restore = () => {
    hips.position.copy(start)
    for (const { bone } of tracks) bone.quaternion.identity()
    hips.updateMatrixWorld(true)
  }
  for (let i = 0; i <= samples; i++) {
    restore()
    const phase = i%samples/samples, a = 2*Math.PI*phase, spread = Math.cos(a - .25)
    const feet = legs.map(({ foot }, k) => step((phase + .5*k)%1, stride, size, foot))
    // Hips sway over the supporting foot. The shoulders turn the other
    // way and the head looks forward. An occupied arm stays with the torso.
    const yaw = (name, turn) => { p.bones.get(name).rotation.y = turn }
    yaw('hips', -.085*spread)
    yaw('spine', .06*spread)
    yaw('chest', .06*spread)
    yaw('upperChest', .045*spread)
    yaw('neck', -.08*spread)
    p.move(.026*size*Math.sin(a - .24), 0, 0)
    // Lower the hips gently as the feet part, far enough for both legs
    // to reach without straightening a knee all the way.
    const soft = .006*size
    let need = Math.exp(.044*size*spread**2/soft)
    legs.forEach(({ side, reach }, k) => {
      const hip = p.place(side + 'UpperLeg'), { ankle } = feet[k]
      const rise = Math.sqrt(reach**2 - (ankle.x-hip.x)**2 - (ankle.z-hip.z)**2)
      need += Math.exp((hip.y - ankle.y - rise)/soft)
    })
    p.move(0, -soft*Math.log(need), 0)
    legs.forEach(({ side, sign }, k) => {
      const { ankle, pitch } = feet[k]
      placeFoot(p, side, ankle, { heading: 0, pitch, knee: new Vector3(.1*sign, 0, 1) })
      if (!held.includes(side)) {
        p.bones.get(side + 'UpperArm').rotation.x = .27*sign*spread
        p.bones.get(side + 'LowerArm').rotation.x = -.07 + .07*sign*spread
      }
    })
    times.push(i*duration/samples)
    positions.push(...hips.position)
    for (const { bone, values } of tracks) values.push(...bone.quaternion)
  }
  restore()
  root.userData.stride = stride
  root.animations.push(new AnimationClip('Walk', duration, [
    new VectorKeyframeTrack('hips.position', times, positions),
    ...tracks.map(({ bone, values }) => new QuaternionKeyframeTrack(bone.name + '.quaternion', times, values))
  ]))
}
