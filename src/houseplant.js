import { DoubleSide, Group, IcosahedronGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from './noise.js'
import { across, blade, facing, fleshy, fan, near, outline, Sprout, stalk, torn, towards, veined } from './houseplant-parts.js'
import { finishes, material } from './materials.js'
import { turn } from './mug.js'
import { clamp, lerp, mix, mottle, shade, skin, smooth, tone, v } from './surface.js'
import { swaying } from './sway.js'
export { swaying, swayAt } from './sway.js'

const { abs, cos, floor, hypot, max, min, PI, sin, sqrt, tanh } = Math, TAU = 2 * PI, GOLDEN = 2.399963

/** Every species: `pot` is its usual pot's width and `reach` how far from the middle it grows, in metres, and `gloss` the roughness of its leaves. */
export const houseplants = {
  pelargonium: { pot: .14, reach: .17, gloss: .78, flower: 'red' },
  orchid: { pot: .13, reach: .24, gloss: .42, flower: 'white' },
  violet: { pot: .11, reach: .13, gloss: .92, flower: 'purple' },
  cactus: { pot: .13, reach: .09, gloss: .7, flower: 'pink' },
  ivy: { pot: .13, reach: .2, gloss: .5 },
  basil: { pot: .13, reach: .15, gloss: .48 },
  monstera: { pot: .17, reach: .34, gloss: .4 },
  pothos: { pot: .14, reach: .22, gloss: .36 },
  fern: { pot: .15, reach: .34, gloss: .68 },
  olive: { pot: .16, reach: .17, gloss: .6 },
  zz: { pot: .2, reach: .36, gloss: .28 },
  agave: { pot: .3, reach: .36, gloss: .62 },
  banana: { pot: .28, reach: .5, gloss: .42 },
  yucca: { pot: .24, reach: .38, gloss: .5 },
  fanpalm: { pot: .32, reach: .6, gloss: .58 }
}
/** Petals, and what is at their middle: an eye, a lip or a shade. `natural` is the species' own and `none` leaves the plant out of bloom. */
export const flowerColours = {
  red: [0xc8171f, 0x8c0d18], pink: [0xe4659a, 0xb02a68], coral: [0xee6a48, 0xc23a2a], white: [0xf6f2ee, 0xc9397f], purple: [0x6a3aa8, 0x4a2380], magenta: [0xb82f86, 0x7c1560]
}
const limits = { size: [.6, 1.6], pot: [.08, .7], wall: [.04, 2], ledge: [.04, 2], drop: [0, 1.2] }
const known = new Set(['species', 'flower', 'finish', 'base', 'seed', 'detail', ...Object.keys(limits)])
const TIERS = { full: { fine: true, share: 1, sides: 56, stem: 6 }, medium: { fine: true, share: .45, sides: 24, stem: 5 }, light: { fine: false, share: 1, sides: 14, stem: 3 } }
const SOIL = [tone(0x1c120b), tone(0x38261a)]

// The pot's line from the middle of its underside, round its lip and down to the soil, in shares of its half width.
const POTS = {
  // A thrown flowerpot with a thick collar.
  terracotta: { line: [[0, .02], [.6, .02], [.655, 0], [.68, .025], [.86, 1.2], [.872, 1.225], [.975, 1.235], [.99, 1.26], [1, 1.66], [.985, 1.69], [.945, 1.7], [.915, 1.685], [.9, 1.64], [.885, 1.5]], soil: 1.56, wide: .892 },
  // A straight cover pot with a soft foot and a thin lip.
  plain: { line: [[0, .03], [.66, .03], [.7, 0], [.76, .02], [.8, .09], [.9, .8], [.97, 1.6], [1, 1.72], [.99, 1.745], [.965, 1.75], [.945, 1.735], [.93, 1.66], [.91, 1.45]], soil: 1.56, wide: .92 },
  // A turned metal planter with a round belly.
  belly: { line: [[0, .02], [.58, .02], [.62, 0], [.65, .03], [.69, .14], [.82, .36], [.95, .68], [1, .96], [.97, 1.22], [.87, 1.46], [.81, 1.6], [.815, 1.68], [.87, 1.76], [.875, 1.785], [.855, 1.8], [.83, 1.79], [.79, 1.7], [.77, 1.5]], soil: 1.58, wide: .782 }
}
const clay = { color: 0xb5623c, roughness: .92, metalness: 0 }, copper = { color: 0xb77550, roughness: .42, metalness: 1 }
/** The finishes a pot can have: terracotta, copper, or one of Foundry's own. */
export const potFinishes = ['terracotta', 'copper', ...Object.keys(finishes).filter(f => !['glass', 'velvet', 'walnut', 'mahogany'].includes(f))]
const formOf = finish => POTS[finish === 'terracotta' ? 'terracotta' : ['copper', 'brass', 'gilt', 'steel'].includes(finish) ? 'belly' : 'plain']

function rounded(points, fine) {
  if (!fine) return points
  const out = [points[0]]
  for (let i = 1; i < points.length - 1; i++) { const [a, b, c] = [points[i - 1], points[i], points[i + 1]], k = .28; out.push([lerp(b[0], a[0], k), lerp(b[1], a[1], k)], [(a[0] * .14 + b[0] * 1.72 + c[0] * .14) / 2, (a[1] * .14 + b[1] * 1.72 + c[1] * .14) / 2], [lerp(b[0], c[0], k), lerp(b[1], c[1], k)]) }
  return [...out, points.at(-1)]
}
function turned(points, radius, sides) {
  const line = points.map(([r, y], i) => {
    const a = points[max(0, i - 1)], b = points[min(points.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [r * radius, y * radius, i ? (b[1] - a[1]) / l : 0, i ? -(b[0] - a[0]) / l : -1]
  })
  return turn(line, sides, (r, y, u) => [u, y])
}
/** Potting soil with a little height to it, and loose crumbs. */
function soil(radius, seed, tier) {
  const top = (x, z, t) => .004 * (1 - t * t) + (tier.fine ? .005 * (mottle(x + seed % 97, z, .02) - .5) * (1 - t ** 6) : 0)
  const mound = skin((p, t, a) => { const r = radius * t, x = r * cos(a), z = -r * sin(a); return p.set(x, top(x, z, t), z) }, tier.fine ? tier.share < 1 ? [0, .3, .6, .85, 1] : [0, .15, .3, .45, .6, .75, .88, 1] : [0, 1], min(28, tier.sides), (t, a, p) => shade(mix(...SOIL, mottle(p.x + 3, p.z, .012)), .8 + .4 * mottle(p.x, p.z + 7, .008)))
  if (mound.attributes.normal.getY(0) < 0) { const i = mound.index.array; for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]]; const n = mound.attributes.normal.array; for (let k = 0; k < n.length; k++) n[k] *= -1 }
  if (!tier.fine || tier.share < 1) return mound
  const r = random(seed + 2), crumbs = Array.from({ length: 90 }, () => {
    const t = .97 * sqrt(r()), a = TAU * r(), x = radius * t * cos(a), z = radius * t * sin(a), big = lerp(.0012, .0038, r() ** 3), c = shade(mix(...SOIL, r()), lerp(.7, 1.6, r()))
    const g = new IcosahedronGeometry(big, 0).deleteAttribute('uv').scale(.7 + .5 * r(), .6 + .3 * r(), .7 + .5 * r()).rotateY(TAU * r()).translate(x * (1 - big / radius), top(x, z, t) + .2 * big, z * (1 - big / radius))
    return g.setAttribute('color', new Float32BufferAttribute(Array(g.attributes.position.count).fill(c).flat(), 3))
  })
  return mergeGeometries([mound.toNonIndexed(), ...crumbs])
}

// Outlines, as half widths from the foot of a leaf to its tip.
const shapes = {
  oval: outline([[0, .05], [.12, .5], [.42, 1], [.75, .74], [.93, .3], [1, 0]]),
  round: outline([[0, .25], [.12, .72], [.45, 1], [.78, .84], [.94, .42], [1, 0]]),
  strap: outline([[0, .42], [.15, .55], [.6, 1], [.85, .82], [.96, .4], [1, 0]]),
  lance: outline([[0, .08], [.2, .7], [.5, 1], [.8, .62], [1, 0]]),
  heart: outline([[0, .5], [.07, .88], [.24, 1], [.5, .84], [.78, .44], [.93, .14], [1, 0]]),
  petal: outline([[0, .16], [.3, .6], [.66, 1], [.88, .86], [.97, .5], [1, .2]]),
  stub: t => lerp(.25, .8, t),
  wing: outline([[0, .12], [.16, .7], [.45, 1], [.75, .9], [.94, .5], [1, .12]]),
  broad: outline([[0, .62], [.06, .92], [.28, 1], [.55, .88], [.8, .56], [.93, .24], [1, 0]]),
  glossy: outline([[0, .12], [.15, .62], [.45, 1], [.75, .78], [.92, .34], [1, 0]]),
  paddle: outline([[0, .3], [.05, .7], [.25, .98], [.6, 1], [.84, .78], [.95, .42], [1, 0]]),
  sword: outline([[0, .9], [.06, .62], [.4, 1], [.7, .8], [.92, .28], [1, 0]]),
  segment: outline([[0, .06], [.3, .62], [.48, 1], [.72, .72], [.92, .3], [1, .06]]),
  pinna: outline([[0, .9], [.12, 1], [.55, .82], [.88, .44], [1, 0]])
}

/** What a species grows from. `g` holds the vertices, `r` the random numbers and `hold` keeps points in the plant's room. */
const grow = {
  pelargonium(g) {
    const { r, fine, leaves, flowers, colours } = g, body = tone(0x3c7428), zone = tone(0x35401c), pale = tone(0x86ad5a), stems = Array.from({ length: fine ? 6 : 5 }, (_, i) => {
      const a = i * GOLDEN + .4 * r(), out = i ? .045 + .03 * r() : .005, high = .15 + .055 * r() - (i ? .25 * out : 0)
      return stalk(leaves, [v(.018 * cos(a), -.01, .018 * sin(a)), v((.018 + out * .55) * cos(a), high * .5, (.018 + out * .55) * sin(a)), v((.018 + out) * cos(a), high, (.018 + out) * sin(a))], { from: .0055, to: .0032, sides: g.stem, steps: fine ? 6 : 2, paint: t => mix(tone(0x6e6a38), tone(0x5f8f3c), smooth(.2, .8, t)), stir: t => .003 * t * t })
    })
    // Round leaves with a dark ring, scalloped, on long stalks.
    const reach = s => (1 - .1 * cos(PI * s) ** 2 * (abs(s) < .5)) * (1 + (fine ? .02 * cos(18 * PI * s) + .035 * cos(7 * PI * s) : .03 * cos(7 * PI * s))) * lerp(1, .82, smooth(.8, 1, abs(s)))
    stems.forEach((stem, i) => {
      const many = fine ? 9 : 6
      for (let k = 0; k < many; k++) {
        const t = .16 + .84 * ((k + .5 * r()) / many), old = 1 - t, a = k * GOLDEN + i * 1.7 + .5 * r(), at = stem.at(t), long = lerp(.032, .07, r()) * lerp(1, .55, smooth(.7, 1, t)), rise = lerp(.15, .95, t) + .3 * (r() - .5)
        const foot = towards(at, g.away(a), rise), end = at.clone().addScaledVector(foot.d, long).add(v(0, .008 * t, 0)), size = lerp(.04, .028, smooth(.6, 1, t)) * lerp(.82, 1.15, r()) * (fine ? 1 : 1.16), dark = near(r, mix(body, pale, .3 * smooth(.75, 1, t)), .16), tired = old > .72 ? .5 * r() : 0, phase = TAU * r()
        stalk(leaves, [at, at.clone().lerp(end, .55).add(v(0, .006, 0)), end], { from: .0016, to: .0012, sides: 3, steps: fine ? 3 : 1, paint: () => shade(pale, .8), stir: s => .004 * s, phase })
        const tilt = towards(end, g.away(a), .25 - .5 * old + .3 * (r() - .5))
        fan(leaves, { at: end, d: tilt.d, n: tilt.n }, { radius: size, reach, gap: .35, spokes: fine ? 36 : 14, rings: fine ? [.16, .42, .58, .74, 1] : [.56, 1], cone: .3, droop: .34, waves: .07, lobes: 7, stir: .005, phase,
          paint: (k, s) => { const ring = exp2((k - .56) / .13) * .62, vein = fine ? .16 * max(0, cos(7 * PI * s)) ** 6 * (1 - k) : 0; return mix(mix(shade(mix(dark, pale, vein + .25 * (1 - smooth(0, .3, k))), lerp(.95, 1.08, k)), zone, ring), tone(0xa8a04a), tired * smooth(.5, 1, k)) } })
      }
    })
    if (!colours) return
    for (let i = 0; i < 5; i++) {
      const stem = stems[i], at = stem.at(.9), a = i * GOLDEN + .4, top = at.clone().add(v(.025 * cos(a), .085 + .05 * r(), .025 * sin(a))), phase = TAU * r()
      stalk(leaves, [at, at.clone().lerp(top, .5).add(v(.006 * cos(a), 0, .006 * sin(a))), top], { from: .0017, sides: g.stem, steps: fine ? 5 : 2, paint: () => shade(pale, .7), stir: t => .007 * t, phase })
      const ball = fine ? 34 : 11, whole = .032 + .008 * r()
      for (let k = 0; k < ball; k++) {
        const y = 1 - 1.35 * (k + .5) / ball, h = sqrt(max(0, 1 - y * y)), b = k * GOLDEN, way = v(h * cos(b), y, h * sin(b)), c = top.clone().addScaledVector(way, whole * (.9 + .15 * r())), face = way.clone().add(v(0, .25, 0))
        if (fine) stalk(leaves, [top, c.clone().addScaledVector(way, -.002)], { from: .0005, sides: 3, steps: 1, paint: () => shade(pale, .6), stir: () => .007, phase })
        flower(flowers, c, face, { r, count: 5, long: fine ? .0125 : .0165, wide: fine ? .0112 : .018, shape: fine ? shapes.petal : shapes.stub, rows: fine ? 4 : 1, columns: fine ? across.few : across.flat, rise: .3, bow: .45, spin: TAU * r(), paint: petalPaint(near(r, colours[0], .2), colours[1], .7), stir: .007, phase })
      }
    }
  },

  orchid(g) {
    const { r, fine, leaves, flowers, colours } = g, body = tone(0x2f5f24), rib = tone(0x24491c)
    // Thick strap leaves in two rows, and silvery roots over the rim.
    for (let i = 0; i < 6; i++) {
      const a = (i % 2 ? PI : 0) + .35 + .5 * (r() - .5), long = lerp(.19, .14, i / 5) * (.9 + .2 * r()), c = near(r, body, .14)
      blade(leaves, towards(v(.008 * cos(a), .004 + .007 * i, .008 * sin(a)), g.away(a), .75 + .07 * i), { long, wide: long * .36, shape: shapes.strap, rows: fine ? 12 : 5, columns: fine ? across.fine : across.few, bow: 1.25 + .35 * r(), fold: .3, cup: -.06, roll: .2 * (r() - .5), paint: (t, s) => mix(shade(c, 1.02 + .1 * t), rib, .6 * smooth(.14, 0, abs(s))), stir: [0, .002], phase: TAU * r() })
    }
    for (let i = 0; i < (fine ? 6 : 3); i++) {
      const a = i * GOLDEN + 1, l = g.rim, drop = .02 + .03 * r()
      stalk(leaves, [v(.01 * cos(a), .004, .01 * sin(a)), v(.6 * l * cos(a + .1), .014, .6 * l * sin(a + .1)), v(1.06 * l * cos(a + .25), .022, 1.06 * l * sin(a + .25)), v(1.14 * l * cos(a + .3), -drop, 1.14 * l * sin(a + .3))], { from: .0028, to: .0024, sides: g.stem, steps: fine ? 10 : 4, paint: t => mix(tone(0xa9ad98), tone(0x6f9a4a), smooth(.88, 1, t)) })
    }
    for (let k = 0; k < 2; k++) {
      // The spike leans on a stick, then arches with its flowers in two rows that look into the room.
      const side = k ? 1 : -1, high = .34 + .05 * r() - .06 * k, lean = side * .035, line = [v(side * .012, 0, .008), v(lean * .8, high * .5, .012), v(lean, high * .86, .02), v(lean + side * .055, high, .045), v(lean + side * .125, high - .03, .065)], phase = TAU * r()
      const spike = stalk(leaves, line, { from: .0026, to: .0013, sides: g.stem, steps: fine ? 20 : 8, paint: t => mix(tone(0x55643a), tone(0x6f7f45), t), stir: t => .007 * t * t, phase })
      if (fine) for (const t of [.2, .36, .52]) blade(leaves, facing(spike.at(t), spike.way(t), v(side, 0, .3)), { long: .016, wide: .008, shape: shapes.lance, rows: 2, columns: across.few, cup: -.7, paint: () => tone(0x7f8a50) })
      stalk(leaves, [v(side * .014, -.01, .003), v(lean * .9, high * .84, .014)], { from: .0017, sides: 4, steps: 1, paint: () => tone(0x8a7a4a) })
      if (colours) for (let i = 0; i < 8; i++) {
        const t = .56 + .43 * i / 7, at = spike.at(t), out = i % 2 ? 1 : -1, size = lerp(.039, .025, i / 7), c = at.clone().add(v(out * .006, out * .017 - .008, .017)), bud = i > 6
        stalk(leaves, [at, at.clone().lerp(c, .5).add(v(0, .004, 0)), c], { from: .0009, sides: 3, steps: fine ? 3 : 1, paint: () => tone(0x8a9a5a), stir: () => .007 * t, phase })
        if (bud) { for (const turn of [0, 1, 2]) blade(flowers, { ...facing(c, v(.2 * side, -.5, .6), v(cos(TAU * turn / 3), sin(TAU * turn / 3), 0)) }, { long: .02, wide: .017, shape: shapes.wing, rows: 3, columns: across.few, cup: -.7, bow: .5, paint: (t) => mix(tone(0x93a35f), colours[0], smooth(.1, .8, t)), stir: [.006, .006], phase }); continue }
        phalaenopsis(flowers, c, v(.22 * side + .25 * (r() - .5), -.05 + .2 * (r() - .5), 1), size, { fine, colours, tint: near(r, [1, 1, 1], .03), stir: .007 * t, phase })
      }
    }
  },

  violet(g) {
    const { r, fine, leaves, flowers, colours } = g, body = tone(0x2f5426), pale = tone(0x7c9a5a)
    const many = fine ? 20 : 13
    for (let i = 0; i < many; i++) {
      const age = 1 - i / (many - 1), a = i * GOLDEN, long = lerp(.022, .06, age ** .8) * (.92 + .16 * r()), out = lerp(.004, .048, age), rise = lerp(1.1, .12, age ** .8), foot = towards(v(.006 * cos(a), .004, .006 * sin(a)), g.away(a), rise), at = foot.at.clone().addScaledVector(foot.d, out), c = near(r, mix(body, pale, .25 * (1 - age)), .12), phase = TAU * r()
      stalk(leaves, [foot.at, at], { from: .0022, to: .0018, sides: g.stem, steps: 1, paint: () => tone(0x7d7a4c) })
      blade(leaves, towards(at, g.away(a), rise * .75), { long, wide: long * .88, shape: shapes.round, rows: fine ? 12 : 4, columns: fine ? across.fine : across.few, bow: .75, fold: .1, cup: .05, veins: 5, puff: fine ? .0012 : 0, waves: fine ? .0009 : 0, ripples: 7, roll: .2 * (r() - .5), paint: veined(c, { rib: pale, pale: .4, width: .1, grooves: .34, edge: pale, edged: .18 }), stir: [0, .001], phase })
    }
    if (!colours) return
    for (let i = 0; i < (fine ? 13 : 8); i++) {
      const a = i * GOLDEN + .7, out = .012 + .028 * sqrt(i / 13), c = v(out * cos(a), .062 + .018 * r() - .25 * out, out * sin(a)), phase = TAU * r()
      stalk(leaves, [v(out * .3 * cos(a), .008, out * .3 * sin(a)), v(out * .6 * cos(a), c.y * .6, out * .6 * sin(a)), c.clone().add(v(0, -.002, 0))], { from: .0008, sides: 3, steps: fine ? 4 : 2, paint: () => tone(0x8a7650), stir: t => .003 * t, phase })
      const face = v(.75 * cos(a) + .3 * (r() - .5), .9, .75 * sin(a) + .3), spin = PI / 2 + .4 * (r() - .5)
      flower(flowers, c, face, { r, count: 5, long: k => k === 1 || k === 4 ? .0125 : .015, wide: .0135, shape: shapes.wing, rows: fine ? 3 : 1, columns: fine ? across.some : across.few, rise: .22, bow: .35, waves: .0008, spin, paint: petalPaint(near(r, colours[0], .1), colours[1], .55), stir: .003, phase })
      for (const s of [-1, 1]) { const f = facing(c, face), w = v().crossVectors(f.n, f.d); bead(flowers, c.clone().addScaledVector(f.d, .003).addScaledVector(w, s * .0013), .0017, tone(0xf0c81e), fine, .003, phase) }
    }
  },

  cactus(g) {
    const { r, fine, leaves, flowers, colours } = g, body = tone(0x4a7040), deep = tone(0x28492a), corky = tone(0x8a7a55)
    const column = (x, z, radius, high, ribs, turnBy) => {
      const rows = fine ? leaves.share < 1 ? 12 : 22 : 8, sides = ribs * (fine ? leaves.share < 1 ? 4 : 6 : 2), at = (t, a) => {
        // Full-width most of its height, rounded at its top and drawn in at the soil.
        const u = clamp((t - .72) / .28), y = high * (t < .72 ? t / .72 * (1 - radius / high) : 1 - radius / high + radius / high * sin(u * PI / 2)), k = (t < .72 ? 1 : cos(u * PI / 2)) * lerp(.8, 1, smooth(0, .35, t))
        const rib = abs(cos(ribs * (a - turnBy) / 2)) ** .8, q = radius * k * (1 - .24 * (1 - rib))
        return v(x + q * cos(a), y - .004, z + q * sin(a))
      }
      let last
      for (let i = 0; i <= rows; i++) {
        const t = i / rows, row = []
        for (let k = 0; k < sides; k++) { const a = TAU * k / sides, rib = abs(cos(ribs * (a - turnBy) / 2)) ** .8; row.push(leaves.add(at(t, a), mix(shade(mix(deep, body, rib), .92 + .16 * mottle(a * .03, t * high, .012) + .18 * t), corky, .7 * smooth(.16, 0, t)))) }
        if (last) for (let k = 0; k < sides; k++) { const m = (k + 1) % sides; leaves.index.push(last[k], row[k], last[m], last[m], row[k], row[m]) }
        last = row
      }
      // Woolly cushions along the ribs with a star of spines on each.
      const spots = max(3, floor(high / (fine ? .0135 : .024)))
      for (let k = 0; k < ribs; k++) for (let i = 0; i < spots; i++) {
        const a = turnBy + TAU * k / ribs, t = .1 + .84 * (i + .5 * (k % 2)) / spots, p = at(t, a), y = smooth(.72, 1, t), way = v(cos(a) * (1 - y * .7), .15 + y, sin(a) * (1 - y * .7)).normalize(), f = facing(p, way)
        if (fine) bead(leaves, p, .0016, tone(0xcfc6a6), false)
        for (let q = 0; q < (fine ? 7 : 3); q++) {
          const b = TAU * (q + .3 * r()) / (fine ? 7 : 3), w = v().crossVectors(f.n, f.d), d = way.clone().multiplyScalar(q ? .45 : 1.6).addScaledVector(f.n, sin(b)).addScaledVector(w, cos(b)).normalize(), long = lerp(.006, .0115, r()), thick = v().crossVectors(d, way).normalize().multiplyScalar(.00035), c = mix(tone(0xd9c79a), tone(0x8c5a30), r() * .6)
          const i0 = leaves.add(p.clone().add(thick), c), i1 = leaves.add(p.clone().sub(thick), c), i2 = leaves.add(p.clone().addScaledVector(d, long), shade(c, .7)); leaves.index.push(i0, i1, i2)
        }
      }
      return v(x, high - .004, z)
    }
    const tops = [column(0, -.004, .034, .21, 9, .2), column(.041, .022, .021, .085, 8, .5), column(-.036, .026, .018, .058, 8, .1)]
    if (colours) for (const [i, top] of tops.entries()) {
      if (i === 2) continue
      const a = 1.1 + 2 * i, k = i ? .7 : 1, c = top.clone().add(v(.014 * k * cos(a), -.004, .014 * k * sin(a))), face = v(.5 * cos(a), 1, .5 * sin(a))
      stalk(leaves, [c.clone().add(v(-.004 * cos(a), -.006, -.004 * sin(a))), c.clone().addScaledVector(face, .012 * k)], { from: .0045 * k, to: .006 * k, sides: g.stem + 2, steps: 2, paint: t => mix(tone(0x5f7a42), colours[0], .6 * t) })
      const from = c.clone().addScaledVector(face, .012 * k)
      for (const [layer, count, rise, long] of [[0, 9, .35, .024], [1, 8, .75, .021], [2, 6, 1.1, .017]]) flower(flowers, from, face, { r, count: fine ? count : 6, long: long * k, wide: .0085 * k, shape: shapes.lance, rows: fine ? 4 : 2, columns: fine ? across.few : across.flat, rise, bow: .35, cup: .2, spin: layer * .35, paint: petalPaint(shade(colours[0], 1 - .07 * layer), colours[1], .3, true) })
      for (let q = 0; q < (fine ? 16 : 4); q++) { const b = q * GOLDEN, e = .0045 * sqrt(q / 16) * k, f = facing(from, face), w = v().crossVectors(f.n, f.d), p = from.clone().addScaledVector(f.n, e * cos(b)).addScaledVector(w, e * sin(b)); stalk(flowers, [p, p.clone().addScaledVector(f.d, .009 * k)], { from: .0003, to: .0007, sides: 3, steps: 1, paint: t => mix(tone(0xe9e2b0), tone(0xf0c637), t) }) }
    }
  },

  ivy(g) {
    const body = tone(0x24502a), vein = tone(0x9dbb84), { r, fine } = g
    // Five pointed lobes, the middle one longest, with a pale vein in each.
    const lobes = [[0, 1], [.34, .8], [-.34, .8], [.7, .6], [-.7, .6]]
    const reach = s => max(.46, ...lobes.map(([at, long]) => long * max(0, 1 - (abs(s - at) / .34) ** 1.2)))
    vines(g, { leaf: (at, angle, rise, age, phase) => {
      const c = near(r, mix(body, tone(0x6f9a45), .75 * smooth(.75, 1, age)), .18), f = towards(at, angle, rise)
      fan(g.leaves, f, { radius: .037 * lerp(1.12, .5, smooth(.55, 1, age)) * lerp(.82, 1.15, r()), reach, gap: .55, spokes: fine ? 30 : 15, rings: fine ? [.3, .62, 1] : [.5, 1], cone: .1, droop: .2, waves: .04, stir: .004, phase, paint: (k, s) => { const on = lobes.some(([a]) => abs(s - a) < .04) ? 1 : 0; return mix(shade(c, lerp(1.1, .95, k)), vein, k ? .5 * on * (1 - .6 * k) : .4) } })
    }, stem: [tone(0x6b5a3c), tone(0x77904a)], lies: [.037, .1], strands: fine ? 9 : 7, gap: .027, thick: .0014, clump: fine ? 34 : 16, stalkLong: .024 })
  },

  pothos(g) {
    const { r, fine } = g, body = tone(0x3f7f26), gold = tone(0xc6c95a)
    vines(g, { leaf: (at, angle, rise, age, phase) => {
      const long = .085 * lerp(1.12, .55, smooth(.6, 1, age)) * lerp(.85, 1.15, r()), c = near(r, mix(body, tone(0x93b944), .6 * smooth(.8, 1, age)), .12), shift = 90 * r(), splash = .35 + .5 * r()
      blade(g.leaves, towards(at, angle, rise), { long, wide: long * .74, shape: shapes.heart, rows: fine ? 9 : 4, columns: fine ? across.fine : across.few, bow: .7, fold: .22, cup: -.08, waves: .0015, ripples: 2, roll: .5 * (r() - .5), stir: [.003, .006], phase,
        // Splashes of gold that run out along the veins.
        paint: (t, s) => mix(mix(shade(c, lerp(.9, 1.08, t)), gold, splash * smooth(.5, .72, mottle(shift + t * .1, shift + abs(s) * .035 - t * .05 + (s > 0) * 3, .016))), tone(0x9cbf5c), .45 * smooth(.1, 0, abs(s))) })
    }, stem: [tone(0x7f9a45), tone(0x8fae52)], lies: [.085, .34], strands: fine ? 7 : 6, gap: .044, thick: .0022, clump: fine ? 20 : 11, stalkLong: .045 })
  },

  basil(g) {
    const { r, fine, leaves } = g, body = tone(0x3f8a22), fresh = tone(0x86bb42), many = fine ? 11 : 7
    for (let i = 0; i < many; i++) {
      const a = i * GOLDEN + .3 * r(), out = .04 * sqrt(i / many), high = lerp(.24, .17, out / .04) * (.88 + .24 * r()), lean = out * 1.5, phase = TAU * r()
      const stem = stalk(leaves, [v(out * cos(a), -.005, out * sin(a)), v((out + lean * .4) * cos(a), high * .5, (out + lean * .4) * sin(a)), v((out + lean) * cos(a), high, (out + lean) * sin(a))], { from: .0024, to: .0014, sides: g.stem, steps: fine ? 6 : 2, paint: t => mix(tone(0x6d7a3a), tone(0x7da845), t), stir: t => .005 * t * t, phase })
      const pairs = fine ? 6 : 4
      for (let k = 0; k < pairs; k++) {
        const u = (k + 1) / pairs, t = .24 + .76 * u ** .85, big = u < .99 ? lerp(.062, .05, u) * (.85 + .3 * r()) * (fine ? 1 : 1.25) : .03, at = stem.at(t)
        for (const s of [0, PI]) {
          const b = i + k * PI / 2 + s + .3 * (r() - .5), c = near(r, mix(body, fresh, .75 * smooth(.6, 1, u)), .1), f = towards(at, g.away(b), lerp(.35, .95, u ** 3)), foot = at.clone().addScaledVector(f.d, .01)
          stalk(leaves, [at, foot], { from: .0011, sides: 3, steps: 1, paint: () => fresh, stir: () => .005 * t * t, phase })
          // The skin swells between the veins, and the edges curl under.
          blade(leaves, { ...f, at: foot }, { long: big, wide: big * .7, shape: shapes.oval, rows: fine ? 14 : 4, columns: fine ? across.fine : across.few, bow: 1.05, fold: .34, cup: -.5, veins: 4, puff: fine ? .0016 : 0, paint: veined(c, { rib: tone(0xa6cf68), pale: .5, width: .08, grooves: .2 }), stir: [.005 * t * t, .005 * t * t + .002], phase })
        }
      }
      if (fine) for (let q = 0; q < 4; q++) blade(leaves, towards(stem.at(1), q * PI / 2 + i, 1.15), { long: .016, wide: .01, shape: shapes.oval, rows: 4, columns: across.few, cup: .5, bow: -.3, paint: () => fresh, stir: [.005, .005], phase })
    }
  },

  monstera(g) {
    const { r, fine, leaves } = g, body = tone(0x1f5a24), fresh = tone(0x79ac3e), many = 9
    for (let i = 0; i < many; i++) {
      const age = 1 - i / (many - 1), a = i * 2.05 + .5 * r(), rise = lerp(1.25, .72, age) + .12 * (r() - .5), long = lerp(.3, .2, age) * (.9 + .2 * r()), phase = TAU * r(), foot = v(.014 * cos(a), -.005, .014 * sin(a)), f = towards(foot, g.away(a), rise)
      const top = foot.clone().addScaledVector(f.d, long), mid = foot.clone().lerp(top, .5).addScaledVector(f.n, .018)
      stalk(leaves, [foot, mid, top], { from: t => lerp(.0052, .0027, smooth(0, .7, t)), sides: g.stem + 1, steps: fine ? 8 : 3, paint: t => shade(tone(0x4f8434), lerp(.8, 1.1, t)), stir: t => .007 * t * t, phase })
      const size = lerp(.16, .215, sin(PI * clamp(age * .9))) * (i === many - 1 ? .8 : 1) * (.92 + .16 * r()), c = near(r, i === many - 1 ? mix(body, fresh, .7) : body, .14)
      splitLeaf(leaves, towards(top, g.away(a), -.3 - .3 * age), { long: size, wide: size * 1.12, splits: i < many - 1 ? 5 : 3, fine, c, rib: tone(0x8fb968), stir: .007, phase })
    }
    // A leaf on its way, still rolled up.
    const s = v(0, 0, .004), t = v(.02, .27, .03)
    stalk(leaves, [s, v(.006, .14, .01), t], { from: u => lerp(.004, .0012, u) + .0045 * sin(PI * clamp((u - .5) / .5)) * (u > .5), sides: g.stem + 1, steps: fine ? 10 : 4, paint: u => mix(tone(0x6b9a3c), fresh, smooth(.4, .6, u)), stir: u => .006 * u * u })
  },

  fern(g) {
    const { r, fine, leaves } = g, body = tone(0x3f7f2a), fresh = tone(0x8fbf4c), many = fine ? 34 : 22, pairs = fine ? 30 : 20
    for (let i = 0; i < many; i++) {
      const age = 1 - i / (many - 1), a = i * GOLDEN + .3 * r(), long = lerp(.24, .36, age) * (.85 + .3 * r()), rise = lerp(1.45, .85, age) + .15 * (r() - .5), droop = lerp(.9, 2, age) * (.85 + .3 * r()), phase = TAU * r()
      const way = g.away(a), points = [v(.02 * age * cos(a), -.004, .02 * age * sin(a))], n = 6
      for (let k = 0; k < n; k++) points.push(points[k].clone().addScaledVector(towards(points[k], way, rise - droop * ((k + .5) / n) ** 1.5).d, long / n))
      const c = near(r, mix(body, fresh, .55 * (1 - age)), .13), dry = age > .85 && r() < .3 ? .7 : 0
      const frond = stalk(leaves, points, { from: .0013, to: .0005, sides: 3, steps: fine ? 12 : 5, paint: t => mix(tone(0x6a5a30), tone(0x7ba044), smooth(0, .4, t)), stir: t => .008 * t * t, phase, hold: g.hold })
      for (let k = 0; k < pairs; k++) {
        const t = .1 + .895 * ((k + .5) / pairs), at = frond.at(t), d = frond.way(t), across1 = v(-sin(way), 0, cos(way)), size = .034 * (fine ? 1 : 1.1) * sin(PI * clamp(.13 + .87 * t) ** 1.1) ** .6 * (.93 + .14 * r())
        for (const s of [-1, 1]) {
          const out = across1.clone().multiplyScalar(s).addScaledVector(d, .28 + .6 * smooth(.8, 1, t)).normalize(), up = v().crossVectors(out, d).multiplyScalar(s > 0 ? 1 : -1), f = facing(at, out, up.y < 0 ? up.negate() : up)
          blade(leaves, f, { long: size, wide: long / pairs * (fine ? 1.02 : 1.1), shape: shapes.pinna, rows: fine ? 3 : 1, columns: fine ? across.few : across.flat, bow: .5 + .4 * age, fold: fine ? .22 : 0, paint: (u, q) => mix(shade(c, lerp(.88, 1.12, u) * (q ? 1 : .86) * (s < 0 ? .95 : 1.03)), tone(0x8a6a34), dry * smooth(.2, .9, t)), stir: [.008 * t * t, .008 * t * t + .001], phase })
        }
      }
    }
  },

  olive(g) {
    const { r, fine, leaves } = g, bark = [tone(0x6d6455), tone(0x9a917c)], top = tone(0x5c7048), silver = tone(0xaab59c)
    const wood = (points, from, to, steps, stir) => stalk(leaves, points, { from, to, sides: g.stem + 2, steps, paint: (t, a) => mix(...bark, mottle(a * .01, t * .2, .006)), stir })
    const trunk = wood([v(0, -.01, 0), v(.008, .07, .003), v(-.004, .14, -.002), v(.002, .2, 0)], .0075, .005, fine ? 10 : 4, () => 0), crown = .2, twig = (at, d, long, level, phase) => {
      const end = at.clone().addScaledVector(d, long), bend = at.clone().lerp(end, .5).add(v(.01 * (r() - .5), .006, .01 * (r() - .5))), line = stalk(leaves, [at, bend, end], { from: level ? .0011 : .0026, to: .0007, sides: 3, steps: fine ? 4 : 2, paint: t => mix(bark[0], tone(0x8c9468), t), stir: t => .004 + .004 * t, phase })
      const pairs = max(3, floor(long / (fine ? .0115 : .019)))
      for (let k = 0; k < pairs; k++) {
        const t = .18 + .82 * (k + 1) / pairs, p = line.at(t), w = line.way(t), side = v().crossVectors(w, v(0, 1, 0)).normalize(), up = v().crossVectors(side, w)
        for (const s of [-1, 1]) {
          const q = k % 2 ? up : side, out = w.clone().multiplyScalar(.75 + .5 * t).addScaledVector(q, s).add(v(0, .1 * r(), 0)).normalize(), f = facing(p, out, up), size = lerp(.046, .032, t) * (.82 + .36 * r()) * (fine ? 1 : 1.15), shows = r() < .3 ? .75 : 0, c = near(r, mix(top, silver, shows), .12)
          blade(leaves, f, { long: size, wide: size * (fine ? .25 : .3), shape: shapes.lance, rows: fine ? 4 : 2, columns: fine ? across.few : across.flat, bow: .3 * (r() - .3), fold: .18, roll: .8 * (r() - .5), paint: (u, q) => mix(shade(c, lerp(.9, 1.08, u)), silver, q ? 0 : .45), stir: [.006, .008], phase })
        }
      }
      if (!level) for (let k = 0; k < 3; k++) { const t = .35 + .2 * k, a = k * GOLDEN + phase, d2 = d.clone().add(v(.9 * cos(a), .25 + .5 * r(), .9 * sin(a))).normalize(); twig(line.at(t), d2, long * lerp(.75, .5, r()), 1, phase + k) }
    }
    const limbs = fine ? 9 : 7
    for (let i = 0; i < limbs; i++) { const t = .72 + .28 * i / (limbs - 1), a = i * GOLDEN, rise = lerp(.35, 1.35, i / (limbs - 1)) + .2 * (r() - .5); twig(trunk.at(t), towards(v(), g.away(a), rise).d, lerp(.1, .15, r()) * (crown / .2), 0, TAU * r()) }
  },

  zz(g) {
    const { r, fine, leaves, size: big } = g, body = tone(0x1c4a1e), fresh = tone(0x6fae3c), more = max(1, big), many = Math.round(11 * more)
    for (let i = 0; i < many; i++) {
      const age = 1 - i / (many - 1), a = i * GOLDEN + .3 * r(), out = .018 + .035 * r(), long = lerp(.6, .44, age) * (.86 + .2 * r()), rise = lerp(1.48, min(1.3, 1.05 + .36 * (more - 1)), age), phase = TAU * r(), way = g.away(a), young = i === many - 1 ? .75 : .12 * r()
      const points = [v(out * cos(a), -.008, out * sin(a))]
      for (let k = 0; k < 4; k++) points.push(points[k].clone().addScaledVector(towards(points[k], way, rise - .5 * age / more ** 2 * ((k + .5) / 4) ** 1.4).d, long / 4))
      // Stalks as thick as a finger at the soil, with thick glossy leaves in pairs.
      const stem = stalk(leaves, points, { from: t => .0095 * (1 - t) ** 1.5 + lerp(.0042, .002, t), sides: g.stem + 2, steps: fine ? 14 : 5, paint: (t, q) => shade(mix(tone(0x4e7a34), tone(0x83a95a), .5 * smooth(.2, 0, t)), (.9 + .25 * mottle(q * .01, t * .5, .008)) * lerp(.85, 1, t)), stir: t => .009 * t * t, phase })
      // A taller plant has more leaflets, and hardly larger ones.
      const pairs = Math.round(8 * more)
      for (let k = 0; k < pairs; k++) {
        const t = .22 + .76 * k / (pairs - 1), at = stem.at(t), d = stem.way(t), side = v(-sin(way), 0, cos(way)), up = v().crossVectors(side, d), size = lerp(.076, .108, sin(PI * clamp(.15 + .75 * k / pairs))) / more ** .7 * (.93 + .14 * r())
        for (const s of [-1, 1]) {
          const lean = lerp(.5, 1.15, k / pairs), w = d.clone().multiplyScalar(lean).addScaledVector(side, s).addScaledVector(up, .35 + .15 * r()).normalize(), f = facing(at, w, up.clone().multiplyScalar(.9).add(d.clone().multiplyScalar(-.4)).add(v(0, .5, 0))), c = near(r, mix(body, fresh, young), .13)
          blade(leaves, f, { long: size, wide: size * .42, shape: shapes.glossy, rows: fine ? 8 : 3, columns: fine ? across.fine : across.few, bow: .35, fold: .18, cup: -.12, roll: .25 * (r() - .5), paint: veined(c, { rib: tone(0x6a9a4c), pale: .5, width: .09, grooves: 0 }), stir: [.009 * t * t, .009 * t * t + .001], phase })
        }
      }
      blade(leaves, facing(stem.at(1), stem.way(1), v(0, 0, 1)), { long: .05, wide: .02, shape: shapes.glossy, rows: fine ? 6 : 3, columns: fine ? across.some : across.few, fold: .3, paint: veined(mix(body, fresh, max(.3, young)), {}), stir: [.009, .009], phase })
    }
  },

  // A rosette of thick leaves, the oldest flat and the youngest still rolled into a spike.
  agave(g) {
    const { r, fine, leaves } = g, body = tone(0x7b9a92), pale = tone(0xa9bdb0), horn = tone(0x3a2217), many = fine ? 27 : 19
    for (let i = 0; i < many; i++) {
      const age = 1 - i / (many - 1), a = g.away(i * GOLDEN + .12 * (r() - .5)), rise = lerp(1.5, .2, age ** .8) + .08 * (r() - .5), long = lerp(.2, .34, sin(PI * min(1, .18 + .62 * age))) * lerp(.94, 1.06, r()), wide = lerp(.032, .086, smooth(0, .45, age)), phase = TAU * r(), c = near(r, body, .08)
      const foot = lerp(.004, .03, age), at = v(foot * cos(a), .004 + .05 * (1 - age), foot * sin(a))
      fleshy(leaves, towards(at, a, rise), { long, wide, thick: lerp(.012, .021, age), bow: lerp(.05, .42, age) * lerp(.7, 1.3, r()), curl: lerp(.9, .34, smooth(0, .5, age)), twist: .25 * (r() - .5), fine, phase, stir: .0025, teeth: fine ? leaves.share < 1 ? 9 : 15 : 0, horn,
        // The leaf outside pressed its own edge into this one while both were in the bud.
        paint: (t, s, under) => { const print = fine ? .3 * exp2((abs(s) - lerp(.62, .2, t)) / .05) * smooth(.1, .25, t) * smooth(.85, .6, t) : 0; return mix(mix(mix(shade(c, (under ? .86 : 1) * lerp(.86, 1.08, t)), pale, print + .35 * smooth(.12, 0, t)), horn, .55 * smooth(.9, .97, abs(s)) * !under), horn, smooth(.93, .97, t)) } })
    }
  },

  // A stem of leaf sheaths, rolled round each other, and leaves that the wind tears along their veins.
  banana(g) {
    const { r, fine, leaves } = g, body = tone(0x4f8a34), fresh = tone(0x8fbf52), rib = tone(0xb9cf86), dry = tone(0x8d6b3c), flush = tone(0x6b2f2a), high = .34, sheath = [tone(0x7d9a4e), tone(0x6a4a34)]
    const trunk = stalk(leaves, [v(0, -.01, 0), v(.004, high * .35, .002), v(.002, high * .7, -.003), v(0, high, 0)], { from: t => lerp(.027, .015, t) * (1 + .12 * exp2(t / .08)), sides: fine ? 14 : 6, steps: fine ? 22 : 5, stir: t => .002 * t,
      paint: (t, a) => { const line = smooth(.75, 1, cos(3 * a + 9 * t)), spot = smooth(.56, .74, mottle(a * .022 + 4, t * .36, .016)); return shade(mix(mix(...sheath, .75 * spot + .2 * (1 - t)), dry, .7 * smooth(.16, 0, t) + .35 * line), lerp(.8, 1.05, t)) } })
    const many = fine ? 8 : 7
    for (let i = 0; i < many; i++) {
      const age = 1 - i / (many - 1), a = g.away(i * 2.6 + .3 * (r() - .5)), foot = trunk.at(lerp(1, .78, age)), rise = lerp(1.36, .74, age), long = lerp(.44, .36, age) * lerp(.93, 1.07, r()), reach = lerp(.1, .15, age), phase = TAU * r(), d = towards(foot, a, rise), c = mix(near(r, body, .1), fresh, .55 * smooth(.25, 0, age))
      const end = foot.clone().addScaledVector(d.d, reach).add(v(0, -.006 * age, 0))
      const held = stalk(leaves, [trunk.at(lerp(.9, .6, age)), foot, foot.clone().lerp(end, .5), end], { from: .0085, to: .0055, sides: g.stem + 1, steps: fine ? 7 : 2, paint: t => mix(tone(0x86a552), rib, t), stir: t => .003 + .003 * t, phase })
      const way = facing(end, held.way(1))
      torn(leaves, way, { long, wide: long * .44, shape: shapes.paddle, bow: lerp(.55, 1.5, age), fold: lerp(.5, .12, age), tears: Math.round(age * (fine ? 7 : 4) * lerp(.5, 1.2, r())), droop: .5 * age, r, fine, phase, rib,
        paint: (t, s, groove) => mix(mix(mix(shade(c, (1 + .07 * groove) * lerp(.92, 1.06, t)), rib, .5 * smooth(.09, .02, abs(s))), flush, i > many - 3 ? .28 * smooth(.62, .74, mottle(t * .3 + i, s * .09, .03)) : 0), dry, smooth(.95 - .22 * age * mottle(t * .4, s + i, .05), 1, abs(s)) * (.3 + .6 * age)) })
    }
    // The next leaf, still rolled up.
    const top = trunk.at(1), tip = top.clone().add(v(.012, .27, .006))
    stalk(leaves, [top.clone().add(v(0, -.02, 0)), top.clone().lerp(tip, .5).add(v(-.004, 0, .002)), tip], { from: t => lerp(.009, .0035, t ** 1.5), sides: fine ? 9 : 5, steps: fine ? 12 : 3, paint: (t, a) => shade(mix(fresh, rib, .3 + .3 * smooth(.6, 1, cos(a + 14 * t))), lerp(.85, 1, t)), stir: t => .003 + .003 * t })
  },

  // Sawn canes with cracked bark, and a head or two of stiff leaves near the top of each.
  yucca(g) {
    const { r, fine, leaves } = g, bark = [tone(0x6b5a47), tone(0xa08c72)], scar = tone(0x463a2e), body = tone(0x3f6a35), edge = tone(0x8aa860), straw = tone(0xb19a62)
    for (const [x, z, high, thick] of [[-.022, -.012, .44, .021], [.034, .016, .24, .018]]) {
      const lean = .03 * (r() - .5), phase = TAU * r(), out = t => thick * lerp(1.14, .94, t)
      const ring = (t, a) => mottle(a * thick * .5 + x, t * high * .22, .0035), cane = stalk(leaves, [v(x, -.01, z), v(x + lean * .4, high * .5, z), v(x + lean, high, z)], { from: out, sides: fine ? 16 : 7, steps: fine ? leaves.share < 1 ? 40 : 64 : 5, stir: () => 0, hold: undefined,
        paint: (t, a) => t === 1 ? straw : mix(shade(mix(...bark, ring(t, a)), lerp(.82, 1.05, t)), scar, .75 * smooth(.5, .95, cos(TAU * t * high / .017 + 1.5 * cos(a + phase))) * (.5 + .5 * mottle(a * .02, t * 3, .02))) })
      for (let h = 0; h < (high > .3 ? 2 : 1); h++) {
        const a0 = phase + h * 2.7, t = .9 - .13 * h, from = cane.at(t), heart = from.clone().add(v(cos(a0) * (thick + .016), .05, sin(a0) * (thick + .016)))
        const arm = stalk(leaves, [from, from.clone().lerp(heart, .6).add(v(cos(a0) * .008, -.008, sin(a0) * .008)), heart], { from: .0105, to: .012, sides: fine ? 10 : 5, steps: fine ? 8 : 2, paint: t => mix(bark[1], straw, t), stir: () => 0 }), many = fine ? 30 : 17, scale = h ? .8 : 1
        for (let i = 0; i < many; i++) {
          const age = 1 - i / (many - 1), a = g.away(i * GOLDEN + phase), rise = lerp(1.45, -.12, age ** 1.15) + .1 * (r() - .5), long = scale * lerp(.2, .33, sin(PI * min(1, .15 + .6 * age))) * lerp(.92, 1.08, r()), c = near(r, body, .12), old = age > .9 ? .55 * r() : 0
          const at = arm.at(lerp(1, .45, age)).addScaledVector(v(cos(a), 0, sin(a)), .009 * age)
          blade(leaves, towards(at, a, rise), { long, wide: .03 * lerp(.7, 1, smooth(0, .3, age)), shape: shapes.sword, rows: fine ? 9 : 4, columns: fine ? across.some : across.few, bow: lerp(.05, .6, age) * lerp(.5, 1.4, r()), fold: .34, twist: .3 * (r() - .5), stir: [0, .006], phase: TAU * r(),
            paint: (q, s) => mix(mix(mix(shade(c, lerp(.9, 1.06, q) * (1 + .05 * cos(s * 19))), straw, .7 * smooth(.09, 0, q)), edge, .6 * smooth(.8, 1, abs(s))), straw, max(old * smooth(.4, 1, q), .8 * smooth(.965, 1, q))) })
        }
      }
    }
  },

  // A windmill palm: a trunk wrapped in brown fibre, and fans on thin stalks that hang more the older they are.
  fanpalm(g) {
    const { r, fine, leaves } = g, loose = random(g.r() * 1e6), body = tone(0x3d6a34), fresh = tone(0x6f9a4a), stem = tone(0x6f8a48), fibre = [tone(0x3b2a1c), tone(0x8a6c49)], straw = tone(0xa98f58), high = .5
    const wrapped = t => lerp(.036, .046, smooth(0, .75, t)) * (1 - .55 * smooth(.9, 1, t))
    const trunk = stalk(leaves, [v(0, -.01, 0), v(.006, high * .35, -.004), v(.002, high * .7, .003), v(0, high, 0)], { from: wrapped, sides: fine ? 16 : 7, steps: fine ? leaves.share < 1 ? 24 : 40 : 5, stir: () => 0, paint: (t, a) => mix(...fibre, mottle(a * .04 + t * .5, t * .5 - a * .012, .006) * .8 + .15 * cos(6 * a + 30 * t)) })
    // The feet of leaves that were cut off, and loose fibre between them.
    const stubs = fine ? 22 : 7
    for (let i = 0; i < stubs; i++) { const t = .2 + .74 * i / (stubs - 1), a = i * GOLDEN, at = trunk.at(t).addScaledVector(v(cos(a), 0, sin(a)), wrapped(t) * .8), f = towards(at, a, 1.05); blade(leaves, f, { long: .05 + .02 * loose(), wide: .026, shape: shapes.stub, rows: 2, columns: fine ? across.few : across.flat, cup: -.3, paint: q => mix(fibre[1], straw, q) }) }
    for (let i = 0; i < (fine ? leaves.share < 1 ? 60 : 260 : 0); i++) { const t = .08 + .88 * loose(), a = TAU * loose(), at = trunk.at(t).addScaledVector(v(cos(a), 0, sin(a)), wrapped(t) * .96); blade(leaves, towards(at, a + (loose() - .5), loose() < .2 ? .5 - loose() : 1.45 - .25 * loose() - 2.7 * (loose() < .5)), { long: .025 + .035 * loose(), wide: .0017, shape: shapes.stub, rows: 2, columns: across.flat, bow: .4 * loose(), paint: () => near(loose, mix(...fibre, loose()), .2) }) }
    const many = 15, parts = fine ? leaves.share < 1 ? 20 : 30 : 11
    for (let i = 0; i < many; i++) {
      const age = 1 - i / (many - 1), a = g.away(i * GOLDEN + .2 * r()), rise = lerp(1.42, -.05, age ** 1.1) + .12 * (r() - .5), long = lerp(.2, .36, sin(PI * min(1, .2 + .5 * age))), phase = TAU * r(), foot = trunk.at(lerp(.99, .9, age)), d = towards(foot, a, rise), c = mix(near(r, body, .14), fresh, .6 * smooth(.25, 0, age))
      const end = foot.clone().addScaledVector(d.d, long).add(v(0, -.05 * age, 0)), line = stalk(leaves, [foot, foot.clone().lerp(end, .5).add(v(0, .018, 0)), end], { from: .0058, to: .0034, sides: g.stem, steps: fine ? 7 : 2, paint: t => mix(mix(fibre[1], stem, smooth(0, .2, t)), fresh, .3 * t), stir: t => .002 + .003 * t, phase })
      const way = line.way(1), tilt = facing(line.at(1), way.clone().add(v(0, -.35 * age, 0)).normalize()), w = v().crossVectors(tilt.n, tilt.d), open = lerp(1.15, 2.75, smooth(0, .3, age)), size = lerp(.24, .32, smooth(0, .4, age)) * lerp(.93, 1.07, r()), tired = age > .88 ? .5 * r() : 0
      for (let k = 0; k < parts; k++) {
        const s = 2 * k / (parts - 1) - 1, angle = s * open, dir = tilt.d.clone().multiplyScalar(cos(angle)).addScaledVector(w, sin(angle)), cone = .16 + .1 * s * s, f = { at: tilt.at, d: dir.clone().multiplyScalar(cos(cone)).addScaledVector(tilt.n, sin(cone)), n: tilt.n.clone().multiplyScalar(cos(cone)).addScaledVector(dir, -sin(cone)) }, length = size * lerp(1, .72, s * s) * lerp(.95, 1.05, loose()), broad = 2 * .48 * length * Math.tan(open / (parts - 1)) * 1.04
        // Each finger is folded, and joined to the next one as far as its widest place.
        blade(leaves, f, { long: length, wide: broad, shape: shapes.segment, rows: fine ? 8 : 3, columns: fine ? across.few : across.flat, bow: lerp(.1, .75, age) * lerp(.7, 1.3, loose()), fold: -.42, twist: .2 * (loose() - .5), stir: [.005, .011], phase,
          paint: (t, q) => mix(mix(shade(c, lerp(.82, 1.06, t) * (q ? 1.06 : .86)), fresh, .35 * smooth(.14, 0, t)), straw, max((fine && leaves.share === 1 ? .75 : .35) * smooth(.95, 1, t), tired * smooth(.45, 1, t))) })
      }
    }
  }
}
const exp2 = x => Math.exp(-x * x)
/** Petals round a middle that looks along `face`. */
function flower(out, at, face, { count, long, wide, rise, spin = 0, ...petal }) {
  const f = facing(at, face), w = v().crossVectors(f.n, f.d)
  for (let k = 0; k < count; k++) {
    const a = spin + TAU * k / count, d = f.n.clone().multiplyScalar(cos(a)).addScaledVector(w, sin(a))
    blade(out, { at, d: d.clone().multiplyScalar(cos(rise)).addScaledVector(f.d, sin(rise)), n: f.d.clone().multiplyScalar(cos(rise)).addScaledVector(d, -sin(rise)) }, { ...petal, stir: [petal.stir ?? 0, petal.stir ?? 0], long: typeof long === 'function' ? long(k) : long, wide })
  }
}
const petalPaint = (c, eye, share, edge) => (t, s) => mix(shade(c, lerp(.86, 1.1, t) * (1 - .1 * (abs(s) < .2))), eye, edge ? .6 * smooth(.3, 0, abs(s)) : share * smooth(.45, .05, t))
function bead(out, at, radius, c, fine, stir = 0, phase = 0) {
  const g = new IcosahedronGeometry(radius, fine && out.share === 1 ? 1 : 0), p = g.attributes.position, first = out.count
  for (let i = 0; i < p.count; i++) out.add(v().fromBufferAttribute(p, i).add(at), c, stir, phase)
  for (let i = 0; i < p.count; i++) out.index.push(first + i)
}
/** A moth orchid's flower: three narrow sepals behind two broad petals, and a lip with raised wings below the column. */
function phalaenopsis(out, at, face, size, { fine, colours, tint, stir, phase }) {
  const f = facing(at, face), w = v().crossVectors(f.n, f.d), [c, lip] = [colours[0].map((x, i) => x * tint[i]), colours[1]], rows = fine ? 6 : 2, columns = fine ? across.some : across.few
  const part = (angle, long, broad, shape, from, { rise = .06, bow = .3, cup = .12, colour = c, waves = 0, deep = 0 } = {}) => {
    const d = f.n.clone().multiplyScalar(cos(angle)).addScaledVector(w, sin(angle))
    blade(out, { at: at.clone().addScaledVector(f.d, from), d: d.clone().multiplyScalar(cos(rise)).addScaledVector(f.d, sin(rise)), n: f.d.clone().multiplyScalar(cos(rise)).addScaledVector(d, -sin(rise)) }, { long, wide: broad, shape, rows, columns, bow, cup, waves, ripples: 1.5, stir: [stir, stir], phase, paint: (t, s) => mix(shade(colour, lerp(.93, 1.04, t)), lip, deep * smooth(.34, .02, t) + (fine && colour === c ? .05 * (cos(s * 22) > .3) : 0)) })
  }
  for (const a of [0, 2.2, -2.2]) part(a, size * 1.02, size * .62, shapes.wing, -.0012, { bow: .25 })
  for (const a of [1.42, -1.42]) part(a, size * 1.1, size * 1.16, shapes.petal, .0012, { bow: .28, cup: .1, waves: .0012, deep: .25 })
  part(PI, size * .62, size * .5, shapes.lance, .0035, { rise: .75, bow: 1.1, cup: -.5, colour: lip })
  for (const a of [1.9, -1.9]) part(a, size * .36, size * .32, shapes.petal, .003, { rise: 1.05, bow: -.6, cup: .6, colour: mix(lip, c, .25) })
  bead(out, at.clone().addScaledVector(f.d, .006).addScaledVector(f.n, .002), size * .1, mix(c, tone(0xfff3c0), .4), fine, stir, phase)
  bead(out, at.clone().addScaledVector(f.d, .006).addScaledVector(f.n, -size * .12), size * .07, tone(0xe9b92c), false, stir, phase)
}
/** A monstera leaf: whole along its rib, with fingers that are split from each other out to the edge. */
function splitLeaf(out, frame, { long, wide, splits, fine, c, rib, stir, phase }) {
  const w0 = v().crossVectors(frame.n, frame.d), shape = shapes.broad, droop = .55, along = t => { const e = droop * t ** 1.3; return { d: frame.d.clone().multiplyScalar(cos(e)).addScaledVector(frame.n, -sin(e)), n: frame.n.clone().multiplyScalar(cos(e)).addScaledVector(frame.d, sin(e)) } }
  const STEPS = 24, spine = [frame.at.clone()]
  for (let i = 0; i < STEPS; i++) spine.push(spine[i].clone().addScaledVector(along((i + .5) / STEPS).d, long / STEPS))
  const on = (t, s) => { const k = clamp(t) * STEPS, i = min(STEPS - 1, floor(k)), at = spine[i].clone().lerp(spine[i + 1], k - i), { d, n } = along(clamp(t)), half = wide / 2; if (t < 0 || t > 1) at.addScaledVector(d, (t < 0 ? t : t - 1) * long); return at.addScaledVector(w0, s * half).addScaledVector(n, half * (.16 * abs(s) - .22 * s * s)) }
  // The fingers sweep forward from the rib. Their parts nearest it join into a whole blade.
  const steps = fine ? [0, .05, .3, .42, .6, .8, .93, 1] : [0, .36, 1], inner = .36, lines = fine ? 4 : 2, n = splits + 1
  for (const side of [-1, 1]) for (let f = 0; f < n; f++) {
    const a = f / n, b = (f + 1) / n, rows = steps.map(u => Array.from({ length: lines + 1 }, (_, q) => {
      const k = q / lines, gap = f === n - 1 && q === lines || f === 0 && q === 0 ? 0 : .22 * smooth(inner, inner + .3, u) * (abs(k - .5) * 2), x = lerp(a, b, lerp(k, .5, gap)), edge = max(.02, shape(clamp(x * .97 + .01)))
      // Rounded finger ends.
      const end = 1 - .13 * (abs(k - .5) * 2) ** 3 * (f < n - 1 ? 1 : .3), s = u * edge * end, sweep = (.2 - .34 * (f === 0) * (1 - k)) * u * edge
      const p = on(x * .95 + sweep * .5, side * s), groove = cos(TAU * (k - .5)), tonedown = lerp(.88, 1.07, u)
      return out.add(p, mix(shade(c, tonedown * (side < 0 ? .94 : 1.04) * (1 + .03 * groove)), rib, u === 0 ? (fine ? .75 : .3) : (fine && k === .5 ? .34 : 0) * (1 - u)), stir * (1 + .3 * x), phase)
    }))
    for (let i = 0; i + 1 < rows.length; i++) for (let q = 0; q < lines; q++) { const [A, B, C, D] = [rows[i][q], rows[i][q + 1], rows[i + 1][q], rows[i + 1][q + 1]]; if (side > 0) out.index.push(A, B, C, C, B, D); else out.index.push(A, C, B, C, D, B) }
  }
}
/**
 * Strands that come over the rim, hang from a ledge or creep round the pot, with a clump of leaves in the middle. `lies` is
 * how long a leaf is and how far it has to rise to lie on the table in spite of its bend.
 */
function vines(g, { leaf, stem, lies, strands, gap, thick, clump, stalkLong }) {
  const { r, leaves, rim, base, ledge, drop } = g
  const sprig = (at, angle, rise, age, phase, long) => {
    const f = towards(at, angle, min(1.3, rise + .7)), end = at.clone().addScaledVector(f.d, long)
    if (ledge === undefined || at.z < ledge) {
      end.y = max(end.y, base + .006)
      if (ledge === undefined) rise = max(rise, lies[1] - Math.asin(min(1, (end.y - base) / lies[0])))
    }
    stalk(leaves, [at, at.clone().lerp(end, .5).add(v(0, .004, 0)), end], { from: thick * .55, sides: 3, steps: g.fine ? 2 : 1, paint: () => stem[1], stir: t => .003 + .001 * t, phase })
    leaf(end, angle, rise, age, phase)
  }
  for (let i = 0; i < clump; i++) { const a = i * GOLDEN, d = rim * .75 * sqrt(i / clump), t = 1 - i / clump; sprig(v(d * cos(a), 0, d * sin(a)), g.away(a + .4 * (r() - .5)), lerp(-.1, .55, t) + .3 * (r() - .5), r() * .7, TAU * r(), stalkLong * lerp(.9, 2, t) * (.8 + .4 * r())) }
  for (let i = 0; i < strands; i++) {
    const room = i < ceilHalf(strands), a = ledge === undefined ? i * TAU / strands + .4 * r() : room ? PI / 2 + (i - (ceilHalf(strands) - 1) / 2) * .42 + .15 * (r() - .5) : PI / 2 + (i % 2 ? 1 : -1) * (1.25 + .35 * r()), phase = TAU * r()
    const points = [v(rim * .45 * cos(a), 0, rim * .45 * sin(a)), v(rim * 1.02 * cos(a), .016, rim * 1.02 * sin(a))], far = lerp(.5, 1, r()), step = .03
    let hangs = false
    // Follows the pot down, then the shelf, then hangs.
    for (let k = 0, heading = a; k < 46 && points.length < 46; k++) {
      const p = points.at(-1).clone()
      if (hangs) { p.y -= step; p.x += .006 * (r() - .5); p.z += .004 * (r() - .5); if (p.y < base - drop * far) break }
      else if (p.y > base + .012) { const out = rim * lerp(1.16, 1.5, smooth(0, base, p.y)); p.x = out * cos(heading); p.z = out * sin(heading); p.y = max(base + .008, p.y - step) }
      else { heading += .35 * (r() - .5); p.x += step * cos(heading); p.z += step * sin(heading); p.y = base + .006 + .004 * r(); if (hypot(p.x, p.z) > rim + (ledge === undefined || !room ? .11 * far : 9)) break }
      if (ledge !== undefined && p.z > ledge + .008 && !hangs) { if (!drop) break; hangs = true; p.z = ledge + .012 }
      points.push(p)
    }
    const long = points.slice(1).reduce((s, p, k) => s + p.distanceTo(points[k]), 0), line = stalk(leaves, points, { from: thick, to: thick * .6, sides: g.stem, steps: points.length * (g.fine ? 2 : 1), paint: t => mix(...stem, t), stir: t => .004 * t, phase, hold: g.hold }), n = max(3, floor(long / (gap * (g.fine ? 1 : 1.35))))
    for (let k = 1; k <= n; k++) { const t = k / n, at = line.at(t), down = line.way(t).y < -.6, side = k % 2 ? 1 : -1, b = (down ? Math.atan2(at.z, at.x) : Math.atan2(line.way(t).z, line.way(t).x)) + side * (down ? .55 : 1); sprig(at, g.away(b + .3 * (r() - .5)), down ? -.85 - .35 * r() : .12 + .25 * (r() - .5), .25 + .75 * t, phase + k, stalkLong * lerp(.8, .35, t)) }
  }
}
const ceilHalf = n => Math.ceil(n / 2)

/** A potted plant. Metres, +Y up, the middle of the pot's base at the origin, the room towards +Z and a wall or a window towards −Z. */
export function houseplant(given = {}) {
  const options = Object.fromEntries(Object.entries(given).filter(([key, value]) => !(value === null && ['pot', 'wall', 'ledge'].includes(key))))
  for (const key of Object.keys(options)) if (!known.has(key)) throw RangeError('Unknown houseplant option: ' + key)
  const { species = 'pelargonium', seed = 1, detail = 'full' } = options
  if (!Object.hasOwn(houseplants, species)) throw RangeError('Unknown species: ' + species)
  const kind = houseplants[species], { size = 1, pot = kind.pot, wall, ledge, drop = .25, finish = 'terracotta', flower = 'natural', base = 'saucer' } = options, blooms = flower === 'natural' ? kind.flower ?? 'none' : flower, saucer = base === 'saucer'
  for (const [key, value] of Object.entries({ size, pot, wall, ledge, drop })) { const [low, high] = limits[key]; if (value !== undefined && !(value >= low && value <= high)) throw RangeError(`${key} must be between ${low} and ${high}`) }
  if (!Number.isInteger(seed) || seed < 0 || seed > 9999) throw RangeError('seed must be a whole number from 0 to 9999')
  if (!Object.hasOwn(TIERS, detail)) throw RangeError('detail must be full, medium or light')
  if (!potFinishes.includes(finish)) throw RangeError('Unknown pot finish: ' + finish)
  if (blooms !== 'none' && !Object.hasOwn(flowerColours, blooms)) throw RangeError('Unknown flower colour: ' + flower)
  if (blooms !== 'none' && !kind.flower) throw RangeError(species + ' has no flowers to colour')
  if (!['saucer', 'none'].includes(base)) throw RangeError('base must be saucer or none')
  const radius = pot / 2
  if (wall !== undefined && wall < radius) throw RangeError('wall must be at least half the pot')
  if (ledge !== undefined && ledge < radius) throw RangeError('ledge must be at least half the pot')
  const tier = TIERS[detail], form = formOf(finish), lift = saucer ? .0035 : 0, top = form.soil * radius + lift, leaves = new Sprout(tier.share), flowers = new Sprout(tier.share), reach = kind.reach * size

  // Leaves that would grow into the wall turn along it. What still reaches it eases off.
  const eased = (d, limit) => { const free = .7 * limit; return d <= free ? d : free + (limit - free) * tanh((d - free) / (limit - free)) }
  const close = wall === undefined ? 0 : clamp(1 - (wall - radius * .5) / reach)
  const away = a => { if (!close) return a; const c = cos(a), s = sin(a); return s >= 0 ? a : Math.atan2(s * (1 - close), c) }
  const g = { r: random(seed * 131 + species.length * 7 + species.charCodeAt(1)), fine: tier.fine, stem: tier.stem, leaves, flowers, colours: flowerColours[blooms]?.map(tone), away, rim: form.wide * radius / size, base: -top / size, ledge: ledge === undefined ? undefined : ledge / size, drop: drop / size, size, hold: undefined }
  // What would grow through the table lies on it, the lowest parts closest. At the edge of a shelf a leaf bends down over it.
  const settled = y => y > .01 ? y : .001 + .009 * Math.exp((y - .01) / .009)
  const settle = (p, i) => {
    let y = p[i + 1] + top, inside = ledge === undefined ? Infinity : ledge + .001 - p[i + 2]
    if (y > .01 || inside <= 0) return
    if (y < 0 && inside < Infinity) { const out = min(inside, -y); y += out; inside -= out; p[i + 2] += out }
    p[i + 1] = lerp(y, settled(y), min(1, inside / .01)) - top
  }
  grow[species](g)
  for (const part of [leaves, flowers]) for (let i = 0; i < part.count; i++) {
    for (const k of [0, 1, 2]) part.position[3 * i + k] *= size
    part.sway[2 * i] *= size
    settle(part.position, 3 * i)
    if (wall !== undefined && part.position[3 * i + 2] < 0) part.position[3 * i + 2] = -eased(-part.position[3 * i + 2], wall)
  }

  const wind = { time: { value: 0 }, strength: { value: 0 } }, root = new Group(), own = { terracotta: clay, copper }[finish]
  const vessel = turned(rounded(form.line, tier.share === 1 && tier.fine), radius, tier.sides)
  // Rounding the foot takes a little off it.
  vessel.computeBoundingBox()
  vessel.translate(0, lift - vessel.boundingBox.min.y, 0)
  const dish = saucer && turned(rounded([[0, 0], [.8, 0], [.86, .02], [.98, .2], [1, .235], [.985, .25], [.955, .235], [.85, .07], [.8, .05], [0, .05]], tier.share === 1 && tier.fine), radius, tier.sides)
  const add = (name, geometry, look) => { const mesh = new Mesh(geometry, look); mesh.name = name; root.add(mesh); return mesh }
  add('Pot', dish ? mergeGeometries([vessel, dish]) : vessel, own ? new MeshStandardMaterial({ name: finish, ...own }) : material(finish))
  add('Soil', soil(form.wide * radius, seed, tier), new MeshStandardMaterial({ name: 'Soil', vertexColors: true, roughness: 1 })).position.y = top
  const living = (name, sprout, roughness) => { const mesh = add(name, sprout.geometry(), swaying(new MeshStandardMaterial({ name, vertexColors: true, roughness, side: DoubleSide }), wind)); mesh.position.y = top }
  living('Plant', leaves, kind.gloss)
  if (flowers.count) living('Flowers', flowers, .72)
  root.name = 'Houseplant'
  /** Moves the leaves. time in seconds. strength 1 is a slow draught indoors and 0 stands still. */
  const sway = (time, strength = 1) => { wind.time.value = time; wind.strength.value = strength }
  return { root, wind, sway }
}
