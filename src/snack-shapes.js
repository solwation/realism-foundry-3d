import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chalkStrokes, chalkText, flatten } from './chalk-hand.js'
import { HALF, TAU, clamp, domed, ends, even, lerp, mix, mottle, path, poly, shade, skin, smooth, sweep, tone, v } from './surface.js'

// One piece of each food, in metres and lying as it would on a table: +Y up, its front toward +Z
// and its middle near the origin. Colours are in the vertices, so a bowlful can be one draw call.
const { abs, cos, exp, hypot, max, min, sin, sqrt } = Math

// ---- Crisps ----

const CRISP = { middle: tone(0xe0a63a), pale: tone(0xedc468), edge: tone(0xa85f18), burnt: tone(0x8a4a14) }
/** A thin fried slice: saddled or folded, rippled and blistered, brown at its edge. */
function crisp(random, light) {
  const radius = lerp(.0195, .0255, random()), long = lerp(1.04, 1.24, random()), [f, g, h, m] = [0, 0, 0, 0].map(() => TAU * random())
  // One way it curls up like a shell. The other way it bends a little up or down.
  const curl = lerp(5, 15, random()), sag = lerp(-5, 3, random()), wave = lerp(.0002, .001, random()), dark = random() ** 2, thick = .0006
  const rim = a => radius * (1 + .05 * cos(2 * a + f) + .035 * cos(3 * a + g) + .018 * cos(5 * a + h))
  const lift = (x, z) => curl * x * x + sag * z * z + (light ? 0 : .0011 * (mottle(x + .5 + f, z + .5, .0055) - .5))
  function on(p, r, a) {
    const x = r * long * rim(a) * cos(a), z = -r * rim(a) * sin(a)
    return p.set(x, lift(x, z) + wave * r * r * cos(4 * a + m), z)
  }
  const paint = (t, a, p) => {
    const r = min(1, hypot(p.x / long, p.z) / rim(a)), spot = mottle(p.x + 1 + g, p.z + 1, .004), rough = mottle(p.x + 2, p.z + 2 + h, .011)
    let c = mix(CRISP.middle, CRISP.pale, spot * .8)
    c = mix(c, CRISP.edge, clamp(smooth(.72, 1.02, r + .22 * (rough - .5)) * lerp(.55, 1, dark) + .3 * dark * smooth(.6, .9, rough)))
    return mix(c, CRISP.burnt, .5 * dark * smooth(.9, 1.02, r) * smooth(.4, .7, rough))
  }
  // The light one is a single sheet, seen from both sides.
  if (light) return skin((p, t, a) => on(p, t, a), [0, .6, 1], 7, paint).translate(0, -.002, 0)
  const rows = [0, .1, .2, .3, .38, .44, .48, .5, .52, .56, .62, .75, 1]
  return skin((p, t, a) => {
    const r = clamp(1 - abs(2 * t - 1)), side = t < .5 ? 1 : -1
    on(p, r, a)
    p.y += side * thick * sqrt(max(0, 1 - r ** 12))
    return p
  }, rows, 22, paint).translate(0, -.002, 0)
}

// ---- Nuts ----

