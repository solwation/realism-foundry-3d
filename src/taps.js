import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { material, steelUV } from './materials.js'
import { sign, hangTags } from './tap-signs.js'

const PITCH = .214, PIVOT = .247, KNOB = .43
const SPOUT_TIP = { y: .184, z: -.091 }, TILT = .28
function turned(profile, sides) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides)
  // At a pole half of every quad has zero area. Spend those triangles on the pulls.
  if (profile[0][0] && profile.at(-1)[0]) return g
  const rows = profile.length, faces = g.index.array
  let end = 0
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i], b = faces[i + 1], c = faces[i + 2]
    if (profile[b % rows][0]) {
      faces[end++] = a
      faces[end++] = b
      faces[end++] = c
    }
  }
  g.setIndex(new THREE.BufferAttribute(faces.subarray(0, end), 1))
  return g
}

function add(parent, name, geometry, finish) {
  const mesh = new THREE.Mesh(geometry, finish)
  mesh.name = name
  parent.add(mesh)
  return mesh
}

// The bar's crossbar, extended equally at either end for each additional tap.
function crossbar(sides, count) {
  const extra = (count - 3) * PITCH / 2
  return jointShade(turned([
    [0, -.352], [.025, -.346], [.03, -.33], [.044, -.326], [.044, -.316],
    [.039, -.312], [.039, .312], [.044, .316], [.044, .326], [.03, .33],
    [.025, .346], [0, .352],
  ].map(([r, x]) => [r, x + Math.sign(x) * extra]), sides), [1, 1, .73, 1, 1, .84, .84, 1, 1, .73, 1, 1]).rotateZ(Math.PI / 2).translate(0, .242, 0)
}

// Back through the crossbar to the server: a fitting, and one tube bent down from it. A turn-down spout is 78 mm high, 26 mm
// over its fitting and 12 mm wide (Beaumont CZ516). Ours ends a little wider, in an open tip with a lip and an inner wall.
const FITTING = .013, BEND = .018, LIP = .0068, BORE = .0052
function outletParts(sides) {
  const close = sides >= 40, down = new THREE.Vector3(0, -Math.cos(TILT), -Math.sin(TILT)), tip = new THREE.Vector3(0, SPOUT_TIP.y, SPOUT_TIP.z)
  // The corner where the way out of the crossbar meets the way through the tip, rounded to an arc.
  const corner = tip.clone().addScaledVector(down, (SPOUT_TIP.y - PIVOT) / Math.cos(TILT)), turn = Math.PI / 2 - TILT
  const reach = BEND * Math.tan(turn / 2), start = corner.z + reach, straight = corner.distanceTo(tip) - reach
  const rows = [], row = (z, y, angle, r) => rows.push({ z, y, angle, r })
  row(-.05, PIVOT, 0, .0085)
  const steps = close ? 10 : sides >= 24 ? 5 : 4
  for (let i = 0; i <= steps; i++) {
    const a = turn * i / steps
    row(start - BEND * Math.sin(a), PIVOT - BEND * (1 - Math.cos(a)), a, .0085 - .0008 * i / steps)
  }
  // Along the tube to its tip, `back` metres from it, round the lip and up inside.
  const end = (back, r) => row(tip.z - back * down.z, tip.y - back * down.y, turn, r)
  end(.3 * straight, .0071)
  if (close) end(.0016, LIP)
  end(.0007, LIP); end(0, LIP - .0006); end(0, BORE + .0003); end(.0008, BORE); end(.03, BORE); end(.031, 0)
  const position = [], index = []
  for (const { z, y, angle, r } of rows) for (let j = 0; j <= sides; j++) {
    // Across the tube at `angle` down from the horizontal.
    const a = 2 * Math.PI * j / sides, up = r * Math.cos(a)
    position.push(r * Math.sin(a), y + up * Math.cos(angle), z - up * Math.sin(angle))
  }
  for (let i = 1; i < rows.length; i++) for (let j = 0; j < sides; j++) {
    const a = (i - 1) * (sides + 1) + j, b = a + sides + 1
    index.push(a, a + 1, b)
    if (rows[i].r) index.push(a + 1, b + 1, b)
  }
  const tube = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setIndex(index)
  tube.setAttribute('uv', new THREE.Float32BufferAttribute(rows.flatMap((_, i) => Array.from({ length: sides + 1 }, (_, j) => [j / sides, i / (rows.length - 1)]).flat()), 2))
  tube.computeVertexNormals()
  // Close the seam, where the first and the last of a ring are one place.
  const n = tube.attributes.normal, sum = new THREE.Vector3(), other = new THREE.Vector3()
  for (let i = 0; i < rows.length; i++) {
    const a = i * (sides + 1), b = a + sides
    sum.fromBufferAttribute(n, a).add(other.fromBufferAttribute(n, b)).normalize()
    for (const k of [a, b]) n.setXYZ(k, sum.x, sum.y, sum.z)
  }
  return [
    turned([[.018, .03], [.018, .0415], [.0165, .043], [FITTING, .043], [FITTING, .0515], [.0085, .053]], sides).rotateX(-Math.PI / 2).translate(0, PIVOT, 0),
    tube,
  ]
}

