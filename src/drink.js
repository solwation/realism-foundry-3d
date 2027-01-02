import { BufferAttribute, BufferGeometry, Color, Euler, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, Vector2, Vector3, Vector4 } from 'three'
import { DEPTH, DEW_TILE, FOAM_TILE, INDEX, PLACE_GLSL, VERTEX_GLSL, absorption, baseLight, chance, clamp, coffeeTextures, dewTextures, foamTextures, glowOf, iceTexture, lacingTexture, mix, place, smooth, traceGlsl, wallAt, wallTable, wallTexture } from './drink-look.js'
import { dewed, headLeft, sloshing } from './drink-motion.js'
import { bean } from './espresso.js'
import { GLASS_SHAPES, fillHeight, glassHandle, innerRadius, outerRadius, pourGlassFor, rimOf, vesselGeometry, vesselSegments } from './glass.ts'
import { handleGeometry } from './handle.ts'
import { material } from './materials.js'
import { cavityRadius, mug, mugCavity } from './mug.js'

export { beerColour } from './drink-look.js'
export { dewed, headLeft, sloshing } from './drink-motion.js'

const { PI, abs, cos, hypot, max, min, round, sin, sqrt } = Math
const TAU = 2 * PI, UP = new Vector3(0, 1, 0), relief = n => new Vector2(n, n)

/** Cups that a drink knows by name, as options for `mug`. */
export const CUPS = {
  mug: {},
  cappuccino: { height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 },
  espresso: { height: .06, radius: .032, bowl: .8, wall: .003, handle: .014, tube: .004, attachment: .036 },
  latte: { height: .07, radius: .056, bowl: 1, handle: .0185, tube: .006, attachment: .041 }
}
/** What lies on top: how thick it is (m), its colour, and how rough it is. */
export const TOPS = {
  none: { foam: 0 }, ring: { foam: 0, colour: '#fff4dc' },
  head: { foam: .016, colour: '#fff0d2', roughness: .8 }, crema: { foam: .003, colour: '#a8652b', roughness: .42 },
  milk: { foam: .01, colour: '#a8652b', roughness: .36 }, heart: { foam: .008, colour: '#a8652b', roughness: .36 },
  tulip: { foam: .008, colour: '#a8652b', roughness: .36 }, rosetta: { foam: .008, colour: '#a8652b', roughness: .36 },
  cream: { foam: .014, colour: '#fff3dc', roughness: .45 }
}
/** The options for `mug` of a cup, by its name or as an app wrote them for its own. */
const cupOf = glass => typeof glass === 'string' ? Object.hasOwn(CUPS, glass) ? CUPS[glass] : null : glass
/** The height of a glass or cup as it comes, and the foam and its colour that each top starts with. */
export function ownDrink(glass = 'default', top = 'head') {
  const cup = cupOf(glass)
  if (!cup && !Object.hasOwn(GLASS_SHAPES, glass)) throw RangeError('Unknown glass or cup')
  const { foam, colour = '#fff0d2' } = TOPS[top]
  return { height: cup ? mugCavity(cup).rim : (rimOf(GLASS_SHAPES[glass]) + 1) / 1000, foam, foamColour: colour }
}
export const GARNISHES = ['none', 'limeWheel', 'orangeSlice', 'limeTwist', 'lemonTwist', 'orangeTwist', 'cherry', 'berries', 'beans', 'brownSugar']
const limits = { height: [.04, .5], volume: [60, 1000], fill: [.05, 1], foam: [0, .04], coarse: [0, 1], age: [0, 600], haze: [0, 1], fizz: [0, 1], bead: [.5, 2], ice: [0, 5], iceSize: [.015, .045], frost: [0, 1], segments: [12, 256] }
const COFFEE = new Set(['crema', 'milk', 'heart', 'tulip', 'rosetta'])

const colourOf = (value, name) => {
  if (Number.isInteger(value) && value >= 0 && value <= 0xffffff) return value
  if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return parseInt(value.slice(1), 16)
  throw RangeError(`Expected ${name} as "#rrggbb"`)
}

// ── The vessel and the room inside it ──

/** The room inside a glass or cup, in metres: where its floor and rim are, its inside radius at a height, and how it is turned. An app's `own` glass may be a light one. */
function cavityOf(glass, height, segments, pour, own) {
  const cup = cupOf(glass)
  if (cup) {
    // An app's own cup keeps its number of sides, so the drink lies against them.
    const options = typeof glass === 'string' ? { ...cup, segments: max(24, segments) } : { segments: 96, ...cup }, inside = mugCavity(options), k = (height ?? inside.rim) / inside.rim
    // Into the glaze a little, so no gap shows at the edge.
    const radius = y => cavityRadius(inside, clamp(y / k, inside.floor, inside.rim)) * k + .0002
    return { cup: options, k, columns: options.segments, phase: PI / 2, floor: inside.floor * k, rim: (inside.rim - .001) * k, lip: inside.rim * k, usual: (inside.rim - .006) * k, radius }
  }
  if (!Object.hasOwn(GLASS_SHAPES, glass)) throw RangeError('Unknown glass or cup')
  const shape = GLASS_SHAPES[glass], rim = rimOf(shape), k = pour ? pour.scale / 1000 : (height ?? (rim + 1) / 1000) / (rim + 1)
  const usual = shape.full ?? (glass === 'irish' ? fillHeight(shape, 240) : pourGlassFor(glass, 330, 14).top)
  // A tenth of a millimetre from the wall, as in pourProfiles.
  const radius = y => max(0, innerRadius(shape, clamp(y / k, shape.floor + .2, rim)) - .1) * k
  return { shape, k, columns: vesselSegments(shape, segments, own), phase: 0, floor: (shape.floor + .2) * k, rim: rim * k, lip: (rim + 1) * k, usual: min(usual, rim) * k, radius }
}

function vesselOf({ shape, cup, k, columns }, segments, name) {
  const root = new Group()
  root.name = name
  if (cup) {
    for (const mesh of [...mug(cup).root.children]) { mesh.geometry.scale(k, k, k); root.add(mesh) }
    return root
  }
  const coat = material('glass'), add = (name, geometry) => root.add(Object.assign(new Mesh(geometry, coat), { name }))
  add('Vessel', vesselGeometry(shape, segments, k))
  if (shape.handle) add('Handle', handleGeometry(glassHandle(shape, segments)).scale(k, k, k))
  return root
}

// ── Geometry ──

/** The direction in which a texture runs along a surface: round the axis with `up` as its other way, or flat along X. */
function tangentAt(normal, along, other) {
  const n = new Vector3(...normal), t = new Vector3(...along).addScaledVector(n, -n.dot(new Vector3(...along)))
  if (t.lengthSq() < .01) t.crossVectors(new Vector3(...other), n)
  t.normalize()
  return [t.x, t.y, t.z, new Vector3().crossVectors(n, t).dot(new Vector3(...other)) < 0 ? -1 : 1]
}

/** A turned sheet from rows of `part`s ([up, out, over] as in `place`, or a function of the angle), smooth over its seam. */
function sheet(cavity, state, rows, { uv, grain, shade, columns = cavity.columns } = {}) {
  const channels = cavity.cup ? 4 : 3, count = rows.length * (columns + 1), at = [], part = new Float32Array(3 * count), position = new Float32Array(3 * count), uvs = uv && new Float32Array(2 * count), colour = shade && new Float32Array(channels * count), index = []
  rows.forEach((row, j) => {
    for (let i = 0; i <= columns; i++) {
      const k = j * (columns + 1) + i, angle = TAU * (i % columns) / columns + cavity.phase, way = [sin(angle), cos(angle)]
      const p = typeof row === 'function' ? row(angle, way) : row, spot = place(cavity.radius, cavity.floor, cavity.rim, p, way, state)
      at.push(new Vector3(...spot))
      part.set(p, 3 * k)
      position.set(spot, 3 * k)
      if (uvs) uvs.set(uv(p, i / columns, spot, way), 2 * k)
      if (colour) colour.set(shade(p, spot), channels * k)
      if (j && i) index.push(k - columns - 2, k - columns - 1, k, k - columns - 2, k, k - 1)
    }
  })
  const normal = new Float32Array(3 * count), a = new Vector3(), b = new Vector3()
  for (let j = 0; j < rows.length; j++) for (let i = 0; i <= columns; i++) {
    const spot = (j, i) => at[clamp(j, 0, rows.length - 1) * (columns + 1) + (i + columns) % columns]
    a.subVectors(spot(j, i + 1), spot(j, i - 1))
    b.subVectors(spot(j + 1, i), spot(j - 1, i))
    // At the middle of a disc the ring has no width. Look across it instead.
    if (a.lengthSq() < 1e-16) { a.set(1, 0, 0); b.set(0, 0, -Math.sign(b.x * sin(TAU * i / columns + cavity.phase) + b.z * cos(TAU * i / columns + cavity.phase)) * -1) }
    a.cross(b).normalize()
    normal.set(a.lengthSq() ? a.toArray() : [0, 1, 0], 3 * (j * (columns + 1) + i))
  }
  let tangent
  if (uv) {
    tangent = new Float32Array(4 * count)
    for (let k = 0; k < count; k++) {
      const angle = TAU * (k % (columns + 1)) / columns + cavity.phase
      tangent.set(tangentAt(normal.subarray(3 * k, 3 * k + 3), ...grain ? [[1, 0, 0], [0, 0, grain]] : [[cos(angle), 0, -sin(angle)], [0, 1, 0]]), 4 * k)
    }
  }
  return { position, normal, tangent, part, uv: uvs, color: colour, index }
}
function join(sheets, channels = 4) {
  const geometry = new BufferGeometry(), index = []
  let from = 0
  for (const s of sheets) {
    const at = (i, c) => s.position[3 * i + c], same = (i, j) => abs(at(i, 0) - at(j, 0)) + abs(at(i, 1) - at(j, 1)) + abs(at(i, 2) - at(j, 2)) < 1e-9
    // No triangle without a surface, as at the middle of a disc.
    for (let t = 0; t < s.index.length; t += 3) {
      const [a, b, c] = [s.index[t], s.index[t + 1], s.index[t + 2]]
      if (!same(a, b) && !same(b, c) && !same(c, a)) index.push(from + a, from + b, from + c)
    }
    from += s.position.length / 3
  }
  for (const [name, size] of [['position', 3], ['normal', 3], ['tangent', 4], ['uv', 2], ['color', channels], ['part', 3]]) {
    if (!sheets[0][name]) continue
    const all = new Float32Array(sheets.reduce((n, s) => n + s[name].length, 0))
    sheets.reduce((n, s) => (all.set(s[name], n), n + s[name].length), 0)
    // The shader's own attribute joins in `live`, so it is not in a saved file.
    if (name === 'part') parts.set(geometry, all)
    else geometry.setAttribute(name, new BufferAttribute(all, size))
  }
  return geometry.setIndex(index)
}
const parts = new WeakMap()

