// The mane, forelock and tail of a pony, in the centimetres of the sculpt. Flat locks of uneven length lie over each
// other down the side of the neck, and the tail is one bundle with locks round it.
import { Vector3 } from 'three'
import { clamp, ease } from './fur.js'

const { PI, abs, cos, max, min, sin, sqrt } = Math
// How long the hair is on each build, as a share of the neck's side, of the face and of the tail, and how much falls on the far side.
const wear = {
  gotland: { mane: 30, fore: 17, tail: 100, far: 0.3 },
  shetland: { mane: 39, fore: 27, tail: 104, far: 0.85 },
  riding: { mane: 25, fore: 13, tail: 92, far: 0.2 },
  foal: { mane: 0, fore: 5, tail: 46, far: 0 },
}
/** How far down the hair reaches from the dock, in centimetres of the sculpt. */
export const tailLength = (build) => wear[build].tail

/** Looks up the outside of the hide from its own corners. */
function surfaceOf(position, light) {
  const reach = light ? 8 : 5
  const most = (value, near, steep = 0.05) => {
    let best = -Infinity
    for (let i = 0; i < position.length; i += 3) {
      const d = near(position[i], position[i + 1], position[i + 2])
      if (d < reach * reach) best = max(best, value(i) - steep * d)
    }
    return best
  }
  return {
    side: (y, z) => most((i) => abs(position[i]), (_, b, c) => (b - y) ** 2 + (c - z) ** 2),
    top: (z) => most((i) => position[i + 1], (a, _, c) => a * a + (c - z) ** 2),
    face: (x, y) => most((i) => position[i + 2], (a, b) => (a - x) ** 2 + (b - y) ** 2, light ? 0.15 : 0.3),
  }
}

/**
 * Adds the hair to `out`. `add` takes a place, a colour, the joints and a place in the tile of lying hairs.
 * `fall` is how far the neck will be lowered, in radians, so that the mane hangs down in that pose.
 */
