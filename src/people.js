import { BoxGeometry, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three'
import { gunzipSync } from 'three/addons/libs/fflate.module.js'
import { humanData } from './human-data.js'
import { footDefaults, solveFeet } from './foot-contact.js'
import { along, beardAt, beardStyles, growHair, hairStyles, jitter, lipLow, strandTexture } from './hair.js'
import { byteGain, gainByte, savedSkin, skinLayout, skinMap, skinNames, skinPlace, skinRanges } from './skin-map.js'

// One generator for whole adults. Head, hands, clothes and shoes share a surface
// built by tools/human-data.js, so a face always fits its body. Invented people only.

export const skinTones = {
  porcelain: 0xf5d7c5, fair: 0xf1c9a8, light: 0xe0ae8a, olive: 0xd3b393, tan: 0xc68863,
  golden: 0xad8a68, bronze: 0x9a6643, brown: 0x8c5e4e, umber: 0x6b4430, deep: 0x4c3329
}
export const hairColours = {
  black: 0x15151a, espresso: 0x2b2118, brown: 0x4a3320, chestnut: 0x7a5532, auburn: 0x6b2d1f,
  honey: 0xb79052, blond: 0xd9c28a, grey: 0x8a8c90, white: 0xd6d4ce
}
export const eyeColours = { brown: 0x684d3c, hazel: 0x7d6a3e, green: 0x5f7a55, blue: 0x5b83a6, grey: 0x7c8890 }
export const clothColours = {
  white: 0xe8e8e0, charcoal: 0x3a3f4a, navy: 0x2a3650, blue: 0x2f6db5, teal: 0x2e8a90, green: 0x3c7a4e,
  sand: 0xb7a684, ochre: 0xc9912e, red: 0xa5382f, purple: 0x6a4a90, denim: 0x3f5673, black: 0x1f2125
}
export { beardStyles, hairStyles, savedSkin, skinLayout, skinMap, skinNames }

/** Numbers as [least, most, default]. Shape and face values are 0 at the middle. */
export const humanRanges = {
  height: [1.45, 2.1, 1.75],
  figure: [0, 1, 1],      // 0 woman, 1 man
  age: [25, 90, 30],     // whole years
  weight: [-1, 1, 0], muscle: [-1, 1, 0],
  headWidth: [-1, 1, 0], headLength: [-1, 1, 0], jaw: [-1, 1, 0], eyeSize: [-1, 1, 0],
  noseSize: [-1, 1, 0], noseWidth: [-1, 1, 0], ears: [-1, 1, 0], brows: [-1, 1, 0],
  grey: [0, 1, 0],
  seed: [0, 65535, 1], pores: [0, 1, .5], freckles: [0, 1, 0], moles: [0, 12, 2], blotches: [0, 1, .4],
  smile: [0, 1, 0], speech: [0, 1, 0], blink: [0, 1, 0]
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const bump = (x, r) => Math.exp(-(x*x)/(r*r))
const add = (a, b, s = 1) => a.map((v, i) => v + b[i]*s), sub = (a, b) => add(a, b, -1)
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v/l) }

let library
/** The shared surface: parts, triangles, leg weights and every body type. */
function load() {
  if (library) return library
  const bytes = gunzipSync(Uint8Array.from(atob(humanData), c => c.charCodeAt(0)))
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'HUM1') throw Error('Unknown human data')
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true)
  const { marks, vertices, shapes, parts } = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + size)))
  const triangles = parts.reduce((n, p) => n + p.triangles, 0), values = (marks + vertices)*3
  let at = 8 + size
  const index = new Uint16Array(bytes.slice(at, at += triangles*6).buffer), legs = bytes.slice(at, at += vertices*6)
  if (bytes.length !== at + shapes*values*2) throw Error('Incomplete human data')
  const list = Array.from({ length: shapes }, () => {
    const out = new Float32Array(values), count = values/3
    for (let k = 0; k < 3; k++) for (let i = 0, sum = 0; i < count; i++, at++) {
      const step = bytes[at] | bytes[at + values] << 8
      sum += step << 16 >> 16
      out[3*i + k] = sum/10000
    }
    at += values
    return out
  })
  let start = 0
  for (const part of parts) { part.index = index.subarray(start, start += part.triangles*3) }
  return library = { marks, vertices, parts, legs, shapes: list }
}