const NUT = {
  almond: [tone(0x9a5a2b), tone(0x5f3115)], hazelnut: [tone(0xa9652f), tone(0x6d3a18)], cashew: [tone(0xe8c48a), tone(0xc08a45)], peanut: [tone(0xd9a659), tone(0xa86a2a)],
  cap: tone(0xd8b98c)
}
/** An almond, hazelnut, cashew or peanut. */
function nut(random, light, i) {
  const kind = ['almond', 'peanut', 'hazelnut', 'cashew'][i % 4], k = lerp(1, 1.16, random()), turn = TAU * random(), [fresh, dark] = NUT[kind]
  const warm = lerp(.86, 1.12, random())
  const kinds = {
    almond: { length: .023, size: t => { const r = sin(Math.PI * t ** .78) ** .72; return [.0066 * r, .0042 * r] } },
    hazelnut: { length: .0148, size: t => { const r = sqrt(max(0, 1 - (2 * t - 1) ** 2)) * (1 - .1 * t); return [.0074 * r, .0072 * r] } },
    peanut: { length: .0165, size: t => { const r = sin(Math.PI * t) ** .55 * (1 - .12 * t); return [.0049 * r, .0046 * r] } },
    // Bent like a kidney, thicker at one end.
    cashew: { length: .031, bend: 2.5, size: t => { const r = ends(t, .22, .3) * lerp(1.12, .8, t); return [.0052 * r, .0049 * r] } }
  }
  const { length, bend = 0, size } = kinds[kind], R = bend && length / bend
  return sweep({
    line: (p, t) => bend ? p.set(R * sin(bend * (t - .5)), 0, R * (cos(bend * (t - .5)) - .75)) : p.set(length * (t - .5), 0, 0),
    size: (t, a) => {
      const ridge = light ? 1 : kind === 'almond' ? 1 + .035 * cos(9 * a + turn) * sin(Math.PI * t) : 1 + .05 * (mottle(t * .03 + i, a * .004, .003) - .5)
      // Two halves meet along a peanut.
      const seam = light || kind !== 'peanut' ? 1 : 1 - .1 * exp(-((sin(a) / .13) ** 2))
      return size(t).map(r => r * k * ridge * seam)
    },
    rows: light ? kind === 'cashew' ? [0, .3, .7, 1] : kind === 'almond' ? [0, .46, 1] : [0, .2, .8, 1] : domed(kind === 'cashew' ? 14 : 10), sides: light ? kind === 'almond' ? 6 : 4 : 14,
    paint: (t, a) => {
      const streak = kind === 'almond' ? .5 + .5 * cos(9 * a + turn + 2 * t) : 0
      let c = mix(fresh, dark, clamp(.25 * streak + .6 * mottle(t * .02 + i * .07, a * .003 + i, .004) + .35 * (1 - ends(t, .25))))
      if (kind === 'hazelnut') c = mix(c, NUT.cap, smooth(.2, .08, t))
      return shade(c, warm)
    }
  })
}

// ---- Bread ----

const CRUST = { top: tone(0x8a3d10), side: tone(0xb8621f), under: tone(0xc98a42), split: tone(0xe8c48c), salt: tone(0xfbf8f0) }
const ARM = .037, BELLY = .098
// Half a pretzel one unit wide, x to its side, y up in the picture and z out of it.
const half = [[0, -.33, 0], [.2, -.31, 0], [.4, -.18, 0], [.475, .02, 0], [.42, .22, 0], [.27, .315, 0], [.13, .26, .015]]
const TWIST = { from: .17, to: -.075, off: ARM * 1.16, z: .06 }
/** The middle of a thin peg that a pretzel hangs on, under its twist, from its own middle and as a share of its width. */
export const pegOf = -.109
/** A pretzel 100 mm wide: a thick belly that split in the oven, and thin arms twisted round each other. */
function pretzel(random, light) {
  const wide = .1
  const twist = [0, .25, .5, .75, 1].map(t => [TWIST.off * cos(TAU * t), lerp(TWIST.from, TWIST.to, t), TWIST.z + TWIST.off * sin(TAU * t)])
  const right = [...half, ...twist, [.115, -.17, .085], [.2, -.255, .098], [.245, -.31, .07]]
  // The other arm is half a turn on around the same twist.
  const other = twist.map(([x, y, z]) => [-x, y, 2 * TWIST.z - z])
  const left = [...half.map(([x, y, z]) => [-x, y, z]), ...other, [-.115, -.17, .085], [-.2, -.255, .098], [-.245, -.31, .07]]
  const line = path([...left.toReversed(), ...right.slice(1)].map(([x, y, z]) => [x * wide, y * wide, z * wide])), turn = TAU * random()
  const thick = t => { const s = abs(2 * t - 1); return lerp(ARM, BELLY, smooth(.62, 0, s) ** 1.25) }
  // Out from the picture is 1 at the front. The cut runs along the belly, below its middle.
  const cut = (t, a) => smooth(light ? .14 : .125, .06, abs(t - .5)) * smooth(light ? 1.1 : .44, light ? .3 : .27, 2 * abs(sin((a - 1.02) / 2)))
  const g = sweep({
    line, up: v(0, 0, 1),
    size: (t, a) => {
      const r = thick(t) * wide * ends(t, .022) * (light ? 1 : 1 + .03 * (mottle(t * .3 + turn, a * .004, .008) - .5) + .035 * cut(t, a)), flat = lerp(1, .86, smooth(.6, .2, abs(2 * t - 1)))
      return [r, r * flat]
    },
    rows: light ? even(44) : even(150), sides: light ? 6 : 18,
    paint: (t, a, p, n) => {
      const c = mix(mix(CRUST.under, CRUST.side, smooth(-.8, -.1, n.z)), CRUST.top, smooth(-.1, .7, n.z + .5 * (mottle(p.x + 1, p.y + 1, .009) - .5)))
      return mix(c, CRUST.split, cut(t, a) * lerp(.75, 1, mottle(p.x + 3, p.y + 3, .002)))
    }
  })
  // Coarse salt, held by the crust on the front and thickest on the arms.
  const parts = [g], { position, normal } = g.attributes, grains = light ? 20 : 46
  for (let k = 0, tries = 0; k < grains && tries < 2000; tries++) {
    const j = Math.floor(position.count * random())
    if (normal.getZ(j) < .45 || g.attributes.color.getZ(j) > .1) continue
    const r = wide * lerp(.009, .017, random())
    parts.push(crystal(r, random, light).translate(position.getX(j) + normal.getX(j) * r * .45, position.getY(j) + normal.getY(j) * r * .45, position.getZ(j) + normal.getZ(j) * r * .45))
    k++
  }
  const all = mergeGeometries(parts)
  all.computeBoundingBox()
  return all.translate(0, 0, -all.boundingBox.min.z).rotateX(-HALF)
}

