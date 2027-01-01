import { textile } from './finishes.ts'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './materials.js'
import { cushions } from './cushions.js'
import { wearSeat, wearRing, wearLegs } from './wear.js'
import { grainUv, veneer } from './veneer.js'

function range(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max) throw RangeError('Check ' + label)
}

function add(root, name, geometry, surface) {
  const mesh = new THREE.Mesh(Array.isArray(geometry) ? mergeGeometries(geometry) : geometry, surface)
  mesh.name = name
  root.add(mesh)
  return mesh
}

function turn(profile, sides) {
  return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides)
}

// Pack the finish's green roughness channel with full blue. GLB can then
// use the same pixels for both maps and retain the material's metalness.
function surface(name, low, options) {
  const m = material(name, { resolution: low ? 0 : 128, ...options })
  if (m.roughnessMap) {
    const { data } = m.roughnessMap.image
    for (let i = 2; i < data.length; i += 4) data[i] = 255
    m.metalnessMap = m.roughnessMap
  }
  return m
}

function finishes(detail, metal, upholstery) {
  if (!['low', 'high'].includes(detail) || !['brass', 'steel'].includes(metal)) throw RangeError('Check detail and metal')
  const low = detail === 'low'
  const trim = surface(metal, low, { metalness: .92 })
  // A dark stain leaves the lines of the wood to be seen, also where it shines.
  const wood = low ? surface('walnut', low, { color: 0x351b14 }) : veneer({ name: 'walnut', color: 0x432818, sheen: .34 })
  const options = { oxblood: 0x5a1d16, wine: 0x611527, green: 0x125049 }
  if (upholstery === undefined) return { low, trim, wood }
  if (!Object.hasOwn(options, upholstery)) throw RangeError('Check upholstery')
  const cloth = surface('velvet', low, {
    name: upholstery, color: options[upholstery], vertexColors: true,
    roughness: upholstery === 'oxblood' ? .48 : low ? .8 : 1,
  })
  return { low, trim, wood, cloth }
}

/** Velvet on a part: dark where it faces you, and lighter where you look along the pile. */
function nap(mesh) {
  const own = !mesh.material.isMeshPhysicalMaterial
  textile(mesh, 'pile')
  if (!own) return
  const m = mesh.material
  m.sheen = 1
  m.sheenRoughness = .3
  m.sheenColor.copy(m.color).lerp(new THREE.Color(1, .92, .88), .05)
  m.color.multiplyScalar(.62)
}

const bell = x => Math.exp(-x * x)
// A fixed number from 0 to 1 for a place, so that no two folds are alike.
const odd = k => { const s = Math.sin(k * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }

function tone(geometry, shade) {
  const p = geometry.attributes.position
  const rgb = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const value = shade(p.getX(i), p.getY(i), p.getZ(i))
    rgb.fill(value, i * 3, i * 3 + 3)
  }
  return geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
}

function rod(a, b, r0, r1, sides) {
  const dir = b.clone().sub(a)
  return new THREE.CylinderGeometry(r1, r0, dir.length(), sides)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
}

/** How deep the cover is folded, 0 to 1, at a turn round the seat and a height over its base. */
function gathers(around) {
  const folds = Array.from({ length: 46 }, (_, k) => ({ at: (k + .7 * odd(k)) / 46 * 2 * Math.PI, wide: .012 + .016 * odd(k + 100), deep: .35 + .65 * odd(k + 200), high: .008 + .03 * odd(k + 300) ** 1.5 }))
  return (turn, y) => {
    // They start at the nails at .032 and run out over the swell. Under the nails they are short.
    const up = y - .032
    let most = 0
    for (const { at, wide, deep, high } of folds) {
      const off = Math.atan2(Math.sin(turn - at), Math.cos(turn - at))
      if (Math.abs(off) < 3 * wide) most = Math.max(most, deep * bell(off / wide) * bell(up / (up > 0 ? high : .014)))
    }
    return most
  }
}