// Two sexes by two ages by three weights, then the muscle of each sex.
function mixBody({ figure, age, weight, muscle }) {
  const { shapes, marks } = load(), out = Float32Array.from(shapes[0]), old = (age - 25)/65
  const take = (shape, w) => { if (w) for (let i = 0; i < out.length; i++) out[i] += shape[i]*w }
  for (const [sex, a] of [[0, figure], [1, 1 - figure]]) {
    for (const [o, b] of [[0, 1 - old], [1, old]]) for (const [n, c] of [[0, 1 - Math.abs(weight)], [weight < 0 ? 1 : 2, Math.abs(weight)]]) {
      const shape = sex*6 + o*3 + n
      if (shape) take(shapes[shape], a*b*c)
    }
    // Muscle is stored against the young shape of the same sex.
    const w = a*Math.abs(muscle), base = sex*6
    take(shapes[12 + sex*2 + (muscle > 0 ? 1 : 0)], w)
    if (base) take(shapes[base], -w)
  }
  const points = out.subarray(marks*3), mark = i => [...out.subarray(3*i, 3*i + 3)]
  return { points, eyes: [mark(0), mark(1)], nose: mark(2), mouth: mark(3),
    legs: [4, 8].map(first => ({ hip: mark(first), knee: mark(first + 1), ankle: mark(first + 2), toe: mark(first + 3) })) }
}

// The palette as light skin really reflects: the fairest tones are never white.
function skinColour(name) {
  const c = new Color(skinTones[name]), bright = c.r*.21 + c.g*.72 + c.b*.07
  return c.multiply(new Color(1 - .20*bright, .95 - .24*bright, .93 - .26*bright))
}

// The face sliders, colours and expressions, in millimetres around the eyes.
function face(body, o, skinPart) {
  const { points, eyes, nose, mouth } = body, rest = load().shapes[0], marks = load().marks
  const eyeY = eyes[0][1], eyeZ = eyes[0][2], eyeX = eyes[0][0]*1000
  const noseY = (nose[1] - eyeY)*1000, noseZ = (nose[2] - eyeZ)*1000, mouthY = (mouth[1] - eyeY)*1000, mouthZ = (mouth[2] - eyeZ)*1000
  const width = 1 + .07*o.headWidth, length = 1 + .06*o.headLength, jaw = .11*o.jaw, eyeSize = 1 + .1*o.eyeSize
  const skin = skinColour(o.skin), colours = new Float32Array(skinPart.count*3)
  // The lips of the first shape find the seam, whatever the profile.
  const restMark = (i, k) => rest[3*i + k]*1000, tone = skin.r*.21 + skin.g*.72 + skin.b*.07
  const bend = place => {
    // Moves one point near the head. Returns what the colours need.
    let [x, y, z] = place
    const ax = Math.abs(x), side = Math.sign(x), head = ease(y, -150, -105)*(1 - ease(ax, 100, 120))
    const socket = (1-ease(Math.abs(ax-eyeX), 11, 23))*(1-ease(Math.abs(y), 7, 19))*ease(z, -7, 7)
    const ear = ease(ax, 61, 72)*bump(y+11, 40)*bump(z+71, 32)
    const lower = ease(-y, 27, 84)*ease(z, -78, 0)
    const tip = bump(ax, 16)*bump(y-noseY, 14)*ease(z, noseZ-24, noseZ-8)
    x += socket*(x-side*eyeX)*(eyeSize-1) + ear*(x-side*63)*.16*o.ears
    y += socket*(y*(eyeSize-1)) + ear*(y+10)*.16*o.ears
    z += ear*(z+71)*.16*o.ears + tip*21*.22*o.noseSize
    x *= (1+jaw*lower*head)*(1+tip*.2*o.noseWidth)*(1+(width-1)*head)
    y *= 1+(length-1)*head
    // Expressions, on the finished proportions.
    const open = ease(-(y/length-mouthY), .15, 1.15)*ease(z, mouthZ-32, mouthZ+4)*(1-ease(ax, 8, 31))*head
    const smile = bump(ax-24, 18)*bump(y/length-mouthY, 21)*ease(z, mouthZ-24, mouthZ+4)
    return { at: [x, y, z], ax, socket, ear, open, smile, side, blink: socket*ease(z, 5, 12) }
  }
  for (let i = skinPart.first; i < skinPart.first + skinPart.count; i++) {
    const p = [points[3*i]*1000, (points[3*i+1]-eyeY)*1000, (points[3*i+2]-eyeZ)*1000], c = 3*(i - skinPart.first)
    let shade = 1, lips = 0, flush = 0
    if (p[1] > -160 && Math.abs(p[0]) < 120) {
      const { at, ax, socket, ear, open, smile, side, blink } = bend(p), [, y, z] = p
      lips = bump(ax, 21)*bump(y-mouthY, 8)*ease(z, mouthZ-10, mouthZ-2)
      const rx = Math.abs(restMark(marks + i, 0)), ry = restMark(marks + i, 1) - restMark(3, 1), rz = restMark(marks + i, 2) - restMark(3, 2)
      const inner = (1-ease(rx, 17, 27))*(1-ease(Math.abs(ry), 6, 17))*(1-ease(rz+.016*rx*rx, -2, 1))*ease(rz, -32, -18)
      const seam = bump(ax, 20)*bump(y-mouthY, 1.35)*ease(z, mouthZ-10, mouthZ-1)
      const lash = bump(ax-eyeX, 13)*bump(y-2.9, 1.65)*ease(z, 7, 13)
      shade = (1-.16*socket-.4*seam-.13*ear)*(1-.91*inner)*(1-.45*lash)
      flush = .15*bump(ax-44, 27)*bump(y+38, 27)*ease(z, -30, 5) + .16*bump(ax, 14)*bump(y-noseY, 12)*ease(z, noseZ-20, noseZ) + .16*ear + .05*bump(ax, 22)*bump(y-mouthY+30, 16)
      at[1] += o.speech*-7*open + o.smile*5*smile + o.blink*(-1-at[1])*blink
      at[2] += o.speech*-2*open + o.blink*blink
      at[0] += o.smile*side*3*smile
      points[3*i] = at[0]/1000; points[3*i+1] = at[1]/1000 + eyeY; points[3*i+2] = at[2]/1000 + eyeZ
    }
    const fade = 1 - .45*tone
    colours.set([skin.r*shade*(1+.07*lips+.05*flush), skin.g*shade*(1-(.60*lips+1.3*flush)*fade), skin.b*shade*(1-(.45*lips+flush)*fade)], c)
  }
  return { colours, eyeX, eyeY, eyeZ, width, length, eyeSize, mouthY, mouthZ }
}

