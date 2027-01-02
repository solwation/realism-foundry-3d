import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bends } from './swim.js'

// A white shark along z from the tail at −.5 to the nose at .5, in parts of its whole length. Lengths of the head, heights and places of the
// fins, gills and tail follow the means in Cooper and others 2020 (see PROVENANCE.md). Widths, edges and colours are set by eye.
const { clamp, lerp, smoothstep } = T.MathUtils
const length = 3.2
// z, half the width, back, belly, and how round the section is. Below 2 the sides run out to a keel.
const profile = [
  [-0.4, 0.0115, 0.0125, -0.0125, 1.25],
  [-0.375, 0.0215, 0.0155, -0.0155, 1.15],
  [-0.335, 0.0235, 0.021, -0.022, 1.35],
  [-0.27, 0.03, 0.034, -0.035, 1.8],
  [-0.18, 0.05, 0.054, -0.057, 2],
  [-0.08, 0.069, 0.074, -0.078, 2.05],
  [0.02, 0.082, 0.088, -0.09, 2.1],
  [0.12, 0.088, 0.094, -0.092, 2.1],
  [0.21, 0.085, 0.088, -0.087, 2.1],
  [0.29, 0.076, 0.074, -0.076, 2.1],
  [0.36, 0.063, 0.056, -0.062, 2.1],
  [0.42, 0.0475, 0.037, -0.046, 2.1],
  [0.46, 0.0325, 0.021, -0.0325, 2.05],
  [0.483, 0.0215, 0.0105, -0.0225, 2],
  [0.494, 0.0135, 0.004, -0.016, 2],
  [0.4985, 0.0065, -0.0015, -0.0105, 2],
  [0.5, 0, -0.0055, -0.0055, 2],
]
const colour = {
  back: 0x424b51,
  side: 0x67727a,
  belly: 0xe6e4dd,
  fin: 0x4b555c,
  tip: 0x23282c,
  gill: 0x1a1f22,
  gum: 0xa8605a,
  mouth: 0x58211f,
  tooth: 0xf3ecdc,
  eye: 0x07090b,
  flesh: 0x8a2a24,
}
const tone = Object.fromEntries(Object.entries(colour).map(([name, hex]) => [name, new T.Color(hex)]))
// The mouth runs in a broad arc from both corners to just behind the snout. The jaw hangs in its corners.
const mouth = { corner: 0.39, front: 0.453 }

/** A smooth curve through rows of numbers, the first of each being the place along it. */
function through(rows, at) {
  let i = 1
  while (i < rows.length - 1 && at > rows[i][0]) i++
  const a = rows[i - 1], b = rows[i], before = rows[i - 2] ?? a, after = rows[i + 1] ?? b, wide = b[0] - a[0], t = clamp((at - a[0]) / wide, 0, 1)
  return a.slice(1).map((v, k) => {
    const end = b[k + 1], from = ((end - before[k + 1]) / (b[0] - before[0])) * wide, to = ((after[k + 1] - v) / (after[0] - a[0])) * wide
    return (2 * v - 2 * end + from + to) * t ** 3 + (3 * end - 3 * v - 2 * from - to) * t ** 2 + from * t + v
  })
}
/** The skin at z, at an angle from the side: +90° is the back and −90° the belly. */
function at(z, angle) {
  const [wide, top, low, round] = through(profile, z), middle = (top + low) / 2, power = 2 / round
  const c = Math.cos(angle), s = Math.sin(angle)
  return new T.Vector3(Math.sign(c) * Math.max(0, wide) * Math.abs(c) ** power, middle + Math.sign(s) * (top - middle) * Math.abs(s) ** power, z)
}
/** The way out of the skin there. Rings lie close where the mouth begins, so triangles alone would show a seam. */
function outOf(z, angle) {
  const e = 1e-4, around = at(z, angle + 20 * e).sub(at(z, angle - 20 * e)), along = at(Math.min(0.4995, z + e), angle).sub(at(z - e, angle))
  return around.cross(along).normalize()
}
const ragged = z => 0.5 * Math.sin(z * 71 + 1.3) + 0.3 * Math.sin(z * 163 + 4) + 0.2 * Math.sin(z * 307)
/** Where the grey of the back meets the white of the belly, as an angle. */
const border = z => lerp(lerp(-0.34, -0.2, smoothstep(z, -0.3, 0)), -0.22, smoothstep(z, 0.28, 0.4)) + 0.1 * ragged(z) * smoothstep(0.47 - z, 0, 0.06)
/** The edge of the mouth: half its width at z. */
const lipAt = z => 0.94 * through(profile, z)[0] * Math.max(0, 1 - clamp((z - mouth.corner) / (mouth.front - mouth.corner), 0, 1) ** 2.4) ** (1 / 2.4)
function lipAngle(z) {
  if (z < mouth.corner) return lerp(-0.95, lipAngle(mouth.corner), smoothstep(z, 0.3, mouth.corner))
  if (z >= mouth.front) return lerp(-1.45, -1, smoothstep(z, mouth.front, 0.5))
  const [wide, , , round] = through(profile, z)
  return -Math.acos(clamp(lipAt(z) / wide, 0, 1) ** (round / 2))
}
function skinTone(z, angle) {
  const s = Math.sin(angle)
  if (s < Math.sin(border(z))) return tone.belly.clone().multiplyScalar(1 - 0.05 * ragged(z + s))
  return tone.side.clone().lerp(tone.back, smoothstep(s, -0.25, 0.75)).multiplyScalar(1 + 0.06 * ragged(z * 0.7 + 0.13 * s) + 0.04 * Math.sin(210 * z + 9 * s))
}

