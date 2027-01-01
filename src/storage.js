import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './materials.js'
import { grainUv, moulding, veneer } from './veneer.js'

function dimensions({ width, height, shelves, finish, detail }, minWidth, minHeight, maxHeight, levels) {
  if (!Number.isFinite(width) || width < minWidth || width > 1.2) throw RangeError('Check width')
  if (!Number.isFinite(height) || height < minHeight || height > maxHeight) throw RangeError('Check height and shelf spacing')
  if (!Number.isInteger(shelves) || shelves < 1 || shelves > levels) throw RangeError('Check shelves')
  if (!['brass', 'steel'].includes(finish) || !['low', 'high'].includes(detail)) throw RangeError('Check finish and detail')
}

function slab(x0, x1, y0, y1, z0, z1, bevel = 0) {
  const size = [x1 - x0, y1 - y0, z1 - z0]
  const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new THREE.BoxGeometry(...size)
  // One normal for each triangle: a blend over an edge narrower than a pixel gives dark dots.
  if (bevel && bevel <= .002) g.computeVertexNormals()
  return g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
}

// Batch by finish within a part. The door must remain independent in a GLB.
function add(parent, name, pieces, surface) {
  const flat = pieces.some(g => !g.index)
  const mesh = new THREE.Mesh(mergeGeometries(pieces.map(g => flat && g.index ? g.toNonIndexed() : g)), surface)
  mesh.name = name
  parent.add(mesh)
}

const lacquer = low => low ? new THREE.MeshStandardMaterial({ name: 'Espresso lacquer', color: 0x32170e, roughness: .36, metalness: .08 })
  : veneer({ name: 'Espresso lacquer', color: 0x3f1e12 })
// A joiner's pieces: the axis of the grain, then the box. Each is cut from its own place in the veneer.
const joined = (low, pieces) => pieces.map(([along, ...box], i) => low ? slab(...box) : grainUv(slab(...box), along, i))
const rubber = () => new THREE.MeshStandardMaterial({ name: 'Rubber', color: 0x201e1c, roughness: .82 })
const light = () => new THREE.MeshStandardMaterial({ name: 'Diffuser', emissive: 0xfff8ec })
const trim = finish => material(finish, { metalness: .88, roughness: .29 })

// Centre whole columns, preserving the bar's pitch and minimum side margin.
function layout(root, width, margin, pitch, levels, rows) {
  const places = []
  const intervals = Math.floor((width - 2 * margin) / pitch + 1e-9)
  levels.forEach((y, shelf) => rows.forEach((z, row) => {
    for (let column = 0; column <= intervals; column++) {
      places.push({ shelf, row, column, x: (column - intervals / 2) * pitch, y, z })
    }
  }))
  root.userData.places = places
  return places
}

const FRONT = .325, BACK = FRONT - .61, FLOOR = .1

// A single convex shell presents one surface from either side. Use vertex
// alpha for the longer optical path along the polished edge. BLEND survives
// export and keeps alpha-blended stock visible behind the pane.
const glass = () => new THREE.MeshStandardMaterial({
  name: 'Polished glass', roughness: .065, metalness: .65, vertexColors: true, transparent: true, depthWrite: false,
})

