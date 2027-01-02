import { bump, clamp, ease, mix, mixed, near, paintSteps, rgb, shingles, spineOn, Ink } from './bird-kit.js'
import { builds, eyeOf, islands, rowsOf } from './bird-shape.js'
import { noise } from './noise.js'
import { never } from './steps.js'

// The plumage of every bird, painted feather by feather. Only numbers in byte arrays. u and v are those of bird-shape.js.
const white = 0xf0eee8, black = 0x16171a
/**
 * Colours as sRGB. back, rump, side, belly and breast belong to the body, crown, face, throat and nape to the head. cover is the front of the
 * wing, edge the rim of each feather in it, flight the long feathers and lane their rim, under the wing from below. gloss is how much of the
 * colour sheen shines on dark feathers, and streak how dark the middle of each feather on the back is.
 */
const looks = {
  gull: { back: 0xa3adb5, rump: white, side: white, belly: white, breast: white, head: white, cover: 0xa3adb5, edge: 0xb4bdc4, flight: 0xa0aab2, lane: 0xc6cdd2, tip: black, under: 0xe6e8e8, tail: white, bill: 0xe2b43a, leg: 0xd9a39b, eye: 0xe9d68a, lid: 0xd98a2b, collar: 5.7 },
  commonGull: { back: 0x8f9ba6, rump: white, side: white, belly: white, breast: white, head: white, cover: 0x8f9ba6, edge: 0xa2adb7, flight: 0x8d99a4, lane: 0xbcc5cc, tip: black, under: 0xe3e6e7, tail: white, bill: 0xc9bd55, leg: 0xa9a85c, eye: 0x33251a, lid: 0x6b3a33, collar: 5.7 },
  crow: { back: 0x8d8c89, rump: 0x8d8c89, side: 0x97958f, belly: 0x99978f, breast: 0x97958f, head: black, cover: 0x191a1e, edge: 0x26282e, flight: 0x17181b, lane: 0x292b31, tip: black, under: 0x3c3d40, tail: 0x17181b, bill: 0x17181a, leg: 0x1b1c1e, eye: 0x2a1c13, sheen: 0x2f3c5c, gloss: .3 },
  jackdaw: { back: 0x25262a, rump: 0x2a2b2f, side: 0x36373b, belly: 0x3b3c40, breast: 0x34353a, head: 0x17181c, cover: 0x1e1f24, edge: 0x2c2e36, flight: 0x1a1b1f, lane: 0x2d2f36, tip: black, under: 0x45464a, tail: 0x1b1c20, bill: 0x1a1a1c, leg: 0x1e1e20, eye: 0xd6dde0, sheen: 0x38406a, gloss: .35 },
  magpie: { back: 0x131418, rump: 0x2c2d30, side: white, belly: white, breast: 0x131418, head: 0x121317, cover: 0x15202f, edge: 0x1f3350, flight: 0x152a44, lane: 0x28507c, tip: black, under: 0x35363a, tail: 0x10241f, bill: 0x141416, leg: 0x19191b, eye: 0x20140e, sheen: 0x1f6f86, gloss: .6 },
  sparrow: { back: 0x8b6340, rump: 0x85807a, side: 0xa9a197, belly: 0xbdb6aa, breast: 0xa49c93, head: 0x77726c, face: 0xb8b2a8, throat: 0x1d1a18, nape: 0x70401f, cover: 0x80522f, edge: 0xb08a62, flight: 0x53402f, lane: 0xa88257, tip: 0x3d3026, under: 0xa39b91, tail: 0x4c3d30, bill: 0x25211f, leg: 0xa2745e, eye: 0x24160d, streak: .85, bar: white },
  blueTit: { back: 0x7c8b58, rump: 0x84935f, side: 0xd8c763, belly: 0xddd07c, breast: 0xdcca5c, head: 0x4b78ab, face: 0xf2f1ea, throat: 0x1a2a4a, nape: 0x27406f, cover: 0x50739a, edge: 0x6e92b3, flight: 0x465f80, lane: 0x7ba0bb, tip: 0x2a3b52, under: 0xc9cdc6, tail: 0x3a6a9f, bill: 0x2a2b2e, leg: 0x56657a, eye: 0x21140d, bar: white },
  greatTit: { back: 0x737a3c, rump: 0x7d8b92, side: 0xcdb945, belly: 0xd3c262, breast: 0xd3bc3e, head: 0x14171f, face: 0xf3f2ec, throat: 0x14171f, nape: 0x14171f, cover: 0x5f7a91, edge: 0x7f97a8, flight: 0x47566a, lane: 0x8fa3b0, tip: 0x2c333d, under: 0xc4c9c8, tail: 0x45566b, bill: 0x1e1f21, leg: 0x56677d, eye: 0x1e130c, bar: white },
  robin: { back: 0x75694e, rump: 0x7c6d4d, side: 0xb3a27f, belly: 0xe2dccb, breast: 0xc8682c, head: 0x6f644b, face: 0xc8682c, throat: 0xc8682c, cover: 0x70634a, edge: 0x85775a, flight: 0x5f5340, lane: 0x8c7c5c, tip: 0x473f32, under: 0xb9ad94, tail: 0x66563b, bill: 0x2e2824, leg: 0x6b4a38, eye: 0x1a100a },
  blackbird: { back: 0x1a1918, rump: 0x1c1b1a, side: 0x1d1c1b, belly: 0x1f1e1d, breast: 0x1b1a19, head: 0x191817, cover: 0x1b1a19, edge: 0x24221f, flight: 0x1a1817, lane: 0x2b2826, tip: 0x161514, under: 0x3c3834, tail: 0x181716, bill: 0xe08f1e, leg: 0x4a382b, eye: 0x1b110b, lid: 0xe08f1e, sheen: 0x3b3a44, gloss: .15 },
  pigeon: { back: 0x8f99a5, rump: 0xe2e4e5, side: 0x85909d, belly: 0x8c97a3, breast: 0x707889, head: 0x555f70, cover: 0xa2acb6, edge: 0xadb6bf, flight: 0x8f99a4, lane: 0xa9b2bb, tip: 0x494f58, under: 0xd9dcde, tail: 0x7c8692, bill: 0x3a3a3d, leg: 0xb5524f, eye: 0xd9762a, sheen: 0x3f7a5a },
  woodPigeon: { back: 0x858c93, rump: 0x8d9aa8, side: 0xa79ba3, belly: 0xb9adb2, breast: 0xb08c97, head: 0x7f8c9c, cover: 0x8b939b, edge: 0x979fa6, flight: 0x6a7078, lane: 0x8d949a, tip: 0x3f4349, under: 0xa9b1b9, tail: 0x7d858d, bill: 0xe0a94a, leg: 0xb8635c, eye: 0xe3dd9c, sheen: 0x5f8f7c },
  bullfinch: { back: 0x7e838b, rump: white, side: 0xc75a44, belly: 0xc55e49, breast: 0xca563f, head: 0x7e838b, cap: 0x14151a, face: 0xca563f, throat: 0xca563f, nape: 0x7e838b, cover: 0x24262c, edge: 0x3a3e48, flight: 0x1d1f25, lane: 0x343a4a, tip: black, under: 0xb7b6b4, tail: 0x191b21, bill: 0x17181a, leg: 0x3a2c27, eye: 0x180f0a, bar: 0xc4c6c8, sheen: 0x3a4570, gloss: .25 },
  waxwing: { back: 0x8a7c72, rump: 0x8d8b8a, side: 0xa4978c, belly: 0xb0a59b, breast: 0xa69485, head: 0xb58a68, face: 0xc08b64, throat: 0x1a1817, nape: 0xa08672, cover: 0x80746b, edge: 0x8f8379, flight: 0x232327, lane: 0x3b3a3c, tip: black, under: 0xa59c95, tail: 0x5a5654, bill: 0x232122, leg: 0x1f1c1b, eye: 0x2a140d }
}
/** How hens and young birds differ. A bird that is not here looks the same. */
const others = {
  hen: {
    sparrow: { back: 0x86694a, rump: 0x857a6b, side: 0xaea08c, belly: 0xbfb4a2, breast: 0xa99c89, head: 0x7c6b56, face: 0xa3937c, throat: 0xb3a692, nape: 0x7c6b56, cover: 0x85684a, edge: 0xb99d77, bill: 0x8f7a5c, brow: 0xc9b894 },
    blackbird: { back: 0x4b3c2f, rump: 0x4e3f31, side: 0x554638, belly: 0x5d4f41, breast: 0x5f4b3b, head: 0x4a3c30, throat: 0x8a7660, cover: 0x4a3b2e, edge: 0x57483a, flight: 0x41342a, lane: 0x5c4c3d, under: 0x6b5642, tail: 0x3b2f27, bill: 0x6a5233, lid: 0x5b4a39, spot: 0x35281e, gloss: 0 },
    bullfinch: { back: 0x867a6f, head: 0x867a6f, nape: 0x867a6f, side: 0xa68f7f, belly: 0xab9787, breast: 0xa68c7b, face: 0xa68c7b }
  },
  young: {
    gull: { back: 0x8d7f6d, rump: 0xcfc6b6, side: 0xb5a996, belly: 0xbdb2a0, breast: 0xb9ad9b, head: 0xc9c0b0, cover: 0x86776a, edge: 0xd0c6b3, flight: 0x5b4f44, lane: 0x8a7c6b, tip: 0x2e2722, under: 0xa99d8b, tail: 0xcfc6b7, band: 0x3a3029, bill: 0x2f2926, leg: 0xb59a90, eye: 0x2a1c13, lid: 0x4b4038, spot: 0x6e5f50, streak: .8 },
    commonGull: { back: 0x94999c, head: 0xd6d1c7, breast: 0xd5cfc3, side: 0xdcd6cb, cover: 0x94836f, edge: 0xcfc5b2, flight: 0x5d5249, lane: 0x8f8272, tip: 0x2c2724, band: 0x2f2926, bill: 0xc09a8a, leg: 0xc0a196, lid: 0x4b4038, spot: 0x9a8f80 },
    blackbird: { back: 0x5c4431, rump: 0x5a4431, side: 0x7a624b, belly: 0x80694f, breast: 0x836648, head: 0x5f4833, throat: 0x9b7a55, cover: 0x574130, edge: 0x8a6541, flight: 0x43352a, lane: 0x604d3c, under: 0x7a5d43, tail: 0x3d3128, bill: 0x5a4630, lid: 0x5b4a39, spot: 0x3a2a1d, shaft: 0xb98d5b, gloss: 0 },
    robin: { back: 0x6f5f43, side: 0xa98f66, belly: 0xd9cfb8, breast: 0xa88554, head: 0x6c5b40, face: 0x9a7d52, throat: 0xb09468, cover: 0x6a5a40, edge: 0xa98a58, spot: 0x56452e, shaft: 0xc9a66b }
  }
}
export const plumages = ['usual', 'hen', 'young']
/** The species that have a hen or a young bird of their own. */
export const differ = { hen: Object.keys(others.hen), young: Object.keys(others.young) }

