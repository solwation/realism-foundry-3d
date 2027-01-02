import { clamp, linear, smooth } from './grass-parts.js'
import { random } from './noise.js'

// Plants in and along a slow river, in plain numbers: what each looks like, where it grows and when. No three.js here.
// A vertex sits `offset` metres from a point that is the share `on` of the way from the root to the top, so that the same
// plant can stand in any depth and have any height. Metres.

const { PI, abs, cos, exp, hypot, max, min, sin, sqrt } = Math, TAU = 2*PI
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v)*t), times = (c, k) => c.map(v => min(1, v*k))

/**
 * `height` is from a low to a tall one in summer, and for those under water how long they are. `depth` is the water they
 * stand in, from and to, where less than nothing is above the water, and `best` where most stand. `bank` is how far from the
 * water's edge they go on land. `many` is plants per square metre where they are dense, `wide` how far one reaches and
 * `months` when it flowers in southern Sweden.
 * `way` is what holds it up: it stands, it floats on its stem, or it hangs in the water.
 */
export const waterSpecies = {
  reed: { way: 'stand', layer: 'edge', height: [1.7, 2.8], depth: [-.35, .85], best: .25, bank: 1.6, many: 46, wide: .35, months: [8, 9, 10, 11, 12, 1, 2, 3], share: 1.5 },
  bulrush: { way: 'stand', layer: 'edge', height: [1.4, 2.2], depth: [-.15, .55], best: .2, bank: .7, many: 11, wide: .4, months: [7, 8, 9, 10, 11, 12, 1, 2, 3], share: 1.1 },
  sedge: { way: 'stand', layer: 'edge', height: [.55, 1], depth: [-.45, .28], best: -.02, bank: 2.2, many: 15, wide: .4, months: [5, 6, 7], share: 1.2 },
  rush: { way: 'stand', layer: 'edge', height: [.5, .95], depth: [-.6, .12], best: -.12, bank: 2.8, many: 5, wide: .35, months: [6, 7, 8, 9], share: .8 },
  iris: { way: 'stand', layer: 'edge', height: [.65, 1.1], depth: [-.25, .3], best: .05, bank: 1, many: 9, wide: .3, months: [6, 7], share: 1 },
  loosestrife: { way: 'stand', layer: 'edge', height: [.7, 1.4], depth: [-.55, .08], best: -.12, bank: 2.4, many: 15, wide: .25, months: [7, 8, 9], share: .8 },
  meadowsweet: { way: 'stand', layer: 'edge', height: [.7, 1.3], depth: [-.9, -.02], best: -.3, bank: 4, many: 13, wide: .3, months: [6, 7, 8], share: .9 },
  willowherb: { way: 'stand', layer: 'edge', height: [.9, 1.6], depth: [-.8, .03], best: -.22, bank: 3.2, many: 20, wide: .25, months: [7, 8, 9], share: .7 },
  butterbur: { way: 'stand', layer: 'edge', height: [.4, .8], depth: [-.9, -.05], best: -.3, bank: 3.5, many: 7, wide: .5, months: [3, 4, 5], share: .6 },
  yellowLily: { way: 'float', layer: 'top', height: [1, 1], depth: [.45, 2.6], best: 1.2, bank: 0, many: .8, wide: .8, months: [6, 7, 8], share: 1 },
  whiteLily: { way: 'float', layer: 'top', height: [1, 1], depth: [.4, 2.1], best: .9, bank: 0, many: .9, wide: .75, months: [6, 7, 8, 9], share: .8 },
  duckweed: { way: 'float', layer: 'film', height: [1, 1], depth: [.02, 3], best: .3, bank: 0, many: 26, wide: .2, months: [], share: 1, still: true },
  ribbonweed: { way: 'hang', layer: 'below', height: [.9, 2], depth: [.25, 2.4], best: .8, bank: 0, many: 5, wide: .5, months: [], share: 1 },
  pondweed: { way: 'hang', layer: 'below', height: [.45, 1.3], depth: [.3, 3], best: 1.1, bank: 0, many: 5, wide: .3, months: [], share: .8 }
}
/** `green` and `dry` are how many of the plants there are living and dead, `tall` how high the living are. */
const year = (spring, summer, autumn, winter) => ({ spring, summer, autumn, winter })
const herb = year({ green: 1, tall: .32, dry: .12 }, { green: 1, tall: 1, dry: 0 }, { green: .55, tall: .95, dry: .45 }, { green: 0, tall: 1, dry: .5 })
const wet = year({ green: .7, tall: .45 }, { green: 1, tall: 1 }, { green: .8, tall: .85 }, { green: .35, tall: .25 })
export const waterSeasons = {
  reed: year({ green: .55, tall: .34, dry: .4 }, { green: 1, tall: 1, dry: 0 }, { green: .6, tall: 1, dry: .4 }, { green: 0, tall: 1, dry: .8 }),
  bulrush: year({ green: .8, tall: .42, dry: .25 }, { green: 1, tall: 1, dry: 0 }, { green: .5, tall: 1, dry: .5 }, { green: 0, tall: 1, dry: .65 }),
  sedge: year({ green: .8, tall: .5, dry: .25 }, { green: 1, tall: 1, dry: 0 }, { green: .5, tall: .95, dry: .5 }, { green: 0, tall: 1, dry: .8 }),
  rush: year({ green: .9, tall: .8, dry: .1 }, { green: 1, tall: 1, dry: 0 }, { green: .8, tall: 1, dry: .2 }, { green: .4, tall: .85, dry: .6 }),
  iris: year({ green: 1, tall: .5, dry: 0 }, { green: 1, tall: 1, dry: 0 }, { green: .4, tall: .95, dry: .5 }, { green: 0, tall: 1, dry: .5 }),
  loosestrife: herb, meadowsweet: herb, willowherb: herb,
  butterbur: year({ green: 1, tall: .55, dry: 0 }, { green: 1, tall: 1, dry: 0 }, { green: .7, tall: .8, dry: .2 }, { green: 0, tall: 1, dry: 0 }),
  yellowLily: year({ green: .6, tall: 1, size: .6 }, { green: 1, tall: 1 }, { green: .6, tall: 1, size: .9 }, { green: 0, tall: 1 }),
  whiteLily: year({ green: .6, tall: 1, size: .6 }, { green: 1, tall: 1 }, { green: .6, tall: 1, size: .9 }, { green: 0, tall: 1 }),
  duckweed: year({ green: .25, tall: 1 }, { green: 1, tall: 1 }, { green: .8, tall: 1 }, { green: 0, tall: 1 }),
  ribbonweed: wet, pondweed: wet
}
/** The month of a season where nothing else is said. */
export const ownWaterMonth = { spring: 5, summer: 7, autumn: 9, winter: 1 }
/** Living green leans towards this colour, by this much. */
export const waterTints = { spring: [linear(0xa8c84e), .22], summer: [linear(0x6f9a3c), 0], autumn: [linear(0x9c8a3a), .34], winter: [linear(0x8a8450), .45] }