/** Points, colours and triangles of one surface. */
function sheet() {
  const p = [], c = [], idx = [], normals = new Map()
  return {
    p, c, idx, normals,
    add(v, shade) { p.push(v.x, v.y, v.z); c.push(shade.r, shade.g, shade.b); return p.length / 3 - 1 },
    face(...corners) { idx.push(...corners) },
    /** Joins two rows of equal length. */
    join(a, b, closed = false) {
      for (let k = 0; k < a.length - (closed ? 0 : 1); k++) {
        const n = (k + 1) % a.length
        idx.push(a[k], b[k], a[n], a[n], b[k], b[n])
      }
    },
    /** Turns the triangles of a closed part, from one in the list on, so that they face out of it. */
    outward(start) {
      const [a, b, d] = [0, 0, 0].map(() => new T.Vector3()), from = new T.Vector3().fromArray(p, 3 * idx[start])
      let volume = 0
      for (let i = start; i < idx.length; i += 3) volume += a.fromArray(p, 3 * idx[i]).sub(from).dot(b.fromArray(p, 3 * idx[i + 1]).sub(from).cross(d.fromArray(p, 3 * idx[i + 2]).sub(from)))
      if (volume < 0) for (let i = start; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
    },
    geometry() {
      const g = geometry(p, c, idx)
      for (const [i, n] of normals) g.attributes.normal.setXYZ(i, n.x, n.y, n.z)
      return g
    },
  }
}
function geometry(p, c, idx) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
const spread = (from, to, n) => Array.from({ length: n }, (_, i) => lerp(from, to, i / (n - 1)))
// Each half of a ring holds the back, a narrow pair of rows at the edge of the white, the flank down to the lip and the palate or the throat.
function halfRing(z, light, lip = lipAngle(z)) {
  const edge = Math.max(border(z), lip + 0.06), thin = 0.012
  return [...spread(Math.PI / 2, edge + thin, light ? 4 : 7), ...spread(edge - thin, lip + 0.035, light ? 2 : 4), lip]
}

function trunk(light) {
  const s = sheet(), inner = light ? 2 : 5
  const open = light ? [mouth.corner + 0.0005, 0.415, 0.438, mouth.front - 0.0005] : [0.0005, 0.007, 0.016, 0.026, 0.036, 0.045, 0.053, 0.059, 0.0625].map(v => mouth.corner + v)
  // The walls behind and before the mouth have the skin's outline and the colour of the inside.
  const throat = mouth.corner + 0.0002, gum = mouth.front - 0.0002
  const stations = light
    ? [...spread(profile[0][0], mouth.corner, 12), throat, ...open, gum, mouth.front, 0.474, 0.49]
    : [...spread(profile[0][0], mouth.corner, 38), throat, ...open, gum, mouth.front, 0.46, 0.468, 0.476, 0.483, 0.489, 0.4935, 0.497, 0.4988]
  let previous
  for (const z of stations) {
    const inside = open.includes(z), lip = lipAngle(z), half = halfRing(z, light, lip), rim = at(z, lip), rows = []
    // A shadow along the lip draws the mouth even when it is shut.
    for (const a of half) rows.push([at(z, a), inside && a === lip ? skinTone(z, a).lerp(tone.gill, 0.7) : skinTone(z, a), outOf(z, a)])
    for (const k of spread(1, 0, inner + 1)) {
      const a = lerp(-Math.PI / 2, lip, k)
      if (!inside) rows.push(z === throat ? [at(z, a).sub(rim).multiplyScalar(0.9).add(rim), tone.mouth] : z === gum ? [at(z, a), tone.gum] : [at(z, a), skinTone(z, a), outOf(z, a)])
      else {
        // The palate is a low vault. Its first band is the gum.
        const vault = (light ? 0.016 : 0.02) * Math.min(1, rim.x / 0.03) * (1 - k ** 3)
        rows.push([new T.Vector3(rim.x * k, rim.y + vault, z), k === 1 ? tone.gum : tone.gum.clone().lerp(tone.mouth, smoothstep(1 - k, 0.1, 0.45))])
      }
    }
    const put = ([v, shade, out], side) => {
      const i = s.add(new T.Vector3(side * v.x, v.y, v.z), shade)
      if (out) s.normals.set(i, new T.Vector3(side * out.x, out.y, out.z))
      return i
    }
    const ring = [...rows.map(row => put(row, 1)), ...rows.slice(1, -1).reverse().map(row => put(row, -1))]
    if (previous) s.join(previous, ring, true)
    else for (let k = 0, tip = s.add(new T.Vector3(0, 0, z), tone.side); k < ring.length; k++) s.face(tip, ring[k], ring[(k + 1) % ring.length])
    previous = ring
  }
  const nose = s.add(new T.Vector3(0, profile.at(-1)[2], 0.5), tone.side)
  for (let k = 0; k < previous.length; k++) s.face(previous[k], nose, previous[(k + 1) % previous.length])
  s.trunk = s.p.length / 3
  return s
}

// A fin is a foil: round in front, thickest at a third and thin behind. Rows give span, leading edge and trailing edge.
const fins = {
  dorsal: { height: 0.114, at: [0, 0.083, 0.05], thick: 0.0085, rows: [[0, 0.084, -0.05], [0.07, 0.078, -0.064], [0.15, 0.07, -0.05], [0.3, 0.054, -0.0425], [0.5, 0.031, -0.0445], [0.7, 0.0045, -0.048], [0.86, -0.0145, -0.0515], [0.94, -0.0255, -0.053], [0.98, -0.0355, -0.053], [1, -0.0475, -0.0515]] },
  second: { height: 0.021, at: [0, 0.0345, -0.24], thick: 0.0025, rows: [[0, 0.016, -0.012], [0.4, 0.008, -0.013], [0.8, -0.006, -0.018], [1, -0.021, -0.023]] },
  anal: { height: -0.021, at: [0, -0.0345, -0.252], thick: 0.0025, rows: [[0, 0.016, -0.012], [0.4, 0.008, -0.013], [0.8, -0.006, -0.018], [1, -0.021, -0.023]] },
  tail: { from: -0.106, height: 0.136, at: [0, 0, 0], thick: 0.0075, rows: [[-1, -0.474, -0.478], [-0.93, -0.462, -0.471], [-0.7, -0.432, -0.4555], [-0.4, -0.399, -0.436], [-0.15, -0.374, -0.4215], [0, -0.363, -0.417], [0.15, -0.375, -0.4215], [0.4, -0.408, -0.4395], [0.65, -0.443, -0.466], [0.84, -0.47, -0.489], [0.89, -0.4775, -0.489], [0.94, -0.487, -0.4965], [1, -0.4985, -0.5]] },
  pectoral: { reach: 0.168, droop: 0.42, at: [0.046, -0.058], thick: 0.0088, rows: [[0, 0.245, 0.14], [0.14, 0.236, 0.127], [0.24, 0.228, 0.1365], [0.45, 0.206, 0.1385], [0.65, 0.18, 0.13], [0.82, 0.154, 0.1185], [0.94, 0.13, 0.109], [1, 0.108, 0.105]] },
  pelvic: { reach: 0.074, droop: 0.5, at: [0.032, -0.056], thick: 0.0035, rows: [[0, -0.085, -0.142], [0.3, -0.09, -0.149], [0.6, -0.109, -0.153], [0.85, -0.133, -0.157], [1, -0.158, -0.162]] },
}
/** Adds a foil. `place(span, z, off)` puts a point of it, off being the distance from its middle plane, and `shade(span, back, side)` colours it. */
function foil(s, { rows, thick }, place, shade, light) {
  const start = s.idx.length
  const along = light ? 3 : 7, first = rows[0][0], spans = light ? spread(first, 1, first < 0 ? 9 : rows.length > 6 ? 6 : 4) : first < 0 ? [...spread(-1, 0, 10), ...spread(0, 1, 13).slice(1)] : spread(first, 1, rows.length > 6 ? 13 : 8).map(v => v + 0.7 * v * (1 - v))
  const chords = Array.from({ length: along + 1 }, (_, i) => (1 - Math.cos((i / along) * Math.PI)) / 2 * 0.5 + (i / along) ** 1.5 * 0.5)
  let previous, root
  for (const span of spans) {
    const [lead, trail] = through(rows, span), chord = Math.max(0, lead - trail), full = thick * Math.min(1, chord / Math.abs(rows[first < 0 ? 5 : 0][1] - rows[first < 0 ? 5 : 0][2])) * (1 - 0.35 * Math.abs(span))
    const bulge = c => full * 2.6 * (Math.sqrt(c) * 0.45 - 0.2 * c - 0.25 * c ** 3)
    const ring = [...chords.map(c => [c, 1]), ...chords.slice(1, -1).reverse().map(c => [c, -1])].map(([c, side]) => s.add(place(span, lead - c * chord, side * bulge(c) * (c === 1 ? 0 : 1)), shade(span, c, side)))
    if (previous) for (let k = 0; k < ring.length; k++) {
      const n = (k + 1) % ring.length
      s.face(previous[k], ring[k], previous[n], previous[n], ring[k], ring[n])
    } else root = ring
    previous = ring
  }
  s.outward(start)
  return root
}
const upright = ({ at: [x, y, z], height, from }) => (span, along, off) => new T.Vector3(x + off, y + span * (span < 0 ? -from : height), z + along)
const finTone = (span, back) => tone.fin.clone().multiplyScalar(1.04 - 0.22 * smoothstep(back, 0.55, 1) - 0.1 * Math.max(0, span))
/** The first dorsal on its own, its base at y = 0. */
function dorsalFoil(s, light) {
  return foil(s, fins.dorsal, upright({ ...fins.dorsal, at: [0, 0, 0] }), finTone, light)
}

const gills = [[0.313, 0.5, -0.56], [0.291, 0.52, -0.58], [0.269, 0.5, -0.56], [0.248, 0.46, -0.48], [0.229, 0.4, -0.34]]
function swimmerBody(light, ashore, finned) {
  const s = trunk(light)
  for (const side of [1, -1]) for (const fin of [fins.pectoral, fins.pelvic]) {
    const { at: [x, y], reach, droop } = fin, down = Math.sin(droop), out = Math.cos(droop), folded = [], support = 0.0865
    foil(s, fin, (span, z, off) => {
      const across = x + span * reach * out, up = off * side
      // Fold the lower fins where they meet the sand.
      if (ashore && side < 0 && across > support) {
        folded.push(s.p.length)
        return new T.Vector3(-support + off, y - ((support - x) * down) / out - (across - support) / out, z)
      }
      return new T.Vector3(side * (across + off * side * down * side), y - span * reach * down + up * out * side, z)
    }, (span, back, face) => {
      const top = finTone(span, back)
      if (face > 0) return top
      return tone.belly.clone().lerp(tone.tip, smoothstep(span + 0.12 * back, 0.8, 0.9)).lerp(top, back === 0 || back === 1 ? 0.5 : 0)
    }, light)
    // They rest on the same ground as the flank.
    if (folded.length) {
      let floor = Infinity, lowest = Infinity
      for (let i = 0; i < 3 * s.trunk; i += 3) floor = Math.min(floor, s.p[i])
      for (const i of folded) lowest = Math.min(lowest, s.p[i])
      for (const i of folded) s.p[i] += floor - lowest
    }
  }
  for (const fin of [fins.tail, fins.second]) foil(s, fin, upright(fin), finTone, light)
  foil(s, fins.anal, upright(fins.anal), (span, back) => tone.belly.clone().multiplyScalar(1 - 0.12 * back), light)
  if (finned) {
    const [x, y, z] = fins.dorsal.at, from = s.p.length
    dorsalFoil(s, light)
    for (let i = from; i < s.p.length; i += 3) { s.p[i] += x; s.p[i + 1] += y; s.p[i + 2] += z }
  } else cutBack(s, light)
  // Each gill slit is the free edge of a flap over a dark groove. Forward of the groove the flap lifts.
  for (const side of [1, -1]) for (const [z, high, low] of gills) {
    const edge = border(z), angles = light ? spread(high, low, 4) : [...spread(high, edge + 0.014, 7), ...spread(edge - 0.014, low, 4)], last = angles.length - 1
    const across = light ? [[0.002, 0.0006, 0], [-0.0012, 0.0006, 1]] : [[0.013, 0.0001, 0], [0.004, 0.0024, 0], [0.0002, 0.0021, 0], [0, 0.0005, 1], [-0.0034, 0.0004, 1], [-0.0042, 0.0003, 0]]
    let previous
    for (const [i, a] of angles.entries()) {
      const u = (high - a) / (high - low), ends = light ? 1 : Math.min(1, 5 * u, 5 * (1 - u)), line = z - 0.008 * (u - 0.5) ** 2 * 4 + 0.006 * (0.5 - u)
      const row = across.map(([ahead, lift, dark]) => {
        const v = at(line + ahead * (light ? 1 : 0.25 + 0.75 * ends), a), away = at(line, a), [, top, under] = through(profile, line)
        const normal = new T.Vector3(away.x, away.y - (top + under) / 2, 0).normalize()
        v.addScaledVector(normal, light ? 0.0012 : 0.0002 + lift * ends)
        v.x *= side
        return s.add(v, dark || light ? tone.gill : skinTone(z, a))
      })
      if (previous) { if (side > 0) s.join(previous, row); else s.join(row, previous) }
      previous = row
    }
  }
  if (!light) for (const side of [1, -1]) {
    // The nostrils are slanting slits under the snout.
    let previous
    for (const u of spread(0, 1, 5)) {
      const row = [-1, 1].map(k => {
        const v = at(0.4725 + 0.004 * u + k * 0.0012 * Math.sin(Math.PI * u), -0.62 - 0.34 * u)
        v.multiply(new T.Vector3(side, 1, 1)).add(new T.Vector3(side * 0.0003, -0.0004, 0))
        return s.add(v, tone.gill)
      })
      if (previous) s.join(...(side > 0 ? [row, previous] : [previous, row]))
      previous = row
    }
  }
  return s.geometry()
}

/** The outline of the first dorsal at its root, counted round from its leading edge: half its width and the place along the back. */
function rootOutline(around) {
  const [lead, trail] = through(fins.dorsal.rows, 0)
  return Array.from({ length: around }, (_, k) => {
    const a = (k / around) * 2 * Math.PI, c = (1 - Math.cos(a)) / 2
    return [Math.sign(Math.sin(a)) * fins.dorsal.thick * 2.6 * (Math.sqrt(c) * 0.45 - 0.2 * c - 0.25 * c ** 3), lerp(lead, trail, c)]
  })
}
// The cut the trophy left: the footprint of the fin, in its reds, on the back.
function cutBack(s, light) {
  const outline = rootOutline(light ? 12 : 28), middle = (fins.dorsal.rows[0][1] + fins.dorsal.rows[0][2]) / 2, z = fins.dorsal.at[2]
  const skin = (x, along) => { const [wide, top, low] = through(profile, along), mid = (top + low) / 2; return new T.Vector3(x, mid + (top - mid) * Math.sqrt(1 - (x / wide) ** 2) + 0.0012, along) }
  const centre = s.add(skin(0, z + middle), tone.flesh.clone().multiplyScalar(0.7))
  let previous
  for (const r of light ? [0.5, 1] : [0.25, 0.5, 0.75, 1]) {
    const ring = outline.map(([x, along], k) => s.add(skin(x * r, z + lerp(middle, along, r)), tone.flesh.clone().multiplyScalar(r === 1 ? 0.62 : 0.86 + 0.18 * Math.sin(9 * r + 3 * k))))
    if (previous) s.join(previous, ring, true)
    else ring.forEach((v, k) => s.face(centre, v, ring[(k + 1) % ring.length]))
    previous = ring
  }
}

/** A row of flat three-sided teeth with the edge of the lip, broad above and narrow below. */
function teeth(s, lower, light) {
  const count = light ? 9 : 26, rows = light ? 1 : 2
  for (let row = 0; row < rows; row++) for (let i = 0; i < count; i++) {
    const u = ((i + 0.5 + 0.5 * row) / count) * 2 - 1, a = ((1 - Math.abs(u) ** 1.15) * Math.PI) / 2, power = 2 / 2.4
    if (Math.abs(u) > 0.97) continue
    const spot = angle => {
      const z = lerp(mouth.corner, mouth.front - 0.0045, Math.sin(angle) ** power), wide = 0.94 * through(profile, z)[0] * Math.cos(angle) ** power
      return new T.Vector3(Math.sign(u) * wide * (lower ? 0.86 : 0.92) * (1 - 0.1 * row), at(z, lipAngle(z)).y, z - 0.005 * row)
    }
    const v = spot(a), on = spot(Math.min(Math.PI / 2, a + 0.02)).sub(spot(Math.max(0, a - 0.02))).normalize().multiplyScalar(Math.sign(u)), out = new T.Vector3(on.z, 0, -on.x)
    if (out.dot(new T.Vector3(v.x, 0, v.z - mouth.corner)) < 0) out.negate()
    const size = (light ? 1.8 : 1) * (0.45 + 0.55 * Math.sin(a) ** 0.6), high = (lower ? 0.0078 : 0.009) * (light ? 0.7 : 1) * size * (1 - 0.3 * row), half = (lower ? 0.0025 : 0.0042) * size, sign = lower ? 1 : -1
    const base = [on.clone().multiplyScalar(half), out.clone().multiplyScalar(0.001 * size), on.clone().multiplyScalar(-half), out.clone().multiplyScalar(-0.0006 * size)]
    const tip = s.add(v.clone().add(new T.Vector3(-Math.sign(u) * 0.0006, sign * high, 0)).addScaledVector(out, -0.0012), tone.tooth)
    const foot = (light ? [base[0], base[2]] : base).map(b => s.add(v.clone().add(b).add(new T.Vector3(0, -sign * 0.0015, 0)), tone.tooth.clone().multiplyScalar(0.86)))
    if (light) s.face(tip, foot[0], foot[1])
    else foot.forEach((f, k) => (sign * Math.sign(u) > 0 ? s.face(tip, f, foot[(k + 1) % 4]) : s.face(tip, foot[(k + 1) % 4], f)))
  }
}

const hinge = at(mouth.corner, lipAngle(mouth.corner)).y, pivot = mouth.corner, shut = -0.105
/** What belongs to the skull beside the skin: the upper teeth and the eyes. */
function skullParts(light) {
  const s = sheet(), parts = []
  teeth(s, false, light)
  parts.push(s.geometry())
  const ball = (v, r, shade) => parts.push(coloured(new T.SphereGeometry(r, light ? 8 : 12, light ? 5 : 8).translate(v.x, v.y, v.z), shade))
  for (const side of [1, -1]) {
    const eye = at(0.447, 0.2)
    eye.x = side * (eye.x - 0.0032)
    ball(eye, 0.0056, colour.eye)
    if (!light) ball(eye.clone().add(new T.Vector3(side * 0.0046, 0.0028, 0.001)), 0.0008, 0xb7c4cc)
  }
  return parts
}
/** The lower jaw with its gums, floor and teeth. It is the underside of the head, so a closed mouth keeps the line of the snout. */
function lowerJaw(light) {
  const s = sheet(), stations = light ? [-0.02, 0.0005, 0.025, 0.048, 0.0585] : [-0.03, -0.015, 0.0005, 0.007, 0.016, 0.026, 0.036, 0.045, 0.052, 0.057, 0.0595], outer = light ? 3 : 7, inner = light ? 2 : 6
  let previous
  for (const [n, d] of stations.entries()) {
    const z = mouth.corner + d, lip = lipAngle(Math.max(z, mouth.corner)), rim = at(Math.max(z, mouth.corner), lip), shrink = d < 0 ? 0.97 : 0.998, rows = [], chin = 0.0125 * smoothstep(d, 0, 0.04) * (1 - 0.45 * smoothstep(d, 0.046, 0.06))
    for (const a of [...spread(-Math.PI / 2, lerp(-Math.PI / 2, lip, 0.94), outer), lip]) {
      // The chin hangs a little below the line of the snout. A dark edge draws the closed mouth.
      const v = at(z, a), mid = rim.y
      rows.push([new T.Vector3(v.x * shrink, mid + 0.0012 + (v.y - mid) * shrink - chin * (1 - ((a + Math.PI / 2) / (lip + Math.PI / 2)) ** 2), z), a === lip ? tone.gill : skinTone(z, Math.min(a, border(z) - 0.02))])
    }
    const [wide, top, low] = through(profile, z), middle = (top + low) / 2
    for (const k of spread(0.93, 0, inner)) {
      // The floor keeps above the skin below it.
      const under = middle - (middle - low) * Math.sqrt(Math.max(0, 1 - ((rim.x * k) / wide) ** 2)) - chin * (1 - k ** 2)
      rows.push([new T.Vector3(rim.x * k, rim.y - (k === 0.93 ? 0 : 0.6) * Math.max(0, rim.y - under), z), tone.gum.clone().lerp(tone.mouth, smoothstep(1 - k, 0.15, 0.6))])
    }
    const right = rows.map(([v, shade]) => s.add(v, shade)), left = rows.slice(1, -1).map(([v, shade]) => s.add(new T.Vector3(-v.x, v.y, v.z), shade)).reverse(), ring = [...right, ...left]
    if (previous) s.join(ring, previous, true)
    if (n === 0 || n === stations.length - 1) {
      // Close both ends. The one behind hides in the throat and the one in front is the gum of the chin.
      const end = s.add(new T.Vector3(0, rim.y - 0.006, z + (n ? 0.0016 : 0)), n ? tone.belly : tone.mouth)
      ring.forEach((v, k) => (n ? s.face(end, v, ring[(k + 1) % ring.length]) : s.face(end, ring[(k + 1) % ring.length], v)))
    }
    previous = ring
  }
  teeth(s, true, light)
  return s.geometry().translate(0, -hinge, -pivot).rotateX(-shut).translate(0, hinge, pivot)
}

function coloured(g, hex) {
  g.deleteAttribute('uv')
  const c = new T.Color(hex),
    colors = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i)
  g.setAttribute('color', new T.BufferAttribute(colors, 3))
  return g
}

