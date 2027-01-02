import { cone, ball, loft, shell as shellOf, place, placed } from './implicit.js'
import { ease, torsoOf } from './four-legs-body.js'

// The anatomy of a cat, in centimetres, standing, front along +Z and ground at y = 0.
// Trunk rows are [z, top, bottom, half width]. Joints are [x, y, z] of the left side.
// Sizes are typical adults of each breed, with proportions described in RECIPES.md.
/** What the other breeds are shaped from. */
const cat = {
  withers: 25, coat: 'brown-tabby', build: .72, bone: .84, muscle: .76, foot: .8, claw: .5, upright: 1, keel: .78,
  trunk: [[-16.6, 21.8, 16.4, 3], [-13.8, 24.4, 14.2, 4.2], [-9, 25.5, 12.6, 4.8], [-4, 25.1, 11.6, 5.1], [1, 24.5, 11.8, 5], [5.5, 24.4, 11.5, 4.9], [9.5, 25, 11.6, 4.5], [12.4, 24.4, 13, 3.7], [14.4, 22.4, 15.4, 2.6]],
  neck: { base: [20, 12.6], joint: [27.6, 17.8], from: [3.9, 5], to: [3.4, 3.6] },
  fore: { scapula: [2.1, 24.3, 8.2], shoulder: [3, 16.8, 12.5], elbow: [3.6, 12.7, 8.4], wrist: [3.1, 4.2, 9.9], paw: [3.1, 1.6, 10.9] },
  hind: { hip: [3, 20.6, -11.4], stifle: [4.3, 13.6, -6.6], hock: [3.6, 6.6, -14.8], paw: [3.5, 1.6, -13.4] },
  head: { pitch: -.1, size: 1.16, width: 1.05, muzzle: .9, cheek: 1, eye: 1.03 },
  ear: { kind: 'pricked', length: .8, width: 1.06, apart: 1 },
  tail: { base: [22.6, -15.8], length: 28, r: [1.6, 1], up: [-.85, -1, -.95, -.55, -.1, .35], raised: [1.1, 1.45, 1.52, 1.5, 1.3, .8] }
}

/** The same animal with every length of one kind multiplied. `legs` lowers the body, `long` stretches the trunk. */
function shaped(b, { legs = 1, long = 1, wide = 1, deep = 1, ...more }) {
  // No shoulder blade shows through a long coat. `blade` lowers it by hand, and `sunk` draws the head down between the shoulders.
  const deepSet = more.blade ?? (more.hair > 1.5 ? 1.1*b.build/.72 : 0), knee = b.fore.elbow[1]*(1 - legs), down = (y, t = 1) => y - knee*t, z = v => v*long
  const limb = ([x, y, at], t) => [x*(.5 + .5*wide), down(y, t), at*long]
  const middle = (top, bottom) => top - (top - bottom)*.45
  return { ...b, withers: down(b.withers),
    trunk: b.trunk.map(([at, top, bottom, w]) => { const m = middle(top, bottom); return [z(at), down(m + (top - m)*(.6 + .4*deep)), down(m + (bottom - m)*deep), w*wide] }),
    neck: { ...b.neck, base: [down(b.neck.base[0]), z(b.neck.base[1])], joint: [down(b.neck.joint[0]) - (more.sunk ?? 0), z(b.neck.base[1]) + b.neck.joint[1] - b.neck.base[1]], from: b.neck.from.map(v => v*(.4 + .6*wide)) },
    fore: { scapula: limb(b.fore.scapula.map((v, i) => v - (i === 1 ? deepSet : 0)), 1), shoulder: limb(b.fore.shoulder, 1), elbow: limb(b.fore.elbow, 1), wrist: limb(b.fore.wrist, .25), paw: limb(b.fore.paw, 0) },
    hind: { hip: limb(b.hind.hip, 1), stifle: limb(b.hind.stifle, 1), hock: limb(b.hind.hock, .45), paw: limb(b.hind.paw, 0) },
    tail: { ...b.tail, base: [down(b.tail.base[0]), z(b.tail.base[1])] }, ...more,
    ...Object.fromEntries(['head', 'ear'].filter(k => more[k]).map(k => [k, { ...b[k], ...more[k] }])),
    ...more.tail && { tail: { ...b.tail, base: [down(b.tail.base[0]), z(b.tail.base[1])], ...more.tail } } }
}
/** The whole animal larger or smaller. */
function grown(b, k) {
  const n = v => v*k, all = v => v.map(n), each = o => Object.fromEntries(Object.entries(o).map(([name, v]) => [name, all(v)]))
  return { ...b, ...Object.fromEntries(['withers', 'build', 'bone', 'muscle', 'foot'].map(name => [name, b[name]*k])), trunk: b.trunk.map(all), neck: each(b.neck), fore: each(b.fore), hind: each(b.hind),
    head: { ...b.head, size: b.head.size*k }, tail: { ...b.tail, base: all(b.tail.base), length: b.tail.length*k, r: all(b.tail.r) } }
}

