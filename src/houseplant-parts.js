// The parts that a potted plant is grown from: leaves, petals and stalks as lists of vertices. Metres.
import { BufferAttribute, BufferGeometry } from 'three'
import { clamp, lerp, mix, shade, smooth, v } from './surface.js'

const { abs, cos, max, min, PI, sin } = Math, TAU = 2 * PI

/** Vertices with a colour each and how far they stir: metres and phase. `share` below 1 gives every part fewer steps. */
export class Sprout {
  constructor(share = 1) { Object.assign(this, { share, position: [], colour: [], sway: [], index: [] }) }
  get count() { return this.sway.length / 2 }
  // A glTF file takes no colour above 1, and the lightest petals are shaded past it.
  add(p, c, metres = 0, phase = 0) { this.position.push(p.x, p.y, p.z); this.colour.push(min(1, c[0]), min(1, c[1]), min(1, c[2])); this.sway.push(metres, phase); return this.count - 1 }
  geometry() {
    const g = new BufferGeometry()
    for (const [name, list, size] of [['position', this.position, 3], ['color', this.colour, 3], ['sway', this.sway, 2]]) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size))
    g.setIndex(this.index).computeVertexNormals()
    return g
  }
}

/** A frame that looks along `way`, with its upper side towards `up`. */
export function facing(at, way, up = v(0, 1, 0)) {
  const d = way.clone().normalize(), w = v().crossVectors(d, up)
  if (w.lengthSq() < 1e-8) w.crossVectors(d, v(1, 0, 0))
  w.normalize()
  return { at: at.clone(), d, n: v().crossVectors(w, d).normalize() }
}
/** A frame at `at` that points towards `angle` round the axis and rises by `rise`. */
export const towards = (at, angle, rise) => ({ at: at.clone(), d: v(cos(angle) * cos(rise), sin(rise), sin(angle) * cos(rise)), n: v(-cos(angle) * sin(rise), cos(rise), -sin(angle) * sin(rise)) })

/** A smooth outline through [place, half width] with the widest at 1. */
export const outline = points => t => {
  let i = 0
  while (i < points.length - 2 && t > points[i + 1][0]) i++
  const [a, b] = [points[i], points[i + 1]], before = points[max(0, i - 1)], after = points[min(points.length - 1, i + 2)], span = b[0] - a[0], k = clamp((t - a[0]) / span)
  const from = i ? (b[1] - before[1]) / (b[0] - before[0]) * span : (b[1] - a[1]) * 1.6, to = after === b ? (b[1] - a[1]) * 1.4 : (after[1] - a[1]) / (after[0] - a[0]) * span
  return max(0, a[1] * (2 * k ** 3 - 3 * k * k + 1) + from * (k ** 3 - 2 * k * k + k) + b[1] * (3 * k * k - 2 * k ** 3) + to * (k ** 3 - k * k))
}

/** Places across a leaf from edge to edge, close together at the rib. */
export const across = { fine: [-1, -.72, -.4, -.06, 0, .06, .4, .72, 1], some: [-1, -.55, 0, .55, 1], few: [-1, 0, 1], flat: [-1, 1] }

/**
 * A leaf or a petal with a rib along its middle. It starts at a frame and bends down by `bow` radians on its way, more
 * towards its tip. `fold` lifts its edges, `cup` rounds it, `waves` and `puff` ripple its edge and the skin between its
 * `veins`. `paint(t, s, groove)` gives the colour along (0–1) and across (−1–1). `stir` is how far its foot and its tip move.
 */
