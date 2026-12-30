import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './materials.js'

function dimensions({ width, height, shelves, finish, detail }, minWidth, minHeight, maxHeight, levels) {
  if (!Number.isFinite(width) || width < minWidth || width > 1.2) throw RangeError('Check width')
  if (!Number.isFinite(height) || height < minHeight || height > maxHeight) throw RangeError('Check height and shelf spacing')
  if (!Number.isInteger(shelves) || shelves < 1 || shelves > levels) throw RangeError('Check shelves')
  if (!['brass', 'steel'].includes(finish) || !['low', 'high'].includes(detail)) throw RangeError('Check finish and detail')
}

function slab(x0, x1, y0, y1, z0, z1, bevel = 0) {
  const size = [x1 - x0, y1 - y0, z1 - z0]
  const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new THREE.BoxGeometry(...size)
  return g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
}

// Batch by finish within a part. The door must remain independent in a GLB.
function add(parent, name, pieces, surface) {
  const flat = pieces.some(g => !g.index)
  const mesh = new THREE.Mesh(mergeGeometries(pieces.map(g => flat && g.index ? g.toNonIndexed() : g)), surface)
  mesh.name = name
  parent.add(mesh)
}

const lacquer = () => new THREE.MeshStandardMaterial({ name: 'Espresso lacquer', color: 0x32170e, roughness: .36, metalness: .08 })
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
  // The flat liner has a linear vertical gradient. Only the ribbed one needs extra rows.
  const back = new THREE.PlaneGeometry(2 * edge, ceiling - floor, columns, low ? 1 : 8)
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
      // Shallow pressed ribs on the cold plate catch the strip lights.
      if (g === back && !low && i % (columns + 1) % 4 === 2) position.setZ(i, BACK + .009)
      colors.fill(glow, 3 * i, 3 * i + 3)
    }
    if (g === back && !low) g.computeVertexNormals()
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }
  return walls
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
  add(part, part.name + 'Frame', [
    slab(-width, a, FLOOR, top, -.03, 0, bevel),
    slab(b, moving ? -.002 : 0, FLOOR, top, -.03, 0, bevel),
    slab(a, b, FLOOR, foot, -.03, 0, bevel),
    slab(a, b, head, top, -.03, 0, bevel),
  ], paint)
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
    gasket.push(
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
  const metal = trim(finish), paint = lacquer(), seal = rubber()
  const pane = glass()
  const edge = low ? 0 : .002
  add(root, 'Cabinet', [
    slab(-half, half, 0, FLOOR, -FRONT, FRONT, edge),
    slab(-half, half, top, height, -FRONT, FRONT, edge),
    slab(-half, half, FLOOR, top, -FRONT, BACK),
    slab(-half, -half + .012, FLOOR, top, BACK, inner),
    slab(half - .012, half, FLOOR, top, BACK, inner),
    // Centre stop behind the 4 mm door gap.
    slab(-.008, .008, floor, ceiling, inner - .006, inner),
    slab(-half + .012, half - .012, ceiling + .005, top, BACK, inner),
  ], paint)
  add(root, 'Liner', liner(half, ceiling, inner, floor, low), new THREE.MeshStandardMaterial({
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
    lights.push(slab(x - .007, x + .007, floor + .014, ceiling - .014, BACK + .011, BACK + .014))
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

  // Keep the taller bottle bay of the original three-level layout.
  const levels = Array.from({ length: shelves }, (_, i) =>
    floor + (ceiling - floor) * (shelves === 3 ? [0, 26 / 71, 47 / 71][i] : i / shelves))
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
      boards.push(slab(-half, half, base, underside, z - .021, z + .021, edge))
      boards.push(slab(x - .015, x + .015, base, underside, .042 - front, front - .042, edge))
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
  add(root, 'Worktops', boards, lacquer())
  add(root, 'Fittings', accents, trim(finish))
  return { root, places: layout(root, width, .055, .105, levels, [.0975, -.0025, -.0975]) }
}