// Ribbed steel tray from the bar, with a star rinser either side of the foot.
const RINSER = { x: .142, z: -.068, top: .021 }
const DRIP_TRAY = { back: -.085, front: .135, foot: .109, bars: .0255, rim: .046 }
function trayPlate(half, steps) {
  const { back, front, rim } = DRIP_TRAY, corner = .012, plate = new THREE.Shape()
  // Where the bulge round a rinser leaves the straight edge.
  const out = Math.sqrt(rim ** 2 - (RINSER.z - back) ** 2), open = Math.asin((RINSER.z - back) / rim)
  plate.moveTo(-half + corner, -front).lineTo(half - corner, -front).quadraticCurveTo(half, -front, half, -front + corner)
    .lineTo(half, -back - corner).quadraticCurveTo(half, -back, half - corner, -back)
  for (const side of [1, -1]) {
    plate.lineTo(side * RINSER.x + out, -back)
    plate.absarc(side * RINSER.x, -RINSER.z, rim, open, Math.PI - open, false)
  }
  plate.lineTo(-half + corner, -back).quadraticCurveTo(-half, -back, -half, -back - corner)
    .lineTo(-half, -front + corner).quadraticCurveTo(-half, -front, -half + corner, -front)
  // The foot reaches beyond the back edge. Run the plate under it to avoid a cutout crossing that edge.
  return new THREE.ExtrudeGeometry(plate, { depth: .008, bevelEnabled: false, curveSegments: steps })
    .rotateX(-Math.PI / 2)
}

/** The grate's bar at `x`: from where to where (z) it runs, round the foot and the rinsers. */
function grateBars(x) {
  const { back, front, foot, rim } = DRIP_TRAY, edge = .007
  const gaps = [{ x: 0, z: 0, r: foot + .005 }, ...[-1, 1].map(side => ({ x: side * RINSER.x, z: RINSER.z, r: rim + .003 }))]
    .filter(round => Math.abs(x - round.x) < round.r)
    .map(round => { const h = Math.sqrt(round.r ** 2 - (x - round.x) ** 2); return [round.z - h, round.z + h] }).sort((a, b) => a[0] - b[0])
  const bars = []
  let from = back + edge
  for (const [a, b] of gaps) {
    if (a - from > .012) bars.push([from, a])
    from = Math.max(from, b)
  }
  if (front - edge - from > .012) bars.push([from, front - edge])
  return bars
}

function tray(count, sides) {
  const half = .28 + Math.max(0, count - 3) * PITCH / 2
  const parts = []
  function steel(g, tint) {
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
    const c = new THREE.Color(tint), rgb = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
    parts.push(g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)))
  }
  steel(trayPlate(half, sides / 4), 0xb8b8b8)
  const bars = Math.floor((half - .012) / DRIP_TRAY.bars)
  for (let i = -bars; i <= bars; i++) {
    const x = i * DRIP_TRAY.bars
    for (const [from, to] of grateBars(x)) {
      steel(new THREE.BoxGeometry(.004, .004, to - from).translate(x, .01, (from + to) / 2), 0x8e8e8e)
    }
  }
  for (const x of [-RINSER.x, RINSER.x]) {
    steel(turned([[DRIP_TRAY.rim, .008], [.0455, .0125], [.043, .0125], [.0415, .01], [.012, .0165],
      [.007, .018], [.006, .025], [0, .028]], sides).translate(x, 0, RINSER.z), 0xc4c4c8)
    for (let k = 0; k < 3; k++) steel(new THREE.BoxGeometry(.078, .004, .005)
      .rotateY(k * Math.PI / 3).translate(x, RINSER.top - .002, RINSER.z), 0x9a9a9e)
  }
  return mergeGeometries(parts)
}

// The narrow valleys between collars are darker. Keep the shading in
// vertex colours so the lightweight tower needs no extra image or draw.
function jointShade(g, levels) {
  const { count } = g.attributes.position
  const color = new Uint8Array(4*count).fill(255)
  for (let i = 0; i < count; i++) {
    const k = levels[i % levels.length]
    color.fill(Math.round(255*k), 4*i, 4*i + 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 4, true))
  steelUV(g, 'turned')
  return g
}