/** The plumages of a species. */
export const plumagesOf = species => plumages.filter(name => name === 'usual' || differ[name].includes(species))

/** What only one species has, drawn over the rest of its body. h goes from the nape (−2) to the bill (3) and v from the crown (0) to the chin (1).
 * x and y are measured from the eye, forward and down, in heights of the head, and m is how far down from the line through the eye and the bill. */
const marks = {
  // A gull in its first winter: brown streaks on the head and the neck, closest round the eye.
  gull: ({ ink, row, v, n, x, y, young }) => { if (young) ink.over(rgb(0x7d6d5b), ease(row, 5.5, 7)*(1 - ease(v, .6, .85))*(.16 + .5*ease(noise(row*3.2, v*34, 7) + .4*n, .1, .8) + .35*(1 - ease(Math.hypot(x, 1.3*y), .1, .26)))) },
  commonGull: ({ ink, row, v, n, x, y, young }) => { if (young) ink.over(rgb(0x85776a), ease(row, 5.5, 7)*(1 - ease(v, .55, .8))*(.1 + .45*ease(noise(row*3.2, v*34, 7) + .4*n, .2, .9) + .3*(1 - ease(Math.hypot(x, 1.3*y), .1, .26)))) },
  crow: ({ ink, P, row, v, n }) => { ink.over(P.head, ease(row + .5*n + 1.5*ease(v, .55, .95), 7.3, 8)); ink.shine(.3*ease(row, 7, 8)) },
  jackdaw: ({ ink, row, v, n, x, y }) => {
    // Grey from just behind the eye, over the ear and the nape, round a black cap, face and throat.
    const grey = near(row + .25*n, 7.1, 13, .5)*(1 - ease(x + .03*n, -.2, -.08))*ease(y + .35*x + .02*n, -.36, -.26)*(1 - ease(v + .02*n, .62, .8))
    ink.over(rgb(0x8b8f97), .85*grey); ink.over(rgb(0xa7abb2), .5*grey*bump(x + .32, .14)*ease(y, -.05, .2)); ink.dull(.8*grey)
  },
  magpie: ({ ink, P, row, v, n }) => { const pale = near(row + .15*n, 2.9, 5.9, .25)*ease(v + .03*n, .44, .5); ink.over(P.belly, pale); ink.dull(pale); ink.over(P.breast, 1 - ease(row + .15*n, 1.9, 2.3)) },
  sparrow: ({ ink, P, h, v, n, row, hen, x, y, m }) => {
    if (hen) { ink.over(P.brow, .8*near(h, -1.2, .9, .3)*bump(v - .29, .05)); ink.over(P.head, .7*near(h, -1.4, .9, .3)*bump(v - .42, .05)); return }
    // A grey cap, chestnut from the eye to the nape, pale cheeks and a black bib.
    ink.over(P.nape, .95*ease(v + .01*n, .13, .22)*(1 - ease(x + .03*n, -.06, .08))*ease(h, -3.2, -2.4)*near(y + .25*x + .02*n, -.3, .1 - .25*ease(-x, .3, .7), .04)); ink.over(rgb(black), .92*ease(x, -.02, .06)*bump(m, .075)); ink.over(rgb(white), .6*bump(Math.hypot(x + .17, y + .07), .035))
    ink.over(P.throat, ease(v + .02*n, .74, .8)*ease(x, -.12, .06)); ink.over(P.throat, .9*ease(v + .05*n + .05*noise(row*9, v*30, 4), .8, .86)*near(row + .3*n, 6.6, 12, .5))
  },
  blueTit: ({ ink, P, row, h, v, n, m }) => {
    // A blue cap with a white band round it, a dark line through the eye and a dark collar that meets a small bib.
    const w = rgb(white); ink.over(w, near(h, -2.1, 3, .2)*near(m + .01*n, -.25, 1.4, .03)*ease(row, 9.3, 9.8)); ink.over(w, .9*ease(h, 1.9, 2.3)*(1 - ease(v, .3, .4)))
    ink.over(P.throat, .95*near(h, -2.1, 2.8, .2)*bump(m, .05)); ink.over(P.throat, near(row + .1*n, 7.9, 9.3, .25)*ease(v, .2, .32)); ink.over(P.throat, ease(v + .02*n, .86, .9)*ease(row, 7.8, 8.2))
  },
  greatTit: ({ ink, P, row, h, v, n, x, y, m }) => {
    // All the head is black but for the cheek, which begins under the eye, and a pale spot on the nape. A narrow collar under the cheek leads to the band on the breast.
    ink.over(P.breast, ease(row, 6, 6.6)*ease(m, .1, .2)*ease(v, .42, .5)); ink.over(P.throat, ease(x + .05*n + .2*y, -.66, -.56)*ease(row, 6.9, 7.3)*(1 - ease(m + .03*n, .6, .68))); ink.over(rgb(white), near(x + .02*n, -.5 + .3*Math.abs(y - .2), .34, .035)*near(m + .015*n, .09 - .1*ease(-x, .1, .4), .44 - .5*Math.max(0, x) - .2*ease(-x, .15, .5), .03))
    ink.over(P.throat, Math.max(near(row, 2, 12, .4)*ease(v + .015*n, .9, .935), ease(v + .015*n, .78, .83)*(1 - ease(m + .03*n, .72, .84))*ease(row, 6.9, 7.3))); ink.over(rgb(white), .6*near(h, -3.8, -3, .3)*bump(v - .08, .07))
  },
  robin: ({ ink, P, v, row, n, young, x, y }) => {
    if (young) return
    // Orange from the breast over the cheek and the forehead, with a grey edge. The eye sits at its upper rim.
    const low = row < 8.6 ? ease(v + .02*n - .1*(1 - ease(row, 6, 8)), .44, .5) : Math.max(ease(y + .02*n, -.02, .05)*ease(x, -.42, -.3), ease(x + .5*Math.min(0, y + .1) + .02*n, .1, .18)), far = row < 8.6 ? v - .42 : y + .06
    ink.over(rgb(0x8c9093), .6*ease(row, 5.6, 7)*(1 - ease(x, .05, .2))*bump(far, .1)); ink.over(P.breast, near(row + .3*n, 5.7, 14.5, .5)*low)
  },
  blackbird: ({ ink, P, v, row, usual }) => { if (!usual) ink.over(P.throat, .75*ease(v, .78, .9)*near(row, 8, 13.4, .4)) },
  pigeon: ({ ink, P, row, v, n }) => { const on = near(row + .3*n, 6.6, 9.9, .5); ink.over(P.sheen, .55*on*ease(v, .15, .4)); ink.over(rgb(0x7a4f86), .6*near(row + .3*n, 6.2, 7.9, .5)*ease(v, .3, .6)); ink.shine(.45*on) },
  woodPigeon: ({ ink, P, row, v, n }) => { const on = near(row + .2*n, 7.4, 9.7, .4); ink.over(P.sheen, .5*on*ease(v, .15, .35)*(1 - ease(v, .6, .8))); ink.shine(.35*on); ink.over(rgb(white), .97*near(row + .12*n, 7.7, 8.7, .2)*near(v + .03*n, .33, .56, .05)) },
  bullfinch: ({ ink, P, row, v, n, x, y, m }) => {
    // The eye lies inside the black cap, whose edge runs from the chin under the eye to the nape.
    ink.over(P.face, ease(v, .6, .7)*ease(row, 8, 9)); ink.over(P.cap, Math.max((1 - ease(m + .01*n, .07, .12))*ease(x + .03*n + .4*y, -.72, -.6), ease(x + .02*n, .26, .34)*(1 - ease(m, .3, .4))))
    ink.over(rgb(white), .9*(1 - ease(row + .2*n, 1.9, 2.9))*ease(v, .6, .75))
  },
  waxwing: ({ ink, P, row, h, v, n, x, y, m }) => { ink.over(P.throat, .97*near(x, -.42, .7, .06)*bump(m + .01 + .1*Math.max(0, -x), .1*ease(x, -.6, -.1))); ink.over(P.throat, ease(v + .02*n, .8, .86)*ease(x, .02, .14)); ink.over(rgb(0x9c4a25), .9*(1 - ease(row, 1.1, 2))*ease(v, .6, .75)); ink.over(rgb(white), .5*ease(h, 1.1, 1.6)*bump(v - .6, .07)) }
}

