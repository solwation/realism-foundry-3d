import { LatheGeometry, MathUtils, Vector2 } from 'three'
export type PourGlassId = 'default' | 'stout' | 'lager' | 'weizen' | 'ipa' | 'belgian' | 'sour' | 'snifter' | 'taster'
/** Every shape: the beer glasses above and the rest of a bar's. */
export type GlassId = PourGlassId | 'irish' | 'tulip' | 'beerMug' | 'wine' | 'whiteWine' | 'coupe' | 'flute' | 'tumbler' | 'highball' | 'nosing' | 'shot' | 'mixing'

/** Where a hand holds a glass: the part, the height of the middle of the fingers and the stretch free for them. */
export interface GlassHold { part: 'wall' | 'bowl' | 'stem' | 'handle'; at: number; from: number; to: number }

/** Radius and height in millimetres. Cavity starts at floor, wall thickness 2 mm unless given. */
export interface GlassShape {
  outer: [number, number][]
  floor: number
  wall?: number
  /** The wall is that thick straight across, not level. For bowls with a shallow bottom. */
  even?: boolean
  /** Height over the floor where the cavity starts to close in a curve. A flat floor when left out. */
  round?: number
  /** Radius of the flat floor inside that curve. */
  flat?: number
  /** A round handle toward +X: its radius, how much wider it gets at the joints, and points
   *  [out from the axis, height] along its middle, from just outside the lower joint to the upper one. */
  handle?: { tube: number; fillet: number; path: [number, number][] }
  /** Capacity over the pour, when the glass is meant to be part-filled */
  headroom?: number
  /** Flat sides cut in the outer wall between two heights, one of them toward +X.
   *  Each runs out over `fade`, which leaves an arch. */
  panels?: { count: number; from: number; to: number; fade: number }
  /** Usual height of the drink, foam included, in a glass that is not scaled to a volume. */
  full?: number
  hold?: GlassHold
}

/** The foot and stem that the wine glasses and the coupe share, so one closed hand holds them all. */
const FOOT: [number, number][] = [[34, 0], [35.2, 0.5], [35.4, 1.4], [34.6, 2.2], [30, 2.8], [14, 5], [6.4, 8], [4.4, 14], [3.9, 30], [3.9, 74], [4.1, 84]]
const STEM: GlassHold = { part: 'stem', at: 49, from: 10, to: 88 }

