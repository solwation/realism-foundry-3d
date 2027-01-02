// Centimetres in the sculpt, metres in Three.js. Facing +Z as in Lunden.
// One connected hide for the head, neck, trunk and all four legs.
import * as T from 'three'
import { ball, cone, loft, skinSteps } from './implicit.js'
import { edgesOf } from './four-legs-skin.js'
import { bump, clamp, ease, hairMaps, noise, random } from './fur.js'
import { drain } from './steps.js'
import { layHair } from './pony-hair.js'
import { blanketGeometry, blanketMaps, blanketTracks, buckles, layBlanket, liveBlanket, weaveTangents } from './pony-blanket.js'

const coats = { bay: [0x6a4532, 0x1f1917], grey: [0xe2dfd9, 0x8b8a8b], chestnut: [0x875639, 0xb9946a] }
const heights = { small: 1.12, medium: 1.32, large: 1.46 }
// `height` is at the withers. `deep` is the belly and `neck` its thickness.
const builds = {
  gotland: { height: 1.32, width: 1, leg: 1, length: 1, reach: 1, face: 1, deep: 1, neck: 1 },
  shetland: { height: 1.02, width: 1.22, leg: 0.81, length: 1.03, reach: 0.86, face: 1.07, deep: 1.02, neck: 1.2 },
  riding: { height: 1.44, width: 0.89, leg: 1.08, length: 0.99, reach: 1.1, face: 0.97, deep: 0.97, neck: 0.95 },
  foal: { height: 0.96, width: 0.78, leg: 1.26, length: 0.86, reach: 0.94, face: 1.08, deep: 0.86, neck: 0.84 },
}
const V = (x, y, z) => new T.Vector3(x, y, z)
const tau = 2 * Math.PI
const labels = ['Front_L', 'Back_R', 'Front_R', 'Back_L']
const side = (label) => (label.endsWith('L') ? 1 : -1)
const front = (label) => label.startsWith('Front')
const legs = (label) =>
  front(label)
    ? [
        [13, 87, 43],
        [14, 44, 49],
        [14, 7, 48],
      ]
    : [
        [15, 95, -46],
        [15, 48, -63],
        [15, 7, -59],
      ]

// A common transform for the landmarks, hide, hair and bone pivots.
// Vary the length of the cannon and depth of the barrel independently.
function proportions(b) {
  return (x, y, z) => {
    // Across the line from the chest to the poll, and the underline between the legs.
    const off = 0.75 * (z - 48) - 0.66 * (y - 107), thick = (b.neck - 1) * off * ease(y, 104, 126) * ease(z, 96, 78) * ease(z, 34, 52)
    y += -0.66 * thick - (b.deep - 1) * (128 - y) * ease(Math.abs(z + 6), 46, 18) * ease(y, 30, 62)
    z += 0.75 * thick
    const neck = ease(z, 41, 88) * ease(y, 95, 140),
      head = ease(z, 76, 96)
    const rise = (b.leg - 1) * Math.min(y, 60) * ease(y, 132, 60)
    const along = Math.min(z, 42) * b.length + Math.max(0, z - 42)
    return V(
      x * (b.width + (b.face - b.width) * head),
      y + rise + neck * (b.reach - 1) * 32 + head * (b.face - 1) * (y - 164),
      along + neck * (b.reach - 1) * 54 + head * (b.face - 1) * (z - 96),
    )
  }
}

