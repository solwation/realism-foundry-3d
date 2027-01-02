import { cone, ball, loft, leaf, place, placed, turned } from './implicit.js'
import { ease, torsoOf } from './four-legs-body.js'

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
    head: { pitch: -.12, skull: 1, width: 1.04, muzzle: .94, snout: 1.22, depth: 1.12, eye: 1.08 },
    ear: { kind: 'hanging', length: 1, width: 1, root: 0 },
    tail: { base: [33.4, -17.5], length: 19.5, r: [1.9, 1.05], taper: 1.2, up: [.55, .85, 1.05, 1.2, 1.3, 1.36] }
  },
  labrador: {
    withers: 57, loose: 1.2, upperArm: 3.4, coat: 'chocolate', build: 1.5, bone: 2, muscle: 1.85, foot: 1.86,
    trunk: [[-27, 52.4, 36, 7.4], [-21, 55, 31.2, 9.8], [-12.5, 55.8, 30.6, 10.6], [-4, 56, 28.9, 11.2], [5, 56.3, 26.8, 12.6], [14, 56.6, 26.2, 12.3], [22, 56.6, 26.8, 10.2], [28, 52, 30.5, 8]],
    neck: { base: [46, 19.5], joint: [64.8, 28.6], from: [12, 13.6], to: [9.9, 10.6] },
    fore: { scapula: [4.6, 53.5, 15], shoulder: [6.9, 38.5, 24], elbow: [9.4, 29.6, 16], wrist: [8.6, 10.2, 17.6], paw: [8.8, 3.4, 20] },
    hind: { hip: [7.2, 46.5, -19], stifle: [9.8, 31.6, -11.8], hock: [8.8, 15.8, -25.6], paw: [8.7, 3.4, -24] },
    head: { pitch: -.1, skull: 1.34, width: 1.24, muzzle: 1.1, snout: 1.74, depth: 1.56, eye: 1.16 },
    ear: { kind: 'hanging', length: .66, width: .86, root: .5, out: .17 },
    tail: { base: [49.6, -26.4], length: 33, r: [4.3, 1.5], taper: 1.5, up: [-.5, -.4, -.22, -.06, .06, .12] }
  },
  dachshund: {
    withers: 23, coat: 'black-and-tan', build: .88, bone: 1.05, muscle: .8, foot: 1,
    trunk: [[-19.8, 19.4, 12, 3.8], [-16, 21.8, 11.1, 4.6], [-9, 22.1, 11.6, 4.8], [-2, 22.3, 10.4, 5.3], [5, 22.5, 8.1, 6.1], [12, 22.9, 8, 6.2], [17, 22.7, 8.2, 5.2], [20.6, 20.8, 10, 4]],
    neck: { base: [17, 15.5], joint: [31.6, 23], from: [5.4, 6.4], to: [3.8, 4] },
    fore: { scapula: [2.8, 21.5, 11], shoulder: [4.4, 14, 18], elbow: [6.2, 9.8, 11.4], wrist: [5.2, 4.6, 12.2], paw: [5.6, 2.05, 13.6] },
    hind: { hip: [4, 17.8, -13.8], stifle: [5.9, 12, -9.4], hock: [5.3, 6.6, -17.4], paw: [5.3, 2.05, -16] },
    head: { pitch: -.14, skull: .93, width: .94, muzzle: .96, snout: .96, depth: .94, eye: .98 },
    ear: { kind: 'hanging', length: .98, width: .98, root: .2 },
    tail: { base: [19.6, -19], length: 21, r: [1.7, .5], taper: 1, up: [-.35, -.2, -.05, .08, .18, .24] }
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
    withers: 28, coat: 'cream', build: .85, bone: .92, muscle: .98, foot: .86, hair: 2.9, ruff: true,
    trunk: [[-13.6, 26, 16, 5.1], [-11, 28, 14.6, 6.2], [-6, 28.4, 14, 6.4], [-1, 28.2, 13, 6.8], [4, 28.5, 12, 7.4], [8, 28.6, 11.9, 7.1], [11, 29, 13, 6.3], [14, 28, 16, 5.2]],
    neck: { base: [22.6, 9], joint: [33.8, 13.8], from: [8, 9.2], to: [7, 7.2] },
    fore: { scapula: [2.6, 26, 7], shoulder: [4, 19, 12], elbow: [5, 14.4, 7], wrist: [4.6, 5.4, 7.8], paw: [4.7, 1.8, 9] },
    hind: { hip: [4, 22, -8.4], stifle: [5.4, 15, -4.8], hock: [4.8, 7.8, -12], paw: [4.7, 1.8, -11] },
    head: { pitch: -.1, skull: .86, width: 1.16, muzzle: .66, snout: .78, depth: .76, taper: .8, eye: .94 },
    ear: { kind: 'pricked', length: .66, width: 1.12, root: 0 },
    tail: { base: [26.5, -12.4], length: 19, r: [2.1, 2.1], up: [1.45, 2.1, 2.6, 2.95, 3.15, 3.25], curl: true }
  }
}

