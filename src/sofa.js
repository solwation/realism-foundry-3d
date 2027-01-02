import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { finish, part } from './loft-parts.js'
import { textile, textileTangents } from './finishes.ts'

// Lunden's living room sofa and armchair. One seat without a chaise is the armchair.
const SEAT = .44, LEG = .15, ARM = .12, ARM_TOP = .64, BASE = SEAT - .14
const BACK = .28 // from the rear edge to the front of the back cushion
const WELT = .0032
const FRAME = .016 // the round of an upholstered edge with a seam along it

export const sofaFabrics = {
  sage: 0xa7b39a, sand: 0xc9bca8, white: 0xf1efea, cream: 0xebe2cf, greige: 0xb3aa9c, taupe: 0x8a7d71,
  lightGrey: 0xc6c6c2, grey: 0x8d8d8a, blueGrey: 0x788c9a, olive: 0x66705a, wine: 0x5b1e2b, charcoal: 0x4a4b4e, black: 0x262626,
}
export const sofaLegs = { oak: 0xc9a67a, walnut: 0x5f3f2a, black: 0x1f1e1d }

// Clockwise from above. Every corner keeps its own points, however long the sides are.
function contour(w, d, radius, steps) {
  const r = Math.min(radius, w / 2 - .001, d / 2 - .001), x = w / 2 - r, z = d / 2 - r, points = []
  const corners = [[x, z], [x, -z], [-x, -z], [-x, z]]
  const at = ([cx, cz], a) => [cx + r * Math.cos(a), cz + r * Math.sin(a)]
  for (const [k, corner] of corners.entries()) {
    const start = (1 - k) * Math.PI / 2, end = at(corner, start - Math.PI / 2), next = at(corners[(k + 1) % 4], start - Math.PI / 2)
    for (let i = 0; i < steps; i++) points.push(at(corner, start - i / steps * Math.PI / 2))
    for (let i = 0; i < steps; i++) points.push(end.map((v, n) => v + (next[n] - v) * i / steps))
  }
  return points
}

// Lay the weave as the cloth lies: flat over the top and folded down every side, in metres. A projection through
// the whole sofa draws it out into ribs on the arms.
function laid(geometry, top) {
  const { position, normal } = geometry.attributes, cloth = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i), flat = Math.hypot(normal.getX(i), normal.getZ(i))
    const down = normal.getY(i) < -.35 || flat < .05 ? 0 : (top - position.getY(i)) * Math.min(1, 1.5 * flat) / flat
    cloth.set([x + normal.getX(i) * down, z + normal.getZ(i) * down], 2 * i)
  }
  return geometry.setAttribute('cloth', new T.BufferAttribute(cloth, 2))
}

// Lay a thread repeat along the seam. The rest of the upholstery samples the
// white margin. The shared textile finish carries its weave on the second UV set.
function stitches() {
  const pixels = new Uint8Array(16 * 16 * 4).fill(255)
  for (let y = 2; y < 14; y++) for (let x = 0; x < 16; x++) {
    const shade = y === 7 || y === 8 ? (x < 3 ? 82 : 255) : y === 6 || y === 9 ? 159 : 211
    pixels.set([shade, shade, shade, 255], 4 * (16 * y + x))
  }
  return Object.assign(new T.DataTexture(pixels, 16, 16), {
    wrapS: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true, needsUpdate: true,
  })
}