/** A grid of points that share their normals: `at(u, v)` gives a point and its colour. */
function patch(columns, rows, at, { round = false } = {}) {
  const position = [], colour = [], index = [], tint = new Color()
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const { p, colour: c, shade = 1 } = at(i / columns, j / rows), k = position.length / 3
    position.push(p.x, p.y, p.z)
    tint.set(c).multiplyScalar(shade)
    colour.push(clamp(tint.r), clamp(tint.g), clamp(tint.b), 1)
    if (i && j) index.push(k - columns - 2, k - columns - 1, k, k - columns - 2, k, k - 1)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = g.attributes.normal, a = new Vector3(), b = new Vector3()
  // A point that only lies on such an edge gets its neighbour's.
  for (let k = 1; k < n.count; k++) if (a.fromBufferAttribute(n, k).lengthSq() < .5) n.setXYZ(k, n.getX(k - 1), n.getY(k - 1), n.getZ(k - 1))
  if (round) for (let j = 0; j <= rows; j++) {
    const k = j * (columns + 1), l = k + columns
    a.fromBufferAttribute(n, k).add(b.fromBufferAttribute(n, l)).normalize()
    n.setXYZ(k, a.x, a.y, a.z)
    n.setXYZ(l, a.x, a.y, a.z)
  }
  // The pole of a ball: every point of the first and last ring shares the ring's middle normal.
  if (round) for (const j of [0, rows]) {
    a.set(0, 0, 0)
    for (let i = 0; i < columns; i++) a.add(b.fromBufferAttribute(n, j * (columns + 1) + i))
    a.normalize()
    if (hypot(position[3 * j * (columns + 1)] - position[3 * (j * (columns + 1) + 1)], position[3 * j * (columns + 1) + 2] - position[3 * (j * (columns + 1) + 1) + 2]) < 1e-9) for (let i = 0; i <= columns; i++) n.setXYZ(j * (columns + 1) + i, a.x, a.y, a.z)
  }
  return { position: g.attributes.position.array, normal: n.array, color: Float32Array.from(colour), index }
}
function piece(name, sheets, coat) {
  return Object.assign(new Mesh(join(sheets.map(s => ({ ...s, part: undefined }))), coat), { name })
}

// A live draw can share the pose array used by the ray tracer. Keep each
// block's seeded faces and a prefix of indices for a partly served drink.
function joinIce(blocks) {
  const ends = [0], ids = []
  const geometry = join(blocks.map(({ mesh }, i) => {
    const { attributes: { position, normal }, index } = mesh.geometry
    ends.push(ends[i] + index.count)
    for (let j = 0; j < position.count; j++) ids.push(i)
    mesh.removeFromParent()
    return { position: position.array, normal: normal.array, index: index.array }
  }))
  geometry.setAttribute('drinkIndex', new BufferAttribute(new Float32Array(ids), 1))
  const mesh = new Mesh(geometry, blocks[0].mesh.material)
  mesh.name = 'Ice'
  // Vertex positions can start outside the glass while the host serves it.
  mesh.frustumCulled = false
  return { mesh, show(count) {
    mesh.visible = count > 0
    geometry.setDrawRange(0, ends[count])
  } }
}

// Estimate clarity from the least transmitted channel through a full glass.
// Even the palest beer absorbs blue. Cloudiness closes the remaining view.
function clarity(tint, haze) {
  const least = min(tint.x, tint.y, tint.z)
  const colour = max(tint.x, tint.y, tint.z) - least
  return smooth(least, .58, .8) * (1 - smooth(colour, .1, .25)) * (1 - smooth(haze, 0, .25))
}

/** A block of clear ice about its own middle, `size` across: melted edges and faces that are not quite flat. */
function iceBlock(size, fine, seed, mapped = false) {
  const h = size / 2, r = .17 * h, random = chance(seed), sheets = [], wave = Array.from({ length: 6 }, () => random() * TAU)
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  // Points gather at the rounded edges.
  const line = t => { const x = 2 * t - 1; return Math.sign(x) * (abs(x) < .66 ? abs(x) / .66 * .8 : .8 + .2 * sin((abs(x) - .66) / .34 * PI / 2)) }
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const [n, a, b] = [axes[axis], axes[(axis + 1) % 3], axes[(axis + 2) % 3]].map(v => new Vector3(...v))
    const uv = []
    const face = patch(fine, fine, (u, v) => {
      const p = new Vector3().addScaledVector(n, side * h).addScaledVector(a, line(side > 0 ? u : 1 - u) * h).addScaledVector(b, line(v) * h)
      const core = p.clone().clamp(new Vector3(r - h, r - h, r - h), new Vector3(h - r, h - r, h - r))
      p.sub(core).setLength(r).add(core)
      const melt = 1 - .035 * (1 + sin(p.x / h * 2.1 + wave[0] + 1.3 * sin(p.y / h * 1.7 + wave[1])) * cos(p.z / h * 1.9 + wave[2]))
      p.multiplyScalar(melt)
      if (mapped) uv.push(.5 + p.dot(a) * side / size, .5 + p.dot(b) / size)
      return { p, colour: 0xffffff }
    })
    if (mapped) face.uv = Float32Array.from(uv)
    sheets.push(face)
  }
  // Each face ends where the next begins, with the same normal.
  const known = new Map(), key = (s, i) => [0, 1, 2].map(c => round(s.position[3 * i + c] * 1e7)).join()
  for (const s of sheets) for (let i = 0; i < s.position.length / 3; i++) {
    const k = key(s, i), v = known.get(k) ?? known.set(k, new Vector3()).get(k)
    v.add(new Vector3(...s.normal.subarray(3 * i, 3 * i + 3)))
  }
  for (const v of known.values()) v.normalize()
  for (const s of sheets) for (let i = 0; i < s.position.length / 3; i++) s.normal.set(known.get(key(s, i)).toArray(), 3 * i)
  return sheets
}

const SIGNS = Array.from({ length: 8 }, (_, k) => new Vector3(k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1))
/** How far over the middle of block `b` that of `a` must be for them to clear each other, there and any higher. */
function clearance(a, b) {
  const x = a.x - b.x, z = a.z - b.z, axes = [...a.axes, ...b.axes]
  let least = Infinity
  for (const u of a.axes) for (const v of b.axes) axes.push(new Vector3().crossVectors(u, v))
  for (const axis of axes) {
    const size = axis.length()
    if (size < 1e-4) continue
    const reach = .95 * a.half * [...a.axes, ...b.axes].reduce((sum, v) => sum + abs(axis.dot(v)), 0), up = axis.y < 0 ? -1 : 1, flat = up * (axis.x * x + axis.z * z)
    if (abs(axis.y) > 1e-4 * size) least = min(least, max(0, (reach - flat) / abs(axis.y)))
    else if (abs(flat) >= reach) return 0
  }
  return least
}

/**
 * Where each block lies, the lowest first: in rings round a wide glass, one over another in a narrow one. The uppermost
 * float nearly flat, and those that they hold down lean every way against the wall and each other. It floats, or rests on
 * the floor.
 */
function iceSpots(count, size, { floor, rim, radius }, level) {
  const h = size / 2
  // The narrowest place that they reach.
  const low = max(floor + .3 * size, level - size * (.9 + 1.03 * (count - 1))), inner = min(...Array.from({ length: 12 }, (_, i) => radius(mix(low, max(level, floor + size), i / 11))))
  if (sqrt(2) * h > inner) throw RangeError('The ice is too large for this glass. Lower iceSize.')
  const off = inner - .63 * size
  let ring = 1
  if (off > h * 1.02) { ring = 2; for (let m = 3; m <= 5; m++) if (2 * (off - h) * Math.tan(PI / m) > size * .98) ring = m }
  ring = min(ring, count)
  const layers = Math.ceil(count / ring)
  // Leaning blocks take more height. Where the glass has no room for that they lie flatter.
  for (const ease of [1, .5, 0]) {
    const random = chance(57), spots = Array(count)
    for (let i = count - 1; i >= 0; i--) {
      const layer = Math.floor(i / ring), top = layer === layers - 1, lean = ease * (top ? .03 + .07 * random() : .22 + .2 * random())
      const base = ring > 1 ? i % ring * TAU / ring + .5 + layer * PI / ring : 2.4 * i, own = .75 * h + (top ? .16 * h * ((count - 1 - i) % 3) : 0)
      let best = null
      // Of several ways that it can lie, the one that lets it rise the highest.
      for (let k = 0; k < 24; k++) {
        const jitter = k ? random() - .5 : 0, way = base + (ring > 1 ? .24 : 2) * jitter, tip = k || !top ? random() * TAU : 0
        const turn = new Quaternion().setFromAxisAngle(new Vector3(cos(tip), 0, sin(tip)), lean).multiply(new Quaternion().setFromAxisAngle(UP, (ring > 1 ? way : .9 * i + .3) + (k ? .3 * (random() - .5) : 0)))
        const corners = SIGNS.map(c => c.clone().multiplyScalar(.95 * h).applyQuaternion(turn)), dx = sin(way), dz = cos(way)
        const fits = min(...corners.map(c => { const b = c.x * dx + c.z * dz, free = b * b + inner * inner - c.x * c.x - c.z * c.z; return free < 0 ? -1 : sqrt(free) - b })) - .0004
        if (fits < 0) continue
        const out = ring > 1 ? min(off, fits) : count === 1 ? min(.0015, fits) : fits * (top ? .5 : .9)
        const spot = { x: out * dx, z: out * dz, turn, half: h, corners, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => new Vector3(...v).applyQuaternion(turn)) }
        spot.under = max(own, ...spots.slice(i + 1).map(s => s.under + clearance(s, spot)))
        if (!best || spot.under < best.under - 1e-9) best = spot
      }
      if (!best) break
      best.tall = max(...best.corners.map(c => c.y))
      best.wide = max(...best.corners.map(c => hypot(best.x + c.x, best.z + c.z)))
      spots[i] = best
    }
    if (!spots[0]) continue
    for (const [i, s] of spots.entries()) {
      s.rest = max(s.tall + .0003, ...spots.slice(0, i).map(b => b.rest + clearance(s, b)))
      // A round bottom holds the lowest ones up: every corner clears the wall.
      while (s.rest < 4 * size && s.corners.some(c => hypot(s.x + c.x, s.z + c.z) > radius(floor + s.rest + c.y))) s.rest += .0004
    }
    const highest = max(...spots.map(s => max(level - s.under, floor + s.rest) + s.tall))
    if (highest <= rim + .6 * size) return { spots, inner, top: highest, room: ring > 2 ? off - h * 1.08 : 0 }
  }
  throw RangeError('The ice stands too high in this glass. Use fewer or smaller pieces, or a taller glass.')
}

