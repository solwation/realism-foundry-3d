import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { noise, random } from './noise.js'
import { never } from './steps.js'

// The six river fish as numbers, and the painter of their skin, scales, eyes and fins.
// All lengths are shares of the whole fish. s runs from the nose (0) to the tail's tips (1), and the nose is at height 0.

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const bump = (x, r) => Math.exp(-x*x/(r*r)), mix = (a, b, t) => a + (b - a)*t

/** rows: [s, top, bottom, half width]. A fin is { from, to, rays, long: lengths from front to rear, lean: degrees back at both ends }. */
export const kinds = {
  perch: {
    metres: .25, body: .86, gill: .25, mouth: [.072, .016], eye: [.083, .024, .0205], scales: [58, 24], shine: .08,
    rows: [[0, .009, -.012, .011], [.012, .021, -.022, .0205], [.05, .046, -.042, .036], [.09, .066, -.056, .046], [.14, .091, -.075, .057], [.2, .117, -.093, .065], [.27, .138, -.107, .069], [.36, .146, -.115, .068], [.46, .14, -.115, .063], [.56, .121, -.104, .053], [.66, .093, -.083, .041], [.74, .066, -.061, .03], [.8, .049, -.046, .022], [.86, .046, -.043, .012]],
    dorsal: { from: .27, to: .565, rays: 15, spiny: true, long: [.075, .105, .118, .12, .115, .105, .09, .07, .045, .022], lean: [18, 52] },
    second: { from: .59, to: .745, rays: 14, long: [.07, .088, .08, .064, .05, .038], lean: [30, 58] },
    anal: { from: .635, to: .74, rays: 9, long: [.058, .088, .084, .064, .042], lean: [28, 55] },
    tail: { rays: 17, fan: 37, long: [.9, 1, .97, .9, .84, .81, .84, .9, .97, 1, .9] }, pelvic: { at: .3, long: .11, rays: 6 }, pectoral: { at: .265, height: -.035, long: .105, rays: 14 },
    colours: { back: 0x2f3a1c, side: 0x8b9148, belly: 0xe8e2cb, dorsal: 0x6d6b50, second: 0x8a8a5a, anal: 0xb5482a, tail: 0xa5553a, pelvic: 0xb84a2a, pectoral: 0xb8a468, iris: 0xc68f2a, mark: 0x1b2212 },
  },
  roach: {
    metres: .2, body: .82, gill: .205, mouth: [.032, .012], eye: [.068, .012, .0225], scales: [36, 13], shine: .3,
    rows: [[0, .01, -.012, .01], [.012, .022, -.022, .019], [.05, .047, -.042, .033], [.09, .067, -.056, .041], [.14, .091, -.076, .049], [.2, .114, -.095, .055], [.28, .131, -.111, .058], [.37, .135, -.117, .057], [.46, .126, -.11, .052], [.56, .101, -.091, .042], [.66, .071, -.066, .03], [.74, .051, -.049, .021], [.79, .044, -.043, .015], [.82, .046, -.045, .009]],
    dorsal: { from: .42, to: .53, rays: 12, long: [.13, .145, .125, .1, .078, .062], lean: [22, 48] }, anal: { from: .605, to: .705, rays: 12, long: [.085, .085, .07, .055, .042], lean: [32, 58] },
    tail: { rays: 19, fan: 35, long: [.88, 1, .93, .8, .68, .6, .68, .8, .93, 1, .88] }, pelvic: { at: .42, long: .1, rays: 9 }, pectoral: { at: .215, height: -.05, long: .12, rays: 15 },
    colours: { back: 0x3b4a45, side: 0xb9bfba, belly: 0xefeee8, dorsal: 0x7d6e62, anal: 0xad4a32, tail: 0x86655a, pelvic: 0xb34c34, pectoral: 0xb58c66, iris: 0xa8341f, mark: 0x3b4a45 },
  },
  bream: {
    metres: .42, body: .8, gill: .185, mouth: [.03, .018], eye: [.064, .016, .0195], scales: [46, 20], shine: .26,
    rows: [[0, .011, -.015, .01], [.012, .024, -.028, .0175], [.05, .056, -.05, .029], [.09, .086, -.071, .035], [.14, .127, -.098, .041], [.2, .166, -.125, .046], [.28, .19, -.148, .048], [.37, .187, -.156, .047], [.46, .163, -.145, .042], [.56, .124, -.113, .032], [.66, .08, -.076, .022], [.73, .055, -.053, .016], [.77, .047, -.046, .012], [.8, .05, -.048, .008]],
    dorsal: { from: .435, to: .525, rays: 12, long: [.14, .165, .135, .095, .065, .045], lean: [20, 50] }, anal: { from: .5, to: .745, rays: 27, long: [.085, .105, .088, .066, .05, .041, .036, .032, .028, .024], lean: [25, 62] },
    tail: { rays: 19, fan: 38, long: [.86, .97, .88, .72, .58, .5, .6, .76, .92, 1.02, .92] }, pelvic: { at: .37, long: .125, rays: 9 }, pectoral: { at: .195, height: -.065, long: .15, rays: 16 },
    colours: { back: 0x443d2b, side: 0xa08c5c, belly: 0xdccdaa, dorsal: 0x4d483e, anal: 0x57503f, tail: 0x4e493f, pelvic: 0x6c5a47, pectoral: 0x8a7350, iris: 0xbfae80, mark: 0x443d2b },
  },
  pike: {
    metres: .75, body: .88, gill: .268, mouth: [.13, .006], eye: [.135, .031, .0135], scales: [92, 30], shine: .08, flat: true,
    rows: [[0, .006, -.011, .016], [.025, .011, -.019, .025], [.06, .018, -.027, .03], [.1, .029, -.035, .034], [.14, .043, -.043, .039], [.2, .058, -.055, .046], [.27, .068, -.064, .051], [.4, .074, -.071, .053], [.55, .074, -.071, .052], [.66, .069, -.066, .046], [.74, .056, -.053, .034], [.8, .039, -.038, .023], [.85, .035, -.034, .016], [.88, .038, -.037, .009]],
    dorsal: { from: .655, to: .785, rays: 20, long: [.055, .085, .1, .1, .09, .074, .055], lean: [30, 60] }, anal: { from: .685, to: .785, rays: 17, long: [.05, .08, .09, .085, .07, .05], lean: [30, 60] },
    tail: { rays: 19, fan: 40, long: [.85, .99, .97, .87, .76, .7, .76, .87, .97, .99, .85] }, pelvic: { at: .47, long: .075, rays: 10 }, pectoral: { at: .275, height: -.042, long: .085, rays: 14 },
    colours: { back: 0x2c3820, side: 0x67733d, belly: 0xe6e0c8, dorsal: 0x8a6c3a, anal: 0x8f6435, tail: 0x8a6636, pelvic: 0xa5733c, pectoral: 0xa5793f, iris: 0xc9a33a, mark: 0xcdc98d },
  },
  trout: {
    metres: .45, body: .885, gill: .215, mouth: [.104, .019], eye: [.078, .018, .0165], scales: [88, 38], shine: .1,
    rows: [[0, .013, -.013, .014], [.012, .025, -.024, .0235], [.05, .046, -.04, .035], [.09, .058, -.052, .042], [.14, .074, -.066, .05], [.2, .088, -.08, .055], [.28, .101, -.093, .06], [.38, .107, -.1, .06], [.5, .101, -.095, .055], [.6, .087, -.082, .046], [.7, .066, -.063, .034], [.78, .051, -.049, .024], [.84, .046, -.045, .017], [.885, .051, -.049, .01]],
    dorsal: { from: .405, to: .535, rays: 13, long: [.082, .106, .1, .083, .067, .054], lean: [24, 50] }, fat: { from: .715, to: .75, rays: 1, long: [.022, .04, .052, .05, .034], lean: [50, 66] }, anal: { from: .665, to: .74, rays: 10, long: [.06, .084, .077, .057, .04], lean: [30, 54] },
    tail: { rays: 19, fan: 41, long: [.93, 1, .985, .96, .94, .93, .94, .96, .985, 1, .93] }, pelvic: { at: .5, long: .078, rays: 9 }, pectoral: { at: .222, height: -.05, long: .108, rays: 13 },
    colours: { back: 0x433f2c, side: 0x978457, belly: 0xe6dcc0, dorsal: 0x7d7250, fat: 0x8b7a4a, anal: 0xa08a5c, tail: 0x756848, pelvic: 0xb39a64, pectoral: 0xb29a62, iris: 0xb9a468, mark: 0x191510 },
  },
  eel: {
    metres: .65, body: .972, gill: .125, mouth: [.032, .004], eye: [.026, .006, .0052], scales: null, shine: .05,
    rows: [[0, .004, -.0055, .006], [.012, .0095, -.011, .0115], [.035, .016, -.0155, .0155], [.07, .0225, -.02, .0195], [.12, .0285, -.0255, .024], [.2, .032, -.031, .0275], [.4, .033, -.033, .0285], [.6, .03, -.03, .025], [.78, .0225, -.0225, .0165], [.9, .0135, -.0135, .008], [.972, .005, -.005, .0025]],
    dorsal: { from: .3, to: .968, rays: 90, long: [.002, .012, .018, .02, .021, .021, .021, .02, .018], lean: [55, 62] }, anal: { from: .43, to: .968, rays: 80, long: [.002, .013, .018, .019, .02, .02, .019, .018], lean: [55, 62] },
    tail: { rays: 12, fan: 50, long: [.72, .85, .95, 1, .95, .85, .72] }, pectoral: { at: .132, height: -.004, long: .042, rays: 15 },
    colours: { back: 0x2f3022, side: 0x5d5838, belly: 0xd3c68e, dorsal: 0x4a4630, anal: 0x8d8154, tail: 0x4a4630, pectoral: 0x4d4833, iris: 0xbfae6c, mark: 0x2f3022 },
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

/** Gives paint(part, a, b, out): colour in linear numbers, and how high the skin stands. */
export function painter(species) {
  const kind = kinds[species], c = Object.fromEntries(Object.entries(kind.colours).map(([k, hex]) => [k, new Color(hex).toArray()])), lay = (out, colour, t) => { for (let i = 0; i < 3; i++) out[i] += (colour[i] - out[i])*t }
  const next = random(428 + species.length*31 + species.charCodeAt(0)), spots = spotsOf(species, next), dark = [.018, .013, .009], [mouth, drop] = kind.mouth, [eyeS, eyeY, eyeR] = kind.eye
  const bars = [.265, .345, .43, .515, .6, .68, .755, .815].map(s => [s + .014*(next() - .5), .011 + .005*next(), .5 + .35*next(), .014*(next() - .5)])
  const slices = Array.from({ length: 257 }, (_, i) => girth(kind, kind.body*i/256))
  const bins = Array.from({ length: 65 }, (_, i) => spots.filter(q => Math.abs(q[0] - kind.body*(i + .5)/64) < kind.body/128 + q[2]*2.2))
  function body(a, b, out) {
    const s = a*kind.body, across = Math.cos(b*Math.PI), g = slices[Math.round(a*256)], middle = (g[0] + g[1])/2, y = s < kind.gill ? skinAt(kind, s, b)[1] : 0, arc = b*Math.PI*(g[0] - g[1] + 2*g[2])/4
    const cloud = noise(s*34, b*16, 3)*.5 + noise(s*90, b*40, 7)*.25, silver = species === 'roach' || species === 'bream', gill = kind.gill - .05*(across + .1)**2 + .006*across
    let high = .5
    for (let i = 0; i < 3; i++) out[i] = c.side[i]
    lay(out, c.back, ease(across + .1*cloud, silver ? .42 : .2, .88)); lay(out, c.belly, ease(-across + .12*cloud, silver ? .05 : .3, silver ? .6 : .78))
    if (species === 'perch') for (const [at, wide, fork, lean] of bars) {
      // Each bar parts in two near the back.
      const split = .017*ease(across, .25, .75)*fork, d = s - at - lean*across
      if (Math.abs(d) > .045) continue
      lay(out, c.mark, bump(Math.abs(d) - split, wide*(1 + .5*cloud))*ease(across + .25*cloud, -.55, .05)*.82*ease(s, .24, .28))
    }
    if (species === 'eel') lay(out, c.back, .25*ease(cloud, .1, .4))
    for (const [S, A, r, tone, ring] of bins[Math.min(63, Math.floor(a*64))]) {
      const ds = Math.abs(s - S); if (ds > r*2.2) continue
      const da = Math.abs(arc - A*(g[0] - g[1] + 2*g[2])/4*Math.PI); if (da > r*2.2) continue
      const d = Math.sqrt(ds*ds + da*da)*(1 + .28*noise(s*260, arc*260, S*90))
      if (ring) lay(out, ring, .42*ease(d, r*2.1, r*1.15))
      lay(out, tone, .93*ease(d, r*1.12, r*.78))
    }
    if (kind.scales && s > gill) {
      // Rows of scales with round rear edges, each row half a step from the next.
      const [n, m] = kind.scales, v = b*m, row = Math.floor(v), q = v - row - .5, t0 = (s - .16)/(kind.body - .16)*n + .5*(row & 1), t = t0 - (.42 - 1.7*q*q), k = t - Math.floor(t), room = ease(s - gill, 0, .03)*ease(Math.abs(across), 1, .94)
      high += room*(.34*(1 - k) - .17); const each = noise(Math.floor(t)*3.1, row*5.7, 1)
      const edge = ease(k, .82, .98) + ease(k, .1, 0)*.5
      for (let i = 0; i < 3; i++) out[i] *= 1 + room*((silver ? .2 : .12)*each - (silver ? .42 : .3)*edge + .1*(1 - k))
      const line = .2*ease(s, .5, .22) - .02
      // The sense line: a pore in every scale along the side.
      if (Math.abs(across - line) < .16) { const d = bump(across - line, .035)*room*(.55 + .45*Math.cos(t0*2*Math.PI)); lay(out, dark, .42*d); high -= .15*d }
    }
    if (s < gill + .012) {
      const edge = bump(s - gill, .0032)*ease(across, .78, .5), plate = bump(s - gill*.76 + .035*(across + .25)**2, .0028)*ease(across, .32, .1)*ease(across, -.92, -.7)*ease(s, mouth*.9, mouth*1.15)
      lay(out, dark, .72*edge + .3*plate); high -= .5*edge + .28*plate
      lay(out, c.belly, .22*ease(-across, -.1, .3)*(silver ? 1 : .6)*ease(s, .02, .06))
      // The lips, and the long bone of the upper jaw behind them.
      const line = -drop*(s/mouth)**1.3, on = ease(s, mouth*1.03, mouth*.96), d = y - line, lip = bump(d, .0019)*on, bone = bump(d - .17*mouth*ease(s, mouth*.2, mouth*.8)*Math.sqrt(clamp(1 - ((s - mouth*.72)/(mouth*.3))**2)), .0017)*on*ease(s, mouth*.25, mouth*.5)
      lay(out, dark, .92*lip + .34*bone); high -= .6*lip + .22*bone
      const nose = Math.min(Math.hypot(s - eyeS*.52, y - eyeY*1.12), Math.hypot(s - eyeS*.52 - eyeR*.36, y - eyeY*1.2)); lay(out, dark, .8*ease(nose, .0034, .0018)); high -= .3*ease(nose, .004, .0015)
      const ring = Math.hypot(s - eyeS, y - eyeY); lay(out, dark, .35*bump(ring - eyeR*1.06, eyeR*.14)); high += .25*bump(ring - eyeR*1.28, eyeR*.18)
    }
    const fine = 1 + .1*cloud; for (let i = 0; i < 3; i++) out[i] *= fine
    out[3] = high
  }
  const splashes = Array.from({ length: 34 }, () => [next(), .12 + .8*next(), .5 + .5*next()])
  function fin(part, a, b, out) {
    const f = kind[part], n = f.rays, spread = b > .45 && !f.spiny ? .25*ease(b, .45, .9) : 0, q = Math.abs(a*n - Math.floor(a*n) - .5), ray = part === 'fat' ? 0 : bump(spread ? Math.abs(q - spread) : q, .17), base = c[part]
    for (let i = 0; i < 3; i++) out[i] = base[i]
    const cloud = noise(a*9, b*7, part.length)
    lay(out, c.belly, .22*(1 - ray)*(1 - .5*b)); for (let i = 0; i < 3; i++) out[i] *= .82 + .3*ray + .1*cloud - .2*ease(b, .25, 0)
    if (species === 'perch' && part === 'dorsal') { lay(out, dark, .9*bump(Math.hypot((a - .84)*1.1, (b - .42)*.62), .15)); lay(out, dark, .35*(1 - ray)*ease(b, .2, .9)) }
    if (species === 'perch' && part === 'tail') lay(out, c.back, .5*ease(b, .4, 0))
    if (species === 'bream' || species === 'roach') lay(out, dark, .3*ease(b, .65, 1))
    if (species === 'pike' && part !== 'pectoral' || species === 'trout' && (part === 'dorsal' || part === 'tail' || part === 'fat')) for (const [x, y, k] of splashes) {
      if (species === 'trout' && part === 'tail' && k < .8) continue
      const big = species === 'pike' ? .075 : .038, d = Math.hypot((a - x)*(part === 'fat' ? .5 : 1), (b - y)*.6); if (d < big) lay(out, dark, .62*k*ease(d, big, big*.5))
    }
    if (part === 'fat') lay(out, [.42, .055, .02], .8*ease(b, .6, .95))
    if (species === 'trout' && (part === 'anal' || part === 'pelvic')) lay(out, c.belly, .75*ease(a, .1, .02))
    out[3] = .5 + .3*ray*(1 - .5*b)
  }
  function eye(a, b, out) {
    const x = 2*a - 1, y = 2*b - 1, r = Math.hypot(x, y), turn = Math.atan2(y, x), pupil = .47 + .035*Math.cos(turn)
    for (let i = 0; i < 3; i++) out[i] = c.iris[i]*(1 + .18*noise(turn*6, r*5, 2))
    lay(out, c.mark === c.back ? dark : c.back, .5*ease(y, .25, .85)); lay(out, [.8, .68, .36], .5*bump(r - pupil - .05, .05)); lay(out, [.004, .004, .005], ease(r, pupil + .03, pupil - .03)); lay(out, dark, ease(r, .84, .97))
    out[3] = .5
  }
  return (part, a, b, out) => { if (part === 'body') body(a, b, out); else if (part === 'eye') eye(a, b, out); else fin(part, a, b, out); return out }
}

/** Spots as [s, turn, radius, colour, colour of the ring]. */
function spotsOf(species, next) {
  const tone = hex => new Color(hex).toArray(), list = [], far = (s, t, room) => list.every(q => Math.hypot(q[0] - s, (q[1] - t)*.3) > room)
  const scatter = (n, room, put) => { for (let k = 0, tries = 0; k < n && tries < 4000; tries++) { const one = put(); if (one && far(one[0], one[1], room)) { list.push(one); k++ } } }
  if (species === 'trout') {
    const black = tone(0x191510), red = tone(0xb5301a), halo = tone(0xbfae7c)
    scatter(13, .04, () => [.25 + .57*next(), .47 + .15*next(), .0044 + .0016*next(), red, halo])
    scatter(74, .0185, () => { const s = .1 + .74*next(), t = .06 + .56*next()**1.1; return s < .2 && (t > .45 || t < .12) ? null : [s, t, .0036 + .0028*next(), black, halo] })
  } else if (species === 'pike') {
    const pale = tone(0xb3b272)
    scatter(130, .0215, () => { const s = .2 + .66*next(), t = .14 + .58*next(); return [s, t, .0036 + .0036*next(), pale] })
  }
  return list
}

const pictures = {}
/** The colours and the relief of one kind, painted once. It yields wherever `spent()` is true, see steps.js. */
export function* fishMapSteps(species, spent = never) {
  if (pictures[species]) return pictures[species]
  const paint = painter(species), colour = new Uint8Array(4*WIDE*HIGH), relief = new Uint8Array(4*WIDE*HIGH), high = new Float32Array(WIDE*HIGH).fill(.5), out = [0, 0, 0, 0]
  const code = Uint8Array.from({ length: 4096 }, (_, i) => { const x = i/4095; return Math.round(255*(x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4) - .055)) })
  for (let k = 0; k < WIDE*HIGH; k++) { colour[4*k] = colour[4*k + 1] = colour[4*k + 2] = 90; colour[4*k + 3] = relief[4*k + 3] = 255 }
  for (const [part, [x0, y0, w, h]] of Object.entries(rects)) {
    if (part !== 'body' && part !== 'eye' && !kinds[species][part]) continue
    // Two more pixels all round, so that a small mip never takes in the ground.
    const rim = part === 'body' ? 0 : 2
    for (let j = -rim; j < h + rim; j++) { if (spent()) yield; for (let i = -rim; i < w + rim; i++) {
      const x = x0 + i, y = y0 + j; if (x < 0 || y < 0 || x >= WIDE || y >= HIGH) continue
      paint(part, clamp(i/(w - 1)), clamp(j/(h - 1)), out)
      const k = y*WIDE + x; for (let q = 0; q < 3; q++) colour[4*k + q] = code[Math.round(4095*clamp(out[q]))]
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
