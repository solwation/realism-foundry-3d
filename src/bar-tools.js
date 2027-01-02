import {
  Box3, Color, CylinderGeometry, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshStandardMaterial, RepeatWrapping, ShapeUtils, SRGBColorSpace, Vector2, Vector3
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TEETH, bar, cutPlate, gearOutline, mesher, rackLine, rounded, turnedMetal, wire } from './metalwork.js'
import { material, steelUV } from './materials.js'

function group(name, parent) {
  const part = new Group()
  part.name = name
  parent?.add(part)
  return part
}

function add(root, name, geometry, finish) {
  const mesh = new Mesh(geometry, finish)
  mesh.name = name
  root.add(mesh)
  return mesh
}

function compact(detail) {
  if (!['low', 'high'].includes(detail)) throw RangeError('Check detail')
  return detail === 'low'
}

function metal(finish, low = true) {
  if (!['steel', 'brass'].includes(finish)) throw RangeError('Check finish')
  return material(finish, finish === 'steel' && !low ? { resolution: 128 } : {})
}

const TAU = 2 * Math.PI

// The dome of the pressed sheet. Beyond `flat` it is level, where it rests on the glass.
const SHEET = { thick: .0013, crown: .0015, flat: .0312, disc: .0358, reach: .0445 }
const crown = r => r < SHEET.flat ? SHEET.crown * (1 - (r / SHEET.flat) ** 2) ** 2 : 0
const crownSlope = r => r < SHEET.flat ? -4 * SHEET.crown * r / SHEET.flat ** 2 * (1 - (r / SHEET.flat) ** 2) : 0

// The disc with two wide ears, two by the opening for the spoon, and the one that the grip is fixed to.
function sheetOutline(low) {
  const { disc, reach } = SHEET, line = []
  const at = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
  function ear(angle, half, out, soft) {
    const root = Math.sqrt(disc ** 2 - half ** 2)
    line.push([...at(root, -half, angle), .0012], [...at(out, -half, angle), soft], [...at(out, half, angle), soft], [...at(root, half, angle), .0012])
  }
  // Corners round an arc that touch it, so their fillets are the arc.
  function rim(from, to) {
    const parts = low ? 1 : 2, half = (to - from) / parts / 2
    for (let i = 0; i < parts; i++) line.push([...at(disc / Math.cos(half), 0, from + half * (2 * i + 1)), disc])
  }
  const front = Math.PI - .26, wide = .0045
  ear(0, .0064, .043, .001)
  rim(.23, Math.PI / 2 - .23)
  ear(Math.PI / 2, .0065, reach, .0026)
  rim(Math.PI / 2 + .23, front - .175)
  ear(front, wide, .04453, .0024)
  line.push([-.0328, .0032, .0022], [-.0328, -.0032, .0022])
  ear(-front, wide, .04453, .0024)
  rim(-front + .175, -Math.PI / 2 - .23)
  ear(-Math.PI / 2, .0065, reach, .0026)
  rim(-Math.PI / 2 + .23, -.23)
  return rounded(line, { closed: true, miss: low ? 3e-4 : 1.5e-5 })
}