// A cat that is level from the shoulders to the hips, full in the belly and deep in the chest, with a short thick neck that the head rests on.
const stocky = { ...cat, keel: .95,
  trunk: [[-16.6, 21.6, 15.6, 3.4], [-13.8, 24.1, 13.2, 4.5], [-9, 25.3, 11.7, 5], [-4, 26, 11.1, 5.2], [1, 25.9, 11.2, 5.1], [5.5, 25.5, 11.2, 5], [9.5, 24.8, 11.4, 4.7], [12.4, 24, 12.6, 4], [14.4, 22.2, 14.8, 3]],
  neck: { base: [20, 12], joint: [27, 15.8], from: [4.4, 5.4], to: [4.4, 4.8] },
  fore: { ...cat.fore, scapula: [2.1, 23, 8.2] }, tail: { ...cat.tail, base: [21.3, -15.8] } }

export const breeds = {
  // The ordinary house cat, after photographs of cats of no breed: short round ears wide apart, a full neck, a round rump and furry legs.
  shorthair: shaped({ ...cat,
    trunk: [[-16.6, 20.6, 15.2, 3.1], [-13.8, 24, 12.6, 4.5], [-9, 25.9, 10.7, 5.1], [-4, 25.7, 10.1, 5.4], [1, 25.1, 10.3, 5.3], [5.5, 24.9, 10.3, 5.1], [9.5, 24.9, 10.9, 4.7], [12.4, 24.1, 12.5, 4], [14.4, 22.4, 15, 2.8]],
    neck: { base: [19.8, 12.2], joint: [27.6, 17.8], from: [4.5, 5.8], to: [3.9, 4.2] },
    fore: { ...cat.fore, scapula: [2.1, 23, 8.2] },
    tail: { ...cat.tail, base: [21.6, -15.6] } },
  { bone: 1, muscle: .84, foot: .84, loose: 1.13, ear: { length: .62, width: 1.04, apart: 1.02, out: .42, round: .17 }, tail: { length: 27, r: [1.55, 1.05] } }),
  siamese: shaped(cat, { legs: 1.1, blade: 1.2, wide: .84, deep: .88, coat: 'sealpoint', bone: .72, muscle: .68, foot: .7,
    head: { size: 1.08, width: .88, muzzle: 1.2, drop: .1, cheek: .36, eye: .875, pads: .92, tuck: .35, tilt: .26, open: [.68, .54], brow: .6, dome: -.25 }, ear: { length: .8, width: 1.3, apart: 1.02, out: .1, firm: 1.2 }, tail: { length: 33, r: [1.2, .6] } }),
  // After photographs: low and sturdy, with full jowls that rest on a short neck, a small muzzle and blunt ears wide apart.
  british: shaped(stocky, { legs: .9, long: .9, wide: 1.24, deep: 1.12, coat: 'blue', hair: 1.15, plush: .62, lie: 1.05, bone: 1.2, muscle: .96, foot: 1.02,
    head: { size: 1.25, width: 1.06, muzzle: .62, drop: .62, set: 1.06, cheek: 1.6, jowl: 1, slim: .82, nose: .72, chin: .4, shut: 1.5, whiskers: .72, eye: .88, open: [.74, .8], tilt: .08, dome: .6, brow: 1.1 }, ear: { length: .6, width: .9, apart: 1.1, out: .2, round: .18 }, tail: { length: 23, r: [2.1, 1.7] } }),
  // After photographs: a square muzzle with a deep chin, broad ears full of pale hair, a coat in layers and a plume of a tail.
  'maine-coon': shaped(grown(cat, 1.2), { legs: .96, long: 1.1, wide: 1.14, deep: 1.34, sunk: 1, coat: 'brown-tabby', hair: 2.6, loose: 1.3, lie: .5, ruff: 1, fluff: .95, layered: 1, bone: 1.45, foot: 1.2,
    head: { size: 1.38, width: .99, muzzle: 1.05, drop: .78, cheek: 1, pads: 1.13, chin: .42, eye: .96, tilt: .24 }, ear: { length: .62, width: 1.2, tuft: 1.3, apart: .97, out: .34, round: .1, firm: 1.15 }, tail: { length: 38, r: [3, 3] } }),
  // After photographs: a straight profile, low wide ears, a full ruff over dense wool and a tail as thick as the neck.
  norwegian: shaped(grown(cat, 1.1), { legs: 1.08, long: .88, wide: 1.28, deep: 1.46, coat: 'tuxedo', hair: 2.7, loose: 1.3, lie: .5, ruff: 1, fluff: .95, strands: .8, bone: 1.15, foot: 1.08,
    head: { size: 1.28, width: 1, muzzle: .92, drop: .8, straight: 1, chin: .25, cheek: .6, eye: .88, tilt: .32, open: [.66, .5], brow: .7 }, ear: { length: .55, width: 1.24, tuft: .6, apart: 1.04, out: .28, firm: 1.2 }, tail: { length: 35, r: [3, 3] } }),
  persian: shaped(cat, { legs: .7, long: .92, wide: 1.45, deep: 1.6, sunk: 1.8, coat: 'cream', hair: 2.9, loose: 1.3, lie: .5, ruff: 1, fluff: 1, bone: 1.3, foot: 1.02,
    head: { size: 1.26, width: 1.1, muzzle: .42, drop: -.08, set: .98, cheek: 1.5, eye: .83, open: [.8, .62], tilt: .02, dome: .6, brow: .9, crease: 1 }, ear: { length: .38, width: .84, apart: 1.2, out: .36, round: .45, firm: 1.2 }, tail: { length: 20, r: [3, 3] } }),
  sphynx: shaped(cat, { legs: 1.06, blade: 1.2, wide: .98, deep: .95, coat: 'bare', hair: 0, bone: .83, muscle: .76, foot: .74,
    head: { size: 1.08, width: .85, muzzle: .96, cheek: .3, set: 1.28, eye: 1.02, tilt: .32, open: [.66, .54], brow: .35, low: .1, flat: 1 }, ear: { length: .77, width: 1.4, apart: 1.1, out: .34, round: .22 }, tail: { length: 29, r: [1, .42] } })
}

