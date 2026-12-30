import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Engraver's capitals on a 6 × 8 grid. Each pair is a point, spaces lift the tool.
// Drawing into pixels keeps the same lettering in Node, the studio and a saved GLB.
const alphabet = {
  0:'204062664828060220', 1:'123038 1858', 2:'02112040516263550868 6867', 3:'02112040516253445465665748281706',
  4:'58500464', 5:'60000454664808', 6:'60200206284866645404', 7:'006018',
  8:'24446240200224446648280624', 9:'64442402204062664808',
  A:'083068 1555', B:'08004062543354664808', C:'6240200206284866', D:'08004062664808',
  E:'60000868 0454', F:'600008 0454', G:'62402002062848666434', H:'0008 6068 0464',
  I:'1060 3038 1868', J:'106066482806', K:'0008 600468', L:'000868', M:'0800346068',
  N:'08006860', O:'204062664828060220', P:'080050626404', Q:'204062664828060220 4568',
  R:'080050626404 3468', S:'60200213245466674808', T:'0060 3038', U:'000628486660',
  V:'003860', W:'0018345860', X:'0068 6008', Y:'003460 3438', Z:'00600868',
  '-':'1454', '.':'3738', ' ':'', '/':'0860', '+':'0464 3137',
  Å:'083268 1656 2031403020', Ä:'083268 1656 1010 5050', Ö:'224263664828060322 1010 5050'
}

const gold = 0xebaf53, paper = 0xfff6db, dark = 0x231711
const inks = [0x661620, 0x0a372f, 0x182641, 0x5e340f, 0x421f42]
const ground = { plate: 0xce8e4e, label: 0xffebbf, barrel: 0x98451a, star: 0xffce67, clock: 0x400521, glass: 0x08283c, card: 0xfaf3e2 }

