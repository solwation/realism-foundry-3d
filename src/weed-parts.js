// Weeds as plain numbers: how each grows, in which season, and where they stand. No three.js here. Metres.
import { linear } from './grass-parts.js'
import { random } from './noise.js'
import { clamp, lerp, mix, smooth, weedPicture } from './weed-paint.js'

const { abs, cos, ceil, floor, hypot, max, min, PI, round, sin, sqrt } = Math, TAU = 2*PI, turn = 2.39996

/**
 * `tall` is the height of a full-grown plant in summer and `per` how many stand on a square metre where they have the
 * place to themselves. `low` ones keep to gaps and gravel. `leaf` is how long, and `reach` how far from its middle a plant covers.
 */
export const weeds = {
  nettle: { tall: [.6, 1.25], per: 52, leaf: .1, green: 0x3f6b2c, reach: .11 },
  thistle: { tall: [.55, 1.2], per: 20, leaf: .16, green: 0x5c7d4a, reach: .17 },
  mugwort: { tall: [.8, 1.5], per: 24, leaf: .135, green: 0x58754a, stem: 0x6a3a30, reach: .18 },
  dock: { tall: [.5, 1.05], per: 9, leaf: .25, green: 0x54803a, stem: 0x84502f, reach: .26 },
  groundElder: { tall: [.25, .45], per: 48, leaf: .085, green: 0x5b9138, reach: .2 },
  dandelion: { tall: [.08, .22], per: 16, leaf: .15, green: 0x4f8232, low: true, reach: .14 },
  plantain: { tall: [.1, .24], per: 20, leaf: .115, green: 0x578a3c, low: true, reach: .13 },
  knotgrass: { tall: [.015, .05], per: 11, leaf: .2, green: 0x62854c, low: true, reach: .24 },
  annualGrass: { tall: [.05, .13], per: 60, leaf: .085, green: 0x6fa53c, low: true, reach: .07 }
}
/** Names that stand for several. The numbers are shares of the ground. */
export const mixtures = {
  tall: { nettle: 4, thistle: 1.4, mugwort: 2, dock: 1, groundElder: 2 },
  low: { dandelion: 2, plantain: 2, knotgrass: 2.2, annualGrass: 3 },
  mixed: { nettle: 3, thistle: 1, mugwort: 1.6, dock: 1, groundElder: 1.6, dandelion: 1, plantain: .8, annualGrass: 1.6 }
}
/**
 * `rise` is how high the tall ones have come, `leaf` how large the leaves are, `share` how many of them are left, and
 * `towards` what colour they turn to, by `by`. In winter the tall ones are dry stalks.
 */
export const seasons = {
  spring: { rise: .42, leaf: .8, share: 1, towards: 0x9cc244, by: .3, stalk: 0x7f9a4c },
  summer: { rise: 1, leaf: 1, share: 1, towards: 0x6d9a3c, by: .1, stalk: 0x7d8f4e },
  dry: { rise: .95, leaf: .95, share: .85, towards: 0xb9a452, by: .42, stalk: 0xa3935a },
  autumn: { rise: .95, leaf: .95, share: .72, towards: 0xb08a3a, by: .48, stalk: 0x927a4c },
  winter: { rise: .84, leaf: .6, share: .4, towards: 0x8a7d4e, by: .5, stalk: 0x8c7557, dead: true }
}
/** What each has at the end of its stalks, by season. */
const blooms = {
  nettle: { summer: 'tassel', dry: 'tassel', autumn: 'tassel', winter: 'tassel' },
  thistle: { summer: 'thistle_head', dry: 'fluff', autumn: 'fluff', winter: 'fluff' },
  mugwort: { summer: 'buds', dry: 'panicle', autumn: 'panicle', winter: 'panicle' },
  dock: { summer: 'docken', dry: 'rust', autumn: 'rust', winter: 'rust' },
  groundElder: { summer: 'umbel', dry: 'umbel' },
  dandelion: { spring: 'gold', summer: 'clock', dry: 'clock', autumn: 'gold' },
  plantain: { summer: 'ear', dry: 'tail', autumn: 'tail', winter: 'tail' },
  knotgrass: {},
  annualGrass: { spring: 'plume', summer: 'plume', dry: 'plume', autumn: 'plume' }
}
const leafOf = { nettle: 'nettle', thistle: 'thistle', mugwort: 'mugwort', dock: 'dock', groundElder: 'elder', dandelion: 'dandelion', plantain: 'plantain', knotgrass: 'knot', annualGrass: 'blade' }
/** The pictures that a plant needs in a season. */
export const picturesOf = (species, season) => [...new Set(['stalk', leafOf[species], blooms[species][season], ...species === 'dandelion' && season === 'spring' ? ['clock'] : []])].filter(Boolean)