// The same dorsal as the swimmer. Separate rings on the underside keep the cut flat and the colour sharp without another material.
function dorsal(cut, light) {
  const s = sheet(), root = dorsalFoil(s, light), shade = cut ? tone.flesh : tone.fin, middle = (fins.dorsal.rows[0][1] + fins.dorsal.rows[0][2]) / 2
  const outline = root.map(i => [s.p[3 * i], s.p[3 * i + 2]])
  let previous
  for (const r of light ? [1, 0.5] : [1, 0.85, 0.62, 0.4, 0.2]) {
    const ring = outline.map(([x, z], k) => s.add(new T.Vector3(x * r, 0, lerp(middle, z, r)), shade.clone().multiplyScalar(cut ? (r === 1 ? 0.7 : 1 + 0.22 * Math.sin(16 * r + k)) : 0.8 + 0.1 * r)))
    if (previous) s.join(ring, previous, true)
    previous = ring
  }
  const centre = s.add(new T.Vector3(0, 0, middle), shade.clone().multiplyScalar(0.8))
  previous.forEach((v, k) => s.face(centre, v, previous[(k + 1) % previous.length]))
  return s.geometry()
}

// Lunden's paired jaw arcs, vertebrae, ribs and fin rays. Dimensions below
// are in metres before fitting the entire spread to the swimmer's length.
function skeleton(light) {
  const parts = [],
    ivory = 0xe6dfca
  const add = (g, shade = 1, color = ivory) => {
    const bare = g.index ? g.toNonIndexed() : g
    parts.push(coloured(bare, new T.Color(color).multiplyScalar(shade)))
    if (g !== bare) g.dispose()
  }
  const rod = (a, b, r, end = r, shade = 0.94) => {
    const from = new T.Vector3(...a),
      to = new T.Vector3(...b),
      dir = to.clone().sub(from)
    const axis = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize())
    add(
      new T.CylinderGeometry(end, r, dir.length(), light ? 4 : 8, 1, true)
        .applyQuaternion(axis)
        .translate(...from.lerp(to, 0.5).toArray()),
      shade,
    )
  }
  add(new T.SphereGeometry(0.5, light ? 8 : 18, light ? 5 : 12).scale(0.32, 0.16, 0.5).translate(0, 0.1, 1.21))
  for (const [y, z, r] of [
    [0.102, 1.48, 0.17],
    [0.026, 1.45, 0.15],
  ]) {
    add(
      new T.TorusGeometry(r, 0.024, light ? 4 : 8, light ? 8 : 22, Math.PI).rotateX(Math.PI / 2).translate(0, y, z),
      0.95,
    )
    const count = light ? 7 : 18
    for (let i = 0; i < count; i++) {
      const a = 0.25 + (i / (count - 1)) * (Math.PI - 0.5),
        upper = y > 0.05
      add(
        new T.ConeGeometry(0.012, 0.045, light ? 3 : 6, 1, true)
          .rotateX(upper ? Math.PI : 0)
          .translate(Math.cos(a) * r, y + (upper ? -0.03 : 0.03), z + Math.sin(a) * r),
        1,
        0xf6f2e6,
      )
    }
  }
  const n = light ? 20 : 36
  rod([0, 0.075, 1.08], [0, 0.04, -1.43], 0.024, 0.012, 0.74)
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1),
      r = 0.05 - 0.03 * u,
      z = 1 - u * 2.35,
      y = 0.075 - 0.035 * u
    add(
      new T.CylinderGeometry(r, r, (0.94 * 2.35) / n, light ? 6 : 10, 1, light).rotateX(Math.PI / 2).translate(0, y, z),
      i % 2 ? 0.92 : 1,
    )
    if (!light) rod([0, y, z], [0, y + 1.6 * r, z - 0.036], r * 0.36, 0.004)
  }
  for (const s of [-1, 1]) {
    rod([s * 0.14, 0.09, 1.3], [s * 0.166, 0.1, 1.49], 0.032, 0.023)
    rod([s * 0.14, 0.09, 1.3], [s * 0.15, 0.028, 1.45], 0.024, 0.018)
    for (let i = 0; i < (light ? 6 : 11); i++) {
      const u = i / (light ? 5 : 10),
        z = 0.85 - u * 1.16,
        span = 0.32 - 0.18 * u
      const elbow = [s * span * 0.68, 0.106, z - 0.065]
      rod([s * 0.018, 0.065, z], elbow, 0.015, 0.011)
      rod(elbow, [s * span, 0.008, z - 0.17], 0.011, 0.006)
    }
    for (let i = 0; i < (light ? 3 : 7); i++) {
      const t = i / (light ? 2 : 6)
      rod([s * 0.04, 0.06, 0.88], [s * (0.55 - 0.21 * t), 0.017, 0.65 - 0.38 * t], 0.017, 0.006, 0.84)
      rod(
        [0, 0.04, -1.4],
        [s * (0.11 + 0.22 * t), 0.011, -1.42 - (s > 0 ? 0.48 : 0.29) * (1 - 0.36 * t)],
        0.018,
        0.006,
        0.88,
      )
    }
  }
  const g = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  g.computeBoundingBox()
  const b = g.boundingBox,
    span = b.max.z - b.min.z
  g.translate(0, -b.min.y, -(b.max.z + b.min.z) / 2).scale(1 / length, 1 / length, 1 / span)
  return g
}

