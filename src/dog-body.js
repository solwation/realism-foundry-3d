import { cone, ball, loft, leaf, place, placed, turned, smooth, skinSteps } from './implicit.js'
import { drain, never } from './steps.js'

// The anatomy of a dog, in centimetres, standing, front along +Z and ground at y = 0.
// Trunk rows are [z, top, bottom, half width]. Joints are [x, y, z] of the left side.
// Sizes are typical adults of each breed, with proportions described in RECIPES.md.
export const breeds = {
  beagle: {
    withers: 37, coat: 'tricolour', build: 1, bone: 1.14, muscle: 1, foot: 1.12,
    trunk: [[-18.6, 32, 24.5, 4], [-15, 35, 22.4, 5.3], [-9, 36, 22.6, 5.4], [-3, 36.1, 21.3, 5.7], [3, 36.2, 18.4, 6.8], [9, 36.7, 17.8, 6.9], [14, 36.8, 18, 5.9], [18.2, 34, 20.8, 4.5]],
    neck: { base: [29.5, 12.5], joint: [45.6, 20.8], from: [6.4, 7.6], to: [4.4, 4.7] },
    fore: { scapula: [3, 34.5, 10], shoulder: [4.7, 25, 16.2], elbow: [6, 19.2, 10.3], wrist: [5.5, 6.8, 11.4], paw: [5.6, 2.3, 13] },
    hind: { hip: [4.6, 30, -12.5], stifle: [6.4, 20.4, -7.9], hock: [5.7, 10.4, -17], paw: [5.6, 2.3, -15.9] },
    head: { pitch: -.12, skull: 1, width: 1, muzzle: .85, snout: 1.04, depth: 1, eye: 1.04 },
    ear: { kind: 'hanging', length: 1, width: 1, root: 0 },
    tail: { base: [33.4, -17.5], length: 26, r: [1.8, .8], up: [.5, .85, 1.15, 1.35, 1.45, 1.5] }
  },
  labrador: {
    withers: 57, coat: 'chocolate', build: 1.5, bone: 1.8, muscle: 1.6, foot: 1.74,
    trunk: [[-28, 52, 37, 6.5], [-22, 54.8, 32, 8.6], [-13, 55.8, 32.2, 9.2], [-4, 56, 30, 10.1], [5, 56.3, 27.1, 11.8], [14, 56.6, 26.5, 11.6], [22, 56.6, 27, 9.4], [28, 52, 31, 7.3]],
    neck: { base: [46.5, 19.5], joint: [66.6, 29], from: [10.8, 12.4], to: [8.8, 9] },
    fore: { scapula: [4.6, 53.5, 15], shoulder: [6.9, 38.5, 24], elbow: [9.4, 29.6, 16], wrist: [8.6, 10.2, 17.6], paw: [8.8, 3.4, 20] },
    hind: { hip: [7.2, 46.5, -19], stifle: [9.8, 31.6, -11.8], hock: [8.8, 15.8, -25.6], paw: [8.7, 3.4, -24] },
    head: { pitch: -.12, skull: 1.3, width: 1.1, muzzle: 1.08, snout: 1.46, depth: 1.36, eye: 1.12 },
    ear: { kind: 'hanging', length: .66, width: .86, root: .5, out: .17 },
    tail: { base: [49.3, -27], length: 33, r: [3.7, 1.3], up: [-.36, -.27, -.12, .02, .12, .18] }
  },
  dachshund: {
    withers: 23, coat: 'black-and-tan', build: .88, bone: 1.05, muscle: .8, foot: 1,
    trunk: [[-19.8, 19, 12, 3.8], [-16, 21.5, 11.1, 4.6], [-9, 22.1, 11.6, 4.8], [-2, 22.3, 10.4, 5.3], [5, 22.5, 8.1, 6.1], [12, 22.9, 8, 6.2], [17, 22.7, 8.2, 5.2], [20.6, 20.8, 10, 4]],
    neck: { base: [17, 15.5], joint: [31.6, 23], from: [5.4, 6.4], to: [3.8, 4] },
    fore: { scapula: [2.8, 21.5, 11], shoulder: [4.4, 14, 18], elbow: [6.2, 9.8, 11.4], wrist: [5.2, 4.6, 12.2], paw: [5.6, 2.05, 13.6] },
    hind: { hip: [4, 18.4, -13.8], stifle: [5.9, 12, -9.4], hock: [5.3, 6.6, -17.4], paw: [5.3, 2.05, -16] },
    head: { pitch: -.14, skull: .93, width: .88, muzzle: .98, snout: .84, depth: .8, eye: .95 },
    ear: { kind: 'hanging', length: .98, width: .98, root: .2 },
    tail: { base: [19, -19], length: 21, r: [1.4, .45], up: [-.1, 0, .12, .25, .35, .42] }
  },
  whippet: {
    withers: 48, coat: 'blue', build: 1.12, bone: 1.02, muscle: 1.25, foot: 1.14,
    trunk: [[-22, 40, 32, 3.8], [-17.5, 44.6, 31, 5], [-10, 47.8, 32.6, 4.8], [-5, 48.6, 32.3, 4.9], [1, 47.7, 29, 5.5], [7, 47, 24, 6.2], [12, 47.2, 23, 6], [17, 47.4, 24.3, 5.1], [21.5, 43, 28.5, 3.9]],
    neck: { base: [40, 15], joint: [61.6, 24.6], from: [5.4, 6.8], to: [3.5, 3.9] },
    fore: { scapula: [2.6, 45.5, 12.5], shoulder: [4.2, 33.4, 19], elbow: [5.4, 26, 12.2], wrist: [4.8, 8.8, 13.4], paw: [5, 2.6, 15.2] },
    hind: { hip: [4, 39, -14.5], stifle: [5.8, 27.4, -8.2], hock: [5.1, 13.4, -21.4], paw: [5, 2.6, -19.9] },
    head: { pitch: -.2, skull: 1.02, width: .84, muzzle: 1.14, snout: .84, depth: .78, eye: 1.06 },
    ear: { kind: 'rose', length: 1, width: 1, root: 0 },
    tail: { base: [41, -21.5], length: 37, r: [1.45, .45], up: [-1, -1.15, -1.15, -.85, -.5, -.15] }
  },
  spitz: {
    withers: 28, coat: 'cream', build: .85, bone: .92, muscle: .98, foot: .86, hair: 2.5,
    trunk: [[-13.6, 26, 16, 5.1], [-11, 28, 14.6, 6.2], [-6, 28.4, 14, 6.4], [-1, 28.2, 13, 6.8], [4, 28.8, 12, 7.4], [8, 29, 11.9, 7.1], [11, 29.5, 13, 6.3], [14, 28, 16, 5.2]],
    neck: { base: [23, 8.5], joint: [34.4, 13.5], from: [8, 9.4], to: [7, 7.2] },
    fore: { scapula: [2.6, 26, 7], shoulder: [4, 19, 12], elbow: [5, 14.4, 7], wrist: [4.6, 5.4, 7.8], paw: [4.7, 1.8, 9] },
    hind: { hip: [4, 22, -8.4], stifle: [5.4, 15, -4.8], hock: [4.8, 7.8, -12], paw: [4.7, 1.8, -11] },
    head: { pitch: -.1, skull: .84, width: 1.04, muzzle: .62, snout: .74, depth: .7, eye: .94 },
    ear: { kind: 'pricked', length: .8, width: .85, root: 0 },
    tail: { base: [26.5, -12.4], length: 21, r: [2.6, 2.8], up: [1.1, 1.75, 2.35, 2.85, 3.15, 3.3], curl: true }
  }
}

