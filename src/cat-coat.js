import { bump, clamp, ease, noise } from './fur.js'

// Colours of the cats' coats. Stripes and points are worked out at every vertex and hair, so no coat needs a picture.
const dark = { nose: 0x2a2120, eye: 0x9c9a3c, claw: 0xb9aa9c, rim: 0x1d1615, pinna: 0xb58a7e }
const pink = { nose: 0xa87c74, eye: 0xa9a648, claw: 0xd9cabf, rim: 0x8a5a52, pinna: 0xc99c8f }
const brick = { nose: 0x805449, eye: 0x9d9042, claw: 0xb9aa9c, rim: 0x2c201c, pinna: 0xbd9081 }
const brown = [['under', 0xb59b77, .8], ['stripes', 0x2a211b, .86], ['cheeks', 0xcdbb9c, .7], ['lips', 0xe6dccb, .9], ['freckles', 0x2a211b, .6]]
const white = ['belly', 'chest', 'socks', 'muzzle', 'blaze'].map(name => [name, 0xf1ede5])
/** Each coat is a ground colour with layers on top. `eye` is the eye colour that usually goes with it. */
export const coats = {
  'brown-tabby': { ...brick, base: 0x7f6950, layers: brown },
  'brown-tabby-and-white': { ...brick, base: 0x7f6950, layers: [...brown, ...white] },
  'silver-tabby': { ...brick, eye: 0x7f9a52, base: 0xa3a19c, layers: [['under', 0xcfccc5, .8], ['stripes', 0x1f1e1f, .92], ['cheeks', 0xdedbd4, .7], ['lips', 0xeeebe4, .9], ['freckles', 0x1f1e1f, .6]] },
  'red-tabby': { ...pink, eye: 0xb98a2c, base: 0xb98353, layers: [['under', 0xdcae78, .8], ['stripes', 0x8d5029, .8], ['cheeks', 0xe6c79c, .7], ['lips', 0xf1e2cb, .9]] },
  'red-tabby-and-white': { ...pink, eye: 0xb98a2c, base: 0xb98353, layers: [['under', 0xdcae78, .8], ['stripes', 0x8d5029, .8], ...white] },
  black: { ...dark, eye: 0xc0982a, base: 0x141213, layers: [['belly', 0x1c1818, .6]] },
  tuxedo: { ...pink, rim: 0x2a1f1d, eye: 0x94a33c, base: 0x151314, layers: white },
  grey: { ...dark, nose: 0x4b474b, eye: 0x9aa348, base: 0x70757b, layers: [['belly', 0x868a8e, .6], ['stripes', 0x5d6268, .25]] },
  'grey-and-white': { ...pink, eye: 0xa7a041, base: 0x70757b, layers: [['stripes', 0x5d6268, .3], ...white] },
  blue: { ...dark, nose: 0x4b4b55, eye: 0xc47722, base: 0x74777d, layers: [['belly', 0x83868b, .5]] },
  white: { ...pink, eye: 0x6f9fc6, base: 0xefebe3, layers: [] },
  cream: { ...pink, eye: 0xbf7c27, base: 0xe2cba4, layers: [['back', 0xd3b385, .6], ['belly', 0xf1e6cf], ['chest', 0xefe2c8, .8], ['lips', 0xf3ead8]] },
  calico: { ...pink, eye: 0xb0902f, base: 0x1a1615, layers: [['patches', 0x9f6740], ...white, ['saddle', 0xf1ede5]] },
  tortoiseshell: { ...dark, eye: 0xb0902f, base: 0x1b1614, layers: [['mottled', 0x96603a, .85]] },
  sealpoint: { ...dark, nose: 0x1e1513, eye: 0x3f7fc2, base: 0xe3d3b8, pinna: 0x6d4a40, layers: [['back', 0xa88a69, .8], ['belly', 0xeee3cf], ['fading', 0x8a6a52, .8], ['mask', 0x65493a, .9], ['points', 0x2b1d17]], young: [['belly', 0xf1e8d8], ['mask', 0x8d7462, .35], ['points', 0x4a362c, .9]] },
  bluepoint: { ...dark, nose: 0x4a4a54, eye: 0x4a86c4, base: 0xe4e0d8, pinna: 0x8a7776, layers: [['back', 0xb6b6b8, .8], ['fading', 0xa3a5a8, .8], ['mask', 0x888c93, .9], ['points', 0x575c65]], young: [['mask', 0xa9acb1, .35], ['points', 0x737881, .9]] },
  bare: { ...pink, nose: 0xc07e77, eye: 0x6b9a9a, rim: 0xa8716a, pinna: 0xd39a90, base: 0xc7a596, layers: [['back', 0xa98b80, .7], ['ears', 0xc89a8e, .8], ['socks', 0xcfa194, .6], ['muzzle', 0xd2a89b, .6]] }
}
export const eyeColours = { usual: 1, green: 0x7f9a3e, yellow: 0xc0a32e, amber: 0xc47722, copper: 0x9c5420, blue: 0x3f7fc2, hazel: 0x94803a }

