import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { lattice, noise } from './finishes.ts'
import { finishes, material } from './materials.js'
import { turn } from './mug.js'

const limits = { bell: [.14, .24], flutes: [6, 14], turn: [-90, 90], track: [0, 1], lift: [0, 1], segments: [24, 256] }
const known = new Set([...Object.keys(limits), 'wood', 'horn', 'metal', 'label', 'detail'])
const TAU = 2 * Math.PI, HALF = Math.PI / 2
// Metres. Half the case, its deck, and the record with its label and grooves.
const HX = .17, HZ = .152, DECK = .117, TOP = .1375, DISC = .144, LABEL = .066, RUN_IN = .137, RUN_OUT = .072
// The horn's column stands in the corner behind the crank and carries the tone arm.
// The arm turns about the column at this height and lifts at the knuckle.
const COLUMN = { x: .132, z: -.115 }, ARM = .188, KNUCKLE = .039, REACH = .15, RAISED = -.29
const JOINT = .212

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const clamp = (x, low, high) => Math.min(high, Math.max(low, x))

// A line through [x, y, corner radius] as [x, y, normal x, normal y]. Every corner is
// a true arc. The surface faces right along the line: outward when it climbs.
// Without steps a small corner is one shared point, whose normal keeps it looking round.
function outline(points, steps) {
  const line = []
  for (let i = 0; i < points.length; i++) {
    const [x, y, radius = 0] = points[i], [a, b] = [points[i - 1], points[i + 1]]
    const way = (p, q) => { const n = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / n, (q[1] - p[1]) / n] }
    const come = a && way(a, points[i]), go = b && way(points[i], b)
    if (!come || !go) { const [u, v] = come ?? go; line.push([x, y, v, -u]); continue }
    const bend = Math.atan2(come[0] * go[1] - come[1] * go[0], come[0] * go[0] + come[1] * go[1])
    if (!steps && radius && radius < .006) {
      const u = come[0] + go[0], v = come[1] + go[1], l = Math.hypot(u, v)
      line.push([x, y, v / l, -u / l])
      continue
    }
    const cut = radius * Math.tan(Math.abs(bend) / 2), side = Math.sign(bend) || 1
    const cx = x - come[0] * cut - side * come[1] * radius, cy = y - come[1] * cut + side * come[0] * radius
    const n = radius ? Math.max(1, Math.ceil(Math.min(steps || 2, radius < .0025 ? 2 : 6) * Math.abs(bend) / HALF)) : 1
    for (let k = 0; k <= n; k++) {
      const t = bend * k / n, c = Math.cos(t), s = Math.sin(t), u = come[0] * c - come[1] * s, v = come[0] * s + come[1] * c
      line.push([cx + side * v * radius, cy - side * u * radius, v, -u])
    }
  }
  return line
}

// The same line without the points that move it less than a tolerance.
function thin(points, tolerance) {
  const [[ax, ay], [bx, by]] = [points[0], points.at(-1)], span = Math.hypot(bx - ax, by - ay)
  let far = 0, most = tolerance
  for (let i = 1; i < points.length - 1; i++) {
    const x = points[i][0] - ax, y = points[i][1] - ay, t = span && clamp((x * (bx - ax) + y * (by - ay)) / span ** 2, 0, 1)
    const off = Math.hypot(x - t * (bx - ax), y - t * (by - ay))
    if (off > most) [far, most] = [i, off]
  }
  return far ? [...thin(points.slice(0, far + 1), tolerance).slice(0, -1), ...thin(points.slice(far), tolerance)] : [points[0], points.at(-1)]
}

// Rows and columns of [position, normal, colour]. Faces look along (column × row).
function sheet(rows, columns, at) {
  const position = [], normal = [], color = [], index = []
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) {
    const [p, n, c] = at(i, j), length = Math.hypot(...n)
    position.push(...p)
    normal.push(...n.map(x => x / length))
    if (c) color.push(...c)
    if (i === rows || j === columns) continue
    const a = i * (columns + 1) + j, b = a + columns + 1
    index.push(a, a + 1, b, a + 1, b + 1, b)
  }
  return shape(position, normal, index, color)
}
function shape(position, normal, index, color, Store) {
  const result = new BufferGeometry()
  result.setAttribute('position', new Float32BufferAttribute(position, 3))
  if (normal) result.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  if (color?.length) result.setAttribute('color', tint(color, Store))
  result.setIndex(index)
  return result
}
// Linear colours as whole numbers. Very dark ones need the wider kind.
function tint(color, Store = Uint8Array) {
  const count = color.length / 3, most = Store === Uint8Array ? 255 : 65535, values = new Store(4 * count).fill(most)
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) values[4 * i + k] = Math.round(most * clamp(color[3 * i + k], 0, 1))
  return new BufferAttribute(values, 4, true)
}