export const GLASS_SHAPES: Readonly<Record<GlassId, GlassShape & { hold: GlassHold }>> = {
  // Shaker pint, as the classic pour.
  default: { outer: [[30, 0], [33, 3], [33, 8], [39, 132], [39, 152]], floor: 6, hold: { part: 'wall', at: 67, from: 8, to: 130 } },
  // Nonic pint with its bulge near the rim.
  stout: { outer: [[30, 0], [33, 3], [33, 8], [37, 100], [41, 122], [39, 140], [39, 152]], floor: 6, hold: { part: 'wall', at: 67, from: 8, to: 105 } },
  // Tall, slim pilsner.
  lager: { outer: [[24, 0], [27, 4], [27, 10], [33, 110], [38, 190], [38, 200]], floor: 8, hold: { part: 'wall', at: 90, from: 12, to: 175 } },
  // Weizen vase: narrow waist, full belly, flared lip.
  weizen: { outer: [[27, 0], [30, 4], [29, 14], [27, 40], [33, 100], [38, 160], [36, 200], [34, 225], [36, 240]], floor: 10, hold: { part: 'wall', at: 100, from: 20, to: 200 } },
  // Tulip for hops: round bowl, pinched neck, flared lip.
  ipa: { outer: [[27, 0], [30, 4], [29, 12], [40, 60], [42, 85], [37, 125], [36, 140], [38, 152]], floor: 9, hold: { part: 'bowl', at: 70, from: 20, to: 125 } },
  // Goblet on a stem.
  belgian: { outer: [[32, 0], [34, 3], [30, 6], [6, 12], [5, 60], [8, 70], [30, 80], [44, 110], [46, 135], [45, 152]], floor: 74, hold: { part: 'bowl', at: 98, from: 76, to: 140 } },
  // Small stemmed tulip.
  sour: { outer: [[28, 0], [30, 3], [26, 6], [5, 12], [4, 50], [7, 58], [28, 72], [37, 96], [33, 128], [35, 140]], floor: 62, hold: { part: 'bowl', at: 88, from: 60, to: 125 } },
  // a snifter for strong beer. Wide bowl on a short stem, closing in to
  // the rim, poured well short of it so the aroma gathers.
  snifter: {
    outer: [[30, 0], [32, 3], [27, 6], [6, 11], [5, 26], [9, 34], [33, 50], [44, 74], [45, 92], [40, 116], [34, 132]],
    floor: 38, headroom: 1.7, hold: { part: 'bowl', at: 74, from: 40, to: 120 },
  },
  // a small stemmed taster for mead and the strongest beers.
  taster: {
    outer: [[24, 0], [26, 3], [22, 6], [4, 10], [3.5, 36], [6, 42], [21, 50], [28, 68], [26, 88], [24, 100]],
    floor: 46, headroom: 1.4, hold: { part: 'stem', at: 24, from: 10, to: 40 },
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
    hold: { part: 'handle', at: 73, from: 48, to: 98 },
  },
  // Stemmed tulip for a whole beer: the bowl closes in to a neck and opens again at the lip.
  tulip: {
    outer: [[31.5, 0], [32.8, 0.6], [33, 1.7], [32, 2.7], [28, 3.6], [13, 6], [6, 9.5], [4.8, 20], [5, 36], [8, 40.5], [18, 46], [30, 55], [38, 67], [41, 82], [39.6, 98], [35.6, 114], [34.2, 127], [38, 147]],
    floor: 45, wall: 1.6, even: true, round: 12, full: 143, hold: { part: 'bowl', at: 80, from: 46, to: 126 },
  },
  // Heavy beer mug with ten flat sides, held by its handle.
  beerMug: {
    outer: [[37, 0], [39.2, 0.6], [40.5, 2.1], [41, 5], [41, 60], [41, 120], [41.5, 130]],
    floor: 11, wall: 4, round: 8, flat: 27, panels: { count: 10, from: 7, to: 119, fade: 12 },
    handle: { tube: 7, fillet: 3.5, path: [[52, 22], [64, 23], [74.5, 29.5], [80.3, 41], [82, 55], [82.3, 69], [82, 83], [80.3, 97], [74.5, 108.5], [64, 115], [52, 116]] },
    full: 128, hold: { part: 'handle', at: 68, from: 34, to: 104 },
  },
  // A wide bowl for red wine and a smaller one for white, on the same foot and stem.
  wine: {
    outer: [...FOOT, [4.9, 90], [12, 94], [23, 100], [32, 108], [38.5, 118], [42, 130], [43, 144], [41.5, 160], [38, 178], [34, 196], [31.5, 209]],
    floor: 93.5, wall: 1, even: true, round: 9, full: 133, hold: STEM,
  },
  whiteWine: {
    outer: [...FOOT, [4.9, 90], [11, 94], [19.5, 100], [26.5, 108], [31.5, 118], [34, 129], [34.5, 142], [33, 158], [30, 174], [27.5, 186]],
    floor: 93.5, wall: 1, even: true, round: 9, full: 127, hold: STEM,
  },
  // A shallow bowl for drinks shaken or stirred without ice.
  coupe: {
    outer: [...FOOT, [5, 89.5], [14.5, 93.7], [27, 99], [36, 105], [42, 113], [45, 123], [46.5, 135]],
    floor: 93.5, wall: 1.1, even: true, round: 6, full: 128, hold: STEM,
  },
  // Sparkling wine: a tall bowl that closes in to the lip.
  flute: {
    outer: [[34.4, 0], [35.6, 0.5], [35.8, 1.4], [35, 2.2], [30, 2.9], [14, 5], [7, 8.5], [5.6, 16], [5, 45], [5.2, 72], [10, 76.5], [19.5, 80.5], [26.5, 86], [31.5, 98], [34, 124], [32, 160], [28.6, 200], [28, 216]],
    floor: 80, wall: 1.3, even: true, round: 14, full: 200, hold: { part: 'bowl', at: 130, from: 82, to: 200 },
  },
  // Old fashioned glass with a base as thick as a finger, and a tall one for long drinks.
  tumbler: {
    outer: [[35.6, 0], [37.1, 0.5], [37.9, 1.8], [38.2, 5], [38.44, 11.5], [38.53, 13.8], [39.8, 48], [41.5, 96]],
    floor: 12, wall: 1.8, round: 6, flat: 28, full: 58, hold: { part: 'wall', at: 44, from: 4, to: 90 },
  },
  highball: {
    outer: [[27.8, 0], [29.1, 0.5], [29.9, 1.7], [30.1, 5], [30.19, 9.5], [30.22, 11.5], [31.5, 78], [33, 152]],
    floor: 10, wall: 1.5, round: 6, flat: 21, full: 126, hold: { part: 'wall', at: 70, from: 4, to: 146 },
  },
  // Neat spirits: a low, solid foot and a bowl that narrows to gather the aromas.
  nosing: {
    outer: [[24.4, 0], [25.6, 0.6], [26, 1.8], [25, 5.5], [20.5, 9], [18.2, 13], [21, 16.3], [28, 20.6], [35, 28], [38.6, 36], [39.5, 47], [38, 59], [33, 73], [26, 91], [23.4, 105], [24, 115]],
    floor: 18.5, wall: 1.5, even: true, round: 12, full: 33, hold: { part: 'bowl', at: 44, from: 18, to: 95 },
  },
  // Holds 4 cl with a finger's breadth to the rim, on a thick base.
  shot: {
    outer: [[17.3, 0], [18.6, 0.5], [19.4, 1.7], [19.7, 5], [20.25, 12.5], [20.45, 15.2], [21.6, 31], [24, 58]],
    floor: 13, wall: 2.2, round: 5, flat: 11, full: 48, hold: { part: 'wall', at: 34, from: 4, to: 52 },
  },
  // Heavy mixing glass, with room for a strainer spring below the rolled rim.
  mixing: {
    outer: [[41, 0], [42.4, .7], [43, 2], [43, 11], [42.6, 13], [42.6, 14], [43, 18], [43, 135], [43.2, 142], [44, 145], [45, 147]],
    wall: 3.5, floor: 14, round: 4, flat: 36, full: 125, hold: { part: 'wall', at: 62, from: 12, to: 125 },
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
const closings = new WeakMap<GlassShape, number[]>()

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
    // The foot and stem of the newer glasses need fewer.
    const limit = shape.even && dense[i][1] < shape.floor - 5 ? 2 * SAMPLE_TURN : SAMPLE_TURN
    if (corners.has(i) || turned(from, next) >= limit) {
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
  const { floor, wall = WALL, round, flat = 0 } = shape
  const lean = shape.even ? Math.hypot(1, (outerRadius(shape, y + 1.5) - outerRadius(shape, y - 1.5)) / 3) : 1
  const r = Math.max(0, outerRadius(shape, y) - wall * lean)
  return round && y < floor + round ? flat + (r - flat) * Math.sqrt(Math.max(0, 1 - ((floor + round - y) / round) ** 2)) : r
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
  const shape: GlassShape = GLASS_SHAPES[id]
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
  const heights = [from], closed = shape.round ? shape.floor + shape.round : 0
  const bends = [...closingHeights(shape), ...smoothOutline(shape).map(([, y]) => y).filter(y => y >= closed)]
  for (const y of bends) if (y > heights[heights.length - 1] + 0.05 && y < to - 0.05) heights.push(y)
  return heights
}

/** The heights where the curve that closes the cavity has turned a little, from the floor up. */
function closingHeights(shape: GlassShape) {
  const { floor, round } = shape
  let heights = closings.get(shape)
  if (!round || heights) return heights ?? []
  const dense = Array.from({ length: 721 }, (_, i) => floor + round * (1 - Math.cos(i * Math.PI / 1440)))
    .map((y): [number, number] => [innerRadius(shape, y), y])
  heights = []
  let from = heading(dense[0], dense[1])
  for (let i = 1; i < dense.length - 1; i++) {
    const next = heading(dense[i], dense[i + 1])
    if (turned(from, next) < 1.25 * SAMPLE_TURN) continue
    heights.push(dense[i][1])
    from = next
  }
  heights.push(floor + round)
  closings.set(shape, heights)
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
  if (shape.round) inner.splice(-1, 1, ...(shape.flat ? [[shape.flat, shape.floor] as [number, number]] : []), [0, shape.floor])
  else inner.push([innerRadius(shape, shape.floor) * 0.9, shape.floor], [0, shape.floor])
  return [...outer, ...inner]
}

/** How far out the wall is at height `y`, `angle` from the middle of the nearest flat side. */
function panelRadius(shape: GlassShape, y: number, angle: number) {
  const r = outerRadius(shape, y), { count, from, to, fade } = shape.panels!, half = Math.PI / count
  if (y <= from || y >= to) return r
  // A plane cuts the round wall. A narrow round strip stays between two sides, with soft edges.
  const cut = r * Math.cos(0.97 * half) / Math.cos(half - Math.abs(half - Math.abs(angle)))
  const side = (r + cut - Math.sqrt((r - cut) ** 2 + 0.02)) / 2
  return MathUtils.lerp(r, side, MathUtils.smoothstep(Math.min(y - from, to - y), 0, fade))
}

/** A lighter vessel, for glasses far away and phones. */
export interface VesselDetail {
  /** How far, in millimetres, the outline may leave the shape's own curve. 0 keeps every row. */
  deviation?: number
  /** Leave the inside of the wall out, for a material that shades both sides of one skin. */
  single?: boolean
}

/** How many columns a vessel is turned with: `segments`, or enough for every flat side.
 *  A drink turned with as many follows the inside of the wall. Say `light` when the vessel has a `deviation`. */
export function vesselSegments({ panels }: GlassShape, segments = 64, light = false) {
  return panels ? panels.count * 2 * Math.max(light ? 1 : 2, Math.ceil(segments / panels.count / 2)) : segments
}

/** The line with as few of its points as stay within `deviation` of all the others. */
function thinLine(line: [number, number][], deviation: number): [number, number][] {
  if (line.length < 3) return line
  const [a, b] = line[0], [c, d] = line[line.length - 1], length = (c - a) ** 2 + (d - b) ** 2
  let far = deviation, at = 0
  line.forEach(([r, y], i) => {
    const t = MathUtils.clamp(length && ((r - a) * (c - a) + (y - b) * (d - b)) / length, 0, 1)
    const off = Math.hypot(r - a - t * (c - a), y - b - t * (d - b))
    if (off > far) [far, at] = [off, i]
  })
  if (!at) return [line[0], line[line.length - 1]]
  return [...thinLine(line.slice(0, at + 1), deviation), ...thinLine(line.slice(at), deviation).slice(1)]
}

/** The whole vessel around +Y, scaled by `scale`. */
export function vesselGeometry(shape: GlassShape, segments = 64, scale = 1, { deviation = 0, single = false }: VesselDetail = {}) {
  const { panels } = shape, whole = smoothOutline(shape), light = deviation > 0
  const outline = light ? thinLine(whole, deviation) : whole, edge = whole[whole.length - 1]
  // The four points of the rolled lip, then the inside.
  const inside = glassProfile(shape).slice(whole.length, single ? whole.length + 4 : undefined)
  const rest = light ? thinLine([edge, ...inside], deviation).slice(1) : inside
  const outer = [...outline]
  // Rows for the flat sides to run out over.
  const fades = light ? 3 : 10
  if (panels) for (let i = 0; i <= fades; i++) for (const y of [panels.from + panels.fade * i / fades, panels.to - panels.fade * i / fades]) {
    if (!outer.some(p => Math.abs(p[1] - y) < 0.2)) outer.push([outerRadius(shape, y), y])
  }
  outer.sort((a, b) => a[1] - b[1])
  const profile = [[0, 0], ...outer, ...rest], rows = profile.length, columns = vesselSegments(shape, segments, light)
  const geometry = new LatheGeometry(profile.map(([r, y]) => new Vector2(r * scale, y * scale)), columns)
  if (!panels) return geometry
  const { position, normal } = geometry.attributes, half = Math.PI / panels.count
  // The first column lies on +Z, where the normal is [0, up, out].
  const turnedNormals = profile.map((_, j) => [normal.getZ(j), normal.getY(j)])
  for (let i = 0; i <= columns; i++) {
    // Even columns inside. Outside they gather where two flat sides meet.
    const even = 2 * Math.PI * i / columns, side = 2 * half * Math.round((even - Math.PI / 2) / (2 * half)) + Math.PI / 2
    const t = (even - side) / half, angle = half * Math.sign(t) * (1 - (1 - Math.min(1, Math.abs(t))) ** 2.6)
    for (let j = 1; j < rows; j++) {
      const k = i * rows + j, [r, y] = profile[j], lip = MathUtils.clamp((j - outer.length) / 4, 0, 1)
      const turn = MathUtils.lerp(side + angle, even, lip), s = Math.sin(turn), c = Math.cos(turn)
      let [out, up] = turnedNormals[j], round = 0, far = r
      if (j <= outer.length && y > panels.from && y < panels.to) {
        far = panelRadius(shape, y, angle)
        out = 1
        up = (panelRadius(shape, y - 0.05, angle) - panelRadius(shape, y + 0.05, angle)) / 0.1
        round = (panelRadius(shape, y, angle - 1e-3) - panelRadius(shape, y, angle + 1e-3)) / 2e-3 / far
      }
      const length = Math.hypot(out, up, round)
      position.setXYZ(k, far * scale * s, y * scale, far * scale * c)
      normal.setXYZ(k, (out * s + round * c) / length, up / length, (out * c - round * s) / length)
    }
  }
  geometry.computeBoundingSphere()
  return geometry
}

/** What `handleGeometry` in handle.ts needs for a shape's handle, in millimetres. It meets the
 *  facets of a `vesselGeometry` with as many `segments`, so no gap opens on a light phone version. */
export function glassHandle(shape: GlassShape, segments = 64) {
  if (!shape.handle) throw RangeError('This glass has no handle')
  const { tube, fillet, path } = shape.handle, turn = 2 * Math.PI / segments, flat = Math.cos(turn / 2)
  const at = (y: number) => shape.panels ? panelRadius(shape, y, 0) : outerRadius(shape, y)
  // LatheGeometry starts at +Z. Keep the sides that face the handle.
  const sides = Array.from({ length: segments }, (_, i) => Math.PI / 2 - (i + 0.5) * turn)
    .map(a => [Math.cos(a), Math.sin(a)]).filter(([c]) => c > 0.5)
  return {
    tube, fillet, path, depth: 0.4 * (shape.wall ?? WALL),
    around: Math.min(48, Math.max(8, Math.round(segments * 3 / 8))), bends: Math.min(80, Math.max(12, Math.round(segments * 5 / 8))), steps: segments < 48 ? 3 : 6,
    body: {
      at,
      slope: (y: number) => (at(y + 1) - at(y - 1)) / 2,
      across: (r: number, z: number, y: number) => {
        if (!shape.panels) return Math.min(...sides.map(([c, s]) => (r * flat - z * s) / c))
        let angle = 0
        for (let i = 0; i < 8; i++) angle = Math.asin(z / panelRadius(shape, y, angle))
        return panelRadius(shape, y, angle) * Math.cos(angle)
      },
    },
  }
}