// weld: vertices at the same place share a normal.
function normalsOf(position, index, weld) {
  const out = new Float32Array(position.length), at = i => [position[3*i], position[3*i+1], position[3*i+2]]
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i+1], index[i+2]], A = at(a), n = cross(sub(at(b), A), sub(at(c), A))
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) out[3*v+k] += n[k]
  }
  if (weld) {
    const same = new Map(), key = i => at(i).map(v => Math.round(v*1e6)).join()
    for (let i = 0; i < out.length/3; i++) { const k = key(i), sum = same.get(k) ?? [0, 0, 0]; for (let n = 0; n < 3; n++) sum[n] += out[3*i + n]; same.set(k, sum) }
    for (let i = 0; i < out.length/3; i++) out.set(same.get(key(i)), 3*i)
  }
  for (let i = 0; i < out.length; i += 3) out.set(unit([...out.subarray(i, i + 3)]), i)
  return out
}

// Concentric rings give the pupil and the edge of the iris a sharp boundary.
function eyeball(iris) {
  const steps = 24, position = [], colours = [], index = []
  const rings = [[0,0x120f0e],[2.25,0x120f0e],[2.5,iris],[4.9,iris],[5.5,0x372f2b],[5.8,0xe6ded4],[8,0xe6ded4],[11,0xd4ccbf],[14,0xbfb4a6],[15.4,0xa58475]]
  for (const [row, [r, colour]] of rings.entries()) {
    const c = new Color(colour)
    for (let i = 0; i < steps; i++) {
      const t = i*Math.PI*2/steps, a = row*steps + i, b = row*steps + (i+1)%steps
      position.push(r*Math.cos(t)/1000, r*Math.sin(t)/1000, Math.sqrt(Math.max(0, 15.4**2 - r*r))/1000)
      colours.push(c.r, c.g, c.b)
      if (row) index.push(a-steps, a, b, b, b-steps, a-steps)
    }
  }
  // The middle ring has no size, so its inner triangles go.
  return { position, normal: position.map(v => v/.0154), colours, index: index.filter((_, i) => i >= steps*6 || i % 6 < 3) }
}

// Rotations as rows, for the legs.
const about = (axis, angle) => {
  const [x, y, z] = axis, c = Math.cos(angle), s = Math.sin(angle), k = 1 - c
  return [[c+x*x*k, x*y*k-z*s, x*z*k+y*s], [y*x*k+z*s, c+y*y*k, y*z*k-x*s], [z*x*k-y*s, z*y*k+x*s, c+z*z*k]]
}
const turning = (a, b) => {
  a = unit(a); b = unit(b)
  const axis = cross(a, b), s = Math.hypot(...axis)
  return s < 1e-9 ? [[1,0,0],[0,1,0],[0,0,1]] : about(unit(axis), Math.atan2(s, dot(a, b)))
}
const times = (m, v) => m.map(row => dot(row, v))

