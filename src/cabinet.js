import * as T from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { batch, finish } from './loft-parts.js'
import { grainUv, VENEER, veneer } from './veneer.js'

const WOOD = { oak: 0xc69c6b, darkOak: 0x675139, white: 0xf4f4f1 }
export const cabinetColours = Object.keys(WOOD)
// Oak is cut for narrow, straight lines: closer across than the walnut the picture was drawn for.
const GRAIN = [.7/VENEER[0], 2.7/VENEER[1]]
// The upright edges round each opening, the boards, a door and its frame, how far two doors overlap, and the glides under the plinth.
const SIDE = .0285, TOP = .019, SHELF = .018, BACK = .004, DOOR = .018, FRAME = .054, OVERLAP = .045, GLIDE = .004
const inside = (v, a, b) => Number.isFinite(v) && v >= a && v <= b

const block = (w, h) => new T.Shape([[-w/2, -h/2], [w/2, -h/2], [w/2, h/2], [-w/2, h/2]].map(p => new T.Vector2(...p)))
/** An upright oval where the fingers go, as a hole in the front layer of a door. */
function grip(shape, x, low) {
  const r = .009, half = .05 - r, hole = new T.Path()
  hole.absarc(x, half, r, 0, Math.PI)
  hole.absarc(x, -half, r, Math.PI, 2*Math.PI)
  shape.holes.push(hole)
  return depth => mergeVertices(new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: low ? 3 : 8 }))
}

/** Open one door on a live cabinet or a reloaded GLB, by sliding or on its hinges. The index starts at zero, from the left. */
export function slideDoor(root, index, amount) {
  const node = root.getObjectByName('Door' + (index + 1)), { closed, travel, swing } = node?.userData ?? {}
  if (!Number.isInteger(index) || index < 0 || !(travel || swing) || !inside(amount, 0, 1)) throw RangeError('Check door')
  if (swing) node.rotation.set(0, amount*swing, 0)
  else node.position.x = closed + amount*travel
}

// Hinged doors lie flush in one body of boards. They have no grips: a push opens them.
const BOARD = .018, GAP = .0025, LEG = .019, SWING = 1.7