function enamel(shape, text, slot) {
  const plate = shape === 'plate', label = shape === 'label', card = shape === 'card'
  const width = plate ? 320 : label ? 256 : 208, height = plate ? 128 : width
  const pixels = new Uint8Array(width * height * 4)
  function pixel(x, y, colour, opacity = 1) {
    const i = 4 * (y * width + x)
    for (let j = 0; j < 3; j++) {
      const value = colour >> (16 - 8 * j) & 255
      pixels[i + j] += Math.round((value - pixels[i + j]) * opacity)
    }
    pixels[i + 3] = 255
  }
  function rect(x, y, w, h, colour) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixel(i, j, colour)
  }
  function stroke(x, y, u, v, r, colour) {
    const dx = u - x, dy = v - y, length = dx * dx + dy * dy || 1
    for (let j = Math.floor(Math.min(y, v) - r); j <= Math.max(y, v) + r; j++) {
      for (let i = Math.floor(Math.min(x, u) - r); i <= Math.max(x, u) + r; i++) {
        const t = Math.max(0, Math.min(1, ((i - x) * dx + (j - y) * dy) / length))
        const edge = r - Math.sqrt((i - x - t * dx) ** 2 + (j - y - t * dy) ** 2)
        if (edge > -.5) pixel(i, j, colour, Math.min(1, edge + .5))
      }
    }
  }
  const ink = inks[slot % inks.length]
  rect(0, 0, width, height, ground[shape])
  if (plate) {
    rect(9, 9, 302, 110, 0x5c3618)
    rect(13, 13, 294, 102, ground.plate)
    for (const x of [20, 292]) rect(x, 60, 8, 8, dark)
  } else if (label) {
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const r = Math.hypot(i - 128, j - 128)
      const band = Math.max(r - 114.5, 2 - Math.abs(r - 108.5))
      if (band > 0) pixel(i, j, ink, Math.min(1, band))
    }
  } else if (shape === 'barrel') {
    for (let x = 24; x <= 184; x += 32) rect(x, 12, 2, 184, gold)
    for (const y of [32, 164]) {
      rect(8, y, 192, 14, 0x332723)
      for (const x of [36, 100, 164]) rect(x, y + 2, 8, 8, gold)
    }
    rect(4, 52, 200, 104, 0x103c26)
  } else if (shape === 'glass') {
    rect(24, 158, 160, 28, 0xffac28)
    rect(24, 154, 160, 8, paper)
    rect(8, 20, 192, 8, paper)
  } else if (shape === 'clock') {
    for (let i = 0; i < 12; i++) {
      const s = Math.sin(i * Math.PI / 6), c = Math.cos(i * Math.PI / 6), d = i % 3 ? 82 : 74
      stroke(104 + 90 * s, 104 - 90 * c, 104 + d * s, 104 - d * c, 3, gold)
    }
    stroke(82, 40, 104, 52, 3, gold)
    stroke(104, 52, 132, 32, 3, gold)
  } else if (card) {
    rect(0, 0, width, height, ink)
    rect(6, 6, 196, 179, ground.card)
    stroke(104, 22, 104, 22, 13, gold)
    stroke(104, 22, 104, 22, 7, dark)
  }
  // The bevel and the back read just this small unlettered patch.
  if (!plate && !label) rect(0, 0, 12, 12, card ? ground.card : gold)
  const colour = plate || shape === 'star' ? dark : label || card ? ink : paper
  const max = plate ? 250 : label ? 188 : shape === 'star' ? 100 : 138
  function line(words, centre, size) {
    const step = Math.min(size, max / words.length)
    const h = Math.min(size, step * 1.65), radius = Math.max(1, step * .078)
    const strokes = []
    for (const [k, ch] of [...words].entries()) {
      if (!Object.hasOwn(alphabet, ch)) throw RangeError('Unsupported engraving. Supply a texture for this lettering.')
      const x = width / 2 + (k - (words.length - 1) / 2) * step
      for (const path of alphabet[ch].split(' ')) {
        const points = (path.match(/../g) ?? []).map(([a, b]) => [x + (a - 3) * step / 9, centre + (b - 4) * h / 8])
        for (let i = 1; i < points.length; i++) strokes.push([...points[i - 1], ...points[i]])
      }
    }
    const lip = Math.min(3, radius * .6)
    for (const [a, b, c, d] of strokes) stroke(a, b + lip, c, d + lip, radius, colour === dark ? paper : dark)
    for (const [a, b, c, d] of strokes) stroke(a, b, c, d, radius, colour)
  }
  const body = text.toUpperCase().trim()
  let split = -1
  for (let i = 0; i < body.length; i++) {
    if (body[i] === ' ' && Math.abs(i - body.length / 2) < Math.abs(split - body.length / 2)) split = i
  }
  if (!plate && split > 0) {
    const h = label ? 45 : 30
    line(body.slice(0, split), height / 2 - h * .65, h)
    line(body.slice(split + 1), height / 2 + h * .65, h)
  } else line(body, height / 2, plate ? 60 : label ? 80 : 48)
  const map = new THREE.DataTexture(pixels, width, height)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = true
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

export function sign(shape, face, slot = 0) {
  const map = typeof face === 'string' ? enamel(shape, face, slot) : face
  if (!map?.isTexture) throw TypeError('Expected text or a Three.js texture')
  return new THREE.MeshStandardMaterial({ name: shape, map, metalness: shape === 'plate' ? .6 : .14, roughness: shape === 'plate' ? .42 : .62 })
}

function outline(kind) {
  const shape = new THREE.Shape()
  if (kind === 'card') {
    shape.moveTo(-32, 45).lineTo(32, 45).quadraticCurveTo(40, 45, 40, 37)
      .lineTo(40, -37).quadraticCurveTo(40, -45, 32, -45)
      .lineTo(-32, -45).quadraticCurveTo(-40, -45, -40, -37)
      .lineTo(-40, 37).quadraticCurveTo(-40, 45, -32, 45)
  } else if (kind === 'star' || kind === 'clock') {
    // Broad valleys on the star leave room for the engraving.
    const n = kind === 'star' ? 10 : 24
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n
      const r = kind === 'star' && i % 2 ? 31 : 48
      const x = r * Math.sin(a), y = r * Math.cos(a)
      if (i) shape.lineTo(x, y)
      else shape.moveTo(x, y)
    }
  } else {
    const profile = kind === 'barrel'
      ? [[35, 46], [42, 42], [47, 21], [49, 0], [47, -21], [42, -42], [35, -46]]
      : [[48, 46], [47, 33], [49, 28], [48, 20], [35, -39], [35, -46]]
    for (const [i, [x, y]] of profile.entries()) {
      if (i) shape.lineTo(x, y)
      else shape.moveTo(x, y)
    }
    for (const [x, y] of profile.reverse()) shape.lineTo(-x, y)
  }
  shape.closePath()
  return shape
}