// A grain of salt, a cube with its corners knocked off. The light one has three sides.
function crystal(r, random, light) {
  const spin = TAU * random(), lean = random()
  return skin((p, t, a) => {
    const w = light ? r * (1 - t) : t === 0 || t === 1 ? 0 : r
    return p.set(w * cos(spin - a), w * sin(spin - a), r * (light ? 1.5 * t - .5 : 1.8 * clamp(t, .12, .88) - .9)).applyAxisAngle(v(1, 0, 0), light ? 0 : lean)
  }, light ? [0, 1] : [0, .15, .85, 1], light ? 3 : 4, () => CRUST.salt)
}

const BUN = { crown: tone(0xc26d14), side: tone(0xe6a01f), fold: tone(0xf2c04a), raisin: tone(0x24120e) }
/** A saffron bun: an S of risen dough curled in at both ends, with a raisin pressed into each curl. */
function bun(random, light) {
  const wide = .0172, thick = .0098, k = lerp(1.04, 1.14, random()), turn = TAU * random()
  const arm = Array.from({ length: 14 }, (_, i) => {
    const s = (i + 1) / 14, a = Math.PI * (1 - 2.25 * s), r = wide * (1 - .64 * s)
    return [wide + r * cos(a), .0015 * s, r * sin(a) * 1.06]
  })
  const line = path([...arm.map(([x, y, z]) => [-x, y, -z]).toReversed(), [0, 0, 0], ...arm])
  const dough = sweep({
    line, up: v(0, 1, 0),
    size: (t, a) => {
      const r = thick * lerp(.62, 1.08, sin(Math.PI * t) ** .8) * ends(t, .05)
      return [r, r * (sin(a) < 0 ? .72 : 1) * (light ? 1 : 1 + .04 * (mottle(t * .2 + turn, a * .004, .01) - .5))]
    },
    rows: light ? even(13) : even(72), sides: light ? 5 : 16,
    paint: (t, a, p, n) => {
      // Brown where the oven reached it, yellow down in the folds.
      const c = mix(BUN.fold, BUN.side, smooth(-.3, .35, n.y))
      return mix(c, BUN.crown, .85 * smooth(.45, 1, n.y + .5 * (mottle(p.x + 1 + turn, p.z + 1, .012) - .5)))
    }
  })
  const raisins = [-1, 1].map(s => sweep({
    line: (p, t) => p.set(s * wide * 1.02 + .0085 * (t - .5), .0094 + (light ? 0 : .0006 * sin(9 * t)), 0),
    size: (t, a) => [.0036, .0028].map(r => r * sqrt(max(0, 1 - (2 * t - 1) ** 2)) * (light ? 1 : 1 + .13 * cos(5 * a + 7 * t + turn))),
    rows: light ? [0, .5, 1] : domed(9), sides: light ? 4 : 15, paint: () => BUN.raisin
  }))
  return mergeGeometries([dough, ...raisins]).rotateY(turn).scale(k, k, k)
}

// ---- Gingerbread ----

