import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bends } from './swim.js'

const S = {
  finColor: 0x59626b,
  look: { back: 0x4c5862, side: 0x6a767f, belly: 0xe9e7e1, fins: { paired: 0x55616b } },
  surface: {
    rings: 20,
    around: 16,
    minRadius: 0.0001,
    // z, half-width, half-height, centre-y; the nose/tail length planes stay +/-.5.
    profile: [
      [-0.31, 0.012, 0.018, 0],
      [-0.25, 0.028, 0.03, 0],
      [-0.1, 0.065, 0.075, 0],
      [0.08, 0.09, 0.095, 0],
      [0.22, 0.085, 0.088, 0],
      [0.34, 0.07, 0.066, -0.002],
      [0.43, 0.046, 0.038, -0.006],
      [0.485, 0.018, 0.014, -0.009],
      [0.5, 0.002, 0.006, -0.009],
    ],
    skin: { back: [0.1, 0.85], belly: [0.05, 0.8], mouthZ: 0.4, mouthAngle: [-0.82, -0.5], mouth: 0x30383a },
    gill: {
      z: [0.235, 0.207, 0.179, 0.151, 0.123],
      angles: [-0.3, 0.08, 0.46, 0.84],
      width: 0.003,
      lift: 0.0024,
      color: 0x303b42,
    },
    eye: { z: 0.405, angle: 0.25, radius: 0.0075, lift: 0.0015, segments: 8, color: 0x111b20 },
    tail: [
      [0.018, -0.31],
      [0.11, -0.4],
      [0.18, -0.5],
      [0.05, -0.45],
      [0, -0.39],
      [-0.12, -0.48],
      [-0.04, -0.38],
      [-0.018, -0.31],
    ],
    pectoral: [
      [0.07, -0.04, 0.17],
      [0.16, -0.06, 0.08],
      [0.26, -0.075, -0.12],
      [0.21, -0.07, -0.105],
      [0.1, -0.045, 0.035],
    ],
    pelvic: [
      [0.045, -0.045, -0.12],
      [0.11, -0.06, -0.21],
      [0.085, -0.055, -0.23],
      [0.03, -0.045, -0.19],
    ],
    dorsal2: [
      [0, 0.065, -0.13],
      [0, 0.105, -0.2],
      [0, 0.05, -0.22],
    ],
    anal: [
      [0, -0.045, -0.18],
      [0, -0.085, -0.25],
      [0, -0.03, -0.25],
    ],
    finThickness: 0.002,
    finEdgeShade: 0.9,
    finBellyMix: 0.35,

    wholeDorsal: { height: 0.14, at: [0, 0.091, 0.05] },
    // height, leading-z, trailing-z, half-thickness in units of fin height.
    finProfile: [
      [0, 0.34, -0.2, 0.07],
      [0.12, 0.3, -0.17, 0.064],
      [0.25, 0.25, -0.14, 0.057],
      [0.4, 0.185, -0.125, 0.048],
      [0.55, 0.11, -0.12, 0.038],
      [0.7, 0.025, -0.145, 0.028],
      [0.82, -0.065, -0.18, 0.019],
      [0.92, -0.16, -0.225, 0.01],
      [1, -0.26, -0.26, 0],
    ],
    finRootShade: 0.8,
    finEdgeTint: 0.9,
    shadowScaleY: 0.28,
  },
}
const F = S.surface
/** Authored fin, base y=0, same height/forward frame as the existing held/world fin. */
function sharkFinSurface(h) {
  const p = [],
    c = [],
    idx = [],
    skin = new T.Color(S.finColor),
    rows = F.finProfile
  const vertex = (x, y, z, color) => {
    const i = p.length / 3
    p.push(x, y, z)
    c.push(color.r, color.g, color.b)
    return i
  }
  for (const [y, lead, trail, width] of rows)
    for (const [x, z] of [
      [0, lead],
      [width, (lead + trail) / 2],
      [0, trail],
      [-width, (lead + trail) / 2],
    ])
      vertex(
        x * h,
        y * h,
        z * h,
        skin.clone().multiplyScalar((F.finRootShade + (1 - F.finRootShade) * y) * (x ? 1 : F.finEdgeTint)),
      )
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < 4; j++) {
      const a = i * 4 + j,
        b = i * 4 + ((j + 1) % 4)
      idx.push(a, b, a + 4, b, b + 4, a + 4)
    }
  const base = rows[0],
    first = p.length / 3
  for (const [x, z] of [
    [0, base[1]],
    [base[3], (base[1] + base[2]) / 2],
    [0, base[2]],
    [-base[3], (base[1] + base[2]) / 2],
  ])
    vertex(x * h, 0, z * h, skin.clone().multiplyScalar(F.finRootShade))
  idx.push(first, first + 2, first + 1, first, first + 3, first + 2)
  return geometry(p, c, idx)
}
function geometry(p, c, idx) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}
function section(z) {
  const rows = F.profile
  let i = 1
  while (i < rows.length - 1 && z > rows[i][0]) i++
  const a = rows[i - 1],
    b = rows[i],
    t = T.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1),
    before = rows[Math.max(0, i - 2)],
    after = rows[Math.min(rows.length - 1, i + 1)]
  return [1, 2, 3].map((k) => {
    const v0 = (b[k] - before[k]) / 2,
      v1 = (after[k] - a[k]) / 2
    return (
      (2 * a[k] - 2 * b[k] + v0 + v1) * t * t * t + (-3 * a[k] + 3 * b[k] - 2 * v0 - v1) * t * t + v0 * t + a[k]
    )
  })
}
function at(z, a) {
  const [w, h, cy] = section(z)
  return new T.Vector3(Math.max(F.minRadius, w) * Math.cos(a), cy + Math.max(F.minRadius, h) * Math.sin(a), z)
}
function surface(light) {
  const F = light ? S.surface : { ...S.surface, rings: 56, around: 36 }
  const p = [],
    colors = [],
    idx = [],
    back = new T.Color(S.look.back),
    side = new T.Color(S.look.side),
    belly = new T.Color(S.look.belly),
    finColor = new T.Color(S.look.fins.paired)
  const vertex = (v, c) => {
      const i = p.length / 3
      p.push(v.x, v.y, v.z)
      colors.push(c.r, c.g, c.b)
      return i
    },
    tri = (a, b, c) => idx.push(a, b, c)
  for (let i = 0; i < F.rings; i++)
    for (let j = 0; j < F.around; j++) {
      const z = T.MathUtils.lerp(F.profile[0][0], 0.5, i / (F.rings - 1)),
        a = (j / F.around) * Math.PI * 2,
        sn = Math.sin(a),
        c = side
          .clone()
          .lerp(back, T.MathUtils.smoothstep(sn, ...F.skin.back))
          .lerp(belly, T.MathUtils.smoothstep(-sn, ...F.skin.belly))
      const v = at(z, a)
      // Form the palate by lifting the ventral surface into the head.
      const blend = T.MathUtils.smoothstep(z, 0.295, 0.36)
      if (v.y < -0.028 && blend > 0) {
        v.y = T.MathUtils.lerp(v.y, -0.028 + (v.y + 0.028) * 0.06, blend)
        if (z > 0.35 && z < 0.458) c.lerp(new T.Color(0x54252b), blend)
      }
      vertex(v, c)
    }
  for (let i = 0; i < F.rings - 1; i++)
    for (let j = 0; j < F.around; j++) {
      const a = i * F.around + j,
        b = i * F.around + ((j + 1) % F.around)
      tri(a, b, a + F.around)
      tri(b, b + F.around, a + F.around)
    }
  const tail = vertex(new T.Vector3(0, 0, F.profile[0][0]), side),
    nose = vertex(new T.Vector3(0, F.profile.at(-1)[3], 0.5), side)
  for (let j = 0; j < F.around; j++) {
    tri((j + 1) % F.around, j, tail)
    tri((F.rings - 1) * F.around + j, (F.rings - 1) * F.around + ((j + 1) % F.around), nose)
  }
  // Thin closed fins preserve a coherent swept silhouette from either side.
  function fin(points, axis) {
    const first = p.length / 3,
      indexStart = idx.length,
      center = points.reduce((sum, v) => sum.add(v), new T.Vector3()).multiplyScalar(1 / points.length)
    for (const sd of [1, -1]) {
      const offset = new T.Vector3().setComponent(axis, sd * F.finThickness),
        surfaceColor = axis === 1 && sd < 0 ? belly.clone().lerp(finColor, F.finBellyMix) : finColor
      vertex(center.clone().add(offset), surfaceColor)
      for (const v of points) vertex(v.clone().add(offset), surfaceColor.clone().multiplyScalar(F.finEdgeShade))
    }
    const n = points.length,
      step = n + 1
    for (let j = 0; j < n; j++) {
      const a = first + 1 + j,
        b = first + 1 + ((j + 1) % n)
      tri(first, a, b)
      tri(first + step, b + step, a + step)
      tri(a, a + step, b)
      tri(b, a + step, b + step)
    }
    // Mirroring a pectoral reverses its winding. Orient both closed surfaces outwards.
    const area = points.reduce(
      (v, a, i) => v.add(new T.Vector3().crossVectors(a, points[(i + 1) % n])),
      new T.Vector3(),
    )
    if (area.getComponent(axis) < 0)
      for (let i = indexStart; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
  }
  fin(
    F.tail.map(([y, z]) => new T.Vector3(0, y, z)),
    0,
  )
  for (const sd of [1, -1])
    for (const points of [F.pectoral, F.pelvic])
      fin(
        points.map((v) => new T.Vector3(sd * v[0], v[1], v[2])),
        1,
      )
  for (const points of [F.dorsal2, F.anal])
    fin(
      points.map((v) => new T.Vector3(...v)),
      0,
    )
  for (const sd of [1, -1])
    for (const z of F.gill.z) {
      const first = p.length / 3
      for (const a of F.gill.angles)
        for (const off of [-1, 1]) {
          const angle = sd > 0 ? a : Math.PI - a,
            v = at(z + (off * F.gill.width) / 2, angle)
          v.x += sd * F.gill.lift
          vertex(v, new T.Color(F.gill.color))
        }
      for (let i = 0; i < F.gill.angles.length - 1; i++) {
        const a = first + i * 2
        tri(a, a + 1, a + 2)
        tri(a + 1, a + 3, a + 2)
      }
    }
  for (const sd of [1, -1]) {
    const a = sd > 0 ? F.eye.angle : Math.PI - F.eye.angle,
      center = at(F.eye.z, a)
    center.x += sd * F.eye.lift
    const first = vertex(center, new T.Color(F.eye.color))
    for (let j = 0; j < F.eye.segments; j++) {
      const t = (j / F.eye.segments) * Math.PI * 2
      vertex(
        center.clone().add(new T.Vector3(0, Math.sin(t) * F.eye.radius, Math.cos(t) * F.eye.radius)),
        new T.Color(F.eye.color),
      )
    }
    for (let j = 0; j < F.eye.segments; j++) tri(first, first + 1 + j, first + 1 + ((j + 1) % F.eye.segments))
  }
  let g = geometry(p, colors, idx)
  {
    const fin = sharkFinSurface(F.wholeDorsal.height).translate(...F.wholeDorsal.at)
    const positions = [...g.attributes.position.array, ...fin.attributes.position.array],
      cols = [...g.attributes.color.array, ...fin.attributes.color.array],
      offset = g.attributes.position.count,
      indices = [...g.index.array, ...Array.from(fin.index.array, (v) => v + offset)]
    g.dispose()
    fin.dispose()
    g = geometry(positions, cols, indices)
  }
  return g
}

function coloured(g, hex) {
  g.deleteAttribute('uv')
  const c = new T.Color(hex),
    colors = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i)
  g.setAttribute('color', new T.BufferAttribute(colors, 3))
  return g
}