const straw = linear(0xc9b078), husk = linear(0xa58d5c), bark = linear(0x6a4f33), rust = linear(0x76553c)

/**
 * One plant as triangles. `form` is `green` or `dry`. `detail` is `full`, `light` or `far`. `head` is 1 for flowers and
 * seed heads, which a plant without them folds away.
 */
export function waterShape(name, detail = 'full', form = 'green', month = 7) {
  const kind = waterSpecies[name], tall = (kind.height[0] + kind.height[1])/2, q = { full: 2, light: 1, far: 0 }[detail], dry = form === 'dry'
  const r = random([...name + form].reduce((s, c) => s*31 + c.charCodeAt() | 0, 11))
  const offset = [], normal = [], colour = [], on = [], head = [], index = []
  const put = (p, n, c, at, top = 0) => { const l = hypot(...n) || 1; offset.push(...p); normal.push(...n.map(v => v/l)); colour.push(...c.map(v => clamp(v))); on.push(at); head.push(top); return on.length - 1 }
  const tri = (...v) => index.push(...v), quad = (a, b, c, d) => index.push(a, b, c, b, d, c)
  /** What is low in the stand gets less light. */
  const dim = at => .42 + .58*smooth(0, .75, at)

  /** A stem through points [x, y, z, on]. Far away it is a flat strip. */
  const stem = (points, thick, c, { top = 0, sides = q > 1 ? 4 : 3, tip = c, thin = .5 } = {}) => {
    let last
    points.forEach(([x, y, z, at], i) => {
      const t = i/(points.length - 1), R = thick*(1 - (1 - thin)*t), e = times(mix(c, tip, t), kind.way === 'stand' ? dim(at) : 1)
      const ring = q ? Array.from({ length: sides }, (_, k) => { const a = TAU*k/sides; return put([x + R*cos(a), y, z + R*sin(a)], [cos(a), .35, sin(a)], e, at, top) }) : [-1, 1].map(s => put([x + 1.5*s*R, y, z + .7*s*R], [.3*s, .5, 1], e, at, top))
      if (last) if (q) for (let k = 0; k < sides; k++) { const n = (k + 1) % sides; quad(last[k], ring[k], last[n], ring[n]) } else quad(last[0], ring[0], last[1], ring[1])
      last = ring
    })
  }
  /**
   * A leaf along path(t) => [x, y, z, on], `half(t)` wide to each side. `a` is the way it points, and `turn` twists it.
   * It is folded a little along its middle when seen near.
   */
  const leaf = (path, half, a, steps, c, tip, { fold = .25, turn = () => 0, top = 0, low = .75, shade = true, rib = 1.12 } = {}) => {
    const at = t => { const [x, y, z, o] = path(t); return [x, y + o*tall, z] }, folded = q > 1 && fold
    let last
    for (let i = 0; i <= steps; i++) {
      const t = i/steps, [x, y, z, o] = path(t), p = at(max(0, t - .02)), n = at(min(1, t + .02)), along = n.map((v, k) => v - p[k]), w = half(t), b = a + PI/2 + turn(t)
      const side = [cos(b), 0, sin(b)], up = [side[1]*along[2] - side[2]*along[1], side[2]*along[0] - side[0]*along[2], side[0]*along[1] - side[1]*along[0]], l = hypot(...up) || 1, flip = up[1] + .3*(up[0]*cos(a) + up[2]*sin(a)) < 0 ? -1 : 1
      const face = up.map(v => v/l*flip), e = times(mix(c, tip, t), (low + (1 - low)*t)*(shade && kind.way === 'stand' ? dim(o) : 1))
      const lit = s => [face[0]*.75 + .2*cos(a) + s*side[0]*.35, face[1]*.75 + .45, face[2]*.75 + .2*sin(a) + s*side[2]*.35]
      const row = i === steps && w < 1e-4 ? [put([x, y, z], lit(0), e, o, top)] : (folded ? [-1, 0, 1] : [-1, 1]).map(s => put([x + side[0]*s*w - face[0]*(s ? 0 : fold*w), y - face[1]*(s ? 0 : fold*w), z + side[2]*s*w - face[2]*(s ? 0 : fold*w)], lit(s), s ? e : times(e, rib), o, top))
      if (last) for (let k = 0; k < last.length - 1; k++) row.length > 1 ? quad(last[k], row[k], last[k + 1], row[k + 1]) : tri(last[k], row[0], last[k + 1])
      last = row
    }
  }
  /** A narrow blade from the root that bends over by `out` metres, `high` of the plant's height. */
  const blade = (a, high, out, w, c, tip, { from = 0, droop = 0, steps = [2, 3, 6][q], turn = 0, top = 0, keel = .2 } = {}) =>
    leaf(t => { const d = from + out*t**2.2; return [d*cos(a), 0, d*sin(a), high*(t - droop*t**4)] }, t => w*(t < .55 ? .7 + .55*t : 1)*sqrt(max(0, 1 - t**4)), a, steps, c, tip, { fold: keel, turn: t => turn*(t - .3), top })
  /** A head of soft bits round an axis, from `a0` to `a1` of the height. */
  const petal = (x, y, z, at, a, rise, long, half, c, tip, top = 1) => {
    const d = [cos(a)*cos(rise), sin(rise), sin(a)*cos(rise)], s = [-sin(a), 0, cos(a)], n = [-d[0]*.5 + .3*cos(a), .9, -d[2]*.5 + .3*sin(a)], p = (u, v) => [x + d[0]*u + s[0]*v, y + d[1]*u, z + d[2]*u + s[2]*v]
    const foot = put(p(0, 0), n, c, at, top), l = put(p(long*.62, half), n, mix(c, tip, .7), at, top), m = put(p(long*.62, -half), n, mix(c, tip, .7), at, top), e = put(p(long, 0), n, tip, at, top)
    tri(foot, l, m); tri(l, e, m)
  }

  /** A flat petal that faces along n, `long` from its foot in the direction `spin` gives round n. */
  const flake = (p, n, spin, long, half, c, tip, at, cup = 0) => {
    const l = hypot(...n), f = n.map(v => v/l), e = hypot(f[0], f[2]) || 1, side = [-f[2]/e, 0, f[0]/e], up = [-f[1]*side[2], side[2]*f[0] - side[0]*f[2], f[1]*side[0]], d = [0, 1, 2].map(k => side[k]*cos(spin) + up[k]*sin(spin)), w = [0, 1, 2].map(k => up[k]*cos(spin) - side[k]*sin(spin))
    const to = (u, v) => p.map((c, k) => c + d[k]*u + w[k]*v + f[k]*cup*u*u/long), lit = f.map((v, k) => v + (k === 1 ? .45 : 0))
    const foot = put(to(0, 0), lit, c, at, 1), a = put(to(long*.6, half), lit, tip, at, 1), b = put(to(long*.6, -half), lit, tip, at, 1), o = put(to(long, 0), lit, tip, at, 1)
    tri(foot, a, b); tri(a, o, b)
  }

  if (name === 'reed') {
    const rod = dry ? straw : linear(0x76944a), green = dry ? linear(0xbfa76e) : linear(0x4f7d2c), tip = dry ? straw : linear(0x769c48), bow = .05
    // It nods where the plume weighs on it.
    const at = t => { const d = bow*t*t + .05*smooth(.85, 1, t)**1.5; return [d*cos(.4*smooth(.85, 1, t)), 0, d*sin(.4*smooth(.85, 1, t)), t] }
    stem((q ? q > 1 ? [0, .3, .6, .87, .94, 1] : [0, .5, 1] : [0, 1]).map(at), q ? .0042 : .006, rod, { tip: dry ? straw : linear(0x9db25c), sides: 3 })
    // Leaves stand out on two sides and droop. In winter most have fallen.
    const count = dry ? [1, 2, 3][q] : [3, 6, 10][q], along = linear(0x86a552)
    for (let i = 0; i < count; i++) {
      const h = .3 + .58*(i + .3*r())/count, a = (i % 2)*PI + .9*(r() - .5) + .4, long = (.3 + .2*r())*(h > .8 ? .8 : 1)*(dry ? .7 : 1), [x, , z] = at(h), lift = dry ? .15 : .55 + .2*r(), w = (q ? .011 : .018)*(dry ? .6 : 1)
      leaf(t => [x + long*cos(a)*(t - .1*t*t), long*(lift*t - (dry ? .85 : .62)*t*t), z + long*sin(a)*(t - .1*t*t), h], t => w*(t < .25 ? .55 + 1.8*t : 1.27*(1 - t)**.75), a, [1, 2, 5][q], dry ? green : along, dry ? tip : green, { turn: t => .5*t })
    }
    // The plume: fine threads that sweep to one side and hang, the longest low down. Purple brown with silver tips when
    // new, and pale with seed in winter.
    const plume = dry ? linear(0xa08c70) : linear(0x6a4b46), silver = dry ? linear(0xcfc0a4) : linear(0xa8917e), n = [3, 14, 96][q]
    for (let i = 0; i < n; i++) {
      const t = (i + r())/n, h = .87 + .125*t, a = .4 + 2.6*(r() - .5)*(1.1 - .6*t), long = [.2, .17, .165][q]*(1.1 - .5*t)*(.55 + .65*r()), [x, , z] = at(h), rise = .35 + .85*r(), tone = .7 + .55*r()
      leaf(u => [x + long*.72*u**1.25*cos(a), long*(rise*u - .62*u*u), z + long*.72*u**1.25*sin(a), h], u => q ? [0, .0125, .0025][q]*1.5*(.45 + u)*(1 - u)**.6 : .034*(.4 + .9*u*(1.3 - u)), a, [1, 2, 2][q], times(plume, tone), times(silver, tone), { top: 1, fold: 0, shade: false, low: 1 })
    }
  } else if (name === 'bulrush') {
    const green = dry ? linear(0xb79f68) : linear(0x5f8a4a), tip = dry ? straw : linear(0x8fb06a), n = [3, 5, 8][q]
    for (let i = 0; i < n; i++) { const a = TAU*i/n*.5 + (i % 2)*PI + .3*r(); blade(a, .78 + .2*r(), (.1 + .16*r())*(dry ? 1.9 : 1), q ? .0085 : .014, green, tip, { from: .012, droop: dry ? .3*r() : .05*r(), turn: 1.4*(r() - .5) }) }
    const brown = dry ? linear(0x8a6a48) : linear(0x4d2f1c), x = .01, rod = dry ? straw : linear(0x8aa05c)
    stem([[0, 0, 0, 0], [x*.5, 0, 0, .5], [x, 0, 0, .82]], .0045, rod, { sides: 3, top: 1, thin: .8 })
    // The cigar and the thin spike that bore the pollen.
    const R = .0135, rows = q > 1 ? [[.818, .2], [.822, .8], [.835, 1], [.9, 1.03], [.915, .85], [.92, .25]] : [[.82, .7], [.87, 1.05], [.918, .6]], sides = [0, 5, 9][q]
    if (q) {
      let last
      for (const [h, k] of rows) { const ring = Array.from({ length: sides }, (_, i) => { const a = TAU*i/sides; return put([x + R*k*cos(a), 0, R*k*sin(a)], [cos(a), k < .5 ? h > .87 ? 1 : -1 : .15, sin(a)], times(brown, .85 + .3*r()), h, 1) }); if (last) for (let i = 0; i < sides; i++) { const m = (i + 1) % sides; quad(last[i], ring[i], last[m], ring[m]) } last = ring }
    } else quad(...[[-1, .82], [-1, .92], [1, .82], [1, .92]].map(([s, h]) => put([x + s*R*1.1, 0, s*R*.6], [.3*s, .4, 1], brown, h, 1)))
    stem([[x, 0, 0, .92], [x, 0, 0, 1]], .0028, month < 8 && !dry ? linear(0xb29a4a) : husk, { sides: 3, top: 1 })
    // Old heads burst into wool.
    if (dry && q) for (let i = 0; i < 9*q; i++) petal(x, 0, 0, .84 + .07*r(), TAU*r(), .6*(r() - .5), .032, .011, linear(0xcfc0a2), linear(0xe6dcc6))
  } else if (name === 'sedge') {
    const green = dry ? linear(0xb39b62) : linear(0x527f33), tip = dry ? straw : linear(0x8db04a), n = [6, 13, 26][q]
    for (let i = 0; i < n; i++) { const a = TAU*(i*.618 + .1*r()), k = .45 + .55*sqrt(r()); blade(a, k*(dry ? .62 : .98), (.1 + .34*r())*(dry ? 1.35 : 1), (q ? .0042 : .009)*(.8 + .4*r()), green, tip, { from: .03*r(), droop: dry ? .55 : .12 + .3*r(), turn: 1.5*(r() - .5), keel: .45, steps: [2, 3, 5][q] }) }
    for (let i = 0; i < (q ? q + 1 : 0); i++) {
      const a = TAU*(i*.4 + .2), h = .82 + .15*r(), d = .1, p = t => [d*t*t*cos(a), 0, d*t*t*sin(a), h*t], dark = linear(dry ? 0x7d6238 : 0x3c2d1e)
      stem([0, .5, 1].map(p), .0013, green, { sides: 3, top: 1 })
      for (let k = 0; k < 4; k++) { const [x, , z, at] = p(1 - .11*k); stem([[x, 0, z, at], [x + .012*cos(a + k*2), .035, z + .012*sin(a + k*2), at]], k < 2 ? .0028 : .0038, k < 2 && month < 6 ? linear(0xd8c77a) : dark, { sides: 4, top: 1, thin: .35 }) }
    }
  } else if (name === 'rush') {
    const green = dry ? linear(0xb0945a) : linear(0x3f7034), tip = dry ? straw : linear(0x7a9a48), n = [7, 20, 52][q]
    for (let i = 0; i < n; i++) {
      const a = TAU*i*.618, k = .55 + .45*r(), d = .05*sqrt(r()), out = (.05 + .24*r()*r())*(dry ? 1.5 : 1), at = t => [(d + out*t*t)*cos(a), 0, (d + out*t*t)*sin(a), k*(t - .05*t**3)]
      stem((q > 1 ? [0, .35, .7, 1] : q ? [0, .6, 1] : [0, 1]).map(at), q ? .0016 : .0045, green, { sides: 3, tip, thin: .25 })
      // A brown tuft on one side, a little below the point.
      if (q && i % (q > 1 ? 3 : 4) === 0) { const [x, , z, h] = at(.82); for (let j = 0; j < 3*q; j++) petal(x, 0, z, h, a + 1.2*(r() - .5), .5*r(), .018, .004, linear(0x7c6132), linear(dry ? 0x9a7d4a : 0xa08a4a)) }
    }
  } else if (name === 'iris') {
    const green = dry ? linear(0xa98f5a) : linear(0x4b7d3a), tip = dry ? straw : linear(0x7fa554), n = [3, 5, 8][q], fan = .4
    // Sword leaves in a fan, edge to edge.
    for (let i = 0; i < n; i++) { const s = (i/(n - 1) - .5)*2, a = fan + (s < 0 ? PI : 0), k = (1 - .22*abs(s))*(.88 + .14*r()); leaf(t => { const d = abs(s)*(.02 + .13*t + (dry ? .2 : .05)*t**3); return [d*cos(a), 0, d*sin(a) + .004*(i - n/2), k*(t - (dry ? .35*r() : .04)*t**4)] }, t => (q ? .0125 : .018)*(.85 + .3*t)*sqrt(max(0, 1 - t**5)), a + PI/2, [2, 3, 6][q], green, tip, { fold: .12, turn: t => .5*s*t }) }
    const gold = linear(0xf2c414), amber = linear(0xc98d10), rod = linear(0x6f9448)
    stem([[.01, 0, .01, 0], [.03, 0, .02, .55], [.05, 0, .02, .97]], .0045, rod, { top: 1, thin: .6 })
    if (month < 8 && !dry) for (const [at, x, z, b] of q > 1 ? [[.97, .05, .02, 0], [.84, .085, .045, 1]] : [[.97, .05, .02, 0]]) {
      if (q < 2) { for (let i = 0; i < 3; i++) petal(x, 0, z, at, TAU*i/3, -.1, .05, .024, amber, gold); continue }
      // Three broad petals that fall, three that stand, and brown lines at their foot.
      for (let i = 0; i < 3; i++) {
        const a = TAU*i/3 + b
        leaf(t => [x + .055*t*cos(a), .012 + .03*t - .075*t*t, z + .055*t*sin(a), at], t => .021*(.25 + 1.5*t)*sqrt(max(0, 1 - t**3)), a, 5, amber, gold, { top: 1, shade: false, fold: .15, low: 1 })
        leaf(t => [x + .024*t*cos(a), .016 + .012*t, z + .024*t*sin(a), at], t => .007*sqrt(max(0, 1 - t**3)), a, 3, gold, linear(0xffdf4a), { top: 1, shade: false, low: 1 })
        leaf(t => [x + .008*t*cos(a + PI/3), .012 + .026*t, z + .008*t*sin(a + PI/3), at], t => .0055*sqrt(max(0, 1 - t**3)), a + PI/3, 2, gold, gold, { top: 1, shade: false, low: 1 })
      }
      stem([[x, -.03, z, at], [x, .014, z, at]], .006, rod, { top: 1, thin: .8 })
    } else for (let i = 0; i < 1 + q; i++) stem([[.05, -.03*i, .02, .95], [.05 + .02*cos(2*i), .05 - .03*i, .02 + .02*sin(2*i), .95]], .008, dry ? bark : linear(0x6d8c3e), { top: 1, thin: .6 })
  } else if (name === 'loosestrife' || name === 'willowherb') {
    const spike = name === 'loosestrife', green = dry ? rust : linear(spike ? 0x55803a : 0x5e8747), tip = dry ? bark : linear(0x86a653), rod = dry ? bark : linear(spike ? 0x7a6a42 : 0x8a9a5c)
    stem((q ? [0, .4, .75, 1] : [0, 1]).map(t => [.03*t*t, 0, 0, t]), q ? .0036 : .006, rod, { thin: .35, sides: 3 })
    // Leaves in crossing pairs, smaller upwards.
    const pairs = dry ? q : [4, 8, 15][q]
    for (let i = 0; i < pairs; i++) for (const s of [0, PI]) {
      const h = .07 + (spike ? .58 : .78)*i/pairs, a = i*PI/2 + s + .35*r(), long = (spike ? .1 : .115)*(1.05 - .5*h)*(q ? 1 : 1.5), x = .03*h*h
      leaf(t => [x + long*t*cos(a), long*(.45*t - (dry ? 1.1 : .5)*t*t), long*t*sin(a), h], t => (spike ? .013 : .0145)*(q ? 1 : 1.5)*2.1*sqrt(t + .05)*(1 - t)**.8, a, [1, 2, 4][q], green, tip)
    }
    if (spike && dry) {
      const pink = linear(0xb23a86), rose = linear(0xdb74b2), tiers = [6, 11, 21][q]
      for (let i = 0; i < tiers; i++) {
        const t = i/tiers, h = .66 + .33*t, x = .03*h*h, size = (q ? .0155 : .026)*(1.15 - .6*t), around = [3, 4, 6][q]
        for (let k = 0; k < around; k++) { const a = TAU*(k + .5*(i % 2))/around + .3*r(), c = dry ? bark : times(pink, .8 + .4*r()), o = .005; for (let j = 0; j < (q > 1 ? 3 : 1); j++) petal(x + o*cos(a), .003*j, o*sin(a), h, a + (q > 1 ? (j - 1)*.85 : 0), .25 + .3*r(), size*(q > 1 ? .95 : 1.3), size*(q > 1 ? .26 : .42), c, dry ? rust : times(rose, .85 + .3*r())) }
      }
    } else if (spike) {
      // Starry flowers in rings that touch, and a green tip still in bud.
      const pink = linear(0x8f2487), rose = linear(0xcf5cb8), tiers = [6, 11, 14][q], around = [3, 4, 6][q]
      for (let i = 0; i < tiers; i++) {
        const t = i/(tiers - 1), h = .65 + .26*t, x = .03*h*h, d = .0095*(1.1 - .5*t), size = [.03, .02, .0145][q]*(1.1 - .45*t)
        for (let k = 0; k < around; k++) {
          const a = TAU*(k + .5*(i % 2))/around + .4*r(), rise = .3 + .3*r(), n = [cos(a), rise, sin(a)], p = [x + d*cos(a), .008*(r() - .5), d*sin(a)], tone = .8 + .35*r()
          if (q > 1) for (let j = 0; j < 5; j++) flake(p, n, TAU*(j + r()*.4)/5, size, size*.34, times(pink, tone), times(rose, tone), h, .35)
          else { const s = flake, c = times(mix(pink, rose, .6), tone); s(p.map((v, j) => v - (j === 1 ? size : 0)), n, PI/2, size*2, size*.95, c, c, h) }
        }
      }
      stem([[.03*.9*.9, 0, 0, .9], [.03, 0, 0, .96], [.03, 0, 0, 1]], [.009, .0065, .0055][q], linear(0x6f8a4c), { sides: q > 1 ? 4 : 3, top: 1, thin: .2, tip: linear(0xa4b768) })
    } else {
      const pink = linear(0xc24a8e), pale = linear(0xe9a6cb), n = [4, 8, 13][q]
      for (let i = 0; i < n; i++) {
        const t = i/n, h = .74 + .25*t, a = i*2.4, d = (.05 + .05*r())*(1.15 - t), x = .03*h*h + d*cos(a), z = d*sin(a)
        // A flower sits on a long pod. In autumn the pods have split into white wool.
        if (q) stem([[.03*h*h, -.03, 0, h], [x, .02, z, h]], .0014, dry ? bark : linear(0x8a6a5a), { sides: 3, top: 1, thin: 1 })
        if (dry) { for (let j = 0; j < q + 1; j++) petal(x, .01, z, h, a + j*1.7, .4, .03, .008, linear(0xa89a82), linear(0xcbbfa8)); continue }
        for (let j = 0; j < (q > 1 ? 4 : 2); j++) petal(x, .02, z, h, a + j*(q > 1 ? PI/2 : PI), .55, [.03, .017, .0165][q], [.012, .0095, .009][q], pale, pink)
        if (q > 1) petal(x, .022, z, h, a, 1.2, .009, .002, linear(0xf2efd8), linear(0xf7f4e6))
      }
    }
  } else if (name === 'meadowsweet') {
    const green = dry ? rust : linear(0x4a7532), tip = dry ? bark : linear(0x6f9440), rod = dry ? bark : linear(0x7c5a40)
    stem((q ? [0, .4, .75, .95] : [0, .95]).map(t => [-.02*t*t, 0, 0, t]), q ? .0036 : .006, rod, { thin: .5, sides: 3 })
    // Leaves of a few pairs along a stalk and a lobed end.
    const leaves = dry ? q : [3, 5, 8][q]
    for (let i = 0; i < leaves; i++) {
      const h = .04 + .7*i/leaves, a = i*2.4 + .3*r(), long = (.24 - .15*h)*(.9 + .2*r()), at = t => [long*t*cos(a), long*(.6*t - .5*t*t), long*t*sin(a), h]
      if (q > 1) leaf(at, () => .0012, a, 2, rod, rod, { fold: 0 })
      for (const [t, k] of q > 1 ? [[.4, .55], [.65, .75]] : [[.5, .9]]) for (const s of [-1, 1]) { const [x, y, z] = at(t), b = a + s*1.15, l = long*.34*k*(dry ? .6 : 1); leaf(u => [x + l*u*cos(b), y + l*(.15*u - .3*u*u), z + l*u*sin(b), h], u => l*.3*(q ? 1 : 1.4)*2*sqrt(u + .03)*(1 - u)**.7, b, q + 1, green, tip) }
      const [x, y, z] = at(.9), l = long*.42*(dry ? .6 : 1); leaf(u => [x + l*(u - .2)*cos(a), y - .35*l*u*u, z + l*(u - .2)*sin(a), h], u => l*.42*2*sqrt(u + .03)*(1 - u)**.7, a, [1, 2, 4][q], green, tip)
    }
    // A cloud of tiny cream flowers on arms of unequal length.
    const cream = dry ? linear(0x6e5236) : linear(0xf0e2b4), shade = dry ? bark : linear(0xcdbd82), arms = [5, 9, 16][q]
    if (!dry) {
      // An uneven froth, higher than wide, of lobes on short arms.
      const lobes = [5, 9, 14][q]
      for (let i = 0; i < lobes; i++) {
        const t = (i + .5)/lobes, a = i*2.4 + .5*r(), d = .068*sqrt(sin(PI*min(1, .2 + .74*t)))*(.3 + .95*r()), y = -.06 + .15*t + .05*(r() - .3), x = d*cos(a) - .016, z = d*sin(a), R = [.05, .031, .0215][q]*(1.1 - .4*t)*(.65 + .75*r())
        if (q && i % 2 === 0) stem([[-.018, 0, 0, .8 + .1*t], [x, y - .3*R, z, .9]], .0011, mix(rod, green, .6), { sides: 3, top: 1, thin: 1 })
        for (let j = 0, n = [1, 5, 40][q]; j < n; j++) {
          const v = 1 - 1.8*(j + .5)/n, b = j*2.4 + a, w = sqrt(max(0, 1 - v*v)), n0 = q ? [w*cos(b), v + .2, w*sin(b)] : [cos(a), .8, sin(a)], e = R*(q > 1 ? .35 + .85*sqrt(r()) : .8 + .4*r()), size = [.05, .026, .0092][q]*(.75 + .5*r()), c = times(mix(shade, cream, clamp(.5 + .3*v + .35*r())), .9 + .16*r())
          const at = [x + (q ? e*n0[0] : 0), y + (q ? 1.5*e*n0[1] : 0), z + (q ? e*n0[2] : 0)], face = [n0[0] + .9*(r() - .5), n0[1] + .25, n0[2] + .9*(r() - .5)]
          // Near, a flower is one small triangle, so that there can be hundreds.
          if (q > 1) { const k = r()*TAU, l = hypot(face[0], face[2]) || 1, side = [-face[2]/l, 0, face[0]/l], f = [0, 1, 2].map(m => put([0, 1, 2].map(o => at[o] + size*.62*(side[o]*cos(k + m*TAU/3) + (o === 1 ? sin(k + m*TAU/3) : -.5*face[o]*sin(k + m*TAU/3)))), [face[0], face[1] + .5, face[2]], c, .9, 1)); tri(...f) }
          else flake(at, face, TAU*r(), size, size*.5, c, times(c, 1.06), .9)
        }
      }
    }
    if (dry) for (let i = 0; i < arms; i++) {
      const a = i*2.4, d = .1*sqrt((i + .4)/arms)*(.6 + .6*r()), h = .9 + .03*r(), y = .02 + .09*r(), x = d*cos(a) - .02, z = d*sin(a)
      if (q) stem([[-.018, -.02, 0, .86 + .07*r()], [x, y, z, h]], .001, rod, { sides: 3, top: 1, thin: 1 })
      for (let j = 0; j < [1, 5, 17][q]; j++) { const b = TAU*r(), e = (q > 1 ? .027 : .018)*sqrt(r()); petal(x + e*cos(b), y + .024*r() - .004, z + e*sin(b), h, b, .35 + .8*r(), [.07, .026, .0115][q], [.034, .012, .0055][q], times(shade, .85 + .3*r()), times(cream, .9 + .15*r())) }
    }
  } else if (name === 'butterbur') {
    const green = dry ? rust : linear(0x325f27), vein = dry ? bark : linear(0x8fab62), rim = dry ? bark : linear(0x48762f), foot = dry ? bark : linear(0x7d5a58), rod = dry ? bark : linear(0x8a9a5c), out = month < 4 ? .2 : month < 5 ? .4 : month < 6 ? .75 : 1
    // Round leaves with a deep notch where the stalk meets them. They come when the flowers are over, and stand at every
    // height, each turned its own way, so that they hide the ground.
    const early = month < 6 && !dry, n = [3, 4, 6][q] - early*(q ? q : 1), turns = early ? [7, 12, 16][q] : [7, 12, 28][q], rings = [[1], [.55, 1], [.3, .7, 1]][q]
    for (let i = 0; i < n; i++) {
      const low = (i + .3*r())/n, a = i*2.4 + .5*r(), h = (.94 - .62*low)*(.3 + .7*out)*(month < 6 ? .8 : 1), d = (.05 + .25*low + .06*r())*(.4 + .6*out), R = (.27 + .07*r())*(1 - .25*low)*out*(dry ? .7 : 1)*(q ? 1 : 1.1)
      const tilt = dry ? 1.2 : .25 + .6*low + .25*r(), way = a + .9*(r() - .5), turn = TAU*r(), tone = .88 + .24*r()
      // The blade lies along `to` and `side`, and `up` is its upper face.
      const to = [cos(tilt)*cos(way), -sin(tilt), cos(tilt)*sin(way)], up = [sin(tilt)*cos(way), cos(tilt), sin(tilt)*sin(way)], side = [-sin(way), 0, cos(way)]
      const x = d*cos(a) - .25*R*to[0], z = d*sin(a) - .25*R*to[2], y = .25*R*sin(tilt)
      stem((q ? [0, .35, .7, 1] : [0, 1]).map(t => [x*t**1.5, y*t**3, z*t**1.5, h*t]), .0095, foot, { thin: .6, tip: rod })
      // A shallow funnel whose rim bends out and waves. Main veins run out from the stalk.
      const mid = put([x, y, z], up, times(q > 1 ? vein : mix(green, vein, .5), dim(h)), h)
      let last
      rings.forEach((k, ring) => {
        const row = Array.from({ length: turns + 1 }, (_, j) => {
          const b = (2*j/turns - 1)*(PI - .14), edge = k === 1, e = R*k*(.56 + .44*max(0, cos(b/2))**.8)*(q > 1 && edge ? 1 + .03*(j % 2 ? 1 : -1) : 1), wave = .085*R*k*k*(sin(5*b + turn) + .5*sin(9*b - turn)), lift = R*(.3*k - .2*k**3) + wave
          const slope = (.3 - .6*k*k)*.9, roll = .5*k*cos(5*b + turn), f = [0, 1, 2].map(c => up[c] - slope*(cos(b)*to[c] + sin(b)*side[c]) - roll*(cos(b)*side[c] - sin(b)*to[c])*.6)
          const main = q > 1 ? j % 4 === 2 : j % 3 === 0, c = times(mix(edge ? rim : green, vein, main ? edge ? .04 : ring ? .26 : q > 1 ? .36 : .2 : 0), (q > 1 && !main && !edge ? .94 : 1)*tone*dim(h)*(.95 + .1*r()))
          return put([0, 1, 2].map(m => [x, y, z][m] + e*(cos(b)*to[m] + sin(b)*side[m]) + lift*up[m]), [f[0], f[1] + .25, f[2]], c, h)
        })
        for (let j = 0; j < turns; j++) last ? quad(row[j], last[j], row[j + 1], last[j + 1]) : tri(mid, row[j + 1], row[j])
        last = row
      })
    }
    // In spring it flowers on thick scaly stalks, before the leaves are out: blunt heads that grow longer as they open.
    if (early) for (let i = 0; i < [1, 1, 2][q]; i++) {
      const x = .11*i, z = .05 - .12*i, scale = linear(0x8a4a56), crimson = linear(0x6a1e42), pale = linear(0xb5748f), high = .95 - .2*i, from = month < 4 ? .62 : .54, wide = month < 5 ? .052 : .044
      stem([[x, 0, z, 0], [x, 0, z, high*.9]], .013, scale, { top: 1, thin: .8 })
      for (let k = 0, all = [0, 4, 9][q]; k < all; k++) petal(x, 0, z, high*(.03 + (from - .03)*k/all), k*2.4, 1.3 - .4*r(), .12 - .04*k/all, .03, scale, linear(0xa07a62))
      for (let k = 0, all = [6, 14, 30][q]; k < all; k++) {
        const t = (k + .5)/all, a = k*2.4, d = wide*min(1, .75 + 1.2*t)*sqrt(max(0, 1 - t**2.6)), at = high*(from + (1 - from)*t), face = [cos(a), .25 + .9*t*t, sin(a)], p = [x + d*.8*cos(a), 0, z + d*.8*sin(a)], tone = .8 + .35*r(), size = [.06, .04, .027][q]
        if (q < 2) { flake(p.map((v, c) => v - (c === 1 ? size*.6 : 0)), face, PI/2, size*1.3, size*.7, times(crimson, tone), times(mix(crimson, pale, .5), tone), at); continue }
        // Each small head is a cup of crimson scales round pale flowers.
        for (let j = 0; j < 3; j++) flake(p, face, TAU*(j + .3*r())/3, size, size*.62, times(crimson, tone), times(mix(crimson, pale, .25), tone), at, .3)
        flake(p.map((v, c) => v + .006*face[c] - (c === 1 ? size*.4 : 0)), face, PI/2, size*.8, size*.34, times(pale, tone), times(mix(crimson, pale, .6), tone), at)
      }
    }
  } else if (name === 'yellowLily' || name === 'whiteLily') {
    const yellow = name === 'yellowLily', top = linear(yellow ? 0x4c7a30 : 0x3f6f38), light = linear(yellow ? 0x83a548 : 0x6c9450), below = linear(yellow ? 0x8a9a4e : 0x8a4a4c), rod = linear(0x6b7a3c), n = [5, 7, 10][q], spots = []
    const spread = (i, far) => { let best, room = -9; for (let k = 0; k < 14; k++) { const a = TAU*r(), d = far*sqrt(r()), p = [d*cos(a), d*sin(a)], free = spots.length ? min(...spots.map(s => hypot(s[0] - p[0], s[1] - p[1]) - s[2])) : 1 - d; if (free > room) { room = free; best = p } } return best }
    const tether = (x, z, y = 0, c = rod) => stem((q > 1 ? [0, .3, .65, .93, 1] : [0, .6, 1]).map(t => [x*t**1.4, y*t**6, z*t**1.4, t]), .0032, c, { sides: 3, thin: 1 })
    for (let i = 0; i < n; i++) {
      const R = (yellow ? .135 : .115)*(.7 + .55*r())*(q ? 1 : 1.25), [x, z] = spread(i, .72), a = Math.atan2(z, x) + 1.2*(r() - .5), y = .002 + .003*i, turns = [7, 11, 22][q], old = r() > .82, hue = times(mix(top, old ? linear(0xb5a040) : light, old ? .5 : .35*r()), .9 + .2*r())
      spots.push([x, z, R])
      if (q) tether(x, z, y)
      // A plate with a narrow cleft to where the stem meets it: round, or longer than wide. It is flat, and only the light shows
      // its cup and its waves, so that one leaf lies on another and none cuts through, also when they are of different plants.
      const cleft = yellow ? .1 : .05, rim = (k, s) => Array.from({ length: turns + 1 }, (_, j) => {
        const b = cleft + (TAU - 2*cleft)*j/turns, lobe = min(j, turns - j)/turns, e = R*k*(1 + (yellow ? .1 : .05)*cos(b))*(1 - (yellow ? .2 : .1)*exp(-((lobe/.035)**2)))*(s > 0 ? 1 : .965), px = e*cos(b)*(yellow ? 1.2 : 1) - (yellow ? .36*R*k : 0), pz = e*sin(b)*(yellow ? .88 : 1), c = s > 0 ? mix(hue, k > .9 ? times(light, .9) : hue, .6) : below, wave = .1*k + (q > 1 && s > 0 ? .07*sin(3*b + i) : 0)
        return put([x - px*cos(a) + pz*sin(a), y - (s > 0 ? 0 : .004), z - px*sin(a) - pz*cos(a)], [wave*cos(a + b), s, wave*sin(a + b)], times(c, j % 2 && q > 1 && s > 0 && k < .9 ? 1.18 : 1), 1)
      })
      for (const s of q > 1 ? [1, -1] : [1]) {
        const mid = put([x, y - (s > 0 ? 0 : .004), z], [0, s, 0], s > 0 ? times(light, 1.1) : below, 1); let last
        for (const k of q > 1 ? [.55, 1] : [1]) { const row = rim(k, s); for (let j = 0; j < turns; j++) last ? quad(last[j], row[j], last[j + 1], row[j + 1]) : tri(mid, row[j + 1], row[j]); last = row }
      }
    }
    for (let i = 0; i < 1 + (q > 1); i++) {
      const [x, z] = spread(i, .5), up = yellow ? .055 : .035, R = yellow ? .026 : .06
      spots.push([x, z, R])
      if (q) stem((q > 1 ? [0, .35, .7, .93, 1] : [0, .6, 1]).map(t => [x*t**1.4, (up + .002)*t**9, z*t**1.4, t]), .0038, rod, { sides: 4, thin: 1, top: 1 })
      if (yellow) {
        // A ball of five thick cups round a flat green middle.
        const gold = linear(0xf0c20e), lime = linear(0xa8b02a)
        for (let k = 0; k < (q ? 5 : 3); k++) { const a = TAU*k/(q ? 5 : 3) + i; leaf(t => { const e = PI*.62*t; return [x + R*sin(e)*cos(a), up + R*(1 - cos(e))*.92, z + R*sin(e)*sin(a), 1] }, t => R*.95*sqrt(max(.02, 1 - (1.7*t - .85)**2)), a, [1, 2, 4][q], lime, gold, { top: 1, fold: .05, low: 1 }) }
        if (q) { const mid = put([x, up + .019, z], [0, 1, 0], linear(0xd9c23a), 1, 1), ring = Array.from({ length: 8 }, (_, k) => put([x + .009*cos(TAU*k/8), up + .017, z + .009*sin(TAU*k/8)], [cos(TAU*k/8), 1, sin(TAU*k/8)], linear(0xc9a21c), 1, 1)); ring.forEach((v, k) => tri(mid, ring[(k + 1) % 8], v)) }
      } else {
        const white = linear(0xf7f5ee), cool = linear(0xdfe6d6)
        for (const [whorl, count] of (q > 1 ? [[0, 5], [1, 8], [2, 7], [3, 5]] : q ? [[0, 6], [2, 5]] : [[0, 5]])) for (let k = 0; k < count; k++) {
          const a = TAU*(k + .5*whorl)/count + .15*r(), rise = [.22, .5, .85, 1.15][whorl], long = R*[1, .95, .8, .6][whorl]
          leaf(t => { const e = rise*(.45 + .9*t); return [x + (.008 + long*t*cos(e))*cos(a), up + long*t*sin(e), z + (.008 + long*t*cos(e))*sin(a), 1] }, t => long*.21*(q ? 1 : 1.5)*2*sqrt(t*.9 + .1)*(1 - t)**.62, a, q > 1 ? 4 : 2, whorl ? white : cool, white, { top: 1, fold: .3, low: .92, rib: 1 })
        }
        if (q) for (let k = 0; k < 9*q; k++) petal(x, up + .005, z, 1, k*2.4, .55 + .8*r(), .021, .0034, linear(0xe0a010), linear(0xf7cf3a))
      }
    }
  } else if (name === 'duckweed') {
    // A handful of floating leaves, each the size of a lentil. From afar, patches of them.
    const green = linear(0x7fae35), pale = linear(0xa9cc5c), n = [7, 30, 110][q], R = [.034, .013, .0043][q]
    for (let i = 0; i < n; i++) {
      const a = TAU*r(), d = .17*r()**.6, x = d*cos(a), z = d*sin(a), sides = q > 1 ? 5 : 4, c = times(mix(green, pale, r()), .85 + .3*r())
      for (let k = 0; k < (q > 1 ? 1 + (i % 3 > 0) : 1); k++) { const b = TAU*r(), ex = x + k*R*1.6*cos(b), ez = z + k*R*1.6*sin(b), w = R*(.75 + .5*r()), ring = Array.from({ length: sides }, (_, j) => { const u = TAU*j/sides + b; return put([ex + w*1.15*cos(u), .0012, ez + w*.9*sin(u)], [.15*cos(u), 1, .15*sin(u)], c, 1) }); for (let j = 1; j < sides - 1; j++) tri(ring[0], ring[j + 1], ring[j]) }
    }
  } else if (name === 'ribbonweed') {
    const green = linear(0x4d7a2c), tip = linear(0x8aa644), n = [4, 7, 13][q]
    for (let i = 0; i < n; i++) { const a = TAU*i*.618, d = .03 + .17*r(), k = .55 + .45*r(), s = .05*(r() - .5); leaf(t => [d*t*cos(a) + s*sin(5*t + i), 0, d*t*sin(a) + s*cos(4*t + i), k*t], t => (q ? .0055 : .012)*(t > .9 ? sqrt(max(0, 1 - ((t - .9)/.1)**2)) : .75 + .28*t), a, [3, 5, 12][q], times(green, .8 + .3*r()), tip, { fold: .12, turn: t => 1.6*t + i, low: .6 }) }
  } else {
    // Bushy stems with whorls of fine leaves.
    const green = linear(0x46702f), tip = linear(0x86a04a), n = [2, 3, 5][q]
    for (let i = 0; i < n; i++) {
      const a = TAU*i/n, d = .12*(.5 + r()), k = .6 + .4*r(), at = t => [d*t*cos(a) + .02*sin(4*t + i), 0, d*t*sin(a), k*t], whorls = [5, 10, 20][q], sprigs = [2, 3, 7][q]
      if (q) stem((q > 1 ? [0, .25, .5, .75, 1] : [0, .5, 1]).map(at), .0017, linear(0x7a6a3c), { sides: 3, tip, thin: .5 })
      for (let w = 1; w <= whorls; w++) { const t = w/whorls, [x, , z, o] = at(t), long = (q ? .03 : .055)*(1.15 - .6*t); for (let j = 0; j < sprigs; j++) { const b = TAU*j/sprigs + w*1.1; petal(x, 0, z, o, b, .5, long, q > 1 ? .0026 : q ? .0065 : .017, times(green, .6 + .4*t), mix(green, tip, t), 0) } }
    }
  }
  return { offset: new Float32Array(offset), normal: new Float32Array(normal), colour: new Float32Array(colour), on: new Float32Array(on), head: new Uint8Array(head), index: new Uint16Array(index) }
}
