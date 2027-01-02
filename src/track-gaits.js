import { clamp, footLength, kindOf, shoeLength, wheels } from './track-shapes.js'
import { random } from './noise.js'

// Where feet and wheels come down along a way, for marks that nobody is seen making and for trying the ground out. A host
// that moves its own people and animals stamps where their feet really stand. Plain numbers, in metres and radians.

const { atan2, cos, hypot, max, min, sin } = Math
/**
 * `step` is from one left foot to the next, in lengths of the print, `wide` how far from the middle each foot comes down and
 * `out` how much the toes point outwards. Each foot is [how far into the stride, side, hind].
 */
const gaits = {
  shoe: { step: 4.5, wide: .19, out: .13, feet: [[0, 1], [.5, -1]] }, bareFoot: { step: 4.9, wide: .22, out: .15, feet: [[0, 1], [.5, -1]] },
  // A cat puts its hind feet in the prints of its fore feet, and a dog a little beside them.
  cat: { step: 15, wide: .75, out: .05, feet: [[0, 1], [.02, 1, 1], [.5, -1], [.52, -1, 1]] }, dog: { step: 11, wide: .85, out: .08, feet: [[0, 1], [.075, 1, 1], [.5, -1], [.575, -1, 1]] },
  hedgehog: { step: 4.6, wide: 1.05, out: .25, feet: [[0, 1], [-.22, 1, 1], [.5, -1], [.28, -1, 1]] },
  // A squirrel leaps: the hind feet land side by side in front of the fore feet.
  squirrel: { step: 19, wide: .75, out: .12, feet: [[0, .55], [.02, -.6], [.17, 1.45, 1], [.165, -1.4, 1]] },
  duck: { step: 4.3, wide: .62, out: -.38, feet: [[0, 1], [.5, -1]] }, bird: { step: 5.2, wide: .42, out: -.08, feet: [[0, 1], [.5, -1]] },
  pony: { step: 12.5, wide: .95, out: .04, feet: [[0, 1], [.035, 1, 1], [.5, -1], [.535, -1, 1]] }
}
/** Wheels as [forward, to the right] of the middle of the front axle. Only the front one steers. */
const rides = { bicycle: { base: 1.06, wheels: [[0, 0], [1, 0]] }, escooter: { base: .98, wheels: [[0, 0], [1, 0]] }, car: { base: 2.6, wheels: [[0, .76], [0, -.76], [1, .75], [1, -.75]] }, drag: { base: 0, wheels: [[0, 0]] } }
export const walkers = Object.keys(gaits), riders = Object.keys(rides)

/** A way through points [x, z], rounded, with a place and a heading for each metre along it. */
function wayOf(points) {
  const line = [], n = points.length
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < (i < n - 2 ? 24 : 25); k++) {
    const [a, b, c, d] = [max(0, i - 1), i, i + 1, min(n - 1, i + 2)].map(q => points[q]), t = k/24
    line.push([0, 1].map(q => .5*(2*b[q] + (c[q] - a[q])*t + (2*a[q] - 5*b[q] + 4*c[q] - d[q])*t*t + (3*b[q] - a[q] - 3*c[q] + d[q])*t*t*t)))
  }
  const along = [0]
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  const length = along.at(-1)
  return { length, at(s) {
    let i = 1
    while (i < line.length - 1 && along[i] < s) i++
    const [a, b] = [line[i - 1], line[i]], l = along[i] - along[i - 1] || 1, t = (s - along[i - 1])/l
    return [a[0] + (b[0] - a[0])*t, a[1] + (b[1] - a[1])*t, atan2(b[0] - a[0], b[1] - a[1])]
  } }
}

/**
 * What `by` leaves along a way through `points`, as [metres along it, apply(log)] in the order it happens. `name` keeps the
 * wheels of one thing apart from those of another.
 */
export function trail({ by = 'shoe', points, length, tread, seed = 1, name = by, press }) {
  if (!Array.isArray(points) || points.length < 2 || !points.flat().every(Number.isFinite)) throw RangeError('A way needs two points or more')
  if (!gaits[by] && !rides[by]) throw RangeError('Invalid walker: ' + by)
  const way = wayOf(points), chance = random(seed*7919 + 13), marks = [], sway = by => (chance() - .5)*2*by
  if (wheels.includes(by)) {
    const { base, wheels: list } = rides[by], step = .05, [x0, z0, h0] = way.at(0)
    // The back axle is drawn after the front one, so it takes a shorter way round a bend.
    let bx = x0 - base*sin(h0), bz = z0 - base*cos(h0)
    for (let s = 0; s <= way.length + 1e-9; s += step) {
      const [x, z, heading] = way.at(s)
      let hx = x - bx, hz = z - bz
      const l = hypot(hx, hz) || 1
      if (base) { bx = x - hx/l*base; bz = z - hz/l*base }
      const turn = base ? atan2(hx, hz) : heading
      list.forEach(([back, aside], n) => {
        const [px, pz] = back ? [bx, bz] : [x, z]
        marks.push([s, log => log.roll(name + n, { by, x: px - cos(turn)*aside, z: pz + sin(turn)*aside, ...press !== undefined && { press } })])
      })
    }
    marks.push([way.length, log => list.forEach((_, n) => log.lift(name + n))])
    return marks
  }
  const { step, wide, out, feet } = gaits[by], own = length ?? kindOf(by).length, stride = step*own, first = chance()*stride
  for (let s = first - 2*stride; s < way.length + stride; s += stride) for (const [part, side, hind] of feet) {
    const at = s + part*stride + sway(.025*stride)
    if (at < 0 || at > way.length) continue
    const [x, z, heading] = way.at(at), aside = own*wide*side + sway(.05*own), foot = hind && kindOf(by).hind || by, size = foot === by ? own*(hind ? .93 : 1) : own*kindOf(foot).length/kindOf(by).length
    // Right of somebody who walks along +Z is -X.
    const mark = { by: foot, x: x - cos(heading)*aside, z: z + sin(heading)*aside, heading: heading - out*Math.sign(side) + sway(.05), side: Math.sign(side), length: clamp(size, ...kindOf(foot).limits), ...tread && { tread }, ...press !== undefined && { press } }
    marks.push([at, log => log.stamp(mark)])
  }
  return marks.sort((a, b) => a[0] - b[0])
}
export { footLength, shoeLength }
