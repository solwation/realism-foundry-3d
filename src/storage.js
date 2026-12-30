import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './materials.js'
import { rubberMat } from './rubber-mat.js'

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

// The bar's light falls off down and away from the LED. Store the gradient
// on the liner so the host need not add a light for every fridge.
function liner(half, ceiling, inner, floor) {
  const edge = half - .016
  const walls = [
    slab(-edge, edge, FLOOR, ceiling, BACK, BACK + .005),
    slab(-edge, edge, ceiling, ceiling + .005, BACK, inner),
    slab(-edge, edge, FLOOR, floor, BACK, inner),
    slab(-edge - .004, -edge, FLOOR, ceiling + .005, BACK, inner),
    slab(edge, edge + .004, FLOOR, ceiling + .005, BACK, inner),
  ]
  for (const g of walls) {
    const { position, normal } = g.attributes
    const colors = new Float32Array(3 * position.count)
    for (let i = 0; i < position.count; i++) {
      const high = (position.getY(i) - FLOOR) / (ceiling - FLOOR)
      const deep = (FRONT - position.getZ(i)) / (FRONT - BACK)
      const glow = (.3 + .6 * Math.max(0, high) ** 1.5) * (1 - .35 * deep)
      const facing = .7 + .3 * Math.max(0, normal.getZ(i)) + .15 * Math.max(0, normal.getY(i))
      colors.fill(glow * facing, 3 * i, 3 * i + 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }
  return walls
}

const PULL_INSET = .04

function pull(x, top, low) {
  const y = top - .19, sides = low ? 8 : 20
  const bars = [new THREE.CapsuleGeometry(.009, .282, low ? 2 : 5, sides).translate(x, y, .1)]
  for (const mount of [y - .125, y + .125]) {
    bars.push(new THREE.CylinderGeometry(.007, .007, .1, sides).rotateX(Math.PI / 2).translate(x, mount, .05))
    if (!low) bars.push(new THREE.CylinderGeometry(.012, .012, .006, sides).rotateX(Math.PI / 2).translate(x, mount, .003))
  }
  return bars
}

// A glazed frame in the local coordinates of its right edge, facing +Z.
function panel(part, width, top, metal, paint, pane, low, moving) {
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
  add(part, part.name + 'Pane', [slab(a, b, foot, head, -.021, -.015)], pane)
}

function hardware(door, half, top, metal, seal, low) {
  const start = .01 - half, end = -.008
  const y0 = FLOOR + .006, y1 = top - .006
  add(door, 'Gasket', [
    slab(start, end, y0, y0 + .012, -.035, -.03),
    slab(start, end, y1 - .012, y1, -.035, -.03),
    slab(start, start + .012, y0 + .012, y1 - .012, -.035, -.03),
    slab(end - .012, end, y0 + .012, y1 - .012, -.035, -.03),
  ], seal)
  add(door, 'Handle', pull(PULL_INSET - half, top, low), metal)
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
  const pane = new THREE.MeshStandardMaterial({
    name: 'Glass', color: 0x9fb8c4, roughness: .12, metalness: .2, transparent: true, opacity: .14, depthWrite: false,
  })
  const edge = low ? 0 : .002
  add(root, 'Cabinet', [
    slab(-half, half, 0, FLOOR, -FRONT, FRONT, edge),
    slab(-half, half, top, height, -FRONT, FRONT, edge),
    slab(-half, half, FLOOR, top, -FRONT, BACK),
    slab(-half, -half + .012, FLOOR, top, BACK, inner),
    slab(half - .012, half, FLOOR, top, BACK, inner),
    slab(-half + .012, half - .012, ceiling + .005, top, BACK, inner),
  ], paint)
  add(root, 'Liner', liner(half, ceiling, inner, floor), new THREE.MeshStandardMaterial({
    name: 'Enamel', color: 0x708fa4, vertexColors: true, roughness: .38, emissive: 0x182338,
  }))
  add(root, 'LED', [slab(-half + .026, half - .026, ceiling - .016, ceiling, inner - .03, inner - .012, edge)], light())

  const span = half - .04
  add(root, 'Vent recess', [slab(-span, span, .03, .07, FRONT, FRONT + .001)], seal)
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
  const rails = [], sheets = []
  for (const y of levels.slice(1)) {
    const a = half - .016, z = inner - .01
    sheets.push(slab(-a, a, y - .006, y, BACK + .01, z))
    rails.push(slab(-a, a, y - .01, y, z, z + .006, edge))
    for (const x of [-a, a - .014]) rails.push(slab(x, x + .014, y - .014, y - .006, BACK + .01, z))
  }
  if (sheets.length) {
    add(root, 'Shelves', sheets, new THREE.MeshStandardMaterial({
      name: 'Frosted glass', color: 0xdff0f4, roughness: .24, transparent: true, opacity: .4, depthWrite: false,
    }))
    add(root, 'Runners', rails, material('steel', { metalness: .35 }))
  }
  fixed.position.z = FRONT
  door.position.set(half, 0, FRONT)
  door.rotation.y = open * .7
  panel(fixed, half, top, metal, paint, pane, low, false)
  panel(door, half - .004, top, metal, paint, pane, low, true)
  hardware(door, half, top, metal, seal, low)
  root.add(fixed, door)
  return { root, door, places: layout(root, width, .06, .072, levels, [FRONT - .09, FRONT - .2]) }
}

// A 60 mm worktop and its 6 mm mat. Additional tiers leave 234 mm clear.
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
  // A low single shelf can use the clubhouse’s thinner 30 mm plank.
  const thickness = Math.min(.066, height)
  const boards = [], accents = [], strips = []
  for (const y of levels) {
    boards.push(slab(-half, half, y - thickness, y - .006, -front, front, low ? 0 : .003))
    accents.push(slab(-half, half, y - thickness / 2 - .014, y - thickness / 2 - .004, front - .003, front + .003, low ? 0 : .001))
    if (y >= .07) strips.push(slab(-half + .04, half - .04, y - .068, y - .065, front - .04, front - .029))
    const mat = rubberMat(detail, width, depth, false)
    mat.position.y = y - .006
    root.add(mat)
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
