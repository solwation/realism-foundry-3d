import { bump, clamp, ease, noise } from './fur.js'

// Colours of the cats' coats. Stripes and points are worked out at every vertex and hair, so no coat needs a picture.
const dark = { nose: 0x2a2120, eye: 0x9c9a3c, claw: 0xb9aa9c, rim: 0x1d1615, pinna: 0xb58a7e }
const pink = { nose: 0xa87c74, eye: 0xa9a648, claw: 0xd9cabf, rim: 0x8a5a52, pinna: 0xc99c8f }
const brick = { nose: 0x805449, eye: 0x8e8a4c, claw: 0xb9aa9c, rim: 0x2c201c, pinna: 0xa68678 }
const brown = [['under', 0xb39a78, .75], ['bridge', 0x94664a, .6], ['stripes', 0x241d18, .9], ['cheeks', 0xbca98a, .5], ['lips', 0xe6dccb, .9], ['freckles', 0x2a211b, .6]]
const white = ['belly', 'chest', 'socks', 'muzzle', 'blaze'].map(name => [name, 0xf1ede5])
/** Each coat is a ground colour with layers on top. `eye` is the eye colour that usually goes with it. */
export const coats = {
  'brown-tabby': { ...brick, ticked: 1, base: 0x8d7a61, layers: brown },
  'brown-tabby-and-white': { ...brick, ticked: .8, base: 0x7b6852, layers: [...brown, ...white] },
  'silver-tabby': { ...brick, ticked: 1, eye: 0x7f9a52, base: 0xb0aea9, layers: [['under', 0xcfccc5, .8], ['stripes', 0x1f1e1f, .92], ['cheeks', 0xdedbd4, .7], ['lips', 0xeeebe4, .9], ['freckles', 0x1f1e1f, .6]] },
  'red-tabby': { ...pink, eye: 0xb98a2c, base: 0xb98353, layers: [['under', 0xdcae78, .8], ['stripes', 0x8d5029, .8], ['cheeks', 0xe6c79c, .7], ['lips', 0xf1e2cb, .9]] },
  'red-tabby-and-white': { ...pink, eye: 0xb98a2c, base: 0xb98353, layers: [['under', 0xdcae78, .8], ['stripes', 0x8d5029, .8], ...white] },
  black: { ...dark, eye: 0xc0982a, base: 0x141213, layers: [['belly', 0x1c1818, .6]] },
  // `wool` is the undercoat of a long coat, which shows between the dark hairs that lie over it.
  tuxedo: { ...pink, rim: 0x2a1f1d, eye: 0x94a33c, base: 0x1b1615, wool: 0x5a4438, layers: white },
  grey: { ...dark, nose: 0x4b474b, eye: 0x9aa348, base: 0x70757b, layers: [['belly', 0x868a8e, .6], ['stripes', 0x5d6268, .25]] },
  'grey-and-white': { ...pink, eye: 0xa7a041, base: 0x70757b, layers: [['stripes', 0x5d6268, .3], ...white] },
  blue: { ...dark, nose: 0x4b4b55, eye: 0xc47722, pinna: 0x8f7b7a, base: 0x70757d, tips: 1.5, tuft: [.26, .26, .28], layers: [['belly', 0x858a91, .5], ['cheeks', 0x888d94, .5], ['lips', 0x91959b, .5]] },
  white: { ...pink, eye: 0x6f9fc6, base: 0xefebe3, layers: [] },
  cream: { ...pink, eye: 0xbf7c27, base: 0xe2cba4, layers: [['back', 0xd3b385, .6], ['belly', 0xf1e6cf], ['chest', 0xefe2c8, .8], ['lips', 0xf3ead8]] },
  calico: { ...pink, eye: 0xb0902f, base: 0x1a1615, layers: [['patches', 0x9f6740], ...white, ['saddle', 0xf1ede5]] },
  tortoiseshell: { ...dark, eye: 0xb0902f, base: 0x1b1614, layers: [['mottled', 0x96603a, .85]] },
  sealpoint: { ...dark, nose: 0x1e1513, eye: 0x3f7fc2, base: 0xe3d3b8, pinna: 0x6d4a40, layers: [['back', 0xa88a69, .8], ['belly', 0xeee3cf], ['fading', 0x8a6a52, .8], ['mask', 0x65493a, .9], ['points', 0x2b1d17]], young: [['belly', 0xf1e8d8], ['mask', 0x8d7462, .35], ['points', 0x4a362c, .9]] },
  bluepoint: { ...dark, nose: 0x4a4a54, eye: 0x4a86c4, base: 0xe4e0d8, pinna: 0x8a7776, layers: [['back', 0xb6b6b8, .8], ['fading', 0xa3a5a8, .8], ['mask', 0x888c93, .9], ['points', 0x575c65]], young: [['mask', 0xa9acb1, .35], ['points', 0x737881, .9]] },
  bare: { ...pink, nose: 0xc07e77, eye: 0x6b9a9a, rim: 0xa8716a, pinna: 0xd98f82, base: 0xd3ac9b, layers: [['back', 0xc0978a, .5], ['pigment', 0x777a84, .72], ['ears', 0xcf9c8f, .8], ['socks', 0xd6a294, .6], ['muzzle', 0xd9a99c, .6]] }
}
export const eyeColours = { usual: 1, green: 0x7f9a3e, yellow: 0xc0a32e, amber: 0xc47722, copper: 0x9c5420, blue: 0x3f7fc2, hazel: 0x94803a }