// Rings of holes. Each hole sits in its own cell, so no long triangle crosses the dome and bends its reflection.
function punchedSheet(low) {
  const m = mesher(), { thick, flat } = SHEET, hole = .0021, gap = .0002
  const rings = low ? [[.0100, 6], [.0185, 11], [.0268, 16]] : [[.0100, 8], [.0185, 14], [.0268, 21]]
  const edges = [.0058, .01425, .02265, flat], across = low ? 2 : 5, along = low ? 1 : 5, n = 2 * (across + along)
  const outline = sheetOutline(low), rims = []
  for (const face of [1, -1]) {
    const flip = row => face > 0 ? row : row.slice().reverse()
    const put = (x, y) => {
      const r = Math.hypot(x, y), s = crownSlope(r)
      return m.put([x, y, crown(r) + (face > 0 ? thick : 0)], r ? [-face * s * x / r, -face * s * y / r, face] : [0, 0, face])
    }
    const link = (inner, outer) => {
      const from = m.index.length
      m.zip(inner, outer)
      if (face < 0) for (let i = from; i < m.index.length; i += 3) [m.index[i], m.index[i + 1]] = [m.index[i + 1], m.index[i]]
    }
    const circle = (r, count) => Array.from({ length: count + 1 }, (_, i) => [put(r * Math.cos(TAU * i / count), r * Math.sin(TAU * i / count)), TAU * i / count])
    let last = circle(edges[0] - gap, low ? 6 : 24)
    link(last.map(([, a]) => [last.centre ??= put(0, 0), a]), last)
    rings.forEach(([r, count], k) => {
      const inner = [], outer = [], from = edges[k] + gap, to = edges[k + 1] - (k < 2 ? gap : 0)
      for (let i = 0; i < count; i++) {
        const a = TAU * (i + .5) / count, half = Math.PI / count, cell = []
        for (let j = 0; j < across; j++) cell.push([to, a - half + 2 * half * j / across])
        for (let j = 0; j < along; j++) cell.push([to + (from - to) * j / along, a + half])
        for (let j = 0; j < across; j++) cell.push([from, a + half - 2 * half * j / across])
        for (let j = 0; j < along; j++) cell.push([from + (to - from) * j / along, a - half])
        const ids = cell.map(([d, t]) => put(d * Math.cos(t), d * Math.sin(t)))
        // The corner of the cell that the first point is in, seen from the hole.
        const turn = a + Math.atan2(-to * Math.sin(half), to * Math.cos(half) - r), x = r * Math.cos(a), y = r * Math.sin(a)
        const lip = cell.map((_, j) => [x + hole * Math.cos(turn + TAU * j / n), y + hole * Math.sin(turn + TAU * j / n)])
        const ring = lip.map(([u, v]) => put(u, v))
        m.strip(flip([...ids, ids[0]]), flip([...ring, ring[0]]))
        if (face > 0) {
          const wall = [0, thick].map(z => lip.map(([u, v]) => m.put([u, v, crown(Math.hypot(u, v)) + z], [x - u, y - v, 0])))
          m.strip(...wall.map(row => [...row, row[0]].reverse()))
        }
        for (let j = 0; j <= across; j++) {
          const t = a - half + 2 * half * j / across
          if (j < across || i === count - 1) {
            outer.push([ids[j], t])
            inner.push([ids[(2 * across + along - j) % n], t])
          }
        }
      }
      link(last, inner)
      last = outer
    })
    // From the last ring to the cut edge, level all the way.
    const soft = low ? 0 : .00025, start = outline.findIndex(([x, y], i) => x > 0 && y >= 0 && outline.at(i - 1)[1] < 0)
    const line = [...outline.slice(start), ...outline.slice(0, start + 1)]
    const lip = line.map(([x, y, u, v], i) => {
      const a = Math.atan2(y, x)
      return [put(x - u * soft, y - v * soft), i && a < 1e-9 || i === line.length - 1 ? a + TAU : a < 0 ? a + TAU : a]
    })
    const shift = last.findIndex(([, a]) => a >= 0), around = [...last.slice(shift), ...last.slice(1, shift + 1).map(([id, a]) => [id, a + TAU])]
    link(around, lip)
    const wall = line.map(([x, y, u, v]) => m.put([x, y, face > 0 ? thick - soft : soft], [u, v, 0]))
    if (soft) m.strip(...(face > 0 ? [wall, lip.map(p => p[0])] : [lip.map(p => p[0]), wall]))
    rims.push(wall)
  }
  m.strip(rims[1], rims[0])
  return m.geometry().rotateX(-Math.PI / 2)
}