// The grounds a figure is shown on.
const STEP = .18, RAMP = Math.tan(12 * Math.PI/180)

const stands = {
  flat: () => ({ root: 0, ground: () => 0, step: [0, 0] }),
  ramp: () => ({ root: .42*RAMP, ground: (x, z) => (z + .42)*RAMP, step: [.05, -.05] }),
  step: scale => ({ root: 0, ground: (x, z) => z > .06 ? STEP/scale : 0, step: [.20, -.04] })
}

function groundProp(stand, scale) {
  const step = stand === 'step', depth = step ? .40 : .84, rise = step ? STEP/scale : depth*RAMP
  const geometry = new BoxGeometry(.62, rise, depth).translate(0, rise/2, step ? .06 + depth/2 : 0)
  if (!step) {
    // Shear the box into a wedge that starts at floor level.
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, (p.getZ(i) + depth/2)*RAMP + 1e-4)
    geometry.computeVertexNormals()
  }
  return geometry.scale(scale, scale, scale)
}

/** Puts both feet on the ground and bends the legs to suit. */
function stand(body, positions, normals, name, scale) {
  if (name === 'flat') return
  const { root, ground, step } = stands[name](scale), { legs } = body, { legs: weights } = load()
  const heading = legs.map(({ ankle, toe }) => Math.atan2(toe[0] - ankle[0], toe[2] - ankle[2]))
  const feet = legs.map(({ ankle }, i) => ({ ankle: [ankle[0], ankle[1], ankle[2] + step[i]], heading: heading[i], contact: 1 }))
  const options = { ankle: (legs[0].ankle[1] + legs[1].ankle[1])/2, heel: footDefaults.heel, toe: footDefaults.toe }
  const { feet: planted, hip } = solveFeet({ feet, root, ground, options }), lift = [0, root + hip, 0]
  const moves = legs.flatMap(({ hip: from, knee, ankle }, i) => {
    const top = add(from, lift), foot = add([feet[i].ankle[0], feet[i].ankle[1] + root, feet[i].ankle[2]], planted[i].offset)
    const thigh = Math.hypot(...sub(knee, from)), shank = Math.hypot(...sub(ankle, knee)), line = sub(foot, top), d = unit(line)
    const reach = Math.min(Math.hypot(...line), (thigh + shank)*.9999), along = (thigh*thigh - shank*shank + reach*reach)/(2*reach)
    const front = [Math.sin(heading[i]), 0, Math.cos(heading[i])], side = unit(add(front, d, -dot(front, d)))
    const bent = add(add(top, d, along), side, Math.sqrt(Math.max(0, thigh*thigh - along*along)))
    const tilt = about([front[2], 0, -front[0]], -planted[i].pitch)
    return [[turning(sub(knee, from), sub(bent, top)), from, top], [turning(sub(ankle, knee), sub(foot, bent)), knee, bent], [tilt, ankle, foot]]
  })
  for (let i = 0; i < positions.length/3; i++) {
    const p = [...positions.subarray(3*i, 3*i+3)], n = [...normals.subarray(3*i, 3*i+3)]
    let rest = 1, q = [0, 0, 0], m = [0, 0, 0]
    moves.forEach(([turn, from, to], b) => {
      const w = weights[6*i + b]/255
      if (!w) return
      rest -= w
      q = add(q, add(times(turn, sub(p, from)), to), w)
      m = add(m, times(turn, n), w)
    })
    positions.set(add(q, add(p, lift), rest), 3*i)
    normals.set(unit(add(m, n, rest)), 3*i)
  }
  return lift
}

/**
 * A whole invented adult, dressed, facing +Z with the soles on Y=0. height is the
 * stature from floor to crown without hair. One body for every figure, age, weight
 * and muscle. Skin colour never changes a shape. Nobody younger than 25 is modelled.
 */