/** The soft solids under the hide. tools/pony-blanket.js lays the rug over them. */
export function hideParts(light) {
  const parts = []
  const add = (d, k, cell = 4) => parts.push({ d, k, cell: light ? cell * 2 : cell })
  const muscle = (a, b, r, s, k, cell, flat = 1) => add(cone(a, b, r, s, { flat: [[1, 0, 0], flat] }), k, cell)
  // From the dock to the breastbone, [z, spine, underline, half width].
  add(
    loft(
      [
        [-73, 113, 99, 8],
        [-68, 122, 85, 17],
        [-55, 129, 80, 23],
        [-39, 130, 77, 23],
        [-24, 127, 72, 22],
        [-7, 125, 68, 24],
        [11, 126, 67, 25],
        [30, 130, 68, 23],
        [40, 132, 70, 21],
        [52, 126, 76, 19],
        [63, 107, 86, 13],
        [66, 101, 94, 6],
      ],
      { soft: 3, egg: -0.09 },
    ),
    4,
  )
  // Shoulder blade, triceps, rounded quarters, stifle and gaskin.
  muscle([12, 119, 30], [14, 97, 54], 8, 11, 8, 4, 0.87)
  muscle([15, 101, 44], [13, 78, 39], 11, 8, 6, 4, 0.85)
  add(ball([13, 100, -53], [14, 25, 20]), 6)
  muscle([14, 94, -53], [14, 75, -37], 16, 10, 7, 4, 0.74)
  muscle([15, 87, -57], [15, 72, -47], 12, 10, 6, 4, 0.82)
  muscle([15, 75, -43], [15, 48, -63], 10, 4.9, 4, 2, 0.75)
  muscle([13, 83, 44], [14, 44, 49], 8.5, 3.8, 5, 2, 0.8)
  for (const fore of [true, false]) {
    const x = fore ? 14 : 15,
      z = fore ? 49 : -63,
      y = fore ? 44 : 48
    const ankle = [x, 16, fore ? 44 : -63]
    add(ball([x, y, z], [4.1, 6.1, 5.1]), 2, 2)
    muscle([x, y, z], ankle, 3.5, 3.1, 2, 2, 0.88)
    muscle([x, y, z - 3], [x, 17, ankle[2] - 2.7], 1.9, 1.65, 1.4, 2)
    add(ball(ankle, [4.1, 4.7, 4.5]), 1.7, 2)
    muscle(ankle, [x, 7, ankle[2] + 5], 3.5, 4.1, 2, 2)
  }
  // Crest, throat and cheek. The bridge narrows before widening at the lips.
  muscle([0, 107, 48], [0, 155, 90], 23, 12, 9, 4, 0.69)
  muscle([0, 125, 47], [0, 161, 88], 11, 7, 6, 4, 0.72)
  add(ball([0, 156, 97], [10, 13, 12]), 4, 2)
  add(ball([4, 150, 99], [6.9, 11.2, 9.3]), 3, 2)
  muscle([0, 158, 103], [0, 130, 124], 8.8, 6.1, 3, 2, 0.89)
  muscle([0, 146, 101], [0, 122, 119], 7, 4.8, 3, 2, 0.78)
  add(ball([0, 126, 124], [7.6, 7.9, 8]), 2.6, 2)
  add(ball([8.1, 157, 104], [2.4, 3.8, 4.6]), 2, 2)
  return parts
}

function hide(light, winter) {
  const skin = drain(skinSteps(hideParts(light), { centre: [0, 90, 25], size: 320, levels: 7, relax: 3 }))
  if (winter)
    for (let i = 0; i < skin.position.length; i++) {
      const j = i - (i % 3)
      skin.position[i] +=
        skin.normal[i] * 1.3 * ease(skin.position[j + 1], 29, 72) * ease(skin.position[j + 2], 102, 80)
    }
  return skin
}

/** The palest and flattest place in the tile of hairs, for hooves, eyes and ears. */
function palest() {
  const { map, normalMap } = hairMaps(), { data, width } = map.image, relief = normalMap.image.data
  const worth = (i) => data[i] + 2 * relief[i + 2]
  let best = 0
  for (let i = 0; i < data.length; i += 4) if (worth(i) > worth(best)) best = i
  return [((best / 4) % width + 0.5) / width, (Math.floor(best / 4 / width) + 0.5) / width]
}
/** Tangents for the hair, and any that fit where a part has no hairs to follow. */
function tangents(geometry) {
  geometry.computeTangents()
  const { tangent, normal } = geometry.attributes, n = V(0, 0, 0), t = V(0, 0, 0)
  for (let i = 0; i < tangent.count; i++) {
    if (t.fromBufferAttribute(tangent, i).length() > 0.5) continue
    n.fromBufferAttribute(normal, i)
    t.set(Math.abs(n.x) < 0.9 ? 1 : 0, 0, Math.abs(n.x) < 0.9 ? 0 : 1).addScaledVector(n, -(Math.abs(n.x) < 0.9 ? n.x : n.z)).normalize()
    tangent.setXYZW(i, t.x, t.y, t.z, 1)
  }
}

