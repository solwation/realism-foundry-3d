import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { noise, random } from './noise.js'
import { never } from './steps.js'

// The six river fish as numbers, and the painter of their skin, scales, eyes and fins.
// All lengths are shares of the whole fish. s runs from the nose (0) to the tail's tips (1), and the nose is at height 0.

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const bump = (x, r) => Math.exp(-x*x/(r*r)), mix = (a, b, t) => a + (b - a)*t

/** rows: [s, top, bottom, half width]. A fin is { from, to, rays, tips: [s, height] of its outer edge from front to rear }, and a paired fin has the two ends of its `foot` in place of from and to. */
export const kinds = {
  perch: {
    metres: .25, body: .84, gill: .236, mouth: [.082, .026], eye: [.076, .03, .0195], scales: [58, 24], shine: .08,
    rows: [[0, .0028, -.0042, .0038], [.0036, .0134, -.0174, .0153], [.012, .02, -.024, .0205], [.05, .053, -.048, .036], [.09, .079, -.064, .046], [.14, .108, -.082, .056], [.19, .134, -.095, .064], [.24, .15, -.103, .068], [.3, .156, -.103, .069], [.38, .153, -.099, .067], [.46, .144, -.095, .062], [.53, .13, -.086, .054], [.6, .11, -.068, .043], [.67, .079, -.048, .031], [.73, .053, -.037, .021], [.79, .038, -.036, .012], [.84, .037, -.039, .003]],
    dorsal: { from: .205, to: .515, rays: 15, spiny: true, tips: [[.208, .225], [.23, .255], [.258, .266], [.29, .271], [.323, .27], [.354, .265], [.38, .257], [.41, .247], [.437, .235], [.461, .223], [.482, .21], [.5, .193], [.512, .172], [.522, .15]] },
    second: { from: .54, to: .7, rays: 14, tips: [[.562, .172], [.592, .19], [.622, .192], [.65, .181], [.676, .157], [.697, .127], [.713, .096], [.724, .068]] },
    anal: { from: .55, to: .655, rays: 10, tips: [[.578, -.118], [.61, -.149], [.642, -.166], [.659, -.152], [.668, -.126], [.674, -.1], [.677, -.07]] },
    tail: { rays: 17, tips: [[.87, .052], [.93, .066], [.985, .072], [1, .062], [.972, .034], [.95, .012], [.938, -.006], [.944, -.026], [.96, -.052], [.982, -.08], [.972, -.092], [.918, -.082], [.868, -.06]] },
    pelvic: { foot: [[.262, -.1], [.29, -.1]], rays: 6, tips: [[.3, -.152], [.338, -.182], [.374, -.19], [.39, -.17], [.396, -.145], [.39, -.122]] },
    pectoral: { foot: [[.238, -.012], [.25, -.05]], rays: 14, tips: [[.318, -.006], [.358, -.016], [.382, -.034], [.386, -.054], [.366, -.07], [.33, -.075]] },
    colours: { back: 0x2b2a1a, side: 0x83825a, belly: 0xe6dfca, dorsal: 0x66654e, second: 0x7d7650, anal: 0xbf4517, tail: 0xb04f1c, pelvic: 0xc94a18, pectoral: 0xb0823a, iris: 0xbf9a48, mark: 0x17170f, sheen: 0xa69a68, glass: 0x9d9c84 },
  },
  roach: {
    metres: .2, body: .82, gill: .205, mouth: [.032, .012], eye: [.068, .012, .0225], scales: [36, 13], shine: .3,
    rows: [[0, .0035, -.0042, .0035], [.0036, .0154, -.0165, .014], [.012, .022, -.022, .019], [.05, .047, -.042, .033], [.09, .067, -.056, .041], [.14, .091, -.076, .049], [.2, .114, -.095, .055], [.28, .131, -.111, .058], [.37, .135, -.117, .057], [.46, .126, -.11, .052], [.56, .101, -.091, .042], [.66, .071, -.066, .03], [.74, .051, -.049, .021], [.79, .044, -.043, .011], [.82, .046, -.045, .003]],
    dorsal: { from: .42, to: .53, rays: 12, tips: [[.452, .215], [.472, .262], [.5, .262], [.525, .232], [.548, .198], [.566, .168], [.578, .138]] },
    anal: { from: .605, to: .705, rays: 12, tips: [[.63, -.13], [.655, -.165], [.678, -.158], [.695, -.133], [.71, -.108], [.722, -.085], [.728, -.066]] },
    tail: { rays: 19, tips: [[.87, .075], [.93, .105], [.985, .122], [1, .112], [.968, .07], [.935, .035], [.915, 0], [.932, -.035], [.965, -.075], [1, -.12], [.985, -.13], [.925, -.11], [.868, -.078]] },
    pelvic: { foot: [[.41, -.112], [.44, -.112]], rays: 9, tips: [[.455, -.165], [.49, -.192], [.515, -.19], [.525, -.17], [.527, -.15], [.52, -.13]] },
    pectoral: { foot: [[.212, -.045], [.222, -.075]], rays: 15, tips: [[.29, -.04], [.34, -.05], [.36, -.066], [.352, -.082], [.325, -.093], [.285, -.096]] },
    colours: { back: 0x3a4643, side: 0xb6bbb4, belly: 0xefece2, dorsal: 0x75594a, anal: 0xb8452b, tail: 0x9a5c48, pelvic: 0xc4482a, pectoral: 0xb58c60, iris: 0xa8341f, mark: 0x3a4643, sheen: 0xcfccb4, glass: 0xa88f7c },
  },
  bream: {
    metres: .42, body: .8, gill: .185, mouth: [.03, .018], eye: [.064, .016, .0195], scales: [46, 20], shine: .26,
    rows: [[0, .0038, -.0052, .0035], [.0036, .0169, -.0209, .0134], [.012, .024, -.028, .0175], [.05, .056, -.05, .029], [.09, .086, -.071, .035], [.14, .127, -.098, .041], [.2, .166, -.125, .046], [.28, .19, -.148, .048], [.37, .187, -.156, .047], [.46, .163, -.145, .042], [.56, .124, -.113, .032], [.66, .08, -.076, .022], [.73, .055, -.053, .016], [.77, .047, -.046, .009], [.8, .05, -.048, .003]],
    dorsal: { from: .435, to: .525, rays: 12, tips: [[.48, .28], [.505, .335], [.53, .325], [.55, .28], [.566, .235], [.58, .195], [.588, .16]] },
    anal: { from: .5, to: .745, rays: 27, tips: [[.535, -.21], [.56, -.25], [.59, -.235], [.62, -.2], [.65, -.165], [.68, -.138], [.71, -.115], [.74, -.095], [.765, -.075], [.775, -.06]] },
    tail: { rays: 19, tips: [[.86, .09], [.925, .128], [.975, .148], [.99, .14], [.95, .09], [.905, .045], [.875, 0], [.905, -.045], [.955, -.1], [1, -.16], [.985, -.168], [.92, -.138], [.855, -.09]] },
    pelvic: { foot: [[.36, -.148], [.39, -.15]], rays: 9, tips: [[.41, -.215], [.45, -.245], [.475, -.24], [.487, -.215], [.49, -.192], [.48, -.17]] },
    pectoral: { foot: [[.192, -.055], [.204, -.09]], rays: 16, tips: [[.28, -.06], [.335, -.075], [.355, -.095], [.347, -.112], [.315, -.125], [.27, -.125]] },
    colours: { back: 0x3f392a, side: 0x978660, belly: 0xdccfae, dorsal: 0x46423a, anal: 0x504a3e, tail: 0x48443b, pelvic: 0x6a5744, pectoral: 0x86704e, iris: 0xbfae80, mark: 0x3f392a, sheen: 0xb7a97c, glass: 0x7d7564 },
  },
  pike: {
    metres: .75, body: .88, gill: .268, mouth: [.13, .006], eye: [.135, .031, .0135], scales: [92, 30], shine: .08, flat: true,
    rows: [[0, .0021, -.0038, .0056], [.0075, .0083, -.0146, .0201], [.025, .011, -.019, .025], [.06, .018, -.027, .03], [.1, .029, -.035, .034], [.14, .043, -.043, .039], [.2, .058, -.055, .046], [.27, .068, -.064, .051], [.4, .074, -.071, .053], [.55, .074, -.071, .052], [.66, .069, -.066, .046], [.74, .056, -.053, .034], [.8, .039, -.038, .023], [.85, .035, -.034, .012], [.88, .038, -.037, .003]],
    dorsal: { from: .67, to: .795, rays: 20, tips: [[.7, .115], [.738, .155], [.775, .176], [.8, .166], [.815, .135], [.826, .1], [.832, .066]] },
    anal: { from: .685, to: .785, rays: 17, tips: [[.718, -.11], [.757, -.146], [.796, -.161], [.818, -.147], [.827, -.115], [.829, -.085], [.826, -.058]] },
    tail: { rays: 19, tips: [[.91, .078], [.948, .114], [.98, .134], [1, .124], [.983, .082], [.961, .04], [.95, 0], [.961, -.04], [.983, -.082], [1, -.124], [.98, -.136], [.948, -.115], [.908, -.078]] },
    pelvic: { foot: [[.488, -.066], [.513, -.066]], rays: 10, tips: [[.523, -.115], [.553, -.14], [.578, -.14], [.588, -.122], [.588, -.102], [.578, -.086]] },
    pectoral: { foot: [[.272, -.038], [.285, -.052]], rays: 14, tips: [[.325, -.05], [.355, -.065], [.365, -.085], [.355, -.1], [.335, -.106], [.31, -.1]] },
    colours: { back: 0x38321f, side: 0x67592f, belly: 0xe3dbc0, dorsal: 0x8c7232, anal: 0xa8893c, tail: 0x8c6c28, pelvic: 0xb78c48, pectoral: 0xbfa258, iris: 0xc9a33a, mark: 0xcdc98d, sheen: 0x9a8c55, glass: 0xa39a66 },
  },
  trout: {
    metres: .45, body: .885, gill: .215, mouth: [.104, .019], eye: [.078, .018, .0165], scales: [88, 38], shine: .1,
    rows: [[0, .0045, -.0045, .0049], [.0036, .0184, -.018, .0183], [.012, .025, -.024, .0235], [.05, .046, -.04, .035], [.09, .058, -.052, .042], [.14, .074, -.066, .05], [.2, .088, -.08, .055], [.28, .101, -.093, .06], [.38, .107, -.1, .06], [.5, .101, -.095, .055], [.6, .087, -.082, .046], [.7, .066, -.063, .034], [.78, .051, -.049, .024], [.84, .046, -.045, .013], [.885, .051, -.049, .003]],
    dorsal: { from: .405, to: .535, rays: 13, tips: [[.435, .175], [.455, .208], [.485, .205], [.515, .185], [.545, .162], [.568, .138], [.578, .112]] },
    fat: { from: .715, to: .75, rays: 1, tips: [[.735, .075], [.755, .092], [.772, .095], [.783, .082], [.783, .066]] },
    anal: { from: .665, to: .74, rays: 10, tips: [[.69, -.12], [.71, -.15], [.735, -.15], [.755, -.132], [.768, -.11], [.775, -.09], [.775, -.07]] },
    tail: { rays: 19, tips: [[.925, .08], [.96, .105], [.99, .118], [1, .105], [.992, .06], [.985, .025], [.982, 0], [.985, -.025], [.992, -.06], [1, -.105], [.99, -.12], [.958, -.107], [.922, -.08]] },
    pelvic: { foot: [[.49, -.095], [.515, -.094]], rays: 9, tips: [[.525, -.14], [.555, -.165], [.578, -.162], [.588, -.145], [.588, -.127], [.58, -.112]] },
    pectoral: { foot: [[.218, -.055], [.232, -.072]], rays: 13, tips: [[.285, -.065], [.325, -.082], [.342, -.1], [.335, -.115], [.31, -.12], [.28, -.115]] },
    colours: { back: 0x3b3424, side: 0x94793f, belly: 0xe3d3ac, dorsal: 0x6f5c3a, fat: 0x8b6a3c, anal: 0xa67c3e, tail: 0x5f4c2f, pelvic: 0xb88c44, pectoral: 0xb88c44, iris: 0xb9a468, mark: 0x191510, sheen: 0xb29a5c, glass: 0xa08e62 },
  },
  eel: {
    metres: .65, body: .972, gill: .125, mouth: [.032, .004], eye: [.026, .006, .0052], scales: null, shine: .05,
    rows: [[0, .0014, -.0019, .0021], [.0036, .0065, -.008, .0085], [.012, .0095, -.011, .0115], [.035, .016, -.0155, .0155], [.07, .0225, -.02, .0195], [.12, .0285, -.0255, .024], [.2, .032, -.031, .0275], [.4, .033, -.033, .0285], [.6, .03, -.03, .025], [.78, .0225, -.0225, .0165], [.9, .0135, -.0135, .008], [.972, .005, -.005, .0025]],
    dorsal: { from: .3, to: .968, rays: 90, reach: .45, tips: [[.305, .035], [.38, .044], [.47, .05], [.56, .0515], [.65, .05], [.74, .046], [.83, .04], [.91, .033], [.985, .02]] },
    anal: { from: .43, to: .968, rays: 80, reach: .3, tips: [[.435, -.035], [.5, -.046], [.58, -.05], [.66, -.049], [.74, -.046], [.82, -.041], [.9, -.034], [.985, -.02]] },
    tail: { rays: 12, tips: [[.978, .022], [.992, .014], [.999, .006], [1, 0], [.999, -.006], [.992, -.014], [.978, -.022]] },
    pectoral: { foot: [[.128, .004], [.136, -.013]], rays: 15, tips: [[.155, .01], [.17, .008], [.178, 0], [.178, -.009], [.17, -.017], [.156, -.021]] },
    colours: { back: 0x2d281b, side: 0x5b5035, belly: 0xd9ca94, dorsal: 0x50452e, anal: 0x7d6f4a, tail: 0x50452e, pectoral: 0x4a4029, iris: 0xbfae6c, mark: 0x2d281b, sheen: 0x6a5c3a, glass: 0x5d5438 },
  },
}