const edge = (v, soft) => ease(v, -soft, soft)
/** One dark band for every step of t, `share` of it wide. */
const band = (t, share, soft = .16) => edge(Math.cos(2*Math.PI*t) - Math.cos(Math.PI*share), soft*2)
const body = p => p.trunk + p.arm + p.thigh - p.arm*p.trunk - p.thigh*p.trunk
/** An ordinary tabby: a dark line along the back, thin broken lines down the sides that fade on the flank, bold bars on
 * shoulder, thigh and legs, open rings round the chest, a ringed tail with a dark tip, and an M with fine lines on the brow.
 * Long hair draws the lines out, and a coarse skin cannot hold thin ones, so there they are broader and fewer. */
function stripes(p) {
  const [x, y, z] = p.at, side = Math.abs(x), long = p.long > 1.5 || p.broad, far = long ? 1.4 : 1, more = long ? .16 : 0, h = p.height
  const wave = .32*noise(x/6 + 2, y/6, z/6) + .08*p.n, flank = clamp(body(p)), limb = clamp(p.arm + p.thigh)
  const spine = Math.max(flank, p.neck)*ease(h, .84, .98)*(1 - ease(side + .35*p.n, .5, 1.5))*(.75 + .25*p.n)
  // Each line breaks into pieces, so that it reads as a row of dashes, and it is faintest in the middle of the side.
  const broken = ease(noise(x/3 + 7, y/2.4, z/1.9) + .25*p.fine, -.34, .12), strength = long ? .95 : .62 + .2*ease(h, .6, .9) + .38*limb
  const ribs = flank*band((z + (.16 + .22*limb)*(y - 20))/2.3/far + wave/far, .42 + more - .1*ease(1 - h, .2, .9), .13)*ease(h + .05*p.n, .12, .38)*(.12 + .88*broken)*strength
  const rings = p.leg*band(y/1.9/far + .8*wave + .05*z, .44 + more, .12)*ease(p.knee, .1, .32)*(1 - .85*p.inside)*(.35 + .65*broken)
  const tail = p.tail*Math.max(.8*band(p.tailAt*7.5/far + .3*wave, .45 + .5*more, .14), ease(p.tailAt, .84, .92), .8*ease(p.up, .2, .8))
  const collar = p.neck*(1 - p.trunk*.6)*band((p.hz + .55*p.hy)/3/far + .8*wave/far, .34 + more, .1)*ease(p.hy, -3, -1)*ease(side + .4*p.n, .8, 1.8)
  const X = side/p.face, Y = p.hy/p.face, Z = p.hz/p.face, slight = p.young ? p.long > 1.5 ? .85 : .6 : 1, line = (d, r) => 1 - ease(Math.abs(d), .5*r*slight, 1.3*r*slight), n = .1*p.n + .04*p.fine
  // A line from (x0, y0) to (x1, y1) as seen from the front.
  const drawn = (x0, y0, x1, y1, r) => { const dx = x1 - x0, dy = y1 - y0, t = clamp(((X - x0)*dx + (Y - y0)*dy)/(dx*dx + dy*dy)); return line(Math.hypot(X - x0 - t*dx, Y - y0 - t*dy) + n, r) }
  // Long hair blurs the fine lines, so there fewer and darker ones run straight from the brow over the crown.
  // Above each eye stands a leg of the M. Between them two pairs of fine lines run up from the brow and back over the crown.
  // On the small brow of a kitten they are one pair of lines that stand further apart, so that they do not run together.
  const back = ease(5.9 - Z, .2, 1.3), mark = p.young ? Math.max(drawn(1.75, 1.7, 1.5, 3.4, .42), drawn(.62, 1.3, .7, 3.6, .42)) : p.long > 2 ? Math.max(drawn(1.95, 1.7, 1.75, 3.2, .17), drawn(1.3, 1.5, 1.2, 3.2, .17), drawn(.72, 1.35, .74, 3.2, .15), drawn(.2, 1.7, .22, 3.2, .13)) : Math.max(drawn(1.7, 1.75, 1.4, 2.75, .25), drawn(1.4, 2.75, .8, 2.1, .22), drawn(.28, 1.6, .32, 3.1, .2), drawn(.8, 1.35, .95, 3.1, .24))
  const crown = p.young ? back*Math.max(line(X - .7 + n, .42), .85*line(X - 1.5 + n, .42))*ease(Y, 2.2, 2.7) : p.long > 2 ? back*Math.max(line(X - .22 + n, .15), line(X - .74 + n, .17), line(X - 1.25 + n, .19), line(X - 1.8 + n, .19))*ease(Y, 2.9, 3.2) : back*Math.max(line(X - .32 + n, .22), line(X - .97 + n, .25), .85*line(X - 1.65 + n, .22))*ease(Y, 2.2, 2.7)
  const brow = p.head*Math.max(mark*ease(Z, 2.5, 3.6), crown)*(1 - ease(X, 2.3, 2.8))*ease(Z, .2, 1.4)*(.75 + .25*ease(noise(x*1.4, y*1.4, z*1.4 + 3), -.3, .1))
  // Two lines from the corner of the eye across the cheek, and a short dark one from the inner corner down beside the nose.
  const cheek = p.head*Math.max(ease(X, 2.1, 2.5)*(1 - ease(Z, 5.3, 5.9))*Math.max(line(Y - .62 + .14*(5.4 - Z) + n, .27), line(Y + .75 - .02*(5.4 - Z) + n, .25), .8*line(Y + 1.75 + n, .22)*ease(4 - Z, 0, 1)), .55*drawn(.78, .55, .6, -.15, .12)*ease(Z, 5.8, 6.6))
  return Math.max(spine, ribs, rings, tail, collar, brow, cheek, .55*p.ear)
}
/** The dark of a Siamese: ears, tail and legs, a stripe down the bridge, a ring round each eye, and the whole muzzle. */
function points(p) {
  const X = Math.abs(p.at[0])/p.face, Y = p.hy/p.face, Z = p.hz/p.face, n = .1*p.n + .05*p.fine
  const bridge = (1 - ease(X + n, .4, 1))*(1 - ease(Y + n, 1.3, 2.9))*ease(Y, -1.6, -.9)*ease(Z, 4.6, 5.6), ring = .85*(1 - ease(Math.hypot(X - 1.42, 1.15*(Y - .85), .55*(Z - 6)) + n, .85, 1.5)), muzzle = ease(Z + n + .35*Math.min(0, Y + .8) + (p.young ? .8 : 0), 6.1, 7.3)*(1 - ease(Y + n, .2, 1.3))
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
  // The edge of the upper lip, the chin, and a pale ring around the eyes.
  lips: p => Math.max(p.head*ease(p.hz/p.face, 5.6, 6.9)*(1 - ease(p.hy/p.face + .12*p.n + .05*p.fine, -1.5, -.75)), .45*p.head*p.socket*(1 - ease(p.hz/p.face, 6.9, 7.4))),
  // A warmer bridge of the nose.
  bridge: p => p.head*ease(p.hz/p.face, 5.9, 7)*(1 - ease(Math.abs(p.at[0])/p.face + .1*p.n, .4, .85))*(1 - ease(-p.hy/p.face, .5, 1)),
  // Dark spots in rows where the whiskers grow.
  freckles: p => { const X = Math.abs(p.at[0])/p.face, Y = p.hy/p.face, Z = p.hz/p.face; return p.head*ease(X, .95, 1.15)*ease(Z, 6.4, 6.9)*ease(-Y, 1.15, 1.35)*(1 - ease(-Y, 2, 2.2))*ease(Math.cos(2*Math.PI*(Y + 1.4)/.27), .1, .8)*ease(Math.cos(2*Math.PI*Z/.36), -.5, .5) },
  ears: p => p.ear,
  belly: p => p.trunk*(1 - ease(p.height + .1*p.n, .14, .3)) + p.inner*.9,
  chest: p => (p.trunk + p.neck + .6*p.arm)*ease(p.front + .09*p.n, .66, .86)*(1 - ease(Math.abs(p.at[0]) + .6*p.n, 2.6, 3.6)),
  socks: p => p.leg*(1 - ease(p.knee + .14*p.n, .3, .55)),
  muzzle: p => p.head*ease(p.hz/p.face + .25*p.n - .5*Math.max(0, p.hy/p.face), 5.1, 6)*(1 - ease(p.hy/p.face + .12*p.n, -.35, .35)),
  blaze: p => p.head*(1 - ease(Math.abs(p.at[0])/p.face + .15*p.n, .42 + .4*ease(-p.hy, -2.6*p.face, .4*p.face), .88 + .4*ease(-p.hy, -2.6*p.face, .4*p.face)))*ease(p.hz/p.face, 3.6, 5.2),
  patches: p => edge(noise(p.at[0]/6 + 3.3, p.at[1]/7 + 1.1, p.at[2]/7 + .4) + .25*p.n + .05, .1),
  // A few large soft patches over the back, the crown and one thigh.
  pigment: p => (p.trunk + p.neck + p.head*ease(p.up, .5, 1) + .8*p.thigh)*edge(noise(p.at[0]/6 + 3.4, p.at[1]/7, p.at[2]/8 + 1.3) + .05*p.n - .24, .05),
  mottled: p => edge(noise(p.at[0]/2.6 + 3, p.at[1]/2.6, p.at[2]/3.2) + .5*p.n - .05, .16),
  saddle: p => body(p)*edge(noise(p.at[0]/7 + 9, p.at[1]/7 + 4, p.at[2]/6) + .2*p.n - .12, .08)
}