const grey = {}
/** Round pale spots in a darker net, over the lying hairs. One tile is six of theirs, 48 cm on the sculpt. */
function dapples(light) {
  if (grey[light]) return grey[light]
  const n = light ? 256 : 512, cells = 9, next = random(77), data = new Uint8Array(4 * n * n)
  const hairs = light ? null : hairMaps().map.image
  const spots = Array.from({ length: cells * cells }, () => [0.2 + 0.6 * next(), 0.2 + 0.6 * next(), 0.26 + 0.3 * next(), 0.35 + 0.65 * next()])
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = (i * cells) / n, v = (j * cells) / n
      let pale = 0
      for (let b = -1; b < 2; b++)
        for (let a = -1; a < 2; a++) {
          const cu = Math.floor(u) + a, cv = Math.floor(v) + b
          const [x, y, r, full] = spots[((cv + cells) % cells) * cells + ((cu + cells) % cells)]
          pale = Math.max(pale, full * ease(Math.hypot(u - cu - x, v - cv - y), r * 1.6, r * 0.35))
        }
      const hair = hairs ? hairs.data[4 * ((Math.floor((j * 6 * hairs.height) / n) % hairs.height) * hairs.width + (Math.floor((i * 6 * hairs.width) / n) % hairs.width))] / 255 : 0.9
      const k = 4 * (j * n + i), tone = Math.round(255 * hair * (0.87 + 0.13 * pale))
      data[k] = data[k + 1] = data[k + 2] = tone
      data[k + 3] = 255
    }
  const map = new T.DataTexture(data, n, n)
  Object.assign(map, { name: 'Dapples', wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, colorSpace: T.SRGBColorSpace, needsUpdate: true })
  map.repeat.setScalar(1 / 6)
  return (grey[light] = map)
}

function rig(point) {
  const bones = [],
    ids = {}
  function joint(name, parent, p) {
    const bone = new T.Bone()
    bone.name = 'Joint_' + name
    bone.userData.rest = point(...p).multiplyScalar(0.01)
    bone.position.copy(bone.userData.rest)
    if (parent) {
      bone.position.sub(parent.userData.rest)
      parent.add(bone)
    }
    ids[name] = bones.length
    bones.push(bone)
    return bone
  }
  const root = joint('Root', null, [0, 0, 0]),
    body = joint('Body', root, [0, 105, -5])
  const neck = joint('Neck', body, [0, 109, 42]),
    head = joint('Head', neck, [0, 164, 96])
  joint('Snout', head, [0, 126, 124])
  for (const sign of [1, -1]) joint(sign > 0 ? 'Ear_L' : 'Ear_R', head, [sign * 5, 165, 94])
  const tail = joint('Tail_Base', body, [0, 119, -69])
  joint('Tail_Tip', joint('Tail_Mid', tail, [0, 82, -84]), [0, 48, -86])
  for (const label of ['Front_L', 'Front_R', 'Back_L', 'Back_R']) {
    let parent = body
    for (const [k, p] of legs(label).entries()) {
      p[0] *= side(label)
      parent = joint(['Leg_', 'Knee_', 'Hoof_'][k] + label, parent, p)
    }
  }
  return { bones, ids, root, body }
}