const CAKE = { face: tone(0x74401d), pale: tone(0x8a5028), edge: tone(0x4c260f), hole: tone(0x2a140a), sugar: tone(0xf8f3e8), petal: tone(0xd23a4a), heart: tone(0xf0b52e), leaf: tone(0x4f8a3a) }
// A written hand for icing: small letters in the chalk hand's notation, two units further up the page.
const SMALL = {
  a: '~35 36 06 02 32 35|36 33 42', b: '08 02|~05 36 42 02 02', c: '~35 26 06 02 32 33', d: '~35 36 06 02 32 35|38 33 42', e: '~04 34 36 06 02 32 33',
  f: '~38 18 16 12|05 25', g: '~35 36 06 02 32 35|~36 31 20 00 01', h: '08 02|~05 26 35 32', i: '05 02|07 07', j: '~15 11 00|17 17', k: '08 02|25 03|13 32', l: '~08 03 12 22',
  m: '05 02|~05 16 24 22|~24 36 44 42', n: '05 02|~05 26 35 32', o: '~26 06 02 32 36 26', p: '06 00|~05 36 42 02 02', q: '~35 36 06 02 32 35|36 30 41', r: '06 02|~04 16 26 25',
  s: '~35 26 06 04 34 32 02 03', t: '~18 13 12 32|06 26', u: '~06 03 02 32 35|36 32', v: '06 12 26', w: '06 12 24 32 46', x: '06 32|36 02', y: '~06 03 13 35|~36 31 20 00', z: '06 36 02 32'
}
const stroke = run => { const round = run[0] === '~'; return { round, points: (round ? run.slice(1) : run).split(' ').map(p => [+p[0], +p[1] - 2]) } }

/** A word as it would be piped: capitals and signs from the chalk hand, small letters of its own. */
export const icingText = text => [...text.normalize('NFC')].filter(c => c === ' ' || chalkText(c)).join('').replace(/ +/g, ' ').trim()
function icing(text) {
  const strokes = []
  let x = 0, middle = 0
  for (const c of text.normalize('NFD')) {
    if (c === ' ') { x += 2; continue }
    const mark = /\p{M}/u.test(c), own = mark ? chalkStrokes('I' + c).strokes[0].slice(1) : SMALL[c]?.split('|').map(stroke) ?? chalkStrokes(chalkText(c)).strokes.flat()
    const width = max(0, ...own.flatMap(s => s.points.map(p => p[0])))
    // Dots and rings sit over the middle of their letter, lower over a small one.
    for (const s of own) strokes.push({ round: s.round, points: s.points.map(p => mark ? [p[0] + middle.x, p[1] + middle.y] : [p[0] + x, p[1]]) })
    if (mark) continue
    middle = { x: x + width / 2, y: SMALL[c] ? -1.6 : 0 }
    x += width + 1.25
  }
  return { strokes, width: x - 1.25 }
}