// Sample the actual cut, including every corner. Equal steps along the total
// length miss the corners on a long chaise and run the piping through the foam.
function seamLoop(points, { low, piped, thread }, closed = true) {
  const n = points.length, sides = low ? 3 : 4, last = closed ? n : n - 1
  const position = [], normal = [], uv = [], index = [], run = [0]
  for (let i = 0; i < last; i++) run.push(run[i] + points[i].distanceTo(points[(i + 1) % n]))
  const count = Math.round(run[last] / .004)
  const radius = piped ? WELT : .001
  for (let i = 0; i <= last; i++) {
    const p = points[i % n], along = new T.Vector3()
    if (closed || i) along.add(p.clone().sub(points[(i + n - 1) % n]).normalize())
    if (closed || i < last) along.add(points[(i + 1) % n].clone().sub(p).normalize())
    along.normalize()
    const out = new T.Vector3(-along.z, 0, along.x)
    const up = new T.Vector3().crossVectors(out, along).normalize()
    for (let j = 0; j <= sides; j++) {
      const angle = (j / sides - .5) * 2 * Math.PI
      const dir = out.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle))
      position.push(...p.clone().addScaledVector(dir, radius))
      normal.push(...dir)
      uv.push(run[i] * (thread ? count : 1) / run[last], j / sides)
      const a = i * (sides + 1) + j
      if (i && j) index.push(a - sides - 2, a - 1, a, a - sides - 2, a, a - sides - 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  return laid(geo, 0)
}

// A soft centre surrounded by firmer filling, pinched at the four sewn corners.
function cushion(w, h, d, { crown, radius, bulge = 0 }, style) {
  const { low, thread } = style
  const rim = contour(w, d, radius, low ? 3 : 4), n = rim.length
  const position = [], uv = [], index = [], loops = []
  const point = (x, y, z) => { position.push(x, y, z); uv.push(x / w + .5, z / d + .5); return position.length / 3 - 1 }
  const top = h / 2 - .02, bottom = .005 - h / 2
  const dent = bulge ? .011 : .017
  const middle = point(0, h / 2 + crown - dent, 0)
  const cut = rim.map(([x, z], i) => {
    const u = 2 * x / w, v = 2 * z / d
    const pinch = low ? 0 : [0, .35, 1, .2, 0, 0, 0, 0][i % 8]
    const pull = .005 * pinch + .006 * (1 - u * u) * v * v
    return { x, z, u, v, pinch, pull }
  })
  for (const f of low ? [.55, .93, 1] : [.28, .55, .78, .9, .965, .99, 1]) {
    const round = .02 * Math.sqrt(1 - f ** 8)
    loops.push(cut.map(({ x, z, u, v, pinch, pull }) => {
      const dome = crown * (1 - (u * f) ** 2) * (1 - (v * f) ** 2)
      const crease = .004 * pinch * Math.exp(-(((f - .92) / .055) ** 2))
      const give = dent * Math.exp(-5 * f * f * (u * u + v * v))
      return point(x * f, top + round + dome - give - pull * f ** 9 - crease, z * f)
    }))
  }
  const upper = loops.at(-1)
  // Limit side expansion in metres so even a bench-width cushion meets its
  // neighbour without crossing it. Turn under before closing the bottom fan.
  for (const f of low ? [.5, 1] : [.16, .5, .82, 1]) {
    const arch = Math.sin(f * Math.PI)
    loops.push(cut.map(({ x, z, u, v, pull, pinch }) => point(
      x + u * arch * (.005 - .004 * pinch),
      (top - pull) * (1 - f) + bottom * f,
      z + v * arch * ((z > 0 ? bulge || .006 : .004) - .004 * pinch))))
  }
  const lower = loops.at(-1)
  loops.push(cut.map(({ x, z, u, v }) => point(x - .012 * u, -h / 2, z - .012 * v)))
  const under = point(0, -h / 2, 0), last = loops.at(-1)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    index.push(middle, loops[0][i], loops[0][j], under, last[j], last[i])
    for (let k = 1; k < loops.length; k++) {
      const [a, b, c, e] = [loops[k - 1][i], loops[k - 1][j], loops[k][i], loops[k][j]]
      index.push(a, c, b, b, c, e)
    }
  }
  const shell = new T.BufferGeometry()
  shell.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  shell.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (thread) shell.attributes.uv.array.fill(0)
  shell.setIndex(index)
  shell.computeVertexNormals()
  laid(shell, h / 2)
  const edges = low ? [upper] : [upper, lower]
  return mergeGeometries([shell, ...edges.map(loop =>
    seamLoop(loop.map(i => new T.Vector3().fromBufferAttribute(shell.attributes.position, i)), style))])
}

