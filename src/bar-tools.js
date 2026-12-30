import {
  Box3, BoxGeometry, CatmullRomCurve3, Color, CylinderGeometry, DataTexture, ExtrudeGeometry,
  Group, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, Path, Shape, SRGBColorSpace, TubeGeometry, Vector2, Vector3
} from 'three'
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

function turned(profile, n) {
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), n)
}

function compact(detail) {
  if (!['low', 'high'].includes(detail)) throw RangeError('Check detail')
  return detail === 'low'
}

function metal(finish, low = true) {
  if (!['steel', 'brass'].includes(finish)) throw RangeError('Check finish')
  return material(finish, finish === 'steel' && !low ? { resolution: 128 } : {})
}

// A gap in both the spring and the plate leaves room for the spoon on the -X side.
export function strainer({ detail = 'high', finish = 'steel' } = {}) {
  const low = compact(detail), root = group('Strainer'), surface = metal(finish, low)
  const plate = new Shape(), gap = .19, radius = .0445
  const sides = low ? 24 : 64
  for (let i = 0; i <= sides; i++) {
    const a = gap - Math.PI + (2 * Math.PI - 2 * gap) * i / sides
    const x = radius * Math.cos(a), y = radius * Math.sin(a)
    if (i) plate.lineTo(x, y)
    else plate.moveTo(x, y)
  }
  plate.lineTo(-.034, .005)
  plate.absarc(-.034, 0, .005, Math.PI / 2, -Math.PI / 2, true)
  plate.closePath()
  // Stagger the rings so triangulation never joins three collinear hole edges.
  for (const [r, holes] of [[.012, 8], [.021, 14], [.030, 19]]) {
    for (let i = 0; i < holes; i++) {
      const a = (i + .23) / holes * 2 * Math.PI
      if (r > .025 && Math.abs(a - Math.PI) < .35) continue
      const hole = new Path()
      hole.absarc(r * Math.cos(a), r * Math.sin(a), .0021, 0, 2 * Math.PI, true)
      // A full arc ends a few ulps from its start. Older extruders keep
      // both points and build zero-area triangles when rounded to Float32.
      // Let the polygon close itself, using each sample exactly once.
      plate.holes.push(new Path(hole.getPoints(low ? 3 : 6).slice(0, -1)))
    }
  }
  // Sample the bar's shallow crown on the punched sheet.
  const sheet = new ExtrudeGeometry(plate, { depth: .0013, curveSegments: low ? 3 : 6, bevelEnabled: false })
  sheet.rotateX(-Math.PI / 2)
  const { position: p, normal } = sheet.attributes
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i))
    const y = r < .012 ? .003 + r / 24 : .0035 - .0015 * Math.min(1, (r - .012) / .0305)
    p.setY(i, p.getY(i) + y - .002)
    // Use the crown's slope, independent of how the holes triangulate.
    if (Math.abs(normal.getY(i)) > .99) {
      const slope = r < .012 ? -1 / 24 : .0015 / .0305
      const up = Math.sign(normal.getY(i)) / Math.hypot(1, slope)
      normal.setXYZ(i, up * slope * p.getX(i) / r, up, up * slope * p.getZ(i) / r)
    }
  }
  add(root, 'Plate', sheet, surface)
  const handle = new BoxGeometry(.05, .0018, .013).translate(.066, .0009, 0)
  add(root, 'Grip', handle, surface)
  const turns = low ? 32 : 52, steps = turns * (low ? 6 : 10)
  const path = new CatmullRomCurve3(Array.from({ length: steps + 1 }, (_, i) => {
    const a = gap - Math.PI + (2 * Math.PI - 2 * gap) * i / steps
    const phase = turns * 2 * Math.PI * i / steps, r = .0365 + .0021 * Math.cos(phase)
    return new Vector3(r * Math.cos(a), -.00215 + .0021 * Math.sin(phase), r * Math.sin(a))
  }))
  const spring = new TubeGeometry(path, steps, .0006, low ? 4 : 6)
  add(root, 'Spring', spring, surface)
  // The axis is the centre of the spring. The plate rests on the glass at Y=seat.
  if (surface.map) for (const mesh of root.children) steelUV(mesh.geometry)
  const seat = -new Box3().setFromObject(root, true).min.y
  for (const mesh of root.children) mesh.position.y = seat
  return { root, seat }
}