export function human({ skinMap: photo, ...options } = {}) {
  const o = { skin: 'light', complexion: 'random', hair: 'short', beard: 'none', hairColour: 'brown', eyes: 'brown', shirt: 'teal', trousers: 'denim', shoes: 'charcoal', stand: 'flat',
    ...Object.fromEntries(Object.entries(humanRanges).map(([key, [,, value]]) => [key, value])) }
  for (const key of Object.keys(options)) if (!Object.hasOwn(o, key)) throw RangeError('Unknown option: ' + key)
  for (const [key, value] of Object.entries(options)) if (value !== undefined) o[key] = value
  for (const [key, [least, most]] of Object.entries(humanRanges)) {
    if (!Number.isFinite(o[key]) || o[key] < least || o[key] > most) throw RangeError(`Expected ${key} from ${least} to ${most}`)
  }
  for (const [key, table] of Object.entries({ skin: skinTones, hairColour: hairColours, eyes: eyeColours, hair: hairStyles, beard: beardStyles, shirt: clothColours, trousers: clothColours, shoes: clothColours, stand: stands })) {
    if (!Object.hasOwn(table, o[key])) throw RangeError(`Unknown ${key}: ${o[key]}`)
  }
  if (photo && (!(photo.width > 0 && photo.height > 0) || photo.data?.length !== photo.width*photo.height*4)) throw RangeError('Expected a skin map as { data, width, height } in RGBA')
  if (o.complexion !== 'random' && !skinNames.includes(o.complexion)) throw RangeError('Unknown complexion: ' + o.complexion)
  if (!Number.isInteger(o.seed) || !Number.isInteger(o.moles)) throw RangeError('Expected seed and moles as whole numbers')
  if (!Number.isInteger(o.age)) throw RangeError('Expected age in whole years')

  const { parts } = load(), body = mixBody(o), { points } = body, skin = parts[0], look = face(body, o, skin)
  let low = Infinity, crown = -Infinity
  for (let i = 1; i < points.length; i += 3) { low = Math.min(low, points[i]); crown = Math.max(crown, points[i]) }
  for (let i = 1; i < points.length; i += 3) points[i] -= low
  const { eyeX, eyeZ, width, length, eyeSize } = look, eyeY = look.eyeY - low, scale = o.height/(crown - low)
  for (const leg of body.legs) for (const joint of Object.values(leg)) joint[1] -= low

  const near = part => Array.from({ length: part.index.length/3 }, (_, t) => [0, 1, 2].map(k => { const i = 3*part.index[3*t + k]; return [points[i]*1000, (points[i+1] - eyeY)*1000, (points[i+2] - eyeZ)*1000] }))
  const hair = growHair(o.hair, { skin: near(skin).filter(t => t.some(p => p[1] > -270 && Math.abs(p[0]) < 120)), shirt: near(parts.find(p => p.name === 'shirt')), age: o.age, figure: o.figure }), normals = new Float32Array(points.length)
  for (const { index } of parts) normalsOf(points, index).forEach((v, i) => { if (v) normals[i] = v })
  const strands = bristles(points, normals, skin, o)
  const lift = stand(body, points, normals, o.stand, scale) ?? [0, 0, 0]

  const root = new Group()
  root.name = 'Human'
  const mesh = (name, { position, normal, index, colours, uv }, material, at = lift) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position, (v, i) => (v + at[i % 3])*scale), 3))
    geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(normal), 3))
    if (colours) geometry.setAttribute('color', new BufferAttribute(Float32Array.from(colours, v => Math.min(1, v)), 3))
    if (uv) geometry.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2))
    geometry.setIndex([...index])
    const part = new Mesh(geometry, new MeshStandardMaterial({ metalness: 0, vertexColors: Boolean(colours), ...material }))
    part.name = name
    root.add(part)
    return part
  }
  const cloth = { shirt: { name: 'jersey', color: clothColours[o.shirt], roughness: .86, side: DoubleSide }, trousers: { name: 'twill', color: clothColours[o.trousers], roughness: .82, side: DoubleSide },
    shoes: { name: 'leather', color: clothColours[o.shoes], roughness: .5 }, soles: { name: 'rubber', color: 0xd9d5ca, roughness: .8 } }
  for (const { name, first, count, index } of parts) {
    const own = name === 'skin' && faceSurface(), pick = values => own ? own.of.flatMap(i => [...values.subarray(3*i, 3*i + 3)]) : values
    mesh(name[0].toUpperCase() + name.slice(1), { position: pick(points.subarray(3*first, 3*(first + count))), normal: pick(normals.subarray(3*first, 3*(first + count))),
      index: own ? own.index : Array.from(index, i => i - first), ...own && { colours: pick(Float32Array.from(look.colours, v => v*skinLayout.gain)), uv: own.uv } }, cloth[name] ?? { name: 'skin', roughness: .58, map: skinTexture(o, photo ?? complexionOf(o)) }, [0, 0, 0])
  }
  const ball = eyeball(eyeColours[o.eyes]), eyes = { position: [], normal: [], colours: [], index: [] }
  for (const side of [1, -1]) {
    const first = eyes.position.length/3
    for (let i = 0; i < ball.position.length; i += 3) {
      const [x, y, z] = ball.position.slice(i, i + 3)
      eyes.position.push(side*eyeX*width/1000 + x*eyeSize*width, eyeY + y*eyeSize*length, eyeZ + z)
    }
    eyes.normal.push(...ball.normal); eyes.colours.push(...ball.colours); eyes.index.push(...ball.index.map(i => i + first))
  }
  mesh('Eyes', eyes, { name: 'eyes', roughness: .2 })
  // The dark behind the lips, so an open mouth never shows the inside of the head.
  const mouth = { position: [], index: [] }
  for (let i = -11; i <= 11; i++) {
    const x = 2.5*i, z = look.mouthZ - 1.5 - .018*x*x, a = (i + 11)*2
    for (const y of [-6 - 7*o.speech, 4]) mouth.position.push(x*width/1000, eyeY + (look.mouthY + y)*length/1000, eyeZ + z/1000)
    if (i > -11) mouth.index.push(a-2, a, a+1, a+1, a-1, a-2)
  }
  mesh('Mouth', { ...mouth, normal: normalsOf(mouth.position, mouth.index) }, { name: 'mouth', color: 0x2c1512, roughness: .7 })
  const growth = { roughness: .56, map: strandTexture(), alphaTest: .4, side: DoubleSide }, base = new Color(hairColours[o.hairColour]), silver = new Color(0xc4beb4), band = new Color(clothColours[o.shirt])
  // The texture's streaks darken the hair, so its colour is lifted to match. Bristles turn grey one by one.
  const dyed = (tones, only) => tones.flatMap((tone, i) => {
    if (only && i >= only[0] && i < only[1]) return [band.r, band.g, band.b]
    const c = base.clone().lerp(silver, only === null ? jitter(Math.floor(i/5), 91) < o.grey ? .9 : .25*o.grey : o.grey**1.4)
    return [c.r, c.g, c.b].map(v => v*tone*(only === null ? 1.15 : 1.35))
  })
  if (strands.index.length) mesh('Bristles', { ...strands, colours: dyed(strands.tones, null) }, { name: 'bristles', roughness: .56, side: DoubleSide })
  if (hair) {
    const position = hair.position.map((v, i) => v/1000 + [0, eyeY, eyeZ][i % 3])
    mesh('Hair', { position, uv: hair.uv, index: hair.index, colours: dyed(hair.tones, hair.band), normal: normalsOf(position, hair.index, true) }, { name: 'hair', ...growth })
  }
  if (o.stand !== 'flat') {
    const prop = new Mesh(groundProp(o.stand, scale), new MeshStandardMaterial({ name: 'ground', color: 0x8d8a83, roughness: .9 }))
    prop.name = 'Ground'
    root.add(prop)
  }
  return { root }
}

