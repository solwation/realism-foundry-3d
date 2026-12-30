import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three'
import { gunzipSync } from 'three/addons/libs/fflate.module.js'
import { humanData } from './human-data.js'
import { footDefaults, solveFeet } from './foot-contact.js'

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
export const hairStyles = ['none', 'cropped', 'short']

/** Numbers as [least, most, default]. Shape and face values are 0 at the middle. */
export const humanRanges = {
  height: [1.45, 2.1, 1.75],
  figure: [0, 1, 1],      // 0 woman, 1 man
  age: [25, 90, 30],     // whole years
  weight: [-1, 1, 0], muscle: [-1, 1, 0],
  headWidth: [-1, 1, 0], headLength: [-1, 1, 0], jaw: [-1, 1, 0], eyeSize: [-1, 1, 0],
  noseSize: [-1, 1, 0], noseWidth: [-1, 1, 0], ears: [-1, 1, 0], brows: [-1, 1, 0],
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

// The face sliders, colours and expressions, in millimetres around the eyes.
function face(body, o, skinPart) {
  const { points, eyes, nose, mouth } = body, rest = load().shapes[0], marks = load().marks
  const eyeY = eyes[0][1], eyeZ = eyes[0][2], eyeX = eyes[0][0]*1000
  const noseY = (nose[1] - eyeY)*1000, noseZ = (nose[2] - eyeZ)*1000, mouthY = (mouth[1] - eyeY)*1000, mouthZ = (mouth[2] - eyeZ)*1000
  const width = 1 + .07*o.headWidth, length = 1 + .06*o.headLength, jaw = .11*o.jaw, eyeSize = 1 + .1*o.eyeSize
  const skin = new Color(skinTones[o.skin]).multiply(new Color(1, .93, .92)), colours = new Float32Array(skinPart.count*3), scalp = new Float32Array(skinPart.count).fill(-999)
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
      // Distance in millimetres inside the hairline.
      scalp[i - skinPart.first] = hairline(p, o)
    }
    const fade = 1 - .45*tone
    colours.set([skin.r*shade*(1+.07*lips+.05*flush), skin.g*shade*(1-(.60*lips+1.3*flush)*fade), skin.b*shade*(1-(.45*lips+flush)*fade)], c)
  }
  return { colours, scalp, eyeX, eyeY, eyeZ, width, length, eyeSize, mouthY, mouthZ }
}

// How far inside the hairline a point of the scalp lies, in millimetres.
function hairline([x, y, z], o) {
  const ax = Math.abs(x), old = (o.age - 25)/65*o.figure
  // Azimuth from the front, around the middle of the skull.
  const a = Math.atan2(ax, z + 85), front = 60 + 9*old + 9*ease(a, .25, .62)*(1 + old) - 2*bump(a, .2)
  const temple = 1 - ease(a, .70, 1.0), sideburn = ease(a, .9, 1.0)*(1 - ease(a, 1.10, 1.22)), back = ease(a, 1.5, 1.95)
  let edge = front*temple + (1 - temple)*(18 - 30*sideburn - 72*back)
  // Over the ear and round behind it.
  edge = Math.max(edge, 27*bump(a - 1.42, .20) - 200*(a > 1.62))
  return Math.min(y - edge + 1.2*Math.sin(a*23 + y*.13)*Math.sin(a*11), ax > 76 && y < 34 && z > -115 ? (76 - ax)*2 : 999)
}