function block(x0, x1, y0, y1, z0, z1, radius, { low, thread }) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0
  const box = new RoundedBoxGeometry(w, h, d, low ? 1 : 3, Math.min(radius, w / 2, h / 2, d / 2))
  if (thread) box.attributes.uv.array.fill(0)
  // Each face has its own piece of cloth.
  const { position, normal } = box.attributes, cloth = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    const k = i - i % 3, [a, b, c] = ['X', 'Y', 'Z'].map(n => Math.abs(normal['get' + n](k) + normal['get' + n](k + 1) + normal['get' + n](k + 2)))
    cloth.set(a > b && a > c ? [position.getZ(i), position.getY(i)] : b > c ? [position.getX(i), position.getZ(i)] : [position.getX(i), position.getY(i)], 2 * i)
  }
  box.setAttribute('cloth', new T.BufferAttribute(cloth, 2))
  return mergeVertices(box).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), bell = (v, width) => Math.exp(-((v / width) ** 2))

// Padding under cloth: a box with its upper edges and standing corners rounded. `xs` and `zs` are the places that need
// points of their own, `sink` says how far the cloth is pulled down at x and z, and `swell` how far the sides stand out.
function padded({ w, h, d, r, xs = [], zs = [], sink = () => 0, swell = [0, 0], tuck = .01 }, { low, thread }) {
  const turn = (low ? [0, 45] : r <= FRAME ? [0, 22.5, 45] : [0, 15, 30, 45]).map(a => Math.tan(a * Math.PI / 180) * r)
  const axis = (half, inner) => {
    const end = half - r, own = [...new Set(inner)].filter(v => Math.abs(v) < end - .003).sort((a, b) => a - b)
    return [...turn.map(v => -end - v).reverse(), ...own, ...turn.map(v => end + v)]
  }
  const X = axis(w / 2, xs), Z = axis(d / 2, zs), top = h / 2, position = [], index = []
  const point = (x, y, z, pull = 1, arch = 0, draw = 0) => {
    const inner = new T.Vector3(clamp(x, r - w / 2, w / 2 - r), Math.min(y, top - r), clamp(z, r - d / 2, d / 2 - r)), p = new T.Vector3(x, y, z).sub(inner)
    if (p.lengthSq() > 0) p.setLength(r)
    p.add(inner)
    const u = 2 * p.x / w, v = 2 * p.z / d
    position.push(p.x + u * (arch * swell[0] - draw), p.y - pull * sink(p.x, p.z), p.z + v * (arch * swell[1] - draw))
    return position.length / 3 - 1
  }
  const grid = Z.map(z => X.map(x => point(x, top, z)))
  for (let k = 1; k < Z.length; k++) for (let i = 1; i < X.length; i++) {
    const [a, b, c, e] = [grid[k - 1][i - 1], grid[k - 1][i], grid[k][i - 1], grid[k][i]]
    index.push(a, c, b, b, c, e)
  }
  // Round the edge, down the sides and in under. The pull of the seams fades on the way.
  const rim = [...X.map(x => [x, Z[0]]), ...Z.slice(1).map(z => [X.at(-1), z]), ...X.slice(0, -1).reverse().map(x => [x, Z.at(-1)]), ...Z.slice(1, -1).reverse().map(z => [X[0], z])]
  const at = ([x, z]) => grid[Z.indexOf(z)][X.indexOf(x)]
  const drops = [...turn.slice(0, -1).reverse().map(v => r - v), ...(swell[1] ? [.5] : []).map(f => r + (h - r) * f), h]
  const loops = [rim.map(at), ...drops.map(drop => rim.map(([x, z]) => point(x, top - drop, z, Math.max(0, 1 - drop / (r * 2)), Math.sin(Math.PI * Math.min(1, drop / h)))))]
  loops.push(rim.map(([x, z]) => point(x, -top, z, 0, 0, tuck)))
  const n = rim.length, under = point(0, -top, 0, 0)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    for (let k = 1; k < loops.length; k++) {
      const [a, b, c, e] = [loops[k - 1][i], loops[k - 1][j], loops[k][i], loops[k][j]]
      index.push(a, b, c, b, e, c)
    }
    index.push(loops.at(-1)[i], loops.at(-1)[j], under)
  }
  const shell = new T.BufferGeometry()
  shell.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  shell.setAttribute('uv', new T.Float32BufferAttribute(thread ? new Float32Array(position.length / 3 * 2) : position.flatMap((v, i) => i % 3 === 1 ? [] : [v / (i % 3 ? d : w) + .5]), 2))
  shell.setIndex(index)
  shell.computeVertexNormals()
  laid(shell, h / 2)
  const spot = (x, z) => new T.Vector3().fromBufferAttribute(shell.attributes.position, grid[Z.indexOf(z)][X.indexOf(x)])
  return { shell, edge: loops[0].map(i => new T.Vector3().fromBufferAttribute(shell.attributes.position, i)).reverse(), across: z => { const k = Z.reduce((a, b) => Math.abs(b - z) < Math.abs(a - z) ? b : a); return X.map(x => spot(x, k)) } }
}

