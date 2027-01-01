import { Quaternion, Vector3 } from 'three'
import { newTargets } from '../src/follow-pose.js'

// Made-up poses of a host's figure of its own, 0.93 m from the floor to the hip joints and 0.08 m to the ankles.
export const stands = { hips: .93, ankles: .08 }
const X = new Vector3(1, 0, 0), about = (axis, angle) => new Quaternion().setFromAxisAngle(axis, angle)
const lean = angle => about(X, angle)
const shoulder = { across: .18, up: .5 }

/** hips [y, z], how far the trunk leans ahead, ankles and wrists [x, y, z] of the left side or of both, the way the knees go. */
export const poses = {
  standing: { hips: [.93, 0], feet: [.1, .08, 0], hands: [.25, .88, .03] },
  crouched: { hips: [.42, -.12], trunk: .5, feet: [.13, .08, -.08], hands: [.2, .45, .42] },
  driving: { hips: [.45, 0], trunk: -.35, feet: [.1, .1, .62], foot: -.3, hands: [.17, .86, .36], holds: true },
  riding: { hips: [.45, 0], trunk: -.35, feet: [.1, .08, .5], hands: [.15, .58, .28] },
  cycling: { hips: [1, 0], trunk: .65, feet: [[.1, .25, .22], [-.1, .58, .3]], hands: [.25, .98, .6], holds: true },
  lying: { hips: [.1, 0], trunk: -Math.PI/2 + .2, feet: [.11, .1, .83], foot: -Math.PI/2, hands: [.27, .1, .1], knee: [0, 1, .1], free: 1 },
  swimming: { hips: [.9, 0], trunk: 1.35, feet: [[.1, .82, -.83], [-.1, .9, -.8]], foot: 1.9, hands: [[.2, 1.1, 1.05], [-.3, .75, .5]], knee: [0, -1, 0], free: 1 }
}

const pair = value => Array.isArray(value[0]) ? value : [value, [-value[0], value[1], value[2]]]
export function targetsOf({ hips, trunk = 0, feet, foot = 0, hands, holds, knee = [0, .2, 1], free = 0 }) {
  const t = newTargets(), wrists = pair(hands), ankles = pair(feet), at = new Vector3()
  t.hips.at.set(0, hips[0], hips[1]); t.hips.follow = 1
  t.trunk.copy(lean(trunk))
  t.head.copy(lean(Math.abs(trunk) > 1 ? trunk*.7 : 0))
  for (const [i, side] of ['left', 'right'].entries()) {
    const s = i ? -1 : 1
    t.feet[side].at.fromArray(ankles[i]); t.feet[side].turn.copy(lean(foot)); t.feet[side].knee.fromArray(knee); t.feet[side].free = free
    const h = t.hands[side]
    h.at.fromArray(wrists[i])
    // The host's hand goes on from the way between its shoulder and its wrist.
    at.set(s*shoulder.across, shoulder.up, 0).applyQuaternion(t.trunk).add(t.hips.at)
    h.turn.setFromUnitVectors(new Vector3(0, -1, 0), at.subVectors(h.at, at).normalize())
    h.elbow.set(s*.5, -1, -.4)
    if (holds) { h.free = 0; h.curls = [[1.2, 1.3], [1.2, 1.3], [1.2, 1.3], [1.2, 1.3], [.6, .6]] }
  }
  return t
}