// Presses the folds into the lathe and takes its normals from the new shape, joined where it meets itself.
function gather(pad, fold, rows, scale) {
  const { position: p, normal } = pad.attributes, last = p.count - rows
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z)
    if (!r) continue
    const depth = .0026 * fold(Math.atan2(z, x), y)
    p.setXYZ(i, x * (1 - depth / r), y - .4 * depth * (y > .032), z * (1 - depth / r))
  }
  for (let j = 0; j < rows; j++) p.setXYZ(last + j, p.getX(j), p.getY(j), p.getZ(j))
  const poles = [0, rows - 1].map(j => [j, normal.getY(j)])
  pad.computeVertexNormals()
  const n = new THREE.Vector3(), m = new THREE.Vector3()
  for (let j = 0; j < rows; j++) {
    n.fromBufferAttribute(normal, j).add(m.fromBufferAttribute(normal, last + j)).normalize()
    for (const i of [j, last + j]) normal.setXYZ(i, n.x, n.y, n.z)
  }
  for (const [j] of poles) for (let i = j; i < p.count; i += rows) normal.setXYZ(i, 0, j ? 1 : -1, 0)
}

export function stool({
  height = .76, radius = .188, upholstery = 'oxblood', metal = 'brass', wear = .5, detail = 'high'
} = {}) {
  range(height, .52, .9, 'height')
  range(radius, .15, .26, 'radius')
  range(wear, 0, 1, 'wear')
  const { low, trim, wood, cloth } = finishes(detail, metal, upholstery)
  const root = new THREE.Group()
  root.name = 'Stool'
  const around = low ? 24 : 144, sides = low ? 8 : 16, scale = radius / .188
  const hoop = (r, tube, y) => new THREE.TorusGeometry(r, tube, low ? 4 : 8, low ? 24 : 72)
    .rotateX(Math.PI / 2).translate(0, y, 0)
  // Rolled leather, with the fine shoulder of the round velvet seat.
  const profile = [[0, 0], [.168, 0], [.182, .012], [.188, .036], [.181, .06], [.15, .076], [.08, .081], [0, .082]]
  if (!low) {
    // One round swell from the nails to the middle, and a smaller one under them.
    profile.splice(1)
    for (let k = 0; k <= 5; k++) { const a = k / 5 * Math.PI / 2; profile.push([.161 + .027 * Math.sin(a), .032 * (1 - Math.cos(a))]) }
    for (let k = 1; k <= 14; k++) { const a = k / 14 * Math.PI / 2; profile.push([.188 * Math.cos(a) ** .68, .032 + .05 * Math.sin(a) ** .68]) }
    profile[profile.length - 1] = [0, .082]
  }
  const pad = turn(profile, around).scale(scale, 1, scale)
  const fold = low ? () => 0 : gathers(around)
  if (!low) gather(pad, fold, profile.length, scale)
  tone(pad, (x, y, z) => (.72 + .28 * (1 - Math.hypot(x, z) / radius)) * (1 - .3 * fold(Math.atan2(z, x), y)))
  if (wear) wearSeat(pad, cloth, { wear, scale, low, leather: upholstery === 'oxblood' })
  const cushion = add(root, 'Cushion', pad.translate(0, height - .082, 0), cloth)
  if (!low && upholstery !== 'oxblood') nap(cushion)
  const beads = [hoop(.187 * scale, .0035, height - .05)]
  if (!low) {
    for (let i = 0; i < 72; i++) {
      const a = i * Math.PI / 36
      beads.push(new THREE.SphereGeometry(.005, 10, 4, 0, 2 * Math.PI, 0, Math.PI / 2).rotateZ(-Math.PI / 2).rotateY(-a)
        .translate(radius * Math.cos(a), height - .05, radius * Math.sin(a)))
    }
  }
  add(root, 'Nailheads', beads, trim)
  // A turned plate, with a bead under the cushion and a hollow below it.
  const plate = [[0, 0], [.142, 0], [.147, .002], [.149, .006], [.15, .011], [.153, .015], [.158, .018], [.163, .019], [.1665, .0215], [.1665, .0265], [.164, .03], [0, .03]]
  const legs = [low ? new THREE.CylinderGeometry(.165 * scale, .155 * scale, .03, around).translate(0, height - .097, 0)
    : turn(plate, 72).scale(scale, 1, scale).translate(0, height - .112, 0)]
  const ferrules = []
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2
    const at = (r, y) => new THREE.Vector3(r * scale * Math.cos(a), y, r * scale * Math.sin(a))
    legs.push(rod(at(.115, height - .11), at(.17, .012), .016, .012, sides))
    ferrules.push(rod(at(.17, 0), at(.17, .03), .014, .014, sides))
  }
  if (!low && wear) wearLegs(legs, wood, wear)
  else if (!low) for (const [k, { attributes: { uv } }] of legs.entries()) {
    // Along each leg and round the plate, and back again across the wood, so that it meets itself.
    for (let i = 0; i < uv.count; i++) {
      const [along, across] = k ? [1 - uv.getY(i), uv.getX(i)] : [uv.getX(i), uv.getY(i)]
      uv.setXY(i, k ? .4 * along + .23 * k : 1.2 * Math.abs(2 * along - 1), .1 * (k ? Math.abs(2 * across - 1) : across) + .17 * k)
    }
  }
  add(root, 'Frame', legs, wood)
  add(root, 'Ferrules', ferrules, trim)
  const ring = { radius: .1446 * scale, y: .3 * height / .76, tube: .009 }
  const tread = hoop(ring.radius, ring.tube, ring.y)
  add(root, 'FootRing', tread, wear ? wearRing(tread, trim, { wear, low }) : trim)
  const feet = [-1, 1].map(side => [side * ring.radius / 2, ring.y + ring.tube, ring.radius * Math.sqrt(3) / 2])
  const seats = [{ seat: [0, height, 0], feet }]
  Object.assign(root.userData, { seats, ring })
  return { root, seats, ring }
}