const hinge = -0.043,
  pivot = 0.332,
  length = 3.2
function jawParts(lower, light) {
  const parts = [],
    sign = lower ? 1 : -1
  const oval = (x, y, z, w, h, d, color) =>
    parts.push(
      coloured(new T.SphereGeometry(1, light ? 10 : 24, light ? 6 : 14).scale(w, h, d).translate(x, y, z), color),
    )
  if (lower) oval(0, -0.055, 0.376, 0.055, 0.019, 0.09, 0xd4d7d4)
  oval(0, lower ? -0.04 : -0.03, 0.389, 0.053, 0.008, 0.072, 0x793634)
  const count = light ? 9 : 17
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5 + row * 0.27 + (lower ? 0.22 : 0)) * Math.PI) / count
      const x = (0.048 - row * 0.009) * Math.cos(a),
        z = 0.382 + (0.071 - row * 0.011) * Math.sin(a)
      const h = (0.01 + Math.sin(a) * 0.008) * (1 - 0.24 * row)
      const tooth = new T.ConeGeometry(light ? 0.006 : 0.0048, h, light ? 3 : 5, 1, true)
      tooth
        .scale(1, 1, 0.62)
        .rotateZ(lower ? 0 : Math.PI)
        .rotateY(-a)
        .translate(x, (lower ? -0.042 : -0.029) + sign * h * 0.45, z)
      parts.push(coloured(tooth, 0xf8efda))
    }
  if (!lower)
    for (const side of [-1, 1]) {
      const eye = at(F.eye.z, side > 0 ? F.eye.angle : Math.PI - F.eye.angle)
      oval(eye.x, eye.y, eye.z, 0.006, 0.008, 0.008, 0x09111a)
      if (!light) oval(eye.x + side * 0.0055, eye.y + 0.002, eye.z + 0.001, 0.001, 0.001, 0.001, 0xb7d7e6)
    }
  return parts
}