export function blade(out, frame, { long, wide, shape, rows = 6, columns = across.some, bow = 0, fold = 0, cup = 0, waves = 0, ripples = 3, puff = 0, veins = 0, roll = 0, twist = 0, paint, stir = [0, 0], phase = 0, hold }) {
  if (out.share < 1) { rows = max(min(rows, 2), Math.round(rows * out.share)); columns = columns.length > 5 ? across.some : columns.length > 3 ? across.few : columns; veins = puff = 0 }
  const at = frame.at.clone(), p = v(), d = v(), n = v(), w0 = v().crossVectors(frame.n, frame.d), w = v(), up = v()
  let last
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, bend = bow * t ** 1.3, half = max(0, shape(t)) * wide / 2
    d.copy(frame.d).multiplyScalar(cos(bend)).addScaledVector(frame.n, -sin(bend))
    n.copy(frame.n).multiplyScalar(cos(bend)).addScaledVector(frame.d, sin(bend))
    const turn = roll + twist * t
    w.copy(w0).multiplyScalar(cos(turn)).addScaledVector(n, sin(turn)); up.copy(n).multiplyScalar(cos(turn)).addScaledVector(w0, -sin(turn))
    const row = [], closed = half < 1e-6
    for (const s of closed ? [0] : columns) {
      const a = abs(s), groove = veins ? cos(TAU * veins * (t - .42 * a * wide / long)) : 0, body = a * (1 - a) * 4
      const lift = fold * a * half + cup * s * s * half + puff * groove * body * -1 + waves * a * a * sin(TAU * ripples * t + (s > 0 ? 0 : 2.1) + phase)
      p.copy(at).addScaledVector(w, s * half).addScaledVector(up, lift)
      hold?.(p)
      row.push(out.add(p, paint(t, s, groove), lerp(stir[0], stir[1], t * t), phase))
    }
    if (last) {
      if (row.length === last.length) for (let k = 0; k + 1 < row.length; k++) out.index.push(last[k], row[k], last[k + 1], row[k], row[k + 1], last[k + 1])
      else if (row.length === 1) for (let k = 0; k + 1 < last.length; k++) out.index.push(last[k], row[0], last[k + 1])
      else for (let k = 0; k + 1 < row.length; k++) out.index.push(last[0], row[k], row[k + 1])
    }
    last = row
    at.addScaledVector(d, long / rows)
  }
  return { at, d: d.clone(), n: n.clone() }
}

/**
 * A leaf whose veins spread from where its stalk meets it. `reach(angle)` is its radius as a share, from −1 to 1 round its
 * outline, with the tip at 0. `gap` is the notch at the stalk in radians.
 */
export function fan(out, frame, { radius, reach, gap = .5, spokes = 24, rings = [.34, .68, 1], cone = 0, droop = 0, waves = 0, lobes = 5, paint, stir = 0, phase = 0, hold }) {
  if (out.share < 1) { spokes = Math.round(spokes * lerp(out.share, 1, .35)); rings = rings.length > 3 ? [rings[1], rings[2], 1] : rings }
  const w = v().crossVectors(frame.n, frame.d), p = v()
  const middle = out.add(hold ? hold(frame.at.clone()) : frame.at, paint(0, 0), stir, phase)
  let last
  for (let i = 0; i <= spokes; i++) {
    const s = 2 * i / spokes - 1, angle = s * (PI - gap / 2), r = reach(s) * radius
    const spoke = rings.map(k => {
      const x = cos(angle) * r * k, y = sin(angle) * r * k
      p.copy(frame.at).addScaledVector(frame.d, x).addScaledVector(w, y).addScaledVector(frame.n, (cone * k - droop * k * k + waves * k * k * cos(lobes * angle + phase)) * r)
      hold?.(p)
      return out.add(p, paint(k, s), stir * (1 + .5 * k), phase)
    })
    if (last) {
      out.index.push(middle, last[0], spoke[0])
      for (let k = 0; k + 1 < rings.length; k++) out.index.push(last[k], last[k + 1], spoke[k], last[k + 1], spoke[k + 1], spoke[k])
    }
    last = spoke
  }
}

/**
 * A thick leaf with a channel along its upper side and a round back, for succulents. `curl` lifts its edges, and `teeth` is
 * how many stand along each edge, before the spine at its tip. `paint(t, s, under)` colours it.
 */