function casting(kind) {
  const card = kind === 'card'
  const geometry = new THREE.ExtrudeGeometry(outline(kind), card ? {
    depth: 1, bevelEnabled: false, curveSegments: 3
  } : {
    depth: 14, bevelSize: 3, bevelThickness: 3, bevelSegments: 1,
  }).translate(0, 0, card ? -.5 : -7)
  const { position, normal, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    // Solid brass edge and back. Only the front carries the enamel.
    if (normal.getZ(i) > .99) uv.setXY(i, .5 + position.getX(i) / (card ? 80 : 104), .5 - position.getY(i) / (card ? 90 : 104))
    else uv.setXY(i, .02, .02)
  }
  return geometry.scale(.001, .001, .001)
}

// A rigid bracket carries the load out from the metal band on the pull.
// The rail clears the grip even with the lever tipped 0.32 rad towards the server.
const railY = .1825, railZ = .061, railRadius = .0015
function bracket(waist, span, low) {
  const sides = low ? 8 : 16, fork = .010
  const parts = [
    new THREE.TorusGeometry(waist, .0018, low ? 4 : 8, low ? 12 : 32).rotateX(Math.PI / 2),
    new THREE.CylinderGeometry(railRadius, railRadius, Math.max(2 * fork, span) + .008, sides)
      .rotateZ(Math.PI / 2).translate(0, 0, railZ)
  ]
  const start = Math.sqrt(waist ** 2 - fork ** 2)
  for (const x of [-fork, fork]) {
    parts.push(new THREE.CylinderGeometry(.002, .002, railZ - start, sides)
      .rotateX(Math.PI / 2).translate(x, 0, (railZ + start) / 2))
  }
  return mergeGeometries(parts)
}

// Three taut links and an eye let into the tag. Adjacent rings touch at
// their inside radii. The top link turns freely about the rail's X axis.
const radius = .003, wire = .0006, bore = radius - wire
const first = bore - railRadius, eye = first + 6 * bore
function chain(low) {
  const links = Array.from({ length: 4 }, (_, i) =>
    new THREE.TorusGeometry(radius, wire, low ? 4 : 6, low ? 8 : 16)
      .rotateY(i % 2 ? 0 : Math.PI / 2)
      .translate(0, -first - 2 * bore * i, 0))
  return mergeGeometries(links)
}

export function hangTags(arm, n, tags, low, metal, waist = .0305) {
  if (!Array.isArray(tags) || tags.length > 4) throw RangeError('Expected up to four hanging tags')
  if (!tags.length) return
  const pitch = .204 / tags.length, span = (tags.length - 1) * pitch
  const loop = new THREE.Mesh(bracket(waist, span, low), metal)
  loop.position.y = railY
  loop.name = 'Loop-' + n
  arm.add(loop)
  let cast = 0
  for (const [i, { shape, face }] of tags.entries()) {
    const card = shape === 'card'
    if (!card) cast++
    if (!['card', 'barrel', 'clock', 'star', 'glass'].includes(shape) || (card && cast) || cast > 2) {
      throw RangeError('Cards first, followed by up to two cast tags')
    }
    const group = new THREE.Group(), id = n + '-' + (i + 1)
    group.name = 'Hanger-' + id
    group.position.set(i * pitch - span / 2, railY, railZ)
    arm.add(group)
    const tag = new THREE.Mesh(casting(shape), sign(shape, face, i))
    tag.name = 'Tag-' + id
    // Keep a narrow fan on the cards by piercing each slightly off centre.
    // In every case the centre of the sign is directly below its bearing.
    const roll = card ? (i - (tags.length - 1) / 2) * .06 : 0
    tag.rotation.z = roll
    tag.geometry.computeBoundingBox()
    const { max } = tag.geometry.boundingBox
    const width = 2 * (max.x + max.y * Math.abs(Math.sin(roll)))
    const scale = Math.min(card ? .89 : .84, (pitch - .004) / width)
    tag.scale.setScalar(scale)
    tag.position.y = -eye - bore - scale * max.y / Math.cos(roll)
    const links = new THREE.Mesh(chain(low), metal)
    links.name = 'Chain-' + id
    group.add(links, tag)
  }
}