export function shark({ jaw = 'closed', detail = 'full' } = {}) {
  if (!['closed', 'open'].includes(jaw) || !['full', 'light'].includes(detail)) throw Error('Unknown shark option')
  const light = detail === 'light',
    root = new T.Group()
  const material = new T.MeshStandardMaterial({
    roughness: 0.22,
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
  const body = build([surface(light), ...jawParts(false, light)], 'Shark')
  bends(body.geometry, length, 0.12, 5, 0.25)
  body.updateMorphTargets()
  const lower = build(jawParts(true, light), 'LowerJaw')
  lower.position.set(0, hinge * length, pivot * length)
  lower.geometry.translate(0, -hinge * length, -pivot * length)
  root.rotation.y = Math.PI / 2
  function setJaw(amount) {
    if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw Error('Jaw opening must be between 0 and 1')
    lower.rotation.x = -0.105 + 0.825 * amount
  }
  function bend(phase, amount = 1) {
    if (!Number.isFinite(phase) || !Number.isFinite(amount) || amount < 0 || amount > 1)
      throw Error('Invalid phase or strength')
    body.morphTargetInfluences[0] = Math.cos(phase) * amount
    body.morphTargetInfluences[1] = Math.sin(phase) * amount
  }
  setJaw(jaw === 'closed' ? 0 : 1)
  root.updateMatrixWorld(true)
  root.position.y = -new T.Box3().setFromObject(root, true).min.y
  root.updateMatrixWorld(true)
  const times = Array.from({ length: 25 }, (_, i) => i / 12)
  const swim = new T.NumberKeyframeTrack(
    'Shark.morphTargetInfluences',
    times,
    times.flatMap((t) => [Math.cos(t * Math.PI), Math.sin(t * Math.PI)]),
  )
  const bite = new T.QuaternionKeyframeTrack(
    'LowerJaw.quaternion',
    [0, 0.36, 0.48, 0.67, 1],
    [-0.105, 0.72, 0.72, -0.105, -0.105].flatMap((a) => new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), a).toArray()),
  )
  root.animations = [new T.AnimationClip('Swim', 2, [swim]), new T.AnimationClip('Bite', 1, [bite])]
  return { root, body, lower, setJaw, bend }
}
