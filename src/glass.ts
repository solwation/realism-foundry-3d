import { MathUtils } from 'three'
export type PourGlassId = 'default' | 'stout' | 'lager' | 'weizen' | 'ipa' | 'belgian' | 'sour' | 'snifter' | 'taster'
/** Every shape: the beer glasses above and those for other drinks. */
export type GlassId = PourGlassId | 'irish'

/** Radius and height in millimetres. Cavity starts at floor, wall thickness 2 mm unless given. */
export interface GlassShape {
  outer: [number, number][]
  floor: number
  wall?: number
  /** Height over the floor where the cavity starts to close in a curve. A flat floor when left out. */
  round?: number
  /** A round handle toward +X: its radius, how much wider it gets at the joints, and points
   *  [out from the axis, height] along its middle, from just outside the lower joint to the upper one. */
  handle?: { tube: number; fillet: number; path: [number, number][] }
  /** Capacity over the pour, when the glass is meant to be part-filled */
  headroom?: number
}

export const GLASS_SHAPES: Readonly<Record<GlassId, GlassShape>> = {
  // Shaker pint, as the classic pour.
  default: { outer: [[30, 0], [33, 3], [33, 8], [39, 132], [39, 152]], floor: 6 },
  // Nonic pint with its bulge near the rim.
  stout: { outer: [[30, 0], [33, 3], [33, 8], [37, 100], [41, 122], [39, 140], [39, 152]], floor: 6 },
  // Tall, slim pilsner.
  lager: { outer: [[24, 0], [27, 4], [27, 10], [33, 110], [38, 190], [38, 200]], floor: 8 },
  // Weizen vase: narrow waist, full belly, flared lip.
  weizen: { outer: [[27, 0], [30, 4], [29, 14], [27, 40], [33, 100], [38, 160], [36, 200], [34, 225], [36, 240]], floor: 10 },
  // Tulip for hops: round bowl, pinched neck, flared lip.
  ipa: { outer: [[27, 0], [30, 4], [29, 12], [40, 60], [42, 85], [37, 125], [36, 140], [38, 152]], floor: 9 },
  // Goblet on a stem.
  belgian: { outer: [[32, 0], [34, 3], [30, 6], [6, 12], [5, 60], [8, 70], [30, 80], [44, 110], [46, 135], [45, 152]], floor: 74 },
  // Small stemmed tulip.
  sour: { outer: [[28, 0], [30, 3], [26, 6], [5, 12], [4, 50], [7, 58], [28, 72], [37, 96], [33, 128], [35, 140]], floor: 62 },
  // a snifter for strong beer. Wide bowl on a short stem, closing in to
  // the rim, poured well short of it so the aroma gathers.
  snifter: {
    outer: [[30, 0], [32, 3], [27, 6], [6, 11], [5, 26], [9, 34], [33, 50], [44, 74], [45, 92], [40, 116], [34, 132]],
    floor: 38, headroom: 1.7,
  },
  // a small stemmed taster for mead and the strongest beers.
  taster: {
    outer: [[24, 0], [26, 3], [22, 6], [4, 10], [3.5, 36], [6, 42], [21, 50], [28, 68], [26, 88], [24, 100]],
    floor: 46, headroom: 1.4,
  },
  // A footed glass with a handle for hot drinks. Holds 24 cl to 9 mm below the rim. Thick wall,
  // tall bowl and a short solid stem. The handle runs from the upper wall to where the bowl meets the stem.
  irish: {
    outer: [[33, 0], [35, 2.5], [33, 5.5], [21, 9], [11.5, 13.5], [8.5, 21], [10.4, 27], [13.9, 33], [19.9, 42], [24.5, 50], [27.6, 57], [29.7, 64], [31.3, 72], [32.5, 83], [33.6, 104], [35, 142]],
    floor: 34, wall: 2.6, round: 15,
    handle: {
      tube: 4.4, fillet: 3.6,
      path: [[27, 36], [41.3, 36.1], [53.6, 43], [60.8, 55.3], [64, 69.2], [64.6, 83.5], [61.8, 97.5], [52.2, 107.7], [39, 110.8]],
    },
  },
}

const WALL = 2
/** Room above the beer for its head. */
const HEADROOM = 1.18

/**
 * A shape's points are where its silhouette is measured, not its corners: a
 * centripetal Catmull-Rom curve runs through them, sampled about every
 * half millimetre, so the bowl, stem and foot curve. Beer, head and inner wall all
 * read the same curve through `outerRadius`, so they stay inside the glass.
 */
const outlines = new WeakMap<GlassShape, [number, number][]>()