/** Smooth through the rows, as [top, bottom, half width]. */
export function girth(kind, s) {
  const rows = kind.rows, last = rows.length - 1
  let i = 0
  while (i < last - 1 && s > rows[i + 1][0]) i++
  const a = rows[i], b = rows[i + 1], before = rows[i - 1] ?? a, after = rows[i + 2] ?? b, w = b[0] - a[0], t = clamp((s - a[0])/w), t2 = t*t, t3 = t2*t
  return [1, 2, 3].map(k => {
    const from = i ? (b[k] - before[k])/(b[0] - before[0])*w : (b[k] - a[k])*1.5, to = i < last - 1 ? (after[k] - a[k])/(after[0] - a[0])*w : b[k] - a[k]
    return (2*t3 - 3*t2 + 1)*a[k] + (t3 - 2*t2 + t)*from + (3*t2 - 2*t3)*b[k] + (t3 - t2)*to
  })
}
/** A place on the left side, where turn goes from the back (0) to the belly (1). A pike's brow is flat. */
export function skinAt(kind, s, turn) {
  const [top, bottom, half] = girth(kind, s), a = turn*Math.PI, middle = mix(bottom, top, .5), c = Math.cos(a), flat = kind.flat ? .75*ease(s, .2, .05) : 0, power = mix(1, .55, flat)
  return [half*Math.sin(a)**mix(.92, .7, flat), middle + (c > 0 ? top - middle : middle - bottom)*Math.sign(c)*Math.abs(c)**power, .5 - s]
}

