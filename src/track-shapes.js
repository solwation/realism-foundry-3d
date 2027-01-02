// What feet, tyres and other things press into the ground: their outlines in metres, and how each part of them bears.
// Plain numbers. +v is forward and +u is to the right, for a right foot. A left one is its mirror image.

const { PI, abs, atan2, cos, floor, hypot, max, min, round, sin } = Math
const fract = v => v - floor(v), clamp = (v, a = 0, b = 1) => min(b, max(a, v))
const smooth = (a, b, v) => { const t = clamp((v - a)/(b - a)); return t*t*(3 - 2*t) }
/** A bar of `share` in every period, with soft sides. */
const bar = (v, share, soft = .12) => { const f = fract(v); return smooth(0, soft, f)*(1 - smooth(share, share + soft, f)) }
const tri = v => abs(fract(v) - .5)*2

// Signed distances, positive inside.
const ellipse = (u, v, [cu, cv, ru, rv, turn = 0]) => {
  const c = cos(turn), s = sin(turn), x = (u - cu)*c + (v - cv)*s, y = (v - cv)*c - (u - cu)*s, a = hypot(x/ru, y/rv), b = hypot(x/(ru*ru), y/(rv*rv))
  return b < 1e-9 ? min(ru, rv) : a*(1 - a)/b
}
const capsule = (u, v, [au, av, bu, bv, ra, rb = ra]) => {
  const du = bu - au, dv = bv - av, t = clamp(((u - au)*du + (v - av)*dv)/(du*du + dv*dv || 1))
  return ra + (rb - ra)*t - hypot(u - au - t*du, v - av - t*dv)
}
/** The union of shapes, with a fillet of about `k` where they meet. */
const joined = (k, ...list) => list.reduce((a, b) => { const h = max(k - abs(a - b), 0)/k; return max(a, b) + h*h*k/4 })

/** A closed smooth outline through points: how far inside it a point is, and how far round it the nearest edge lies. */
function outline(points, scale) {
  const n = points.length, ring = []
  for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(q => points[(i + q + n) % n]), t = k/5
    ring.push([0, 1].map(q => scale*.5*(2*b[q] + (c[q] - a[q])*t + (2*a[q] - 5*b[q] + 4*c[q] - d[q])*t*t + (3*b[q] - a[q] - 3*c[q] + d[q])*t*t*t)))
  }
  const along = [0]
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; along.push(along[i] + hypot(b[0] - a[0], b[1] - a[1])) }
  return (u, v) => {
    let inside = false, near = Infinity, where = 0
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [au, av] = ring[j], [bu, bv] = ring[i], du = bu - au, dv = bv - av, t = clamp(((u - au)*du + (v - av)*dv)/(du*du + dv*dv || 1)), d = hypot(u - au - t*du, v - av - t*dv)
      if (d < near) { near = d; where = (i ? along[j] : along[ring.length - 1]) + t*hypot(du, dv) }
      if (av > v !== bv > v && u < (bu - au)*(v - av)/(bv - av) + au) inside = !inside
    }
    return [inside ? near : -near, where]
  }
}

// The sole of a right shoe, in its own lengths, from the heel. The inside of the foot is at -u.
const sole = [[0, 0], [.06, .01], [.101, .05], [.116, .12], [.114, .21], [.11, .33], [.122, .45], [.147, .57], [.161, .67], [.155, .78], [.126, .885], [.076, .96], [.01, .998], [-.05, .988], [-.103, .935], [-.143, .85], [-.16, .75], [-.153, .645], [-.121, .53], [-.088, .42], [-.08, .32], [-.092, .21], [-.103, .12], [-.093, .05], [-.055, .01]]

/** Each tread tells how the sole bears at a point: 1 is rubber on the ground and 0 is a groove. `lug` is the groove's depth. */
const soles = {
  trainer: { lug: .0035, at: (u, v, L, edge) => {
    const arch = smooth(.35, .39, v/L)*(1 - smooth(.47, .51, v/L))*smooth(.015, -.01, u), groove = 1 - bar((u - .002)/.05 + .5, .1, .03)*smooth(.5, .54, v/L)
    return max(bar((v + .011*tri(u/.026))/.0125, .6), 1 - smooth(.003, .005, edge))*groove*(1 - arch)
  } },
  boot: { lug: .0075, at: (u, v, L, edge, where) => {
    const waist = smooth(.34, .37, v/L)*(1 - smooth(.45, .48, v/L))
    if (edge < .0235) return bar(where/.0205, .66, .1)*(1 - smooth(.0195, .0225, edge))*(1 - .8*waist)
    const row = floor(v/.021), p = bar(v/.021, .62, .1), q = bar(u/.027 + (row % 2 ? .5 : 0) + .1, .66, .1)
    return p*q*(1 - .8*waist)
  } },
  sneaker: { lug: .0022, at: (u, v, L, edge) => max(1 - smooth(.006, .0075, edge), edge > .0095 ? bar((u + v)/.0125, .68, .14)*bar((u - v)/.0125, .68, .14) : 0) },
  dress: { lug: .016, at: (u, v, L) => max(1 - smooth(.238, .245, v/L), smooth(.4, .5, v/L)) }
}
export const treads = Object.keys(soles)
/** Lengths of a shoe's sole and of a bare foot, from a European size. */
export const shoeLength = eu => eu/150 + .005
export const footLength = eu => eu/150 - .015