/** `still` is the place on a map for parts that it should leave alone. */
function surface(still = [0, 0]) {
  const xyz = [],
    rgb = [],
    index = [],
    joints = [],
    weights = [],
    uv = []
  function add(p, colour, mix, u = still[0], v = still[1]) {
    const i = xyz.length / 3
    xyz.push(0.01 * p.x, 0.01 * p.y, 0.01 * p.z)
    rgb.push(clamp(colour.r), clamp(colour.g), clamp(colour.b))
    uv.push(u, v)
    for (let k = 0; k < 4; k++) {
      joints.push(mix[k]?.[1] ? mix[k][0] : 0)
      weights.push(mix[k]?.[1] ?? 0)
    }
    return i
  }
  function geometry() {
    const g = new T.BufferGeometry()
    for (const [name, data, size] of [
      ['position', xyz, 3],
      ['color', rgb, 3],
      ['uv', uv, 2],
      ['skinWeight', weights, 4],
    ])
      g.setAttribute(name, new T.Float32BufferAttribute(data, size))
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  }
  return { add, index, geometry }
}

function blend(ids, a, b, t) {
  return t > 0.5
    ? [
        [ids[b], t],
        [ids[a], 1 - t],
      ]
    : [
        [ids[a], 1 - t],
        [ids[b], t],
      ]
}
function bind(ids, x, y, z) {
  if (z > 78 && y > 114) return blend(ids, 'Neck', 'Head', ease(z - 0.23 * (y - 150), 78, 96))
  if (y > 103 && z > 22) return blend(ids, 'Body', 'Neck', ease(y + 0.64 * (z - 42), 110, 141))
  const fore = z > 0,
    label = (fore ? 'Front_' : 'Back_') + (x > 0 ? 'L' : 'R')
  const hip = 'Leg_' + label,
    knee = 'Knee_' + label
  if (y > 60) {
    const leg = ease(Math.abs(z), 23, 42) * ease(y, fore ? 98 : 108, fore ? 68 : 64) * ease(Math.abs(x), 2, 11)
    return blend(ids, 'Body', hip, leg)
  }
  if (y > 26) return blend(ids, knee, hip, ease(y, fore ? 36 : 39, fore ? 53 : 57))
  return blend(ids, 'Hoof_' + label, knee, ease(y, 10, 23))
}

function coatGeometry(point, ids, coat, light, winter, { position, index }) {
  const out = surface()
  const [base, dark] = coats[coat].map((c) => new T.Color(c)),
    pale = new T.Color(0xf3ece2)
  // Smooth the joint influences over the same neighbours on either side of the hide.
  const rows = [],
    stride = Object.keys(ids).length
  for (let i = 0; i < position.length; i += 3) {
    const row = new Float32Array(stride)
    for (const [joint, w] of bind(ids, ...position.slice(i, i + 3))) row[joint] = w
    rows.push(row)
  }
  const edges = edgesOf(index)
  for (let pass = 0; pass < 2; pass++) {
    const next = rows.map((r) => r.map((v) => v * 6))
    for (let i = 0; i < edges.length; i += 2) {
      const row = next[edges[i]],
        neighbour = rows[edges[i + 1]]
      for (let k = 0; k < stride; k++) row[k] += neighbour[k]
    }
    next.forEach((r, i) => {
      const sum = r.reduce((a, b) => a + b)
      rows[i] = r.map((v) => v / sum)
    })
  }
  for (const [i, row] of rows.entries()) {
    const [x, y, z] = position.slice(3 * i, 3 * i + 3)
    const mix = Array.from(row, (w, j) => [j, w])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
    const sum = mix.reduce((t, [, w]) => t + w, 0)
    for (const entry of mix) entry[1] /= sum
    const dye = base.clone()
    // Darker along the spine and under the belly, paler on the flank and the quarter, in soft and uneven fields.
    const field = noise(x * 0.06 + 9, y * 0.055, z * 0.05) + 0.5 * noise(x * 0.14, y * 0.13 + 7, z * 0.12)
    const shade = 0.76 + 0.3 * ease(y, 58, 104) - 0.17 * ease(y, 112, 131) * ease(z, 62, 34) + 0.05 * field
    dye.lerp(dark, ease(y, 64 + 4 * Math.sin(x), 26) * (coat === 'chestnut' ? 0.18 : coat === 'grey' ? 0.8 : 0.93))
    dye.lerp(new T.Color(0x302525), ease(z - y * 0.5, 46, 66) * 0.9)
    dye.lerp(pale, bump(x, 3.8) * bump(y - 155, 5.6) * ease(z, 106, 112))
    dye.multiplyScalar(shade)
    // The pastern narrows inside the coronet, under the first dark ring.
    const inset = ease(y, 14, 6),
      centre = z > 0 ? 47 : -60
    const p = point(
      x + (Math.sign(x) * (z > 0 ? 14 : 15) - x) * inset * 0.46,
      y + 2 * inset,
      z + (centre - z) * inset * 0.75,
    )
    const lean = ease(y, 52, 96) * ease(z, 84, 41)
    out.add(p, dye, mix, (p.z + 0.55 * p.x - 0.62 * lean * p.y) / 8, (p.y + 0.31 * p.x + lean * p.z) / 8)
  }
  out.index.push(...index)
  return out.geometry()
}