function leverParts(tall, sides) {
  const waist = tall ? .0255 : .0305, low = sides === 12
  const shoulder = tall
    ? [[.015, 0], [.024, .012], [.026, .054], [.023, .062], [0, .065]]
    : [[.015, 0], [.023, .007], [.029, .018], [.03, .028], [.028, .038], [.022, .047], [.013, .053], [0, .055]]
  // Align the flats so the band stays proud between vertices. The tall
  // spline bows out another half millimetre under the band at high detail.
  const segments = low ? 16 : 48
  const band = tall && !low ? .026 : waist
  const profile = low ? shoulder : new THREE.SplineCurve(shoulder.map(p => new THREE.Vector2(...p)))
    .getPoints(tall ? 16 : 21).map(p => [p.x, p.y])
  return {
    waist,
    stem: mergeGeometries([
      jointShade(turned([[.026, 0], [.026, .044], [.017, .051], [.011, .056], [.011, .156],
        [.018, .157], [.017, .164], [0, .166]], sides), [.53, 1, .95, .63, .66, 1, .83, .74]).translate(0, .24 - PIVOT, 0),
      jointShade(turned([[waist - .002, .426], [band, .427], [band, .432], [waist - .002, .433]], segments), [.58, 1, 1, .58]).translate(0, -PIVOT, 0)
    ]),
    pull: turned(profile, segments).translate(0, .402 - PIVOT, 0)
  }
}

function towerMetal(finish, low = false) {
  if (finish === 'steel') return material(finish, { vertexColors: true })
  const metal = material('brass', { vertexColors: true, color: 0xe7b365, metalness: .94,
    ...(low ? { roughness: .29 } : { resolution: 128 }) })
  if (metal.roughnessMap) {
    // Pack metalness in B alongside roughness in G for a portable glTF texture.
    const { data } = metal.roughnessMap.image
    for (let i = 2; i < data.length; i += 4) data[i] = 255
    metal.metalnessMap = metal.roughnessMap
  }
  return metal
}
const polished = () => material('steel', { color: 0xd5dfe6, metalness: .95, roughness: .17 })

/** One outlet on its crossbar, for a close view. It sits where the middle tap of a tower does; `tip` is
 *  the centre of the open lip and `flow` the way the outlet points, both in the root's own metres. */
export function tapOutlet({ segments = 40, finish = 'brass' } = {}) {
  if (!Number.isInteger(segments) || segments < 10 || segments > 128) throw RangeError('Expected 10 to 128 segments')
  if (!['brass', 'steel'].includes(finish)) throw RangeError('Unknown finish')
  const root = new THREE.Group(), tip = [0, SPOUT_TIP.y, SPOUT_TIP.z], flow = [0, -Math.cos(TILT), -Math.sin(TILT)]
  root.name = 'Tap_outlet'
  add(root, 'Crossbar', crossbar(segments, 3), towerMetal(finish))
  add(root, 'Outlet', mergeGeometries(outletParts(segments)), polished())
  root.userData.points = { tip, flow }
  return { root, tip, flow }
}