export function layHair({ out, point, bind, ids, position, colour, build, winter, light, next, fall = 0 }) {
  const own = wear[build], on = surfaceOf(position, light), full = winter ? 1.12 : 1
  const around = light ? 3 : 4, V = (p) => new Vector3(...p)
  // A flat lock along `path`, `wide` across `over` and `thick` through it, closed at both ends.
  function lock(path, wide, thick, over, mix, tone = 0.84 + 0.36 * next()) {
    const at = path.map(V), from = 20 * next(), rows = []
    let gone = from
    for (const [j, p] of at.entries()) {
      const t = j / (at.length - 1)
      const along = V([0, 0, 0]).subVectors(at[min(j + 1, at.length - 1)], at[max(j - 1, 0)]).normalize()
      const across = V(typeof over === 'function' ? over(j) : over).addScaledVector(along, -V(typeof over === 'function' ? over(j) : over).dot(along)).normalize()
      const flat = along.clone().cross(across)
      if (j) gone += p.distanceTo(at[j - 1])
      rows.push(
        Array.from({ length: around }, (_, i) => {
          const a = (2 * PI * i) / around, w = wide[j] * cos(a), d = thick[j] * sin(a)
          const q = p.clone().addScaledVector(across, w).addScaledVector(flat, d)
          // Darker at the root and in the edge that lies under the next lock.
          const shade = tone * (0.72 + 0.34 * ease(t, 0, 0.45)) * (0.9 + 0.1 * sin(a))
          return out.add(point(q.x, q.y, q.z), colour.clone().multiplyScalar(shade), mix(p, t), (w + 3 * from) / 26, gone / 34)
        }),
      )
      if (!j) continue
      const a = rows[j - 1], b = rows[j]
      for (let i = 0; i < around; i++) {
        const k = (i + 1) % around
        out.index.push(a[i], a[k], b[i], b[i], a[k], b[k])
      }
    }
    for (const [ring, back] of [[rows[0], true], [rows.at(-1), false]])
      for (let i = 1; i < around - 1; i++) out.index.push(ring[0], ring[back ? i + 1 : i], ring[back ? i : i + 1])
  }
  const neck = (p) => bind(ids, 0, max(p.y, 108), p.z), head = () => [[ids.Head, 1]]
  const steps = light ? 5 : 7

  // From the withers to the poll. Wide locks cover the neck, and finer and looser ones lie over them.
  const crest = (t) => { const z = 40 + 50 * t; return [on.top(z), z] }
  // One strand along the top closes the parting.
  const ridge = Array.from({ length: light ? 5 : 10 }, (_, j, n = light ? 4 : 9) => { const [y, z] = crest(j / n); return [0, y - 0.6, z] })
  lock(ridge, ridge.map((_, j) => (j && j < ridge.length - 1 ? 4.6 : 2)), ridge.map(() => 1.7), [1, 0, 0], neck, 1.02)
  if (build === 'foal') {
    for (let i = 0, n = light ? 12 : 34; i < n; i++) {
      const [y, z] = crest(i / (n - 1)), lean = (next() - 0.5) * 3.4, l = 4.4 + 2.6 * next()
      lock([[0, y - 2, z], [0.3 * lean, y + 0.4 * l, z - 0.4], [lean, y + l, z - 2.2 - next()]], [2.8, 2.8, 0.9], [1.7, 1.5, 0.4], [0, 0, 1], neck)
    }
  } else {
    const layers = light
      ? [[1, 12, 6, 0.8, 1], [-1, 6, 7, 0.8, own.far]]
      : [[1, 15, 5.4, 0.8, 0.98], [-1, 13, 6.4, 0.8, own.far], [1, 21, 3.6, 0.55, 1], [-1, 9, 3, 0.55, own.far * 1.25], [1, 18, 1.9, 0.4, 1.08]]
    for (const [layer, [sign, count, width, thick, share]] of layers.entries())
      for (let i = 0; i < count; i++) {
        const t = clamp((i + 0.5 + 0.7 * (next() - 0.5)) / count), [y, z] = crest(t)
        const l = own.mane * full * share * (0.74 + 0.42 * next()) * (0.55 + 0.45 * ease(t, 0, 0.3)), lift = (light ? 2.2 : 0.8) + 0.4 * layer
        const phase = 6 * next(), wave = 0.5 + 0.9 * next(), drift = 0.04 + 0.2 * next()
        const path = [[0, y - 1.4, z]]
        let x = 0
        for (let j = 1; j < steps; j++) {
          const s = (j / (steps - 1)) ** 1.15 * l, down = fall * ease(t, 0, 0.45) * ease(s, 0, 8) * ease(l, 8, 26), v = y + 0.5 - s * cos(down), w = z + s * sin(down) - drift * s + wave * sin(0.16 * s + phase)
          const skin = on.side(v, w)
          // Below the neck the hair hangs from where it last lay.
          x = max(skin > -99 ? skin + lift : x, min(0.96 * x, x - 0.3), j === 1 ? 2.4 : 0)
          path.push([sign * (s < 3 ? min(x, 2 + 1.6 * s) : x), v, w])
        }
        const shape = (j) => { const u = j / (steps - 1); return (0.5 + 0.5 * ease(u, 0, 0.35)) * (1 - 0.95 * ease(u, 0.6, 1.02)) }
        // Short hair lies in narrow locks.
        lock(path, path.map((_, j) => min(width, (light ? 0.26 : 0.15) * l) * shape(j)), path.map((_, j) => thick * (0.4 + 0.6 * shape(j))), [0, 0.25, 1], neck)
      }
  }

  // The forelock falls between the ears and spreads over the brow.
  for (let i = 0, n = light ? 5 : 14; i < n; i++) {
    const u = ((i + 0.5) / n) * 2 - 1, l = own.fore * full * (0.68 + 0.5 * next()) * (1 - 0.25 * u * u), spread = (build === 'shetland' ? 8 : 5) * u + (next() - 0.5) * 2
    const count = light ? 3 : 5, brow = on.top(95) + 0.7, path = [[3.4 * u, on.top(90) - 1.5, 90]], top = [3.6 * u, brow, 95]
    path.push(top)
    for (let j = 1; j <= count; j++) {
      const s = j / count, x = top[0] + spread * s ** 0.8, y = brow - l * s ** 1.2, z = on.face(x, y)
      path.push([x, y, max(z > -99 ? z + 0.5 + 0.06 * (i % 5) : 0, path.at(-1)[2] - 1)])
    }
    const w = light ? 3 : 1.9, shape = path.map((_, j) => w * (0.8 + 0.2 * ease(j, 0, 2)) * (1 - 0.94 * ease(j / (path.length - 1), 0.5, 1.02)))
    lock(path, shape, shape.map((v) => 0.22 * v + 0.05), [1, 0, 0], head)
  }

  // The tail: a full bundle, widest below the middle, with locks that end at different heights.
  const swing = (p) => p.y > 82
    ? [[ids.Tail_Base, ease(p.y, 84, 116)], [ids.Tail_Mid, 1 - ease(p.y, 84, 116)]]
    : [[ids.Tail_Mid, ease(p.y, 46, 82)], [ids.Tail_Tip, 1 - ease(p.y, 46, 82)]]
  const centre = (s) => [119.5 - s, -67 - 15.5 * ease(s, 0, 24) - 2.5 * ease(s, 20, 70)]
  const broad = (u) => (build === 'foal' ? 3.6 : 3.1) + (build === 'foal' ? 1.4 : 4.4) * ease(u, 0.05, 0.62) - (build === 'foal' ? 2 : 3.4) * ease(u, 0.68, 1)
  const heart = own.tail * 0.82, bundle = light ? 5 : 9
  const rope = Array.from({ length: bundle }, (_, j) => { const [y, z] = centre((j / (bundle - 1)) * heart); return [0, y, z] })
  lock(rope, rope.map((_, j) => 0.86 * broad(j / (bundle - 1))), rope.map((_, j) => 0.66 * broad(j / (bundle - 1))), [1, 0, 0], swing, 0.72)
  for (let i = 0, n = light ? 7 : 23; i < n; i++) {
    const a = 2.4 * i, l = own.tail * (0.8 + 0.24 * next()), start = light ? 0 : i % 3 ? 0 : 0.18 + 0.2 * next(), phase = 6 * next(), rows = light ? 5 : 7
    const path = Array.from({ length: rows }, (_, j) => {
      const u = start + (1 - start) * (j / (rows - 1)), s = u * l, [y, z] = centre(s), r = broad(min(1, s / own.tail)) * ease(j, -0.6, 1.2)
      return [0.86 * r * cos(a) + 0.5 * sin(0.07 * s + phase), y, z + 0.66 * r * sin(a)]
    })
    const w = (light ? 3.4 : 1.9) * (build === 'foal' ? 0.8 : 1), shape = path.map((_, j) => w * (0.7 + 0.3 * ease(j, 0, 2)) * (1 - 0.95 * ease(j / (rows - 1), 0.6, 1.02)))
    lock(path, shape, shape.map((v) => 0.28 * v + 0.05), [-sin(a), 0, cos(a)], swing)
  }
}