// Where each part lies in the picture, in pixels.
export const WIDE = 768, HIGH = 384
const rects = { body: [0, 0, 768, 256], dorsal: [2, 262, 200, 119], second: [207, 262, 112, 119], fat: [207, 262, 112, 119], anal: [324, 262, 136, 119], tail: [465, 262, 146, 119], pectoral: [616, 262, 56, 119], pelvic: [677, 262, 44, 119], eye: [726, 262, 40, 40] }
export function uvOf(part, a, b) { const [x, y, w, h] = rects[part]; return [(x + .5 + a*(w - 1))/WIDE, (y + .5 + b*(h - 1))/HIGH] }

/** Where the gill cover ends: furthest back at the height of the eye, and far forward under the throat. */
const gillAt = (kind, across) => kind.gill - .05*Math.max(0, across - .3)**2 - .34*kind.gill*Math.max(0, .25 - across)**1.6
/** Gives paint(part, a, b, out): colour in linear numbers, and how high the skin stands. */
export function painter(species) {
  const kind = kinds[species], c = Object.fromEntries(Object.entries(kind.colours).map(([k, hex]) => [k, new Color(hex).toArray()])), lay = (out, colour, t) => { for (let i = 0; i < 3; i++) out[i] += (colour[i] - out[i])*t }
  const next = random(428 + species.length*31 + species.charCodeAt(0)), spots = spotsOf(species, next), dark = [.018, .013, .009], [mouth, drop] = kind.mouth, [eyeS, eyeY, eyeR] = kind.eye
  const bars = [.25, .315, .375, .495, .61, .71, .79].map((s, i) => [s + .01*(next() - .5), i === 1 ? .012 : .019 + .007*next(), .3 + .4*next(), .02*next() - .005, i === 1 ? .35 : .97])
  const slices = Array.from({ length: 257 }, (_, i) => girth(kind, kind.body*i/256))
  const bins = Array.from({ length: 65 }, (_, i) => spots.filter(q => Math.abs(q[0] - kind.body*(i + .5)/64) < kind.body/128 + q[2]*2.2))
  function body(a, b, out) {
    const s = a*kind.body, across = Math.cos(b*Math.PI), g = slices[Math.min(256, Math.round(a*256))], middle = (g[0] + g[1])/2, y = s < kind.gill ? skinAt(kind, s, b)[1] : 0, arc = b*Math.PI*(g[0] - g[1] + 2*g[2])/4
    const cloud = noise(s*34, b*16, 3)*.5 + noise(s*90, b*40, 7)*.25, silver = species === 'roach' || species === 'bream', gill = gillAt(kind, across)
    let high = .5
    for (let i = 0; i < 3; i++) out[i] = c.side[i]
    lay(out, c.back, ease(across + .1*cloud, silver ? .42 : .2, .88)); lay(out, c.belly, ease(-across + .2*cloud, silver ? .05 : .08, silver ? .6 : .92))
    if (species === 'perch') for (const [at, wide, fork, lean, deep] of bars) {
      // Each bar parts in two near the back.
      const split = .013*ease(across, .25, .75)*fork, d = s - at - lean*across
      if (Math.abs(d) > .09) continue
      lay(out, c.mark, bump(Math.abs(d) - split, wide*(1 + .4*cloud + .7*ease(across, -.1, .8)))*ease(across + .25*cloud, -.75, -.1)*deep*ease(s, .225, .25))
    }
    if (species === 'eel') lay(out, c.back, .25*ease(cloud, .1, .4))
    for (const [S, A, r, tone, ring] of bins[Math.min(63, Math.floor(a*64))]) {
      const ds = Math.abs(s - S)*(species === 'pike' ? .55 : 1); if (ds > r*2.2) continue
      const da = Math.abs(arc - A*(g[0] - g[1] + 2*g[2])/4*Math.PI); if (da > r*2.2) continue
      const d = Math.sqrt(ds*ds + da*da)*(1 + .28*noise(s*260, arc*260, S*90))
      if (ring) lay(out, ring, .42*ease(d, r*2.1, r*1.15))
      lay(out, tone, .93*ease(d, r*1.12, r*.78))
    }
    if (kind.scales && s > gill) {
      // Rows of scales with round rear edges, each row half a step from the next.
      const [n, m] = kind.scales, v = b*m, row = Math.floor(v), q = v - row - .5, t0 = (s - .16)/(kind.body - .16)*n + .5*(row & 1), t = t0 - (.42 - 1.7*q*q), k = t - Math.floor(t), room = ease(s - gill, 0, .03)*ease(Math.abs(across), 1, .94)
      high += room*((silver ? .34 : .24)*(1 - k) - .15); const each = noise(Math.floor(t)*3.1, row*5.7, 1)
      const edge = ease(k, .82, .98) + ease(k, .1, 0)*.5
      for (let i = 0; i < 3; i++) out[i] *= 1 + room*((silver ? .2 : .12)*each - (silver ? .42 : .26)*edge + .1*(1 - k))
      const line = .2*ease(s, .5, .22) - .02
      // The sense line: a pore in every scale along the side.
      if (Math.abs(across - line) < .16) { const d = bump(across - line, .035)*room*(.55 + .45*Math.cos(t0*2*Math.PI)); lay(out, dark, .42*d); high -= .15*d }
    }
    if (s < gill + .012) {
      const bare = species === 'eel', edge = bare ? .8*bump(s - gill - .25*(y + .004)**2/.01, .0016)*ease(Math.abs(y + .004), .0055, .0035) : bump(s - gill, .0032)*ease(across, .78, .5), plate = bare ? 0 : bump(s - gill*.76 + .035*(across + .25)**2, .0028)*ease(across, .32, .1)*ease(across, -.92, -.7)*ease(s, mouth*.9, mouth*1.15)
      lay(out, dark, .72*edge + .3*plate); high -= (bare ? .15 : .5)*edge + .28*plate
      const near = ease(s, gill + .002, gill - .005); lay(out, c.belly, near*.22*ease(-across, -.1, .3)*(silver ? 1 : .6)*ease(s, .02, .06)*(bare ? ease(s, gill, gill*.5) : 1))
      // The lips, and the long bone of the upper jaw behind them.
      const line = -drop*(s/mouth)**1.3, on = ease(s, mouth*1.03, mouth*.96), d = y - line, lip = bump(d, .0019)*on, bone = bump(d - .17*mouth*ease(s, mouth*.2, mouth*.8)*Math.sqrt(clamp(1 - ((s - mouth*.72)/(mouth*.3))**2)), .0017)*on*ease(s, mouth*.25, mouth*.5)
      lay(out, dark, .92*lip + .34*bone); high -= .6*lip + .22*bone
      // Plates of bone shine in patches, and the cheek is grained.
      const shine = noise(s*52, y*58, 21), grain = noise(s*170, y*190, 5), side = near*ease(across, .75, .4)*ease(-across, .95, .6)
      lay(out, c.sheen ?? c.belly, side*(.1 + .34*ease(shine, -.1, .55))*(bare ? .5*ease(s, gill, gill*.5) : s > kind.gill*.72 ? 1 : .6)); for (let i = 0; i < 3; i++) out[i] *= 1 + near*(.16*grain + .1*shine)
      high += .1*grain*side
      const nose = Math.min(Math.hypot(s - eyeS*.52, y - eyeY*1.12), Math.hypot(s - eyeS*.52 - eyeR*.36, y - eyeY*1.2)); lay(out, dark, .8*ease(nose, .0034, .0018)); high -= .3*ease(nose, .004, .0015)
      const ring = Math.hypot(s - eyeS, y - eyeY); lay(out, dark, .35*bump(ring - eyeR*1.06, eyeR*.14)); high += .25*bump(ring - eyeR*1.28, eyeR*.18)
    }
    const fine = 1 + .1*cloud; for (let i = 0; i < 3; i++) out[i] *= fine
    out[3] = high
  }
  const splashes = Array.from({ length: 34 }, () => [next(), .12 + .8*next(), .5 + .5*next()]), skin = [0, 0, 0, 0]
  const glass = c.glass ?? c.belly
  function fin(part, a, b, out) {
    const f = kind[part], n = f.rays, u = a*n - .5, near = Math.abs(u - Math.round(u)), cloud = noise(a*9, b*7, part.length), tail = part === 'tail', fine = noise(a*n*2.3, b*3, part.length + 9)
    // Each soft ray parts in two, and in two again. A spine stays whole.
    const one = f.spiny ? 0 : .25*ease(b, .3, .75), two = f.spiny ? 0 : .125*ease(b, .68, 1), off = Math.abs(Math.abs(near - one) - two)
    const ray = part === 'fat' ? 0 : bump(off, f.spiny ? .1 : mix(.16, .07, ease(b, .2, .8))), joint = f.spiny ? 0 : .5 + .5*Math.cos(b*95 + 3*cloud)
    // The colour is strongest along the front edge, or along both edges of a tail, and thins out to clear skin.
    const edge = tail ? Math.min(1, 1.5*Math.min(a, 1 - a)) : a, clear = clamp((f.clear ?? .6)*ease(edge, .02, .8) + .25*ease(b, .75, 1)*edge + .05*cloud)
    for (let i = 0; i < 3; i++) out[i] = mix(species === 'eel' && tail ? mix(c.dorsal[i], c.anal[i], ease(a, .4, .75)) : c[part][i], glass[i], clear)
    for (let i = 0; i < 3; i++) out[i] *= .93 + .05*cloud + .06*fine
    if (f.spiny) { lay(out, c.back, .3*ease(b, .1, 0) + .25*ease(b, .86, 1)); lay(out, [.62, .56, .4], .7*ray) }
    else for (let i = 0; i < 3; i++) out[i] *= 1 - ray*(.3 - .1*joint)*(1 - .4*b)
    if (species === 'perch' && part === 'dorsal') lay(out, dark, .93*ease(a + .1*b, .82, .9)*(1 - .8*ray)*ease(b, .05, .2))
    // A pike's fins have dark streaks between the rays. A trout's back fins have round spots.
    if (species === 'pike' && part !== 'pectoral') lay(out, dark, .78*ease(noise(a*n*.85, b*2.6, part.length + 31) + .3*noise(a*n*1.9, b*5, part.length), .02, .2)*(1 - .55*ray)*ease(b, .97, .75)*(part === 'pelvic' ? .5 : 1))
    if (species === 'trout' && (part === 'dorsal' || part === 'tail' || part === 'fat')) for (const [x, y, k] of splashes) {
      if (tail && k < .8) continue
      const big = .038, d = Math.hypot((a - x)*(part === 'fat' ? .5 : 1), (b - y)*.6); if (d < big) lay(out, dark, .62*k*ease(d, big, big*.5))
    }
    if (part === 'fat') lay(out, [.42, .055, .02], .8*ease(b, .6, .95))
    if (species === 'trout' && (part === 'anal' || part === 'pelvic')) lay(out, c.belly, .75*ease(a, .1, .02))
    out[3] = .5 + .25*ray*(1 - .5*b)
    // The skin of the body runs out over the root, furthest on a tail, with its scales.
    const reach = tail ? .42 - .1*Math.cos(2*Math.PI*a) + .07*fine : part === 'pectoral' ? .07 : (f.reach ?? .12) + .04*fine, over = ease(b, reach, reach*(tail ? .35 : .1))
    if (over > 0) {
      const s = tail ? kind.body - .02 + b*.17 : part === 'pectoral' || part === 'pelvic' ? f.foot[0][0] : f.from + (f.to - f.from)*a
      body(s/kind.body, tail ? Math.acos(1 - 2*clamp(a, .02, .98))/Math.PI : part === 'pectoral' ? .6 : part === 'pelvic' || part === 'anal' ? .97 : .03, skin)
      for (let i = 0; i < 4; i++) out[i] = mix(out[i], skin[i], over)
    }
    // Between the tips of the rays the edge is worn.
    const worn = part === 'fat' ? 0 : f.spiny ? .02 : .01 + .028*Math.max(0, noise(a*5, 3, n))
    out[4] = b > 1 - worn*(1 - bump(off, .11)) - .012 - .01*Math.max(0, fine) ? 0 : 1
  }
  function eye(a, b, out) {
    const x = 2*a - 1, y = 2*b - 1, r = Math.hypot(x, y), turn = Math.atan2(y, x), pupil = .47 + .035*Math.cos(turn)
    for (let i = 0; i < 3; i++) out[i] = c.iris[i]*(1 + .18*noise(turn*6, r*5, 2))
    lay(out, c.mark === c.back ? dark : c.back, .5*ease(y, .25, .85)); lay(out, [.8, .68, .36], .5*bump(r - pupil - .05, .05)); lay(out, [.004, .004, .005], ease(r, pupil + .03, pupil - .03)); lay(out, dark, ease(r, .84, .97))
    out[3] = .5
  }
  return (part, a, b, out) => { out[4] = 1; if (part === 'body') body(a, b, out); else if (part === 'eye') eye(a, b, out); else fin(part, a, b, out); return out }
}