// Small surfaces share one indexed draw. Each ring has the same number
// of samples as the next. The caps close the walls above and below.
function details(point, ids, coat, light, build, rug, winter, position, fall) {
  const out = surface(light ? [0, 0] : palest()),
    next = random(183)
  const colour = (c) => new T.Color(c)
  const hair = colour(coats[coat][1]),
    skin = colour(coats[coat][0])
  const head = [[ids.Head, 1]],
    black = colour(0x171314)
  function rings(count, rows, at, close = false) {
    let prev
    for (let j = 0; j < rows; j++) {
      const row = Array.from({ length: count }, (_, i) => at(j, (tau * i) / count))
      if (prev)
        for (let i = 0; i < count; i++) {
          const k = (i + 1) % count
          out.index.push(prev[i], row[i], prev[k], row[i], row[k], prev[k])
        }
      if (close && (!j || j === rows - 1))
        for (let i = 1; i < count - 1; i++) out.index.push(row[0], row[j ? i + 1 : i], row[j ? i : i + 1])
      prev = row
    }
  }
  function oval(p, radii, dye, mix = head, n = light ? 6 : 12, tilt = 0) {
    const [x, y, z] = p,
      [rx, ry, rz] = radii,
      rows = light ? 4 : 7
    rings(
      n,
      rows,
      (j, a) => {
        const t = (j / (rows - 1) - 0.5) * 3.05,
          dz = Math.cos(t) * rz * Math.sin(a)
        return out.add(point(x + Math.cos(t) * rx * Math.cos(a), y + ry * Math.sin(t) + tilt * dz, z + dz), dye, mix)
      },
      true,
    )
  }
  function cord(points, radius, dye, mix = head, n = light ? 3 : 5) {
    const path = points.map((p) => point(...p))
    let across
    rings(
      n,
      path.length,
      (j, a) => {
        const tangent = path[Math.min(j + 1, path.length - 1)]
          .clone()
          .sub(path[Math.max(j - 1, 0)])
          .normalize()
        across ??= Math.abs(tangent.x) < 0.85 ? V(1, 0, 0) : V(0, 0, 1)
        const normal = tangent.clone().cross(across).normalize()
        across = normal.clone().cross(tangent).normalize()
        const r = Array.isArray(radius) ? radius[j] : radius
        const p = path[j]
          .clone()
          .addScaledVector(across, r * Math.cos(a))
          .addScaledVector(normal, -r * Math.sin(a))
        return out.add(p, dye, typeof mix === 'function' ? mix(j) : mix)
      },
      true,
    )
  }
  for (const label of labels) {
    const [x, , z] = legs(label)[2],
      sign = side(label),
      mix = [[ids['Hoof_' + label], 1]]
    const hoof = [
      [0, 5.6, 6.6, 2.4, 0x231e1a],
      [1, 5.7, 6.7, 2.3, 0x514539],
      [7, 4.7, 5.1, -0.2, 0x76604c],
      [8.2, 4.9, 5.1, -0.6, 0x312821],
      [10.5, 4.2, 4.2, -1.2, 0x27201b],
    ]
    rings(
      light ? 9 : 20,
      hoof.length,
      (j, a) => {
        const [y, rx, rz, dz, c] = hoof[j]
        return out.add(
          point(sign * x + rx * Math.cos(a), y, z + dz + rz * Math.sin(a)),
          colour(c).multiplyScalar(0.92 + 0.08 * Math.sin(7 * a)),
          mix,
        )
      },
      true,
    )
  }
  for (const sign of [-1, 1]) {
    const ear = [[ids[sign > 0 ? 'Ear_L' : 'Ear_R'], 1]]
    const earRows = [
      [164, 5, 94, 3.1, 2.5],
      [169, 6, 94, 3.4, 2.4],
      [174, 7, 95, 2.7, 1.8],
      [178, 7.8, 96, 0.4, 0.4],
    ]
    rings(
      light ? 8 : 16,
      earRows.length,
      (j, a) => {
        const [y, x, z, w, d] = earRows[j],
          facing = Math.sin(a)
        const cup = Math.max(0, facing) ** 3
        return out.add(
          point(sign * x + w * Math.cos(a), y, z + d * facing - 2.1 * cup),
          skin.clone().lerp(black, 0.87 * cup + 0.12),
          ear,
        )
      },
      true,
    )
    const at = (x, y, z) => [sign * x, y, z]
    oval(at(10.1, 155.3, 105.5), [1.53, 1.94, 2.48], colour(0x301c13))
    oval(at(11.4, 155.4, 105.7), [0.37, 0.78, 1.53], colour(0x080a0b))
    oval(at(11.72, 155.98, 106.24), [0.16, 0.22, 0.33], colour(0xe4e9ef), head, 6)
    for (const up of [-1, 1]) {
      const lid = Array.from({ length: 7 }, (_, i) => {
        const a = (i * Math.PI) / 6
        return at(
          9.5 + 1.67 * Math.sin(a),
          155.3 + up * 1.6 * Math.sin(a) + 0.32 * Math.cos(a),
          105.4 - 2.7 * Math.cos(a),
        )
      })
      cord(lid, up > 0 ? 0.49 : 0.32, black)
      if (!light && up > 0)
        for (const [x, y, z] of lid.slice(1, -1))
          cord(
            [
              [x, y, z],
              [x + sign * 0.94, y + 0.24, z + 0.32],
            ],
            [0.095, 0.02],
            black,
            head,
            3,
          )
    }
    // The soft wing of each nostril rides the snout joint.
    const nose = [[ids.Snout, 1]]
    oval(at(5.65, 128, 128.1), [1.4, 2.6, 1.9], colour(0x44332f), nose, light ? 7 : 12, 0.52)
    oval(at(6.48, 128.2, 128.85), [1.14, 1.96, 1.32], black, nose, light ? 7 : 12, 0.52)
    cord(
      [at(5, 124, 117), at(6.8, 122.4, 122), at(6.6, 122.1, 126), at(4.4, 122, 129.5), at(0, 122.2, 131.4)],
      [0.08, 0.32, 0.4, 0.39, 0.33],
      black,
    )
    if (!light)
      for (let i = 0; i < 10; i++) {
        const z = 120 + next() * 9,
          y = 121 + next() * 3
        cord([at(5, y, z), at(8 + next() * 2, y - 2, z + 1)], [0.065, 0.017], hair, head, 3)
      }
  }
  layHair({ out, point, bind, ids, position, colour: hair, build, winter, light, next, fall })
  if (rug) buckles(rug, out)
  return out.geometry()
}