// Carry an outline around a rectangle with half sizes hx and hz. Its x is the distance
// outside the rectangle. Corners are round until the outline passes their centre.
function band(line, hx, hz, corner, along, steps, colour) {
  const loop = []
  // Along each side, then around the corner to the next one.
  for (let k = 0; k < 4; k++) {
    const parts = along[k % 2] ?? along
    for (let i = 0; i < parts; i++) loop.push([k, 2 * i / parts - 1, 0])
    for (let i = 0; i < steps; i++) loop.push([k, 1, HALF * i / steps])
  }
  return sheet(line.length - 1, loop.length, (i, j) => {
    const [o, y, n, m] = line[i], [k, q, bend] = loop[j % loop.length], r = Math.max(0, corner + o)
    const x = hx + o - r, z = hz + o - r, c = [1, 0, -1, 0][k], s = [0, -1, 0, 1][k]
    // The side looks along (c, s) and runs along (s, -c), so the loop turns like a lathe.
    const u = Math.cos(bend), v = Math.sin(bend), nx = c * u + s * v, nz = s * u - c * v
    const px = c * x + s * q * x + r * nx, pz = s * z - c * q * z + r * nz
    return [[px, y, pz], [n * nx, m, n * nz], colour?.(k % 2 ? px : pz, y - o, k)]
  })
}

// A round bar along a smooth curve, with its radius at each part of the way.
function rod(points, radius, rows, sides) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)), false, 'centripetal')
  const { normals, binormals } = curve.computeFrenetFrames(rows), p = new Vector3(), n = new Vector3()
  return sheet(rows, sides, (i, j) => {
    const a = TAU * (j % sides) / sides
    n.copy(normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(binormals[i], Math.sin(a))
    curve.getPointAt(i / rows, p).addScaledVector(n, typeof radius === 'number' ? radius : radius(i / rows))
    return [p.toArray(), n.toArray()]
  })
}

// The bore of the horn: up from the joint, back, over and forward into the throat.
// Zero is the throat. Forward is +Z and the joint is the origin.
const climb = Math.atan2(.32, Math.hypot(.95, .25)), rise = .532 - JOINT
const path = (() => {
  const first = { r: .1, by: 40 * Math.PI / 180 }, lean = .05, second = { r: .05, by: HALF + 40 * Math.PI / 180 - climb }
  const up = rise - first.r * Math.sin(first.by) - lean * Math.cos(first.by) - second.r * (Math.cos(climb) - Math.cos(climb + second.by))
  const parts = [[up, 0], [first.r * first.by, 1 / first.r], [lean, 0], [second.r * second.by, -1 / second.r]]
  const length = parts.reduce((sum, [l]) => sum + l, 0)
  // [z, y, direction] at a distance from the throat.
  function at(s) {
    let left = Math.min(s + length, length), z = 0, y = 0, a = HALF
    for (const [l, k] of parts) {
      const d = Math.min(left, l)
      if (k) {
        z += (Math.sin(a + k * d) - Math.sin(a)) / k
        y -= (Math.cos(a + k * d) - Math.cos(a)) / k
        a += k * d
      } else { z += Math.cos(a) * d; y += Math.sin(a) * d }
      if ((left -= d) <= 0) break
    }
    if (s > 0) { z += Math.cos(a) * s; y += Math.sin(a) * s }
    return [z, y, a]
  }
  return { at, length }
})()
const THROAT = .0225, SHEET = .0011, LIP = .0033
const FLARE = [[-.03, .0225], [0, .0225], [.045, .0258], [.085, .033], [.125, .0452], [.16, .0635], [.195, .092], [.225, .1285], [.245, .1655], [.2565, .2047]]