/** Spots as [s, turn, radius, colour, colour of the ring]. */
function spotsOf(species, next) {
  const tone = hex => new Color(hex).toArray(), list = [], far = (s, t, room) => list.every(q => Math.hypot(q[0] - s, (q[1] - t)*.3) > room)
  const scatter = (n, room, put) => { for (let k = 0, tries = 0; k < n && tries < 4000; tries++) { const one = put(); if (one && far(one[0], one[1], room)) { list.push(one); k++ } } }
  if (species === 'trout') {
    const black = tone(0x1b140d), red = tone(0xa9371c), halo = tone(0xb5a06a)
    scatter(16, .034, () => [.3 + .54*next(), .44 + .17*next(), .0036 + .0014*next(), red, halo])
    scatter(165, .0132, () => { const s = .085 + .76*next(), t = .05 + .55*next()**1.05; return s < .2 && (t > .5 || t < .1 || Math.hypot(s - .078, (t - .3)*.2) < .028) ? null : [s, t, .0031 + .0031*next(), black, next() < .5 && t > .22 && halo] })
  } else if (species === 'pike') {
    // Pale spots longer than high, in loose rows along the side, finer towards the back.
    const pale = tone(0xa69c68)
    scatter(230, .0135, () => { const s = .2 + .68*next(), t = (Math.floor(9*next()) + .5 + .5*(next() - .5))/9*.62 + .1, r = .0019 + .002*next(); return [s, t, r*mix(.7, 1.1, ease(t, .15, .4)), pale] })
  }
  return list
}