export function shark({ jaw = 'closed', detail = 'full', form = 'swimmer', dorsal: back = 'whole' } = {}) {
  if (!['swimmer', 'fin', 'trophy', 'skeleton', 'ashore'].includes(form)) throw Error('Unknown shark form')
  if (!['closed', 'open'].includes(jaw) || !['full', 'light'].includes(detail)) throw Error('Unknown shark option')
  if (!['whole', 'cut'].includes(back)) throw Error('Unknown shark fin')
  const light = detail === 'light',
    root = new T.Group()
  const material = new T.MeshStandardMaterial({
    roughness: 0.34,
    metalness: 0.04,
    vertexColors: true,
    side: T.DoubleSide,
  })
  function build(parts, name) {
    const g = mergeGeometries(parts)
    g.scale(length, length, length)
    const n = g.attributes.normal
    for (let i = 0; i < n.count; i++) if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 0.5) n.setXYZ(i, 0, 1, 0)
    const obj = new T.Mesh(g, material)
    obj.name = name
    root.add(obj)
    return obj
  }
  if (form === 'fin' || form === 'trophy' || form === 'skeleton') {
    const bones = form === 'skeleton'
    if (bones) material.roughness = 0.87
    const body = build([bones ? skeleton(light) : dorsal(form === 'trophy', light)], bones ? 'Skeleton' : 'Dorsal')
    root.rotation.y = Math.PI / 2
    root.updateMatrixWorld(true)
    return { root, body }
  }
  const body = build([swimmerBody(light, form === 'ashore', form !== 'ashore' || back === 'whole'), ...skullParts(light)], 'Shark')
  if (form === 'swimmer') {
    bends(body.geometry, length, 0.12, 5, 0.25)
    body.updateMorphTargets()
  }
  const lower = build([lowerJaw(light)], 'LowerJaw')
  lower.position.set(0, hinge * length, pivot * length)
  lower.geometry.translate(0, -hinge * length, -pivot * length)
  root.rotation.y = Math.PI / 2
  function setJaw(amount) {
    if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw Error('Jaw opening must be between 0 and 1')
    lower.rotation.x = shut + 0.825 * amount
  }
  function bend(phase, amount = 1) {
    if (!Number.isFinite(phase) || !Number.isFinite(amount) || amount < 0 || amount > 1)
      throw Error('Invalid phase or strength')
    body.morphTargetInfluences[0] = Math.cos(phase) * amount
    body.morphTargetInfluences[1] = Math.sin(phase) * amount
  }
  if (form === 'ashore') {
    root.rotateZ(Math.PI / 2)
    setJaw(0.38)
  } else setJaw(jaw === 'closed' ? 0 : 1)
  root.updateMatrixWorld(true)
  root.position.y = -new T.Box3().setFromObject(root, true).min.y
  root.updateMatrixWorld(true)
  if (form === 'ashore') return { root, body, lower }
  const times = Array.from({ length: 25 }, (_, i) => i / 12)
  const swim = new T.NumberKeyframeTrack(
    'Shark.morphTargetInfluences',
    times,
    times.flatMap((t) => [Math.cos(t * Math.PI), Math.sin(t * Math.PI)]),
  )
  const bite = new T.QuaternionKeyframeTrack(
    'LowerJaw.quaternion',
    [0, 0.36, 0.48, 0.67, 1],
    [-0.105, 0.72, 0.72, -0.105, -0.105].flatMap((a) =>
      new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), a).toArray(),
    ),
  )
  root.animations = [new T.AnimationClip('Swim', 2, [swim]), new T.AnimationClip('Bite', 1, [bite])]
  return { root, body, lower, setJaw, bend }
}