const PEEL = { lime: 0x4f8a1e, lemon: 0xf2c21a, orange: 0xe87a12 }, PITH = 0xf3efd2
/** A wheel of citrus cut to its middle, or half of one: the peel, the white under it and the flesh in its wedges.
 *  It stands about `middle`, `out` over the rim. */
function wheel(fruit, half, middle, out, radius, fine) {
  const flesh = new Color(fruit === 'lime' ? 0xb7d46a : 0xf59a2a), skin = fruit === 'lime' ? 0xe3eebb : 0xfbd59a, side = new Vector3().crossVectors(UP, out)
  const thick = .0024, wedges = 10, columns = half ? 4 * wedges * fine : 4 * wedges * fine, grain = chance(31), spots = Array.from({ length: 97 }, () => grain())
  // A half wheel: its cut edge up and away from the glass.
  const angle = u => half ? PI * (1 + u) + .25 : TAU * u
  const at = (a, r, t) => new Vector3().copy(middle).addScaledVector(out, r * cos(a)).addScaledVector(UP, r * sin(a)).addScaledVector(side, t)
  const rings = [0, .05, .1, .2, .32, .45, .58, .7, .78, .82, .85, .88, .92, .955, .98], sheets = []
  for (const s of [-1, 1]) sheets.push(patch(columns, rings.length - 1, (u, v) => {
    const k = round(v * (rings.length - 1)), r = rings[k], w = s > 0 ? u : 1 - u, i = round(w * columns)
    // Membranes run from the middle to the pith, a fine line between two wedges.
    const turn = w * wedges * (half ? .5 : 1) % 1, line = min(turn, 1 - turn) * TAU / wedges * r, membrane = r < .05 || line < .028 || r > .845
    const wedge = 1 - smooth(r, .8, .855), pulp = spots[(i * 31 + k * 57) % 97], wet = wedge * smooth(line, .015, .07) * smooth(r, .04, .12)
    const colour = r > .87 ? new Color(PITH).lerp(new Color(PEEL[fruit]), smooth(r, .94, .985)) : new Color(skin).lerp(flesh.clone().multiplyScalar(.82 + .3 * pulp), membrane ? .12 : .95)
    // The flesh is moist and swells a little between its membranes.
    return { p: at(angle(w), r * radius, s * (thick * (r > .95 ? .92 : 1) + .0004 * wet * (.5 + pulp))), colour: colour.getHex(), shade: r > .1 ? 1 : .96 }
  }))
  const peel = (u, v) => v > 0 && v < 1 ? spots[(round(u * columns) % (half ? columns + 1 : columns) * 13 + round(v * 6) * 41) % 97] : 0
  sheets.push(patch(columns, 6, (u, v) => {
    const a = PI * (v - .5), pore = peel(u, v)
    return { p: at(angle(1 - u), radius * (.98 + .025 * cos(a) - .004 * pore), sin(a) * thick * .92), colour: PEEL[fruit], shade: .86 + .28 * pore }
  }))
  // Flat where it was cut through its middle, and the cut through the peel at both ends.
  const width = r => thick * (r > .95 ? .92 : 1), last = rings.length - 1
  if (half) sheets.push(patch(6, 2 * last, (u, v) => {
    const k = round(v * 2 * last) - last, r = rings[abs(k)]
    return { p: at(angle(k < 0 ? 1 : 0), r * radius, sin(PI * (u - .5)) * width(r)), colour: r > .95 ? PEEL[fruit] : r > .86 ? PITH : r < .05 ? skin : flesh.getHex(), shade: .95 }
  }), ...[0, 1].map(end => patch(1, 6, (u, v) => {
    const a = PI * (v - .5)
    return { p: at(angle(end), radius * (.98 + (end ? 1 - u : u) * (.025 * cos(a) - .004 * peel(end ? 0 : 1, v))), sin(a) * width(.98)), colour: PEEL[fruit], shade: .95 }
  })))
  return sheets
}
/** A strip of peel over the rim: down inside, and outside in a loose spiral. The colour out, the white in. */
function twist(fruit, lip, out, wall, fine) {
  const side = new Vector3().crossVectors(UP, out), [wide, loop, drop] = fruit === 'orange' ? [.0052, .0055, .034] : [.004, .0046, .032], gap = wall / 2 + .0012
  const at = (o, h, w) => new Vector3().copy(lip).addScaledVector(out, o).addScaledVector(UP, h).addScaledVector(side, w)
  function along(t) {
    if (t < .2) return { p: at(-gap, (t - .2) * .06 + .001, 0), face: out.clone().negate() }
    if (t < .35) {
      const a = (t - .2) / .15 * PI
      return { p: at(-gap * cos(a), .001 + gap * sin(a), 0), face: new Vector3().addScaledVector(out, -cos(a)).addScaledVector(UP, sin(a)) }
    }
    const d = (t - .35) / .65, a = d * 1.6 * TAU, r = loop * min(1, 3 * d)
    return { p: at(gap + r * (1 - cos(a)), .001 - drop * d, r * sin(a)), face: new Vector3().addScaledVector(out, -cos(a)).addScaledVector(side, sin(a)).lerp(out, max(0, 1 - 4 * d)).normalize() }
  }
  const spots = Array.from({ length: 89 }, chance(12)), rows = 34 * fine, columns = 12
  // Once round the strip: its coloured side, the edge, the white, the other edge.
  return [patch(columns, rows, (u, v) => {
    const { p, face } = along(v), ahead = along(min(1, v + .004)).p.sub(along(max(0, v - .004)).p).normalize()
    const across = new Vector3().crossVectors(face, ahead).normalize(), off = new Vector3().crossVectors(ahead, across), a = TAU * u
    const tip = v > 0 && v < 1 ? 1 : 0, w = tip * wide * sqrt(clamp(min(v, 1 - v) / .035, .01)), flat = Math.sign(cos(a)) * abs(cos(a)) ** .5, thick = Math.sign(sin(a)) * abs(sin(a)) ** .6
    const rind = sin(a) > -.05, pore = spots[(round(u * columns) % columns * 7 + round(v * rows) * 23) % 89]
    return { p: p.addScaledVector(across, w * flat).addScaledVector(off, tip * (.0008 * thick + (rind ? .00012 * pore : 0))), colour: rind ? PEEL[fruit] : PITH, shade: rind ? .84 + .3 * pore : .97 }
  }, { round: true })]
}
const ball = (r, fine, at) => patch(round(10 * fine), round(7 * fine), (u, v) => {
  const a = TAU * u, b = PI * (v - .5)
  return at(new Vector3(cos(b) * sin(a), sin(b), cos(b) * cos(a)).multiplyScalar(r), a, b)
}, { round: true })
const cherry = (r, fine) => ball(r, fine, (p, a, b) => {
  const dent = 1 - .16 * smooth(sin(b), .86, 1) - .03 * smooth(cos(a), .7, 1) * cos(b)
  return { p: p.multiplyScalar(dent), colour: 0x5a0610, shade: .8 + .35 * (.5 + .5 * sin(b)) }
})
const blueberry = (r, fine) => ball(r, fine, (p, a, b) => {
  const crown = smooth(sin(b), .84, .92), star = .5 + .5 * cos(5 * a), rim = crown * (1 - smooth(sin(b), .955, .985))
  const bloom = .5 + .5 * sin(3 * a + 5 * sin(b)) * cos(4 * b)
  return { p: p.multiplyScalar(1 + .07 * rim * star - .16 * smooth(sin(b), .95, .985)).multiply(new Vector3(1, .92, 1)), colour: new Color(0x1d2546).lerp(new Color(0x6a7ba6), .55 * bloom * (1 - crown)).getHex(), shade: 1 - .4 * smooth(sin(b), .955, .985) }
})
function raspberry(r, fine) {
  // Drupelets in rows that wind round it, each a small round bump.
  const tips = Array.from({ length: 46 }, (_, i) => { const y = 1 - 2 * (i + .5) / 46, a = i * 2.39996; return new Vector3(sqrt(1 - y * y) * cos(a), y, sqrt(1 - y * y) * sin(a)) })
  return ball(r, 2.5 * fine, p => {
    const way = p.clone().normalize(), near = min(...tips.map(t => t.distanceTo(way))), bump = sqrt(max(0, 1 - (near / .3) ** 2))
    return { p: way.multiplyScalar(r * (.8 + .2 * bump)).multiply(new Vector3(1, 1.08, 1)), colour: 0xb5122e, shade: .35 + .75 * bump }
  })
}
/** How much of the sprinkling one grain falls for. */
const FALL = .28
/** Brown sugar over a surface `reach` wide, whose height there is `top(x, z)`: uneven grains, most of them near the
 *  middle, in the order they fall. `strew(mesh, share)` is that much of the sprinkling, from `from` above the surface. */