function bellMesh(bell, flutes, segments, light) {
  // Distance from the throat and radius of the outer face. The throat always fits the neck.
  const long = bell / .208, shaped = wide => new CatmullRomCurve3(FLARE.map(([l, r]) => new Vector3(l * long, THROAT + (r - THROAT) * wide, 0)), false, 'centripetal')
  const p = new Vector3(), t = new Vector3(), last = FLARE.at(-1)[1]
  let wide = 1, curve
  for (let i = 0; i < 4; i++) {
    curve = shaped(wide)
    curve.getTangent(1, t)
    wide += (bell - LIP - (SHEET - LIP) * -t.x - THROAT - (last - THROAT) * wide) / (last - THROAT)
  }
  const most = light ? Math.max(5, Math.round(segments * .15)) : Math.max(10, Math.round(segments * .28)), inner = [], from = 1 / (FLARE.length - 1)
  for (let i = 0; i <= most; i++) {
    const u = from + (1 - from) * i / most
    curve.getPoint(u, p)
    curve.getTangent(u, t)
    inner.push([p.x, p.y, t.y, -t.x])
  }
  // The sheet from deep in the neck to the lip, round the rolled edge and back outside.
  const rows = [], deep = light ? 1 : Math.max(6, Math.round(segments / 8))
  for (let i = 0; i < deep; i++) rows.push([-.09 * (1 - i / deep), THROAT - SHEET - .0009 * smooth(0, .3, 1 - i / deep)])
  for (const [l, r, n, m] of inner) rows.push([l + SHEET * n, r + SHEET * m])
  const [l, r, n, m] = inner.at(-1), roll = light ? 2 : Math.max(5, Math.round(segments / 10))
  for (let i = 1; i <= roll; i++) {
    const a = 1.45 * Math.PI * i / roll, c = Math.cos(a), s = Math.sin(a), x = l + (SHEET - LIP) * n, y = r + (SHEET - LIP) * m
    rows.push([x + LIP * (c * n - s * m), y + LIP * (c * m + s * n)])
  }
  const inside = rows.length
  for (let i = inner.length - 3; i > 0; i -= light ? 3 : 2) rows.push([inner[i][0], inner[i][1]])
  rows.push([inner[0][0], inner[0][1]])

  const each = light ? 4 : Math.max(4, 2 * Math.round(segments / 16)), around = flutes * each, position = [], color = [], index = []
  for (const [i, [l, radius]] of rows.entries()) {
    // Petals grow out of a plain tube. Each one bulges between two soldered seams.
    const depth = smooth(.02, .2, l / long), [z, y, a] = path.at(l)
    const dim = i >= inside ? 1 : .012 + .1 * smooth(-.07, .05, l / long) + .3 * smooth(.03, .15, l / long) + .588 * smooth(.1, .25, l / long)
    for (let j = 0; j < around; j++) {
      const seam = Math.abs(2 * (j / each % 1) - 1), dip = depth * seam ** 2.4, turn = TAU * (j / each - .5) / flutes
      const w = radius * (1 - .085 * dip), h = w * Math.cos(turn), f = -.056 * radius * dip
      position.push(w * Math.sin(turn), y + h * Math.cos(a) + f * Math.sin(a), z - h * Math.sin(a) + f * Math.cos(a))
      const shade = dim * (1 - .3 * depth * smooth(.7, 1, seam))
      // Light that has bounced around in gold comes back warmer.
      color.push(shade, shade ** 1.45, shade ** 2.2)
      if (!i) continue
      const p = i * around + j, q = i * around + (j + 1) % around
      index.push(p - around, q - around, p, q - around, q, p)
    }
  }
  const [z, y] = path.at(rows[0][0]), end = position.length / 3
  position.push(0, y, z)
  color.push(0, 0, 0)
  for (let j = 0; j < around; j++) index.push(end, (j + 1) % around, j)
  const result = shape(position, null, index, color, Uint16Array)
  result.computeVertexNormals()
  // Nothing bright reaches the bore. Facing its far surface forward keeps the
  // grazing reflections of the room out of it.
  const { normal } = result.attributes, facing = new Vector3(), ahead = new Vector3(0, Math.sin(climb), Math.cos(climb))
  for (let i = 0; i < inside; i++) {
    const deep = 1 - smooth(.03, .19, rows[i][0] / long)
    if (deep) for (let j = i * around; j < (i + 1) * around; j++) {
      normal.setXYZ(j, ...facing.fromBufferAttribute(normal, j).lerp(ahead, .85 * deep).normalize())
    }
  }
  normal.setXYZ(end, ...ahead)
  return result
}

const woods = {
  // Contrast, distance between dark lines in metres and strength of the slow ribbons.
  mahogany: [.24, .0062, .42], walnut: [.4, .0058, .34]
}
// Polished cabinet wood as a factor on the finish colour. Metres along and across the grain.
function grain(name) {
  const [contrast, width, ribbon] = woods[name], random = noise(271), slow = lattice(8, random), mid = lattice(32, random), fine = lattice(64, random)
  return (along, across, board, detail) => {
    const a = along + .37 * board, c = across + .061 * board
    const v = c + .012 * slow(a * .5, c * 1.1) + .0016 * mid(a * .32, c * 1.4)
    const x = v / width + 1.2 * mid(c * .8, a * .11), f = x - Math.floor(x)
    const late = smooth(.2, .82, f) * (1 - smooth(.86, 1, f)) * (.4 + .9 * mid(Math.floor(x) * .071, a * .1))
    const sharp = 1 - smooth(.25, .75, detail / width), pore = fine(a * .35, c * 9) * (1 - smooth(.001, .003, detail))
    const shade = 1 - contrast * (.33 + (late - .33) * sharp) - .16 * pore - ribbon * slow(a * .22 + 2 * c, c * 2.6)
    return [shade, shade ** 1.12, shade ** 1.2]
  }
}

function box(width, height, depth, radius, steps) {
  const [x, y, z] = [width / 2, height / 2, depth / 2], in_ = -Math.min(x, z)
  return band(outline([[in_, -y], [0, -y, radius], [0, y, radius], [in_, y]], steps), x, z, steps ? radius : 0, 1, steps || 1)
}

