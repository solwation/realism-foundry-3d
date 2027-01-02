import { Float32BufferAttribute, Group, Mesh } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './materials.js'
import { arc, turn } from './mug.js'

const limits = { diameter: [.06, .14], travel: [.002, .006], press: [0, 1], segments: [24, 256] }
const known = new Set([...Object.keys(limits), 'finish', 'foot', 'detail'])
const HALF = Math.PI / 2
// Drawn at this diameter, in metres: the felt under the foot, the sheet of the dome and
// the collar that the button slides in.
const DRAWN = .084, PAD = .0008, SHEET = .0012, COLLAR = .0552, FREE = .0005

// A quarter from the side (0) up to the axis (1), fuller than an ellipse when power is over 2.
function crown(radius, height, power, y, steps, from = 0, pace = 1) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = HALF * (from + (1 - from) * (i / steps) ** pace), c = i === steps ? 0 : Math.cos(a), s = Math.sin(a)
    const n = c ** (2 - 2 / power) / radius, m = s ** (2 - 2 / power) / height, length = Math.hypot(n, m)
    return [radius * c ** (2 / power), y + height * s ** (2 / power), n / length, m / length]
  })
}

// The dome runs out into a flared lip, which gets more of the steps.
function dome(steps) {
  const line = crown(.0358, .0355, 2.15, .0165, steps, .005, 1.4)
  return line.map(([r, y, n, m]) => {
    const flare = r && .002 * Math.exp((.0168 - y) / .0018), slope = m + n * flare / .0018, length = Math.hypot(n, slope)
    return [r + flare, y, n / length, slope / length]
  })
}