/** The detail levels. `rows` is how many steps a leaf has along it, `fold` whether its halves are bent, `keep` the share of leaves and `cell` the pixels of a picture. */
export const levels = { full: { rows: 2, fold: true, keep: 1, cell: 256 }, light: { rows: 1, fold: false, keep: .62, cell: 128 }, far: { cell: 128 } }

/** Triangles with a place in a picture: { position, normal, colour, cell, uv, index, tall }. */
class Plant {
  constructor(tall) { Object.assign(this, { position: [], normal: [], colour: [], cells: [], uv: [], index: [], tall }) }
  put(p, n, c, cell, u, v) { const l = hypot(...n) || 1; this.position.push(...p); this.normal.push(...n.map(a => a/l)); this.colour.push(...c); this.cells.push(cell); this.uv.push(u, v); return this.cells.length - 1 }
  /** A leaf or a flower that starts at `at` towards `angle`, rises by `up` and bends down by `bow`, both in radians. `roll` turns it about its own length. */
  card(cell, at, angle, up, long, wide, colour, { rows = 1, fold = 0, bow = 0, roll = 0, flat = .5 } = {}) {
    const c = cos(angle), s = sin(angle), across = fold ? [1, 0, -1] : [1, -1]
    let p = at, e = up, last
    for (let i = 0; i <= rows; i++) {
      const t = i/rows, top = [-c*sin(e), cos(e), -s*sin(e)], side = [-s, 0, c], q = cos(roll), r = sin(roll), wing = side.map((v, k) => v*q + top[k]*r), level = top[1]*q - side[1]*r < 0 ? -1 : 1, face = top.map((v, k) => level*(v*q - side[k]*r))
      const row = across.map(w => this.put(p.map((v, k) => v + wing[k]*w*wide/2 + (w ? level*face[k]*fold*wide*.5 : 0)), [face[0]*(1 - flat) - fold*w*wing[0] + c*.25, face[1]*(1 - flat) + flat, face[2]*(1 - flat) - fold*w*wing[2] + s*.25], colour, cell, t, .5 - w/2))
      if (last) for (let k = 0; k + 1 < row.length; k++) this.index.push(last[k], row[k], row[k + 1], last[k], row[k + 1], last[k + 1])
      last = row
      if (i < rows) { e -= bow/rows; p = [p[0] + c*cos(e)*long/rows, p[1] + sin(e)*long/rows, p[2] + s*cos(e)*long/rows] }
    }
  }
  /** Two cards across each other, for what is round. */
  cross(cell, at, angle, up, long, wide, colour, bend) { for (const roll of [PI/4, -PI/4]) this.card(cell, at, angle, up, long, wide, colour, { ...bend, roll }) }
  /** A round picture as a shallow cone: its middle at `at`, its rim `wide` out and `rise` higher. Rays that leave its middle follow it up. */
  cup(cell, at, wide, rise, sides, turned, colour, face = .6) {
    const mid = this.put(at, [0, 1, 0], colour, cell, .5, .5), rim = Array.from({ length: sides }, (_, i) => { const a = TAU*i/sides + turned, c = cos(a), s = sin(a), k = 1/cos(PI/sides); return this.put([at[0] + k*wide*c, at[1] + rise, at[2] + k*wide*s], [c*(1 - face), face, s*(1 - face)], colour, cell, .5 + .5*k*c, .5 + .5*k*s) })
    for (let i = 0; i < sides; i++) this.index.push(mid, rim[(i + 1) % sides], rim[i])
  }
  /** A ball from a round picture, on four squares through its middle. They lean, so that none lies level with an eye or stands under it. */
  ball(cell, at, wide, turned, colour) {
    for (let i = 0; i < 4; i++) {
      const a = turned + i*PI/2, up = i % 2 ? .72 : .42, side = [-sin(a), 0, cos(a)], n = [cos(a)*sqrt(1 - up*up), up, sin(a)*sqrt(1 - up*up)], top = [-cos(a)*up, sqrt(1 - up*up), -sin(a)*up]
      const ids = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const d = side.map((q, k) => wide*(q*(u - .5) + top[k]*(v - .5))); return this.put(d.map((q, k) => q + at[k]), [d[0]/wide + n[0]*.3, 1, d[2]/wide + n[2]*.3], colour, cell, u, v) })
      this.index.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2])
    }
  }
  /** A stalk of three sides through points. `from` and `to` are how thick its ends are, or `from` lists it at each point. */
  stalk(points, from, to, colour, dark = .6) {
    let last
    points.forEach((p, i) => {
      const t = i/(points.length - 1), r = Array.isArray(from) ? from[i] : lerp(from, to, t), ring = [0, 1, 2].map(k => { const a = TAU*k/3; return this.put([p[0] + r*cos(a), p[1], p[2] + r*sin(a)], [cos(a), .45, sin(a)], colour.map(v => v*lerp(dark, 1, t)), 'stalk', t, .15 + .7*k/3) })
      if (last) for (let k = 0; k < 3; k++) { const q = (k + 1) % 3; this.index.push(last[k], ring[k], last[q], last[q], ring[k], ring[q]) }
      last = ring
    })
  }
  /** Less light among the leaves near the ground. */
  shade(deep, low) { for (let i = 0; i < this.cells.length; i++) { const k = lerp(low, 1, smooth(0, .75, this.position[3*i + 1]/deep)); for (let c = 0; c < 3; c++) this.colour[3*i + c] = min(1, this.colour[3*i + c]*k) } return this }
}