/** the kept outline turns at most about this much between samples (radians). */
export const SAMPLE_TURN = 3 * Math.PI / 180

/** the dense curve, every half millimetre, before it is thinned. */
function denseOutline(shape: GlassShape) {
  const p = shape.outer
  const at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))]
  const out: [number, number][] = [[p[0][0], p[0][1]]]
  const corners = new Set<number>([0])
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const knot = (u: [number, number], v: [number, number]) => Math.max(1e-6, Math.hypot(v[0] - u[0], v[1] - u[1]) ** 0.5)
    const t1 = knot(a, b), t2 = t1 + knot(b, c), t3 = t2 + knot(c, d)
    const steps = Math.min(48, Math.max(4, Math.ceil(2 * Math.hypot(c[0] - b[0], c[1] - b[1]))))
    for (let k = 1; k <= steps; k++) {
      const t = t1 + (t2 - t1) * k / steps
      const mix = (u: [number, number], v: [number, number], s0: number, s1: number) => {
        const w = (t - s0) / (s1 - s0)
        return [u[0] + (v[0] - u[0]) * w, u[1] + (v[1] - u[1]) * w] as [number, number]
      }
      const a1 = mix(a, b, 0, t1), a2 = mix(b, c, t1, t2), a3 = mix(c, d, t2, t3)
      const b1 = mix(a1, a2, 0, t2), b2 = mix(a2, a3, t1, t3)
      const [r, y] = k === steps ? c : mix(b1, b2, t1, t2)
      // Heights only climb, so the radius at a height stays one number, and a
      // thin stem never pinches thinner than its own points.
      out.push([Math.max(Math.min(b[0], c[0]) - 0.5, r), Math.max(out[out.length - 1][1], y)])
    }
    corners.add(out.length - 1)
  }
  return { out, corners }
}

const heading = (u: [number, number], v: [number, number]) => Math.atan2(v[1] - u[1], v[0] - u[0])
const turned = (u: number, v: number) => Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)))

export function smoothOutline(shape: GlassShape): [number, number][] {
  const known = outlines.get(shape)
  if (known) return known
  // keep a dense sample only where the curve has turned SAMPLE_TURN
  // since the last kept one, plus every measured point. Straight runs cost
  // nothing, bends stay round, and the lathe fits the reflection's budget.
  const { out: dense, corners } = denseOutline(shape)
  const out: [number, number][] = [dense[0]]
  let from = heading(dense[0], dense[1])
  for (let i = 1; i < dense.length - 1; i++) {
    const next = heading(dense[i], dense[i + 1])
    if (corners.has(i) || turned(from, next) >= SAMPLE_TURN) {
      out.push(dense[i])
      from = next
    }
  }
  out.push(dense[dense.length - 1])
  outlines.set(shape, out)
  return out
}

export function outerRadius(shape: GlassShape, y: number) {
  const outer = smoothOutline(shape)
  if (!(y <= outer[outer.length - 1][1])) return outer[outer.length - 1][0]
  // the first sample at or above `y` (heights only climb), halved in.
  let lo = 1, hi = outer.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (y <= outer[mid][1]) hi = mid
    else lo = mid + 1
  }
  const [r0, y0] = outer[lo - 1]
  const [r1, y1] = outer[lo]
  return MathUtils.lerp(r0, r1, (y - y0) / Math.max(1e-6, y1 - y0))
}

/** The inside radius at height `y`, in the glass's own millimetres. */
export function innerRadius(shape: GlassShape, y: number) {
  const r = Math.max(0, outerRadius(shape, y) - (shape.wall ?? WALL)), { floor, round } = shape
  return round && y < floor + round ? r * Math.sqrt(Math.max(0, 1 - ((floor + round - y) / round) ** 2)) : r
}

export function rimOf(shape: GlassShape) {
  return shape.outer[shape.outer.length - 1][1]
}

/** Millilitres held between the floor and height `y`. */
function capacity(shape: GlassShape, y: number) {
  let ml = 0
  for (let h = shape.floor; h < y; h += 0.5) {
    const r = innerRadius(shape, h + 0.25)
    ml += Math.PI * r * r * Math.min(0.5, y - h) / 1000
  }
  return ml
}

/** The height the beer reaches for `ml`, never above the rim. */
export function fillHeight(shape: GlassShape, ml: number) {
  const rim = rimOf(shape)
  let lo = shape.floor, hi = rim
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (capacity(shape, mid) < ml) lo = mid
    else hi = mid
  }
  return lo
}

/** A glass for a style and the can's volume: the class's shape, scaled so the
 *  can fits with room for its head. The beer's level and head top are in the
 *  shape's own (unscaled) millimetres. */
