import { Group, Mesh } from 'three'
import { material } from './materials.js'
import { arc, turn } from './mug.js'
import { glaze as applyGlaze } from './glaze.js'

const limits = { radius: [.05, .1], height: [.014, .03], well: [.018, .045], segments: [24, 256] }
// The cup stands 7 mm up on a plate 3.6 mm thick. A step of 1.5 mm rings the well.
const STAND = .007, LIP = .0018, STEP = .0015, EDGE = .005

// Metres, base centre on the origin, +Y up. Returns the height where a cup stands.
export function saucer(options = {}) {
  const { radius = .075, height = .02, well = .0395, glaze = 'creamware', segments = 96 } = options
  for (const [name, value] of Object.entries({ radius, height, well, segments })) {
    const [low, high] = limits[name]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
  if (!Number.isInteger(segments)) throw RangeError('Integer segments required')
  if (radius - well < .025) throw RangeError('The well leaves too little rim. Use a smaller well or a larger radius.')

  // The middle of the plate: flat in the well, a soft step, then a shallow curve to the rim.
  // Both faces lie half the thickness away along its normal, so the plate is even.
  const span = radius - LIP - well, climb = height - LIP - (STAND - LIP) - STEP
  const face = (r, side) => {
    const t = Math.max(0, (r - well) / span), e = Math.min(1, Math.max(0, (r - well) / EDGE))
    const y = STAND - LIP + STEP * e * e * (3 - 2 * e) + climb * t * t * (1.7 - .7 * t)
    const slope = STEP * 6 * e * (1 - e) / EDGE + climb * t * (3.4 - 2.1 * t) / span, n = side / Math.hypot(1, slope)
    return [r - LIP * slope * n, y + LIP * n, -slope * n, n]
  }
  const steps = Math.min(18, Math.max(10, Math.round(segments / 5)))
  const curve = side => Array.from({ length: steps + 1 }, (_, i) => face(well + span * (i / steps) ** 1.5, side))

  // The foot ring lies under the edge of the well. Its sides are half cosine waves.
  const under = STAND - 2 * LIP, side = .0025, flat = .001, ring = well - side - flat, foot = []
  for (const [from, to] of [[-1, 0], [0, 1]]) for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (from + (to - from) * i / 8), x = a / Math.PI * side
    foot.push([ring + x + (to ? flat : -flat), under * (1 - Math.cos(a)) / 2, under * Math.PI / 2 * Math.sin(a) / side, -1])
  }
  const lower = curve(-1), upper = curve(1).reverse(), lean = Math.atan2(upper[0][3], upper[0][2])
  const rim = (from, to, steps) => arc(radius - LIP, height - LIP, LIP, from, to, steps).slice(1)
  const profile = [
    [0, under, 0, -1], ...foot, ...lower.slice(1),
    ...rim(lean - Math.PI, 0, 6), ...rim(0, Math.PI / 2, 6), ...rim(Math.PI / 2, lean, 3).slice(0, -1),
    ...upper, [0, STAND, 0, 1]
  ]

  const coat = material(glaze)
  const plate = new Mesh(turn(profile, segments, (r, y, u, c, s) => [.5 + r * c / (2 * radius), .5 + r * s / (2 * radius)]), coat)
  applyGlaze(coat, plate.geometry, (y, r, up) => {
    if (y < .001) return [0, y < .0004 ? 1 : 0]
    if (r > radius - 2 * LIP) return [-Math.max(0, 1 - (radius - r) / (2 * LIP))]
    return [up > 0 ? Math.exp(-Math.abs(r - well) / .002) : 0]
  })
  coat.name = 'Glaze ' + glaze
  plate.name = 'Plate'
  const root = new Group()
  root.name = 'Saucer'
  root.userData.stand = STAND
  root.add(plate)
  return { root, stand: STAND }
}