// Pressed grooves are finer than any mesh. Tangents that point away from the spindle
// tell the material which way they stretch a highlight.
function recordMesh(around, steps) {
  const under = outline([...(steps ? [[LABEL, TOP - .0021]] : []), [DISC, TOP - .0021, .0009], [DISC, TOP, .0009], [RUN_IN + .003, TOP]], steps), position = [], normal = [], tangent = [], color = [], index = []
  const rows = under.map(p => [...p, .55]), bands = steps ? Math.max(12, Math.round(around / 4)) : -1
  for (let i = 0; i <= bands; i++) {
    const r = RUN_IN + (RUN_OUT + .002 - RUN_IN) * i / bands
    // Lighter gaps part the tracks. In between the loud passages look greyer.
    rows.push([r, TOP, 0, 1, i % 11 === 6 ? 1.5 : .62 + .3 * ((i * 7) % 5) / 4])
  }
  rows.push([RUN_OUT, TOP, 0, 1, .4], [LABEL - .002, TOP, 0, 1, .4])
  for (const [i, [r, y, n, m, shade]] of rows.entries()) for (let j = 0; j <= around; j++) {
    const a = -TAU * (j % around) / around, c = Math.cos(a), s = Math.sin(a)
    position.push(r * c, y, r * s)
    normal.push(n * c, m, n * s)
    tangent.push(m * c, -n, m * s, 1)
    color.push(.0105 * shade, .0112 * shade, .0128 * shade)
    if (!i || j === around) continue
    const q = i * (around + 1) + j, p = q - around - 1
    index.push(p, p + 1, q, p + 1, q + 1, q)
  }
  return shape(position, normal, index, color, Uint16Array).setAttribute('tangent', new Float32BufferAttribute(tangent, 4))
}