function checked(options) {
  for (const name of Object.keys(options)) if (!known.has(name)) throw RangeError('Unknown option: ' + name)
  const { diameter = DRAWN, travel = .0045, press = 0, segments = 96, detail = 'full' } = options
  const sizes = { diameter, travel, press, segments }
  for (const [name, value] of Object.entries(sizes)) {
    const [low, high] = limits[name]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
  if (!Number.isInteger(segments)) throw RangeError('Expected a whole number for segments')
  if (!['full', 'light'].includes(detail)) throw RangeError('Expected full or light detail')
  return { ...sizes, light: detail === 'light' }
}

/** A counter bell. Metres, base centre on the origin, +Y up. The button slides down along Y. */
export function bell(options = {}) {
  const { diameter, travel, press: start, segments, light } = checked(options), { finish = 'brass', foot = 'ink' } = options
  const k = diameter / DRAWN, throw_ = travel / k
  // The light bell has the same parts and sizes. Its edges are shaded round instead of built.
  const sides = share => 2 * Math.max(light ? share < 1 ? 5 : 8 : 12, Math.round(segments * share * (light ? .105 : .5)))
  const fine = Math.min(1, segments / 96), steps = (full, few) => light ? few : Math.max(few + 1, Math.round(full * fine))
  // Turn [radius, height, normal radius, normal height, shade]. Brass deep inside sees little of the room.
  function lathe(line, share = 1) {
    const n = sides(share), g = turn(line, n, (r, y, u) => [u, y]).deleteAttribute('uv')
    // Two normals at one point make a hard edge. The rows between them have no area.
    const flat = line.map(([r, y], i) => i < line.length - 1 && Math.hypot(r - line[i + 1][0], y - line[i + 1][1]) < 1e-9)
    g.setIndex([...g.index.array].filter((_, i, all) => !flat[Math.floor(all[i - i % 3] / (n + 1))]))
    return g.setAttribute('color', new Float32BufferAttribute(line.flatMap(p => Array(n + 1).fill([p[4] ?? 1, p[4] ?? 1, p[4] ?? 1]).flat()), 3))
  }
  const dark = (line, shade) => line.map(p => [p[0], p[1], p[2], p[3], shade])
  const root = new Group()
  root.name = 'Bell'
  function add(name, parts, coat, y = 0) {
    const mesh = new Mesh(mergeGeometries(parts).translate(0, -y, 0).scale(k, k, k), coat)
    mesh.name = name
    mesh.position.y = y * k
    root.add(mesh)
    return mesh
  }

  const polish = finish === 'brass' ? { color: 0xd2a14e, roughness: .2 } : {}
  const metal = material(finish, { ...polish, vertexColors: true })
  // The dark finish is a glossy black lacquer here.
  const base = material(foot, { ...(foot === 'ink' ? { color: 0x17120f, roughness: .24 } : {}), vertexColors: true })
  if (foot === 'ink') base.name = 'lacquer'
  const felt = material('velvet', { color: 0x23382b, vertexColors: true })
  felt.name = 'felt'

  // Felt under the foot, and in the dark on top of it.
  // The light pad has no side wall. Bring the foot down to its edge.
  const padEdge = [.0411, 0]
  const floor = light ? [.0388, .0124] : [.0385, .0108]
  add('Felt', [
    lathe(light ? [[0, 0, 0, -1], [...padEdge, 0, -1]] : [[0, 0, 0, -1], [.037, 0, 0, -1], [.037, 0, 1, 0], [.037, PAD + .0002, 1, 0]]),
    lathe(dark([[...floor, 0, 1], [0, floor[1], 0, 1]], .12))
  ], felt)
  add('Foot', [lathe([
    ...light ? [] : [[.034, PAD, 0, -1]],
    ...light ? [[...padEdge, .9, -.45]] : arc(.0408, PAD + .0012, .0012, -HALF, 0, steps(4, 1)),
    ...arc(.0395, .008, .0025, 0, HALF, steps(6, 1)), ...light ? [] : [[.038, .0105, 0, 1]]
  ])], base)

  const outer = dome(steps(20, 5)), [r, y, n, m] = outer[0], lip = .0011, rim = Math.atan2(m, n)
  const inner = crown(.0358 - SHEET, .0355 - SHEET, 2.15, .0165, steps(6, 1), .06).reverse().map(([r, y, n, m]) => [r, y, -n, -m])
  const top = outer.at(-1)[1]
  const shell = add('Dome', [lathe(light
    // Nothing shows through the slit but a dark floor inside the lip.
    ? [[0, .0152, 0, -1, .05], [.0362, .0151, 0, -1, .2], ...outer]
    : [...dark(inner, .06), ...arc(r - lip * n, y - lip * m, lip, -Math.PI, rim, steps(12, 3)).slice(0, -1).map((p, i, all) => [...p, .1 + .9 * Math.min(1, 2 * i / all.length)]), ...outer]
  )], metal, top)

  // A bead around the foot, the post that carries the dome and the stepped collar that holds it.
  const bore = .0031
  add('Fittings', [
    lathe(light ? [[.0407, .0102, .9, .4], [.0388, .0127, .1, 1, .8]]
      : arc(.0392, .011, .0016, -.6, Math.PI, steps(10, 2)).map((p, i, all) => [...p, i > all.length * .7 ? .35 : 1])),
    ...light ? [] : [lathe(dark([[.0062, .0104, 1, 0], [.0062, .0125, 1, 0], [.0062, .0125, 0, 1], [.0042, .0125, 0, 1], [.0042, .0125, 1, 0], [.0042, top - SHEET + .0002, 1, 0]], .06), .4)],
    lathe(light ? [[.0076, .0514, 1, 0], [.0062, .0527, .7, .7], [.0058, COLLAR, .6, .8], [.0026, COLLAR, 0, 1, .4]] : [
      [.0078, .0508, 1, 0], ...arc(.0073, .0523, .0005, 0, HALF, steps(3, 1)), [.0058, .0528, 0, 1, .6],
      [.0058, .0528, 1, 0, .6], ...arc(.0052, COLLAR - .0006, .0006, 0, HALF, steps(4, 1)),
      ...arc(bore + .0003, COLLAR - .0003, .0003, HALF, Math.PI, 2).map(p => [...p, .5]), [bore, .0495, -1, 0, .03]
    ], .5)
  ], metal)

  // Its origin is the hole in the collar. The head stops just short of it.
  const under = COLLAR + throw_ + FREE, edge = .0009
  const button = add('Button', [lathe([
    ...light ? [[.0026, COLLAR - throw_ - .001, 1, 0], [.0026, under, 1, -.2, .5]] : [[0, .046, 0, -1, .1], [.0026, .046, 0, -1, .1], [.0026, .046, 1, 0, .1], [.0026, COLLAR - throw_, 1, 0, .8], [.0026, under - .0006, 1, 0], ...arc(.0032, under - .0006, .0006, Math.PI, HALF, steps(3, 1), -1).map(p => [...p, .7])],
    ...light ? [[.0072, under + .0003, .8, -.6]] : arc(.0074 - edge, under + edge, edge, -HALF, 0, steps(4, 1)).slice(0, -1),
    ...crown(.0074, .0068 - edge, 2.6, under + edge, steps(12, 3))
  ], .55)], metal, COLLAR)

  // Where a finger presses, on top of the resting button.
  const point = [0, (under + .0068) * k, 0]
  Object.assign(button.userData, { rest: button.position.y, travel })
  root.userData.point = point
  // 0 is at rest and 1 is all the way down. An app plays it as fast as it likes.
  function press(amount) {
    if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw RangeError('Expected press from 0 to 1')
    button.position.y = button.userData.rest - travel * amount
  }
  press(start)
  return { root, button, dome: shell, point, travel, press }
}