// A gap in the spring, between two ears, leaves room for the spoon on the -X side.
export function strainer({ detail = 'high', finish = 'steel' } = {}) {
  const low = compact(detail), root = group('Strainer'), surface = metal(finish, low), gap = .19
  add(root, 'Plate', punchedSheet(low), surface)
  // One flat bar over the ear, pressed hollow along the middle.
  const grip = mesher()
  bar(grip, low ? [0, .02, .38, .88, .98, 1] : 22, low ? 6 : 28, t => {
    const x = .0405 + .0505 * t, neck = Math.sin(Math.PI * Math.min(1, t / .75)) ** 2
    const ends = Math.min(1, Math.sqrt(1 - Math.max(0, (t - .87) / .13) ** 2), Math.sqrt(1 - Math.max(0, (.03 - t) / .03) ** 2))
    return [x, .00125, (.0068 - .0013 * neck) * ends, .00115 * Math.min(1, ends * 2)]
  }, { power: low ? 3 : 5, dish: (t, u) => low ? 0 : .0007 * Math.max(0, 1 - (u / .62) ** 2) ** 2 * Math.max(0, 1 - ((t - .52) / .36) ** 4) ** 2 })
  add(root, 'Grip', grip.geometry(), surface)
  // The coil is wound through the edge of the sheet, half inside and half outside it. Its ends stay under the ears.
  const coil = mesher(), middle = .0355, height = -.00102, from = gap - Math.PI, sweep = TAU - 2 * gap
  if (low) {
    // Few straight wires would look like thorns. Each turn is a ridge of one closed ring instead, shaded as round wire.
    const turns = 45, sides = 5, tall = .00346, deep = .0028
    const ring = (a, r, tilt) => Array.from({ length: sides + 1 }, (_, i) => {
      const t = TAU * ((i % sides) / sides - .25), c = Math.cos(t), s = Math.sin(t), lean = a + .3 * sweep / turns * s
      const [x, z] = [Math.cos(lean), Math.sin(lean)]
      return coil.put([(middle + r * c) * x, height + r * s, (middle + r * c) * z], [c * x - tilt * z, s, c * z + tilt * x])
    })
    for (let i = 0; i < turns; i++) {
      const at = k => from + sweep * (i + k) / turns, crest = ring(at(.5), tall, 0)
      coil.strip(ring(at(0), deep, -1.6), crest)
      coil.strip(crest, ring(at(1), deep, 1.6))
    }
  } else {
    const turns = 62, each = 11, wound = .0031
    wire(coil, Array.from({ length: turns * each + 1 }, (_, i) => {
      const a = from + sweep * i / (turns * each), t = TAU * i / each + Math.PI, c = Math.cos(t), s = Math.sin(t)
      const r = middle + wound * c, lean = sweep / turns / TAU * r / wound, l = Math.hypot(1, lean)
      return [[r * Math.cos(a), height + wound * s, r * Math.sin(a)],
        [(-s * Math.cos(a) - lean * Math.sin(a)) / l, c / l, (-s * Math.sin(a) + lean * Math.cos(a)) / l], [c * Math.cos(a), s, c * Math.sin(a)]]
    }), .0006, 6)
  }
  add(root, 'Spring', coil.geometry(), surface)
  // The axis is the centre of the spring. The plate rests on the glass at Y=seat.
  for (const mesh of root.children) steelUV(mesh.geometry)
  const seat = -new Box3().setFromObject(root, true).min.y
  for (const mesh of root.children) mesh.position.y = seat
  return { root, seat }
}