function sugar(count, reach, size, top) {
  const random = chance(811), tint = new Color(), a = new Vector3(), b = new Vector3(), c = new Vector3(), grains = [], dark = new Color(0x4a2208), pale = new Color(0xa9682a)
  for (let i = 0; i < count; i++) {
    // Here and there a few stick together.
    const beside = i && random() < .3 ? grains[i - 1] : null, turn = TAU * random(), out = beside ? 1.5 * size : reach * random() ** .95
    const x = (beside ? beside.x : 0) + out * sin(turn), z = (beside ? beside.z : 0) + out * cos(turn), inside = min(1, reach / max(1e-9, hypot(x, z)))
    grains.push({ x: x * inside, z: z * inside, r: size * (.45 + .75 * random() ** 2) })
  }
  const sheets = grains.map(({ x, z, r }) => {
    // A crystal: six corners, none where it should be.
    const loose = () => .7 + .6 * random(), spin = new Quaternion().setFromEuler(new Euler(TAU * random(), TAU * random(), TAU * random()))
    const corner = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]].map(([x, y, z]) => new Vector3(x * loose(), y * loose(), z * loose()).multiplyScalar(r).applyQuaternion(spin))
    const s = { position: [], normal: [], color: [], index: [] }, y = top(x, z) + .3 * r
    tint.copy(dark).lerp(pale, random())
    for (let k = 0; k < 8; k++) {
      const face = [k & 1 ? 3 : 0, k & 2 ? 4 : 1, k & 4 ? 5 : 2], order = [0, 1, 2].filter(n => k >> n & 1).length % 2 ? [0, 2, 1] : [0, 1, 2]
      const [p, q, w] = order.map(n => corner[face[n]])
      a.subVectors(q, p).cross(b.subVectors(w, p)).normalize()
      for (const v of [p, q, w]) {
        s.index.push(s.position.length / 3)
        s.position.push(v.x + x, v.y + y, v.z + z)
        s.normal.push(a.x, a.y, a.z)
        s.color.push(tint.r, tint.g, tint.b, 1)
      }
    }
    return s
  })
  const each = 24
  return { sheets, strew(mesh, share, from, rest) {
    const at = mesh.geometry.attributes.position
    let out = 0
    for (let i = 0; i < count; i++) {
      const t = min(1, (share * 1.0001 - i / count * (1 - FALL)) / FALL), { x, z } = grains[i]
      if (t <= 0) break
      out++
      // From between the fingers, and outward as it falls.
      a.set((1 - t) * -.85 * x, (1 - t * t) * (from - top(x, z)), (1 - t) * -.85 * z)
      for (let k = i * each; k < (i + 1) * each; k++) at.setXYZ(k, rest[3 * k] + a.x, rest[3 * k + 1] + a.y, rest[3 * k + 2] + a.z)
    }
    mesh.geometry.setDrawRange(0, share < 1 ? out * each : Infinity)
    at.needsUpdate = true
  } }
}
/** How far round the rim a garnish sits from +Z. */
const PERCH = -.42
function garnishFor(kind, cavity, fine, skin, R) {
  const out = new Vector3(sin(PERCH), 0, cos(PERCH)), coat = name => new MeshPhysicalMaterial({ name, vertexColors: true, roughness: .38, clearcoat: .35, clearcoatRoughness: .25 }), group = new Group()
  group.name = 'Garnish'
  const [, fruit, form] = /^(lime|lemon|orange)(Wheel|Slice|Twist)$/.exec(kind) ?? []
  if (fruit) {
    if (cavity.cup) throw RangeError('A cup has no thin rim for citrus. Choose a glass, or another garnish.')
    // It turns about the place on the rim where it sits.
    const { shape, k } = cavity, rim = rimOf(shape), wall = outerRadius(shape, rim) - innerRadius(shape, rim)
    group.position.copy(out).multiplyScalar((outerRadius(shape, rim) - wall / 2) * k).setY((rim + 1) * k)
    group.add(piece(form === 'Twist' ? 'Peel' : 'Citrus', form === 'Twist' ? twist(fruit, new Vector3(), out, wall * k, fine) :
      form === 'Wheel' ? wheel(fruit, false, new Vector3(0, .006, 0), out, .018, fine) : wheel(fruit, true, new Vector3(0, .013, 0).addScaledVector(out, .002), out, .027, fine), coat('Citrus')))
    return { group, fast: true, balls: [] }
  }
  if (kind === 'brownSugar') {
    if (!skin) throw RangeError('Brown sugar sinks in a drink without cream, foam or milk. Choose another top or garnish.')
    const size = fine > 1 ? .00062 : .00078, { sheets, strew } = sugar(fine > 1 ? 640 : 360, .84 * R, size, skin)
    const coat = new MeshStandardMaterial({ name: 'Brown sugar', vertexColors: true, roughness: .4 }), mesh = piece('Sugar', sheets, coat), rest = mesh.geometry.attributes.position.array.slice()
    let shown = 1
    group.add(mesh)
    return { group, fast: false, balls: [], flat: mesh, strew(share, from) {
      if (share !== shown) strew(mesh, shown = share, from, rest)
    }, pinch() {
      // As much as two fingers hold.
      const held = new Group(), heap = sugar(fine > 1 ? 120 : 60, .0045, size, (x, z) => -.25 * hypot(x, z) + .0012 * sin(3e5 * (x + z))), own = piece('Sugar', heap.sheets, coat)
      held.name = 'Garnish'
      held.add(own)
      return held
    } }
  }
  const balls = []
  const add = (name, geometry, r, x, z, float, turn, tint) => {
    const mesh = piece(name, [geometry], coat(name))
    if (turn) mesh.rotation.set(...turn)
    group.add(mesh)
    balls.push({ mesh, r, x, z, float, tint: new Color(tint) })
  }
  if (kind === 'cherry') add('Cherry', cherry(.008, fine), .008, 0, 0, false, [.35, 0, .3], 0x5a0610)
  if (kind === 'berries') {
    add('Raspberry', raspberry(.0085, fine), .0082, .0062, .0052, true, [1.2, .4, .5], 0x8a0c20)
    add('Blueberry-1', blueberry(.0062, fine + 1), .006, -.0088, .003, true, [-.5, 0, .5], 0x232c50)
    add('Blueberry-2', blueberry(.0057, fine + 1), .0055, .0002, -.0092, true, [.7, 0, .2], 0x232c50)
  }
  if (kind === 'beans') for (let i = 0; i < 3; i++) {
    const a = TAU * i / 3 + .3
    // It lies a third of its height deep.
    const mesh = bean({ segments: fine > 1 ? 20 : 8 }).root.children[0]
    mesh.name = 'Bean-' + (i + 1)
    mesh.geometry.rotateY(TAU / 4).translate(0, -.0028, 0)
    mesh.rotation.set(.05, a + .1, .06)
    group.add(mesh)
    balls.push({ mesh, r: 0, x: .0062 * sin(a), z: .0062 * cos(a), float: true })
  }
  return { group, fast: false, balls }
}

// ── The recipe ──

/**
 * What is in a glass or a cup, and the glass or cup itself. Metres, +Y up, the base centre at the origin.
 * `glass` can also be the options of your own `mug`.
 * Returns `{ root, level, inside, live, inHand }`. `inside` is the room in it: `floor`, `rim`, `radius(y)`
 * and `brim`, the top of the drink with its foam. The model as it comes is still and made of glTF materials, so it can be saved.
 * `live()` lets light through it and returns `update`, called once a frame.
 */