// The planted part of a stride travels backwards at constant speed. The
// host advances the group by stride metres per loop. Solve the two links
// to the hoof pivot and cancel their pitch at the flat sole.
function motion(pose, bones, ids, body, scale, rug) {
  const trot = pose === 'trot',
    moving = trot || pose === 'walk'
  const duration = trot ? 0.76 : moving ? 1.2 : 2.5
  const stride = trot ? 1.18 : moving ? 0.84 : 0
  const times = Array.from({ length: 49 }, (_, i) => (duration * i) / 48)
  const tracks = [],
    joint = (name) => bones[ids[name]]
  function track(name, key, sample) {
    const b = joint(name),
      type = key === 'quaternion' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
    const values = times.flatMap((_, i) => sample((i % 48) / 48).toArray())
    b[key].fromArray(values)
    tracks.push(new type(b.name + '.' + key, times, values))
  }
  function swing(name, axis, angle) {
    const unit = V(0, 0, 0)
    unit[axis] = 1
    track(name, 'quaternion', (u) => new T.Quaternion().setFromAxisAngle(unit, angle(tau * u)))
  }
  for (const [i, name] of ['Tail_Base', 'Tail_Mid', 'Tail_Tip'].entries())
    swing(name, 'z', (t) => (0.11 + 0.04 * i) * Math.sin(t - i * 0.62))
  swing('Ear_L', 'x', (t) => 0.29 * Math.sin(t) ** 8)
  swing('Ear_R', 'z', (t) => 0.21 * Math.cos(t + 0.3) ** 6)
  track('Snout', 'scale', (u) => V(1 + 0.045 * Math.sin(tau * u), 1, 1))
  if (pose === 'graze') {
    // Solve at the muzzle of this particular mesh, with the nose angled down.
    const { position, skinIndex } = body.geometry.attributes
    const anchor = joint('Neck').userData.rest,
      poll = joint('Head').userData.rest
    const pitch = 0.52
    let low = Infinity
    for (let i = 0; i < position.count; i++)
      if (skinIndex.getX(i) === ids.Head)
        low = Math.min(
          low,
          (position.getY(i) - poll.y) * Math.cos(pitch) - (position.getZ(i) - poll.z) * Math.sin(pitch),
        )
    const dy = poll.y - anchor.y,
      dz = poll.z - anchor.z
    const angle = Math.atan2(dy, dz) + Math.asin(clamp((anchor.y + low - 0.01) / Math.hypot(dy, dz), -1, 1))
    swing('Neck', 'x', (t) => angle + 0.009 * Math.sin(t))
    swing('Head', 'x', (t) => pitch - angle - 0.009 * Math.sin(t))
  } else if (pose === 'look') {
    swing('Neck', 'x', () => -0.035)
    swing('Head', 'y', (t) => 0.23 * Math.sin(t))
  } else {
    swing('Neck', 'x', (t) => (moving ? 0.055 * Math.sin(2 * t) : 0.22 + 0.02 * Math.sin(t)))
    swing('Head', 'x', (t) => (moving ? -0.03 * Math.sin(2 * t - 0.2) : -0.14))
  }
  for (const [i, label] of labels.entries()) {
    if (!moving && !(pose === 'rest' && label === 'Back_R')) continue
    const upper = 'Leg_' + label,
      knee = 'Knee_' + label,
      foot = 'Hoof_' + label
    const start = joint(upper).position.clone(),
      a = joint(knee).position,
      b = joint(foot).position
    const length = (v) => Math.hypot(v.y, v.z),
      axis = (v) => Math.atan2(-v.z, -v.y)
    const l = length(a),
      m = length(b),
      height = -a.y - b.y,
      sign = front(label) ? -1 : 1
    const stance = trot ? 0.5 : 0.625,
      shift = trot ? 0.75 + Math.floor(i / 2) / 2 : 0.8125 + i / 4
    const frames = times.map((_, k) => {
      const t = (k / 48 + shift) % 1,
        s = Math.max(0, (t - stance) / (1 - stance))
      const travel = moving ? stride * (stance / 2 - t + s * s * (3 - 2 * s)) : 0.105
      const lift = moving ? (trot ? 0.135 : 0.089) * Math.sin(Math.PI * s) ** 2 : 0.048
      const z = a.z + b.z + travel
      const drop = Math.max(0, height - lift - Math.sqrt((l + m - 0.002) ** 2 - z * z))
      const h = height - lift - drop,
        d = Math.hypot(z, h)
      const flex = Math.acos(clamp((d * d - l * l - m * m) / (2 * l * m), -1, 1)) * -sign
      const leg = Math.atan2(-z, h) - Math.atan2(m * Math.sin(flex), l + m * Math.cos(flex)) - axis(a)
      const bend = flex + axis(a) - axis(b)
      return { leg, bend, drop }
    })
    track(upper, 'position', (u) => start.clone().sub(V(0, frames[Math.round(u * 48)].drop, 0)))
    for (const name of [upper, knee, foot])
      swing(name, 'x', (t) => {
        const { leg, bend } = frames[Math.round((t / tau) * 48)]
        return name === upper ? leg : name === knee ? bend : -leg - bend
      })
  }
  if (rug) tracks.push(...blanketTracks(rug, { tracks, times, duration, pose }, body.geometry, bones, joint('Body')))
  return { clip: new T.AnimationClip(pose, duration, tracks), stride: stride * scale }
}