// A pan pressed in one piece, whose back rises in an arch between its sides, with a rolled rim all the way round and the turned handle welded on. It lies open side up, on the end of the handle and the heel of the pan.
export function scoop({ length = .122, finish = 'steel', detail = 'high' } = {}) {
  if (!Number.isFinite(length) || length < .06 || length > .18) throw RangeError('Check length')
  const root = group('Ice scoop'), low = compact(detail), surface = metal(finish, low)
  const handle = .105, radius = .028, sheet = .0012, roll = .0012, lip = .0008, heel = .007
  const grip = turnedMetal([[0, 0], [.0069, 0, .0045], [.0077, .014, .014], [.0058, .034, .05], [.0058, .078, .03], [.0063, .0965, .012], [.0094, .102, .002, 24], [.0094, .1048], [0, .1048]], low ? 9 : 36)
  add(root, 'Grip', grip.rotateX(Math.PI / 2), surface)

  // Round the pan from rim to rim, with the front edge drawn back toward both rims.
  const m = mesher(), half = Math.acos(roll / radius), columns = low ? 8 : 40, drawn = .009
  // The top of the back: how high it is at x, and how far round a circle about the axis stays under it.
  const arch = .0105, top = x => -roll + (arch + roll) * (.5 + .5 * Math.cos(Math.PI * Math.min(1, Math.abs(x) / (radius * Math.sin(half)))))
  const reach = r => {
    let from = half, to = Math.PI
    for (let i = 0; i < 40; i++) { const a = (from + to) / 2; if (-r * Math.cos(a) < top(r * Math.sin(a))) from = a; else to = a }
    return from
  }
  const round = Array.from({ length: columns + 1 }, (_, i) => {
    const a = Math.PI * (i / columns - .5), s = Math.sin(a), t = Math.sign(s) * Math.abs(s) ** (2 / 2.6)
    return { turn: t, front: handle + length - lip - drawn * (1 - Math.max(0, Math.cos(a)) ** (2 / 2.6)) }
  })
  // From the front edge along the wall, round the heel and up the back: distance from the axis, z and the normal.
  const bends = low ? 1 : 7, line = [[radius, null, 1, 0], ...Array.from({ length: bends + 1 }, (_, i) => {
    const a = Math.PI / 2 * i / bends, c = Math.cos(a), s = Math.sin(a)
    return [radius - heel + heel * c, handle + heel - heel * s, c, -s]
  })]
  const wide = new Map(line.map(row => [row, row[1] === null ? half : reach(row[0])]))
  const spot = (row, { turn, front }, deep = 0) => {
    const [r, z, out, along] = row, angle = turn * wide.get(row)
    const x = Math.sin(angle), y = -Math.cos(angle), d = r - deep * out
    return [[d * x, d * y, (z ?? front) - deep * along], [out * x, out * y, along]]
  }
  const side = (radius - heel) * Math.sin(wide.get(line.at(-1))), many = low ? 4 : 20, ridge = Array.from({ length: many + 1 }, (_, i) => side * Math.cos(Math.PI * i / many))
  for (const [deep, face] of [[0, 1], [sheet, -1]]) {
    const rows = line.map(row => round.map(at => { const [p, n] = spot(row, at, deep); return m.put(p, n.map(x => face * x)) }))
    for (let i = 1; i < rows.length; i++) m.strip(...(face > 0 ? [rows[i], rows[i - 1]] : [rows[i - 1], rows[i]]))
    // The flat back, up to the arch.
    const flat = [...round.map(at => spot(line.at(-1), at, deep)[0]), ...ridge.slice(1, -1).map(x => [x, top(x), handle + deep])], put = flat.map(p => m.put(p, [0, 0, -face]))
    for (const ids of ShapeUtils.triangulateShape(flat.map(([x, y]) => new Vector2(x, y)), [])) {
      const [a, b, c] = ids.map(i => flat[i]), left = (b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0])
      m.index.push(...(left === face < 0 ? ids : [ids[0], ids[2], ids[1]]).map(i => put[i]))
    }
  }
  // Roll the edge inward all the way round from the top of the arch and back to it, thinner where the front digs in.
  const open = line.slice(1), over = ridge.slice(1, -1).map(x => [[[x, top(x), handle], [0, 0, -1]], roll]), apex = many / 2 - 1
  const edge = [...over.slice(apex), ...[...open].reverse().map(row => [spot(row, round[0]), roll]),
    ...round.map((at, i) => [spot(line[0], at), lip + (roll - lip) * Math.abs(2 * i / columns - 1) ** 3]), ...open.map(row => [spot(row, round[columns]), roll]), ...over.slice(0, apex + 1)]
  let last
  edge.forEach(([[p, n], b], i) => {
    const [from] = edge[i ? i - 1 : edge.length - 2][0], [to] = edge[i < edge.length - 1 ? i + 1 : 1][0], d = new Vector3(...to).sub(new Vector3(...from))
    const up = new Vector3(...n), out = d.cross(up).normalize(), steps = low ? 2 : 9, end = TAU - Math.acos(1 - sheet / b)
    const ring = Array.from({ length: steps + 1 }, (_, k) => {
      const a = (low ? Math.PI : end) * k / steps, normal = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a))
      return m.put(p.map((x, j) => x - b * n[j] + b * normal.getComponent(j)), normal.toArray())
    })
    if (last) m.strip(last, ring)
    last = ring
  })
  add(root, 'Pan', m.geometry(), surface)
  // The weld round the handle.
  const weld = turnedMetal([[0, 0], [.0094, 0, .0004], [.0099, .0007, .0006], [.0101, .0013], [0, .0013]], low ? 9 : 36)
  add(root, 'Back', weld.rotateX(Math.PI / 2).translate(0, 0, handle - .0012), surface)
  if (surface.map) for (const mesh of root.children) steelUV(mesh.geometry, 'length')

  // Tip it until handle and pan are equally low.
  const lowest = (mesh, angle) => {
    const { position: p } = mesh.geometry.attributes, c = Math.cos(angle), s = Math.sin(angle)
    let y = Infinity
    for (let i = 0; i < p.count; i++) y = Math.min(y, p.getY(i) * c - p.getZ(i) * s)
    return y
  }
  const [knob, pan] = root.children
  let from = -.5, to = 0
  for (let i = 0; i < 40; i++) {
    const middle = (from + to) / 2
    if (lowest(knob, middle) > lowest(pan, middle)) to = middle
    else from = middle
  }
  for (const mesh of root.children) mesh.geometry.rotateX(from)
  const { min, max } = new Box3().setFromObject(root, true)
  for (const mesh of root.children) mesh.geometry.translate(0, -min.y, -(max.z + min.z) / 2)
  return { root }
}