export function fleshy(out, frame, { long, wide, thick, bow = 0, curl = .3, twist = 0, teeth = 0, horn, fine, paint, stir = 0, phase = 0 }) {
  const rows = fine ? out.share < 1 ? 9 : 16 : 5, over = fine ? [-1, -.8, -.4, 0, .4, .8, 1] : [-1, 0, 1], under = fine ? [.7, .25, -.25, -.7] : [0]
  const shape = outline([[0, .78], [.1, .7], [.5, 1], [.78, .66], [.93, .2], [1, .03]]), w0 = v().crossVectors(frame.n, frame.d), at = frame.at.clone(), d = v(), n = v(), w = v(), up = v(), edges = []
  let last
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, bend = bow * (1.5 * t * t - .5 * t), half = shape(t) * wide / 2, deep = thick * lerp(1, .35, t) * min(1, half / (wide * .2)), turn = twist * t
    d.copy(frame.d).multiplyScalar(cos(bend)).addScaledVector(frame.n, -sin(bend)); n.copy(frame.n).multiplyScalar(cos(bend)).addScaledVector(frame.d, sin(bend))
    w.copy(w0).multiplyScalar(cos(turn)).addScaledVector(n, sin(turn)); up.copy(n).multiplyScalar(cos(turn)).addScaledVector(w0, -sin(turn))
    const point = (s, below) => at.clone().addScaledVector(w, s * half).addScaledVector(up, curl * half * s * s - below * deep * Math.sqrt(1 - s * s)), move = stir * t * t
    const row = [...over.map(s => out.add(point(s, 0), paint(t, s, false), move, phase)), ...under.map(s => out.add(point(s, 1), paint(t, s, true), move, phase))]
    for (const s of [-1, 1]) edges.push({ t, s, p: point(s, 0), w: w.clone().multiplyScalar(s), d: d.clone() })
    if (last) for (let k = 0; k < row.length; k++) { const m = (k + 1) % row.length; out.index.push(last[k], row[k], last[m], row[k], row[m], last[m]) }
    last = row
    at.addScaledVector(d, long / rows)
  }
  const spike = (p, way, size, t) => stalk(out, [p, p.clone().addScaledVector(way, size * .5), p.clone().addScaledVector(way, size)], { from: size * .2, to: size * .03, sides: 4, steps: 1, paint: () => horn, stir: () => stir * t * t, phase })
  spike(at.clone().addScaledVector(d, -long / rows), d, fine ? .02 : .016, 1)
  for (let k = 0; k < teeth; k++) for (const side of [0, 1]) {
    const t = lerp(.12, .88, (k + .5) / teeth), x = t * rows, i = Math.floor(x), a = edges[2 * i + side], b = edges[2 * i + 2 + side]
    spike(a.p.clone().lerp(b.p, x - i), a.w.clone().addScaledVector(a.d, k % 3 ? .5 : -.35).normalize(), .0052, t)
  }
}

/**
 * A broad leaf with veins straight out from its rib, like a banana's. `tears` splits it from the edge in along the veins,
 * and the strips between them hang by up to `droop` radians. `paint(t, s, groove)` colours it.
 */
export function torn(out, frame, { long, wide, shape, bow = 0, fold = 0, tears = 0, droop = 0, r, fine, paint, rib, stir = [.005, .012], phase = 0 }) {
  const rows = fine ? out.share < 1 ? 16 : 34 : 8, columns = fine ? out.share < 1 ? [0, .5, 1] : [0, .06, .3, .55, .8, 1] : [0, .15, .85, 1], w = v().crossVectors(frame.n, frame.d), spine = [], at = frame.at.clone()
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, bend = bow * t ** 1.4, d = frame.d.clone().multiplyScalar(cos(bend)).addScaledVector(frame.n, -sin(bend)), n = frame.n.clone().multiplyScalar(cos(bend)).addScaledVector(frame.d, sin(bend))
    spine.push({ t, at: at.clone(), d, n })
    at.addScaledVector(d, long / rows)
  }
  for (const side of [-1, 1]) {
    const cuts = new Set(Array.from({ length: tears }, () => 1 + Math.floor(lerp(.12, .92, r()) * (rows - 2))))
    let hang = droop * r() * .5, deep = 0, last
    for (let i = 0; i <= rows; i++) {
      const { t, at, d, n } = spine[i], half = shape(t) * wide / 2
      const row = (lean, tear, from) => columns.map(c => {
        const open = tear * max(0, c - from), a = -fold * .9 + (droop * .6 + lean * smooth(from * .5, 1, c)) * c, ripple = .003 * sin(46 * t + phase + side) * c * c, y = half * c
        // The veins lean a little towards the tip.
        const p = at.clone().addScaledVector(w, side * y * cos(a)).addScaledVector(n, -y * sin(a) + ripple).addScaledVector(d, (.16 * c * half + open * .016) * (1 - t ** 6))
        return out.add(p, paint(t, c * side, cos(TAU * t * rows / 2.0)), lerp(...stir, t * t) * (1 + .4 * c), phase)
      })
      let now = row(hang, cuts.has(i) ? -1 : 0, deep = cuts.has(i) ? lerp(.15, .6, r()) : 0)
      if (last) for (let k = 0; k + 1 < columns.length; k++) { const f = [last[k], now[k], last[k + 1], now[k], now[k + 1], last[k + 1]]; out.index.push(...side > 0 ? f : [f[0], f[2], f[1], f[3], f[5], f[4]]) }
      if (cuts.has(i)) { hang = droop * (r() * 1.3 - .15); now = row(hang, 1, deep) }
      last = now
    }
  }
  const points = spine.filter((_, i) => !(i % 2)).map(({ at, n, t }) => at.clone().addScaledVector(n, -.0025 * (1 - t)))
  stalk(out, points, { from: t => lerp(.0052, .0008, t), sides: fine ? 6 : 3, steps: rows, paint: t => shade(rib, lerp(.95, 1.05, t)), stir: t => lerp(...stir, t * t), phase })
}

