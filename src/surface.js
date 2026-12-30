import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three'
import { lattice, noise } from './finishes.ts'

// Bodies and leaves from a formula, with smooth normals and a colour at every vertex.
export const TAU = 2 * Math.PI, HALF = Math.PI / 2
const { abs, cos, exp, hypot, max, min, sin, sqrt } = Math
export const clamp = (x, low = 0, high = 1) => min(high, max(low, x))
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const lerp = (a, b, t) => a + (b - a) * t
export const tone = hex => new Color(hex).toArray()
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))
export const shade = (c, k) => c.map(v => v * k)
export const v = (x, y, z) => new Vector3(x, y, z)
const spots = lattice(64, noise(911))
// Smooth noise from 0 to 1, with one swing for each `size` metres.
export const mottle = (x, z, size) => spots(x / size / 64, z / size / 64)

/**
 * A surface at(t, a) around a line: t along it, a once around. A row where every a gives
 * the same point closes it. Normals come from the surface itself, so few rows still shade round.
 */
export function skin(at, rows, sides, paint) {
  const position = [], normal = [], color = [], index = [], step = 1e-3
  const p = v(), along = v(), around = v(), q = v()
  let before = null
  function add(t, a, n) {
    position.push(p.x, p.y, p.z)
    normal.push(n.x, n.y, n.z)
    color.push(...paint(t, a, p, n))
    return position.length / 3 - 1
  }
  for (const [k, t] of rows.entries()) {
    at(p, t, 0)
    const pole = at(q, t, 2).distanceTo(p) < 1e-9, row = []
    if (pole) {
      const near = t + (k ? -.01 : .01)
      at(along, near, 0).sub(at(q, near, Math.PI))
      at(around, near, HALF).sub(at(q, near, -HALF))
      if (k) around.negate()
      at(p, t, 0)
      row.push(add(t, 0, along.cross(around).normalize()))
    } else for (let j = 0; j < sides; j++) {
      const a = TAU * j / sides
      at(along, min(1, t + step), a).sub(at(q, max(0, t - step), a))
      at(around, t, a + step).sub(at(q, t, a - step))
      at(p, t, a)
      row.push(add(t, a, along.cross(around).normalize()))
    }
    if (before) for (let j = 0; j < sides; j++) {
      const [a, b] = [before[j % before.length], before[(j + 1) % before.length]], [c, d] = [row[j % row.length], row[(j + 1) % row.length]]
      if (a !== b) index.push(a, c, b)
      if (c !== d) index.push(b, c, d)
    }
    before = row
  }
  const g = new BufferGeometry()
  for (const [name, list] of Object.entries({ position, normal, color })) g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3))
  return g.setIndex(index)
}

// Rows from 0 to 1, closer at the ends where a body closes.
export const domed = n => Array.from({ length: n + 1 }, (_, i) => (1 - cos(Math.PI * i / n)) / 2)
export const even = n => Array.from({ length: n + 1 }, (_, i) => i / n)

/** A body along a line. size(t, a) gives its half width and half height, `up` which way the height goes. */
export function sweep({ line, size, up = v(0, 1, 0), rows, sides, paint, spin = 0 }) {
  const middle = v(), way = v(), side = v(), top = v(), next = v(), reach = line.reach ?? 1e-3
  let last = NaN
  return skin((p, t, a) => {
    if (t !== last) {
      line(middle, t)
      way.copy(line(next, min(1, t + reach))).sub(line(top, max(0, t - reach)))
      side.crossVectors(way, up).normalize()
      top.crossVectors(side, way).normalize()
      last = t
    }
    const [w, h] = size(t, a + spin)
    a += spin
    return p.copy(middle).addScaledVector(side, w * cos(a)).addScaledVector(top, h * sin(a))
  }, rows, sides, (t, a, p, n) => paint(t, a + spin, p, n))
}

// The points of three's centripetal CatmullRomCurve3 at even steps. It works out the polynomial anew for
// every point, and here one stretch serves hundreds.
function centripetal(points, closed, steps) {
  const l = points.length, last = l - (closed ? 0 : 1), out = []
  let made = -1, terms
  for (let k = 0; k <= steps; k++) {
    const at = last * (k / steps)
    let i = Math.floor(at), t = at - i
    if (closed) i %= l
    else if (i === l - 1) { i = l - 2; t = 1 }
    if (i !== made) {
      made = i
      const b = points[i], c = points[(i + 1) % l]
      const a = closed || i > 0 ? points[(i - 1 + l) % l] : v().subVectors(b, c).add(b), d = closed || i + 2 < l ? points[(i + 2) % l] : v().subVectors(c, b).add(c)
      const span = (p, q) => p.distanceToSquared(q) ** .25
      let e = span(a, b), f = span(b, c), g = span(c, d)
      if (f < 1e-4) f = 1
      if (e < 1e-4) e = f
      if (g < 1e-4) g = f
      terms = ['x', 'y', 'z'].map(w => {
        const from = ((b[w] - a[w]) / e - (c[w] - a[w]) / (e + f) + (c[w] - b[w]) / f) * f, to = ((c[w] - b[w]) / f - (d[w] - b[w]) / (f + g) + (d[w] - c[w]) / g) * f
        return [b[w], from, -3 * b[w] + 3 * c[w] - 2 * from - to, 2 * b[w] - 2 * c[w] + from + to]
      })
    }
    const t2 = t * t, t3 = t2 * t
    out.push(v(...terms.map(([p, q, r, s]) => p + q * t + r * t2 + s * t3)))
  }
  return out
}
// A smooth line through points, by distance along it.
export function path(points, closed = false) {
  const n = 240, list = [], dense = centripetal(points.map(p => v(...p)), closed, 960), sum = [0]
  for (let i = 1; i <= 960; i++) sum.push(sum[i - 1] + dense[i].distanceTo(dense[i - 1]))
  for (let i = 0, k = 1; i <= n; i++) {
    const goal = sum[960] * i / n
    while (k < 960 && sum[k] < goal) k++
    list.push(v().lerpVectors(dense[k - 1], dense[k], (goal - sum[k - 1]) / (sum[k] - sum[k - 1])))
  }
  const line = (p, t) => { const x = clamp(t) * n, i = min(n - 1, Math.floor(x)); return p.lerpVectors(list[i], list[i + 1], x - i) }
  return Object.assign(line, { long: sum[960], reach: 1.5 / n })
}
// Straight from point to point, with one row at each.
export function poly(points) {
  const list = points.map(p => v(...p)), n = list.length - 1
  let long = 0
  for (let i = 0; i < n; i++) long += list[i].distanceTo(list[i + 1])
  return Object.assign((p, t) => { const x = clamp(t) * n, i = min(n - 1, Math.floor(x)); return p.lerpVectors(list[i], list[i + 1], x - i) }, { long })
}
// 1 along a body and round to 0 at both ends, over a share `e` of it.
export const ends = (t, e, f = e) => { const d = min(t / e, (1 - t) / f); return d >= 1 ? 1 : sqrt(max(0, 1 - (1 - d) ** 2)) }