// A plain printed label: a star, gilt lines and an empty title panel with ruled lines.
// U and V span the square around it, upright for someone in front of the case.
function labelMesh(ground, segments, light) {
  const position = [], normal = [], uv = [], color = [], index = [], y = TOP + .0002, around = light ? 16 : segments < 64 ? 32 : 64
  const [back, gold, pale, cream, ink] = [ground, 0xd9a441, 0xf4d489, 0xf0e4c4, 0x1c1a1f].map((c, i) => new Color(c).multiplyScalar(i ? 1 : .8).toArray())
  const point = (r, a, c) => {
    const x = r * Math.sin(a), z = r * Math.cos(a)
    position.push(x * LABEL, y, z * LABEL)
    normal.push(0, 1, 0)
    uv.push(.5 + x / 2, .5 - z / 2)
    color.push(...c)
  }
  // One coloured strip between two radii. Angles run from the front, in 64ths of a turn.
  function strip(inner, outer, colour, from = 0, to = 64, count = Math.max(1, (to - from) * around / 64)) {
    const radius = (r, j) => typeof r === 'number' ? r : r[j % r.length], flat = Array.isArray(colour[0])
    for (let j = 0; j < count; j++) {
      const first = position.length / 3, last = flat || j === 0
      for (const k of last ? [j, j + 1] : [j + 1]) for (const r of [inner, outer]) point(radius(r, k), TAU * (from + (to - from) * k / count) / 64, flat ? colour[j % 2] : colour)
      const a = last ? first : first - 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const star = [.46, .2]
  if (!light) strip(.05, .1, gold)
  strip(light ? .05 : .1, star, [pale, gold], 0, 64, 16)
  // The ground between the points, fine enough for its round outer edge.
  for (let i = 0; i < 16; i++) {
    const n = around / 16, a = star[i % 2], b = star[(i + 1) % 2], turn = TAU / 16
    const edge = Array.from({ length: n + 1 }, (_, k) => {
      const t = turn * k / n
      return a * b * Math.sin(turn) / (a * Math.sin(t) + b * Math.sin(turn - t))
    })
    strip(edge, light ? .54 : .52, back, 4 * i, 4 * i + 4, n)
  }
  if (!light) strip(.52, .54, gold)
  // Title panel in front, ground around the rest.
  const panel = light ? 12 : 11
  strip(.54, .86, back, panel, 64 - panel)
  const lines = light ? [[.54, .63], [.63, .67, 8], [.67, .86]] : [[.54, .62], [.62, .645, 7], [.645, .7], [.7, .735, 9], [.735, .79], [.79, .81, 5], [.81, .86]]
  for (const [a, b, half] of lines) {
    if (!half) { strip(a, b, cream, -panel, panel); continue }
    strip(a, b, cream, -panel, -half)
    strip(a, b, ink, -half, half)
    strip(a, b, cream, half, panel)
  }
  if (light) strip(.86, .955, back)
  else {
    strip(.86, .88, gold)
    strip(.88, .92, back)
    strip(.92, .955, ink)
  }
  strip(.955, 1, gold)
  return shape(position, normal, index, color).setAttribute('uv', new Float32BufferAttribute(uv, 2))
}

// Drop triangles without an area, which hard corners and closed middles leave behind.
function tidy(geometry) {
  const { position } = geometry.attributes, { array } = geometry.index, kept = [], [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  for (let i = 0; i < array.length; i += 3) {
    a.fromBufferAttribute(position, array[i])
    b.fromBufferAttribute(position, array[i + 1]).sub(a)
    c.fromBufferAttribute(position, array[i + 2]).sub(a)
    if (b.cross(c).length() > 1e-12) kept.push(array[i], array[i + 1], array[i + 2])
  }
  return geometry.setIndex(kept)
}

function plan(options) {
  for (const name of Object.keys(options)) if (!known.has(name)) throw RangeError('Unknown option: ' + name)
  const { bell = .208, flutes = 10, turn = -18, track = .35, lift = 0, segments = 96 } = options
  const sizes = { bell, flutes, turn, track, lift, segments }
  for (const [name, value] of Object.entries(sizes)) {
    const [low, high] = limits[name]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
  for (const [name, value] of Object.entries({ flutes, segments })) if (!Number.isInteger(value)) throw RangeError(`Expected a whole number for ${name}`)
  return sizes
}

// The heading of the arm that puts the needle at a distance from the spindle.
function heading(radius) {
  const far = Math.hypot(COLUMN.x, COLUMN.z)
  return Math.atan2(-COLUMN.x, -COLUMN.z) + Math.acos((far * far + REACH * REACH - radius * radius) / (2 * far * REACH))
}

// Metres, base centre on the origin, +Y up, horn toward +Z and crank on +X.
export function gramophone(options = {}) {
  const { bell, flutes, turn: yaw, track, lift, segments } = plan(options)
  const { wood = 'mahogany', horn = 'gilt', metal = 'brass', label = 'enamel', detail = 'full' } = options
  if (!['full', 'light'].includes(detail)) throw RangeError('Expected full or light detail')
  // The light one has the same parts, joints and sizes. Its outlines keep within a millimetre or two,
  // corners are shaded round instead of built, and what only shows close up is left out.
  const light = detail === 'light', simple = points => light ? thin(points, .064 / segments) : points, close = parts => light ? [] : parts
  const steps = light ? 0 : clamp(Math.round(segments / 24), 1, 6)
  const sides = n => light ? Math.max(n < 24 ? 4 : 6, 2 * Math.round(n * segments / 256)) : Math.max(n < 24 ? 6 : 12, 2 * Math.round(n * segments / 192))
  // Closed ends that sit inside another part.
  const buried = (points, both) => light ? points.slice(1, both ? -1 : undefined) : points
  const lathe = (points, n) => turn(outline(simple(points), steps), sides(n), (r, y, u) => [u, y]).deleteAttribute('uv')
  const mesh = (parent, name, parts, finish) => {
    const result = new Mesh(tidy(Array.isArray(parts) ? mergeGeometries(parts) : parts), finish)
    result.name = name
    parent.add(result)
    return result
  }
  const group = (parent, name, x, y, z) => {
    const result = new Group()
    result.name = name
    result.position.set(x, y, z)
    parent.add(result)
    return result
  }
  const root = new Group()
  root.name = 'Gramophone'
  const fittings = material(metal), gilding = material(horn, { vertexColors: true })
  const ebony = material('ink', { color: 0x221318, roughness: .34 })
  ebony.name = 'ebony'

  // Case: moulded base and top, four sides with a raised panel each, and a polished deck.
  const grained = Object.hasOwn(woods, wood) ? grain(wood) : null, cabinet = material(wood, { vertexColors: !!grained })
  const fineness = Math.min(1, segments / 96), step = light ? 1 : .0018 / fineness, along = light ? 1 : Math.max(3, Math.round(12 * fineness))
  const colour = (board, detail = step) => grained ? (a, c, k = 0) => grained(a, c, board + k, detail) : undefined
  // Extra rows on long straight stretches, so that the grain has points to live in.
  const dense = line => line.flatMap((p, i) => {
    const q = line[i + 1], n = q && grained ? Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step) : 1
    return Array.from({ length: n }, (_, k) => q ? p.map((x, j) => x + (q[j] - x) * k / n) : p)
  })
  const ring = (points, board, corner = .006) => {
    const plain = board === undefined, line = outline(plain || board === 8 ? points : simple(points), steps)
    return band(plain ? line : dense(line), HX, HZ, light ? -.01 : corner, plain ? 1 : along, steps + 1, plain ? undefined : colour(board))
  }
  const parts = [
    ring([[-.03, .0125], [0, .0125, .003], [0, .0225, .003], [-.0042, .0225, .0006], [-.0042, .0243, .0006], [-.0117, .0243, .0066], [-.0117, .0325]], 0),
    ring([[-.012, .03], [-.012, .101]], 4, .019),
    ring(light ? [[-.0115, .0985], [0, .1065], [0, DECK - .003], [-.003, DECK], [-.0275, DECK]]
      : [[-.0135, .0985], [-.0105, .0985, .001], [-.0055, .1055, .006], [0, .1065, .002], [0, DECK, .004], [-.0275, DECK, .0012], [-.0275, DECK - .002]], 8),
    flat(HX - .0265, HZ - .0265, DECK - .0004, colour(13))
  ]
  const beads = [ring([[-.001, .0151], [.0014, .0151, .0012], [.0014, .0179, .0012], [-.001, .0179]]), ring([[-.001, .1092], [.0014, .1092, .0012], [.0014, .112, .0012], [-.001, .112]])]
  function flat(hx, hz, y, colour) {
    const rows = colour ? Math.ceil(2 * hz / step) : 1, columns = colour ? along : 1
    return sheet(rows, columns, (i, j) => {
      const x = hx * (2 * j / columns - 1), z = hz * (1 - 2 * i / rows)
      return [[x, y, z], [0, 1, 0], colour?.(x, z)]
    })
  }
  for (let k = 0; k < 4; k++) {
    // Drawn lying down, then stood up against its side of the case.
    const long = k % 2 ? .087 : .115, tall = .0255, face = (k % 2 ? HX : HZ) - .0125
    const stand = g => g.rotateX(HALF).translate(0, .065, face).rotateY(k * HALF)
    const lifted = [[0, 0], [0, .0012, .0008], [-.0075, .0034, .003], [-.0095, .0034]], ground = colour(14 + k)
    parts.push(
      stand(band(dense(outline(simple(lifted), steps)), long, tall, light ? 0 : .0002, grained ? [Math.ceil(2 * tall / step), along] : 1, 1, grained && ((a, c, side) => side % 2 ? ground(a, c) : ground(c, a)))),
      stand(flat(long - .0095, tall - .0095, .0034, ground)))
    beads.push(stand(band(outline([[.0036, 0], [.0036, .003, .0018], [-.0006, .003, .0018], ...close([[-.0006, 0]])], steps), long, tall, light ? -.01 : .0002, 1, 1)))
  }
  mesh(root, 'Case', parts, cabinet)

  // Fixed metal: inlaid beads, corner columns, the axle's boss, the horn's column, an
  // escutcheon for the crank, a speed dial and a cup for used needles.
  // The bottom board shares the feet's dark stain.
  const feet = [flat(HX - .02, HZ - .02, -.013).rotateX(Math.PI)]
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    beads.push(lathe(buried([[0, .031], [.0125, .031, .001], [.0125, .036, .0015], [.0085, .0385, .001], [.0092, .042, .002], [.0092, .089, .002], [.0085, .0925, .001], [.0125, .095, .0015], [.0125, .1, .001], [0, .1]], true), 32).translate(x * .1525, 0, z * .1345))
    feet.push(lathe(buried([[0, 0], [.015, 0, .003], [.0215, .0065, .005], [.0165, .0135, .003], [0, .0135]], true), 24).translate(x * .14, 0, z * .122))
  }
  beads.push(
    lathe(buried([[0, .1145], [.021, .1145], [.021, .1185, .0012], [0, .1185]]), 32),
    lathe(buried([[0, .115], [.0275, .115], [.0275, .1205, .002], [.0212, .123, .002], [.0178, .129, .004], [.0178, .1475], [.0215, .1485, .001], [.0215, .1525, .0015], [.0178, .1535, .001], [.0178, .163], [.0225, .1645, .001], [.0225, .1675, .001], [.016, .1675], [.016, .21]]), 48).translate(COLUMN.x, 0, COLUMN.z),
    lathe(buried([[0, 0], [.0145, 0], [.0145, .002, .001], [.0085, .003, .001], [.0075, .0075, .001], [0, .0075]]), 32).rotateZ(-HALF).translate(HX - .0098, .066, 0),
    lathe(buried([[0, .115], [.017, .115], [.017, .1192, .0012], [.0065, .1202, .001], [.0058, .1262, .0012], [0, .1262]]), 32).translate(-.136, 0, .1165),
    ...close([rod([[-.136, .1245, .1165], [-.1295, .1245, .1235], [-.125, .1245, .1283]], t => .0014 * Math.sqrt(1 - Math.max(0, 5 * t - 4) ** 2), 8, sides(8))]),
    lathe(buried([[0, .115], [.019, .115], [.019, .1205, .0012], [.0165, .1205, .001], [.0125, .1172, .003], [0, .1172]]), 32).translate(-.136, 0, -.1165))
  mesh(root, 'Fittings', beads, fittings)
  mesh(root, 'Feet', feet, ebony)

  // Everything on the platter turns about the spindle. Uneven groups of marks on its
  // edge show from across a room that it moves.
  const platter = group(root, 'Platter', 0, 0, 0), round = 112, marks = [0, 2, 13, 30, 31, 33]
  mesh(platter, 'Plate', [
    light ? turn(outline([[.137, .1192], [.1398, .1215], [.1398, .1345]], 0), sides(round), (r, y, u) => [u, y]).deleteAttribute('uv') : lathe([[0, .1192], [.139, .1192, .002], [.141, .1222, .0008], [.141, .1238], [.1398, .1238], [.1398, .1322], [.141, .1322], [.141, .1342, .0008], [.137, .1345], [0, .1345]], round),
    lathe([[0, .134], [.0036, .134], [.0036, .148, .0022], [0, .149]], 14),
    ...marks.map(i => {
      const n = light ? 1 : Math.max(2, Math.round(segments / 24)), line = light ? [[.1408, .1243, 1, 0], [.1408, .1317, 1, 0]] : outline([[.139, .1243], [.1408, .1243, .0004], [.1408, .1317, .0004], [.139, .1317]], 1)
      return sheet(line.length - 1, n, (row, j) => {
        const a = -TAU * (i + .08 + .84 * j / n) / 48, [r, y, u, v] = line[row], c = Math.cos(a), s = Math.sin(a)
        return [[r * c, y, r * s], [u * c, v, u * s]]
      })
    })
  ], fittings)
  mesh(platter, 'Timing-band', sheet(1, sides(round), (i, j) => {
    const a = -TAU * (j % sides(round)) / sides(round), c = Math.cos(a), s = Math.sin(a)
    return [[.1401 * c, .1236 + .0088 * i, .1401 * s], [c, 0, s]]
  }), ebony)
  mesh(platter, 'Felt', lathe([...close([[.0036, .1343]]), [.138, .1343], [.138, .1354, .0006], [.0036, .1354]], round), material('velvet'))
  mesh(platter, 'Record', recordMesh(sides(round), steps), new MeshPhysicalMaterial({
    name: 'shellac', color: 0xffffff, vertexColors: true, roughness: .34, specularIntensity: .55, anisotropy: .8
  }))
  const print = material(label, { vertexColors: true, color: 0xffffff, metalness: 0, roughness: .6 })
  print.name = 'Label ' + label
  const paper = mesh(platter, 'Label', labelMesh(finishes[label].color, segments, light), print)

  // Column, sleeve, knuckle, tube, sound box and needle.
  const arm = group(root, 'Tone-arm', COLUMN.x, ARM, COLUMN.z), head = group(arm, 'Arm-lift', 0, 0, KNUCKLE)
  const cheek = x => lathe([[0, -.0016], [.0095, -.0016, .0008], [.0095, .0016, .0008], [0, .0016]], 24).rotateZ(HALF).translate(x, 0, KNUCKLE)
  const plate = x => box(.0032, .0135, .024, .0008, steps).translate(x, 0, .027)
  mesh(arm, 'Sleeve', [
    lathe([[.0165, -.0198], [.0245, -.0198, .0015], [.0245, -.0145, .0015], [.0222, -.0135, .001], [.0222, .0135, .001], [.0245, .0145, .0015], [.0245, .0198, .0015], [.0165, .0198]], 40),
    ...close([-.0135, .0135].map(cheek)), plate(-.0135), plate(.0135),
    lathe([[0, -.0172], [.0036, -.0172, .001], [.0036, .0172, .001], [0, .0172]], 14).rotateZ(HALF).translate(0, 0, KNUCKLE)
  ], fittings)
  const lean = Math.PI / 3, tip = [0, TOP - ARM, REACH - KNUCKLE], away = .042, cy = tip[1] + away * Math.sin(lean), cz = tip[2] - away * Math.cos(lean)
  const hook = n => Array.from({ length: n }, (_, i) => -.35 + (HALF + .35) * i / (n - 1))
  const down = (x, y) => [x, cy - y * Math.sin(lean), cz + y * Math.cos(lean)]
  const across = g => g.rotateZ(HALF).translate(0, cy, cz)
  mesh(head, 'Arm', [
    lathe([[0, -.0112], [.0112, -.0112, .0111], [.0112, .0112, .0111], [0, .0112]], 24).rotateX(HALF),
    // The tube swings wide of the needle and turns back into the box from behind.
    rod([[0, 0, .008], [.004, -.0004, .028], [.0135, -.003, .05], ...hook(5).map(a => [.0125 + .0165 * Math.cos(a), cy + .0035 * (1 - Math.sin(a)), cz - .0165 + .0165 * Math.sin(a)]), [.006, cy, cz]], t => .0098 - .0028 * smooth(0, .75, t), light ? 8 : Math.max(12, Math.round(segments * .4)), sides(20)),
    across(lathe([[0, -.0135], [.0105, -.0135, .001], [.0115, -.0075, .001], [.0235, -.007, .0015], [.026, -.0045, .0015], [.026, .0055, .002], [.0205, .007, .0015], [.0196, .0045, .0005], [0, .0045]], 64)),
    // A chuck with its thumbscrew, and the bar that carries the vibration to the middle.
    lathe([[0, 0], [.0036, 0, .0006], [.0036, .012, .0006], [.0024, .0135, .0006], [0, .0135]], 14).rotateX(Math.PI - (HALF - lean)).translate(...down(0, .0225)),
    ...close([
      rod([down(-.001, .029), down(-.009, .029)], .0015, 1, sides(8)),
      lathe([[0, 0], [.0034, 0, .0006], [.0034, .003, .0006], [0, .003]], 14).rotateZ(HALF).translate(...down(-.0085, .029)),
      rod([down(-.0015, .0285), down(-.0062, .0278), down(-.0084, .0245), down(-.0084, .02), down(-.0074, .01), down(-.0062, 0)], .0011, 10, sides(8)),
      lathe([[0, 0], [.0025, 0, .0005], [.0025, .0016, .0005], [0, .0016]], 12).rotateZ(HALF).translate(-.0052, cy, cz)
    ])
  ], fittings)
  mesh(head, 'Diaphragm', across(lathe([[.0198, .0047], [.0062, .0047, .001], [.0055, .0053, .001], [0, .0053]], 32)), Object.assign(material('porcelain', { color: 0xc4bba9, roughness: .2 }), { name: 'mica' }))
  mesh(head, 'Needle', rod([down(0, .034), down(0, .0385), down(0, away)], t => .0009 * (1 - .92 * smooth(.55, 1, t)), light ? 2 : 6, sides(8)), material('steel'))

  // Winding crank. Its grip clears the table all the way round.
  const crank = group(root, 'Crank', HX - .002, .066, 0), bend = .009, reach = .052, out = .026
  mesh(crank, 'Handle', [
    rod([[-.006, 0, 0], [out - bend, 0, 0], [out - .0026, -.0026, 0], [out, -bend, 0], [out, -reach + bend, 0], [out + .0026, -reach + .0026, 0], [out + bend, -reach, 0], [out + .019, -reach, 0]], .0042, light ? 9 : Math.max(14, Math.round(segments * .45)), sides(16)),
    lathe([[0, 0], [.0072, 0, .001], [.0072, .0085, .001], [0, .0085]], 20).rotateZ(-HALF).translate(.004, 0, 0),
    ...close([
      lathe([[0, 0], [.0074, 0, .0008], [.0074, .0022, .0008], [0, .0022]], 20).rotateZ(-HALF).translate(out + .0105, -reach, 0),
      lathe([[0, 0], [.0052, 0, .0006], [.0044, .003, .0015], [0, .0034]], 16).rotateZ(-HALF).translate(out + .0532, -reach, 0)
    ])
  ], fittings)
  mesh(crank, 'Grip', lathe([[0, .0122], [.0062, .0122, .001], [.0072, .0165, .004], [.0092, .034, .02], [.0075, .0535, .003], [0, .0535]], 32).rotateZ(-HALF).translate(out, -reach, 0), ebony)
  crank.rotation.x = -.9

  // The horn turns in its socket on top of the column.
  const trumpet = group(root, 'Horn', COLUMN.x, JOINT, COLUMN.z), bends = light ? Math.max(9, Math.round(segments * .25)) : Math.max(14, Math.round(segments * .5)), tube = sides(40)
  const neck = sheet(bends, tube, (i, j) => {
    const s = -path.length + (path.length + .003) * i / bends, [z, y, a] = path.at(s), t = -TAU * (j % tube) / tube, r = THROAT - .0045 * smooth(-.02, -path.length, s)
    return [[r * Math.sin(t), y + r * Math.cos(t) * Math.cos(a), z - r * Math.cos(t) * Math.sin(a)], [Math.sin(t), Math.cos(t) * Math.cos(a), -Math.cos(t) * Math.sin(a)]]
  })
  // A collar's front slopes back and stays outside the sheet it holds, also between its
  // corners. Then it never shows through, even where a camera's depth is coarse.
  const collar = (s, r) => {
    const [z, y, a] = path.at(s)
    return lathe([[r - .0004, -.0055], [r + .002, -.0055, .0015], [r + .0045, -.001, .001], [r + .0045, .001, .001], [r + .002, .0055, .0015], [(r + .0001) / Math.cos(Math.PI / tube), -.001]], 40).rotateX(HALF - a).translate(0, y, z)
  }
  mesh(trumpet, 'Neck', [neck, lathe([[.012, -.0032], [.0225, -.0032, .0012], [.0225, .0015, .0012], [.0192, .0028, .001], [.0192, .009, .002], [.016, .0095]], 40), collar(-path.length + .062, .0182), collar(.0045, THROAT)], fittings)
  mesh(trumpet, 'Bell', bellMesh(bell, flutes, segments, light), gilding)
  trumpet.rotation.y = yaw * Math.PI / 180

  const start = heading(RUN_IN), end = heading(RUN_OUT)
  Object.assign(arm.userData, { start, end })
  head.userData.raised = RAISED
  // Track 0 is the run-in groove and 1 the last. Lift 0 rests the needle in it.
  function pose(track, lift = 0) {
    for (const [name, value] of Object.entries({ track, lift })) if (!Number.isFinite(value) || value < 0 || value > 1) throw RangeError(`Expected ${name} from 0 to 1`)
    arm.rotation.y = heading(RUN_IN + (RUN_OUT - RUN_IN) * track)
    head.rotation.x = RAISED * lift
  }
  pose(track, lift)
  // An app's own round label. Null brings the printed one back.
  const { name } = print
  function setLabel(map) {
    print.map = map
    print.vertexColors = !map
    print.name = map ? 'Label' : name
    print.needsUpdate = true
  }
  return { root, platter, arm, head, crank, horn: trumpet, label: paper, pose, setLabel }
}