const STAND = [
  [0, 0], [.25, 0], [.249, .02], [.241, .03], [.176, .0355], [.168, .0395], [.16, .0375],
  [.113, .043], [.07, .058], [.046, .091], [.038, .16], [.032, .72],
]

export function loungeTable({ height = .764, radius = .39, metal = 'brass', detail = 'high' } = {}) {
  range(height, .5, .95, 'height')
  range(radius, .25, .6, 'radius')
  const { low, trim, wood } = finishes(detail, metal)
  const root = new THREE.Group()
  root.name = 'LoungeTable'
  const sides = low ? 24 : 80, top = height - .048, scale = radius / .39
  const stand = turn(STAND.map(([r, y]) => [r * scale, y === .72 ? top + .004 : y]), sides)
  // The foot shows a dull arc where shoes rub against the turned metal.
  tone(stand, (x, y, z) => {
    const out = Math.hypot(x, z) / scale, round = Math.atan2(z, x)
    if (y > .05 || out < .1) return 1
    const wear = 1 - .22 * Math.max(0, 1 - Math.abs(out - .2) / .08) * (.5 + .5 * Math.sin(2 * round))
    return low ? wear * (.36 + .48 * Math.abs(Math.cos(round + .6)) ** 3 + .08 * (1 + Math.sin(5 * round))) : wear
  })
  trim.vertexColors = true
  const band = turn([[radius, .018], [radius + .001, .018], [radius + .001, .039], [radius, .039]], sides)
  tone(band, () => 1)
  add(root, 'Band', band.translate(0, top, 0), trim)
  add(root, 'Stand', stand, trim)
  const board = turn([[0, 0], [radius - .006, 0], [radius, .012], [radius, .044],
    ...low ? [[radius - .001, .047]] : [[radius - .0003, .0458], [radius - .0012, .0471], [radius - .0025, .0478]],
    [radius - .004, .048], ...low ? [] : [[radius - .009, .048], [radius - .018, .048]], [0, .048]], sides)
  if (low) {
    const { position, uv } = board.attributes
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, position.getX(i) / (radius * 2) + .5, position.getZ(i) / (radius * 2) + .5)
    }
  } else {
    grainUv(board, 'x', 2)
    // Sleeves and glasses have worn the stain from the edge, more in some places than in others.
    const stain = .5
    tone(board, (x, y, z) => {
      const round = Math.atan2(z, x), worn = bell((Math.hypot(x, z) - radius + .001) / .007) * (y > .03)
      return stain + (1 - stain) * worn * (.6 + .25 * Math.sin(2 * round + 1) + .15 * Math.sin(7 * round) * Math.sin(3 * round))
    })
    wood.vertexColors = true
    wood.color.multiplyScalar(1 / stain)
  }
  add(root, 'Top', board.translate(0, top, 0), wood)
  const surface = { y: height, radius: radius - .004 }
  root.userData.surface = surface
  return { root, surface }
}