// Turned wood: the rings of a tree whose middle runs beside the handle, cut by its round shape. Painted on the lathe's own
// picture, where the columns go round and the rows along, and darker or lighter than the wood's own colour.
function turnedWood(geometry, size) {
  const { points } = geometry.parameters, rows = points.length, map = paperMap(size), { data } = map.image, { position, uv } = geometry.attributes
  const long = Array.from({ length: rows }, (_, i) => i && Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  for (let i = 1; i < rows; i++) long[i] += long[i - 1]
  for (let i = 0; i < position.count; i++) uv.setXY(i, uv.getX(i), long[i % rows] / long[rows - 1])
  let seed = 41, row = 1
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32, pores = Float32Array.from({ length: size }, random)
  for (let y = 0; y < size; y++) {
    const along = (y + .5) / size * long[rows - 1]
    while (row < rows - 1 && long[row] < along) row++
    const t = (along - long[row - 1]) / Math.max(1e-9, long[row] - long[row - 1]), r = points[row - 1].x + (points[row].x - points[row - 1].x) * t, h = points[row - 1].y + (points[row].y - points[row - 1].y) * t
    for (let x = 0; x < size; x++) {
      const a = TAU * (x + .5) / size, px = r * Math.sin(a), pz = r * Math.cos(a)
      const from = Math.hypot(px - .013 - .0035 * Math.sin(38 * h), pz + .005 + .002 * Math.sin(61 * h + 1)) + .00025 * Math.sin(190 * h + 3 * px / .01)
      const ring = (from / .0019) % 1, late = ring ** 3
      // Short dark pores lie along the wood.
      const pore = pores[(x * 7 + Math.floor(h * 900 + 9 * pores[x]) * 131) % size] > .9 ? .1 : 0
      const tone = Math.min(1, Math.max(0, .84 - .24 * late - pore * (1 - .5 * late) + .05 * Math.sin(from * 900)))
      data.set([255 * tone, 255 * tone ** 1.12, 255 * tone ** 1.25, 255], 4 * (y * size + x))
    }
  }
  return Object.assign(map, { name: 'turned wood', colorSpace: SRGBColorSpace, wrapS: RepeatWrapping, anisotropy: 4 })
}

// A rack between grip and worm: grooved all round, so it can turn while the arms hold it. At drive 0
// the arms hang and the worm waits inside the bell; at 1 they stand up and it is `travel` further down.
// The gears roll on the rack without slipping, so their radius follows from the travel and the swing.
const PITCH = .013, RACK = { length: .052, travel: .049, swing: 2.5, radius: .0034 }
const HINGE = .059, REST = .065

// Use the same movement on generated parts and nodes loaded from a GLB.
export function rackMotion(worm, arms) {
  // `turned` is how much of the way in it has been screwed. Hold it at 1 while the arms press the cork out.
  return function pose(drive, turned = drive) {
    worm.position.y = REST - RACK.travel * drive
    worm.rotation.y = -turned * RACK.travel / PITCH * 2 * Math.PI
    arms.forEach((arm, i) => { arm.rotation.z = (i ? 1 : -1) * RACK.swing * drive })
  }
}

// Both wings hinge on the stationary bridge. The turned grip drives the worm on Y.
export function corkscrew({ detail = 'high', handle = 'walnut', shaft = 'none', drive = 0 } = {}) {
  if (!['none', 'rack'].includes(shaft)) throw RangeError('Check shaft')
  if (!Number.isFinite(drive) || drive < 0 || drive > 1) throw RangeError('Check drive')
  const low = compact(detail), n = low ? 10 : 48, root = group('Corkscrew'), rack = shaft === 'rack'
  const steel = metal('steel', low), wood = handle === 'walnut' ? material('walnut', { color: 0x4a2614, roughness: .45 }) : metal(handle, low)
  const mm = (corners, sides = n) => turnedMetal(corners.map(([r, y, f = 0, from]) => [r / 1000, y / 1000, f / 1000, from]), sides)
  const wheel = rack ? RACK.travel / RACK.swing : .018 - RACK.radius, hinge = wheel + RACK.radius
  const worm = group('Worm', root), reach = rack ? .062 : .052, top = rack ? RACK.length : 0, below = -.0125
  worm.position.y = REST
  // The wire leaves the middle of the shaft, winds down and ends in a point.
  const steps = low ? 32 : 84, helix = mesher(), long = reach + below
  const spot = i => {
    const y = below - long * i / steps, a = -y / PITCH * TAU, out = Math.min(1, (below - y) / .008), r = (.0012 + .002 * Math.max(0, out * out * (3 - 2 * out))) * Math.min(1, .5 + (steps - i) / steps * 6)
    return [r * Math.cos(a), y, r * Math.sin(a)]
  }
  wire(helix, Array.from({ length: steps + 1 }, (_, i) => {
    const p = spot(i), a = spot(i - .5), b = spot(i + .5), d = b.map((x, k) => x - a[k]), l = Math.hypot(...d)
    // The same side of the wire always faces out.
    const t = d.map(x => x / l), r = Math.hypot(p[0], p[2]), out = [p[0] / r, 0, p[2] / r], lean = t[0] * out[0] + t[2] * out[2], o = Math.sqrt(1 - lean * lean)
    return [p, t, out.map((x, k) => (x - lean * t[k]) / o)]
  }), i => .0011 * Math.min(1, .04 + (steps - i) / steps * 7), low ? 4 : 8)
  // Grooves, then a ferrule that holds the grip and stops on the bridge.
  const grooved = turnedMetal([[0, below - .0008], [.0021, below - .0008, .0008], [RACK.radius - TEETH.in, below + .0004, .0005],
    ...rackLine(RACK.radius, below + .0005, top + .002, HINGE - REST), [RACK.radius - TEETH.in, top + .0025], [.0042, top + .0027], [.0054, top + .003, .0003],
    [.0075, top + .0054, .0006], [.0075, top + .0088, .0005], [0, top + .0088]], low ? 7 : 32)
  if (rack) {
    add(worm, 'Spiral', helix.geometry(), steel)
    add(worm, 'Rack', grooved, steel)
  } else add(worm, 'Spiral', mergeGeometries([helix.geometry(), grooved]), steel)
  const grip = mm([[0, 8.6], [6.4, 8.6], [8.4, 9.6, .8, 24], [8.4, 11.8, .8, 24], [6.5, 13.4, 1.4], [8.2, 17, 8], [13.6, 31, 26], [14.8, 45, 40], [14.8, 59, 40],
    [13.2, 80, 40], [9.6, 95.6, 13], [4.5, 100, 7], [0, 100]])
  const turned = !low && handle === 'walnut'
  if (turned) { wood.map = turnedWood(grip, 256); wood.color.multiplyScalar(1.45) }
  add(worm, 'Grip', grip.translate(0, top, 0), wood)
  add(root, 'Bell', mm([[16.6, 0], [18.5, 0, 1], [18.5, 4, 1.4], [17.3, 5.6, 1.2], [17.3, 14, 1.1], [13, 14, .8], [13, 10.6, 1.5], [16.2, 0, .3], [16.6, 0]]), steel)
  // Two cheeks hold the pins. The gears turn between them, clear of the rack that runs through the middle.
  const side = hinge * 1000, inside = 5.6, outside = 8.2, bridge = mesher()
  const cheek = rounded([[-side - 6, 53, 6], [side + 6, 53, 6], [side + 6, 65, 6], [9.4, 65, 1.5], [8, 68, 1.2], [-8, 68, 1.2], [-9.4, 65, 1.5], [-side - 6, 65, 6]]
    .map(([x, y, f]) => [x / 1000, y / 1000, f / 1000]), { closed: true, miss: low ? 6e-4 : 2e-5 })
  for (const [from, to] of [[inside, outside], [-outside, -inside]]) cutPlate(bridge, cheek, from / 1000, to / 1000, { edge: low ? 0 : .0004, centre: [0, .059], dome: [8, 75] })
  add(root, 'Bridge', bridge.geometry(), steel)
  const swept = rack ? Math.ceil(RACK.swing * wheel / TEETH.pitch) : 9
  const teeth = gearOutline({ radius: wheel, angle: Math.PI, first: -swept, last: 2, hub: .0062, flank: low ? 1 : 3, round: low ? .6 : .16 })
  const arms = [-1, 1].map(side => {
    const rail = mesher(), column = rounded([[-.0017, -.0014, .0014], [.0017, -.0014, .0014], [.0017, .0014, .0014], [-.0017, .0014, .0014]], { closed: true, miss: low ? 1e-3 : 5e-5 })
    for (const z of [-1, 1]) cutPlate(rail, column.map(([x, y, u, v]) => [x + side * .0133, y + z * .0069, u, v]), -.0545, -.0125, { centre: [side * .0133, z * .0069] })
    add(root, 'Rail', rail.geometry().rotateX(Math.PI / 2), steel)
    const arm = group(side < 0 ? 'Left' : 'Right', root), turn = side < 0 ? Math.PI : 0
    arm.position.set(side * hinge, HINGE, 0)
    const gear = mesher(), lever = mesher()
    cutPlate(gear, teeth, -.0045, .0045, { edge: low ? 0 : .0003, dome: [18, 18] })
    add(arm, 'Hinge', gear.geometry().rotateY(turn), steel)
    add(arm, 'Pin', turnedMetal([[0, -.0094], [.0021, -.0094, .0006], [.0028, -.0082], [.0028, .0082], [.0021, .0094, .0006], [0, .0094]], low ? 6 : 20).rotateX(Math.PI / 2), handle === 'walnut' ? steel : wood)
    bar(lever, low ? [0, .02, .5, .92, .99, 1] : 22, low ? 6 : 18, t => {
      const x = .004 + .052 * t, wide = t * t * (3 - 2 * t), end = Math.sqrt(1 - Math.max(0, (t - .91) / .09, 1 - t / .06) ** 2)
      return [x, 0, (.0036 - .0008 * wide) * end, (.0036 + .0014 * wide) * end]
    }, { power: 2.6 })
    add(arm, 'Lever', lever.geometry().rotateZ(.23 - Math.PI / 2).rotateY(turn), steel)
    return arm
  })
  for (const { name, geometry } of root.getObjectsByProperty('isMesh', true)) if (!turned || name !== 'Grip') steelUV(geometry, geometry.parameters?.points ? 'turned' : 'sheet')
  if (!rack) return { root, arms, worm }
  const pose = rackMotion(worm, arms)
  pose(drive)
  return { root, arms, worm, travel: RACK.travel, pose }
}

// The bar's wet footprint, in fractions of the diameter. Water wicks out of
// the contact band into the board, leaving less moisture under the foot.
function dampness(u, v, r, wet) {
  const d = r - .32, width = .016 + .044 * wet
  const saturation = wet * (1.5 - .5 * wet)
  if (!wet || d > width + .006) return 0
  if (d < -width - .006) return .16 * saturation
  const ripple = .003 * Math.sin(96 * u + 67 * v) + .002 * Math.sin(243 * v - 38 * u)
  const t = Math.min(1, Math.abs(d + ripple) / width)
  return saturation * (1 - (d + ripple < 0 ? .84 : 1) * t * t * (3 - 2 * t))
}

function paperMap(size) {
  const map = new DataTexture(new Uint8Array(size * size * 4), size, size)
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// Cover a pixel across each stroke. On the flanks of the petals the radial
// distance changes faster than one texel per pixel, so include its angular slope.
function inkAt(u, v, r, size) {
  let d = Math.min(Math.abs(r - .46) - .008, Math.abs(r - .42) - .005, r - .045)
  if (r > .06 && r < .37) {
    // The original eight lobes are cos²(4θ).
    const cos2 = (u * u - v * v) / (r * r)
    const petal = (2 * cos2 * cos2 - 1) ** 2
    const slope2 = 64 * petal * (1 - petal) / (r * r)
    const outer = Math.abs(r - .12 - .22 * petal) - .013
    const inner = Math.abs(r - .085 - .11 * petal) - .01
    d = Math.min(outer / Math.sqrt(1 + .22 ** 2 * slope2), inner / Math.sqrt(1 + .11 ** 2 * slope2))
  }
  const t = Math.min(1, Math.max(0, .5 - .55 * d * size))
  return t * t * (3 - 2 * t)
}

function rosette(size, wet) {
  const map = paperMap(size), pixels = map.image.data
  map.colorSpace = SRGBColorSpace
  map.channel = 1
  const stock = new Color(0x302d2c), gold = new Color(0xddae65), rgb = new Color()
  // Encode the linear ink mixture without three powers per pixel.
  const srgb = Uint8Array.from({ length: 4096 }, (_, i) =>
    Math.round(255 * rgb.setScalar(i / 4095).convertLinearToSRGB().r))
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = (y + .5) / size
    const p = (y * size + x) * 4
    if (u < .24 && v < .06) {
      // The unused corner holds two cut plies between dark printed liners.
      const h = Math.abs(v - .03)
      const tone = h > .013 ? 43 : h < .002 ? 71 : 122 + 14 * Math.sin(1200 * v + Math.sin(312 * u))
      pixels[p] = tone
      pixels[p + 1] = tone * .82
      pixels[p + 2] = tone * .64
    } else {
      const r = Math.sqrt((u - .5) ** 2 + (v - .5) ** 2)
      const damp = dampness(u - .5, v - .5, r, wet)
      rgb.copy(stock).lerp(gold, inkAt(u - .5, v - .5, r, size)).multiplyScalar(1 - .84 * damp)
      pixels[p] = srgb[Math.round(rgb.r * 4095)]
      pixels[p + 1] = srgb[Math.round(rgb.g * 4095)]
      pixels[p + 2] = srgb[Math.round(rgb.b * 4095)]
    }
    pixels[p + 3] = 255
  }
  return map
}

// Heights in millimetres. Use the slope of the raised band for reflections
// without tilting a glass or changing its 3 mm seating plane.
function pulp(size, wet) {
  const normalMap = paperMap(size), roughnessMap = paperMap(size)
  const normals = normalMap.image.data, roughness = roughnessMap.image.data
  const heights = new Float32Array(size * size)
  let seed = 113
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, u = (x + .5) / size - .5, v = (y + .5) / size - .5
    const damp = dampness(u, v, Math.hypot(u, v), wet)
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const fibre = (seed >>> 28) / 15 - .5
    heights[i] = .23 * damp + .11 * fibre * (1 - damp)
    roughness[i * 4 + 1] = Math.round(228 - 195 * damp)
    roughness[i * 4 + 3] = 255
  }
  const pitch = 96 / size
  const n = new Vector3()
  for (let i = 0; i < heights.length; i++) {
    const dx = i % size ? heights[i - 1] - heights[i] : 0
    const dy = i >= size ? heights[i - size] - heights[i] : 0
    n.set(dx, dy, pitch).normalize()
    normals[i * 4] = Math.round(127.5 * (1 + n.x))
    normals[i * 4 + 1] = Math.round(127.5 * (1 + n.y))
    normals[i * 4 + 2] = Math.round(127.5 * (1 + n.z))
    normals[i * 4 + 3] = 255
  }
  // Shared glTF metallic-roughness map. Blue stays zero on paper.
  return { normalMap, roughnessMap, metalnessMap: roughnessMap }
}