/** One weed on its root at the origin. `variant` gives others of the same kind. */
export function weedPlant({ species, season = 'summer', detail = 'full', growth = 1, variant = 0 }) {
  const w = weeds[species], s = seasons[season], L = levels[detail], r = random(species.length*7919 + variant*131 + species.charCodeAt(1)), dry = s.dead && !w.low && species !== 'groundElder', size = growth**.5
  const tall = lerp(...w.tall, .3 + .55*r())*growth*(w.low ? lerp(1, s.rise, .5) : s.rise), P = new Plant(tall), bloom = blooms[species][season], name = leafOf[species], clear = [1, 1, 1].map(v => v*.96)
  const green = mix(linear(w.green), linear(s.towards), s.by*(w.low ? .6 : 1)), stalk = w.stem ? mix(linear(s.stalk), linear(w.stem), s.dead ? .25 : .75) : linear(s.stalk), rows = L.rows, fold = L.fold ? .28 : 0
  // Leaves are as bright as their picture is pale. Older ones are yellower.
  const dye = (old = 0) => mix(green, linear(0xb9a040), old*(.05 + s.by*(w.low ? .4 : .6))).map(v => min(1, v*(1.05 + .5*(r() - .5))*1.25))
  const keeps = (k, share = s.share) => fract((k + 1)*.618) < L.keep**.5*share, fract = x => x - floor(x)
  const leaf = (at, angle, up, long, wide, { bow = .9, old = 0, flat, rows: steps = rows } = {}) => P.card(name, at, angle, up, long*s.leaf*size/L.keep**.35, wide*s.leaf*size/L.keep**.35, dye(old), { rows: steps, fold, bow, flat })
  const lean = (dry ? .22 : .06)*(.4 + r()), way = TAU*r(), on = t => { const d = lean*tall*t*t, b = .018*tall*sin(t*7 + variant); return [cos(way)*d + b, tall*t*(1 - .3*lean*t), sin(way)*d + b*.6] }, main = (from, to, steps = L.fold ? 5 : 2) => P.stalk(Array.from({ length: steps + 1 }, (_, i) => on(i/steps)), from, to, stalk)
  if (species === 'nettle') {
    main(.0032, .0014)
    const pairs = season === 'spring' ? 6 : 9
    for (let k = 0; k < pairs; k++) {
      const t = .2 + .78*(k/(pairs - 1))**.85, long = w.leaf*(1.1 - .72*smooth(.55, 1, t))*(season === 'spring' ? 1.05 : 1)
      for (const side of [0, 1]) { const a = k*PI/2 + side*PI + .5*(r() - .5) + variant; if (!dry && keeps(2*k + side)) leaf(on(t), a, .35 + .4*smooth(.7, 1, t), long, long*.62, { bow: 1.15, old: 1 - t }) }
      if (bloom && t > .5 && t < .97) for (let q = 0; q < (L.fold ? 4 : 2); q++) { const a = k*PI/2 + q*TAU/4 + .7 + r(), at = on(t); P.card(bloom, at, a, -.1, .075*size*(1.3 - .5*t), .034*size, dry ? [.62, .5, .42] : clear, { rows: L.fold ? 2 : 1, bow: .9, roll: r(), flat: .8 }) }
    }
  } else if (species === 'thistle') {
    main(.0042, .0018)
    const many = season === 'spring' ? 11 : 17
    if (!dry) for (let k = 0; k < many; k++) { const t = season === 'spring' ? .05 + .9*k/many : .1 + .76*k/many; if (keeps(k)) { const long = w.leaf*(1.12 - .6*t); leaf(on(t), k*turn, .55, long, long*.42, { bow: 1, old: 1 - t }) } }
    if (bloom) for (let k = 0; k < (L.fold ? 7 : 4); k++) {
      const t = .74 + .25*k/6, a = k*turn + 1, from = on(t), out = .1*(1.25 - t)*size*2, to = k === 6 ? from : [from[0] + cos(a)*out*.55, from[1] + out*.95, from[2] + sin(a)*out*.55]
      if (k < 6) P.stalk([from, to], .0016, .0012, stalk, 1)
      P.cross(bloom, to, a, 1.25, .04*size, .036*size, dry ? [.72, .66, .56] : clear)
    }
  } else if (species === 'mugwort') {
    const young = season === 'spring'
    main(...young ? [.0036, .0012] : [.0045, .0018])
    // Lobed leaves hide the stem up to the flowers. Narrow ones among the flowers are in their picture.
    const many = young ? 21 : L.fold ? 25 : 29, buds = bloom === 'buds', steps = L.fold ? 5 : 2
    // A place on the stem as it is drawn, in straight parts.
    const stem = t => { const i = min(steps - 1, floor(t*steps)), a = on(i/steps), b = on((i + 1)/steps); return a.map((v, j) => lerp(v, b[j], t*steps - i)) }
    if (!dry) for (let k = 0; k < many; k++) { const t = young ? .05 + .94*k/many : .07 + .66*k/many; if (keeps(k)) { const long = w.leaf*(1.15 - (young ? .35 : .55)*t); leaf(stem(t), k*turn, .5 + (young ? .5*t*t : 0), long, long*.8, { bow: .9, old: 1 - t }) } }
    if (bloom) for (let k = 0; k < (L.fold ? 15 : 8); k++) {
      const t = .46 + .53*k/(L.fold ? 14 : 7), a = k*turn + .6, long = (.3*(1.06 - t) + .07)*size
      // They leave the stem and then rise along it.
      P.card(bloom, stem(t), a, buds ? .9 : 1.02, long, buds ? long*.34 + .02*size : long*.25 + .012*size, (dry ? [.74, .66, .58] : clear).map(v => v*(.82 + .25*r())), { rows: L.fold ? 2 : 1, bow: -.38, roll: TAU*r(), flat: .7 })
    }
    if (bloom) P.cross(bloom, stem(.95), 0, 1.45, .13*size, (buds ? .06 : .045)*size, dry ? [.74, .66, .58] : clear)
  } else if (species === 'dock') {
    const rosette = dry ? 3 : 8
    for (let k = 0; k < rosette; k++) if (keeps(k, dry ? 1 : s.share)) { const long = w.leaf*(dry ? .55 : .85 + .4*r()), a = k*turn + .4*r(), from = [.012*cos(a), .004, .012*sin(a)], foot = [from[0] + .05*cos(a), .05 + .05*r(), from[2] + .05*sin(a)]; if (L.fold) P.stalk([from, foot], .0026, .002, linear(0x8a7a4c), .8); leaf(foot, a, .6 + .5*r(), long, long*.45, { bow: .75, old: r() }) }
    if (season !== 'spring') {
      main(.0052, .0024)
      if (!dry) for (let k = 0; k < 6; k++) { const t = .14 + .5*k/6; if (keeps(k)) leaf(on(t), k*turn + 1, .8, w.leaf*(.9 - .75*t), w.leaf*(.9 - .75*t)*.38, { bow: .8, old: 1 - t }) }
      const tone = dry ? [.5, .46, .44] : clear
      // Slender branches that leave the stem well apart and rise along it.
      for (let k = 0; k < (L.fold ? 8 : 5); k++) { const t = .36 + .5*k/(L.fold ? 7 : 4), a = k*turn, long = (.36*(1.02 - t) + .07)*size; P.card(bloom, on(t), a, (L.fold ? .8 : .95) + .2*r(), long, .036*size, tone, { rows, bow: -.45, roll: TAU*r() }) }
      const from = on(.58), d = on(1).map((v, j) => v - from[j])
      P.cross(bloom, from, Math.atan2(d[2], d[0]), Math.atan2(d[1], hypot(d[0], d[2])), 1.1*hypot(...d), .042*size, tone)
    }
  } else if (species === 'groundElder') {
    const many = season === 'winter' ? 1 : season === 'spring' ? 4 : 5
    for (let k = 0; k < many; k++) {
      const a = k*turn + r(), high = tall*(.62 + .38*r()), out = .05 + .09*r(), foot = [.012*cos(a), 0, .012*sin(a)], top = [out*cos(a), high, out*sin(a)]
      P.stalk(L.fold ? [foot, [top[0]*.45, high*.6, top[2]*.45], top] : [foot, top], .0016, .001, stalk, .5)
      // Three groups of three leaflets.
      for (const [b, l] of [[0, 1], [1.15, .92], [-1.15, .92]]) {
        const at = [top[0] + cos(a + b)*.018, high + .002, top[2] + sin(a + b)*.018], long = w.leaf*l*(.85 + .3*r())
        for (const [c, q] of [[0, 1], [.95, .86], [-.95, .86]]) if (L.fold || !c) leaf(at, a + b + c, .22, long*q*(L.fold ? 1 : 1.3), long*.6*q*(L.fold ? 1 : 1.9), { bow: .5, old: r()*.6, rows: 1 })
      }
    }
    if (bloom && variant % 3 === 0) { const a = way, top = [.03*cos(a), tall*1.5, .03*sin(a)]; P.tall = tall*1.5; P.stalk([[0, 0, 0], [.01*cos(a), tall*.8, .01*sin(a)], top], .0026, .0016, stalk, .5); const white = season === 'dry' ? [.72, .66, .5] : clear, wide = .045*size
      // Rays that spread from the stalk, and the flowers at their ends as a low dome.
      P.cup(bloom, top, wide*.94, wide*.62, L.fold ? 7 : 4, a, white.map(v => v*.72)); P.cup(bloom, [top[0], top[1] + wide*.95, top[2]], wide, -wide*.3, L.fold ? 8 : 5, a + .3, white, .85) }
  } else if (species === 'dandelion') {
    for (let k = 0; k < 10; k++) if (keeps(k)) { const a = k*turn + .3*r(), long = w.leaf*(.75 + .45*r()); leaf([.004*cos(a), .003, .004*sin(a)], a, .2 + .5*r(), long, long*.27, { bow: .55, old: r()*.5 }) }
    if (bloom) for (let k = 0; k < (season === 'spring' ? 3 : 1); k++) {
      const a = k*2.1 + way, seeded = bloom === 'clock' || k === 2, high = tall*(seeded ? 1.05 : .55 + .35*r()), top = [.045*cos(a), high, .045*sin(a)], wide = (seeded ? .042 : .04)*size
      const stem = [[0, 0, 0], [.03*cos(a), high*.55, .03*sin(a)]], skin = linear(0xa79b72)
      // A green cup holds the flower. It has withered under a clock.
      if (seeded || !L.fold) P.stalk([...stem, top], .0019, .0015, skin, .7)
      else P.stalk([...stem, [top[0], high - wide*.24, top[2]], [top[0], high + wide*.06, top[2]]], [.0019, .0015, .0017, wide*.2], 0, mix(skin, linear(0x6f9440), .6), .7)
      if (seeded) P.ball('clock', [top[0], high + .008, top[2]], wide*1.06, a + .4, clear)
      // Rays in layers: the outer ones spread, and the inner ones stand up.
      else for (const [out, up, rise, sides, tone] of L.fold ? [[.5, 0, .14, 7, [.93, .93, .96]], [.37, .05, .23, 5, clear], [.2, .1, .21, 4, [1, .84, .7]]] : [[.5, 0, .14, 5, clear], [.3, .06, .22, 4, clear]]) P.cup(bloom, [top[0], high + up*wide, top[2]], wide*out, wide*rise, sides, a + out*9, tone)
    }
  } else if (species === 'plantain') {
    for (let k = 0; k < 8; k++) if (keeps(k)) { const a = k*turn + .3*r(), long = w.leaf*(.8 + .4*r()); leaf([.004*cos(a), .003, .004*sin(a)], a, .35 + .4*r(), long*1.22, long*.66, { bow: .85, old: r()*.6 }) }
    if (bloom) for (let k = 0; k < (dry ? 1 : 3); k++) { const a = k*turn + way, high = tall*(.7 + .35*r()), c = s.dead ? [.6, .52, .44] : clear; P.cross(bloom, [.01*cos(a), 0, .01*sin(a)], a, 1.2, high, .0115*size, c, { rows, bow: -.3 }) }
  } else if (species === 'knotgrass') {
    // Runners that lie along the ground, bend as they go and send out side shoots.
    for (let k = 0; k < (L.fold ? 8 : 5); k++) {
      const long = w.leaf*(.35 + .85*r())
      let a = k*turn + 1.1*r(), at = [0, .005 + .006*r(), 0]
      for (let i = 0; i < 2; i++) {
        const part = long*(i ? .6 : .55), up = .06 + .25*r()*i
        P.card(name, at, a, up, part*1.12, part*.4, dye(r()*.5), { rows: L.fold ? 2 : 1, fold, bow: up*1.4, flat: .8 })
        if (L.fold && r() < .75) P.card(name, [at[0] + cos(a)*part*.4, at[1] + .004, at[2] + sin(a)*part*.4], a + (r() < .5 ? 1 : -1)*(.5 + .5*r()), .2*r() + .08, part*(.5 + .5*r()), part*.25, dye(r()*.5), { bow: .2, flat: .8 })
        at = [at[0] + cos(a)*part, at[1] + .002, at[2] + sin(a)*part]; a += 1.1*(r() - .5)
      }
    }
  } else {
    for (let k = 0; k < (L.fold ? 20 : 9); k++) { const a = k*turn + r(), long = w.leaf*(.55 + .7*r())*growth**.5, from = [.02*cos(a)*r(), 0, .02*sin(a)*r()]; P.card(name, from, a + .8*(r() - .5), .7 + .75*r(), long, .0036*(L.fold ? 1 : 2), dye(r()*.7), { rows: L.fold ? 2 : 1, bow: .5 + 1.5*r()*r() }) }
    if (bloom) for (let k = 0; k < (L.fold ? 4 : 2); k++) { const a = k*turn + way, high = tall*(.7 + .4*r()), top = [.022*cos(a), high*.6, .022*sin(a)]; P.stalk([[0, 0, 0], top], .0006, .0005, stalk, .7); P.card(bloom, top, a, 1.05, high*.5, high*.42, season === 'dry' ? [.95, .84, .62] : clear, { roll: TAU*r(), flat: .8 }) }
  }
  return P.shade(w.low ? .03 : tall, w.low ? .75 : .45)
}