// Where every vertex of the skin lies on the base shape, in millimetres round the eyes, and on the map.
let laid
export function faceSurface() {
  if (laid) return laid
  const { shapes, marks, parts } = load(), rest = shapes[0], { first, count, index } = parts[0], eyes = [rest[1], rest[2]]
  const at = Array.from({ length: count }, (_, i) => [0, 1, 2].map(k => (rest[3*(marks + first + i) + k] - (k ? eyes[k - 1] : 0))*1000)), uv = at.flatMap(p => skinPlace(...p))
  // The place on the base shape under each cell of the map, nearest first.
  const N = 256, under = new Float32Array(N*N*3), depth = new Float32Array(N*N)
  for (let t = 0; t < index.length; t += 3) {
    const ids = [0, 1, 2].map(k => index[t + k] - first), [a, b, c] = ids.map(i => [uv[2*i]*N - .5, uv[2*i + 1]*N - .5]), det = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0])
    if (det < 1e-9 || Math.min(a[1], b[1], c[1]) < 0) continue
    for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(N - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(N - 1, Math.max(a[0], b[0], c[0])); x++) {
      const v = ((x-a[0])*(c[1]-a[1]) - (y-a[1])*(c[0]-a[0]))/det, w = ((b[0]-a[0])*(y-a[1]) - (b[1]-a[1])*(x-a[0]))/det
      if (v < -.001 || w < -.001 || v + w > 1.001) continue
      const p = [0, 1, 2].map(k => at[ids[0]][k]*(1-v-w) + at[ids[1]][k]*v + at[ids[2]][k]*w), out = Math.hypot(p[0], p[2] - skinLayout.middle)
      if (out > depth[y*N + x]) { depth[y*N + x] = out; under.set(p, 3*(y*N + x)) }
    }
  }
  // Triangles that would stretch over the map, at the nape, the crown and in the throat, get
  // corners of their own on the plain rim. of names the vertex that each corner comes from.
  const of = at.map((_, i) => i), drawn = Uint16Array.from(index, i => i - first), copies = new Map()
  for (let t = 0; t < drawn.length; t += 3) {
    const ids = [...drawn.subarray(t, t + 3)], wide = k => Math.max(...ids.map(i => uv[2*i + k])) - Math.min(...ids.map(i => uv[2*i + k]))
    if (Math.max(wide(0), wide(1)) > .25) ids.forEach((i, k) => {
      if (!copies.has(i)) { copies.set(i, of.length); of.push(i); at.push(at[i]); uv.push(.5, 0) }
      drawn[t + k] = copies.get(i)
    })
  }
  return laid = { at, uv: Float32Array.from(uv), index: drawn, of, under, N, eyeX: rest[0]*1000, seam: (rest[10] - eyes[0])*1000 }
}