const mm = .001
const pads = (pad, toes, claws = [], k = 3) => (u, v) => [max(joined(k, ...pad.map(t => ellipse(u, v, t))), ...toes.map(t => ellipse(u, v, t)), ...claws.map(t => capsule(u, v, t))), 1]
/** A drawing made smaller, `k` times. */
const smaller = (k, draw) => (u, v) => { const [edge, bears] = draw(u*k, v*k); return [edge/k, bears] }
/** Webbed or bare bird toes that spread from one point. Each is [angle, length, width]. */
const birdToes = (toes, back, web) => (u, v) => {
  let edge = -99, bears = 1
  for (const [angle, length, wide] of [...toes, ...back]) edge = max(edge, capsule(u, v, [0, 0, length*sin(angle), length*cos(angle), wide, wide*.62]))
  if (web) {
    const a = atan2(u, v), r = hypot(u, v), [l, , h] = toes
    if (a > l[0] && a < h[0]) { const q = (a - l[0])/(h[0] - l[0])*2, hollow = 1 - .2*sin(PI*fract(q)), skin = min(l[1]*hollow - r, 14); if (skin > edge) { edge = skin; bears = .45 } }
  }
  return [edge, bears]
}

// `length` is the usual one and the drawing's own, in metres. `press` is how hard it presses, 0–1. `hind` names the print of
// the hind foot where it is another one. `mirrored` is for feet that are the same on both sides.
const drawn = {
  bareFoot: { length: .25, press: .92, lug: .006, limits: [.1, .33], at: (u, v) => {
    const heel = ellipse(u, v, [1, 33, 27, 33]), ball = ellipse(u, v, [0, 176, 46, 27, -.16]), side = capsule(u, v, [7, 40, 24, 165, 21, 22])
    const toes = [[-26, 226, 13.5, 17], [-5, 235, 8.5, 11], [10, 229, 7.8, 10], [23, 219, 7.2, 9], [35, 206, 6.6, 8.5]].map(t => ellipse(u, v, t)), body = joined(26, heel, ball, side), edge = max(body, ...toes)
    return [edge, edge === body ? clamp(.35 + .65*max(smooth(-4, 14, heel), smooth(-4, 14, ball))) : 1]
  } },
  cat: { length: .034, press: .3, lug: .001, limits: [.022, .05], at: pads([[0, 8, 9, 6.5], [-6.5, 5, 4.6, 4.4], [6.5, 5, 4.6, 4.4], [0, 5, 4.5, 4.2]], [[-12, 18.5, 4, 5.8, .32], [-4.8, 26, 4, 6.2, .08], [4.6, 26.6, 4, 6.2, -.08], [12, 19.4, 4, 5.8, -.32]]) },
  dog: { length: .075, press: .55, lug: .002, limits: [.035, .13], at: pads([[0, 20, 15, 10.5], [-11, 13, 8, 8], [11, 13, 8, 8]], [[-21, 37, 7, 11, .28], [-8, 53, 7, 11.5, .06], [8, 53, 7, 11.5, -.06], [21, 37, 7, 11, -.28]], [[-8.5, 66, -8.8, 73.5, 1.7, 1], [8.5, 66, 8.8, 73.5, 1.7, 1], [-24, 50, -25.5, 56, 1.6, 1], [24, 50, 25.5, 56, 1.6, 1]]) },
  hedgehog: { length: .025, press: .38, lug: .001, limits: [.018, .045], hind: 'hedgehogHind', at: smaller(.03/.025, pads([[0, 7, 6.5, 5], [-4, 10, 4, 3.6], [4.5, 10, 4, 3.6]], [[-12, 11, 2.3, 4, .95], [-7.5, 18, 2.2, 4.2, .4], [0, 20.5, 2.2, 4.4], [7, 18.5, 2.2, 4.2, -.38], [12.5, 11.5, 2.2, 4, -.95]], [[-15.5, 14, -17.5, 16, .9, .5], [-9.5, 23, -10.8, 27, .9, .5], [0, 26, 0, 30, .9, .5], [9, 23.5, 10.4, 27.5, .9, .5], [16, 14.5, 18, 16.5, .9, .5]])) },
  hedgehogHind: { length: .034, press: .38, lug: .001, limits: [.024, .06], at: smaller(.04/.034, pads([[0, 7, 5, 7], [-1.5, 17, 7, 5], [3.5, 16, 4.5, 4.5]], [[-9.5, 20, 2.2, 4, .6], [-5.5, 27, 2.2, 4.6, .2], [.2, 29, 2.2, 4.8], [5.6, 27, 2.2, 4.6, -.25], [10.5, 20.5, 2.2, 4, -.7]], [[-12, 24, -13.6, 27, .9, .5], [-6.6, 33, -7.4, 37, .9, .5], [.2, 35.5, .2, 40, .9, .5], [7, 33, 8, 37, .9, .5], [13.4, 24, 15.2, 27, .9, .5]])) },
  squirrel: { length: .032, press: .26, lug: .001, limits: [.02, .045], hind: 'squirrelHind', at: pads([[0, 5, 3.2, 3], [-3.6, 9, 2.8, 2.8], [3.6, 9, 2.8, 2.8], [0, 12, 2.8, 2.6]], [[-7.6, 16, 1.9, 4, .5], [-2.7, 20.5, 1.9, 4.6, .1], [2.7, 20.5, 1.9, 4.6, -.1], [7.6, 16, 1.9, 4, -.5]], [[-10.6, 21, -12.2, 24.5, .8, .4], [-3.3, 26.5, -3.8, 31.5, .8, .4], [3.3, 26.5, 3.8, 31.5, .8, .4], [10.6, 21, 12.2, 24.5, .8, .4]], 2) },
  squirrelHind: { length: .055, press: .26, lug: .001, limits: [.035, .075], at: pads([[0, 11, 4.6, 11], [-4.5, 24, 3.6, 4], [4.5, 24, 3.6, 4], [0, 27, 4, 3.6]], [[-10.5, 30, 2, 5, .55], [-4.8, 38, 2, 6.2, .1], [0, 40, 2, 6.6], [4.8, 38, 2, 6.2, -.1], [10.5, 30, 2, 5, -.55]], [[-13.6, 36, -15.6, 40, .8, .4], [-5.6, 46, -6.2, 51, .8, .4], [0, 48.5, 0, 55, .8, .4], [5.6, 46, 6.2, 51, .8, .4], [13.6, 36, 15.6, 40, .8, .4]], 2) },
  duck: { length: .062, press: .45, lug: .003, limits: [.04, .1], at: (u, v) => birdToes([[-.68, 49, 3.3], [-.03, 52, 3.3], [.62, 50, 3.3]], [[PI - .5, 9, 1.8]], true)(u, v - 8) },
  bird: { length: .05, press: .22, lug: .001, limits: [.02, .1], at: (u, v) => birdToes([[-.5, 27, 1.7], [-.02, 32, 1.7], [.5, 27, 1.7]], [[PI, 16, 1.6]], false)(u, v - 17.5) },
  pony: { length: .115, press: 1, lug: .009, limits: [.06, .16], at: (u, v) => {
    const hoof = min(ellipse(u, v, [0, 56, 53, 59]), 120 - v), notch = capsule(u, v, [0, -12, 0, 8, 13, 5]), edge = min(hoof, -notch + 1.5), frog = capsule(u, v, [0, 8, 0, 62, 15, 2.5]), cleft = capsule(u, v, [0, 2, 0, 34, 3.4, 1])
    return [edge, max(1 - smooth(9, 13, edge), smooth(-1.5, 1.5, frog)*.8*(1 - smooth(-1, 1, cleft)), .12)]
  } }
}
/** A hollow round or long thing that lies down: it bears most in its middle. */
const lain = (edge, soft) => [edge, clamp(1 - (1 - clamp(edge/soft))**2)]
Object.assign(drawn, {
  ball: { length: .22, press: .5, bowl: true, limits: [.04, .8], mirrored: true, at: (u, v) => lain(110 - hypot(u, v - 110), 110) },
  lying: { length: 1.72, press: .42, bowl: true, limits: [.4, 2.1], mirrored: true, at: (u, v) => lain(joined(70, ellipse(u, v, [0, 1610, 82, 108]), capsule(u, v, [0, 1210, 0, 1330, 190, 165]), capsule(u, v, [0, 900, 0, 1200, 165, 175]), ellipse(u, v, [0, 880, 180, 130]),
    capsule(u, v, [-95, 840, -150, 430, 88, 62]), capsule(u, v, [95, 840, 170, 440, 88, 62]), capsule(u, v, [-150, 430, -175, 70, 58, 46]), capsule(u, v, [170, 440, 200, 80, 58, 46]), capsule(u, v, [-190, 1370, -390, 1130, 56, 44]), capsule(u, v, [-390, 1130, -470, 880, 42, 40]), capsule(u, v, [190, 1370, 420, 1180, 56, 44]), capsule(u, v, [420, 1180, 560, 960, 42, 40])), 130) },
  stand: { length: .034, press: 1, lug: .001, limits: [.01, .12], mirrored: true, at: (u, v) => [min(9 - abs(u), 17 - abs(v - 17)), 1] }
})