/** A kitten of about eight weeks: short legs, a round belly, a large head with large eyes and a short pointed tail. */
function kitten(b) {
  const small = grown(b, .5), legs = shaped(small, { legs: .76, long: b.long ?? .86, wide: 1.16, deep: b.fluff ? .9 : 1.08 }), h = b.head, hair = b.hair > 1 ? 1 + (b.hair - 1)*.5 : b.hair ?? 1.1
  return { ...legs, ...b.loose < 1.2 && { loose: 1.2 }, hair, plush: b.plush ?? (b.hair ? undefined : .68), ...b.strands && { strands: b.strands*.76 }, young: 1, bone: small.bone*1.12, foot: small.foot*1.14, head: { ...h, jowl: 0, size: h.size*.72, width: 1 + (h.width - 1)*.6, muzzle: Math.min(.3 + h.muzzle*.4, h.muzzle), cheek: .5 + .25*h.cheek, eye: .9, whiskers: .8*(h.whiskers ?? 1), nose: .74*(h.nose ?? 1), slim: .88*(h.slim ?? 1), chin: .3, dome: .8, brow: h.crease ? .75 : .35, ...h.crease && { crease: .5 }, ...h.straight && { straight: .4 }, low: .22, drop: .95*(h.drop ?? 1), set: 1.04*(h.set ?? 1), tilt: (h.tilt ?? .17)*.4, open: [.98, .84] },
    neck: { ...legs.neck, joint: [legs.neck.joint[0] + .3, legs.neck.joint[1] - 1.3], from: legs.neck.from.map(v => v*1.12), to: legs.neck.to.map(v => v*1.3) },
    ear: { ...b.ear, length: b.ear.length*.95, width: b.ear.width*.9, apart: b.ear.apart*1.05, out: (b.ear.out ?? .1) + .12, ...b.ear.tuft && { tuft: b.ear.tuft*.4 } }, tail: { ...legs.tail, length: small.tail.length*.8, r: [small.tail.r[0]*1.15, Math.max(.26, small.tail.r[1]*.6)], up: [.25, .7, .95, 1.05, 1.1, 1] } }
}
export const ages = { adult: 1, kitten: 1 }
const young = new Map()
/** The numbers of a breed at an age. */
export function bodyOf({ breed, age = 'adult' }) {
  if (age === 'adult') return breeds[breed]
  if (!young.has(breed)) young.set(breed, kitten(breeds[breed]))
  return young.get(breed)
}