// A saved skin brings its own pores and lines. Freckles, moles and blotches are laid over it.
let worn = {}
function complexionOf({ complexion, seed, age, pores, freckles, moles, blotches }) {
  const key = [complexion, seed, age, pores, freckles, moles, blotches].join()
  // The last one is kept, so other changes to the same person are quick.
  if (worn.key !== key) worn = { key, map: complexion === 'random' ? skinMap({ seed, age, pores, freckles, moles, blotches })
    : savedSkin(complexion, skinMap({ seed, pores: 0, lines: 0, freckles, moles, blotches })) }
  return worn.map
}

// How much of the skin at a place of the base shape is brow, from 0 to 1.
function browAt([x, y, z], eyeX, full) {
  const t = (Math.abs(x) - eyeX + 16)/40
  if (t < -.1 || t > 1.05 || z < -40) return 0
  const centre = 14.5 + 5*Math.sin(clamp(t)*Math.PI) - 4*t, half = 3.5*(1 + .45*full)*(1 - .72*clamp(t)**2)
  return ease(half + .8 - Math.abs(y - centre), 0, 1.8)*ease(t, -.06, .14)*(1 - .5*ease(t, .7, 1))
}

// The skin's own map with what grows on it: the shade of a beard and the brows.
function skinTexture(o, map) {
  const { under, N, eyeX, seam } = faceSurface(), { width, height, data } = map, out = Uint8Array.from(data), beard = beardStyles[o.beard]
  const skin = skinColour(o.skin), hair = [hairColours[o.hairColour], 0xb5afa6].map(c => new Color(c)), tone = hair[0].clone().lerp(hair[1], .8*o.grey)
  const ratio = ['r', 'g', 'b'].map(k => Math.min(1.25, tone[k]/skin[k]))
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = Math.min(N - 1, Math.floor((x + .5)/width*N)), j = Math.min(N - 1, Math.floor((y + .5)/height*N)), at = 3*(j*N + i), k = 4*(y*width + x)
    // Between the cells, so no edge is a stair.
    const i2 = Math.min(N - 1, i + 1), j2 = Math.min(N - 1, j + 1), u = clamp((x + .5)/width*N - .5 - i), v = clamp((y + .5)/height*N - .5 - j)
    if (!under[at + 2] && !under[at + 1] || !beard && (under[at + 1] < 4 || under[at + 1] > 32) || under[at + 1] > 40) continue
    const near = [at, 3*(j*N+i2), 3*(j2*N+i), 3*(j2*N+i2)].every(n => under[n + 1] || under[n + 2])
    const p = [0, 1, 2].map(n => !near ? under[at + n] : (under[at+n]*(1-u) + under[3*(j*N+i2)+n]*u)*(1-v) + (under[3*(j2*N+i)+n]*(1-u) + under[3*(j2*N+i2)+n]*u)*v)
    let cover = .6*browAt(p, eyeX, o.brows)
    if (beard) {
      const [cheek, lip] = beardAt(beard, Math.abs(p[0])/(2*eyeX), (p[1] - seam)/(2*eyeX), p[2]), grown = Math.max(cheek, lip)*ease(p[1], -127, -114) // The neck uses the lower rim, so the paint ends above it.
      // Cut hairs are dark points, each about half a millimetre.
      const point = jitter(x + 1.7*y, 3) < .34 ? 1 : .35
      cover = Math.max(cover, grown*beard.paint*(beard.length ? .8 + .2*point : point*1.25))
    }
    if (cover > .01) for (let c = 0; c < 3; c++) out[k + c] = gainByte(byteGain(out[k + c])*(1 + (ratio[c] - 1)*Math.min(1, cover)))
  }
  return Object.assign(new DataTexture(out, width, height), { name: 'skin', colorSpace: SRGBColorSpace, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping,
    magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true })
}