// Tyres. `at(u, s)` tells how the tread bears `s` metres along the track, and `round` how far its shoulders stand up.
const tyres = {
  bicycle: { width: .04, press: .95, lug: .0025, round: .007, limits: [.02, .07], at: (u, s) => max(1 - smooth(.0035, .005, abs(u)), bar((s + abs(u)*.9)/.0125, .6)*smooth(.006, .0075, abs(u))) },
  escooter: { width: .062, press: .95, lug: .003, round: .007, limits: [.04, .1], at: (u, s) => (1 - bar(u/.021 + .56 + .07*tri(s/.03)*2, .12, .05))*(1 - .9*bar(s/.03 + abs(u)*9, .13, .06)*smooth(.012, .014, abs(u))) },
  car: { width: .205, press: 1, lug: .008, round: .004, limits: [.12, .32], at: (u, s) => {
    const a = abs(u), rib = a < .016 ? 0 : a < .056 ? 1 : 2, edge = rib ? min(abs(a - .016), abs(a - .056)) : abs(a - .016), cut = bar(s/[.028, .034, .031][rib] + [0, .7, -.9][rib]*a/.05 + (u > 0 ? .5 : 0), .2, .08)
    return smooth(.003, .0045, edge)*(1 - cut)*(1 - .35*bar(s/.0068 + 12*a, .2, .2))
  } },
  drag: { width: .12, press: .6, lug: .004, round: .012, limits: [.01, 1.2], at: u => .7 + .3*bar(u/.019, .6, .3) }
}
export const wheels = Object.keys(tyres)
/** Everything that presses once where it stands. `shoe` takes a tread. */
export const feet = ['shoe', ...Object.keys(drawn)]
export const kindOf = by => tyres[by] ?? drawn[by] ?? (by === 'shoe' ? shoe : undefined)
const shoe = { length: shoeLength(42), press: .9, limits: [.1, .36] }