const outline = a => [(16 * sin(a) ** 3) / 32, (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a) + 2.5) / 32]
/** The heart's holes for its ribbon, from its middle, and its face over its back, as shares of its width. */
export const HEART = { hole: [.27, .27], face: .1, foot: .453125 }
// The outline from a line around the middle to the far edge.
function heart(random, light, i, { word = 'Prost', wide = .2 } = {}) {
  const parts = [], turn = 9 * random(), face = HEART.face
  // From the middle of the face, over a risen shoulder and down to the flat back.
  const rows = light ? [[0, face], [.88, face], [.975, .078], [1, .035], [.97, 0]] : [...[0, .1, .2, .3, .4, .5, .6, .7, .8].map(r => [r, face]), [.88, .0985], [.94, .092], [.975, .078], [.995, .055], [1, .035], [.99, .012], [.965, 0], [0, 0]]
  const last = rows.length - 1
  parts.push(skin((p, t, a) => {
    const x = clamp(t) * last, k = min(last - 1, Math.floor(x)), r = lerp(rows[k][0], rows[k + 1][0], x - k), z = lerp(rows[k][1], rows[k + 1][1], x - k), [u, w] = outline(-a)
    return p.set(u * r, w * r, z + (light || t > .5 ? 0 : .0014 * (mottle(u * r + 3 + turn, w * r + 3, .09) - .5)))
  }, even(last), light ? 32 : 96, (t, a, p, n) => {
    const r = p.z > .001 ? rows[Math.round(t * last)][0] : 1
    const c = mix(mix(CAKE.face, CAKE.pale, mottle(p.x + 5 + turn, p.y + 5, .07)), CAKE.edge, clamp(smooth(.8, 1, r) * .8 + .35 * smooth(.6, .8, mottle(p.x + 7, p.y + 7 + turn, .02))))
    return n.z < -.5 ? CAKE.edge : c
  }))
  const up = v(0, 0, 1)
  // Icing out of a bag: round on top, flat where it lies, with blunt ends.
  function pipe(line, r, rows, sides, colour = CAKE.sugar, closed = false) {
    // Three sides stand on a flat one and are a little wider for it.
    const three = sides === 3, k = three ? 1.25 : 1
    parts.push(sweep({ line, up, rows: even(rows), sides, spin: three ? HALF : 0, paint: (t, a, p, n) => shade(colour, lerp(.8, 1, smooth(-.3, .5, n.z))),
      size: t => { const s = k * r * (closed || light ? 1 : max(.35, ends(t, min(.5, r / line.long)))); return [s, s * .92] } }))
  }
  // The edge keeps its distance to the outline and waves in and out.
  const waves = light ? 16 : 30, around = Array.from({ length: 721 }, (_, k) => outline(TAU * k / 720)), far = [0]
  for (let k = 1; k <= 720; k++) far.push(far[k - 1] + hypot(around[k][0] - around[k - 1][0], around[k][1] - around[k - 1][1]))
  const edge = []
  let tip = false
  for (let i = 0, k = 1, n = waves * (light ? 2 : 6); i < n; i++) {
    while (far[k] < far[720] * i / n) k++
    const [x, y] = around[k], [a, b] = [around[(k + 716) % 720], around[(k + 4) % 720]], l = hypot(b[0] - a[0], b[1] - a[1]), d = .066 - (light ? .019 : .013) * cos(TAU * waves * i / n)
    const q = [x - d * (a[1] - b[1]) / l, y - d * (b[0] - a[0]) / l, face + .004]
    // Not across the middle, where both sides meet.
    if (i && q[0] * x < .004 * abs(x)) continue
    if (x < 0 && !tip) tip = edge.push([0, -.338, face + .004])
    edge.push(i ? q : [0, y - .062, face + .004])
  }
  pipe(light ? poly([...edge, edge[0]]) : path(edge, true), .0135, light ? edge.length : waves * 12, light ? 3 : 9, CAKE.sugar, true)

  const { strokes, width } = icing(word)
  if (strokes.length) {
    const scale = min(.64 / max(1, width), .046), tall = 6 * scale
    for (const s of strokes) {
      const points = flatten(s, light ? 2 : 6).map(([x, y]) => { const u = (x - width / 2) * scale; return [u, y * scale - tall / 3 + .03 + .03 * cos(2.4 * u), face + .006] })
      // A dot is a very short line.
      if (points.length === 2 && points[0][0] === points[1][0] && points[0][1] === points[1][1]) points[1][1] += .006
      const line = light ? poly(points) : path(points), r = clamp(scale * .42, .006, .0165)
      pipe(line, r, light ? points.length - 1 : max(8, Math.round(line.long / .006)), light ? 3 : 8)
    }
  }
  // An iced flower with two leaves under the word, and dots beside it.
  const drop = (x, y, r, colour, flat = .6, angle = 0, long = 1) => parts.push(skin((p, t, a) => {
    const b = HALF * (1 - t), w = t >= 1 ? r * long : 0, q = r * cos(b)
    p.set((w || q * long) * cos(a), (t >= 1 ? r : q) * sin(a), t >= 1 ? 0 : flat * r * sin(b))
    if (t <= 0) p.set(0, 0, flat * r)
    return p.applyAxisAngle(up, angle).add(v(x, y, face - .002))
  }, light ? [0, 1] : [0, .25, .5, .75, 1], light ? 6 : 14, (t, a, p, n) => shade(colour, lerp(.78, 1, smooth(0, .7, n.z)))))
  for (const s of [-1, 1]) {
    drop(s * .078, -.176, .013, CAKE.leaf, .7, s * .5, 2.3)
    if (!light) for (const [x, y, r] of [[.142, -.142, .0085], [.178, -.108, .0065]]) drop(s * x, y, r, CAKE.sugar, .8)
  }
  for (let k = 0; k < 5; k++) drop(.031 * sin(TAU * k / 5), -.19 + .031 * cos(TAU * k / 5), .02, CAKE.petal)
  drop(0, -.19, .0135, CAKE.heart, 1.5)
  // The holes for the ribbon, edged with icing.
  for (const s of [-1, 1]) {
    const [x, y] = HEART.hole
    parts.push(skin((p, t, a) => p.set(s * x + .026 * t * cos(a), y + .026 * t * sin(a), face + .003), [0, 1], light ? 6 : 16, () => CAKE.hole))
    const ring = (p, t) => p.set(s * x + .028 * cos(TAU * t), y + .028 * sin(TAU * t), face + .003)
    pipe(Object.assign(ring, { long: .176 }), .0085, light ? 6 : 28, light ? 3 : 8, CAKE.sugar, true)
  }
  return mergeGeometries(parts).scale(wide, wide, wide).rotateX(-HALF)
}