const ease = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a)/(b - a))); return t*t*(3 - 2*t) }
const along = (a, b, x, y, z) => {
  const d = b.map((v, i) => v - a[i])
  return ease(((x - a[0])*d[0] + (y - a[1])*d[1] + (z - a[2])*d[2])/d.reduce((s, v) => s + v*v, 0), 0, 1)
}

/** Pivots of the spine as [y, z]. */
export function spineOf(b) {
  const { hip } = b.hind, front = b.fore.elbow[2] + 2, at = t => hip[2] + (front - hip[2])*t, top = z => b.trunk.reduce((best, r) => Math.abs(r[0] - z) < Math.abs(best[0] - z) ? r : best)[1]
  return { loin: [top(at(.35)) - 5*b.build, at(.35)], chest: [top(at(.72)) - 6*b.build, at(.72)] }
}
/** The tail before it is bent, straight back and a little up. */
export function tailOf({ tail }) {
  return Array.from({ length: 7 }, (_, i) => [0, tail.base[0] + tail.length*i/6*.34, tail.base[1] - tail.length*i/6*.94])
}

/** Everything the skin is made of. Each part knows its joint, its hair direction and its region. */
export function partsOf(breed, thicker = 1) {
  const b = breeds[breed], parts = [], m = b.muscle, g = b.bone, foot = b.foot
  const T = b.build, add = (d, k, cell, more) => parts.push({ d, k: k*T, cell: cell*T**.8, ...more })
  const run = (a, b, from, to) => (x, y, z) => [[from, 1 - along(a, b, x, y, z)], [to, along(a, b, x, y, z)]]
  const { fore, hind, neck, head, tail, ear } = b
  const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v)*t), off = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z]
  const claws = [], side = [1, 0, 0], { loin: [, loinZ], chest: [, chestZ] } = spineOf(b)

  add(loft(b.trunk, { power: 2, egg: .12, soft: 4 }), 2, .9, { region: 'trunk', bone: (x, y, z) => { const l = ease(z, loinZ - 5*T, loinZ + 5*T), c = ease(z, chestZ - 5*T, chestZ + 5*T); return [['Hips', 1 - l], ['Loin', l*(1 - c)], ['Chest', c]] } })
  // The breastbone curves up from the keel between the shoulders.
  const keel = b.trunk.at(-3), chest = b.trunk.at(-1)
  add(cone([0, keel[2] + 3*T, keel[0]], [0, chest[2] + 4.7*T, chest[0] - .4*T], 3*T, 2.7*T, { mid: .55*T }), 2.9, .85, { region: 'trunk', bone: 'Chest' })
  // Neck, from between the shoulders to the skull.
  const [by, bz] = neck.base, [jy, jz] = neck.joint
  const lean = Math.atan2(jz - bz, jy - by), length = Math.hypot(jz - bz, jy - by), up = Math.PI/2 - lean
  add(place([0, by, bz], up, loft([[-3, neck.from[1], -neck.from[1]*1.2, neck.from[0]], [length*.45, neck.to[1]*1.08, -neck.to[1]*1.1, neck.to[0]*1.1], [length - .5, neck.to[1]*.55, -neck.to[1], neck.to[0]]], { soft: 3.4 })), 4.5, .8, { region: 'neck', bone: (x, y, z) => { const t = ((y - by)*(jy - by) + (z - bz)*(jz - bz))/length**2, a = ease(t, -.25, .3), c = ease(t, .3, .75), e = ease(t, .8, 1.1); return [['Chest', 1 - a], ['Neck', a*(1 - c)], ['Nape', c*(1 - e)], ['Head', e]] } })

  // The nape runs from the back of the skull into the neck.
  add(cone(placed([0, jy, jz], head.pitch, [0, 1.3*head.skull, .6*head.skull]), placed([0, by, bz], up, [0, neck.from[1]*.42, length*.35]), 3*head.skull, neck.from[1]*.5), 3, .7, { region: 'neck', bone: parts.at(-1).bone })

  // The blade lies against the ribs. The triceps tapers to the point of the elbow
  // behind the upper arm, with a much narrower forearm below the joint.
  const blade = off(fore.scapula, 1.95*T, -1.5*T, -.6*T), point = off(fore.shoulder, 1.1*T, 0, 0)
  const triceps = mix(blade, fore.elbow, .48)
  add(cone(blade, point, 2.3*m, 2.1*m, { flat: [side, .74], mid: .85*m }), 1.8, .85, { region: 'fore', bone: [['Chest', .45], ['Shoulder', .55]] })
  add(cone(point, fore.elbow, 2.3*m, 1.75*g, { flat: [side, .86], mid: .4*m }), breed === 'labrador' ? 3.4 : 2.25, .75, { region: 'fore', bone: 'UpperArm' })
  add(cone(off(triceps, .55*T, 0, -.8*T), off(fore.elbow, 0, .45*g, -1.2*g), 3.5*m, 1.32*g, { flat: [side, .65], mid: .35*m }), 1.9, .75, { region: 'fore', bone: run(triceps, fore.elbow, 'Shoulder', 'UpperArm') })
  add(cone(fore.elbow, fore.wrist, 2.05*g, 1.13*g, { flat: [side, .94], mid: .06*g }), 1, .53, { region: 'fore', bone: 'Forearm' })
  add(ball(off(fore.elbow, 0, .4*g, -1.65*g), [.87*g, 1.3*g, .95*g]), .8, .55, { region: 'fore', bone: [['UpperArm', .4], ['Forearm', .6]] })
  add(ball(off(fore.wrist, 0, 0, .1), [1.15*g, 1.4*g, 1.15*g]), 1, .4, { region: 'fore', bone: [['Forearm', .5], ['Wrist', .5]] })
  add(ball(off(fore.wrist, .2, -.8*g, -.86*g), [.36*g, .42*g, .36*g]), .4, .3, { region: 'pad', bone: 'Wrist' })
  add(cone(fore.wrist, off(fore.paw, 0, .5, -.4), 1.05*g, 1.3*foot), .6, .4, { region: 'fore', bone: 'Wrist' })
  paw(fore.paw, 1, 'FrontPaw', 'Wrist')

  // Keep the gluteal mass below the spine. The quadriceps projects forward
  // above the kneecap and the hamstrings sweep back towards the pelvis.
  const ischium = [hind.hip[0]*.72, hind.hip[1] - 1.8*m, hind.hip[2] - 4.9*m]
  add(ball(off(hind.hip, -.55*m, -.6*m, .6*m), [3*m, 4.2*m, 5.5*m]), 2.4, .9, { region: 'hind', bone: [['Hips', .6], ['Thigh', .4]] })
  add(cone(mix(hind.hip, hind.stifle, .16), hind.stifle, 4.85*m, 2.45*m, { flat: [side, .59], mid: 1.2*m }), 2.4, .78, { region: 'hind', bone: 'Thigh' })
  add(cone(ischium, mix(hind.stifle, hind.hock, .3), 3.65*m, 1.6*m, { flat: [side, .76], mid: .85*m }), 2.7, .8, { region: 'hind', bone: (x, y, z) => { const t = along(ischium, mix(hind.stifle, hind.hock, .3), x, y, z), e = ease(t, .55, 1); return [['Hips', .55*(1 - t)], ['Shin', e], ['Thigh', 1 - .55*(1 - t) - e]] } })
  add(ball(off(hind.stifle, 0, -.2*g, .8*g), [1.45*g, 1.75*g, 1.45*g]), 1, .65, { region: 'hind', bone: [['Thigh', .5], ['Shin', .5]] })
  add(cone(hind.stifle, hind.hock, 1.9*g, .85*g, { mid: -.08*g }), 1.1, .56, { region: 'hind', bone: 'Shin' })
  add(cone(off(mix(hind.stifle, hind.hock, .12), 0, -.2, -1.2), off(mix(hind.stifle, hind.hock, .6), 0, .4, -1), 2.15*m, .78*g, { mid: .4*m }), 1, .55, { region: 'hind', bone: 'Shin' })
  const heel = off(hind.hock, 0, 1.15*g, -1.55*g)
  add(cone(off(mix(hind.stifle, hind.hock, .55), 0, .3, -1), heel, .7*g, .55*g), .5, .4, { region: 'hind', bone: run(mix(hind.stifle, hind.hock, .8), heel, 'Shin', 'Hock') })
  add(ball(off(hind.hock, 0, 0, 0), [1.12*g, 1.3*g, 1.25*g]), .6, .4, { region: 'hind', bone: [['Shin', .5], ['Hock', .5]] })
  add(cone(heel, off(hind.hock, 0, -1.6*g, -.1), .62*g, .8*g), .6, .4, { region: 'hind', bone: 'Hock' })
  add(cone(hind.hock, off(hind.paw, 0, .5, -.4), 1.02*g, 1.2*foot), .6, .4, { region: 'hind', bone: 'Hock' })
  paw(hind.paw, .94, 'HindPaw', 'Hock')

  function paw([x, y, z], scale, bone, above) {
    const s = foot*scale, r = .74*s, at = (i, up, on) => [x + i*s, up*s, z + on*s]
    add(ball(at(0, 1.55, .1), [1.55*s, 1.25*s, 1.5*s]), .5, .3, { region: 'paw', bone: (px, py, pz) => { const e = ease(pz + (y - py)*.8, z - .9*s, z + .9*s); return [[above, 1 - e], [bone, e]] } })
    ;[-1.5, -.5, .5, 1.5].forEach((i, n) => {
      const reach = [2.75, 3.65, 3.6, 2.6][n], spread = i*.86
      add(cone(at(spread*.75, 1.75, .4), at(spread, 1.62, reach*.56), .62*s, r), .22, .22, { region: 'toe', bone })
      add(cone(at(spread, 1.6, reach*.56), at(spread*1.04, .74, reach - .35), r, r*.88), .16, .22, { region: 'toe', bone })
      claws.push({ at: at(spread*1.05, 1, reach + .1), r: .24*s, length: .85*s, bone })
      add(ball(at(spread, .36, reach*.72), [.5*s, .36*s, .72*s]), .12, .22, { region: 'pad', bone })
    })
    add(ball(at(0, .5, .55), [1.25*s, .5*s, .95*s]), .15, .25, { region: 'pad', bone })
  }

  // Tail, straight here. A pose bends it into the way the breed carries it.
  const spine = tailOf(b), joints = spine.length - 1
  for (let i = 0; i < 3*joints; i++) {
    const q = i/3, at = t => { const n = Math.min(joints - 1, Math.floor(t)); return mix(spine[n], spine[n + 1], t - n) }
    const r = t => tail.r[0] + (tail.r[1] - tail.r[0])*(t/joints)**.8, near = Math.floor(q)
    const bone = (x, y, z) => {
      const back = (spine[0][2] - z)/(spine[0][2] - spine[joints][2])*joints, n = Math.max(0, Math.min(joints - 1, Math.round(back))), w = ease(back - n, -.5, .5)
      return n ? [['Tail' + n, 1 - w], ['Tail' + (n + 1), w]] : [['Hips', 1 - w], ['Tail1', w]]
    }
    add(cone(at(q), at(q + 1/3), r(q), r(q + 1/3)), i > 1 ? .3 : 1.6, .5, { region: 'tail', bone, near })
  }

  // Head, in its own frame: origin at the skull joint, z toward the nose. The stop is at 9.8, the nose tip near 18.2.
  const h = head, o = [0, jy, jz], pitch = h.pitch, S = h.skull, W = h.width*S, M = h.muzzle
  const zz = z => z <= 9.8 ? z*S : 9.8*S + (z - 9.8)*M, N = h.snout, D = h.depth
  const on = (d, k, cell, more) => add(place(o, pitch, d), k, cell, { bone: 'Head', ...more })
  on(loft([[-1.2, 3.2, -2, 3.2], [1.2, 4.4, -3, 4.4], [4, 5, -3.4, 4.85], [7, 4.9, -3.3, 4.4], [9, 4.1, -3, 3.6], [10.6, 2.7, -2.6, 2.8]].map(([z, t, u, w]) => [zz(z), t*S, u*S, w*W]), { power: 2.25, soft: 1.8*S }), 1.5, .45, { region: 'head' })
  on(loft([[7, 2.2*S, -2.8*D, 3.1*N], [10, 2.3*N, -3.3*D, 3*N], [12.5, 2.15*N, -3.6*D, 2.9*N], [15, 2.05*N, -3.65*D, 2.8*N], [18, 1.9*N, -3*D, 2.45*N]].map(([z, ...r]) => [zz(z), ...r]), { power: 2.7, soft: 1.7*N }), 1.1, .35, { region: 'muzzle' })
  // Cheek and brow.
  on(ball([3.2*W, -.7*S, zz(5.9)], [1.7*W, 2.2*S, 3*S]), 1.8, .45, { region: 'head' })
  const eye = [2.75*W, 2.35*S, zz(9.15)], R = 1.02*h.eye, yaw = .42
  on(ball([eye[0]*.84, eye[1] + 1.15*S, eye[2] - .45*S], [1.5*S, .62*S, 1.1*S]), 1, .35, { region: 'head' })
  on(ball(eye, [R + .3, R + .24, R + .24]), .7, .22, { region: 'head' })
  // The opening of the mouth: the lips hang on both sides of the lower jaw.
  on(loft([[10.2, -1.9*D, -6, 1.4*N], [11.5, -1.75*D, -6, 1.95*N], [15, -1.7*D, -6, 1.95*N], [17.4, -1.7*D, -6, 1.5*N]].map(([z, ...r]) => [zz(z), ...r]), { power: 3, soft: .4 }), .35, .26, { region: 'gum', cut: true })
  const hinge = [0, -.8*D, zz(2.4)], open = -.34, jz0 = hinge[2], jawAt = placed(o, pitch, hinge)
  add(place(jawAt, pitch + open, loft([[2, 0, -3.1, 2.6], [6, -.6, -3, 2.3], [9, -1.1, -3, 1.8], [12, -1.15, -2.75, 1.5], [14.4, -1.15, -2.4, 1.2]].map(([z, t, u, w]) => [zz(z + 2.4) - jz0, t*D, u*D, w*N]), { power: 2.5, soft: .9 })), .9, .27, { region: 'jaw', bone: 'Jaw' })
  // Eye sockets, open to the front.
  on(turned(eye, yaw, ball([0, 0, R*.8], [R*.93, R*.75, R*1])), .22, .11, { region: 'head', cut: true })
  // Nose.
  on(loft([[16.9, 2, -.2, 1.25], [18, 1.95, -.45, 1.42], [18.7, 1.7, -.4, 1.2]].map(([z, t, u, w]) => [zz(z), t*N, u*N, w*N]), { power: 2.3, soft: .8*N }), .35, .2, { region: 'nose' })
  on(cone([.62*N, .62*N, zz(18.95)], [1.35*N, .3*N, zz(18)], .36*N, .14*N), .12, .13, { region: 'nose', cut: true })
  on(cone([0, .3*N, zz(19)], [0, -1.6*N, zz(18.7)], .1, .06), .15, .2, { region: 'nose', cut: true })
  // Ears: leaves that grow out of a thicker root.
  const E = S*ear.length, F = S*ear.width, L = ear.root*S, row = (x, y, z, across, half, thick, cup) => ({ at: [x*W, y, zz(z)], across, half: half*F, thick, cup })
  const local = (x, y, z) => { const v = y - o[1], w = z - o[2]; return [Math.abs(x)/W, (Math.cos(pitch)*v - Math.sin(pitch)*w)/S, (Math.sin(pitch)*v + Math.cos(pitch)*w)/S] }
  const split = (a, e) => [['Head', 1 - a], ['Ear', a*(1 - e)], ['EarTip', a*e]]
  let root, tipAt
  if (ear.kind === 'hanging') {
    const u = [0, -.12, 1], v = [0, .1, 1], down = y => L - y*E
    on(leaf([row(3.6, 2.9*S + L, 3.4, u, 1.2, 1.7, 0), row(5, 3*S + L, 3.4, u, 1.6, 1.5, .3), row(5.7, 1.7*S + L, 3.5, u, 2.15, 1.15, .8), row(5.85, down(1.4), 3.9, u, 2.8, 1, 1), row(5.65, down(5), 4.5, v, 3, .95, 1), row(5.35, down(7.7), 5.1, v, 2.35, .9, 1), row(5.1, down(9.3), 5.5, v, 1.1, .85, 1)], .33*thicker*Math.sqrt(S), .12), .7, .25, { region: 'ear', bone: (x, y, z) => { const [a, h] = local(x, y, z); return split(ease(a, 4, 5.4), ease(-h, -2*ear.length, 4*ear.length)) } })
    on(cone([3.3*W, 2.6*S + L, zz(2.2)], [3.5*W, 2.6*S + L, zz(4.8)], 1.1*S, 1.1*S), 1.4, .4, { region: 'head' })
    root = [4*W, 2.8*S + L, zz(3.5)]; tipAt = [5.8*W, down(1.6), zz(3.9)]
  } else if (ear.kind === 'rose') {
    const u = [.25, 1, .3]
    on(leaf([row(3.2, 3.2*S, 4.4, u, 1.1, 1.8, .2), row(4.3, 3.7*S, 2.6, u, 1.5, 1.2, 1), row(5, 3.5*S, .6, [.45, 1, .3], 1.45, 1, 1.4), row(5.1, 2.7*S, -1.6, [.5, 1, 0], 1.05, .9, 1.4), row(4.8, 1.7*S, -3.4, [.4, 1, -.2], .45, .85, .8)], .24*thicker, -.18), .5, .22, { region: 'ear', bone: (x, y, z) => { const [,, d] = local(x, y, z); return split(ease(-d, -3.6, -1.8), ease(-d, -.8, 2)) } })
    root = [3.6*W, 3.3*S, zz(3.4)]; tipAt = [5*W, 3.3*S, zz(.2)]
  } else {
    const u = [-1, .12, .45]
    on(leaf([row(2.7, 3.7*S, 3.4, u, 1.8, 1.9, .6), row(3, 5.2*S, 3.3, u, 1.75, 1.1, 1), row(3.25, 6.9*S, 3.3, u, 1.35, 1, 1), row(3.4, 8.4*S, 3.4, u, .8, .95, .8), row(3.45, 9.5*S, 3.5, u, .22, .9, .4)], .24*thicker, .42), .6, .2, { region: 'ear', bone: (x, y, z) => { const [, h] = local(x, y, z); return split(ease(h, 3.6, 5), ease(h, 5.6, 7.6)) } })
    root = [2.7*W, 4*S, zz(3.4)]; tipAt = [3.2*W, 6.6*S, zz(3.3)]
  }
  return { parts, frame: { o, pitch, eye, R, yaw, jaw: jawAt, open, eyeAt: placed(o, pitch, eye), ear: placed(o, pitch, root), earTip: placed(o, pitch, tipAt), lids: [.5, .18], claws, zz, jawLocal: hinge, mouth: { N, D, zz }, on: p => placed(o, pitch, p), size: { S, W, N, D, E }, neck: { o: [0, by, bz], up, length, from: neck.from, to: neck.to } } }
}

export function bodyOf(breed, coarse) { return drain(bodySteps(breed, coarse)) }
export function* bodySteps(breed, coarse = 1, spent = never) {
  const { parts, frame } = partsOf(breed, coarse > 2 ? 1.6 : 1), b = breeds[breed]
  const front = frame.on([0, 0, frame.zz(20)])[2], back = b.tail.base[1] - b.tail.length, half = 1.06*Math.max((front - back)/2, b.withers*.75), unit = .16*b.build**.8, levels = Math.ceil(Math.log2(2*half/unit))
  return { ...yield* skinSteps(parts.map(p => ({ ...p, cell: p.cell*coarse })), { centre: [0, unit*2**(levels - 1) - .28*half, (front + back)/2], size: unit*2**levels, levels }, spent), parts, frame }
}