const made = new Map()
/**
 * The print of `by` as pictures of `edge`, metres inside its outline, and `bears`, 0–1. They are made once and kept.
 * `u0` and `v0` are the first sample's place from the middle of the print.
 */
export function print(by, length = kindOf(by).length, tread = 'trainer') {
  const key = by + '|' + round(length*1000) + (by === 'shoe' ? '|' + tread : '')
  const known = made.get(key)
  if (known) return known
  const own = kindOf(by), k = length/own.length, cell = own.bowl ? length/110 : max(.0005, min(.002, length/90)), margin = .012 + length*.06
  let at, wide
  if (by === 'shoe') { const ring = outline(sole, length), { at: bears } = soles[tread]; wide = .34*length; at = (u, v) => { const [edge, where] = ring(u, v); return [edge, edge > -.002 ? bears(u, v, length, edge, where) : 1] } }
  else { const scale = k*mm; wide = { lying: 1.2, ball: 1, stand: .6, dog: .85, cat: 1, bareFoot: .5, pony: .96 }[by]*length || 1.15*length; at = (u, v) => { const [edge, bears] = own.at(u/scale, v/scale); return [edge*scale, bears] } }
  const nu = 2*floor((wide/2 + margin)/cell) + 1, nv = floor((length + 2*margin)/cell) + 1, edge = new Float32Array(nu*nv), bears = new Float32Array(nu*nv), u0 = -(nu - 1)/2*cell, v0 = -length/2 - margin
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) [edge[j*nu + i], bears[j*nu + i]] = at(u0 + i*cell, v0 + length/2 + j*cell)
  const shape = { by, length, width: wide, cell, nu, nv, u0, v0, edge, bears, lug: by === 'shoe' ? soles[tread].lug : own.bowl ? 1 : own.lug*k, bowl: !!own.bowl, press: own.press }
  if (made.size > 160) made.delete(made.keys().next().value)
  made.set(key, shape)
  return shape
}
export const tyre = by => tyres[by]
export { clamp, smooth }