class Plume extends Ink {
  /** A gloss that turns dark feathers into a mirror of their colour. */
  shine(k) { this.rough = mix(this.rough, .34, k); this.metal = Math.max(this.metal, .55*k) }
  dull(k) { this.rough = mix(this.rough, .84, k); this.metal *= 1 - k }
}

function painters(species, plumage, plain) {
  const look = { ...looks[species], ...others[plumage]?.[species], ...plain }, P = Object.fromEntries(Object.entries(look).map(([k, v]) => [k, v > 1 && Number.isInteger(v) ? rgb(v) : v])), b = builds[species], at = eyeOf(species), spine = spineOn(rowsOf(species)), { long, last } = spine, seat = spine.on(at.row, at.turn), root = spine.at(last), slope = (seat[1] - root.y)/(root.z - seat[2])
  for (const [k, from] of [['crown', 'head'], ['face', 'head'], ['throat', 'head'], ['nape', 'head']]) P[k] ??= P[from]
  const gloss = look.gloss ?? 0, collar = look.collar ?? 8.3, streak = look.streak ?? 0, sheen = P.sheen ?? P.cover, own = { hen: plumage === 'hen' && !!others.hen[species], young: plumage === 'young' && !!others.young[species] }; own.usual = !own.hen && !own.young
  const ink0 = ink => { if (!ink.shine) Object.setPrototypeOf(ink, Plume.prototype) }
  // Feathers are as long as a fifth of the body's height in the middle of the body, and small on the head.
  const size = row => b.deep*(row < 1.5 ? .17 : row < 6 ? .2 : mix(.19, .065, ease(row, 6, 10.2)))*(b.deep > 7 ? .8 : 1), tips = [-1], counts = []
  while (tips.at(-1) < long) tips.push(tips.at(-1) + size(spine.rowAt(clamp(tips.at(-1)/long)))*.8)
  for (const s of tips) { const row = spine.rowAt(clamp(s/long)), p = spine.at(row); counts.push(Math.max(2, Math.round(Math.PI*Math.sqrt((p.w**2 + ((p.up + p.down)/2)**2)/2)/size(row)))) }
  const skin = shingles(tips, i => counts[i]), lay = [-.06, .03, .08, .135, .2, .26, .44], folded = shingles(lay, i => [6, 7, 7, 7, 7, 6, 9][i]), coverts = shingles([-.2, 0, .9, 1.7, 2.4, 3.1, 3.7, 4.3, 4.9], i => 24 + 4*i)

  const body = (ink, u, v) => {
    ink0(ink)
    const row = u*last, p = spine.on(row, v), x = (p[2] - seat[2])/b.head[0], y = (seat[1] - p[1])/b.head[0], m = y - (x > 0 ? slope*x : .08*x), s = spine.share(row)*long, k = 11/Math.max(4, b.deep), f = skin(s, v), n = noise(s*.9*k, v*14, 3), fine = noise(s*6*k, v*70, 8), h = row - 11, head = ease(row + .15*n, collar, collar + 1), e = f.edge/f.long
    ink.set(P.side)
    ink.over(P.belly, ease(v + .04*n, .62, .84)); ink.over(P.breast, ease(row + .3*n, 4.9, 6.3)*ease(v, .3, .44))
    const upper = 1 - ease(v + .025*n, .36, .44); ink.over(P.back, upper)
    if (streak) ink.over(rgb(0x2f241b), streak*upper*(1 - head)*near(row, 2.4, 7.6, .4)*bump(f.across, .34)*ease(e, .05, .3))
    ink.over(P.rump, (1 - ease(row + .2*n, 1.8, 2.5))*(1 - ease(v, .55, .7)))
    if (P.spot) { const low = ease(v, .42, .6)*(1 - ease(row, 9, 10)*.6)*(own.young && species.endsWith('ull') ? .55 : .7); ink.over(P.spot, low*ease(row, 3.4, 5)*bump(e - .22, .2)*bump(f.across, .55)) }
    if (P.shaft) ink.over(P.shaft, .6*(1 - ease(v, .5, .7))*bump(f.across, .16)*ease(e, .05, .2))
    ink.feather(f, mix(mix(b.deep > 6 ? .42 : .3, b.deep > 6 ? .26 : .12, ease(v, .4, .55)), .06, head), .4*(1 - head))
    ink.over(P.nape, head*(1 - ease(v, .42, .52))); ink.over(P.crown, ease(h, -1.9, -1.1)*(1 - ease(v + .015*n, .33, .38))); ink.over(P.face, ease(row + .1*n, 9, 9.6)*ease(v + .015*n, .34, .39)); ink.over(P.throat, ease(row, 8.6, 9.6)*ease(v + .02*n, .74, .82))
    if (gloss) { ink.over(sheen, .5*gloss*ease(noise(s*.4*k, v*5, 9) + .3*n, -1.4, 1.4)); ink.shine(gloss) }
    marks[species]?.({ ink, P, row, h, v, n, x, y, m, ...own })
    // Small soft feathers on the head lie like hairs.
    ink.times(1 + .1*noise(s*3*k, v*80, 5)*(.55 + .45*head) + .05*fine); ink.h += (.5 + .5*head)*.16*noise(s*3*k, v*80, 6)
    // A ring of bare skin round the eye.
    if (P.lid) ink.over(P.lid, .9*near(Math.hypot(x, y)/(.5*at.size), .8, 1.2, .05))
  }
  const long1 = ink => { ink.set(P.flight) }
  const barAt = (u, v, at, wide) => bump(u + .1*(v - .5) - at, wide)
  const wing = (ink, u, v) => {
    ink0(ink)
    const n = noise(u*24, v*8, 2), f = folded(clamp(u + .1*(v - .5)), v), e = f.edge/f.long, rear = ease(u + .1*(v - .5), .41, .44)
    ink.set(P.cover); ink.over(mixed(P.cover, P.flight, .45), ease(u, .24, .28)); ink.over(P.edge, .8*(1 - ease(e, .06, .2)))
    if (streak) ink.over(rgb(0x2f241b), .6*streak*bump(f.across, .3)*ease(e, .2, .4)*ease(u, .1, .2))
    if (P.shaft) ink.over(P.shaft, .7*bump(f.across, .16)*(1 - ease(e, .1, .5)))
    ink.feather(f, .8)
    if (P.bar && species !== 'bullfinch') ink.over(P.bar, .9*barAt(u, v, .2, .017)*ease(v, .1, .3)*(species === 'blueTit' || species === 'greatTit' ? 0 : 1))
    if (rear > 0) {
      // Behind the coverts the long feathers lie almost along the wing: the innermost on top, then the secondaries, then the primaries to the tip.
      const hand = ease(u, .7, .78), lanes = mix(7, 9, hand), q = v*lanes + .9*(u - .4)*(v < .4 ? 2.2 : 1) + .2*Math.sin(u*9), j = Math.floor(q), r = q - j, inner = v < .42 ? 1 - ease(u - .12*(.42 - v), .7, .74) : 0
      const c = mixed(mixed(P.flight, P.cover, .5*inner), P.tip, .85*ease(u, .7, .84)), rim = bump(r - .06, .09)
      const keep = [...ink.c], high = ink.h; long1(ink); ink.c = mixed(keep, c, rear); ink.over(P.lane, rear*(.7*rim*(1 - .5*hand) + .15)*(1 - .6*ease(u, .7, .84))); ink.times(1 - rear*(.28*bump(r, .05) + .16*bump(r - .55, .04) + .03*Math.sin(u*420 + r*18))); ink.h = mix(high, .5 - .45*Math.abs(r - .4), rear); ink.rough = .7
    }
    if (P.bar) ink.over(P.bar, .95*barAt(u, v, .425, species === 'bullfinch' ? .035 : .02)*ease(v, .06, .2)*(species === 'sparrow' ? 0 : 1))
    if (gloss) { ink.over(sheen, .4*gloss); ink.shine(gloss) }
    if (species === 'magpie') { const on = near(u + .03*n, .03, .44, .03)*(1 - ease(v + .04*n, .36, .44)); ink.over(rgb(white), on); ink.dull(on); ink.over(P.lane, .6*rear*ease(v, .4, .55)*(1 - ease(u, .8, .9))); const end = ease(u, .76, .8)*ease(v, .45, .6)*(1 - ease(u, .95, .97)); ink.over(rgb(white), .5*end*bump((v*9) % 1 - .5, .2)) }
    if (species === 'gull' || species === 'commonGull') { const w = rgb(white), tip = ease(u, .72, .78); if (own.usual) { ink.over(w, .95*bump(u - .69 - .05*(.5 - v), .022)*(1 - ease(v, .6, .75))); ink.over(rgb(black), tip*.95); ink.over(w, .95*tip*bump((u*11.5) % 1 - .5, .15)*near(v, .3, .75, .1)) } else ink.over(P.tip, .8*tip) }
    if (species === 'pigeon') { const d = rgb(0x22252b); ink.over(d, .95*(barAt(u, v, .46, .022)*ease(v, .1, .2) + barAt(u, v, .63, .024)*near(v, .02, .75, .05))) }
    if (species === 'woodPigeon') ink.over(rgb(white), .95*near(u, .1, .52, .03)*ease(v + .03*n, .84, .9))
    if (species === 'waxwing') { const w = rgb(white); ink.over(w, .95*bump(u - .47, .016)*ease(v, .25, .35)); ink.over(w, .9*bump(u - .7, .014)*near(v, .1, .45, .05)); ink.over(rgb(0xc7342b), .95*bump(u - .73, .012)*near(v, .12, .42, .05)*ease(Math.sin(v*90), -.2, .3)); ink.over(rgb(0xe8c93f), .9*near(u, .78, .97, .02)*bump(v - .55, .07)) }
  }
  const feathers = 18
  const open = under => (ink, u, v) => {
    ink0(ink)
    // u from the body to the tip, v from the front edge to the back.
    const q = u*feathers, j = Math.floor(q), r = (q - j - .5)*2, f = coverts((1 - v/.52)*4.9, u), hand = ease(u, .5, .54), from = mix(.5, .36, hand), flying = ease(v + .03*r*r, from - .02, from + .02), e = f.edge/f.long
    ink.set(under ? P.under : P.cover); if (!under) { ink.over(P.flight, .55*ease(v, .1, .3)); ink.over(P.edge, .7*(1 - ease(e, .08, .24))) }
    ink.feather(f, under ? .4 : .8)
    if (P.bar && !under) ink.over(P.bar, .9*bump(v - from + .02, .03)*(1 - hand*.6))
    const c = mixed(P.flight, P.tip, ease(u, .6, .95)*ease(v, .3, .8)*(species.endsWith('ull') ? 0 : .8)); ink.over(under ? mixed(P.under, c, .4) : c, flying)
    if (!under) { ink.over(P.lane, flying*.5*ease(-r, .2, .9)); if (gloss) { ink.over(sheen, .4*gloss); ink.shine(gloss*.8) } }
    if (species === 'gull' || species === 'commonGull') { const w = rgb(white), d = ease(u + .1*(v - .5), .8, .86); if (own.usual) { ink.over(w, .9*flying*ease(v, .9, .94)*(1 - ease(u, .72, .8))); ink.over(rgb(black), d*(under ? .8 : 1)); ink.over(w, .95*d*near(u, .9, .965, .012)*bump(v - .74, .11)) } else ink.over(P.tip, .8*ease(u, .5, .8)*flying) }
    if (species === 'magpie') { const on = hand*near(v, .42, .88, .03)*(1 - ease(Math.abs(r), .62, .8))*(1 - ease(u, .96, .98)); ink.over(rgb(white), on); ink.over(rgb(white), (1 - ease(u, .16, .22))*(under ? 0 : 1)); ink.dull(Math.max(on, 1 - ease(u, .16, .22))) }
    if (species === 'pigeon' && !under) ink.over(rgb(0x22252b), .9*(near(v, .58, .66, .01)*(1 - ease(u, .42, .5)) + near(v, .82, .92, .01)*(1 - ease(u, .5, .56))))
    if (species === 'woodPigeon' && !under) ink.over(rgb(white), .95*near(u, .44, .55, .02)*(1 - ease(v, .66, .74)))
    if (species === 'waxwing' && !under) ink.over(rgb(0xe8c93f), .8*hand*ease(v, .88, .92)*ease(r, .1, .5))
    ink.times(1 - flying*(.3*bump(r - .97, .1) + .24*bump(r + .15, .05) + .035*Math.sin(v*260 + Math.abs(r)*22))); ink.h = mix(ink.h, .45 - .35*r + .2*bump(r + .15, .05), flying)
  }
  const tail = (ink, u, v) => {
    ink0(ink)
    const q = u*10, r = (q % 1 - .5)*2, far = v < .5 ? v*2 : (v - .5)*2, side = Math.abs(2*u - 1), w = rgb(white)
    ink.set(P.tail); ink.over(P.lane, species.endsWith('ull') ? 0 : .25*bump(Math.abs(r) - .9, .12)); ink.over(P.rump, .8*(1 - ease(far, .06, .2)))
    if (P.band) ink.over(P.band, near(far, .68, .95, .03)); if (species === 'pigeon') ink.over(rgb(0x2b2f36), near(far, .78, .96, .03)); if (species === 'woodPigeon') ink.over(rgb(0x33373d), ease(far, .72, .8))
    if (species === 'greatTit' || species === 'robin') ink.over(w, species === 'robin' ? 0 : .9*ease(side, .84, .88)); if (species === 'waxwing') { ink.over(rgb(black), ease(far, .6, .8)); ink.over(rgb(0xe6c235), ease(far, .88, .91)) }
    if (species === 'magpie') { ink.over(rgb(0x1f5a48), .6*near(far, .15, .8, .1)); ink.over(rgb(0x3d2c6b), .7*near(far, .76, .92, .05)) }
    ink.times((v < .5 ? 1 : .8)*(1 - .32*bump(Math.abs(r) - 1, .14) - .16*bump(r, .06) + .03*Math.sin(far*240))); ink.h = .3 - .3*r*r; ink.rough = .92
    if (gloss) { ink.over(sheen, .25*gloss); ink.shine(.4*gloss) }
  }
  const bill = (ink, u, v) => {
    ink0(ink)
    const n = noise(u*14, v*24, 4), mouth = .5 + .015*Math.sin(u*9)
    ink.set(P.bill); if (species === 'gull' && own.usual) ink.over(rgb(0xc23a22), .95*bump(Math.hypot((u - .68)*1.6, v - .74), .15)); if (own.young && species.endsWith('ull')) ink.over(rgb(0x2b2523), ease(u, .6, .7))
    if (species === 'woodPigeon') ink.over(rgb(0xc2675e), 1 - ease(u, .35, .6)); if (species === 'waxwing' || species === 'robin') ink.over(rgb(0x7a6a5f), .6*(1 - ease(u, .1, .4))*ease(v, .55, .7)); if (species === 'pigeon' || species === 'woodPigeon') ink.over(rgb(0xe3e1dc), .95*near(u, .08, .36, .05)*(1 - ease(v, .3, .4)))
    if (species === 'crow' || species === 'jackdaw' || species === 'magpie') { ink.over(P.head, (1 - ease(u + .1*n, .28, .42))*(1 - ease(v, .4, .5))); }
    ink.over(rgb(0x0d0b0a), .6*bump(v - mouth, .022)*(1 - ease(u, .93, 1))); ink.over(rgb(0x0d0b0a), .8*bump(u - .3, .035)*bump(v - .33, .035)); ink.times(1 + .06*n)
    ink.h = -.5*bump(v - mouth, .03); ink.rough = .42
  }
  const leg = (ink, u, v) => { ink0(ink); const n = noise(u*30, v*12, 2); ink.set(P.leg); ink.times(1 + .1*n - .16*ease(Math.sin(u*120), .5, .95)*(1 - ease(v, .5, .8))); ink.over(rgb(0x1c1917), .85*ease(u, .93, .97)); ink.h = .2*Math.sin(u*120)*(1 - ease(v, .5, .8)); ink.rough = .55 }
  const thigh = (ink, u, v) => { ink0(ink); const n = noise(u*9, v*12, 4); ink.set(species === 'magpie' ? P.back : species === 'crow' ? P.head : mixed(P.side, P.belly, .5)); ink.times(1 + .12*n + .06*noise(u*40, v*40, 2)); ink.over(P.leg, .9*ease(u, .86, .95)); ink.h = .3*n; if (gloss) ink.shine(gloss*.5) }
  const eye = (ink, u, v) => { ink0(ink); ink.set([.01, .01, .012]); ink.over(P.eye, near(v, .36, .69, .03)); const rim = 1 - ease(v, .19, .27); ink.over(P.lid || [.02, .018, .016], rim); ink.rough = mix(.06, .6, rim); ink.h = 0 }
  return { body, folded: wing, top: open(false), under: open(true), tail, bill, leg, thigh, eye }
}