const pictures = {}
/** The colours and the relief of one kind, painted once. It yields wherever `spent()` is true, see steps.js. */
export function* fishMapSteps(species, spent = never) {
  if (pictures[species]) return pictures[species]
  const paint = painter(species), colour = new Uint8Array(4*WIDE*HIGH), relief = new Uint8Array(4*WIDE*HIGH), high = new Float32Array(WIDE*HIGH).fill(.5), out = [0, 0, 0, 0, 1]
  const code = Uint8Array.from({ length: 4096 }, (_, i) => { const x = i/4095; return Math.round(255*(x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4) - .055)) })
  for (let k = 0; k < WIDE*HIGH; k++) { colour[4*k] = colour[4*k + 1] = colour[4*k + 2] = 90; colour[4*k + 3] = relief[4*k + 3] = 255 }
  for (const [part, [x0, y0, w, h]] of Object.entries(rects)) {
    if (part !== 'body' && part !== 'eye' && !kinds[species][part]) continue
    // Two more pixels all round, so that a small mip never takes in the ground.
    const rim = part === 'body' ? 0 : 2
    for (let j = -rim; j < h + rim; j++) { if (spent()) yield; for (let i = -rim; i < w + rim; i++) {
      const x = x0 + i, y = y0 + j; if (x < 0 || y < 0 || x >= WIDE || y >= HIGH) continue
      paint(part, clamp(i/(w - 1)), clamp(j/(h - 1)), out)
      const k = y*WIDE + x; for (let q = 0; q < 3; q++) colour[4*k + q] = code[Math.round(4095*clamp(out[q]))]; colour[4*k + 3] = 255*out[4]
      high[k] = out[3]
    } }
  }
  // Green points up the picture, as in glTF. The mesh brings its tangents.
  for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) {
    const k = j*WIDE + i, dx = (high[j*WIDE + Math.max(0, i - 1)] - high[j*WIDE + Math.min(WIDE - 1, i + 1)])*1.1, dy = (high[Math.max(0, j - 1)*WIDE + i] - high[Math.min(HIGH - 1, j + 1)*WIDE + i])*1.1, l = Math.hypot(dx, dy, 1)
    relief[4*k] = Math.round(127.5 + 127.5*dx/l); relief[4*k + 1] = Math.round(127.5 - 127.5*dy/l); relief[4*k + 2] = Math.round(127.5 + 127.5/l)
  }
  const picture = (data, name, srgb) => Object.assign(new DataTexture(data, WIDE, HIGH), { name: `${species} ${name}`, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true }, srgb && { colorSpace: SRGBColorSpace })
  return pictures[species] = { map: picture(colour, 'skin', true), normalMap: picture(relief, 'scales') }
}