/** The ribbon of a hanging heart: through both holes, across its back and up to one point. The heart's foot is at Y = 0. */
export function ribbon(wide, light, colour) {
  const [x, y] = HEART.hole, base = tone(colour), top = 1.42
  const side = [[0, .28, -.022], [.12, .275, -.022], [.235, .272, -.018], [x, .27, .03], [.268, .285, .122], [.25, .34, .128], [.2, .48, .1], [.09, .74, .055], [.012, .93, .04]]
  const points = [...side.map(([a, b, c]) => [-a, b, c]).toReversed().slice(0, -1), ...side]
  const line = path(points.map(([a, b, c]) => [a, b + HEART.foot, c]))
  const g = skin((p, t, a) => {
    const at = line(v(), t), way = line(v(), min(1, t + 1e-3)).sub(line(v(), max(0, t - 1e-3))).normalize()
    // It lies flat on the cake and turns on edge toward the nail.
    const out = v(0, .05, 1).addScaledVector(way, -way.z).normalize(), across = v().crossVectors(way, out).normalize()
    // Its corners lie on the flat sides, which keeps those flat.
    const b = a + HALF / 2 + .03 * cos(2 * a), c = cos(b), s = sin(b), box = 1 / max(abs(c), abs(s)), middle = smooth(.1, 0, abs(t - .5))
    return p.copy(at).addScaledVector(across, .034 * clamp(c * box, -1, 1) * lerp(1, .8, middle)).addScaledVector(out, .0016 * clamp(s * box, -1, 1))
  }, light ? [0, .16, .27, .325, .36, .42, .58, .64, .675, .73, .84, 1] : even(90), 4, (t, a, p, n) => shade(base, lerp(.62, 1.05, smooth(-.2, .8, n.z))))
  return g.scale(wide, wide, wide)
}

// ---- Crayfish ----