// A cushion sewn in squares: thin seams across it, softer creases along, and a pull where they meet.
function tufted(w, h, d, { crown, radius, rows, bulge = 0, edged = false }, style) {
  const { low } = style, cells = Math.max(2, Math.round(w / .205)), columns = Array.from({ length: cells - 1 }, (_, i) => w * ((i + 1) / cells - .5))
  const around = (lines, steps) => lines.flatMap(v => steps.flatMap(s => s ? [v - s, v + s] : [v]))
  const middle = (lines, half) => [-half, ...lines, half].slice(1).map((v, i) => (v + [-half, ...lines][i]) / 2)
  const sorted = [...rows].sort((a, b) => a - b)
  const xs = [...around(columns, low ? [0, .03] : [0, .012, .03]), ...middle(columns, w / 2)], zs = [...around(sorted, low ? [0, .02] : [0, .005, .022]), ...middle(sorted, d / 2)]
  const sink = (x, z) => {
    const u = 2 * x / w, v = 2 * z / d, near = Math.max(...columns.map(c => bell(x - c, .024)), 0)
    const seam = Math.max(...rows.map(r => .0045 * bell(z - r, .005) + (.004 + .006 * near) * bell(z - r, .026)))
    // The creases along run out before the front and back edges.
    const fade = clamp((d / 2 - Math.abs(z)) / .11, 0, 1)
    const crease = Math.max(...columns.map(c => .003 * bell(x - c, .008) + .005 * bell(x - c, .03))) * fade * fade * (3 - 2 * fade)
    return Math.max(seam, crease) + .35 * Math.min(seam, crease) - crown * (1 - u * u) * (1 - v * v)
  }
  const { shell, edge, across } = padded({ w, h, d, r: radius, xs, zs, sink, swell: [.003, bulge || .006] }, style)
  const thin = { ...style, piped: false }
  return mergeGeometries([shell, ...rows.map(z => seamLoop(across(z), thin, false)), ...(edged ? [seamLoop(edge, style)] : [])])
}

// A square arm with a flat top, upholstered in one piece over the top with a side panel sewn on along both edges.
function arm(x0, x1, z0, z1, style) {
  const w = x1 - x0, h = ARM_TOP - LEG, d = z1 - z0, cut = FRAME * (1 - Math.SQRT1_2), quarter = d / 4
  const crown = (x, z) => -.003 * (1 - (2 * x / w) ** 2) * (1 - (2 * z / d) ** 8)
  const { shell } = padded({ w, h, d, r: FRAME, xs: [0], zs: style.low ? [0] : [-1.7 * quarter, -quarter, 0, quarter, 1.7 * quarter], sink: crown }, style)
  // Turn a loop that lies in X and Z up on its side: along the arm, over the top and down the front.
  const side = new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0))
  const loop = contour(d - 2 * cut, h - 2 * cut, FRAME, 2).map(([x, z]) => new T.Vector3(x, 0, z))
  const seams = [-1, 1].map(s => seamLoop(loop, style).applyMatrix4(side).translate(s * (w / 2 - cut), 0, 0))
  return mergeGeometries([shell, ...seams]).translate((x0 + x1) / 2, (ARM_TOP + LEG) / 2, (z0 + z1) / 2)
}