const edge = (v, soft) => ease(v, -soft, soft)
/** One dark band for every step of t, `share` of it wide. */
const band = (t, share, soft = .16) => edge(Math.cos(2*Math.PI*t) - Math.cos(Math.PI*share), soft*2)
const body = p => p.trunk + p.arm + p.thigh - p.arm*p.trunk - p.thigh*p.trunk
/** A mackerel tabby: a dark line along the back, ribs down the sides, rings on legs and tail, an M on the brow.
 * Long hair draws the lines out, so there they are broader and fewer. */
function stripes(p) {
  const [x, y, z] = p.at, wave = .2*noise(x/5, y/5, z/5) + .06*p.n, side = Math.abs(x), far = p.long > 1.5 ? 1.4 : 1, more = p.long > 1.5 ? .16 : 0
  const flank = clamp(body(p)), h = p.height
  const spine = Math.max(flank, p.neck)*ease(h, .88, .99)*(1 - ease(side + .25*p.n, .55, 1.1))
  const gaps = .5 + .5*ease(noise(x/3 + 7, y/3, z/2.2), -.4, -.15)
  const ribs = flank*band((z + .16*(y - 20))/2.7/far + wave/far, .44 + more - .14*ease(1 - h, .2, .9), .1)*ease(h + .05*p.n, .16, .4)*gaps
  const rings = p.leg*band(y/2.4/far + .6*wave, .4 + more, .1)*ease(p.knee, .12, .35)*(1 - .8*p.inside)*gaps
  const tail = p.tail*Math.max(band(p.tailAt*6.5/far + .3*wave, .45 + .5*more, .1), ease(p.tailAt, .86, .93), .75*ease(p.up, .2, .8))
  const collar = p.neck*(1 - p.trunk*.6)*band((p.hz + .4*p.hy)/2.5/far + wave/far, .38 + more, .1)*ease(p.hy, -4, -1)*ease(side + .4*p.n, 1.2, 2.2)
  const X = side/p.face, Y = p.hy/p.face, Z = p.hz/p.face, line = (d, r) => 1 - ease(Math.abs(d), .55*r, 1.25*r), n = .07*p.n
  // A line from (x0, y0) to (x1, y1) as seen from the front.
  const drawn = (x0, y0, x1, y1, r) => { const dx = x1 - x0, dy = y1 - y0, t = clamp(((X - x0)*dx + (Y - y0)*dy)/(dx*dx + dy*dy)); return line(Math.hypot(X - x0 - t*dx, Y - y0 - t*dy) + n, r) }
  // The M stands on the brow: a leg above each eye and a V down between them. From its tops, lines run back between the ears.
  const back = ease(5.9 - Z, .2, 1.3), mark = Math.max(drawn(1.3, 2.05, 1.12, 2.95, .17), drawn(1.12, 2.95, .16, 2.2, .16))
  const crown = back*Math.max(line(X - .34 + n, .2), line(X - .98 + n, .2), .8*line(X - 1.66 + n, .17))*ease(Y, 2.2, 2.7)
  const brow = p.head*Math.max(mark*ease(Z, 2.5, 3.6), crown)*(1 - ease(X, 2.3, 2.8))*ease(Z, .2, 1.4)
  // Two lines from the corner of the eye across the cheek, and a short dark one from the inner corner down beside the nose.
  const cheek = p.head*Math.max(ease(X, 2.2, 2.6)*(1 - ease(Z, 5.3, 5.9))*Math.max(line(Y - .62 + .14*(5.4 - Z) + n, .17), line(Y + .75 - .02*(5.4 - Z) + n, .18), .8*line(Y + 1.75 + n, .2)*ease(4 - Z, 0, 1)), .55*drawn(.78, .55, .6, -.15, .12)*ease(Z, 5.8, 6.6))
  return Math.max(spine, ribs, rings, tail, collar, brow, cheek, .55*p.ear)
}
/** The dark of a Siamese: ears, tail and legs, a stripe down the bridge, a ring round each eye, and the whole muzzle. */
function points(p) {
  const X = Math.abs(p.at[0])/p.face, Y = p.hy/p.face, Z = p.hz/p.face, n = .1*p.n + .05*p.fine
  const bridge = (1 - ease(X + n, .4, 1))*(1 - ease(Y + n, 1.3, 2.9))*ease(Y, -1.6, -.9)*ease(Z, 4.6, 5.6), ring = .85*(1 - ease(Math.hypot(X - 1.42, 1.15*(Y - .85), .55*(Z - 6)) + n, .85, 1.5)), muzzle = ease(Z + n + .35*Math.min(0, Y + .8), 6.1, 7.3)*(1 - ease(Y + n, .2, 1.3))
  // Fine dark lines run up from the bridge and fade out between the ears.
  const lines = .5*Math.max(1 - ease(Math.abs(X - .38 + .4*n), .08, .24), 1 - ease(Math.abs(X - .95 + .4*n), .06, .2))*ease(Y, 1.5, 2.2)*(1 - ease(Z, 5.6, 6))*ease(Z, 2, 4.4)
  return Math.max(p.ear, p.tail*ease(p.tailAt + .05*p.n, -.05, .18), p.leg*(1 - ease(p.knee + .1*p.n, .1, .95)), p.head*Math.max(bridge, ring, muzzle, lines))
}
/** How much of each layer lies at a place. `at` is in centimetres of an ordinary cat. */
export const masks = {
  stripes, points,
  // The brown that the points fade into: over the cheeks, and up the legs and the root of the tail.
  mask: p => p.head*(1 - ease(Math.hypot(p.at[0]/p.face/3.2, (p.hy/p.face - .1)/(p.hy > 0 ? 2.9 : 3.6), (p.hz/p.face - 7.4)/4.8) + .09*p.n + .04*p.fine, .78, 1.3)),
  fading: p => Math.max(p.leg*(1 - ease(p.knee + .12*p.n, .6, 1.7)), .7*p.thigh*(1 - ease(p.height + .12*p.n, 0, .6))*ease(-p.along - .05*p.n, -.3, -.08), p.tail*(1 - ease(p.tailAt, .1, .3))),
  under: p => Math.max(p.trunk*(1 - ease(p.height + .08*p.n, .1, .45)), p.inside*p.leg, p.throat, .6*p.inner),
  back: p => Math.max(p.trunk*ease(p.height + .08*p.n, .55, .95), .6*p.thigh, .8*p.tail),
  cheeks: p => p.head*ease(p.hz/p.face, 3.2, 5.6)*(1 - ease(p.hy/p.face + .1*p.n, .2, .9)),
  // Lips and chin, and a pale ring around the eyes.
  lips: p => Math.max(p.head*ease(p.hz/p.face, 6.6, 7.3)*(1 - ease(p.hy/p.face + .1*p.n, -.75, -.25)), .4*p.head*p.socket*(1 - ease(p.hz/p.face, 6.9, 7.4))),
  // Dark spots in rows where the whiskers grow.
  freckles: p => { const X = Math.abs(p.at[0])/p.face, Y = p.hy/p.face, Z = p.hz/p.face; return p.head*ease(X, .95, 1.15)*ease(Z, 6.4, 6.9)*ease(-Y, 1.15, 1.35)*(1 - ease(-Y, 2, 2.2))*ease(Math.cos(2*Math.PI*(Y + 1.4)/.27), .1, .8)*ease(Math.cos(2*Math.PI*Z/.36), -.5, .5) },
  ears: p => p.ear,
  belly: p => p.trunk*(1 - ease(p.height + .1*p.n, .14, .3)) + p.inner*.9,
  chest: p => (p.trunk + p.neck + .6*p.arm)*ease(p.front + .09*p.n, .66, .86)*(1 - ease(Math.abs(p.at[0]) + .6*p.n, 2.6, 3.6)),
  socks: p => p.leg*(1 - ease(p.knee + .14*p.n, .3, .55)),
  muzzle: p => p.head*ease(p.hz/p.face + .25*p.n - .5*Math.max(0, p.hy/p.face), 5.1, 6)*(1 - ease(p.hy/p.face + .12*p.n, -.35, .35)),
  blaze: p => p.head*(1 - ease(Math.abs(p.at[0])/p.face + .15*p.n, .42 + .4*ease(-p.hy, -2.6*p.face, .4*p.face), .88 + .4*ease(-p.hy, -2.6*p.face, .4*p.face)))*ease(p.hz/p.face, 3.6, 5.2),
  patches: p => edge(noise(p.at[0]/6 + 3.3, p.at[1]/7 + 1.1, p.at[2]/7 + .4) + .25*p.n + .05, .1),
  mottled: p => edge(noise(p.at[0]/2.6 + 3, p.at[1]/2.6, p.at[2]/3.2) + .5*p.n - .05, .16),
  saddle: p => body(p)*edge(noise(p.at[0]/7 + 9, p.at[1]/7 + 4, p.at[2]/6) + .2*p.n - .12, .08)
}