export function drink(options = {}) {
  const { glass = 'default', height, volume = null, vessel = 'shown', colour = '#de9720', haze = 0, fill = 1, top = 'head', coarse = .4, age = 0, fizz = .5, bead = 1,
    ice = 0, iceSize = .025, garnish = 'none', frost = 0, segments = 64, brim: measured, coffeeSize = segments < 48 ? 256 : 512, ...unknown } = options
  if (Object.keys(unknown).some(key => !['foam', 'foamColour'].includes(key))) throw RangeError('Unknown option: ' + Object.keys(unknown).join(', '))
  if (!Object.hasOwn(TOPS, top)) throw RangeError('Unknown top')
  if (!GARNISHES.includes(garnish)) throw RangeError('Unknown garnish')
  if (!['shown', 'hidden'].includes(vessel)) throw RangeError('Expected vessel shown or hidden')
  if (![128, 256, 512].includes(coffeeSize)) throw RangeError('Expected coffeeSize 128, 256 or 512')
  if (measured !== undefined && (options.fill !== undefined || volume !== null)) throw RangeError('Choose brim, or fill and volume')
  const own = ownDrink(glass, top), { foam = own.foam, foamColour = own.foamColour } = options
  for (const [name, value] of Object.entries({ height: height ?? .1, volume: volume ?? 330, fill, foam, coarse, age, haze, fizz, bead, ice, iceSize, frost, segments })) {
    const [low, high] = limits[name]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
  if (!Number.isInteger(segments) || !Number.isInteger(ice)) throw RangeError('Integer segments and ice required')
  const tint = colourOf(colour, 'colour'), froth = colourOf(foamColour, 'foamColour')
  if (volume !== null && (height !== undefined || !Object.hasOwn(GLASS_SHAPES, glass))) throw RangeError('Choose a glass, and its volume or its height')
  // The glass that holds so much, how high the drink stands in it, and what lies on that.
  const pour = volume === null ? null : pourGlassFor(glass, volume, foam * 1000), cavity = cavityOf(glass, height, segments, pour, vessel === 'hidden')
  if (frost && cavity.cup) throw RangeError('A cup has no frost. Choose a glass.')
  const { floor, rim, radius, columns } = cavity, light = segments < 48, fine = light ? 1 : 2, size = light ? 128 : 256

  // What lies on top takes its share of the usual height, so nothing runs over.
  const bare = top === 'none' || top === 'ring', crown = pour ? min(foam, (rimOf(cavity.shape) + 6 - pour.level) * cavity.k) : foam, usual = pour ? pour.level * cavity.k + (bare ? 0 : crown) : cavity.usual
  if (measured !== undefined && (!Number.isFinite(measured) || measured <= floor || measured >= rim)) throw RangeError('Expected brim above the floor and below the rim in metres')
  const brim = measured ?? (floor + (usual - floor) * fill), thick = bare ? 0 : min(crown, .9 * (brim - floor)), level = brim - thick
  if (level < floor + .0005) throw RangeError('Too little in the glass. Raise fill.')
  const left = top === 'head' ? headLeft(age, coarse) : 1, state = { level, left }, R = radius(level)
  // Where it meets the glass the surface climbs, about a millimetre. On a cup's glaze it climbs less.
  const near = cavity.cup ? .0009 : .0021, climb = bare ? min(cavity.cup ? .0006 : .0011, .4 * (rim - level)) : 0, body = new Color(tint)

  const clear = !cavity.cup && haze < 1, root = new Group()
  root.name = 'Drink'

  // Heights where the wall bends, and a few more.
  const steps = [0], heights = [floor], far = max(6, round(columns / 8))
  let last = floor, lean = null
  for (let y = floor + .0003; y < level - .0006; y += .0003) {
    const now = Math.atan2(radius(y + .0003) - radius(y), .0003)
    lean ??= Math.atan2(radius(floor + .0003) - radius(floor), .0003)
    if (abs(now - lean) > (light ? .2 : .11) || y - last > (level - floor) / far) { heights.push(y); last = y; lean = now }
  }
  for (const y of heights.slice(1)) steps.push((y - floor) / (level + climb - floor))
  // Estimate the light path in the still model. From above it ends at the floor or
  // the wall. From the side it shortens near the floor and where floating ice displaces liquid.
  const take = absorption(tint), span = level - floor, open = clear ? clarity(new Vector3(...body.toArray()), haze) : 0
  const shade = ([up, out], [, y]) => {
    if (clear) {
      const width = min(2 * radius(y), span * 3)
      const displaced = ice ? .21 * smooth(y, level - iceSize * 1.8, level) : 0
      const depth = up === 1 ? min(span, 2 * R * sqrt(1 - out * out)) : width * (.72 + .28 * smooth(up, 0, .52)) * (1 - displaced)
      return take.map(k => Math.exp(-k * depth * .91))
    }
    // Opaque drinks and cups keep their surface colour.
    const k = up >= 1 ? mix(1.05, .9, out < .9 ? 1 : 0) : (.74 + .3 * smooth(up, 0, .9)) * (.8 + .2 * smooth(1 - up, 0, .06))
    return [clamp(body.r * k), clamp(body.g * k), clamp(body.b * k), ...cavity.cup ? [1] : []]
  }
  const rings = bare ? [1, .985, .965, .94, .9, .82, .65, .4, .15, 0] : [1, .7, .35, 0]
  const hull = join([
    sheet(cavity, state, [[0, 0, 0], ...radius(floor) > .001 ? [[0, .5, 0]] : [], [0, 1, 0]], { shade }),
    sheet(cavity, state, [...steps, .99999].map(v => [v, 1, climb]), { shade }),
    sheet(cavity, state, rings.map(q => [1, q, climb * Math.exp(-(1 - q) * R / near)]), { shade })
  ], cavity.cup ? 4 : 3)
  const liquid = new Mesh(hull, clear ? new MeshPhysicalMaterial({
    name: 'Liquid', vertexColors: true, roughness: .04, ior: INDEX,
    transmission: mix((1 - haze) * (ice ? .78 : .72), .98, open),
    sheen: (1 - open) * .85, sheenColor: body.clone().lerp(new Color(0xffffff), .15), sheenRoughness: .36,
    // Scattered light, with a little of the room reflected back even in dark coffee.
    emissive: body.clone().multiplyScalar(.008 * glowOf(tint, { fizz, haze }) * (1 - open)).addScalar(.009 * (1 - haze)),
    thickness: min(R * .28, span), attenuationDistance: DEPTH, attenuationColor: body
  }) : new MeshStandardMaterial({ name: 'Liquid', vertexColors: true, roughness: .08 }))
  liquid.name = 'Liquid'

  // Foam, crema, milk or cream: down the wall, and over the top.
  let cap = null, skin = null
  if (!bare && thick > 0) {
    const coffee = COFFEE.has(top), cream = top === 'cream', lumps = cream ? .0009 : coffee ? .00012 : .0003 + .0012 * coarse
    const seat = min(top === 'head' ? .82 * thick : cream ? .86 * thick : .9 * thick, rim - level - .0004), wave = (x, z) => .5 * sin(400 * x + 1.3 * sin(230 * z)) + .34 * cos(600 * z + 90 * x) + .16 * sin(1100 * x - 700 * z)
    const swirl = (x, z) => { const r = hypot(x, z) / R; return sin(3.1 * r * TAU * .55 + Math.atan2(z, x) + 1.1 * sin(170 * x)) * max(0, 1 - r) ** .5 }
    const uneven = way => (cream ? .0007 : .0005) * (.6 + coarse) * wave(way[0] * R, way[1] * R) * min(1, thick / .008)
    const over = (q, way) => {
      const x = q * way[0] * R, z = q * way[1] * R, rise = thick - seat, cling = coffee ? 0 : .0011 * Math.exp(-(1 - q) * R / .0016) * min(1, thick / .008), dome = seat + rise * (1 - q ** (coffee ? 14 : 5)) + cling
      return max(.2 * thick, dome + smooth(1 - q, 0, .12) * lumps * (cream ? .6 * wave(.6 * x, .6 * z) + .9 * swirl(x, z) : wave(x, z)) + (1 - smooth(1 - q, 0, .1)) * uneven(way) * (coffee ? .2 : 1))
    }
    skin = (x, z) => { const r = hypot(x, z); return over(min(1, r / R), r ? [x / r, z / r] : [0, 1]) }
    const around = max(1, round(TAU * R / FOAM_TILE)), side = light ? 3 : 6, ring = light ? 9 : 22
    const sides = Array.from({ length: side + 1 }, (_, j) => (angle, way) => {
      const v = (j / side) ** (top === 'head' ? 1.6 : 1), h = v * over(1, way)
      // Cream sinks into the coffee a little here and there.
      return [1, cream && !cavity.cup ? 1.0016 : 1, v ? h : cream ? -.0007 * (1 + .6 * sin(3 * angle + 1) + .4 * sin(7 * angle)) : 0]
    })
    const curve = Array.from({ length: ring + 1 }, (_, j) => { const t = j / ring; return 1 - (coffee ? t : t ** 1.35) })
    const flat = coffee ? (p, u, spot, way) => [.5 + .5 * p[1] * way[0], .5 - .5 * p[1] * way[1]] : (p, u, spot) => [spot[0] / FOAM_TILE, spot[2] / FOAM_TILE]
    const wall = coffee ? (p, u, spot, way) => [.5 + .497 * way[0], .5 - .497 * way[1]] : (p, u, spot) => [u * around, spot[1] / FOAM_TILE]
    const maps = coffee ? coffeeTextures(coffeeSize, top, froth) : foamTextures(size, cream ? 0 : round(coarse * 4) / 4)
    // The beer shows through the last millimetres of its head.
    const wet = top !== 'head' || cavity.cup ? null : body.clone().lerp(new Color(1, 1, 1), .35).toArray(), white = [1, 1, 1]
    const coat = new MeshPhysicalMaterial({ name: 'Foam', color: coffee ? 0xffffff : froth, vertexColors: !!wet, ...cream ? {} : { map: maps.map }, normalMap: maps.normalMap, normalScale: relief(cream ? .12 : coffee ? .35 : .12), roughness: TOPS[top].roughness })
    const shade = wet && (([, , h]) => { const k = .75 * (1 - smooth(h, 0, .0032)); return white.map((one, i) => mix(one, wet[i], k)) })
    cap = new Mesh(join([sheet(cavity, state, sides, { uv: wall, grain: coffee ? -1 : 0, shade }), sheet(cavity, state, curve.map(q => (angle, way) => [1, q, over(q, way)]), { uv: flat, grain: coffee ? -1 : 1, shade: wet && (() => white) })], 3), coat)
    cap.name = { crema: 'Crema', cream: 'Cream', head: 'Foam' }[top] ?? 'Milk foam'
    root.add(cap)
  }

  // A few bubbles gather where a drink without a head meets the glass.
  const random = chance(4377), beads = (count, spot, r) => Array.from({ length: count }, (_, i) => {
    const size = r(i), { at, whole, hue } = spot(i, size)
    return patch(light ? 4 : 6, 2, (u, v) => {
      const b = whole ? PI * (v - .5) : PI / 2 * v, a = TAU * u, q = new Vector3(cos(b) * sin(a), sin(b), cos(b) * cos(a)).multiplyScalar(size)
      return { p: q.add(at), colour: hue, shade: whole ? .5 + .45 * v : .72 + .4 * v }
    }, { round: true })
  })
  let ringed = null
  if (top === 'ring') {
    const count = light ? 90 : 240
    ringed = piece('Bubble ring', beads(count, (i, r) => {
      const a = random() * TAU, stray = i > count * .86, q = stray ? sqrt(random()) * .75 : 1 - (r * 1.02 + random() ** 3 * .0032) / R, spot = place(radius, floor, rim, [1, q, climb * Math.exp(-(1 - q) * R / near)], [sin(a), cos(a)], state)
      return { at: new Vector3(...spot).setY(spot[1] - r * .25), hue: body.clone().lerp(new Color(froth), .55).getHex() }
    }, () => .00022 + .0008 * random() ** 3), new MeshStandardMaterial({ name: 'Bubbles', vertexColors: true, roughness: .12 }))
    root.add(ringed)
  }
  // Streams of bubbles on their way up. In the live drink the shader draws them.
  let streams = null
  if (fizz > 0 && !cavity.cup && haze < .9) {
    const lanes = max(1, round(34 * fizz)), each = light ? 4 : 9
    // A bubble shows light that came through the drink, as in `drinkGleam`.
    const gone = absorption(tint), gleam = new Color(...gone.map(k => Math.exp(-.045 * k))).getHex()
    streams = piece('Bubbles', beads(lanes * each, (i, r) => {
      const lane = i % lanes, a = TAU * ((lane * .618034) % 1) + .02 * random()
      const y = floor + span * clamp((Math.floor(i / lanes) + random()) / each, .06, .97)
      // Leave space for the bubble on both slopes and inside the polygon between columns.
      const room = min(radius(y - r), radius(y), radius(y + r)) * cos(PI / columns) - r
      const q = max(0, room) * (.35 + .6 * ((lane * .37) % 1))
      return { at: new Vector3(sin(a) * q, y, cos(a) * q), whole: true, hue: gleam }
    }, () => min(.025 * span, bead * (.00014 + .00026 * random() ** 2))), new MeshStandardMaterial({ name: 'Bubbles', vertexColors: true, roughness: .63 }))
    root.add(streams)
  }

  // What a sinking head leaves on the glass.
  const net = top === 'head' && !cavity.cup, stood = level + thick * .82
  const lace = net && (from => {
    const to = min(stood, rim - .0005), rows = Array.from({ length: light ? 7 : 14 }, (_, j, n = light ? 6 : 13) => mix(from, to, j / n))
    const s = sheet({ ...cavity, radius: y => radius(y) - .00006 }, { level: rim }, rows.map(y => [(y - floor) / (rim - floor), 1, 0]), { uv: (p, u, spot) => [u * 3, (spot[1] - floor) / (stood - floor)] })
    delete s.tangent
    const mesh = new Mesh(join([s]), new MeshStandardMaterial({ name: 'Lacing', color: froth, map: lacingTexture(size), roughness: .75, alphaTest: .5, side: 2 }))
    mesh.name = 'Lacing'
    parts.delete(mesh.geometry)
    return mesh
  })
  if (net && left < .97) root.add(lace(level + thick * .8 * left))

  // Ice floats, and slides together when the glass leans.
  const laid = ice ? iceSpots(ice, iceSize, cavity, level + thick) : null, blocks = []
  if (laid) {
    const coat = new MeshPhysicalMaterial({ name: 'Ice', color: body.clone().lerp(new Color(0xf3fbff), .68), transparent: true, opacity: .48, transmission: .94, thickness: iceSize * .85, roughness: .055, ior: 1.31 })
    // A transmissive surface can see the opaque pass in Three. Give the trapped air
    // and cracks a shared, solid core just inside the clear, rounded faces.
    const cloud = iceTexture(body), cold = new MeshStandardMaterial({
      name: 'Ice core', color: 0xf3fbff, map: cloud, emissive: 0x87919b, emissiveMap: cloud, roughness: .19
    })
    const core = join(iceBlock(iceSize * .91, light ? 5 : 8, 41, true))
    core.deleteAttribute('color')
    laid.spots.forEach((spot, i) => {
      const mesh = Object.assign(piece('Ice-' + (i + 1), iceBlock(iceSize, light ? 5 : 10, 100 + i), coat), { userData: {} })
      mesh.geometry.deleteAttribute('color')
      const inner = Object.assign(new Mesh(core, cold), { name: 'Ice core ' + (i + 1) })
      inner.rotation.set(PI / 2 * i, PI / 2 * (i % 3), 0)
      mesh.add(inner)
      mesh.quaternion.copy(spot.turn)
      root.add(mesh)
      blocks.push({ ...spot, mesh, inner })
    })
  }
  const trim = garnish === 'none' ? null : garnishFor(garnish, cavity, fine, skin, R)
  if (trim) root.add(trim.group)

  // The host can hand the very same peel, fruit or beans to a guest. Share
  // geometry and materials, but keep the hand independent of the next update.
  const drop = cavity.lip + .026
  function inHand() {
    if (!trim) return null
    if (trim.pinch) return { root: trim.pinch(), at: new Vector3(0, drop, 0) }
    const held = trim.group.clone()
    held.visible = true
    held.position.set(0, 0, 0)
    trim.balls.forEach(({ x, z }, i) => held.children[i].position.set(x, 0, z))
    return { root: held, at: trim.fast ? trim.group.position.clone() : new Vector3(0, drop, 0) }
  }

  // Dew on the outside of a cold glass, from the foot to a little over the drink.
  let dew = null
  const chill = (amount, alone) => {
    const coat = new MeshStandardMaterial({ name: 'Frost', vertexColors: true, ...dewTextures(light ? 256 : 512), normalScale: relief(1.1), roughness: .16, transparent: true, opacity: amount, depthWrite: false })
    const whole = vesselGeometry(cavity.shape, segments, cavity.k, { deviation: columns === vesselSegments(cavity.shape, segments) ? 0 : .1 }), { position: p, normal: n } = whole.attributes, rows = p.count / (columns + 1)
    let end = 1
    while (end < rows - 1 && p.getY(end + 1) > p.getY(end)) end++
    const low = max(floor - .004 * cavity.k, .004), high = min(rim - .003, brim + .012), chosen = Array.from({ length: end }, (_, j) => j + 1).filter(j => p.getY(j) >= low && p.getY(j) <= high)
    const s = { position: [], normal: [], tangent: [], uv: [], color: [], index: [] }, around = max(1, round(TAU * outerRadius(cavity.shape, brim / cavity.k) * cavity.k / DEW_TILE))
    chosen.forEach((j, row) => {
      for (let i = 0; i <= columns; i++) {
        const k = i * rows + j, y = p.getY(k)
        s.position.push(p.getX(k) + n.getX(k) * 6e-5, y + n.getY(k) * 6e-5, p.getZ(k) + n.getZ(k) * 6e-5)
        s.normal.push(n.getX(k), n.getY(k), n.getZ(k))
        s.tangent.push(...tangentAt([n.getX(k), n.getY(k), n.getZ(k)], [cos(TAU * i / columns), 0, -sin(TAU * i / columns)], [0, 1, 0]))
        s.uv.push(i / columns * around, y / DEW_TILE)
        s.color.push(1, 1, 1, smooth(y, low, low + .012) * (1 - smooth(y, brim - .002, high)))
        const m = row * (columns + 1) + i
        if (row && i) s.index.push(m - columns - 2, m - columns - 1, m, m - columns - 2, m, m - 1)
      }
    })
    return Object.assign(new Mesh(join([s]), coat), { name: 'Frost' })
  }
  // What is seen through comes first: the ice, the drink before it, and the glass round both.
  root.add(liquid)
  const shown = vessel === 'shown' ? vesselOf(cavity, segments, cavity.cup ? 'Cup' : 'Glass') : null
  if (shown) root.add(shown)
  // Plain glTF viewers can miss the second of two transmissive surfaces.
  // Fade the overlapping wall while keeping full glass at the lip and foot.
  const vesselWall = shown && clear ? shown.getObjectByName('Vessel') : null
  const handle = vesselWall && shown.getObjectByName('Handle')
  const originalUV = vesselWall?.geometry.attributes.uv, handleUV = handle?.geometry.attributes.uv
  if (vesselWall) {
    const { position } = vesselWall.geometry.attributes, uv = originalUV.clone()
    for (let i = 0; i < uv.count; i++) uv.setY(i, position.getY(i) / cavity.lip)
    vesselWall.geometry.setAttribute('uv', uv)
    vesselWall.material = material('glass', { map: wallTexture(cavity, level), transparent: true, depthWrite: false,
      emissiveMap: baseLight(cavity), emissive: body.clone().lerp(new Color(0xffffff), .16) })
    if (handle) {
      // The join overlaps liquid seen through the wall. Sample the wall's
      // faded strip here, returning to full glass away from the join.
      const { position } = handle.geometry.attributes, uv = handleUV.clone()
      for (let i = 0; i < uv.count; i++) {
        const y = position.getY(i), gap = position.getX(i) - outerRadius(cavity.shape, y / cavity.k) * cavity.k
        uv.setY(i, mix(mix(level, rim, .53) / cavity.lip, 1, smooth(gap, 0, 4 * cavity.k)))
      }
      handle.geometry.setAttribute('uv', uv)
      handle.material = vesselWall.material
    }
  }
  if (frost) root.add(dew = chill(frost))

  /** Lays the ice and what floats, with the surface at `now` and leaning `x`, `z`. */
  function settle(now, x = 0, z = 0, crown = 0) {
    const share = clamp((now - floor) / (level - floor)), melt = .62 + .38 * share, steep = hypot(x, z)
    let slack = Infinity
    for (const b of blocks) {
      const y = max(now - b.under * melt, floor + b.rest * melt), reach = b.wide * melt
      slack = min(slack, radius(clamp(y - .6 * b.half * melt, floor, rim)) - reach, radius(clamp(y + .8 * b.half * melt, floor, rim)) - reach)
    }
    const slide = steep > 1e-6 ? min(.04 * steep, max(0, slack)) / steep : 0
    for (const b of blocks) {
      const px = b.x * melt + x * slide, pz = b.z * melt + z * slide
      b.mesh.position.set(px, max(now + max(0, x * px + z * pz) - b.under * melt, floor + b.rest * melt), pz)
      b.mesh.scale.setScalar(melt)
    }
    if (!trim || trim.fast) return
    if (trim.flat) {
      // It lies on the foam, and comes together where the glass is narrower.
      const k = min(1, radius(clamp(now, floor, rim)) / R)
      trim.flat.position.y = now
      trim.flat.rotation.set(-Math.atan(z), 0, Math.atan(x))
      trim.flat.scale.set(k, thick ? clamp(crown / thick, .01) : 1, k)
      return
    }
    const iced = blocks.length ? max(...blocks.map(b => b.mesh.position.y + b.half * melt)) : 0
    for (const b of trim.balls) {
      const px = b.x + x * min(slide || .02, .02), pz = b.z + z * min(slide || .02, .02), surface = now + x * px + z * pz
      const flat = b.r === 0, down = laid && b.r > laid.room
      let y = flat ? surface + crown + .0016 : down ? max(iced + b.r * .8, surface - b.r) : b.float ? surface + crown + (crown ? .35 : .1) * b.r : floor + b.r + .0004
      // A round bottom holds it up.
      if (!flat) while (y < rim && radius(max(floor, y - b.r * .5)) < hypot(px, pz) + b.r * .88) y += .0005
      b.mesh.position.set(px, y, pz)
    }
  }
  settle(level, 0, 0, thick * left)
  let previousBatch

  /**
   * Lets the drink move and light pass through it, in place of the still materials. `detail: 'light'` suits a phone.
   * `bright` (.25–4) is how strongly it shines in the light of this room. `deep` (0–1) takes its full colour out to the
   * glass, with less of the light scattered on the way.
   * Returns `update(seconds, { tilt, level, foam, age, frost })`, once a frame. The surface follows `root` by itself unless
   * `tilt` ([x, z], its slope) is given. `level` is the share that is left, `age` how many seconds it has stood.
   * `foam` is the share of the foam or crema that is there. With `seconds` at Infinity the drink lies still.
   * For service, pass a fractional `ice` count, its starting `offset` in metres along x, `garnish` and `milk` from 0 to 1,
   * and the first pour as `mix: { colour, haze, share }`. Omit them to show the finished drink.
   */
  function live({ detail = 'full', bright = 1, deep = 0, batchIce = false } = {}) {
    if (typeof batchIce !== 'boolean') throw RangeError('Expected boolean batchIce')
    if (!['full', 'light'].includes(detail)) throw RangeError('Expected detail full or light')
    for (const [name, value, low, high] of [['bright', bright, .25, 4], ['deep', deep, 0, 1]]) if (!(value >= low && value <= high)) throw RangeError(`Expected ${name} from ${low} to ${high}`)
    const low = detail === 'light', table = wallTable(cavity), wall = y => wallAt(table, floor, rim, y), n = n => Array.from({ length: n })
    const uniforms = {
      drinkWalls: { value: table }, drinkSpan: { value: new Vector4(floor, rim, 1, 0) }, drinkSurface: { value: new Vector3(level, 0, 0) },
      drinkTake: { value: new Vector3(...absorption(tint, cavity.cup)) }, drinkGlow: { value: glowOf(tint, { fizz, haze }) * (1 - .47 * deep) }, drinkShine: { value: new Vector2(1.45 * bright, .011 + .019 * deep) }, drinkTint: { value: new Vector3(...body.toArray()) }, drinkTime: { value: 0 },
      drinkSurge: { value: 0 }, drinkRush: { value: 0 }, drinkFoam: { value: new Vector3(...(COFFEE.has(top) ? new Color(froth) : new Color(froth)).toArray()) }, drinkHaze: { value: new Vector4(haze, cap ? 1 : 0, fizz, bead) },
      drinkIce: { value: blocks.length }, drinkIceAt: { value: n(5).map(() => new Vector4()) }, drinkIceTurn: { value: n(5).map(() => new Vector4(0, 0, 0, 1)) },
      drinkBalls: { value: 0 }, drinkBallAt: { value: n(3).map(() => new Vector4()) }, drinkBallTint: { value: n(3).map(() => new Vector3()) }
    }
    const spheres = trim && !trim.fast ? trim.balls.filter(b => b.r) : []
    uniforms.drinkBalls.value = spheres.length
    spheres.forEach((b, i) => uniforms.drinkBallTint.value[i].set(...b.tint.toArray()))
    const bubbly = fizz > 0 && !cavity.cup && haze < .9
    function moving(mesh, coat, kind, edit) {
      const all = parts.get(mesh.geometry)
      if (all) mesh.geometry.setAttribute('drinkPart', new BufferAttribute(all, 3))
      coat.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms)
        edit(shader)
      }
      coat.customProgramCacheKey = () => ['drink', kind, low, bubbly, !!cavity.cup].join()
      mesh.material = coat
      return coat
    }
    const swap = (text, ...pairs) => pairs.reduce((all, [from, to]) => {
      if (!all.includes(from)) throw Error('This Three.js has no ' + from)
      return all.replace(from, to)
    }, text)
    const settled = [['#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  if (drinkPart.x > .9999) objectNormal = normalize(objectNormal - vec3(drinkSurface.y, 0., drinkSurface.z) * objectNormal.y);`], ['#include <begin_vertex>', 'vec3 transformed = drinkPlace(vec3(position));']]
    const seen = `
  vDrinkAt = transformed; vDrinkOut = objectNormal; vDrinkPart = drinkPart; vDrinkView = mat3(modelViewMatrix);
  vDrinkEye = isPerspectiveMatrix(projectionMatrix) ? transformed - (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz : inverse(mat3(modelViewMatrix)) * vec3(0., 0., -1.);`
    const within = `${bubbly ? '#define DRINK_FIZZ\n' : ''}${cavity.cup ? '#define DRINK_CUP\n' : ''}${PLACE_GLSL}${traceGlsl(low)}`

    // The local bubble coverage restores opacity only on the bead itself.
    const liquidCoat = moving(liquid, new MeshPhysicalMaterial({ name: 'Liquid', color: 0xffffff, roughness: .04, ior: 1.34 }), 'liquid', shader => {
      shader.vertexShader = PLACE_GLSL + VERTEX_GLSL + swap(shader.vertexShader, ...settled, ['#include <project_vertex>', '#include <project_vertex>' + seen])
      shader.fragmentShader = swap(shader.fragmentShader, ['#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + within],
        ['#include <color_fragment>', 'diffuseColor.rgb = drinkTint * drinkHaze.x;'],
        // Against the wall the glass has the reflection. The free surface has its own.
        ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (vDrinkPart.x < .9999) { material.specularColor *= .12; material.specularF90 = .12; }\n#ifdef DRINK_CUP\n  // A cup is in the way of the lamps that its edge would mirror.\n  else { float drinkOpen = smoothstep(.92, 1., normalize(vDrinkOut).y); material.specularColor *= drinkOpen; material.specularF90 *= drinkOpen; }\n#endif'],
        ['#include <aomap_fragment>', `#include <aomap_fragment>
  if (drinkHaze.x < .999) {
    vec3 drinkIn = normalize(vDrinkEye), drinkN = normalize(vDrinkOut), drinkWay = refract(drinkIn, drinkN, ${(1 / 1.345).toFixed(5)});
    vec3 drinkOn = vDrinkAt - drinkN * 3e-5;
    float drinkBack = pow(1. - clamp(-dot(drinkIn, drinkN), 0., 1.), 5.);
    vec3 sky = drinkRoom(vec3(0., 1., 0.), 1.), behind;
    #ifdef DRINK_FIZZ
      drinkFine = length(fwidth(vDrinkAt));
    #endif
    vec3 drinkSeen = drinkLight(drinkOn, dot(drinkWay, drinkWay) > .1 ? drinkWay : drinkIn, sky, behind) * (1. - (vDrinkPart.x > .9999 ? .02 + .98 * drinkBack : .3 * drinkBack));
    #ifndef DRINK_CUP
      // The short chord at a grazing angle lets more backlight through.
      if (vDrinkPart.x < .9999) {
        float chord = clamp(-dot(drinkIn, drinkN), 0., 1.);
        // The curved foot spreads the transition from wall to floor.
        // Reuse the same broad rear light as the scattered component.
        float radius = drinkWall(vDrinkAt.y), path = 2. * radius * chord;
        float foot = 1. - smoothstep(.16, .56, (vDrinkAt.y - drinkSpan.x) / max(radius, .001));
        drinkSeen = mix(drinkSeen, behind * exp(-drinkTake * path), mix(.5 - .32 * chord * chord, .94, foot));
        drinkSeen *= 1. - .32 * chord * chord;
      }
    #endif
    // A nitro surge is pale and creamy, and clears from the bottom up.
    if (drinkSurge > 0.) {
      float drinkUp = (vDrinkAt.y - drinkSpan.x) / max(1e-5, drinkSurface.x - drinkSpan.x);
      drinkSeen = mix(drinkSeen, mix(drinkTint, drinkFoam, .4) * .8 * drinkAdapt(sky), .85 * smoothstep(0., .4, drinkUp - 1.4 * (1. - drinkSurge) + .4));
    }
    #ifdef DRINK_FIZZ
      vec2 drinkNear = vDrinkPart.x < .9999 ? drinkBubble(vDrinkAt) : vec2(0.);
      ${liquidCoat.transparent ? 'diffuseColor.a = mix(diffuseColor.a, 1., drinkNear.x);\n      ' : ''}drinkSeen = mix(drinkSeen, drinkSeen * mix(.75, 1.1, drinkSurge) + drinkGleam(max(sky, .8 * drinkAdapt(sky)), drinkNear.y), .9 * drinkNear.x);
    #endif
    totalEmissiveRadiance += drinkSeen * (1. - drinkHaze.x);
  }`])
    })
    const drawing = COFFEE.has(top) && top !== 'crema'
    if (cap && drawing) {
      uniforms.drinkMilk = { value: 1 }
      uniforms.drinkCrema = { value: coffeeTextures(coffeeSize, 'crema', froth).map }
    }
    if (cap) moving(cap, cap.material.clone(), drawing ? 'milk' : 'foam', shader => {
      // The centre spreads out while the last milk draws the pattern, without the
      // darker band that the pattern has along the wall. At
      // full size sample the regular map at its original coordinates.
      if (drawing) shader.fragmentShader = 'uniform sampler2D drinkCrema;\nuniform float drinkMilk;\n' + swap(shader.fragmentShader, ['#include <map_fragment>', `
  if (drinkMilk == 1.) {
    #include <map_fragment>
  } else {
    vec2 spot = vMapUv - .5;
    float bloom = smoothstep(.3, 1., drinkMilk);
    vec3 dark = texture2D(drinkCrema, vMapUv).rgb;
    vec3 pattern = texture2D(map, .5 + spot / max(.035, bloom)).rgb;
    float edge = 1. - smoothstep(.35 * bloom, .43 * bloom + .001, length(spot));
    diffuseColor.rgb *= mix(dark, pattern, mix(edge * smoothstep(.3, .45, drinkMilk), 1., smoothstep(.9, 1., drinkMilk)));
  }
`])
      shader.vertexShader = PLACE_GLSL + VERTEX_GLSL + swap(shader.vertexShader, ...settled)
    })
    // A material walker finds map and normalMap, but this sampler only
    // occurs in the shader. Release it when the live cap leaves the scene.
    if (cap && drawing) cap.material.addEventListener('dispose', () => uniforms.drinkCrema.value.dispose())
    if (previousBatch) {
      previousBatch.mesh.removeFromParent()
      previousBatch.mesh.geometry.dispose()
      previousBatch.mesh.material.dispose()
      for (const { mesh } of blocks) root.add(mesh)
    }
    const batch = batchIce && blocks.length ? joinIce(blocks) : null
    const iceCoats = []
    previousBatch = batch
    if (batch) root.add(batch.mesh)
    if (blocks.length) {
      const coat = new MeshPhysicalMaterial({ name: 'Ice', color: 0, roughness: .05, ior: 1.31 }), frame = `
  vDrinkAt = (drinkRoot * modelMatrix * vec4(transformed, 1.)).xyz; vDrinkOut = mat3(drinkRoot * modelMatrix) * objectNormal; vDrinkPart = vec3(0.); vDrinkView = mat3(viewMatrix) * inverse(mat3(drinkRoot));
  vDrinkEye = isPerspectiveMatrix(projectionMatrix) ? vDrinkAt - (drinkRoot * vec4(cameraPosition, 1.)).xyz : inverse(vDrinkView) * vec3(0., 0., -1.);`
      const back = { value: root.matrixWorld.clone().invert() }
      const draws = batch ? [batch.mesh] : blocks.map(b => b.mesh)
      for (const b of blocks) b.inner.visible = false
      draws.forEach((mesh, i) => {
        const own = i ? coat.clone() : coat, turn = { value: i }
        iceCoats.push(own)
        moving(mesh, own, batch ? 'iceBatch' : 'ice', shader => {
          Object.assign(shader.uniforms, { drinkRoot: back, drinkSelf: turn })
          shader.vertexShader = 'uniform mat4 drinkRoot;\nvarying vec3 vDrinkAt, vDrinkEye, vDrinkOut, vDrinkPart;\nvarying mat3 vDrinkView;\n' + swap(shader.vertexShader, ['#include <project_vertex>', '#include <project_vertex>' + frame])
          shader.fragmentShader = swap(shader.fragmentShader, ['#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\nuniform int drinkSelf;\n' + within], ['#include <aomap_fragment>', `#include <aomap_fragment>
  {
    vec3 iceIn = normalize(vDrinkEye), iceN = normalize(vDrinkOut), iceWay = refract(iceIn, iceN, ${(1 / 1.31).toFixed(5)}), q, s;
    vec2 at = drinkBlock(drinkSelf, vDrinkAt, iceWay, q, s);
    at.x = 0.; at.y = max(at.y, 1e-5);
    float cloud = drinkCloud(drinkSelf, q, s, at), back = pow(1. - clamp(-dot(iceIn, iceN), 0., 1.), 5.);
    vec3 out_ = q + s * at.y, face = sign(s) * step(max(abs(out_).yzx, abs(out_).zxy), abs(out_)), leave = drinkSpin(drinkIceTurn[drinkSelf], drinkEdge(out_, face)), p = vDrinkAt + iceWay * at.y;
    vec3 sky = drinkRoom(vec3(0., 1., 0.), 1.), behind;
    vec3 light = sky * cloud * .85;
    if (p.y > drinkSurface.x + dot(drinkSurface.yz, p.xz)) {
      vec3 on = refract(iceWay, -leave, 1.31);
      if (dot(on, on) < .1) {
        // Turned back inside: once more through the block.
        iceWay = reflect(iceWay, leave);
        at = drinkBlock(drinkSelf, p + iceWay * 1e-5, iceWay, q, s);
        p += iceWay * max(at.y, 0.);
        on = p.y > drinkSurface.x + dot(drinkSurface.yz, p.xz) ? iceWay : vec3(0.);
      }
      light += (1. - cloud) * (dot(on, on) > .1 ? drinkRoom(on, .03) : drinkLight(p, iceWay, sky, behind));
    } else light += (1. - cloud) * drinkLight(p, iceWay, sky, behind);
    // A wet bevel follows the tilted surface even as the cube drops.
    float height = vDrinkAt.y - drinkSurface.x - dot(drinkSurface.yz, vDrinkAt.xz);
    float wet = 1. - smoothstep(.0001, .00085, abs(height));
    light = mix(light, sky * exp(-drinkTake * .012), .09);
    light += wet * (.14 + .26 * back) * sky;
    totalEmissiveRadiance += light * (1. - .018 - .98 * back);
  }`])
          if (batch) {
            shader.vertexShader = `
attribute float drinkIndex;
flat out int drinkSelf;
uniform vec4 drinkIceAt[${uniforms.drinkIceAt.value.length}], drinkIceTurn[${uniforms.drinkIceTurn.value.length}];
uniform float drinkHalf;
vec3 drinkRotate(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
` + swap(shader.vertexShader, ['#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  drinkSelf = int(drinkIndex);
  vec4 orientation = drinkIceTurn[drinkSelf];
  objectNormal = drinkRotate(orientation, objectNormal);`], ['#include <begin_vertex>', `#include <begin_vertex>
  vec4 centre = drinkIceAt[drinkSelf];
  transformed = centre.xyz + drinkRotate(orientation, transformed) * (centre.w / drinkHalf);`])
            shader.fragmentShader = swap(shader.fragmentShader, ['uniform int drinkSelf;', 'flat in int drinkSelf;'])
            delete shader.uniforms.drinkSelf
            shader.uniforms.drinkHalf = { value: blocks[0].half * .985 }
          }
        })
        mesh.onBeforeRender = () => { back.value.copy(root.matrixWorld).invert() }
      })
    }
    if (vesselWall) {
      vesselWall.geometry.setAttribute('uv', originalUV)
      vesselWall.material = material('glass')
      if (handle) {
        handle.geometry.setAttribute('uv', handleUV)
        handle.material = vesselWall.material
      }
    }
    if (streams) streams.visible = false
    root.getObjectByName('Lacing')?.removeFromParent()
    let film = null
    if (net) {
      film = lace(floor)
      const cut = { value: 0 }
      film.userData = { cut }
      film.material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms, { drinkCut: cut })
        shader.vertexShader = 'varying vec3 vLace;\n' + swap(shader.vertexShader, ['#include <begin_vertex>', '#include <begin_vertex>\nvLace = position;'])
        // Only over the foam as it stands now.
        shader.fragmentShader = 'varying vec3 vLace;\nuniform vec3 drinkSurface;\nuniform float drinkCut;\n' + swap(shader.fragmentShader, ['#include <alphatest_fragment>', 'if (vLace.y < drinkSurface.x + dot(drinkSurface.yz, vLace.xz) + drinkCut) discard;\n#include <alphatest_fragment>'])
      }
      film.material.customProgramCacheKey = () => 'drink,lace'
      root.add(film)
    }
    // While it surges the bubbles go down, so their clock runs the other way.
    let last = null, turned = 0
    const motion = sloshing(), slope = new Vector2(), most = now => max(0, (rim - .001 - now) / radius(rim - .001))

    // Keep the absorption and scattered light of each pour. A clear
    // spirit changes how far one sees through the drink as well as its hue.
    const finalTint = uniforms.drinkTint.value.clone(), finalTake = uniforms.drinkTake.value.clone(), finalGlow = uniforms.drinkGlow.value
    // Alpha blending uses the actual framebuffer behind the glass. Neither
    // the liquid nor its live wall needs a scene transmission texture.
    const walls = vesselWall ? [vesselWall, shown.getObjectByName('Handle')].filter(Boolean) : []
    const wallCoat = vesselWall?.material
    // The base reflects a little of the liquid back into the room.
    // Use the current mix and level so an empty glass loses its tint.
    if (wallCoat && radius(floor) > floor) {
      wallCoat.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms, { drinkWidth: { value: radius(rim) } })
        shader.vertexShader = 'varying vec2 foot;\n' + swap(shader.vertexShader, ['#include <begin_vertex>', '#include <begin_vertex>\nfoot = vec2(position.y, length(position.xz));'])
        shader.fragmentShader = 'varying vec2 foot;\nuniform float drinkWidth;\nuniform vec3 drinkTint, drinkSurface;\nuniform vec4 drinkSpan;\n' + swap(shader.fragmentShader,
          ['#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  // Where the glass touches liquid there is no second glass-air
  // reflection. Keep it at the rim, under the floor and on the handle.
  float side = smoothstep(.7, 1.2, foot.x / drinkSpan.x) * (1. - smoothstep(.94, 1., foot.x / drinkSpan.y));
  side *= 1. - smoothstep(1.13, 1.29, foot.y / max(.001, drinkWidth));
  material.specularF90 = mix(1., .12, side);`],
          ['#include <opaque_fragment>', `
  float height = foot.x / drinkSpan.x;
  float full = smoothstep(0., .012, drinkSurface.x - drinkSpan.x);
  float reflection = smoothstep(0., .55, height) * (1. - smoothstep(.6, 1.35, height));
  outgoingLight += .35 * reflection * full * drinkTint;
  #include <opaque_fragment>`])
      }
    }
    let clearWall
    function transparency() {
      const strength = cavity.cup ? 0 : clarity(uniforms.drinkTint.value, uniforms.drinkHaze.value.x)
      const open = strength > 0
      if (liquidCoat.transparent !== open) {
        liquidCoat.transparent = open
        liquidCoat.depthWrite = !open
        liquidCoat.needsUpdate = true
        if (open && walls.length && !clearWall) {
          clearWall = material('glass', { transmission: 0, transparent: true, depthWrite: false, opacity: .045 })
          clearWall.onBeforeCompile = shader => {
            shader.fragmentShader = swap(shader.fragmentShader, ['#include <opaque_fragment>', `
  // Preserve grazing reflections along the rim, foot and handle.
  diffuseColor.a = mix(diffuseColor.a, .82, pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.));
  #include <opaque_fragment>`])
          }
        }
        for (const wall of walls) wall.material = open ? clearWall : wallCoat
      }
      // In clear spirits the scenery shows through ice as well.
      for (const coat of iceCoats) {
        if (coat.transparent !== open) {
          coat.transparent = open
          coat.needsUpdate = true
        }
        coat.opacity = 1 - .47 * strength
      }
      liquidCoat.opacity = 1 - .84 * strength
      // Dissolved gas adds points, not a milky veil.
      uniforms.drinkGlow.value *= 1 - smooth(strength, 0, .5)
    }
    transparency()
    let first = null
    function blend(pour) {
      if (!pour && !first) return
      const amount = pour ? pour.share : 0
      if (pour) {
        const colour = colourOf(pour.colour, 'mix.colour'), body = pour.haze ?? 0
        if (![amount, body].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw RangeError('Expected mix.share and mix.haze from 0 to 1')
        if (!first || first.colour !== colour || first.body !== body) first = {
          colour, body, tint: new Vector3(...new Color(colour).toArray()), take: new Vector3(...absorption(colour, cavity.cup)),
          glow: glowOf(colour, { fizz, haze: body }) * (1 - .47 * deep)
        }
      }
      uniforms.drinkTint.value.lerpVectors(finalTint, first.tint, amount)
      uniforms.drinkTake.value.lerpVectors(finalTake, first.take, amount)
      uniforms.drinkGlow.value = mix(finalGlow, first.glow, amount)
      uniforms.drinkHaze.value.x = mix(haze, first.body, amount)
      transparency()
      if (!pour) first = null
    }
    return function update(seconds, { tilt, level: share = 1, foam: covered = 1, age: stood = age, frost: cold = frost, lace: clings = 1, surge = 0, rush = 0,
      ice: count = ice, offset = 0, garnish: placed = 1, mix: pour, milk = 1 } = {}) {
      for (const [name, value] of [['level', share], ['foam', covered], ['lace', clings], ['surge', surge], ['rush', rush], ['garnish', placed], ['milk', milk]]) if (!Number.isFinite(value) || value < 0 || value > 1) throw RangeError(`Expected ${name} from 0 to 1`)
      if (!Number.isFinite(count) || count < 0 || count > ice) throw RangeError('Expected ice from 0 to ' + ice)
      if (!Number.isFinite(offset)) throw RangeError('Expected offset in metres')
      blend(pour)
      if (uniforms.drinkMilk) uniforms.drinkMilk.value = milk
      const now = mix(floor, level, share), room = most(now)
      root.updateWorldMatrix(true, false)
      if (tilt) slope.set(...tilt).clampLength(0, room)
      else slope.copy(motion.step(root.matrixWorld, seconds, room).tilt)
      const { x, y: z } = slope, stays = covered * (top === 'head' ? headLeft(stood, coarse) * (.3 + .7 * share) : 1)
      // Aged in the still model already, so the shader starts from the whole head.
      uniforms.drinkSpan.value.set(floor, rim, stays, tilt ? 0 : motion.ripple)
      uniforms.drinkSurface.value.set(now, x, z)
      if (surge && last !== null && seconds > last && seconds < Infinity) turned -= 2 * surge * min(.2, seconds - last)
      last = Number.isFinite(seconds) ? seconds : null
      uniforms.drinkTime.value = last === null ? 0 : (seconds + turned) % 600
      uniforms.drinkSurge.value = surge
      uniforms.drinkRush.value = rush
      const there = share > .004
      // In a cup one sees nothing of the drink under a head or crema, so its shader can rest.
      const topped = !!cap && covered > 0
      liquid.visible = there && !(cavity.cup && topped)
      if (cap) cap.visible = there && topped
      uniforms.drinkHaze.value.y = topped ? 1 : 0
      if (ringed) { ringed.visible = there; ringed.position.y = now - level; ringed.rotation.set(-Math.atan(z), 0, Math.atan(x)); ringed.scale.setScalar(min(1, radius(now) / R)) }
      if (film) {
        film.userData.cut.value = thick * .8 * stays
        // As less foam clings, keep only the densest parts of the cutout.
        // Scaling opacity would discard every fragment below half strength.
        film.material.alphaTest = 1 - .5 * clings
        film.visible = clings > 0
      }
      settle(now, x, z, cap ? thick * stays : 0)
      // The ray tracer reads a prefix of each array. Stop before hidden
      // pieces so they cannot refract, and never pass a zero-sized cube.
      uniforms.drinkIce.value = Math.ceil(count)
      batch?.show(uniforms.drinkIce.value)
      blocks.forEach(({ mesh, half }, i) => {
        mesh.visible = i < count
        if (!mesh.visible) return
        const fall = min(1, count - i)
        if (fall < 1) {
          mesh.position.y = mix(drop, mesh.position.y, fall * fall)
          mesh.position.x += offset * (1 - fall)
        }
        uniforms.drinkIceAt.value[i].set(...mesh.position, half * mesh.scale.x * .985)
        uniforms.drinkIceTurn.value[i].set(...mesh.quaternion)
      })
      if (trim) {
        trim.group.visible = placed > 0
        trim.strew?.(placed, drop - now)
        if (placed < 1) for (const { mesh } of trim.balls) mesh.position.y = mix(drop, mesh.position.y, placed * placed)
        uniforms.drinkBalls.value = placed > 0 ? spheres.length : 0
      }
      spheres.forEach((b, i) => uniforms.drinkBallAt.value[i].set(...b.mesh.position, b.r))
      const wet = clamp(cold * (stood ? .35 + .65 * dewed(stood) : 1))
      if (wet && !dew && !cavity.cup) root.add(dew = chill(1))
      if (dew) dew.material.opacity = wet
    }
  }
  return { root, level, inside: { floor, rim, brim, radius }, live, inHand }
}