export function pony({
  coat = 'bay',
  size = 'medium',
  pose = 'look',
  blanket = 'none',
  detail = 'full',
  build = 'gotland',
  season = 'summer',
} = {}) {
  if (
    !Object.hasOwn(coats, coat) ||
    !Object.hasOwn(heights, size) ||
    !Object.hasOwn(builds, build) ||
    !['none', 'blue', 'wine'].includes(blanket) ||
    !['summer', 'winter'].includes(season) ||
    !['full', 'light'].includes(detail) ||
    !['look', 'graze', 'walk', 'trot', 'rest'].includes(pose)
  )
    throw RangeError('Unknown pony option')
  const b = builds[build],
    point = proportions(b),
    light = detail === 'light',
    winter = season === 'winter'
  const { bones, ids, root: base, body: trunk } = rig(point)
  const rug = blanket !== 'none' && layBlanket({ parts: hideParts(light), point, bones, ids, body: trunk, light, winter, graze: pose === 'graze' })
  const root = new T.Group()
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: winter ? 0.84 : 0.64,
    ...(light ? {} : { ...hairMaps(), normalScale: new T.Vector2(0.29, 0.29) }),
    ...(coat === 'grey' && { map: dapples(light) }),
  })
  const skin = hide(light, winter)
  const body = new T.SkinnedMesh(coatGeometry(point, ids, coat, light, winter, skin), material)
  body.name = 'PonyMesh'
  if (!light) body.geometry.computeTangents()
  const weave = surface()
  if (rug) blanketGeometry(rug, weave)
  const trim = new T.SkinnedMesh(
    details(point, ids, coat, light, build, rug, winter, skin.position, pose === 'graze' ? 1.15 : 0),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, ...(light ? {} : { ...hairMaps(), normalScale: new T.Vector2(0.9, 0.9) }) }),
  )
  trim.name = 'PonyDetails'
  if (!light) tangents(trim.geometry)
  root.add(body, trim, base)
  root.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones),
    meshes = [body, trim]
  if (rug) {
    const cloth = new T.SkinnedMesh(
      weave.geometry(),
      new T.MeshStandardMaterial({
        color: blanket === 'blue' ? 0x315b75 : 0x843e50,
        vertexColors: true,
        roughness: 0.94,
        side: T.DoubleSide,
        ...blanketMaps(light),
      }),
    )
    cloth.name = 'WinterBlanket'
    if (!light) weaveTangents(cloth.geometry)
    liveBlanket(rug, root, cloth)
    root.add(cloth)
    meshes.push(cloth)
  }
  for (const mesh of meshes) mesh.bind(skeleton)
  root.scale.setScalar((heights[size] / 1.32) * (b.height / 1.32))
  const { clip, stride } = motion(pose, bones, ids, body, root.scale.x, rug)
  root.animations = [clip]
  root.userData.stride = stride
  root.updateMatrixWorld(true)
  return { root, body, skeleton, stride }
}
