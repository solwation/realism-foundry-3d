import * as T from 'three'

// Millimetres in the pattern. +Z points toward the nose.
const { sin, cos, PI, max, min, sqrt } = Math
const tau = PI * 2
const v = (x, y, z) => new T.Vector3(x, y, z)
const durations = {
  walk: 0.76,
  run: 0.38,
  sniff: 1.6,
  listen: 2,
  eat: 2.4,
  freeze: 1,
  curl: 1.25,
  ball: 1,
  uncurl: 1.45,
}
const smooth = (value) => {
  const t = min(1, max(0, value))
  return t * t * (3 - 2 * t)
}

export function hedgehog({ detail = 'full', pose = 'walk' } = {}) {
  if (!['light', 'full'].includes(detail) || !Object.hasOwn(durations, pose)) throw Error('Unknown hedgehog option')
  const light = detail === 'light',
    root = new T.Group(),
    bones = [],
    pivots = []
  root.name = 'European hedgehog'
  function joint(name, parent, x, y, z) {
    const bone = new T.Bone(),
      at = v(x, y, z)
    bone.name = name
    bone.position
      .copy(at)
      .sub(pivots[parent] ?? v())
      .multiplyScalar(0.001)
    ;(bones[parent] ?? root).add(bone)
    pivots.push(at)
    return bones.push(bone) - 1
  }
  const body = joint('Body', -1, 0, 58, -14),
    back = joint('Mantle', body, 0, 58, -14)
  const head = joint('Head', body, 0, 57, 48),
    jaw = joint('Jaw', head, 0, 34, 81)
  const mouth = joint('Mouth', head, 0, 25, 102)
  const positions = [],
    colours = [],
    indices = [],
    skin = [],
    weights = [],
    rise = []
  const supports = []
  const tint = new T.Color()
  function vertex(j, p, color, gain = 1, delta = v()) {
    if (j === back && (p.y < 34 || p.y + delta.y < 34)) supports.push([p.y - 58, delta.y])
    positions.push(...p.toArray().map((x) => x * 0.001))
    colours.push(...tint.set(color).multiplyScalar(gain).toArray())
    skin.push(j, 0, 0, 0)
    weights.push(1, 0, 0, 0)
    rise.push(...delta.toArray().map((x) => x * 0.001))
    return positions.length / 3 - 1
  }
  function oval(j, color, x, y, z, a, b, c, tilt = 0, n = light ? 7 : 12, shade = false) {
    const g = new T.SphereGeometry(1, n, Math.ceil(n * 0.65)),
      start = positions.length / 3
    for (let i = 0; i < g.attributes.position.count; i++) {
      const p = v().fromBufferAttribute(g.attributes.position, i)
      const tone = shade && p.y < -0.46 ? 0xb89872 : color
      const gain = shade ? 0.78 + 0.22 * sin(i * 163) + 0.17 * p.y : 1
      if (j === head && z === 87) {
        p.x *= 1 - 0.38 * p.z
        p.y *= 1 - 0.3 * p.z
      }
      p.multiply(v(a, b, c))
        .applyAxisAngle(v(1, 0, 0), tilt)
        .add(v(x, y, z))
      vertex(j, p, tone, gain)
    }
    for (const i of g.index.array) indices.push(start + i)
    g.dispose()
  }
  oval(back, 0x58402f, 0, 58, -14, 51, 43, 80, 0, light ? 16 : 30, true)
  oval(head, 0xc29974, 0, 54, 64, 34, 32, 34, 0, light ? 12 : 20, true)
  oval(head, 0xcca47c, 0, 42, 87, 20, 16, 27, 0.39)
  oval(jaw, 0x684433, 0, 30, 92, 11, 4, 13, 0.24)
  if (light) {
    oval(head, 0x181416, 0, 34, 109, 7, 5.6, 5.3)
    oval(head, 0xc0ad9a, -2, 37.8, 112, 1.3, 0.7, 0.9, 0, 5)
  } else {
    const nose = new T.Mesh(
      new T.SphereGeometry(1, 14, 10),
      new T.MeshStandardMaterial({ color: 0x151214, roughness: 0.2 }),
    )
    nose.name = 'Nose'
    nose.position.set(0, -0.023, 0.061)
    nose.scale.set(0.007, 0.0056, 0.0053)
    bones[head].add(nose)
  }
  // Short guard hairs sweep back along the cheeks, breaking the edge against the mantle.
  const hairs = light ? 150 : 620
  for (let i = 0; i < hairs; i++) {
    const y = (1.8 * (i + 0.5)) / hairs - 0.85,
      angle = i * 2.399963,
      r = sqrt(1 - y * y)
    const normal = v(r * sin(angle), y, r * cos(angle))
    if (normal.z > 0.6) continue
    const base = normal
      .clone()
      .multiply(v(33.9, 31.9, 33.9))
      .add(pivots[head])
      .add(v(0, -3, 16))
    const offset = v(normal.y, -normal.x, 0)
      .normalize()
      .multiplyScalar(light ? 1.9 : 1)
    const tone = 0.9 + 0.18 * sin(37 * i)
    const a = vertex(head, base.clone().sub(offset), 0xa6754b, tone)
    vertex(head, base.clone().add(offset), 0xb98b62, tone)
    vertex(head, base.addScaledVector(normal, 2 + sin(49 * i)).add(v(0, -1, -5)), 0xe7d2b2, tone)
    indices.push(a, a + 1, a + 2)
  }
  const legs = []
  for (const sign of [-1, 1]) {
    const side = sign > 0 ? 'Left' : 'Right'
    oval(head, 0x815635, sign * 27, 71, 65, 8, 13, 9, -0.35)
    oval(head, 0x50342b, sign * 29, 72, 69, 6, 9, 6, -0.35)
    oval(head, 0x614231, sign * 21, 54, 86, 8, 8, 7)
    oval(head, 0x171314, sign * 23, 55, 89, 5, 5, 5)
    oval(head, 0xffedd9, sign * 25, 57, 92.6, 1, 1, 1, 0, 5)
    for (const front of [true, false]) {
      const x = sign * (front ? 22 : 26),
        z = front ? 32 : -53
      const leg = joint(side + (front ? 'Fore' : 'Hind'), body, x, 34, z)
      const foot = joint(side + (front ? 'Paw' : 'Heel'), leg, x, 7, z)
      legs.push({ leg, foot, front, sign })
      oval(leg, 0x664a37, x, 24, z, 9, 19, 10)
      oval(foot, 0x372721, x, 5, z + 4, 7, 5, 12, 0, 8)
      for (let k = -1; k <= 1; k++) oval(foot, 0x57392b, x + 4 * k, 3, z + 14 - Math.abs(k), 2.2, 2, 5, 0, 5)
    }
  }
  // Even area on a sphere, perturbed to break up rows. Each cream band follows
  // its shaft as the mantle closes underneath and the swept tips stand up.
  const count = light ? 490 : 1930
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count,
      phi = i * 2.39996323 + 0.12 * sin(31 * i)
    const point = (y) => v(cos(phi) * sqrt(1 - y * y), y, sin(phi) * sqrt(1 - y * y))
    const d = point(1 - 1.6 * t),
      ball = point(1 - 2 * t)
    const base = d.clone().multiply(v(50, 42, 79)),
      closed = ball.clone().multiply(v(50, 42, 79))
    const length = 13 + 3 * sin(i * 93),
      lean = v(d.x * 0.48, d.y * 0.35, d.z * 0.48 - 0.8).normalize()
    const axis = v()
        .crossVectors(lean, v(0, 1, 0))
        .normalize(),
      other = v().crossVectors(lean, axis)
    const rotation = new T.Quaternion().setFromUnitVectors(lean, ball)
    const tone = 0.77 + 0.22 * sin(37 * i),
      r = light ? 3.9 : 2.3
    const start = positions.length / 3
    for (const u of [0, 0.62, 1]) {
      const end = u === 1
      for (let k = 0; k < (end ? 1 : 3); k++) {
        const a = (k * tau) / 3,
          radius = end ? 0 : r * (1 - u * 0.68)
        const offset = axis
          .clone()
          .multiplyScalar(radius * cos(a))
          .addScaledVector(other, radius * sin(a))
        const p = base.clone().addScaledVector(lean, u * length)
        const delta = closed
          .clone()
          .addScaledVector(ball, u * length)
          .sub(p)
          .add(offset.clone().applyQuaternion(rotation))
          .sub(offset)
        vertex(back, p.add(offset).add(pivots[back]), end ? 0x3c271c : u ? 0xf9dfaa : 0x402c21, tone, delta)
      }
    }
    for (let k = 0; k < 3; k++) {
      const a = start + k,
        b = start + ((k + 1) % 3)
      indices.push(a, b, b + 3, a, b + 3, a + 3, a + 3, b + 3, start + 6)
    }
  }
  const g = new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(skin, 4))
  g.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  g.computeVertexNormals()
  // Unused sphere pole duplicates have no incident faces.
  const normals = g.attributes.normal
  for (let i = 0; i < normals.count; i++)
    if (!normals.getX(i) && !normals.getY(i) && !normals.getZ(i)) normals.setXYZ(i, 0, 1, 0)
  g.morphTargetsRelative = true
  g.morphAttributes.position = [new T.Float32BufferAttribute(rise, 3)]
  const mesh = new T.SkinnedMesh(
    g,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: T.DoubleSide }),
  )
  mesh.name = 'Hedgehog'
  root.add(mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new T.Skeleton(bones))
  mesh.frustumCulled = false

  function frame(action, t) {
    const run = action === 'run',
      walk = run || action === 'walk',
      eating = action === 'eat'
    const curl =
      action === 'ball'
        ? 1
        : action === 'curl'
          ? smooth((t - 0.18) / 0.72)
          : action === 'uncurl'
            ? 1 - smooth((t - 0.1) / 0.8)
            : 0
    const down = eating ? smooth(t * 5) * (1 - smooth((t - 0.33) * 4)) : 0
    const phase = tau * t,
      listen = action === 'listen'
    const tilt = eating
      ? 0.472 * down - 0.15 * sin(PI * t) * (1 - down)
      : action === 'sniff'
        ? 0.45 + 0.035 * cos(phase * 4)
        : listen
          ? -0.32 - 0.07 * cos(phase)
          : 0
    const lift = walk ? (run ? 6 : 1.6) * (1 - cos(phase * 2)) : 0
    // The paw rolls off the ground as the lower rim of spines comes underneath.
    let support = 58 - 23 * curl - 27 * (1 - cos(1.1 * curl))
    if (curl) for (const [y, dy] of supports) support = max(support, -(y + dy * curl) * (1 + 0.18 * curl))
    bones[body].position.y = (support + lift) * 0.001
    bones[back].scale.set(1 + 0.02 * curl, 1 + 0.18 * curl, 1 - 0.34 * curl)
    mesh.morphTargetInfluences[0] = curl
    bones[head].position.set(0, -0.001 - 0.008 * curl + 0.011 * sin(PI * curl), 0.062 - 0.053 * curl)
    bones[head].rotation.set(
      tilt + 1.6 * curl,
      listen ? 0.4 * sin(phase) : action === 'sniff' ? 0.12 * sin(phase) : 0,
      0,
    )
    bones[head].scale.setScalar(1 - 0.55 * curl)
    bones[jaw].rotation.x = eating ? 0.28 * sin(phase * 4) ** 2 : 0
    for (const { leg, foot, front, sign } of legs) {
      const ph = phase + (sign > 0 ? 0 : PI) + (front ? 0 : run ? PI : PI * 0.5)
      const stride = walk ? sin(ph) * (run ? 0.6 : 0.36) : 0
      const up = walk ? max(0, cos(ph)) ** 2 * (run ? 12 : 8) : 0
      const angle = stride + (front ? 1 : -1) * curl * 1.1
      bones[leg].rotation.x = angle
      bones[foot].rotation.x = -angle
      bones[leg].position.y = -0.024 + 0.023 * curl + 0.001 * (up - lift - 27 * (1 - cos(stride)))
      bones[leg].position.z = (pivots[leg].z + 14) * 0.001 * (1 - 0.5 * curl)
    }
  }
  // Bake the same absolute pose function used for direct, seekable playback.
  function clip(action) {
    const times = [],
      tracks = []
    // Each clip resets the same channels so switching out of a ball restores the feet.
    const add = (node, key, Track = T.VectorKeyframeTrack) => tracks.push({ node, key, Track, values: [] })
    const rotate = (i) => add(bones[i], 'quaternion', T.QuaternionKeyframeTrack)
    add(bones[body], 'position')
    add(bones[back], 'scale')
    add(bones[head], 'position')
    add(bones[head], 'scale')
    rotate(head)
    rotate(jaw)
    for (const { leg, foot } of legs) {
      add(bones[leg], 'position')
      rotate(leg)
      rotate(foot)
    }
    add(mesh, 'morphTargetInfluences', T.NumberKeyframeTrack)
    for (let i = 0; i <= 32; i++) {
      times.push((durations[action] * i) / 32)
      frame(action, i / 32)
      for (const { node, key, values } of tracks) values.push(...(node === mesh ? node[key] : node[key].toArray()))
    }
    return new T.AnimationClip(
      action,
      durations[action],
      tracks.map(({ node, key, Track, values }) => new Track(node.name + '.' + key, times, values)),
    )
  }
  root.animations = [pose, ...Object.keys(durations).filter((name) => name !== pose)].map(clip)
  function seek(action, t) {
    if (!Object.hasOwn(durations, action) || !Number.isFinite(t) || t < 0 || t > 1)
      throw Error('Unknown hedgehog frame')
    frame(action, t)
    root.updateMatrixWorld(true)
  }
  seek(pose, 0)
  return { root, mesh, seek, mouth: bones[mouth] }
}