// One upholstered roll of the back, with its two buttons.
function channels(height) {
  const rise = height - .45, lean = y => (.68 - y) * .2 - .246, buttons = [.25, .49]
  // More rows and columns at the buttons, and few behind.
  const rows = [0, .05, .11, .16, .195, .22, .237, .25, .263, .28, .305, .345, .395, .435, .46, .477, .49, .503, .52, .545, .575, .605, .63, .65, .664, .673, .678, .68]
  const turns = [-90, -72, -56, -42, -30, -20, -11, -4, 4, 11, 20, 30, 42, 56, 72, 90, 130, 180, 230].map(a => a * Math.PI / 180)
  // The radius at a height: fuller in the middle, and round over the top.
  const wide = y => {
    const s = Math.max(0, (y - .585) / .095)
    return (.11 + .012 * Math.sin(Math.PI * Math.min(1, (y + .05) / .75))) * Math.sqrt(Math.max(0, 1 - s ** 2.4))
  }
  const dent = (x, y) => {
    let depth = 0
    for (const [k, at] of buttons.entries()) {
      const dy = y - at, d = Math.hypot(x, dy), a = Math.atan2(dy, x)
      // The button draws the cloth in, and folds run from it to the sides and up and down.
      depth += .017 * bell(d / .02) + .011 * Math.exp(-d / .045)
      depth += .0016 * Math.cos(4 * a + .5 * k - .3) * bell((d - .036) / .018)
      depth += .0035 * bell(dy / .011) * Math.min(1, Math.abs(x) / .03) * bell(x / .08)
    }
    return depth
  }
  const point = (a, y, out) => {
    const r = wide(y), x = r * Math.sin(a), front = Math.max(0, Math.cos(a))
    return out.set(x, .45 + rise * y / .68, r * Math.cos(a) + lean(y) - (r > .03 ? dent(x, y) * front ** .5 : 0))
  }
  const position = [], normal = [], color = [], uv = [], index = [], p = new THREE.Vector3(), q = p.clone(), u = p.clone(), v = p.clone(), e = 1e-4
  for (const y of rows) for (const a of [...turns, turns[0] + 2 * Math.PI]) {
    point(a, y, p)
    position.push(p.x, p.y, p.z)
    const at = Math.min(y, .6799)
    point(a + e, at, u).sub(point(a - e, at, q))
    point(a, Math.min(.68, at + e), v).sub(point(a, at - e, q))
    u.cross(v).normalize()
    normal.push(...(y === .68 ? [0, 1, 0] : u.toArray()))
    // The pile opens round a button and shows its light side there. Down in the seams it is dark.
    let shade = .5 + .5 * Math.max(0, Math.cos(a)) ** .6
    for (const button of buttons) {
      const d = Math.hypot(p.x, y - button)
      if (Math.cos(a) > 0) shade *= 1 - .5 * bell(d / .015) + .16 * bell((d - .042) / .016)
    }
    shade *= .55 + .45 * Math.min(1, y / .16)
    shade = Math.min(1, .92 * shade)
    color.push(shade, shade, shade)
    uv.push(a / (2 * Math.PI) + .25, y)
  }
  const n = turns.length + 1
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i
    index.push(a, a + 1, a + n)
    if (j < rows.length - 2) index.push(a + 1, a + n + 1, a + n)
  }
  const roll = new THREE.BufferGeometry()
  for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) roll.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
  roll.setIndex(index)
  const pieces = [roll]
  for (const y of buttons) {
    const button = new THREE.SphereGeometry(.0125, 14, 5, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, .5, 1).rotateX(Math.PI / 2)
      .translate(0, .45 + rise * y / .68, point(0, y, p).z + .0015)
    pieces.push(tone(button, () => .8))
  }
  return mergeGeometries(pieces)
}