/** The three pictures of a bird, as paintSteps in bird-kit.js gives them. */
export const birdPaintSteps = ({ species, plumage = 'usual', size }, spent = never) => paintSteps({ paint: painters(species, plumage), islands, size, strength: 1.3 }, spent)

/** The same plumage as one colour per corner, in linear light, for a flock that is drawn without pictures. */
export function birdColours({ species, plumage = 'usual' }, uv) {
  const paint = painters(species, plumage, { lid: 0 }), out = new Float32Array(uv.length/2*3), ink = new Plume(), linear = c => c < .04045 ? c/12.92 : ((c + .055)/1.055)**2.4
  for (let i = 0; i < uv.length/2; i++) {
    const [name, [x, y, w, h]] = Object.entries(islands).find(([, [x, y, w, h]]) => uv[2*i] >= x && uv[2*i] <= x + w && uv[2*i + 1] >= y && uv[2*i + 1] <= y + h), u = (uv[2*i] - x)/w, v = (uv[2*i + 1] - y)/h*(name === 'top' ? .8 : 1), sum = [0, 0, 0], near = name === 'eye' || name === 'body' ? [0] : [-.018, 0, .018]
    for (const a of near) for (const b of near) { paint[name](ink, clamp(u + a), clamp(v + b)); for (let k = 0; k < 3; k++) sum[k] += linear(clamp(ink.c[k]))/near.length**2 }
    out.set(sum, 3*i)
  }
  return out
}