/** Share of the light that a plant's triangles throw back, seen from the side or from above, as bytes of a picture `n` wide. */
function seen(P, { pixels, size, place }, n, [low, high, reach], top) {
  const m = 2*n, near = new Float32Array(m*m).fill(-Infinity), rgb = new Float32Array(3*m*m), solid = new Uint8Array(m*m), light = pixels.length ? Array.from({ length: 256 }, (_, v) => { v /= 255; return v <= .04045 ? v/12.92 : ((v + .055)/1.055)**2.4 }) : []
  const at = i => { const [x, y, z] = P.position.slice(3*i, 3*i + 3); return top ? [(x/reach + 1)*m/2, (z/reach + 1)*m/2, y] : [(x/reach + 1)*m/2, (y - low)/(high - low)*m, z] }, uv = P.cells.map((cell, i) => place(cell, P.uv[2*i], P.uv[2*i + 1]))
  for (let t = 0; t < P.index.length; t += 3) {
    const ids = P.index.slice(t, t + 3), [a, b, c] = ids.map(at), area = (b[0] - a[0])*(c[1] - a[1]) - (b[1] - a[1])*(c[0] - a[0])
    if (abs(area) < 1e-6) continue
    for (let y = max(0, floor(min(a[1], b[1], c[1]))); y < min(m, ceil(max(a[1], b[1], c[1]))); y++) for (let x = max(0, floor(min(a[0], b[0], c[0]))); x < min(m, ceil(max(a[0], b[0], c[0]))); x++) {
      const X = x + .5, Y = y + .5, v = ((X - a[0])*(c[1] - a[1]) - (Y - a[1])*(c[0] - a[0]))/area, w = ((b[0] - a[0])*(Y - a[1]) - (b[1] - a[1])*(X - a[0]))/area, u = 1 - v - w
      if (u < 0 || v < 0 || w < 0) continue
      const z = u*a[2] + v*b[2] + w*c[2], k = y*m + x, q = [0, 1].map(j => clamp(u*uv[ids[0]][j] + v*uv[ids[1]][j] + w*uv[ids[2]][j])), i = 4*(min(size - 1, floor(q[1]*size))*size + min(size - 1, floor(q[0]*size)))
      if (z <= near[k] || pixels[i + 3] < 110) continue
      near[k] = z; solid[k] = 1
      for (let j = 0; j < 3; j++) rgb[3*k + j] = light[pixels[i + j]]*(u*P.colour[3*ids[0] + j] + v*P.colour[3*ids[1] + j] + w*P.colour[3*ids[2] + j])
    }
  }
  const mean = [0, 0, 0], out = new Float32Array(4*n*n)
  let sum = 0
  for (let k = 0; k < m*m; k++) if (solid[k]) { sum++; for (let j = 0; j < 3; j++) mean[j] += rgb[3*k + j] }
  for (let j = 0; j < 3; j++) mean[j] /= max(1, sum)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 0
    const c = [0, 0, 0]
    for (const k of [0, 1, m, m + 1]) { const i = 2*y*m + 2*x + k; if (solid[i]) { a++; for (let j = 0; j < 3; j++) c[j] += rgb[3*i + j] } }
    out.set([...(a ? c.map(v => v/a) : mean), a/4], 4*(y*n + x))
  }
  return out
}
/** Plants from afar, as two pictures each: { pixels, size, boxes }. The side is the lower half of the square, and the top the upper half. */
export function* farPicture(plants, near, cell, spent) {
  const across = ceil(Math.sqrt(plants.length)), size = 2*across*cell, pixels = new Uint8Array(4*size*size), boxes = []
  const code = v => round(255*(v <= .0031308 ? 12.92*v : 1.055*v**(1/2.4) - .055))
  for (const [k, P] of plants.entries()) {
    const reach = P.position.reduce((m, v, i) => i % 3 === 1 ? m : max(m, abs(v)), 0), high = P.position.reduce((m, v, i) => i % 3 === 1 ? max(m, v) : m, 0), box = [0, high, reach], i0 = k % across, j0 = floor(k/across)
    for (const top of [0, 1]) {
      if (spent()) yield
      const data = seen(P, near, cell, box, !!top)
      for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) { const from = 4*(y*cell + x), to = 4*((2*j0*cell + top*cell + y)*size + i0*2*cell + x); for (let c = 0; c < 3; c++) pixels[to + c] = code(clamp(data[from + c])); pixels[to + 3] = round(255*clamp(1.5*data[from + 3])) }
    }
    boxes.push({ high, reach, place: (top, u, v) => { const e = .5/cell; return [(2*i0 + clamp(u)*(1 - 2*e) + e)*cell/size, (2*j0 + top + clamp(v)*(1 - 2*e) + e)*cell/size] } })
  }
  return { pixels, size, boxes }
}
/** A plant from afar: its picture from the side on two cards across each other, and the one from above lying between them. */
export function farPlant({ high, reach, place }) {
  const P = new Plant(high), uv = []
  const quad = (corners, n, top) => { const first = P.cells.length; corners.forEach(([x, y, z], k) => { P.put([x, y, z], n, top ? [.86, .86, .86] : [.55, .55, .55].map(v => v + (k > 1 ? .3 : 0)), '', 0, 0); uv.push(...place(top, k & 1, k >> 1)) }); P.index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3) }
  for (const a of [.4, .4 + PI/2]) { const c = cos(a)*reach, s = sin(a)*reach; quad([[-c, 0, -s], [c, 0, s], [-c, high, -s], [c, high, s]], [0, 1, 0], 0) }
  const y = high*(high > reach ? .62 : .5)
  quad([[-reach, y, -reach], [reach, y, -reach], [-reach, y, reach], [reach, y, reach]], [0, 1, 0], 1)
  P.at = uv
  return P
}

/** Shares of the ground by species, from a name or `{ nettle: 2, dock: 1 }`. */
export function mixtureOf(wanted) {
  const list = typeof wanted === 'string' ? Object.hasOwn(weeds, wanted) ? { [wanted]: 1 } : Object.hasOwn(mixtures, wanted) ? mixtures[wanted] : null : wanted
  if (!list || typeof list !== 'object') throw RangeError('Unknown weeds: ' + wanted)
  const all = Object.entries(list).filter(([, n]) => n !== 0), sum = all.reduce((s, [, n]) => s + n, 0)
  for (const [name, n] of all) if (!Object.hasOwn(weeds, name) || !(n > 0) || !Number.isFinite(n)) throw RangeError(`Unknown weeds: ${name} ${n}`)
  if (!all.length) throw RangeError('No weeds')
  return Object.fromEntries(all.map(([name, n]) => [name, n/sum]))
}

export { weedPicture }