// A row of overlapping, leaning bolsters. Keep the rear halves too so the
// banquette can stand free of a wall.
function backrest(length, height, low) {
  const count = Math.round((length - .244) / .166) + 1
  const pitch = (length - .244) / (count - 1), rise = height - .45
  const row = channel => Array.from({ length: count }, (_, i) => channel.clone().translate((i - (count - 1) / 2) * pitch, 0, 0))
  if (!low) return row(channels(height))
  const profile = [[0, 0], [.109, 0], [.122, .403], [.118, .61], [.09, .668], [0, .68]]
  const bolster = turn(profile, 12)
  const { position: p, normal } = bolster.attributes
  const n = new THREE.Vector3()
  tone(bolster, (x, y, z) => .48 + .52 * Math.abs(z) / .122)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    // The duplicate lathe poles have no triangle normal of their own.
    n.fromBufferAttribute(normal, i)
    n.set(n.x, (n.y + .2 * n.z) * .68 / rise, n.z).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
    p.setXYZ(i, x, .45 + rise * y / .68, z + (.68 - y) * .2 - .246)
  }
  return row(bolster)
}

export function banquetteSize(bays, length) {
  if (bays === undefined) bays = length == null ? 8 : Math.min(10, Math.floor(length * 1000 / 450), Math.round(length / .59625))
  range(bays, 1, 10, 'bays')
  if (!Number.isInteger(bays)) throw RangeError('Check bays')
  length ??= .59625 * bays
  range(length, 450 * bays / 1000, 900 * bays / 1000, 'length per bay')
  return { length, bays }
}

export function banquette({
  height = 1.13, length = null, bays, upholstery = 'wine', metal = 'brass',
  compression = 0, detail = 'high'
} = {}) {
  range(height, .9, 1.3, 'height')
  range(compression, 0, 1, 'compression')
  const size = banquetteSize(bays, length)
  const { low, trim, wood, cloth } = finishes(detail, metal, upholstery)
  const root = new THREE.Group()
  root.name = 'Banquette'
  const box = (h, d, y, z) => new THREE.BoxGeometry(size.length, h, d).translate(0, y, z)
  const plinth = [box(.4, .71, .2, 0), box(.15, .12, .475, -.295)]
  if (!low) plinth.forEach((part, i) => grainUv(part, 'x', i + 4))
  add(root, 'Plinth', plinth, wood)
  add(root, 'Rail', box(.008, .015, .388, .366), trim)
  add(root, 'Tufting', backrest(size.length, height, low), cloth)
  const { seats, setLoads } = cushions(root, cloth, size.length, size.bays, low)
  const centre = seats[Math.floor(seats.length / 2)]
  setLoads([{ x: centre.seat[0], weight: compression }])
  if (!low && upholstery !== 'oxblood') {
    const tufting = root.getObjectByName('Tufting')
    nap(tufting)
    for (const piece of root.children) if (piece.material === cloth) {
      piece.material = tufting.material
      nap(piece)
    }
  }
  root.userData.seats = seats
  return { root, seats, setLoads }
}
