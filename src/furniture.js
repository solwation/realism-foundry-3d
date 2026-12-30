import { textile } from './finishes.ts'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './materials.js'
import { cushions } from './cushions.js'
import { wearSeat, wearRing, wearLegs } from './wear.js'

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
  const wood = surface('walnut', low, { color: 0x351b14 })
  const options = { oxblood: 0x5a1d16, wine: 0x611527, green: 0x125049 }
  if (upholstery === undefined) return { low, trim, wood }
  if (!Object.hasOwn(options, upholstery)) throw RangeError('Check upholstery')
  const cloth = surface('velvet', low, {
    name: upholstery, color: options[upholstery], vertexColors: true,
    roughness: upholstery === 'oxblood' ? .48 : low ? .8 : 1,
  })
  return { low, trim, wood, cloth }
}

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

export function stool({
  height = .76, radius = .188, upholstery = 'oxblood', metal = 'brass', wear = .5, detail = 'high'
} = {}) {
  range(height, .52, .9, 'height')
  range(radius, .15, .26, 'radius')
  range(wear, 0, 1, 'wear')
  const { low, trim, wood, cloth } = finishes(detail, metal, upholstery)
  const root = new THREE.Group()
  root.name = 'Stool'
  const around = low ? 24 : 72, sides = low ? 8 : 16, scale = radius / .188
  const hoop = (r, tube, y) => new THREE.TorusGeometry(r, tube, low ? 4 : 8, around)
    .rotateX(Math.PI / 2).translate(0, y, 0)
  // Rolled leather, with the fine shoulder of the round velvet seat.
  const profile = [[0, 0], [.168, 0], [.182, .012], [.188, .036], [.181, .06], [.15, .076], [.08, .081], [0, .082]]
  if (!low) profile.splice(5, 0, [.174, .068], [.164, .073])
  const pad = turn(profile, around).scale(scale, 1, scale)
  tone(pad, (x, y, z) => .72 + .28 * (1 - Math.hypot(x, z) / radius))
  if (wear) wearSeat(pad, cloth, { wear, scale, low, leather: upholstery === 'oxblood' })
  const cushion = add(root, 'Cushion', pad.translate(0, height - .082, 0), cloth)
  if (!low && upholstery !== 'oxblood') textile(cushion, 'pile')
  const beads = [hoop(.187 * scale, .0035, height - .05)]
  if (!low) {
    for (let i = 0; i < around; i++) {
      const a = i * Math.PI * 2 / around
      beads.push(new THREE.SphereGeometry(.005, 8, 4)
        .translate(radius * Math.cos(a), height - .05, radius * Math.sin(a)))
    }
  }
  add(root, 'Nailheads', beads, trim)
  const legs = [new THREE.CylinderGeometry(.165 * scale, .155 * scale, .03, around).translate(0, height - .097, 0)]
  const ferrules = []
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2
    const at = (r, y) => new THREE.Vector3(r * scale * Math.cos(a), y, r * scale * Math.sin(a))
    legs.push(rod(at(.115, height - .11), at(.17, .012), .016, .012, sides))
    ferrules.push(rod(at(.17, 0), at(.17, .03), .014, .014, sides))
  }
  if (wear && !low) wearLegs(legs, wood, wear)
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
    [radius - .001, .047], [radius - .004, .048], [0, .048]], sides)
  const { position, uv } = board.attributes
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, position.getX(i) / (radius * 2) + .5, position.getZ(i) / (radius * 2) + .5)
  }
  add(root, 'Top', board.translate(0, top, 0), wood)
  const surface = { y: height, radius: radius - .004 }
  root.userData.surface = surface
  return { root, surface }
}

// A row of overlapping, leaning bolsters. Keep the rear halves too so the
// banquette can stand free of a wall. Pull in the fabric under each button.
function backrest(length, height, low) {
  const count = Math.round((length - .244) / .166) + 1
  const pitch = (length - .244) / (count - 1), rise = height - .45
  const profile = [[0, 0], [.109, 0], [.122, .403], [.118, .61], [.09, .668], [0, .68]]
  const tufts = [[.25, .117], [.49, .12]]
  if (!low) {
    for (const [y, r] of tufts) {
      for (const offset of [-.04, 0, .04]) profile.push([r, y + offset])
    }
    profile.sort((a, b) => a[1] - b[1])
  }
  const bolster = turn(profile, low ? 12 : 24)
  const { position: p, normal } = bolster.attributes
  const n = new THREE.Vector3()
  tone(bolster, (x, y, z) => .48 + .52 * Math.abs(z) / .122)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    let indent = 0, slope = -.2
    if (!low && z > 0) {
      for (const [at] of tufts) {
        const pull = .018 * Math.exp(-(x * x + (y - at) ** 2) / .0007)
        indent += pull
        slope += 2 * pull * (y - at) / .0007
      }
    }
    // Transform the original normal with the slope of the deformed cloth.
    // The duplicate lathe poles have no triangle normal of their own.
    n.fromBufferAttribute(normal, i)
    n.set(n.x - 2 * x * indent * n.z / .0007, (n.y - slope * n.z) * .68 / rise, n.z).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
    p.setXYZ(i, x, .45 + rise * y / .68, z + (.68 - y) * .2 - .246 - indent)
  }
  const pieces = [bolster]
  if (!low) {
    for (const [y, r] of tufts) {
      const button = new THREE.SphereGeometry(.012, 8, 4).scale(1, 1, .52)
        .translate(0, .45 + rise * y / .68, r + (.68 - y) * .2 - .246 - .014)
      pieces.push(tone(button, () => .65))
    }
  }
  const channel = mergeGeometries(pieces)
  return Array.from({ length: count }, (_, i) =>
    channel.clone().translate((i - (count - 1) / 2) * pitch, 0, 0))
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
  add(root, 'Plinth', [box(.4, .71, .2, 0), box(.15, .12, .475, -.295)], wood)
  add(root, 'Rail', box(.008, .015, .388, .366), trim)
  add(root, 'Tufting', backrest(size.length, height, low), cloth)
  const { seats, setLoads } = cushions(root, cloth, size.length, size.bays, low)
  const centre = seats[Math.floor(seats.length / 2)]
  setLoads([{ x: centre.seat[0], weight: compression }])
  if (!low && upholstery !== 'oxblood') {
    const tufting = root.getObjectByName('Tufting')
    textile(tufting, 'pile')
    for (const piece of root.children) if (piece.material === cloth) {
      piece.material = tufting.material
      textile(piece, 'pile')
    }
  }
  root.userData.seats = seats
  return { root, seats, setLoads }
}