/** Everything the skin is made of. Each part knows its joint, its hair direction and its region. */
export function partsOf(b, thicker = 1) {
  const { head: h, ear, neck } = b, { parts, add, claws, neck: collar } = torsoOf((b.young || b.hair === 0) && thicker > 1 ? { ...b, tail: { ...b.tail, r: b.tail.r.map(v => Math.max(v, .9*b.bone)) } } : b), [jy, jz] = neck.joint, T = b.build
  // Head, in its own frame: origin at the skull joint, z toward the nose, in centimetres of an ordinary cat times `size`.
  const o = [0, jy, jz], pitch = h.pitch, H = h.size, W = h.width*H, M = h.muzzle, soft = H/T, puff = h.cheek, fine = thicker > 1 ? 1.15 : 1
  // The muzzle shortens from the eyes to the nose, and from the crown to the chin nothing moves.
  const front = 6.3, zc = z => (z <= front ? z : front + (z - front)*M)*H, y = v => v*H
  // What hangs at the front of the face keeps its shape and comes with the tip of the nose.
  const tip = z => zc(8.86) + (z - 8.86)*H, chin = z => (3 + (z - 3)*(tip(7.8)/H - 3)/5.05)*H
  // The shared face, teeth and markings count in the places of a dog's head: the stop at 9.8, the nose tip at 18.2.
  const zz = z => zc(z <= 9.8 ? z*front/9.8 : front + (z - 9.8)*.345)
  const on = (d, k, cell, more) => add(place(o, pitch, d), k*soft, cell*soft**.8/(b.loose ?? 1), { bone: 'Head', ...more })
  const rows = (list, at = zc) => list.map(([z, t, u, w]) => [at(z), y(t), y(u), w*W])
  // The nose and the mouth lie this far below the line of the skull, so that the face is long below the eyes.
  const dome = h.dome ?? 0, fall = .84*(h.drop ?? 1), lowered = v => y(v - fall)
  // A domed skull that is widest across the cheek bones, with a flat face in front.
  on(loft(rows([[-1.6, 1.5, -1.5, 2], [.4, 2.9, -2.2, 3.1], [2.5, 3.5 + .5*dome, -2.5, 3.35], [4.4, 3.45 + .6*dome, -2.55, 3.2], [5.8, 2.75 + .5*dome, -2.45, 2.65], [7, 1.3, -2.1, 1.6]]), { power: 2.15, egg: .02, soft: 1.5*H }), 1, .26, { region: 'head' })
  // The bow of the cheek bone runs from below the eye to the ear, and the cheek curves in from there to the chin.
  on(cone([2.1*W, y(-.3), zc(5.3)], [2.7*W, y(-.15), zc(2.6)], .78*H, 1.02*H), 1.3, .32, { region: 'head' })
  on(ball([2.2*W, y(-1.15), zc(3.6)], [1.5*W*(.55 + .45*puff), 1.5*H*(.8 + .2*puff), 2*H]), 1.5, .34, { region: 'head' })
  on(ball([1.35*W, lowered(-.75), zc(5.5)], [1.05*W, .95*H, 1.35*H]), 1, .3, { region: 'head' })
  // Full jowls carry the cheek down and back into the neck.
  if (h.jowl) on(ball([1.72*W, y(-1.75), zc(4.5)], [1.55*W, 1.55*H, 2.3*H]), 1.5, .34, { region: 'head' })
  // The bridge: a ridge with a flat top and steep sides, a dip at the stop, and a straight back down to the nose.
  const ridge = [[5.4, 2.1, .2, 1.05], [6.5, 1.5, -.5, .72], [7.4, .86 - .3*fall, -.9, .6], [8.35, .55 - fall, -.9 - fall, .52]].map(([z, t, u, w]) => {
    // `straight` fills the dip at the stop, so that one line runs from the brow to the nose.
    const at = z <= front ? zc(z) : tip(z), from = zc(5), share = (at - from)/(tip(8.35) - from), line = 3 + (.5 - fall - 3)*share
    return [at, y(t + Math.max(0, line - t)*(h.straight ?? 0)), y(u), w*W]
  })
  on(loft(ridge, { power: 2.5, egg: -.12, soft: .5*H }), .85, .24, { region: 'head' })
  // On a flat face the skin is drawn into a crease between the eyes, under a forehead that stands out.
  if (h.crease) {
    on(ball([0, y(2), zc(5.1)], [1.5*W, 1.15*H, 1.15*H]), .8, .26, { region: 'head' })
    on(cone([0, y(.72), zc(7.1)], [.8*W, y(.1), zc(6.75)], .3*H*h.crease, .16*H*h.crease), .4, .17, { region: 'head', cut: true })
  }
  // Two whisker pads with a split between them, over a chin that shows below the mouth.
  // `tuck` draws them back, so that the nose stands out in front as on a long face.
  const pad = (.9 + .1*puff)*(h.pads ?? 1), tuck = h.tuck ?? 0, slim = h.slim ?? 1
  on(ball([.78*W, lowered(-.82), tip(7.75 - tuck)], [.93*W*pad*slim, .8*H*pad, 1.1*H]), .2, .18, { region: 'muzzle' })
  on(ball([.98*W, lowered(-.78), tip(6.7 - .5*tuck)], [.95*W*pad*slim, .85*H, 1.5*H]), .6, .24, { region: 'muzzle' })
  on(ball([0, lowered(-.5), tip(6.9)], [1.35*W, 1.05*H, 1.4*H]), .7, .26, { region: 'muzzle' })
  const R = .885*H*h.eye, eye = [1.48*(.4*H + .6*W)*(h.set ?? 1), y(.96 - (h.low ?? 0)), zc(5.95)], yaw = .3, open = h.open ?? [.76, .56], tilt = h.tilt ?? .2
  // The skin closes round the eye like a lid, in the shape of an almond with a tear corner towards the nose.
  const along = .99*R, slit = (x, v) => {
    const u = x*Math.cos(tilt) + v*Math.sin(tilt), s = u/along, w = v*Math.cos(tilt) - x*Math.sin(tilt) + .1*R*ease(-s, .55, 1.05), h = Math.sin(w > 0 ? open[0] : open[1])*R*(w > 0 ? 1 - .14*s : 1 + .08*s) + .04*R, t = Math.abs(w)/h, q = Math.cbrt(t)
    return (q*t + s*s - 1)/Math.hypot(1.333*q/h, 2*s/along, .3/R)
  }
  const look = (x, y, z) => { const c = Math.cos(yaw), n = Math.sin(yaw), u = x - eye[0], w = z - eye[2]; return [c*u - n*w, y - eye[1], n*u + c*w] }
  const socket = place(o, pitch, (x, y, z) => { const [u, v, w] = look(x, y, z); return w < 0 ? R : slit(u, v) })
  // A soft brow, and the lids over the ball of the eye. `flat` keeps the brow of a bare face from standing out at the temple.
  on(ball([eye[0]*(h.flat ? .86 : 1.05), eye[1] + .98*R, eye[2] - .45*H], [(h.flat ? .85 : 1.15)*H, .4*H*(h.brow ?? 1), .75*H]), .7, .26, { region: 'head' })
  on(ball(eye, [R + .17*H*thicker**1.5, R + .15*H*thicker**1.5, R + .12*H*thicker**1.5]), .5, .15*fine, { region: 'head' })
  on((x, y, z) => { const [u, v, w] = look(x, y, z); return Math.max(slit(u, v) - .02*R*thicker, .2*R - w) }, .08, .085*fine, { region: 'head', cut: true })
  // Dark skin runs from the inner corner of the eye a little way down towards the nose.
  const cx = -along*Math.cos(tilt), cy = -along*Math.sin(tilt), tear = place(o, pitch, (x, y, z) => { const [u, v] = look(x, y, z), t = Math.min(1, Math.max(0, ((u - cx)*-.5 + (v - cy)*-.87)/(.7*R))); return 1 - ease(Math.hypot(u - cx + .35*R*t, v - cy + .61*R*t), .03*R, (.17 - .08*t)*R) })
  // The opening of the mouth, and the lower jaw as it hangs open.
  on(loft(rows([[5.9, -1.5, -3.6, .4], [6.6, -1.4, -3.6, .78], [7.4, -1.36, -3.6, .84], [8.15, -1.45, -3.6, .7]].map(([z, t, u, w]) => [z, t - fall, u - fall, w*slim]), tip), { power: 3, soft: .25*H }), .2, .17, { region: 'gum', cut: true })
  const firm = h.chin ?? 0, hinge = [0, y(-1), zc(3)], gape = -.34, hz = hinge[2], jawAt = placed(o, pitch, hinge), shy = .5*(1 - Math.min(1, M))*H, hung = (z, v) => v - y(fall)*ease(z, 3.6, 6.4)
  add(place(jawAt, pitch + gape, loft(rows([[3.9, .3, -1.35, 1.6], [5.2, .15, -1.72, 1.35], [6.6, -.18, -1.62 - .8*firm, 1.02 + .4*firm], [7.5, -.3, -1.78 - firm, .84 + .5*firm], [8.25 + .3*firm, -.42, -1.55 - firm, .66 + .5*firm]], z => z).map(([z, t, u, w]) => [chin(z) - hz, hung(z, t) + shy, hung(z, u) + shy, w]), { power: 2.2, soft: .7*H })), .5*soft, .19*soft**.8, { region: 'jaw', bone: 'Jaw' })
  // The floor of the mouth lies between the lower lips, and the tongue in it.
  add(place(jawAt, pitch + gape, loft([[4.9, 1, -.25, .5], [6.2, .8, -.72, .64], [7.1, .6, -.78, .56], [7.75, .5, -.6, .34]].map(([z, t, u, w]) => [chin(z) - hz, hung(z, t) + shy, hung(z, u) + shy, w*W]), { power: 2.4, soft: .3*H })), .14*soft, .17, { region: 'gum', bone: 'Jaw', cut: true, floor: true })
  const small = h.nose ?? 1
  // Nose: a small shield, wide at the top, with the split of the lip below it.
  on(loft(rows([[8.05, .38, -.24, .46], [8.45, .36, -.28, .54], [8.8, .24, -.24, .44]].map(([z, t, u, w]) => [z, t - fall, u - fall, w*small]), tip), { power: 2.3, egg: .6, soft: .3*H }), .14, .085, { region: 'nose', shield: true })
  on(cone([.25*W*small, lowered(.0), tip(8.9)], [.56*W*small, lowered(.02), tip(8.5)], .08*H, .035*H), .05, .07, { region: 'nose', cut: true, hole: true })
  on(cone([0, lowered(-.3), tip(9)], [0, lowered(-1.5), tip(8.8)], .07*H, .09*H), .22, .12, { region: 'nose', cut: true })
  // Ears: wide shells on the corners of the skull. They open forward and outward, and the outer edge starts lower than the inner one.
  const E = ear.length*H, F = ear.width*H, A = ear.apart*W, L = ear.out ?? .1, root = 2.05, lean = .3 + L, u = [-1, .3 + L, .5]
  // A coarse skin would break through a short, wide ear of the usual thickness, so `firm` makes that one thicker.
  const row = (x, up, z, half, thick, cup) => ({ at: [x*A + up*E*lean, y(root) + up*E, zc(z)], across: u, half: half*F, thick, cup })
  const shell = shellOf([row(2.4, -.8, 3.1, 1.62, 2, .7), row(2.45, .8, 3, 1.66, 1.25, 1), row(2.45, 2.3, 2.95, 1.25, 1, 1.05), row(2.42, 3.6, 2.95, .74 + .35*(ear.round ?? 0), .85, .9), row(2.4, 4.7, 3, .06 + (ear.round ?? 0), .5, .4)], .19*(thicker > 1 ? thicker*(ear.firm ?? 1) : b.young ? 1.5 : 1)*H, .62)
  on(shell, .5, thicker > 1 ? .095 : .085, { region: 'ear', bone: (x, py, z) => {
    const v = py - o[1], w = z - o[2], up = (Math.cos(pitch)*v - Math.sin(pitch)*w - y(root))/E, a = ease(up, .1, 1.1), e = ease(up, 1.6, 3.2)
    return [['Head', 1 - a], ['Ear', a*(1 - e)], ['EarTip', a*e]]
  } })
  // The small double fold at the foot of the outer edge, too small to see from further away.
  const rim = (up, across, behind) => shell.at((up + .8)/1.6, across, behind*H)
  if (thicker === 1) on(cone(rim(-.5, -.9, -.3), rim(.9, -.97, -.12), .2*H, .1*H), .1, .085, { region: 'ear', bone: parts.at(-1).bone })
  // Loose skin hangs from the belly to the knee.
  const [kx, ky, kz] = b.hind.stifle, belly = b.trunk[3]
  add(cone([kx*.72, ky + 2.2*T, kz - .4*T], [belly[3]*.42, belly[2] + 1.5*T, belly[0] + 3.4*T], 1.5*T, 1.3*T), 4.2, .85, { region: 'trunk', bone: (x, py, z) => { const t = ease(z, kz - T, belly[0] + 2*T); return [['Hips', .6*(1 - t)], ['Thigh', .4*(1 - t)], ['Loin', t]] } })
  // In the longest coat the dense wool hides the neck and the chest. It is a body of its own below the hairs.
  if (b.fluff) {
    const nape = parts.find(p => p.region === 'neck').bone, f = b.fluff, [ez, et] = b.trunk.at(-1)
    add(place(o, pitch, ball([0, y(-1.9), zc(-.2)], [W*4.5*f, 4.3*H, 3.4*H])), 2.6*soft, .85, { region: 'neck', bone: nape })
    add(place(o, pitch, ball([2.75*W, y(-1.5), zc(2)], [1.75*W, 2.3*H, 1.9*H])), 1.6*soft, .4, { region: 'head', bone: 'Head' })
    add(ball([0, et - 1.6*T, ez + .6*T], [6.6*T*f, 8*T, 6.4*T]), 4, .9, { region: 'trunk', bone: 'Chest' })
    // The coat fills the hollow of the back.
    const [low, high] = [b.trunk[2], b.trunk.at(-3)], r = 4.2*T
    add(cone([0, low[1] - r + .5*T, low[0]], [0, high[1] - r + 1.2*T, high[0]], r, r, { mid: .8*T }), 4, .9, { region: 'trunk', bone: parts.find(p => p.region === 'trunk').bone })
    // The bib below the chin runs down over the chest.
    if (!b.young) {
      add(place(o, pitch, ball([0, y(-5.9), zc(1.1)], [W*3.5*f, 3.3*H, 3.4*H])), .3*soft, .6, { region: 'neck', bone: nape })
      add(ball([0, et - 3*T, ez + 2.2*T], [5.4*T*f, 7*T, 6*T]), 2.5, .8, { region: 'trunk', bone: 'Chest' })
    }
  }
  const earAt = up => placed(o, pitch, [2.45*A + up*E*lean, y(root) + up*E, zc(3)]), total = open[0] + open[1] + .14
  return { parts, frame: { o, pitch, eye, R, yaw, jaw: jawAt, open: gape, shut: gape*(b.young ? 1.8 : h.shut ?? 1.3), eyeAt: placed(o, pitch, eye), ear: earAt(.3), earTip: earAt(2.3), lids: [.67*total, .33*total], claws, zz, jawLocal: hinge, whisker: tip(7.9), whiskerDrop: y(fall), tear, nose: [lowered(.1), tip(8.5)], pad: [.78*W, lowered(-1.4), tip(7.75 - tuck)], mouth: { upper: lowered(-1.32), lower: lowered(-1.36) + shy, tongue: lowered(-1.52) + shy, wide: .98, zz: z => tip(z*.465 - tuck*ease(z*.465, 5, 7)) }, on: p => placed(o, pitch, p),
    eyes: { open, tilt }, socket, shell: place(o, pitch, (x, y, z) => shell.where(x, y, z)), size: { S: .62*H, W: .62*W, N: .5*W, D: .9*H, E }, neck: collar } }
}
