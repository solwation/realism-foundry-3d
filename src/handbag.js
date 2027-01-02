import { Color } from 'three'

// A leather handbag in mm, its bottom's middle the origin and its front +z. A front and a back with sewn edges, a
// side piece between them that folds in, and a flap from the back over the top. Shares of its width after photographs.
const { PI, abs, cos, hypot, max, min, sign, sin } = Math, tau = 2 * PI
const mix = (a, b, t) => a + (b - a) * t
const clamp = (x, a = 0, b = 1) => min(b, max(a, x))
const ease = (x, from = 0, to = 1) => { const k = clamp((x - from) / (to - from)); return k * k * (3 - 2 * k) }
const steps = (n, from = 0, to = 1) => Array.from({ length: n + 1 }, (_, i) => mix(from, to, i / n))
const sub = (a, b) => a.map((v, i) => v - b[i])
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => { const l = hypot(...a) || 1; return a.map(v => v / l) }
const off = (p, n, by) => p.map((v, i) => v + n[i] * by)
const shade = (colour, by) => new Color(colour).multiplyScalar(by)

const WIDE = 140, FOOT = 3, TOP = 192, LID = 187.5, CORNER = 30, THICK = 2.6
const MID = 247.33, GRIP = 6, END = 60
/** Half the width and half the depth, by height. It narrows upwards, where the flap closes it. */
const wide = y => WIDE - 8 * y / TOP
const deep = y => mix(46, 15.5, clamp((y - FOOT) / (TOP - FOOT)) ** 1.15)
/** The outside of the front, a little full of what is in it. */
const front = (u, y) => deep(y) + 5 * (1 - u * u) * sin(PI * clamp((y - FOOT) / (TOP - FOOT)))
/** The round lower corners: how high over the foot the edge is. */
const corner = u => { const s = max(0, (abs(u) * WIDE - WIDE + CORNER) / CORNER); return FOOT + CORNER * (1 - (1 - min(1, s * s)) ** .5) }

// Along the flap from its seam on the back: up, over the top and down the front.
const GAP = -.2, SEAM = 26, BEND = 186, RISE = 12.5, OVER = 54
/** How far down the front it reaches: three quarters in the middle, a good half at the sides. */
const reach = u => 138 - 30 * (1 - max(0, 1 - abs(u) ** 2.8) ** (1 / 2.8)) - 10 * u * u
const long = u => SEAM + OVER + reach(u)
function flap(u, l) {
  if (l > SEAM && l < SEAM + OVER) {
    const a = PI * (1 - (l - SEAM) / OVER)
    const y = BEND + RISE * sin(a) * (1 - .1 * cos(3 * u) ** 2), z = front(u, BEND) + GAP + THICK
    return [u * (wide(BEND) + .4), y, z * cos(a)]
  }
  const back = l <= SEAM, y = back ? BEND - SEAM + l : BEND - (l - SEAM - OVER)
  return [u * (wide(y) + .4), y, (back ? -1 : 1) * (front(u, y) + GAP + THICK + (back ? 0 : .8 * ease(y, 120, 60) * (1 - u * u)))]
}