/** A round stalk through points, from one radius to another. Returns a function for a place on it and the way it points there. */
export function stalk(out, points, { from, to = from, sides = 6, steps = 6, paint, stir = () => 0, phase = 0, hold }) {
  if (out.share < 1) { sides = max(3, sides - 2); steps = max(min(steps, 2), Math.ceil(steps * out.share)) }
  const n = points.length - 1, q = i => points[clamp(i, 0, n)].clone()
  const at = t => {
    const x = clamp(t) * n, i = min(n - 1, Math.floor(x)), k = x - i, a = q(i - 1), b = q(i), c = q(i + 1), d = q(i + 2)
    if (!i) a.copy(b).multiplyScalar(2).sub(c)
    if (i === n - 1) d.copy(c).multiplyScalar(2).sub(b)
    return v(...['x', 'y', 'z'].map(e => .5 * (2 * b[e] + (c[e] - a[e]) * k + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * k * k + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * k ** 3)))
  }
  const way = t => at(min(1, t + .01)).sub(at(max(0, t - .01))).normalize()
  let side, last
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = at(t), d = way(t), r = typeof from === 'function' ? from(t) : lerp(from, to, t)
    side ??= v().crossVectors(d, abs(d.y) > .9 ? v(1, 0, 0) : v(0, 1, 0)).normalize()
    side.addScaledVector(d, -side.dot(d)).normalize()
    const up = v().crossVectors(d, side), row = []
    for (let k = 0; k < sides; k++) {
      const a = TAU * k / sides, p = c.clone().addScaledVector(side, r * cos(a)).addScaledVector(up, r * sin(a))
      hold?.(p)
      row.push(out.add(p, paint(t, a), stir(t), phase))
    }
    if (last) for (let k = 0; k < sides; k++) { const m = (k + 1) % sides; out.index.push(last[k], last[m], row[k], last[m], row[m], row[k]) }
    last = row
  }
  const tip = out.add(hold ? hold(at(1).addScaledVector(way(1), to * .6)) : at(1).addScaledVector(way(1), (typeof from === 'function' ? from(1) : to) * .6), paint(1, 0), stir(1), phase)
  for (let k = 0; k < sides; k++) out.index.push(last[k], last[(k + 1) % sides], tip)
  return { at, way }
}

/** The colour of a leaf with a pale rib and veins, darker at its foot, as `paint` for blade(). */
export const veined = (body, { rib = [.6, .8, .4], pale = .5, width = .09, grooves = .16, edge, edged = 0, old = 0, tired = [.5, .4, .1] }) => (t, s, groove) => {
  const a = abs(s), c = shade(body, (1 + grooves * .6 * groove * min(1, 5 * a)) * lerp(.84, 1.08, smooth(0, .6, t)) * (s < 0 ? .93 : 1.05))
  let out = mix(c, rib, pale * (1 - .55 * t) * smooth(width, 0, a))
  if (edge) out = mix(out, edge, edged * smooth(.72, 1, a))
  return old ? mix(out, tired, old * smooth(.35, 1, max(a * .8, t))) : out
}
export const near = (r, c, by) => shade(c, 1 + by * (2 * r() - 1))