// Lay the scoop open side up, on the end of the handle and the heel of the pan.
export function scoop({ length = .122, finish = 'steel', detail = 'high' } = {}) {
  if (!Number.isFinite(length) || length < .06 || length > .18) throw RangeError('Check length')
  const root = group('Ice scoop'), low = compact(detail), n = low ? 12 : 32
  const surface = metal(finish, low), handle = .105, radius = .028
  const grip = turned([[0, 0], [.0065, .002], [.0075, .012], [.0058, .03], [.0058, .08],
    [.005, handle - .004], [.009, handle], [0, handle]], n)
  add(root, 'Grip', grip.rotateX(Math.PI / 2), surface)
  const pan = new Shape(), back = new Shape()
  for (const shape of [pan, back]) shape.absarc(0, 0, radius, Math.PI, 2 * Math.PI)
  pan.absarc(0, 0, radius - .0013, 0, -Math.PI, true)
  for (const [name, shape, depth] of [['Pan', pan, length], ['Back', back, .0014]]) {
    const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: n / 2 })
    // Keep the cut edges flat and the curved inner and outer walls smooth.
    const { position, normal } = g.attributes
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(normal.getZ(i)) > .5) continue
      const x = position.getX(i), y = position.getY(i), r = Math.hypot(x, y)
      const facing = x * normal.getX(i) + y * normal.getY(i)
      if (Math.abs(facing) > .9 * r) normal.setXYZ(i, Math.sign(facing) * x / r, Math.sign(facing) * y / r, 0)
    }
    add(root, name, g.translate(0, 0, handle), surface)
  }
  if (surface.map) for (const mesh of root.children) steelUV(mesh.geometry, 'length')
  const pitch = -Math.atan((radius - .0065) / (handle - .002))
  for (const mesh of root.children) mesh.geometry.rotateX(pitch)
  const { min, max } = new Box3().setFromObject(root, true)
  for (const mesh of root.children) mesh.geometry.translate(0, -min.y, -(max.z + min.z) / 2)
  return { root }
}

// A rack between grip and worm: grooved all round, so it can turn while the arms hold it. At drive 0
// the arms hang and the worm waits inside the bell; at 1 they stand up and it is `travel` further down.
const PITCH = .013, RACK = { length: .052, travel: .049, swing: 2.5, tooth: .0028 }

function rackShaft(low, n) {
  const { length, tooth } = RACK, count = Math.floor((length - .004) / tooth)
  const profile = [[0, -.003], [.0042, -.003], [.0047, -.001], [.0047, .001]]
  for (let i = 0; i < count; i++) {
    const y = .001 + tooth * i
    if (low) profile.push([.0055, y + tooth * .5], [.0045, y + tooth])
    else profile.push([.0055, y + tooth * .3], [.0055, y + tooth * .55], [.0045, y + tooth * .85], [.0045, y + tooth])
  }
  profile.push([.0045, length], [0, length])
  // Hard edges between the flanks, or the teeth smear into one another.
  const g = turned(profile, n), at = g.attributes.position, whole = []
  for (let i = 0; i < g.index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(at, g.index.getX(i + k)))
    // Half of the quads round the axis are flat.
    if (b.sub(a).cross(c.sub(a)).length() > 1e-12) whole.push(...[0, 1, 2].map(k => g.index.getX(i + k)))
  }
  return edged(g.setIndex(whole).toNonIndexed())
}

// Flat along the axis, round about it.
function edged(g) {
  g.computeVertexNormals()
  const { position: p, normal } = g.attributes
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), out = Math.hypot(normal.getX(i), normal.getZ(i))
    if (r > 1e-6 && out > 1e-6) normal.setXYZ(i, out * x / r, normal.getY(i), out * z / r)
  }
  return g
}