export function handbagShape(shape, { accent, trim }, simple, done) {
  const n = (high, low) => simple ? low : high
  const leather = shade(accent, .94), edge = shade(accent, .42), thread = 0xc08a56, brass = 0xc99a4c

  /**
   * A cut piece with a painted edge as thick as the leather: rows of points on its face, seen from outside from the left and
   * from the top down. `light` falls on each, and `cloth` is where it lies on the hide. `round`: the first row has an edge too.
   */
  const piece = (rows, light, cloth, round) => {
    const last = rows.length - 1, cols = rows[0].length - 1
    shape.patch(leather, cols, last, (u, v) => {
      const j = Math.round(v * last), i = cols - Math.round(u * cols)
      return [...rows[j][i], light(i, j), ...cloth(i, j)]
    })
    const at = (i, j) => rows[clamp(j, 0, last)][clamp(i, 0, cols)]
    const ring = [...steps(last).map((_, j) => [0, j]), ...steps(cols).slice(1).map((_, i) => [i + 1, last]), ...steps(last).slice(1).map((_, j) => [cols, last - 1 - j])]
    if (round) ring.push(...steps(cols).slice(1).map((_, i) => [cols - 1 - i, 0]))
    const around = ring.map(([i, j], k) => {
      const p = at(i, j), face = unit(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j - 1), at(i, j + 1))))
      const m = ring.length - 1, [a, b] = [-1, 1].map(way => ring[round ? (k + way + m) % m : clamp(k + way, 0, m)])
      const out = unit(cross(sub(at(...b), at(...a)), face))
      return [p, face, out]
    })
    const turns = n(3, 1)
    shape.patch(edge, ring.length - 1, turns, (u, v) => {
      const [p, face, out] = around[Math.round(u * (ring.length - 1))], a = PI * v
      // A cut edge, rounded off a little.
      return [...off(off(p, face, -THICK / 2 * (1 - sign(cos(a)) * abs(cos(a)) ** .5)), out, simple ? 0 : THICK * .3 * sin(a)), simple ? 1 : 1 + .5 * sin(a) ** 2, 0, 0]
    })
  }
  /** Short stitches along a line of points on the leather, `face` the way out of it. */
  const sew = (points, face) => {
    const ends = [0]
    for (let i = 1; i < points.length; i++) ends.push(ends[i - 1] + hypot(...sub(points[i], points[i - 1])))
    let k = 1
    const at = l => {
      while (k < points.length - 1 && ends[k] < l) k++
      const t = (l - ends[k - 1]) / (ends[k] - ends[k - 1])
      return points[k - 1].map((v, i) => mix(v, points[k][i], t))
    }
    const count = Math.floor(ends.at(-1) / 4.4)
    for (let i = 0; i < count; i++) {
      const a = at((i + .14) * 4.4), b = at((i + .86) * 4.4), m = face(a), side = unit(cross(sub(b, a), m))
      shape.patch(thread, 1, 1, (u, v) => [...off(off(u ? b : a, side, .36 * (v ? 1 : -1)), m, .35), 1, 0, 0])
    }
  }

  // Front and back. They stand on their edges where there are no feet. Columns close up round the lower corners.
  const turn = n(7, 3), half = [...steps(n(4, 1), 0, 1 - CORNER / WIDE), ...steps(turn).slice(1).map(t => 1 - CORNER / WIDE * (1 - sin(t * PI / 2)))]
  const us = [...half.slice(1).reverse().map(u => -u), ...half]
  for (const s of [1, -1]) {
    const rows = steps(n(10, 3)).map(v => us.map(u => { const y = mix(LID, corner(u) - n(0, FOOT), v); return [s * u * wide(y), y, s * front(u, y)] }))
    // Darker towards the floor and under the flap's edge, and pressed in along the seam.
    const light = (i, j) => { const [, y] = rows[j][i]; return mix(.72, 1, ease(y, 0, 70)) * (s > 0 ? 1 - .18 * ease(y, BEND - reach(us[i]) - 9, BEND - reach(us[i]) + 2) : 1) * (1 - .12 * ease(abs(us[i]), .8, 1)) }
    piece(rows, light, (i, j) => [rows[j][i][0] * s, rows[j][i][1]])
    if (!simple) {
      const inset = 1 - 4.2 / WIDE, line = steps(48, -1, 1).map(t => sin(t * PI / 2)), y = t => corner(t) + 4.2
      const points = [...steps(16, s > 0 ? 96 : LID, y(-1)).map(h => [-inset, h]), ...line.slice(1).map(t => [t * inset, y(t)]), ...steps(16, y(1), s > 0 ? 96 : LID).slice(1).map(h => [inset, h])]
      sew(points.map(([u, h]) => [s * u * wide(h), h, s * front(u, h)]), () => unit([0, .15, s]))
    }
  }

  // The side piece, in from their edges, round under the bag and up. The sides fold in where the flap draws it shut.
  const IN = 3.6, round = []
  for (const h of steps(n(9, 2), LID - 1, CORNER + FOOT)) round.push([-wide(h) + IN, h, -1, 0])
  for (const a of steps(n(7, 2), 0, PI / 2).slice(1)) round.push([-WIDE + CORNER - (CORNER - IN) * cos(a), FOOT + CORNER - (CORNER - IN) * sin(a), -cos(a), -sin(a)])
  const way = [...round, ...[...round].reverse().map(([x, y, a, b]) => [-x, y, -a, b])]
  let run = 0
  const along = way.map(([x, y], k) => k ? run += hypot(x - way[k - 1][0], y - way[k - 1][1]) : 0)
  shape.patch(leather, way.length - 1, n(8, 2), (u, v) => {
    const k = Math.round(u * (way.length - 1)), [x, y, a, b] = way[k], w = 2 * v - 1, z = deep(y) - THICK
    const fold = 25 * ease(y, 30, TOP + 20) * (1 - abs(w) ** 1.5)
    return [x - a * fold, y - b * fold, w * z, (y < 20 ? .5 : .86) * (1 - .021 * fold) * mix(.62, 1, ease(TOP - y, 4, 60)), along[k], w * 46]
  })

  // The flap.
  const across = steps(n(9, 4)).map(t => sin(t * PI / 2)), fs = [...across.slice(1).reverse().map(u => -u), ...across]
  const down = u => [...steps(n(3, 1), 0, SEAM).slice(0, -1), ...steps(n(10, 3), SEAM, SEAM + OVER), ...steps(n(12, 3), SEAM + OVER, long(u)).slice(1)]
  const lie = fs.map(down), cloth = lie[0].map((_, j) => fs.map((u, i) => flap(u, lie[i][j])))
  piece(cloth, (i, j) => (1.05 - .07 * ease(lie[i][j], SEAM + OVER, long(0))) * (1 - .12 * ease(abs(fs[i]), .8, 1)) * (1 - .1 * ease(long(fs[i]) - lie[i][j], 16, 0)), (i, j) => [cloth[j][i][0], lie[i][j]], true)
  if (!simple) {
    const e = 4.2, u1 = 1 - e / 133, line = steps(56, -1, 1).map(t => sin(t * PI / 2))
    const sides = s => steps(40, e, long(1) - e).map(l => flap(s * u1, l))
    const path = [...sides(-1), ...line.slice(1, -1).map(t => flap(t * u1, long(t) - e)), ...sides(1).reverse()]
    const out = ([, y, z]) => y > BEND ? unit([0, (y - BEND) / RISE ** 2, z / 20 ** 2]) : unit([0, .15, z])
    sew(path, out)
    sew(steps(20, -u1, u1).map(u => flap(u, e)), out)
    sew(steps(20, -u1, u1).map(u => flap(u, e + 5)), out)
  }
  done(simple ? 'leather' : 'hide')

  /** A turned piece: [out, up] shares of `at`, from a middle along `up`. */
  const turned = (tint, sides, rows, place, light = () => 1) => shape.patch(tint, sides, rows.length - 1, (u, v) => {
    const k = Math.round(v * (rows.length - 1))
    return [...place(-tau * u, ...rows[k]), light(k), 0, 0]
  })
  // The lock: an oval plate on the flap, and a bar that turns on it.
  const Y = 78, face = flap(0, SEAM + OVER + BEND - Y), slope = unit(sub(flap(0, SEAM + OVER + BEND - Y - 4), flap(0, SEAM + OVER + BEND - Y + 4))), normal = cross([1, 0, 0], slope)
  const onLock = (power, wideness, height, dx = 0) => (a, r, up) => {
    const [x, y] = [cos(a), sin(a)].map(c => sign(c) * abs(c) ** (2 / power))
    return off(off([face[0] + dx + x * wideness * r, face[1], face[2]], slope, y * height * r), normal, up)
  }
  turned(brass, n(36, 10), simple ? [[1, 0], [.9, 2], [0, 2]] : [[1, -.4], [1, 1.1], [.95, 1.9], [.87, 2], [.82, 1.5], [0, 1.5]], onLock(2.5, 23, 11.5), k => simple ? 1 : [.7, .9, 1.15, 1.1, .8, .95][k])
  turned(0xe0b05c, n(20, 6), simple ? [[1, 2], [.8, 6.5], [0, 6.5]] : [[.5, 1], [.5, 3], [.92, 3.4], [1, 4.8], [.88, 6.3], [.5, 7], [0, 7.1]], onLock(2.6, 4.2, 10))
  if (!simple) {
    for (const s of [-1, 1]) turned(0xe0b05c, 10, [[1, 1.2], [.9, 2.1], [0, 2.4]], onLock(2, 1.9, 1.9, 17 * s))
    // Four feet.
    for (const s of [-1, 1]) for (const t of [-1, 1]) turned(brass, 10, [[1, FOOT + IN], [1, 2.2], [.7, .5], [0, 0]], (a, r, y) => [s * 96 + 5 * r * cos(-a), y, t * 30 + 5 * r * sin(-a)])
  }
  // What the handle stands in: a plate on top of the bag, and a sleeve round each end.
  const sole = BEND + RISE
  for (const s of [-1, 1]) {
    const stand = (a, r, y, flat = 1) => [s * END + r * cos(a), y, r * flat * sin(a)]
    if (!simple) turned(brass, 20, [[11.5, sole - 2], [11.5, sole + .7], [10.5, sole + 1.3], [0, sole + 1.3]], (a, r, y) => stand(a, r, y, .62), k => [.7, 1, 1.15, .95][k])
    turned(brass, n(14, 6), simple ? [[6.6, sole - 1], [6.6, sole + 12]] : [[4.2, sole + 1], [4.2, sole + 3], [6.7, sole + 3.6], [7.2, sole + 4.8], [6.6, sole + 6], [6.6, sole + 12], [7, sole + 13], [5.2, sole + 13.8]], stand, k => simple ? 1 : [.5, .6, .8, 1.15, .95, 1, 1.15, .7][k])
  }
  done(simple ? 'satin' : 'brass')

  // The handle, rolled round a cord and thickest in the hand.
  const from = sole + n(12, 10), rows = n(26, 8), sides = n(11, 6)
  const arc = t => { const a = PI * (1 - t), c = cos(a); return [END * sign(c) * abs(c) ** .86, from + (MID - from) * sin(a) ** .8] }
  shape.patch(trim, sides, rows, (u, v) => {
    const [a, b] = [arc(max(0, v - .004)), arc(min(1, v + .004))], [x, y] = arc(v), l = hypot(b[0] - a[0], b[1] - a[1])
    const r = GRIP - 1.1 * abs(2 * v - 1) ** 3, [p, q] = [r * cos(tau * u), r * sin(tau * u)]
    return [x - p * (b[1] - a[1]) / l, y + p * (b[0] - a[0]) / l, -q, 1, v * 190, u * 40]
  })
  done(simple ? 'leather' : 'hide')
}