// The body's own scalp lifted off the skull, on a finer mesh. It dips under the skin at
// the hairline, so the edge is a clean line and not a stair of triangles.
function hairOf(points, part, o, eyeY, eyeZ, limit) {
  if (o.hair === 'none') return null
  const local = p => [p[0]*1000, (p[1] - eyeY)*1000, (p[2] - eyeZ)*1000]
  let index = [], at = []
  const ids = new Map(), get = v => { if (!ids.has(v)) { ids.set(v, at.length); at.push([points[3*v], points[3*v+1], points[3*v+2]]) } return ids.get(v) }
  for (let i = 0; i < part.index.length; i += 3) {
    const tri = [...part.index.subarray(i, i + 3)]
    if (tri.every(v => limit[v - part.first] > -26)) index.push(...tri.map(get))
  }
  for (let level = 0; level < 2; level++) {
    // Curved subdivision: each new point leans toward the tangent planes of its edge.
    const normal = normalsOf(at.flat(), index), middle = new Map(), next = []
    const mid = (a, b) => {
      const key = a < b ? a + ' ' + b : b + ' ' + a
      if (!middle.has(key)) {
        const p = at[a].map((v, k) => (v + at[b][k])/2), lean = [a, b].map(v => { const n = [...normal.subarray(3*v, 3*v+3)]; return add(p, n, -dot(sub(p, at[v]), n)) })
        middle.set(key, at.length)
        at.push(p.map((v, k) => .3*v + .35*(lean[0][k] + lean[1][k])))
      }
      return middle.get(key)
    }
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.slice(i, i + 3), [d, e, f] = [mid(a, b), mid(b, c), mid(c, a)]
      next.push(a, d, f, d, b, e, f, e, c, d, e, f)
    }
    index = next
  }
  const normal = normalsOf(at.flat(), index), depth = at.map(p => hairline(local(p), o)), tones = [], base = new Color(hairColours[o.hairColour])
  const position = at.flatMap((p, i) => {
    const [x, y, z] = local(p), a = Math.atan2(x, z + 85), top = ease(y, 10, 95)
    const thick = o.hair === 'cropped' ? 4 : 7 + 13*top
    const wave = o.hair === 'short' ? (1.3*Math.cos(7*a + 1.3 + y*.03) + 1.1*Math.cos(17*a + .4 + y*.05) + .5*Math.cos(41*a + y*.04))*(.35 + .65*top) : 0
    const rise = clamp(depth[i]/(o.hair === 'cropped' ? 9 : 34))**.7
    // Darker between the locks and where the scalp shows through.
    tones.push((.8 + .2*rise)*(1 + .09*wave)*(1 + .10*Math.sin(a*97 + y*.21 + 2*Math.sin(y*.09))*Math.sin(a*61 - y*.12)))
    const out = depth[i] < 0 ? Math.max(-4, depth[i]*.5) : (thick + wave)*rise
    return add(p, [...normal.subarray(3*i, 3*i+3)], out/1000)
  })
  // Nothing buried deep under the skin is kept.
  const kept = [], used = new Map(), out = [], colours = []
  for (let i = 0; i < index.length; i += 3) if (index.slice(i, i + 3).some(v => depth[v] > -3)) {
    for (const v of index.slice(i, i + 3)) { if (!used.has(v)) { used.set(v, out.length/3); out.push(...position.slice(3*v, 3*v+3)); colours.push(base.r*tones[v], base.g*tones[v], base.b*tones[v]) } kept.push(used.get(v)) }
  }
  return { position: Float32Array.from(out), index: kept, colours }
}