export function pourGlassFor(id: PourGlassId, volumeMl: number, headMm: number) {
  const shape = GLASS_SHAPES[id]
  const ml = Math.min(1000, Math.max(60, volumeMl || 330))
  const rim = rimOf(shape)
  const scale = Math.cbrt(ml * (shape.headroom ?? HEADROOM) / capacity(shape, rim))
  // Some of the can rises as foam; the rest is beer.
  const level = fillHeight(shape, ml * 0.9 / scale ** 3)
  const head = Math.min(30, Math.max(3, headMm)) / scale
  return { shape, scale, level, top: Math.min(rim + 6, level + head) }
}

/** the outline's own sample heights in [from, to): the beer and the
 *  inner wall bend where the glass bends, and spend nothing on straight runs. */
function curveHeights(shape: GlassShape, from: number, to: number) {
  const heights = [from], bends = smoothOutline(shape).map(([, y]) => y), { floor, round } = shape
  if (round) {
    // Even turns down the curve that closes the cavity.
    for (let i = 1; i <= 12; i++) bends.push(floor + round * (1 - Math.cos(i * Math.PI / 24)))
    bends.sort((a, b) => a - b)
  }
  for (const y of bends) if (y > heights[heights.length - 1] + 0.05 && y < to - 0.05) heights.push(y)
  return heights
}

/** Liquid and head profiles for a shape, filled to `level` with the head to `top`. */
export function pourProfiles(shape: GlassShape, level: number, top: number) {
  const liquid: [number, number][] = [[0, shape.floor + 0.2]]
  for (const y of curveHeights(shape, shape.floor + 0.2, level)) liquid.push([innerRadius(shape, y) - 0.1, y])
  const surface = innerRadius(shape, level) - 0.1
  liquid.push([surface, level])
  const k = (top - level) / 20
  const wall = (y: number) => innerRadius(shape, Math.min(rimOf(shape), y)) - 0.1
  const cap: [number, number][] = [
    [surface, level], [wall(level + 13 * k), level + 13 * k], [wall(level + 17 * k) - 0.3, level + 17 * k],
    [wall(top) * 0.92, level + 18 * k], [wall(top) * 0.82, level + 18.6 * k], [wall(top) * 0.5, level + 19.6 * k],
    [wall(top) * 0.28, top], [0, top],
  ]
  return { liquid, cap }
}

/** The glass's own lathe: outer wall, rolled lip, inner wall back to the floor. */
export function glassProfile(shape: GlassShape): [number, number][] {
  const rim = rimOf(shape)
  const outer = smoothOutline(shape).map(([r, y]) => [r, y] as [number, number])
  const r = outerRadius(shape, rim)
  const wall = shape.wall ?? WALL
  outer.push([r - 0.15 * wall, rim + 0.8], [r - 0.5 * wall, rim + 1], [r - 0.85 * wall, rim + 0.8], [r - wall, rim])
  const inner: [number, number][] = []
  for (const y of [rim - 4, ...curveHeights(shape, shape.floor, rim - 4).reverse()]) inner.push([innerRadius(shape, y), y])
  if (shape.round) inner[inner.length - 1][0] = 0
  else inner.push([innerRadius(shape, shape.floor) * 0.9, shape.floor], [0, shape.floor])
  return [...outer, ...inner]
}

/** What `handleGeometry` in handle.ts needs for a shape's handle, in millimetres. It meets the
 *  flat sides of a vessel turned with as many `segments`, so no gap opens on a light phone version. */
export function glassHandle(shape: GlassShape, segments = 64) {
  if (!shape.handle) throw RangeError('This glass has no handle')
  const { tube, fillet, path } = shape.handle, turn = 2 * Math.PI / segments, flat = Math.cos(turn / 2)
  // LatheGeometry starts at +Z. Keep the sides that face the handle.
  const sides = Array.from({ length: segments }, (_, i) => Math.PI / 2 - (i + 0.5) * turn)
    .map(a => [Math.cos(a), Math.sin(a)]).filter(([c]) => c > 0.5)
  return {
    tube, fillet, path, depth: 0.4 * (shape.wall ?? WALL),
    around: Math.min(48, Math.max(8, Math.round(segments * 3 / 8))), bends: Math.min(80, Math.max(12, Math.round(segments * 5 / 8))), steps: segments < 48 ? 3 : 6,
    body: {
      at: (y: number) => outerRadius(shape, y),
      slope: (y: number) => (outerRadius(shape, y + 1) - outerRadius(shape, y - 1)) / 2,
      across: (r: number, z: number) => Math.min(...sides.map(([c, s]) => (r * flat - z * s) / c)),
    },
  }
}