function plate(width, height, thickness, alpha) {
  const positions = [], colours = [], indices = [], uv = []
  const bevel = Math.min(.003, thickness * .4)
  function ring(z, inset) {
    const x = width / 2 - inset, y = height / 2 - inset
    return [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]
  }
  function quad(corners, tint, opacity) {
    const i = positions.length / 3, colour = new THREE.Color(tint)
    for (const point of corners) {
      positions.push(...point)
      colours.push(colour.r, colour.g, colour.b, opacity)
    }
    uv.push(0, 0, 1, 0, 1, 1, 0, 1)
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  const z = thickness / 2
  const rings = [ring(-z, bevel), ring(bevel - z, 0), ring(z - bevel, 0), ring(z, bevel)]
  quad(rings[0].toReversed(), 0xbadae0, alpha)
  quad(rings[3], 0xbadae0, alpha)
  for (let k = 0; k < 3; k++) {
    const a = rings[k], b = rings[k + 1]
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      quad([a[i], a[j], b[j], b[i]], k === 1 ? 0x379982 : 0x94e3cd, .91)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

// Bake the falloff of the two strip lights and the dark corners into the
// liner. One subdivided back plane is enough, with no additional room lights.
function liner(half, ceiling, inner, floor, low) {
  const edge = half - .016, depth = inner - BACK, columns = low ? 12 : 48
  const back = new THREE.PlaneGeometry(2 * edge, ceiling - floor, columns, 1)
    .translate(0, (floor + ceiling) / 2, BACK + .005)
  const walls = [
    back,
    slab(-edge, edge, ceiling, ceiling + .005, BACK, inner),
    slab(-edge, edge, FLOOR, floor, BACK, inner),
    slab(-edge - .004, -edge, FLOOR, ceiling + .005, BACK, inner),
    slab(edge, edge + .004, FLOOR, ceiling + .005, BACK, inner),
  ]
  for (const g of walls) {
    const { position, normal } = g.attributes
    const colors = new Float32Array(3 * position.count)
    for (let i = 0; i < position.count; i++) {
      const y = (position.getY(i) - FLOOR) / (ceiling - FLOOR)
      const z = (position.getZ(i) - BACK) / depth
      const x = Math.abs(position.getX(i)) / edge
      const halo = Math.exp(-Math.abs(x - .5) * 6)
      const glow = g === back
        ? .095 + .27 * y + .62 * halo - .08 * x ** 6
        : .06 + .18 * y + .2 * z + .20 * Math.max(0, normal.getY(i))
      colors.fill(glow, 3 * i, 3 * i + 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }
  return walls
}

// Seven segments: top, upper right, lower right, bottom, lower left, upper left, middle.
const DIGITS = { 3: [1, 1, 1, 1, 0, 0, 1], 5: [1, 0, 1, 1, 0, 1, 1] }

/** The cold unit at the top of the back wall: a cover with a fan behind a wire guard, an air outlet
 * and a lit thermometer. reach is half its width, top its upper edge. */
function cooling(reach, top, height) {
  const back = BACK + .005, front = BACK + .021, y = top - height / 2
  const fan = Math.min(.056, height / 2 - .008, .44 * reach), side = (reach + fan) / 2, room = (reach - fan) / 2 - .005
  const flat = (w, h, x, at, z) => new THREE.PlaneGeometry(w, h).translate(x, at, z)
  const body = slab(-reach, reach, top - height, top, back, front, .003), { position, normal } = body.attributes, tint = new Float32Array(3 * position.count)
  for (let i = 0; i < position.count; i++) {
    // The strips stand just outside its ends.
    const ends = Math.abs(position.getX(i)) / reach
    tint.fill(.34 + .3 * ends ** 2 + .25 * Math.abs(normal.getX(i)) - .16 * Math.max(0, -normal.getY(i)), 3 * i, 3 * i + 3)
  }
  body.setAttribute('color', new THREE.BufferAttribute(tint, 3))
  const cover = [body], dark = [new THREE.CircleGeometry(fan, 40).translate(0, y, front + .0004)], wires = [], digits = []
  // Five blades, grey in the dark.
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.RingGeometry(.3 * fan, .9 * fan, 5, 1, i * Math.PI * .4, .95).translate(0, y, front + .0008)
    cover.push(blade.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3 * blade.attributes.position.count).fill(.045), 3)))
  }
  for (const r of [.28, .46, .64, .82, 1]) wires.push(new THREE.RingGeometry(r * fan - .0011, r * fan + .0011, 40).translate(0, y, front + .004))
  for (let i = 0; i < 4; i++) wires.push(flat(2 * fan, .0022, 0, 0, 0).rotateZ(i * Math.PI / 4).translate(0, y, front + .0035))
  wires.push(new THREE.CircleGeometry(.14 * fan, 16).translate(0, y, front + .0045))
  for (let at = top - .018; at > top - height + .014; at -= .011) dark.push(flat(2 * room, .0055, side, at, front + .0004))
  // The thermometer shows 3.5 degrees.
  const w = Math.min(.05, 2 * room), size = w / .05
  dark.push(slab(-side - w / 2, -side + w / 2, y - .014 * size, y + .014 * size, front, front + .004, .001))
  const lit = (x, at, wide, tall) => digits.push(flat(wide * size, tall * size, -side + x * size, y + at * size, front + .0044))
  for (const [digit, x] of [[3, -.011], [5, .003]]) {
    [[0, .007], [.0038, .0035], [.0038, -.0035], [0, -.007], [-.0038, -.0035], [-.0038, .0035], [0, 0]].forEach(([dx, dy], k) => {
      if (DIGITS[digit][k]) lit(x + dx, dy, dx ? .0014 : .0062, dx ? .0056 : .0014)
    })
  }
  lit(-.004, -.007, .0016, .0016)
  for (const [dx, dy, wide, tall] of [[0, .0018, .0036, .0009], [0, -.0018, .0036, .0009], [.0018, 0, .0009, .0036], [-.0018, 0, .0009, .0036]]) lit(.0135 + dx, .0058 + dy, wide, tall)
  return { cover, dark, wires, digits }
}

const PULL_INSET = .04

function pull(x, top, low) {
  const y = top - .19, sides = low ? 8 : 20
  const bars = [new THREE.CapsuleGeometry(.009, .282, low ? 2 : 5, sides).translate(x, y, .1)]
  for (const mount of [y - .125, y + .125]) {
    // The frame and grip cover both ends of each mount.
    bars.push(new THREE.CylinderGeometry(.007, .007, .1, sides, 1, low).rotateX(Math.PI / 2).translate(x, mount, .05))
    if (!low) bars.push(new THREE.CylinderGeometry(.012, .012, .006, sides).rotateX(Math.PI / 2).translate(x, mount, .003))
  }
  return bars
}

// A glazed frame in the local coordinates of its right edge, facing +Z.
function panel(part, width, top, metal, paint, pane, seal, low, moving) {
  const a = -width + .045, b = -.045, foot = FLOOR + .065, head = top - .045
  const bevel = low ? 0 : .002
  add(part, part.name + 'Frame', joined(low, [
    ['y', -width, a, FLOOR, top, -.03, 0, bevel],
    ['y', b, moving ? -.002 : 0, FLOOR, top, -.03, 0, bevel],
    ['x', a, b, FLOOR, foot, -.03, 0, bevel],
    ['x', a, b, head, top, -.03, 0, bevel],
  ]), paint)
  // Index the rounded trim so it can share a mesh with the indexed pull.
  const bead = [
    slab(a, a + .008, foot, head, -.015, .002, bevel),
    slab(b - .008, b, foot, head, -.015, .002, bevel),
    slab(a + .008, b - .008, foot, foot + .008, -.015, .002, bevel),
    slab(a + .008, b - .008, head - .008, head, -.015, .002, bevel),
  ].map(g => g.index ? g : mergeVertices(g))
  // Hosts batch the fixed trim as one piece and use Door/Handle for the grip.
  if (!moving) bead.push(...pull(-PULL_INSET, top, low))
  add(part, part.name + 'Bead', bead, metal)
  // The dark lip sits between the metal bead and the 6 mm pane.
  const left = a + .008, right = b - .008, bottom = foot + .008, high = head - .008, lip = .006
  const gasket = [
    slab(left, right, bottom, bottom + lip, -.026, -.007),
    slab(left, right, high - lip, high, -.026, -.007),
    slab(left, left + lip, bottom + lip, high - lip, -.026, -.007),
    slab(right - lip, right, bottom + lip, high - lip, -.026, -.007),
  ]
  if (moving) {
    const start = .006 - width, end = -.008
    const y0 = FLOOR + .006, y1 = top - .006
    // A soft fold between two ribs, which closes the gap to the cabinet.
    if (!low) gasket.push(moulding(end - start, y1 - y0, [[0, -.03], [.001, -.034], [.0045, -.035], [.0065, -.032], [.0085, -.032], [.0105, -.035], [.014, -.034], [.015, -.03]])
      .rotateX(Math.PI / 2).translate((start + end) / 2, (y0 + y1) / 2, 0))
    else gasket.push(
      slab(start, end, y0, y0 + .012, -.035, -.03),
      slab(start, end, y1 - .012, y1, -.035, -.03),
      slab(start, start + .012, y0 + .012, y1 - .012, -.035, -.03),
      slab(end - .012, end, y0 + .012, y1 - .012, -.035, -.03),
    )
  }
  add(part, moving ? 'Gasket' : 'FixedGasket', gasket, seal)
  const sheet = plate(right - left - 2 * lip, high - bottom - 2 * lip, .006, .17)
  add(part, part.name + 'Pane', [sheet.translate((a + b) / 2, (foot + head) / 2, -.018)], pane)
}

/** Under-counter display fridge. The bottom deck counts as the first shelf. */
export function fridge({
  width = .84, height = .88, shelves = 3, finish = 'brass', open = 0, detail = 'high'
} = {}) {
  dimensions({ width, height, shelves, finish, detail }, .55, .68, 1.2, 4)
  if (!Number.isFinite(open) || open < 0 || open > 1) throw RangeError('Check open')
  const root = new THREE.Group(), fixed = new THREE.Group(), door = new THREE.Group()
  root.name = 'Fridge'
  fixed.name = 'Fixed'
  door.name = 'Door'
  const half = width / 2, top = height - .04, inner = FRONT - .035
  const ceiling = top - .02, floor = FLOOR + .01, low = detail === 'low'
  const metal = trim(finish), paint = lacquer(low), seal = rubber()
  const pane = glass()
  const edge = low ? 0 : .002
  add(root, 'Cabinet', joined(low, [
    ['x', -half, half, 0, FLOOR, -FRONT, FRONT, edge],
    ['x', -half, half, top, height, -FRONT, FRONT, 1.5 * edge],
    ['x', -half, half, FLOOR, top, -FRONT, BACK],
    ['y', -half, -half + .012, FLOOR, top, BACK, inner],
    ['y', half - .012, half, FLOOR, top, BACK, inner],
    // Centre stop behind the 4 mm door gap.
    ['y', -.008, .008, floor, ceiling, inner - .006, inner],
    ['x', -half + .012, half - .012, ceiling + .005, top, BACK, inner],
  ]), paint)
  // Keep the taller bottle bay of the original three-level layout.
  const levels = Array.from({ length: shelves }, (_, i) =>
    floor + (ceiling - floor) * (shelves === 3 ? [0, 26 / 71, 47 / 71][i] : i / shelves))
  // Where the bay is high enough the cold unit hangs low, for people who look down into it.
  const bay = ceiling - levels.at(-1), tall = Math.min(.15, bay - .04)
  const cold = low ? null : cooling((half - .016) / 2 - .035, ceiling - Math.min(.07, bay - tall - .02), tall)
  add(root, 'Liner', [...liner(half, ceiling, inner, floor, low), ...cold?.cover ?? []], new THREE.MeshStandardMaterial({
    name: 'Enamel', color: 0x91a7af, vertexColors: true, roughness: .38, emissive: 0x233640,
  }))
  const lights = [slab(-half + .026, half - .026, ceiling - .016, ceiling, inner - .03, inner - .012, edge)]
  const rails = [], vents = []
  for (const side of [-1, 1]) {
    const x = side * (half - .016) / 2
    rails.push(slab(x - .012, x + .012, floor, ceiling, BACK + .005, BACK + .011, edge))
    // Air returns on either side of the light channels.
    for (let i = 0; i < (low ? 2 : 4); i++) {
      const y = ceiling - .075 - i * .011
      const centre = 1.48 * x
      vents.push(slab(centre - .24 * Math.abs(x), centre + .24 * Math.abs(x), y, y + .005, BACK + .005, BACK + .01))
    }
    // The channel's lips stand out on both sides of the diffuser.
    if (!low) for (const lip of [-.0115, .0115]) rails.push(slab(x + lip - .0008, x + lip + .0008, floor, ceiling, BACK + .011, BACK + .017))
    lights.push(slab(x - .007, x + .007, floor + .014, ceiling - .014, BACK + .011, BACK + .014))
  }
  if (cold) {
    lights.push(...cold.digits)
    vents.push(...cold.dark)
    rails.push(...cold.wires)
  }
  add(root, 'LED', lights, light())

  const span = half - .04
  add(root, 'Vent recess', [...vents, slab(-span, span, .03, .07, FRONT, FRONT + .001)], seal)
  const fins = []
  for (let i = 0; i <= 4; i++) {
    const y = .03 + i * .009
    fins.push(slab(-span, span, y, y + .004, FRONT + .001, FRONT + .005, edge / 2))
  }
  for (const x of [-span, span]) fins.push(slab(x - .002, x + .002, .03, .07, FRONT, FRONT + .005))
  add(root, 'Grille', fins, metal)

  const sheets = []
  for (const y of levels.slice(1)) {
    const a = half - .016, z = inner - .01
    const back = BACK + .016
    sheets.push(plate(2 * a, z - back, .006, .23).rotateX(-Math.PI / 2).translate(0, y - .003, (z + back) / 2))
    for (const x of [-a, a - .014]) rails.push(slab(x, x + .014, y - .014, y - .006, BACK + .01, z))
  }
  if (sheets.length) add(root, 'Shelves', sheets, pane)
  add(root, 'Runners', rails, material('steel', { metalness: .35 }))
  fixed.position.z = FRONT
  door.position.set(half, 0, FRONT)
  door.rotation.y = open * .7
  panel(fixed, half, top, metal, paint, pane, seal, low, false)
  panel(door, half - .004, top, metal, paint, pane, seal, low, true)
  add(door, 'Handle', pull(PULL_INSET - half, top, low), metal)
  root.add(fixed, door)
  return { root, door, places: layout(root, width, .06, .072, levels, [FRONT - .09, FRONT - .2]) }
}

// A 54 mm frame and its 12 mm plate. Additional tiers leave 234 mm clear.
export function shelfHeight(shelves = 1, minimum = false) {
  if (minimum && shelves === 1) return .036
  return .066 + (shelves - 1) * (minimum ? .18 : .3)
}

/** The bar's clean glass station. Taller units stand on four metal posts. */
export function glassShelf({
  width = .95, height = null, shelves = 1, finish = 'brass', detail = 'high'
} = {}) {
  if (height === null) height = shelfHeight(shelves)
  dimensions({ width, height, shelves, finish, detail }, .32, shelfHeight(shelves, true), .95, 3)
  const root = new THREE.Group()
  root.name = 'GlassShelf'
  const half = width / 2, depth = .305, front = depth / 2, low = detail === 'low'
  const levels = Array.from({ length: shelves }, (_, i) =>
    shelves === 1 ? height : .066 + (height - .066) * i / (shelves - 1))
  // The shallowest single frame still carries the full 12 mm plate.
  const thickness = Math.min(.066, height)
  const boards = [], accents = [], strips = [], pane = glass()
  for (const y of levels) {
    const edge = low ? 0 : .002, underside = y - .012, base = y - thickness
    // Open frame. Keep the worktop footprint and the Base contact points
    // that bar hosts read for their own inlay and stock.
    for (const side of [-1, 1]) {
      const z = side * (front - .021), x = side * (half - .015)
      boards.push(['x', -half, half, base, underside, z - .021, z + .021, edge])
      boards.push(['z', x - .015, x + .015, base, underside, .042 - front, front - .042, edge])
    }
    accents.push(slab(-half, half, base + .007, base + .016, front - .003, front + .003, low ? 0 : .001))
    if (y >= .07) strips.push(slab(-half + .04, half - .04, y - .068, y - .065, front - .04, front - .029))
    const sheet = plate(width, depth, .012, .29).rotateX(-Math.PI / 2).translate(0, y - .006, 0)
    add(root, 'Base', [sheet], pane)
  }
  if (strips.length) add(root, 'Underlights', strips, light())
  let base = 0
  for (const level of levels) {
    const top = level - thickness
    if (top > base) {
      for (const x of [.013 - half, half - .013]) {
        for (const z of [.013 - front, front - .013]) {
          accents.push(new THREE.CylinderGeometry(.009, .009, top - base, low ? 8 : 20).translate(x, (base + top) / 2, z))
          if (!low && top - base >= .012) for (const y of [base + .003, top - .003]) {
            accents.push(new THREE.CylinderGeometry(.012, .012, .006, 20).translate(x, y, z))
          }
        }
      }
    }
    base = level
  }
  add(root, 'Worktops', joined(low, boards), lacquer(low))
  add(root, 'Fittings', accents, trim(finish))
  return { root, places: layout(root, width, .055, .105, levels, [.0975, -.0025, -.0975]) }
}