// Beard, moustache and brows, hair by hair. Each is rooted in the skin, lies the way it grows and ends in a point.
function bristles(points, normals, part, o) {
  const { at, eyeX, seam } = faceSurface(), beard = beardStyles[o.beard], out = { position: [], normal: [], tones: [], index: [] }, cells = { beard: [], brow: [] }
  const place = i => [points[3*i], points[3*i+1], points[3*i+2]].map(v => v*1000)
  for (let t = 0; t < part.index.length; t += 3) {
    const ids = [...part.index.subarray(t, t + 3)], home = [0, 1, 2].map(k => ids.reduce((s, i) => s + at[i - part.first][k], 0)/3)
    if (home[1] < -135 || home[1] > 32 || home[2] < -92) continue
    const [a, b, c] = ids.map(place), n = cross(sub(b, a), sub(c, a)), area = Math.hypot(...n)/2
    const brow = Math.max(...ids.map(i => browAt(at[i - part.first], eyeX, o.brows)))
    if (brow > .02) cells.brow.push([ids, area])
    if (beard?.length) {
      const cover = Math.max(...ids.map(i => { const p = at[i - part.first]; return Math.max(...beardAt(beard, Math.abs(p[0])/(2*eyeX), (p[1] - seam)/(2*eyeX), p[2])) }))
      if (cover > .04) cells.beard.push([ids, area])
    }
  }
  const grow = (list, every, salt, shape) => {
    let left = 0, n = 0
    for (const [ids, area] of list) for (left += area/every; left > 0; left--, n++) {
      let u = jitter(n, salt), v = jitter(n, salt + 1)
      if (u + v > 1) { u = 1 - u; v = 1 - v }
      const w = [1 - u - v, u, v], blend = of => ids.reduce((s, i, k) => add(s, of(i), w[k]), [0, 0, 0]), home = blend(i => at[i - part.first])
      const hair = shape(home, n)
      if (!hair) continue
      const normal = unit(blend(i => [...normals.subarray(3*i, 3*i+3)])), root = blend(place), { flow, long, wide, lift, curl, tone } = hair
      const lie = unit(add(flow, normal, -dot(flow, normal))), side = cross(lie, normal), first = out.tones.length
      // Bowed out from the root and in again toward the tip.
      for (const [t, stand, thin] of [[0, 0, 1], [.5, .62, .8], [1, 1 - curl, 0]]) for (const s of thin ? [-1, 1] : [0]) {
        const p = add(add(add(root, lie, long*t), normal, .1 + lift*stand), side, s*wide*thin/2)
        out.position.push(...p.map(q => q/1000)); out.normal.push(...unit(add(normal, side, s*.5))); out.tones.push(tone*(.84 + .3*t))
      }
      out.index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2, first + 2, first + 3, first + 4)
    }
  }
  const across = p => Math.sign(p[0]) || 1
  if (beard?.length) grow(cells.beard, beard.stands ? 4.4 : 4, 50, (p, n) => {
    const d = Math.abs(p[0])/(2*eyeX), [cheek, lip] = beardAt(beard, d, (p[1] - seam)/(2*eyeX), p[2]), cover = Math.max(cheek, lip)
    if (cover < .12 + .75*jitter(n, 61)) return null
    const side = ease(d, .5, 1.05), moustache = lip > cheek, uneven = .7 + .6*jitter(n, 62), lean = .5*(jitter(n, 63) - .5), tone = .72 + .5*jitter(n, 64)
    if (moustache) return { flow: [across(p)*(.25 + 1.7*d) + lean, -1, .1], long: Math.min(Math.min(beard.length, 8)*uneven*mixed(.75, 1.15, ease(d, .1, .4)), Math.max(1.5, ((p[1] - seam)/(2*eyeX) - along(lipLow, d))*2*eyeX + 1)), wide: .56, lift: .9, curl: .5, tone }
    const long = beard.length*mixed(1, .5, side)*uneven*mixed(.6, 1, cheek)
    return { flow: [across(p)*(.12 + .3*d) + lean, -1, -.7*side], long, wide: .56, lift: (beard.stands ? .42 : .2)*long, curl: .55, tone }
  })
  grow(cells.brow, 1.6, 70, (p, n) => {
    if (browAt(p, eyeX, o.brows) < .25 + .5*jitter(n, 81)) return null
    const t = clamp((Math.abs(p[0]) - eyeX + 16)/40), angle = 1.15*(1 - t)**2 - .42*t + .3*(jitter(n, 82) - .5)
    return { flow: [across(p)*Math.cos(angle), Math.sin(angle), 0], long: (5.5 - 1.5*t)*(.7 + .5*jitter(n, 83)), wide: .42, lift: .5, curl: .4, tone: .7 + .4*jitter(n, 84) }
  })
  return out
}
const mixed = (a, b, t) => a + (b - a)*t
