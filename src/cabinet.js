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

/** Slide one door on a live cabinet or a reloaded GLB. The index starts at zero, from the left. */
export function slideDoor(root, index, amount) {
  const node = root.getObjectByName('Door' + (index + 1))
  if (!Number.isInteger(index) || index < 0 || !node?.userData.travel || !inside(amount, 0, 1)) throw RangeError('Check door')
  node.position.x = node.userData.closed + amount*node.userData.travel
}

/** A low cabinet in sections side by side, each behind a pair of sliding doors. Returns the root, the doors and the shelves. */
export function cabinet(options = {}) {
  const { width = 2.451, depth = .37, height = 1.2, doors = 'wood,glass,wood', shelves = 2, plinth = .095, colour = 'oak', detail = 'high' } = options
  if (!inside(width, .6, 3.6) || !inside(depth, .28, .6) || !inside(height, .6, 2.2) || !inside(plinth, .04, .2)) throw RangeError('Check size')
  if (typeof doors !== 'string' || !/^(wood|glass)(,(wood|glass)){0,3}$/.test(doors)) throw RangeError('Use one of wood or glass per section, e.g. wood,glass,wood')
  if (!Number.isInteger(shelves) || !inside(shelves, 0, 5)) throw RangeError('Check shelves')
  if (!Object.hasOwn(WOOD, colour) || !['low', 'high'].includes(detail)) throw RangeError('Check finish')
  const kinds = doors.split(','), section = width/kinds.length, open = section - 2*SIDE
  if (!inside(section, .6, 1.2)) throw RangeError('Each section needs 60 to 120 cm')
  const low = detail === 'low', edge = .0009, root = new T.Group(); root.name = 'Cabinet'
  const wood = colour === 'white' ? finish('Wood', WOOD.white, .47) : veneer({ name: 'Wood', low, color: WOOD[colour], sheen: .5 })
  if (wood.map) { const { data } = wood.map.image; for (let i = 0; i < data.length; i++) data[i] += (255 - data[i])*.5 }
  const glass = new T.MeshPhysicalMaterial({ name: 'Glass', color: 0xeef4f1, roughness: .04, transparent: true, opacity: .16, depthWrite: false, side: T.DoubleSide })
  const plastic = finish('Glides', 0x3a3a38, .6), parts = batch(root, low)
  let sheet = 0
  const grain = (g, along) => colour === 'white' ? g : grainUv(g, along, ++sheet, GRAIN)
  const board = (to, w, h, d, x, y, z, along, radius = edge) => grain(to.box(wood, w, h, d, x, y, z, radius), along)

  // The floor of the cabinet lies just above the top of the plinth. Two tracks carry the doors.
  const floor = plinth + .016, ceiling = height - TOP, tall = ceiling - floor, step = (tall - shelves*SHELF)/(shelves + 1)
  if (shelves && step < .15) throw RangeError('Allow at least 15 cm per shelf. Choose fewer shelves or a taller cabinet')
  const face = depth/2, front = face - .005 - DOOR, rear = front - .003 - DOOR, wide = (open + OVERLAP)/2, high = tall - .006
  const back = -depth/2 + .008, deep = rear - .006, places = [], hung = []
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
      const leaf = batch(node, low), at = s*(wide/2 - .03), thin = .01, add = (g, along) => leaf.add(wood, grain(g, along))
      if (kind === 'wood') {
        add(grip(block(wide, high), at, low)(thin).translate(0, 0, DOOR - thin), 'y')
        board(leaf, wide, high, DOOR - thin, 0, 0, (DOOR - thin)/2, 'y', 0)
      } else {
        const stile = s*(wide - FRAME)/2, clear = wide - 2*FRAME
        const outer = grip(block(FRAME, high), at - stile, low)(thin)
        add(outer.translate(stile, 0, DOOR - thin), 'y')
        board(leaf, FRAME, high, DOOR - thin, stile, 0, (DOOR - thin)/2, 'y', 0)
        board(leaf, FRAME, high, DOOR, -stile, 0, DOOR/2, 'y', edge)
        for (const e of [-1, 1]) board(leaf, clear, FRAME, DOOR - .0006, 0, e*(high - FRAME)/2, DOOR/2, 'x', 0)
        leaf.add(glass, new T.PlaneGeometry(clear + .004, high - 2*FRAME + .004).translate(0, 0, DOOR/2))
      }
      leaf.join()
      node.position.set(closed, floor + .003 + high/2, s > 0 ? front : rear)
      node.userData = { closed, travel: -s*(open - wide), kind, section: i }
      root.add(node); hung.push(node)
    }
  })
  parts.join()
  const footprint = { x0: -width/2, x1: width/2, z0: -depth/2, z1: depth/2 }
  root.userData = { footprint, shelves: places }
  return { root, doors: hung, shelves: places, footprint }
}