function normalsOf(position, index) {
  const out = new Float32Array(position.length), at = i => [position[3*i], position[3*i+1], position[3*i+2]]
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i+1], index[i+2]], A = at(a), n = cross(sub(at(b), A), sub(at(c), A))
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) out[3*v+k] += n[k]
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
export function human(options = {}) {
  const o = { skin: 'light', hair: 'short', hairColour: 'brown', eyes: 'brown', shirt: 'teal', trousers: 'denim', shoes: 'charcoal', stand: 'flat',
    ...Object.fromEntries(Object.entries(humanRanges).map(([key, [,, value]]) => [key, value])) }
  for (const key of Object.keys(options)) if (!Object.hasOwn(o, key)) throw RangeError('Unknown option: ' + key)
  for (const [key, value] of Object.entries(options)) if (value !== undefined) o[key] = value
  for (const [key, [least, most]] of Object.entries(humanRanges)) {
    if (!Number.isFinite(o[key]) || o[key] < least || o[key] > most) throw RangeError(`Expected ${key} from ${least} to ${most}`)
  }
  for (const [key, table] of Object.entries({ skin: skinTones, hairColour: hairColours, eyes: eyeColours, shirt: clothColours, trousers: clothColours, shoes: clothColours, stand: stands })) {
    if (!Object.hasOwn(table, o[key])) throw RangeError(`Unknown ${key}: ${o[key]}`)
  }
  if (!Number.isInteger(o.age)) throw RangeError('Expected age in whole years')
  if (!hairStyles.includes(o.hair)) throw RangeError('Unknown hair: ' + o.hair)

  const { parts } = load(), body = mixBody(o), { points } = body, skin = parts[0], look = face(body, o, skin)
  let low = Infinity, crown = -Infinity
  for (let i = 1; i < points.length; i += 3) { low = Math.min(low, points[i]); crown = Math.max(crown, points[i]) }
  for (let i = 1; i < points.length; i += 3) points[i] -= low
  const { eyeX, eyeZ, width, length, eyeSize } = look, eyeY = look.eyeY - low, scale = o.height/(crown - low)
  for (const leg of body.legs) for (const joint of Object.values(leg)) joint[1] -= low

  const hair = hairOf(points, skin, o, eyeY, eyeZ, look.scalp), normals = new Float32Array(points.length)
  for (const { index } of parts) normalsOf(points, index).forEach((v, i) => { if (v) normals[i] = v })
  const lift = stand(body, points, normals, o.stand, scale) ?? [0, 0, 0]

  const root = new Group()
  root.name = 'Human'
  const mesh = (name, { position, normal, index, colours }, material, at = lift) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position, (v, i) => (v + at[i % 3])*scale), 3))
    geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(normal), 3))
    if (colours) geometry.setAttribute('color', new BufferAttribute(Float32Array.from(colours), 3))
    geometry.setIndex([...index])
    const part = new Mesh(geometry, new MeshStandardMaterial({ metalness: 0, vertexColors: Boolean(colours), ...material }))
    part.name = name
    root.add(part)
    return part
  }
  const cloth = { shirt: { name: 'jersey', color: clothColours[o.shirt], roughness: .86, side: DoubleSide }, trousers: { name: 'twill', color: clothColours[o.trousers], roughness: .82, side: DoubleSide },
    shoes: { name: 'leather', color: clothColours[o.shoes], roughness: .5 }, soles: { name: 'rubber', color: 0xd9d5ca, roughness: .8 } }
  for (const { name, first, count, index } of parts) {
    mesh(name[0].toUpperCase() + name.slice(1), { position: points.subarray(3*first, 3*(first + count)), normal: normals.subarray(3*first, 3*(first + count)),
      index: Array.from(index, i => i - first), colours: name === 'skin' && look.colours }, cloth[name] ?? { name: 'skin', roughness: .62 }, [0, 0, 0])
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
  mesh('Brows', browsOf(points, skin, look, o, eyeY, lift), { name: 'brows', color: new Color(hairColours[o.hairColour]).lerp(new Color(skinTones[o.skin]), .22), roughness: .9 })
  if (hair) mesh('Hair', { ...hair, normal: normalsOf(hair.position, hair.index) }, { name: 'hair', roughness: .68 })
  if (o.stand !== 'flat') {
    const prop = new Mesh(groundProp(o.stand, scale), new MeshStandardMaterial({ name: 'ground', color: 0x8d8a83, roughness: .9 }))
    prop.name = 'Ground'
    root.add(prop)
  }
  return { root }
}

// A tapered brow laid on the forehead over each eye.
function browsOf(points, part, { eyeX, eyeZ, width, length }, o, eyeY, lift) {
  const near = [], position = [], index = [], at = i => [0, 1, 2].map(k => points[3*i + k] - lift[k])
  for (let i = 0; i < part.index.length; i += 3) {
    const tri = [...part.index.subarray(i, i + 3)].map(at)
    if (tri.some(p => p[1] > eyeY && p[1] < eyeY + .036 && p[2] > eyeZ - .022)) near.push(tri)
  }
  const front = (x, y) => {
    let best = -Infinity
    for (const [a, b, c] of near) {
      const det = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0])
      if (Math.abs(det) < 1e-12) continue
      const u = ((x-a[0])*(c[1]-a[1]) - (y-a[1])*(c[0]-a[0]))/det, v = ((b[0]-a[0])*(y-a[1]) - (b[1]-a[1])*(x-a[0]))/det
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) best = Math.max(best, a[2] + u*(b[2]-a[2]) + v*(c[2]-a[2]))
    }
    return best
  }
  for (const side of [-1, 1]) {
    const start = position.length/3
    for (let i = 0; i <= 14; i++) {
      const t = i/14, x = side*width*(eyeX - 14 + 36*t)/1000
      const centre = eyeY + (.014 + .005*Math.sin(t*Math.PI) - .004*t)*length
      const half = .0024*(1 + .4*o.brows)*(1-.8*t*t)*(.45+.55*ease(t, 0, .2))
      const row = [centre - half, centre, centre + half].map(y => [x, y, front(x, y)])
      const z = Math.max(...row.map(p => p[2]).filter(Number.isFinite), eyeZ)
      row.forEach(([px, py, pz], k) => position.push(px, py, (Number.isFinite(pz) ? pz : z) + (k === 1 ? .0014 : .0002)))
      const a = start + 3*i
      if (i) for (const k of [0, 1]) index.push(...(side === 1 ? [a-3+k, a+k, a+k+1, a+k+1, a-2+k, a-3+k] : [a-3+k, a+k+1, a+k, a+k+1, a-3+k, a-2+k]))
    }
  }
  return { position, index, normal: normalsOf(position, index) }
}