/** Metres from the foot, guest at +Z. Artwork is a separate, optional runtime input. */
export function taps({
  count = 3, height = .467, finish = 'brass', lever = 'mixed', glaze = 'ivory', detail = 'high', tags = 'mixed'
} = {}, { plate, labels = [], hangers = [] } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > 6) throw RangeError('Expected 1 to 6 taps')
  if (!Number.isFinite(height) || height < .45 || height > .65) throw RangeError('Expected height from .45 to .65 m')
  if (!['mixed', 'round', 'tall'].includes(lever)) throw RangeError('Unknown lever shape')
  if (!['brass', 'steel'].includes(finish)) throw RangeError('Unknown finish')
  if (!['low', 'high'].includes(detail)) throw RangeError('Unknown detail')
  if (!['mixed', 'none', 'card', 'star', 'clock', 'barrel', 'glass'].includes(tags)) throw RangeError('Unknown tags')
  const glazes = { ivory: 0xffe6bc, green: 0x115044, wine: 0x802137, blue: 0x21395a }
  if (!Object.hasOwn(glazes, glaze)) throw RangeError('Unknown glaze')
  const low = detail === 'low', sides = low ? 12 : 32
  const offsets = Array.from({ length: count }, (_, i) => PITCH * (i - (count - 1) / 2))
  const tall = offsets.map(x => lever === 'tall' || (lever === 'mixed' && Math.abs(x) < PITCH))
  // Lift only the faucet assembly. Preserve the pulls, plate and tray at their physical sizes.
  const lift = height - (tall.includes(true) ? .467 : .457)
  const root = new THREE.Group()
  root.name = 'Taps'
  const metal = towerMetal(finish, low), hardware = material(finish)
  const walnut = material('walnut', { color: 0x572717, metalness: .05, roughness: .28 })
  const porcelain = material('porcelain', { color: glazes[glaze], roughness: .19 })
  const brass = [jointShade(turned([
    [0, 0], [.111, 0], [.114, .006], [.114, .01], [.107, .014], [.105, .021], [.065, .027],
    [.058, .034], [.057, .045], [.046, .049], [.046, .167], [.056, .172],
    [.056, .183], [.047, .19], [.047, .23 + lift], [0, .23 + lift]
  ], sides), [.52, .68, 1, 1, .72, .79, 1, .92, .62, .83, .72, 1, 1, .76, .64, .64]), crossbar(sides, count).translate(0, lift, 0)]
  for (const y of [.054, .063, .154, .163]) {
    brass.push(jointShade(turned([[.046, 0], [.049, .002], [.049, .005], [.046, .007]], sides), [.59, 1, 1, .59]).translate(0, y, 0))
  }
  const trayGeometry = tray(count, low ? 12 : 24)
  if (!low) steelUV(trayGeometry, 'length')
  add(root, 'Tray', trayGeometry, material('steel', { vertexColors: true, color: 0xffffff, ...(low ? { roughness: .22 } : { resolution: 128 }) }))
  add(root, 'Sleeve', new THREE.CylinderGeometry(.047, .047, .104, sides, 1, true).translate(0, .109, 0), walnut)
  const radius = .0486, arc = 1.5
  const plaque = new THREE.LatheGeometry([[radius - .003, -.015], [radius, -.0138], [radius, .0138], [radius - .003, .015]]
    .map(([r, y]) => new THREE.Vector2(r, .109 + y)), low ? 10 : 24, -arc / 2, arc)
  const { uv, position } = plaque.attributes
  for (let i = 0; i < uv.count; i++) uv.setY(i, .5 - (position.getY(i) - .109) / .03)
  add(root, 'Plate', plaque, sign('plate', plate ?? offsets.map((_, i) => i + 1).join(' ')))

  const chrome = [], levers = [], points = []
  const parts = new Map()
  const grip = turned([[.015, 0], [.018, .01], [.021, .049], [.017, .058]], sides).translate(0, .336 - PIVOT, 0)
  for (const [i, x] of offsets.entries()) {
    const n = i + 1, y = PIVOT + lift
    chrome.push(turned([[.034, 0], [.034, .048], [.026, .054], [.026, .073], [.038, .08]], sides)
      .rotateX(Math.PI / 2).translate(x, y, 0))
    chrome.push(...outletParts(low ? 10 : 24).map(part => part.translate(x, lift, 0)))
    brass.push(jointShade(turned([[0, 0], [.092, .003], [.099, .008], [.099, .016], [.095, .021], [.088, .021]], low ? 24 : 48), [.62, .68, 1, .94, 1, .61])
      .rotateX(Math.PI / 2).scale(1, .74, 1).translate(x, y, .069))
    const disc = new THREE.CircleGeometry(.09, low ? 24 : 48).scale(1, .74, 1)
    const uv = disc.attributes.uv
    for (let j = 0; j < uv.count; j++) uv.setY(j, 1 - uv.getY(j))
    add(root, 'Label-' + n, disc, sign('label', labels[i] ?? String(n), i)).position.set(x, y, .091)
    const arm = new THREE.Group()
    arm.name = 'Lever-' + n
    arm.position.set(x, y, 0)
    root.add(arm)
    levers.push(arm)
    if (!parts.has(tall[i])) parts.set(tall[i], leverParts(tall[i], sides))
    const { stem, pull, waist } = parts.get(tall[i])
    add(arm, 'Stem-' + n, stem, metal)
    add(arm, 'Grip-' + n, grip, walnut)
    add(arm, 'Pull-' + n, pull, porcelain)
    const shape = tags === 'mixed' ? ['star', 'barrel', 'clock', 'glass', 'card'][i % 5] : tags
    hangTags(arm, n, hangers[i] ?? (shape === 'none' ? [] : [{ shape, face: String(n) }]), low, hardware, waist)
    points.push({ pivot: arm.position.toArray(), knob: [x, KNOB + lift, 0], spout: [x, SPOUT_TIP.y + lift, SPOUT_TIP.z] })
  }
  add(root, 'Tower', mergeGeometries(brass), metal)
  add(root, 'Faucets', mergeGeometries(chrome), polished())
  root.userData.points = points
  return { root, points, levers }
}