// `print: 'none'` leaves white paper for the host's own map and paints nothing.
export function coaster({ detail = 'high', wet = 0, print = 'rosette', segments = null } = {}) {
  if (!Number.isFinite(wet) || wet < 0 || wet > 1) throw RangeError('Check wet')
  if (!['rosette', 'none'].includes(print)) throw RangeError('Check print')
  if (segments !== null && (!Number.isInteger(segments) || segments < 8 || segments > 128)) throw RangeError('Check segments')
  const root = group('Coaster'), low = compact(detail)
  const disc = new CylinderGeometry(.048, .048, .003, segments ?? (low ? 16 : 96))
  const { normal, uv } = disc.attributes
  const paper = new MeshStandardMaterial({ name: 'Paper', roughness: .8 })
  if (print === 'rosette') {
    // Keep the host UVs intact. Only the printed version wraps the cut edge.
    disc.computeTangents()
    const wrap = uv.clone()
    for (let i = 0; i < uv.count; i++) {
      if (normal.getY(i) === 0) wrap.setXY(i, .01 + .22 * uv.getX(i), .014 + .032 * uv.getY(i))
      if (normal.getY(i) < 0) wrap.setXY(i, 1, 1)
    }
    disc.setAttribute('uv1', wrap)
    paper.map = rosette(low ? 256 : 768, wet)
    // Seen from a stool it lies almost edge on.
    paper.map.anisotropy = 8
    paper.roughness = 1
    Object.assign(paper, pulp(low ? 96 : 128, wet))
  }
  for (let i = 0; i < uv.count; i++) if (normal.getY(i) <= 0) uv.setXY(i, 0, 0)
  disc.rotateY(Math.PI / 2).translate(0, .0015, 0)
  add(root, 'Print', disc, paper)
  return { root }
}