// Use the same movement on generated parts and nodes loaded from a GLB.
export function rackMotion(worm, arms) {
  // `turned` is how much of the way in it has been screwed. Hold it at 1 while the arms press the cork out.
  return function pose(drive, turned = drive) {
    worm.position.y = .065 - RACK.travel * drive
    worm.rotation.y = -turned * RACK.travel / PITCH * 2 * Math.PI
    arms.forEach((arm, i) => { arm.rotation.z = (i ? 1 : -1) * RACK.swing * drive })
  }
}

// Both wings hinge on the stationary bridge. The turned grip drives the worm on Y.
export function corkscrew({ detail = 'high', handle = 'walnut', shaft = 'none', drive = 0 } = {}) {
  if (!['none', 'rack'].includes(shaft)) throw RangeError('Check shaft')
  if (!Number.isFinite(drive) || drive < 0 || drive > 1) throw RangeError('Check drive')
  const low = compact(detail), n = low ? 12 : 32, root = group('Corkscrew'), rack = shaft === 'rack'
  const steel = material('steel'), wood = handle === 'walnut' ? material('walnut', { color: 0x4a2614, roughness: .45 }) : metal(handle)
  const worm = group('Worm', root), reach = rack ? .062 : .052
  worm.position.y = .065
  const steps = rack ? 43 : 36, turns = rack ? reach / PITCH : 4
  const helix = new CatmullRomCurve3(Array.from({ length: steps + 1 }, (_, i) => {
    const a = i / steps * (2 * turns) * Math.PI, r = .0032 * Math.min(1, (steps - i) / 5)
    return new Vector3(r * Math.cos(a), -reach * i / steps, r * Math.sin(a))
  }))
  add(worm, 'Spiral', new TubeGeometry(helix, (low ? 40 : 72) + (rack ? 12 : 0), .0011, low ? 5 : 8), steel)
  const grip = turned([[0, -.002], [.0045, -.002], [.0055, 0], [.0055, .012], [.0075, .014],
    [.0125, .026], [.0148, .05], [.0135, .078], [.009, .095], [.004, .1], [0, .1]], n)
  if (rack) {
    add(worm, 'Rack', rackShaft(low, n), steel)
    grip.translate(0, RACK.length, 0)
  }
  add(worm, 'Grip', grip, wood)
  add(root, 'Bell', turned([[.016, 0], [.018, 0], [.0185, .002], [.017, .005], [.016, .012],
    [.015, .014], [.013, .014], [.013, .011], [.016, 0]], n), steel)
  add(root, 'Bridge', turned([[.006, .055], [.016, .055], [.017, .058], [.016, .063],
    [.013, .065], [.006, .065], [.006, .055]], n), steel)
  const arms = [-1, 1].map(side => {
    add(root, 'Rail', new BoxGeometry(.004, .047, .007).translate(side * .014, .034, 0), steel)
    const arm = group(side < 0 ? 'Left' : 'Right', root)
    arm.position.set(side * .018, .059, 0)
    add(arm, 'Hinge', new CylinderGeometry(.006, .006, .009, n).rotateX(Math.PI / 2), steel)
    add(arm, 'Pin', new CylinderGeometry(.0025, .0025, .011, n).rotateX(Math.PI / 2), wood)
    const wing = turned([[0, -.056], [.004, -.055], [.005, -.052], [.004, -.042], [.003, -.019],
      [.0035, -.003], [0, 0]], n)
    add(arm, 'Lever', wing.rotateZ(side * .23), steel)
    return arm
  })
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
  const disc = new CylinderGeometry(.048, .048, .003, segments ?? (low ? 16 : 40))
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
    paper.map = rosette(low ? 256 : 512, wet)
    paper.roughness = 1
    Object.assign(paper, pulp(low ? 96 : 128, wet))
  }
  for (let i = 0; i < uv.count; i++) if (normal.getY(i) <= 0) uv.setXY(i, 0, 0)
  disc.rotateY(Math.PI / 2).translate(0, .0015, 0)
  add(root, 'Print', disc, paper)
  return { root }
}