const SHELL = { red: tone(0xae2a0e), dark: tone(0x6e1307), pale: tone(0xd9662c), tip: tone(0x5a1008), eye: tone(0x0c0806) }
/** A boiled crayfish: carapace with its groove and beak, a tail curled under with its fan, two claws, eight legs and feelers. */
function crayfish(random, light) {
  const parts = [], thin = [], turn = 40 * random(), open = lerp(.16, .34, random())
  const paint = (t, a, p, n) => {
    const spot = mottle(p.x + 1 + turn, p.z + p.y + 1, .0035)
    return mix(mix(SHELL.pale, SHELL.red, smooth(-.75, .1, n.y + .3 * (spot - .5))), SHELL.dark, .6 * smooth(.35, .95, n.y) * smooth(.3, .75, spot))
  }
  const body = (line, size, rows, sides, colour = paint, list = parts, up) => list.push(sweep({ line, size, rows, sides, paint: colour, up }))
  // The head is at +X. A groove crosses the shell and a fine seam runs back from it.
  const groove = (t, a) => light ? 0 : .07 * exp(-(((t - .5 - .07 * abs(cos(a))) / .022) ** 2)) + .04 * exp(-((cos(a) / .07) ** 2)) * smooth(.5, .4, t) * (sin(a) > 0)
  body((p, t) => p.set(lerp(-.019, .029, t), .0005 + .001 * t, 0), (t, a) => {
    const r = min(1, sqrt(max(0, 1 - max(0, .16 - t) ** 2 / .0256)) ) * (t < .16 ? .82 + 1.125 * t : 1) * sqrt(max(0, 1 - max(0, (t - .45) / .55) ** 2.1))
    return [.0113 * r * (1 - groove(t, a)), .0105 * r * (1 - groove(t, a)) * (sin(a) < 0 ? .8 : 1)]
  }, light ? [0, .06, .25, .5, .82, 1] : [0, .015, .05, .1, .16, .27, .4, .45, .48, .5, .52, .55, .62, .72, .82, .9, .96, 1], light ? 8 : 18,
  (t, a, p, n) => light ? paint(t, a, p, n) : mix(paint(t, a, p, n), SHELL.dark, clamp(9 * groove(t, a))))
  // The beak between the eyes.
  body((p, t) => p.set(lerp(.022, .0385, t), lerp(.0068, .0078, t), 0), t => [.0036 * (1 - t) ** .8, .0017 * (1 - t) ** .7], light ? [0, 1] : [0, .3, .6, .85, 1], light ? 3 : 8)

  // The tail: six overlapping plates on a line that curls down and under.
  const bend = 2, R = .024, tail = (p, t) => { const a = bend * t ** 1.15; return p.set(-.0115 - R * sin(a), -.0005 - R * .42 * (1 - cos(a)), 0) }
  const PLATES = 6, plate = t => (t * PLATES) % 1
  // Its back is where cos a is 1.
  body(tail, (t, a) => {
    const r = lerp(.0101, .0062, t) * (t > .985 ? .6 : 1), lip = light ? 0 : .13 * (plate(min(t, .9999)) - .5) * smooth(-.6, -.2, cos(a))
    return [r * (1 + lip) * (cos(a) < 0 ? .62 : .92), r * 1.04 * (1 + lip)]
  }, light ? [0, .16, .34, .52, .76, 1] : Array.from({ length: PLATES * 5 + 1 }, (_, k) => { const f = [0, .08, .4, .75, .97][k % 5]; return min(1, (Math.floor(k / 5) + f) / PLATES) }), light ? 8 : 16,
  (t, a, p, n) => { const c = mix(SHELL.pale, SHELL.red, smooth(-.6, .3, cos(a))); return mix(c, plate(min(t, .9999)) > .85 ? SHELL.pale : SHELL.dark, light ? .15 : plate(min(t, .9999)) > .85 ? .45 : .5 * smooth(.5, 0, plate(min(t, .9999))) * smooth(0, .9, cos(a))) }, parts, v(0, 0, 1))
  const end = tail(v(), 1), before = tail(v(), .985), way = end.clone().sub(before).normalize(), lie = v(0, 0, 1).cross(way).normalize()
  for (const [k, fan] of [0, -.5, .5, -1, 1].entries()) {
    const to = way.clone().applyAxisAngle(lie, .85 * fan), long = lerp(.0135, .0118, abs(fan))
    body((p, t) => p.copy(end).addScaledVector(way, -.002).addScaledVector(lie, -.0004 * k).addScaledVector(to, long * t), t => [.0046 * min(1, .35 + 1.3 * t) * ends(t, .04, .35), .00065 * ends(t, .1)],
      light ? [0, .62, 1] : domed(6), light ? 4 : 10, (t, a, p, n) => mix(SHELL.red, SHELL.pale, smooth(.55, 1, t)), parts, lie)
  }

  for (const s of [-1, 1]) {
    // A claw: a jointed arm, a swollen palm and two hooked fingers.
    const z = lerp(.0195, .0235, random()), x = lerp(.041, .046, random()), aim = -s * lerp(.05, .3, random())
    const arm = path([[.017, -.003, s * .0075], [.0255, -.0015, s * .0165], [.034, .0005, s * z], [x, .0005, s * z]])
    body(arm, t => { const r = lerp(.002, .0034, t) * (light ? 1 : 1 + .16 * abs(cos(3 * Math.PI * t))) * ends(t, .06); return [r, r] }, light ? [0, .35, .7, 1] : even(15), light ? 4 : 8)
    const to = v(cos(aim), .02, sin(aim)).normalize(), side = v(-to.z, 0, to.x), foot = v(x - .001, .0005, s * z)
    const along = (d, w, h = 0) => foot.clone().addScaledVector(to, d).addScaledVector(side, w).add(v(0, h, 0)).toArray()
    body(path([along(0, 0), along(.01, 0), along(.0205, 0)]), t => { const r = sin(Math.PI * clamp(.1 + .8 * t ** .85)) ** .8 * ends(t, .12); return [.0068 * r, .0043 * r] }, light ? [0, .2, .65, 1] : domed(9), light ? 5 : 12)
    for (const f of [-1, 1]) {
      const wide = f * s < 0 ? open : .1
      const finger = path([along(.016, f * .0031), along(.024, f * (.0042 + .011 * wide)), along(.031, f * (.0034 + .02 * wide)), along(.0365, f * (.0008 + .024 * wide))])
      body(finger, (t, a) => { const r = .0029 * (1 - t) ** .55 * ends(t, .12, .001) * (light ? 1 : 1 + .1 * cos(26 * t) * (cos(a) * f > .3)); return [r, r * .9] }, light ? [0, .4, 1] : even(10), light ? 4 : 8,
        (t, a, p, n) => mix(paint(t, a, p, n), SHELL.tip, .8 * smooth(.72, 1, t)))
    }
    // Walking legs, folded close.
    for (let k = 0; k < 4; k++) {
      const at = .0125 - .0072 * k, reach = lerp(.0168, .0185, random())
      const leg = path([[at, -.0045, s * .007], [at + .002, .0008, s * (reach - .004)], [at + .0005, -.0045, s * reach], [at - .006 - .002 * random(), -.0082, s * (reach + .0015)]])
      body(leg, t => { const r = lerp(.0014, .0004, t) * (light ? 1 : 1 + .2 * abs(cos(3 * Math.PI * t))) * ends(t, .05); return [r, r] }, light ? [0, .5, 1] : even(9), light ? 3 : 5)
    }
    body(path([[.0245, .0045, s * .004], [.0285, .0062, s * .0072]]), t => { const r = .0019 * ends(t, .3, .45) * lerp(.7, 1.1, t); return [r, r] }, light ? [0, .6, 1] : domed(7), light ? 4 : 10, t => t > .4 ? SHELL.eye : SHELL.red)
    // Feelers, long and thin.
    const sway = random()
    body(path([[.0285, .003, s * .0035], [.041, .0125, s * .012], [.05, .0165, s * lerp(.024, .032, sway)], [.047, .0145, s * lerp(.042, .055, sway)]]), t => { const r = lerp(.0009, .00025, t ** .5); return [r, r] }, light ? [0, .3, .65, 1] : even(12), light ? 3 : 4, () => SHELL.dark, thin)
  }
  // What a heap rests on is the body. The feelers bend out of the way.
  const solid = parts.reduce((n, g) => n + g.index.count, 0), all = mergeGeometries([...parts, ...thin])
  all.userData.solid = solid
  return all
}