/** A low cabinet in sections side by side, each behind a pair of sliding doors or one hinged door. Returns the root, the doors and the shelves. */
export function cabinet(options = {}) {
  const { width = 2.451, depth = .37, height = 1.2, doors = 'wood,glass,wood', shelves = 2, plinth = .095, opening = 'slide', base = 'plinth', bare = 0, colour = 'oak', detail = 'high' } = options
  if (!inside(width, .6, 3.6) || !inside(depth, .28, .6) || !inside(height, .6, 2.2) || !inside(plinth, .04, .3)) throw RangeError('Check size')
  if (base === 'legs' && opening === 'slide') throw RangeError('Legs need opening: hinge')
  if (!['slide', 'hinge'].includes(opening) || !['plinth', 'legs'].includes(base)) throw RangeError('Check opening and base')
  if (typeof doors !== 'string' || !/^(wood|glass)(,(wood|glass)){0,3}$/.test(doors)) throw RangeError('Use one of wood or glass per section, e.g. wood,glass,wood')
  if (!Number.isInteger(shelves) || !inside(shelves, 0, 5)) throw RangeError('Check shelves')
  if (!Object.hasOwn(WOOD, colour) || !['low', 'high'].includes(detail)) throw RangeError('Check finish')
  const kinds = doors.split(','), section = width/kinds.length, open = section - 2*SIDE, hinge = opening === 'hinge'
  if (!Number.isInteger(bare) || !inside(bare, 0, kinds.length)) throw RangeError('bare is the number of a section without shelves, or 0')
  if (hinge ? !inside(section, .3, .7) : !inside(section, .6, 1.2)) throw RangeError(hinge ? 'Each section needs 30 to 70 cm' : 'Each section needs 60 to 120 cm')
  const low = detail === 'low', edge = .0009, root = new T.Group(); root.name = 'Cabinet'
  const wood = colour === 'white' ? finish('Wood', WOOD.white, .47) : veneer({ name: 'Wood', low, color: WOOD[colour], sheen: .5 })
  if (wood.map) { const { data } = wood.map.image; for (let i = 0; i < data.length; i++) data[i] += (255 - data[i])*.5 }
  const glass = new T.MeshPhysicalMaterial({ name: 'Glass', color: 0xeef4f1, roughness: .04, transparent: true, opacity: .16, depthWrite: false, side: T.DoubleSide })
  const plastic = finish('Glides', 0x3a3a38, .6), parts = batch(root, low)
  let sheet = 0
  const grain = (g, along) => colour === 'white' ? g : grainUv(g, along, ++sheet, GRAIN)
  const board = (to, w, h, d, x, y, z, along, radius = edge) => grain(to.box(wood, w, h, d, x, y, z, radius), along)

  const places = [], hung = []
  // A door in its own frame. Its middle is at x, and its back at z = 0. side is where the grip is.
  function leaf(node, kind, wide, high, side, x = 0, z = 0) {
    const on = batch(node, low), at = side*(wide/2 - .03), thin = .01
    const add = (g, along) => on.add(wood, grain(g, along).translate(x, 0, z)), flat = (w, h, d, px, py, pz, along, radius) => board(on, w, h, d, px, py, pz, along, radius).translate(x, 0, z)
    if (hinge && kind === 'wood') flat(wide, high, DOOR, 0, 0, DOOR/2, 'y', edge)
    else if (kind === 'wood') {
      add(grip(block(wide, high), at, low)(thin).translate(0, 0, DOOR - thin), 'y')
      flat(wide, high, DOOR - thin, 0, 0, (DOOR - thin)/2, 'y', 0)
    } else {
      const stile = side*(wide - FRAME)/2, clear = wide - 2*FRAME
      if (hinge) flat(FRAME, high, DOOR, stile, 0, DOOR/2, 'y', edge)
      else {
        add(grip(block(FRAME, high), at - stile, low)(thin).translate(stile, 0, DOOR - thin), 'y')
        flat(FRAME, high, DOOR - thin, stile, 0, (DOOR - thin)/2, 'y', 0)
      }
      flat(FRAME, high, DOOR, -stile, 0, DOOR/2, 'y', edge)
      for (const e of [-1, 1]) flat(clear, FRAME, DOOR - .0006, 0, e*(high - FRAME)/2, DOOR/2, 'x', 0)
      on.add(glass, new T.PlaneGeometry(clear + .004, high - 2*FRAME + .004).translate(x, 0, z + DOOR/2))
    }
    on.join()
    root.add(node); hung.push(node)
  }
  function stand() {
    if (base === 'plinth') return board(parts, width, plinth - GLIDE, depth, 0, GLIDE + (plinth - GLIDE)/2, 0, 'x')
    // Four round legs, a rail between the two in front and the two behind.
    const x = width/2 - Math.min(.18, width*.15), z = depth/2 - .045
    for (const t of [-1, 1]) {
      for (const s of [-1, 1]) grain(parts.rod(wood, LEG, [s*x, GLIDE, t*z], [s*x, plinth, t*z], low ? 10 : 24), 'y')
      board(parts, 2*x, .025, .018, 0, plinth - .0125, t*z, 'x')
    }
  }
  function hinged() {
    const floor = plinth + BOARD, ceiling = height - BOARD, tall = ceiling - floor, face = depth/2, back = -depth/2 + .008
    const wide = (width - (kinds.length + 1)*BOARD)/kinds.length, deep = face - DOOR - .004
    board(parts, width, BOARD, depth, 0, height - BOARD/2, 0, 'x')
    board(parts, width, BOARD, depth, 0, plinth + BOARD/2, 0, 'x')
    stand()
    for (const s of [-1, 1]) {
      board(parts, BOARD, tall, depth, s*(width - BOARD)/2, floor + tall/2, 0, 'y')
      for (const t of [-1, 1]) {
        const x = base === 'legs' ? width/2 - Math.min(.18, width*.15) : width/2 - .05
        parts.add(plastic, new T.CylinderGeometry(LEG - .001, LEG - .001, GLIDE, low ? 10 : 24).translate(s*x, GLIDE/2, t*(depth/2 - .045)))
      }
    }
    kinds.forEach((kind, i) => {
      const left = -width/2 + BOARD + i*(wide + BOARD), x = left + wide/2, count = i + 1 === bare ? 0 : shelves, step = (tall - count*SHELF)/(count + 1)
      if (count && step < .15) throw RangeError('Allow at least 15 cm per shelf. Choose fewer shelves or a taller cabinet')
      if (i) board(parts, BOARD, tall, deep + depth/2, left - BOARD/2, floor + tall/2, (deep - depth/2)/2, 'y', 0)
      board(parts, wide, tall, BACK, x, floor + tall/2, back, 'y', 0)
      for (let k = 0; k <= count; k++) {
        const y = floor + k*(step + SHELF)
        if (k) board(parts, wide, SHELF, deep - back, x, y - SHELF/2, (deep + back)/2, 'x')
        places.push({ section: i, y, x: [left, left + wide], z: [back + BACK/2, deep], room: step })
      }
      // The last door of several hangs on the right, and the others on the left. Each covers half of a partition.
      const s = i && i === kinds.length - 1 ? 1 : -1, from = left - (i ? BOARD/2 : 0) + GAP/(i ? 2 : 1), to = left + wide + (i < kinds.length - 1 ? BOARD/2 : 0) - GAP/(i < kinds.length - 1 ? 2 : 1)
      const node = new T.Group(); node.name = 'Door' + (i + 1)
      leaf(node, kind, to - from, tall - 2*GAP, -s, -s*(to - from)/2, -DOOR)
      node.position.set(s < 0 ? from : to, floor + tall/2, face)
      node.userData = { swing: s*SWING, kind, section: i }
    })
  }
  function sliding() {
    // The floor of the cabinet lies just above the top of the plinth. Two tracks carry the doors.
    const floor = plinth + .016, ceiling = height - TOP, tall = ceiling - floor, step = (tall - shelves*SHELF)/(shelves + 1)
    if (shelves && step < .15) throw RangeError('Allow at least 15 cm per shelf. Choose fewer shelves or a taller cabinet')
    const face = depth/2, front = face - .005 - DOOR, rear = front - .003 - DOOR, wide = (open + OVERLAP)/2, high = tall - .006
    const back = -depth/2 + .008, deep = rear - .006
    kinds.forEach((kind, i) => {
      const x = (i - (kinds.length - 1)/2)*section, w = section
      board(parts, w, TOP, depth, x, height - TOP/2, 0, 'x')
      board(parts, w, plinth - GLIDE, depth, x, GLIDE + (plinth - GLIDE)/2, 0, 'x')
      for (const s of [-1, 1]) {
        board(parts, SIDE, ceiling - plinth, depth, x + s*(section - SIDE)/2, (ceiling + plinth)/2, 0, 'y')
        for (const z of [-1, 1]) parts.add(plastic, new T.CylinderGeometry(.011, .011, GLIDE, low ? 6 : 12).translate(x + s*(section/2 - .05), GLIDE/2, z*(depth/2 - .05)))
      }
      board(parts, open, floor - plinth, depth - .004, x, (floor + plinth)/2, 0, 'x', 0)
      board(parts, open, tall, BACK, x, floor + tall/2, back, 'y', 0)
      for (let k = 0; k <= shelves; k++) {
        const y = floor + k*(step + SHELF)
        if (k) board(parts, open, SHELF, deep - back, x, y - SHELF/2, (deep + back)/2, 'x')
        places.push({ section: i, y, x: [x - open/2, x + open/2], z: [back + BACK/2, deep], room: step })
      }
      // The right door runs in front. Both are shut when their outer edges meet the sides.
      for (const s of [-1, 1]) {
        const node = new T.Group(), closed = x + s*(open - wide)/2; node.name = 'Door' + (hung.length + 1)
        leaf(node, kind, wide, high, s)
        node.position.set(closed, floor + .003 + high/2, s > 0 ? front : rear)
        node.userData = { closed, travel: -s*(open - wide), kind, section: i }
      }
    })
  }
  if (hinge) hinged(); else sliding()
  parts.join()
  const footprint = { x0: -width/2, x1: width/2, z0: -depth/2, z1: depth/2 }
  root.userData = { footprint, shelves: places }
  return { root, doors: hung, shelves: places, footprint }
}