// One upholstered section from x0 to x1. A short arm, on a chaise, leaves the seat its full width beyond it.
function section({ x0, x1, back, front, armFrontZ, seats, left, right, cushions }, style) {
  const { low } = style
  // The arms run down to the legs, and the frame and the back stand between them.
  const inner = [x0 + (right ? ARM : 0), x1 - (left ? ARM : 0)], short = armFrontZ < front
  const cloth = [
    block(...inner, LEG, BASE, back + .004, short ? armFrontZ + .03 : front - .004, .012, style),
    block(...inner, BASE - .02, ARM_TOP - .004, back + .002, back + .14, .016, style),
  ]
  // In front of a short arm the frame is as wide as the chaise.
  if (short) cloth.push(block(x0, x1, LEG, BASE, armFrontZ, front - .004, .012, style))
  const a = x0 + (right && !short ? ARM : 0), b = x1 - (left && !short ? ARM : 0)
  const width = (b - a) / seats, length = front - back - BACK + .08
  const sewn = cushions === 'tufted', free = length - .08, rows = Math.max(2, Math.round(free / .2))
  const seat = sewn ? tufted(width - .01, .15, length, { crown: .016, radius: .036, rows: Array.from({ length: rows - 1 }, (_, i) => length / 2 - free * (i + 1) / rows), bulge: .008 }, style) : cushion(width - .01, .15, length, { crown: .014, radius: .045, bulge: short ? .012 : .008 }, style)
  const rest = (sewn ? tufted(width - .01, .19, .42, { crown: .014, radius: .034, rows: [-.07, .07], edged: true }, style) : cushion(width - .01, .19, .42, { crown: .016, radius: .05 }, style)).rotateX(Math.PI / 2 - .16)
  for (let i = 0; i < seats; i++) {
    const x = a + width * (i + .5)
    cloth.push(seat.clone().translate(x, BASE + .061, front - length / 2 + .01))
    cloth.push(rest.clone().translate(x, SEAT + .19, back + .235))
  }
  for (const x of [right && x0 + ARM / 2, left && x1 - ARM / 2]) if (x !== false) {
    cloth.push(arm(x - ARM / 2, x + ARM / 2, back, armFrontZ, style))
  }
  const legs = []
  for (const x of [x0 + .06, x1 - .06]) for (const z of [back + .06, front - .06]) {
    legs.push(new T.CylinderGeometry(.022, .016, LEG, low ? 8 : 12).translate(x, LEG / 2, z))
  }
  // The back and the arms are walls. The seat can be stood on.
  const sitting = back + BACK, footprint = [{ x0, x1, z0: back, z1: sitting, solid: true }]
  if (right) footprint.push({ x0, x1: x0 + ARM, z0: sitting, z1: armFrontZ, solid: true })
  if (left) footprint.push({ x0: x1 - ARM, x1, z0: sitting, z1: armFrontZ, solid: true })
  footprint.push({ x0: x0 + (right ? ARM : 0), x1: x1 - (left ? ARM : 0), z0: sitting, z1: armFrontZ })
  if (short) footprint.push({ x0, x1, z0: armFrontZ, z1: front })
  return { cloth, legs, footprint }
}

const range = (value, min, max, name) => {
  if (!Number.isFinite(value) || value < min - 1e-9 || value > max + 1e-9) throw RangeError('Check ' + name)
}
const choose = (list, key, name) => {
  if (!Object.hasOwn(list, key)) throw RangeError('Check ' + name)
  return list[key]
}

// Seats that fit between the arms, about 0.9 m each, when none are asked for.
export function sofaSeats({ width = 2.82, chaise = 'right', chaiseWidth = .9, seats = 'auto' } = {}) {
  const inner = chaise === 'none' ? width - 2 * ARM : width - chaiseWidth - ARM
  return { inner, seats: seats === 'auto' ? Math.max(1, Math.min(4, Math.round(inner / .9))) : seats }
}