/** Everything the skin is made of. Each part knows its joint, its hair direction and its region. */
export function partsOf(b, thicker = 1) {
  // Head, in its own frame: origin at the skull joint, z toward the nose. The stop is at 9.8, the nose tip near 18.2.
  const { head: h, ear, neck } = b, { parts, add, claws, neck: collar } = torsoOf(b), [jy, jz] = neck.joint
  const o = [0, jy, jz], pitch = h.pitch, S = h.skull, W = h.width*S, M = h.muzzle
  const zz = z => z <= 9.8 ? z*S : 9.8*S + (z - 9.8)*M, N = h.snout, D = h.depth, Q = h.taper ?? 1, mix = (a, b, t) => a + (b - a)*t
  const on = (d, k, cell, more) => add(place(o, pitch, d), k, more.region === 'ear' ? cell/(b.loose ?? 1) : cell, { bone: 'Head', ...more })
  on(loft([[-1.2, 3.2, -2, 3.2], [1.2, 4.4, -3, 4.4], [4, 5, -3.4, 4.85], [7, 4.9, -3.3, 4.4], [9, 4.1, -3, 3.6], [10.6, 2.7, -2.6, 2.8]].map(([z, t, u, w]) => [zz(z), t*S, u*S, w*W]), { power: 2.25, soft: 1.8*S }), 1.5, .45, { region: 'head' })
  on(loft([[7, 2.2*S, -2.8*D, 3.1*N], [10, 2.3*N, -3.3*D, 3*N], [12.5, 2.15*N, -3.6*D, 2.9*N], [15, 2.05*N, -3.65*D*mix(Q, 1, .5), 2.8*N*mix(Q, 1, .5)], [18, 1.9*N*mix(Q, 1, .5), -3*D*Q, 2.45*N*Q]].map(([z, ...r]) => [zz(z), ...r]), { power: 2.7, soft: 1.7*N }), 1.1, .35, { region: 'muzzle' })
  // Cheek and brow.
  on(ball([3.2*W, -.7*S, zz(5.9)], [1.7*W, 2.2*S, 3*S]), 1.8, .45, { region: 'head' })
  const eye = [2.75*W, 2.35*S, zz(9.15)], R = 1.02*h.eye, yaw = .42
  on(ball([eye[0]*.84, eye[1] + 1.15*S, eye[2] - .45*S], [1.5*S, .62*S, 1.1*S]), 1, .35, { region: 'head' })
  on(ball(eye, [R + .3, R + .24, R + .24]), .7, .22, { region: 'head' })
  // The opening of the mouth: the lips hang on both sides of the lower jaw.
  on(loft([[10.2, -1.9*D, -6, 1.4*N], [11.5, -1.75*D, -6, 1.95*N], [15, -1.7*D, -6, 1.95*N], [17.4 - 1.4*Math.max(0, N - 1.1), -1.7*D, -6, 1.5*N]].map(([z, ...r]) => [zz(z), ...r]), { power: 3, soft: .4 }), .35, .26, { region: 'gum', cut: true })
  const hinge = [0, -.8*D, zz(2.4)], open = -.34, jz0 = hinge[2], jawAt = placed(o, pitch, hinge)
  add(place(jawAt, pitch + open, loft([[2, 0, -3.1, 2.6], [6, -.6, -3, 2.3], [9, -1.1, -3, 1.8], [12, -1.15, -2.75, 1.5], [14.4, -1.15, -2.4, 1.2]].map(([z, t, u, w]) => [zz(z + 2.4) - jz0, t*D, u*D, w*N]), { power: 2.5, soft: .9 })), .9, .27, { region: 'jaw', bone: 'Jaw' })
  // Eye sockets, open to the front.
  on(turned(eye, yaw, ball([0, 0, R*.8], [R*.93, R*.75, R*1])), .22, .11, { region: 'head', cut: true })
  // Nose.
  on(loft([[16.9, 2, -.2, 1.25], [18, 1.95, -.45, 1.42], [18.7, 1.7, -.4, 1.2]].map(([z, t, u, w]) => [zz(z), t*N, u*N, w*N]), { power: 2.3, soft: .8*N }), .35, .2, { region: 'nose' })
  on(cone([.62*N, .62*N, zz(18.95)], [1.35*N, .3*N, zz(18)], .36*N, .14*N), .12, .13, { region: 'nose', cut: true })
  on(cone([0, .3*N, zz(19)], [0, -(N > 1.5 ? .4 : 1.6)*N, zz(18.7)], .1, .06), .15, .2, { region: 'nose', cut: true })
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
    const u = [-.86, .12, .6], high = y => (3.7 + (y - 3.7)*ear.length)*S
    on(leaf([row(2.6, 3.7*S, 3.4, u, 1.95, 1.9, .6), row(2.9, high(5.2), 3.3, u, 1.75, 1.1, 1), row(3.1, high(6.9), 3.3, u, 1.25, 1, 1), row(3.2, high(8.4), 3.4, u, .68, .95, .8), row(3.25, high(9.5), 3.5, u, .2, .9, .4)], .24*thicker, .42), .6, .2, { region: 'ear', bone: (x, y, z) => { const [, h] = local(x, y, z), up = 3.7 + (h - 3.7)/ear.length; return split(ease(up, 3.6, 5), ease(up, 5.6, 7.6)) } })
    root = [2.7*W, 4*S, zz(3.4)]; tipAt = [3.2*W, high(6.6), zz(3.3)]
  }
  return { parts, frame: { o, pitch, eye, R, yaw, jaw: jawAt, open, eyeAt: placed(o, pitch, eye), ear: placed(o, pitch, root), earTip: placed(o, pitch, tipAt), lids: [.5, .18], claws, zz, jawLocal: hinge, mouth: { N, D, zz }, on: p => placed(o, pitch, p), size: { S, W, N, D, E }, neck: collar } }
}