const DILL = { stalk: tone(0x6f8f3a), ray: tone(0x86a044), seeds: [tone(0xb8b04a), tone(0x97a43c), tone(0xa89a3e)] }
/** A crown of dill on its stalk from foot to top: fine rays, each with a tuft of seeds. */
export function dillCrown(random, light, foot, top) {
  const parts = [], bow = v(...foot).lerp(v(...top), .55).add(v(0, .006, 0)), up = v(.3, .2, .9)
  const tube = (points, r, rows, sides, colour) => parts.push(sweep({ line: path(points), up, size: t => [r, r].map(x => x * lerp(1, .75, t)), rows: even(rows), sides, paint: () => colour }))
  tube([foot, bow.toArray(), top], .0014, light ? 3 : 14, light ? 3 : 7, DILL.stalk)
  const way = v(...top).sub(bow).normalize(), side = v(0, 1, 0).cross(way).normalize(), out = way.clone().cross(side), rays = light ? 9 : 17
  const place = (at, h, w, d) => at.clone().addScaledVector(way, h).addScaledVector(side, w).addScaledVector(out, d)
  for (let i = 0; i < rays; i++) {
    const a = 2.399963 * i, r = .029 * sqrt((i + .5) / rays), tip = place(v(...top), .023 - 9 * r * r, r * cos(a), r * sin(a))
    tube([top, place(v(...top), .014, r * .45 * cos(a), r * .45 * sin(a)).toArray(), tip.toArray()], .0005, light ? 1 : 5, 3, DILL.ray)
    const tufts = light ? 1 : 6
    for (let k = 0; k < tufts; k++) {
      const q = light ? tip : place(tip, .0014 * (k % 2), .0034 * cos(TAU * k / tufts) * (k > 0), .0034 * sin(TAU * k / tufts) * (k > 0)), c = DILL.seeds[Math.floor(3 * random())]
      const s = light ? .0042 : .0017
      parts.push(skin((p, t, a) => p.set(s * sin(Math.PI * clamp(t)) * cos(a), s * (light ? .6 : 1.1) * cos(Math.PI * clamp(t)), -s * sin(Math.PI * clamp(t)) * sin(a)).add(q), light ? [0, .5, 1] : [0, .3, .7, 1], light ? 5 : 6, () => c))
    }
  }
  return mergeGeometries(parts)
}

export const shapes = { crisps: crisp, nuts: nut, pretzels: pretzel, heart, buns: bun, crayfish }