/** The sitter faces +Z and has the left arm at +X. `host` can bring its own cloth and wood. */
export function sofa({
  width = 2.82, depth = .89, seats = 'auto', chaise = 'right', chaiseWidth = .9, chaiseDepth = 1.58,
  fabric = 'sage', legs = 'oak', seam = 'piped', cushion: cushions = 'plain', detail = 'high'
} = {}, host = {}) {
  range(width, .7, 3.6, 'width')
  range(depth, .75, 1.1, 'depth')
  range(chaiseWidth, .7, 1.1, 'chaiseWidth')
  range(chaiseDepth, 1.2, 1.9, 'chaiseDepth')
  if (!['left', 'right', 'none'].includes(chaise)) throw RangeError('Check chaise')
  if (!['high', 'low'].includes(detail)) throw RangeError('Check detail')
  if (!['auto', 1, 2, 3, 4].includes(seats)) throw RangeError('Check seats')
  if (!['piped', 'stitched'].includes(seam)) throw RangeError('Check seam')
  if (!['plain', 'tufted'].includes(cushions)) throw RangeError('Check cushion')
  const size = sofaSeats({ width, chaise, chaiseWidth, seats })
  if (!(size.inner / size.seats > .44)) throw RangeError('Check width per seat')
  const color = choose(sofaFabrics, fabric, 'fabric'), wood = choose(sofaLegs, legs, 'legs')

  const low = detail === 'low', back = -depth / 2, front = depth / 2
  const main = { x0: -width / 2, x1: width / 2, back, front, armFrontZ: front, seats: size.seats, left: true, right: true }
  const parts = [main]
  if (chaise !== 'none') {
    const right = chaise === 'right', edge = right ? main.x0 + chaiseWidth : main.x1 - chaiseWidth
    parts.push({ x0: right ? main.x0 : edge, x1: right ? edge : main.x1, back, front: back + chaiseDepth, armFrontZ: front, seats: 1, left: !right, right })
    main[right ? 'x0' : 'x1'] = edge
    main[chaise] = false
  }
  const style = { low, piped: seam === 'piped', thread: !low && !host.cloth }
  const built = parts.map(p => section({ ...p, cushions }, style))

  const root = new T.Group()
  root.name = 'Sofa'
  const shape = mergeGeometries(built.flatMap(b => b.cloth)), weave = shape.attributes.cloth
  shape.deleteAttribute('cloth')
  const cover = part(root, 'Upholstery', shape, host.cloth ?? finish('Fabric', color, .95))
  if (style.thread) {
    cover.material.map = stitches()
    textile(cover, 'plain', .38)
    cover.geometry.setAttribute('uv1', new T.BufferAttribute(weave.array.map(v => v * .38 / .012), 2))
    textileTangents(cover.geometry, 1)
  }
  part(root, 'Legs', mergeGeometries(built.flatMap(b => b.legs)), host.wood ?? finish('Legs', wood, .55))

  // Where people sit, things can lie and nobody can walk. Metres in the sofa's own space.
  const places = parts.flatMap((p, i) => {
    const a = p.x0 + (p.right && !i ? ARM : 0), b = p.x1 - (p.left && !i ? ARM : 0), step = (b - a) / p.seats
    return Array.from({ length: p.seats }, (_, n) => {
      const x = i ? (p.x0 + p.x1) / 2 : a + step * (n + .5)
      return { seat: [x, SEAT, back + .365], ...(i ? { legsUp: true } : { feet: [[x - .1, 0, front + .12], [x + .1, 0, front + .12]] }) }
    })
  })
  const surfaces = parts.map(p => ({ x0: p.x0 + (p.right ? ARM : .06), x1: p.x1 - (p.left ? ARM : .06), z0: back + BACK, z1: p.front - .06, y: SEAT }))
  Object.assign(root.userData, { seats: places, surfaces, footprint: built.flatMap(b => b.footprint) })
  return { root, seats: places }
}
