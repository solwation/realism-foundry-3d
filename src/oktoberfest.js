import { material, steelUV } from './materials.js'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DecorBatch, leafMaterial, leafSkin, pointAt, surface, supportsFor } from './decor.js'
import { glaze as applyGlaze } from './glaze.js'

const BLUE = 0x2a79c4
const WHITE = 0xd6d3c9
const defaults = { leaf: .075, every: .05, cones: 3, cone: .05 }

const vec = (x, y, z) => new THREE.Vector3(x, y, z)

/**
 * A surface (`at`, u and v 0…1) in Bavarian lozenges, `across` × `down` of them. The pattern is the mesh itself: each
 * cell is a white lozenge with a blue corner at each end, so its edges are sharp at any distance and it needs no
 * texture. `split` cuts every triangle in four for cloth that folds. `facing` is the side its front is on.
 */
export function lozenges(at, across, down, facing, split) {
  if (![across, down].every(n => Number.isInteger(n) && n > 0)) throw RangeError('Check lozenge count')
  const faces = {
    blue: { position: [], normal: [] }, white: { position: [], normal: [] },
  }
  const e = 1e-3, du = vec(0, 0, 0), dv = vec(0, 0, 0)
  const point = (u, v) => {
    const u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e)
    du.copy(at(u1, v)).sub(at(u0, v))
    dv.copy(at(u, v1)).sub(at(u, v0))
    const n = du.clone().cross(dv).normalize()
    if (n.lengthSq() < .5) n.copy(facing)
    return { p: at(u, v), n: n.dot(facing) < 0 ? n.negate() : n }
  }

  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const lay = (to, a, b, c, deeper) => {
    if (deeper) {
      const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)]
      for (const [p, q, r] of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) lay(to, p, q, r, false)
      return
    }
    const corners = [a, b, c].map(([u, v]) => point(u / across, v / down))
    const side = corners[1].p.clone().sub(corners[0].p).cross(corners[2].p.clone().sub(corners[0].p))
    // A front face turns the way its normals do, or the double-sided cloth lights it from behind.
    if (side.dot(corners[0].n) < 0) corners.reverse()
    for (const { p, n } of corners) {
      to.position.push(p.x, p.y, p.z)
      to.normal.push(n.x, n.y, n.z)
    }
  }
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < down; j++) {
      const n = [i + .5, j], s = [i + .5, j + 1], w = [i, j + .5], o = [i + 1, j + .5], c = [i + .5, j + .5]
      for (const [a, b] of [[n, o], [o, s], [s, w], [w, n]]) lay(faces.white, c, a, b, split)
      for (const [corner, a, b] of [[[i, j], w, n], [[i + 1, j], n, o], [[i + 1, j + 1], o, s], [[i, j + 1], s, w]]) lay(faces.blue, corner, a, b, split)
    }
  }
  const geometry = ({ position, normal }) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    return g
  }
  return { blue: geometry(faces.blue), white: geometry(faces.white) }
}

/** Lozenged cloth. */
function drapery(decor, at, across, down, facing, split = true) {
  const { blue, white } = lozenges(at, across, down, facing, split)
  decor.place(blue, decor.cloth, BLUE)
  decor.place(white, decor.cloth, WHITE)
}

/** A strand of `sides` round `points`, as thick at t (0…1) as `radius` says. */
export function strand(points, radius, segments, sides, closed = false) {
  if (!Number.isInteger(segments) || segments < 1 || !Number.isInteger(sides) || sides < 3) throw RangeError('Check strand divisions')
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), segments, 1, sides, closed)
  const position = g.getAttribute('position'), normal = g.getAttribute('normal')
  for (let i = 0; i < position.count; i++) {
    // The unit tube's own normal leads back to its middle.
    const k = radius(Math.floor(i / (sides + 1)) / segments) - 1
    position.setXYZ(i, position.getX(i) + k * normal.getX(i), position.getY(i) + k * normal.getY(i), position.getZ(i) + k * normal.getZ(i))
  }
  return g
}

// ---- Hops ----

/** Half a hop leaf's outline, base to tip: a heart's foot, one side lobe, a sinus and the long middle lobe. */
const LEAF = [[0, .1], [.2, -.03], [.37, .06], [.4, .22], [.57, .5], [.36, .5], [.24, .46], [.27, .66], [.15, .86], [0, 1.08]]

/** #4791: a hop leaf 1 unit long: three pointed, toothed lobes over a heart-shaped foot, folded along its midrib and
 * drooping to its tip. It hangs from the origin along −y and faces +z. */
export function hopLeaf(compact) {
  const outline = []
  LEAF.forEach(([x, y], i) => {
    if (i && !compact) {
      // A tooth.
      const [a, b] = LEAF[i - 1], dx = x - a, dy = y - b
      outline.push([a + .45 * dx + .1 * dy, b + .45 * dy - .1 * dx])
    }
    outline.push([x, y])
  })
  const at = (x, y) => [x, -y, .56 * x * x - .22 * y * y + .05 * Math.sin(Math.PI * y)]
  const position = []
  for (const side of [1, -1]) {
    for (let i = 1; i < outline.length; i++) {
      const [[x0, y0], [x1, y1]] = [outline[i - 1], outline[i]]
      const rib = (y) => at(0, THREE.MathUtils.clamp(y, .1, 1.08))
      const quad = [rib(y0), at(side * x0, y0), at(side * x1, y1), rib(y1)]
      // Two successive points can share a height at the side lobe.
      // Keep that outline edge, but skip a face with no projected area.
      if (y0 === y1) continue
      for (const k of side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) position.push(...quad[k])
    }
  }
  const g = whole(position)
  const { position: p, normal } = g.attributes, n = vec(0, 0, 0), tones = []
  // Use the surface derivatives at each tooth so the lobes shade as one blade.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = -p.getY(i)
    n.set(-1.12 * x, -.44 * y + .05 * Math.PI * Math.cos(Math.PI * y), 1).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
    tones.push((.68 + .4 * y) * (x === 0 ? 1.44 : 1))
  }
  g.setIndex(Array.from({ length: p.count }, (_, i) => i))
  return leafSkin(g, tones, compact ? 0 : .0016)
}

/** Without the triangles that have no area: their normals are NaN, and the bloom paints those black (#4778). */
function whole(position) {
  const kept = [], t = new THREE.Triangle()
  for (let i = 0; i < position.length; i += 9) {
    t.a.fromArray(position, i); t.b.fromArray(position, i + 3); t.c.fromArray(position, i + 6)
    if (t.getArea() > 1e-9) kept.push(...position.slice(i, i + 9))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3))
  g.computeVertexNormals()
  return g
}

/** #4791: a hop cone 1 unit long, hanging from the origin: pale, pointed bracts laid like tiles, in rings, each over
 * the next, round a darker core. */
export function hopCone(compact) {
  const rings = compact ? 4 : 7, around = compact ? 5 : 6
  const radius = (t) => .31 * Math.sin(Math.PI * (.16 + .78 * t)) ** .8
  const position = []
  for (let k = 0; k < rings; k++) {
    const t = k / rings, r = radius(t), wide = 1.25 * Math.PI / around
    for (let j = 0; j < around; j++) {
      const a = (j + .5 * (k % 2)) * 2 * Math.PI / around
      const on = (b, out, y) => [out * Math.sin(b), -y, out * Math.cos(b)]
      const top = on(a, .8 * r, t - .04), tip = on(a, r + .09, t + 1.55 / rings)
      const left = on(a - wide, r, t + .55 / rings), right = on(a + wide, r, t + .55 / rings), belly = on(a, r + .07, t + .6 / rings)
      for (const [p, q, s] of [[top, left, belly], [top, belly, right], [left, tip, belly], [belly, tip, right]]) position.push(...p, ...q, ...s)
    }
  }
  const core = new THREE.SphereGeometry(.5, compact ? 4 : 6, compact ? 2 : 4).scale(.5, 1, .5).translate(0, -.5, 0)
  const bracts = whole(position), p = bracts.attributes.position, n = bracts.attributes.normal
  const tones = [], aroundCone = vec(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = -p.getY(i), z = p.getZ(i)
    aroundCone.set(x, .12 - .25 * y, z).normalize()
    n.setXYZ(i, aroundCone.x, aroundCone.y, aroundCone.z)
    // Each overlapping scale casts shade on the next one.
    tones.push(.68 + .46 * (Math.hypot(x, z) - .8 * radius(Math.min(.96, y)) + .07) / .24)
  }
  bracts.userData.tones = tones
  return { bracts, core }
}

/** What the hops are built from, once per season; `coarse` where they are only seen from across the room. */
function hops(decor, coarse = decor.compact) {
  const leaf = hopLeaf(coarse), cone = hopCone(coarse)
  const greens = [0x2f6a26, 0x47812f, 0x3a7529, 0x5b9138], pale = [0xa6ba66, 0x98b259, 0xb2c278]
  const at = new THREE.Matrix4(), turn = new THREE.Quaternion(), euler = new THREE.Euler(), size = vec(1, 1, 1)
  const vary = (amount) => amount * (decor.random() - .5)
  /** A leaf `length` metres long at `p`, facing `yaw`, its tip `roll` from straight down. */
  function leafAt(p, yaw, roll, length, frame) {
    at.compose(p, turn.setFromEuler(euler.set(vary(.5) - .15, yaw + vary(.7), roll, 'YXZ')), size.setScalar(length))
    if (frame) at.premultiply(frame)
    decor.place(leaf.clone().applyMatrix4(at), decor.foliage, greens[Math.floor(greens.length * decor.random())])
  }
  /** `count` cones, `length` metres long, on short stalks from `p`, spread along the wall it hangs on. */
  function cluster(p, yaw, count, length, frame) {
    for (let i = 0; i < count; i++) {
      const across = (i - (count - 1) / 2) * .62 * length, drop = length * (.25 + .55 * ((i * 2 + 1) % 3) / 2)
      const foot = vec(across * Math.cos(yaw), -drop, -across * Math.sin(yaw)).addScaledVector(vec(Math.sin(yaw), 0, Math.cos(yaw)), .012 * (i % 2)).add(p)
      const stalk = strand([p, p.clone().lerp(foot, .5).add(vec(0, .15 * drop, 0)), foot], () => .0012, coarse ? 2 : 3, 3)
      at.compose(foot, turn.setFromEuler(euler.set(vary(.3), 3 * decor.random(), vary(.35))), size.setScalar(length * (.9 + vary(.25))))
      if (frame) {
        at.premultiply(frame)
        stalk.applyMatrix4(frame)
      }
      decor.place(stalk, decor.foliage, 0x5d8a3a)
      decor.place(cone.bracts.clone().applyMatrix4(at), decor.foliage, pale[(i + Math.floor(3 * decor.random())) % pale.length])
      decor.place(cone.core.clone().applyMatrix4(at), decor.foliage, 0x8aa850)
    }
  }
  /** A bine along `points`: two shoots twined round each other, leaves off both sides and clusters of cones. */
  function garland(points, yaw, options) {
    const curve = new THREE.CatmullRomCurve3(points)
    const long = curve.getLength(), steps = Math.max(6, Math.round(long / (coarse ? .05 : .03)))
    for (const phase of [0, Math.PI]) {
      const twined = Array.from({ length: steps + 1 }, (_, i) => {
        const a = phase + 6.283 * long * i / steps / .16
        return curve.getPointAt(i / steps).add(vec(.006 * Math.cos(a) * Math.cos(yaw), .008 * Math.sin(a), .006 * Math.cos(a)))
      })
      decor.place(strand(twined, () => .0028, steps, 3), decor.foliage, phase ? 0x4d7a2c : 0x6b6a35)
    }
    const count = Math.round(long / options.every)
    const out = vec(Math.sin(yaw), 0, Math.cos(yaw))
    for (let i = 0; i < count; i++) {
      const p = curve.getPointAt((i + .5) / count), way = curve.getTangentAt((i + .5) / count)
      // Off the bine to both sides in turn, and always hanging a little.
      const side = i % 2 ? 1 : -1, along = way.dot(vec(Math.cos(yaw), 0, -Math.sin(yaw)))
      const away = Math.atan2(-way.y * side, along * side)
      const roll = THREE.MathUtils.clamp(Math.atan2(Math.sin(away), Math.cos(away)) * -.55 + vary(.7), -2.2, 2.2)
      leafAt(p.addScaledVector(out, .012 + .012 * decor.random()), yaw, i % 3 ? roll : vary(.6), options.leaf * (.8 + .4 * decor.random()))
    }
    const groups = Math.max(1, Math.round(long / .4))
    const clusters = options.clusters ?? Array.from({ length: groups }, (_, i) => (i + .5) / groups)
    for (const t of clusters) {
      const p = curve.getPointAt(t).addScaledVector(out, .03)
      leafAt(p.clone().add(vec(0, .012, .004)), yaw, .9, options.leaf)
      leafAt(p.clone().add(vec(0, .012, .004)), yaw, -.9, options.leaf)
      cluster(p, yaw, options.cones, options.cone)
    }
  }
  return { leafAt, cluster, garland, dispose() { leaf.dispose(); cone.bracts.dispose(); cone.core.dispose() } }
}

// ---- On the shelf ----

/** #4791: a stoneware stein at `at` (its foot), its handle turned `yaw` from the right: salt-glazed grey, cobalt rings
 * and a painted band of lozenges, under a domed pewter lid. */
function stein(decor, at, scale, yaw) {
  const { compact } = decor, sides = compact ? 14 : 28
  const frame = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(vec(0, 1, 0), yaw), vec(scale, scale, scale))
  const put = (g, mat, color) => decor.place(g.applyMatrix4(frame), mat, color)
  const turned = (profile) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides)
  const GREY = 0xb3aea2, COBALT = 0x1f3f8f, PEWTER = decor.gloss.map ? 0xffffff : 0xa9aeb4
  put(turned([[0, 0], [.05, 0], [.053, .006], [.051, .014], [.048, .02], [.047, .08], [.045, .135], [.047, .14], [.047, .146], [.042, .147]]), decor.ceramic, GREY)
  for (const y of [.024, .042, .108, .126]) put(turned([[.0476, y - .0035], [.0492, y], [.0476, y + .0035]]), decor.ceramic, COBALT)
  const band = lozenges((u, v) => vec(.0485 * Math.sin(2 * Math.PI * u), .047 + .056 * v, .0485 * Math.cos(2 * Math.PI * u)), compact ? 9 : 12, 2, vec(0, 0, 0), false)
  // The band faces out all round, not to one side.
  const normal = band.blue.getAttribute('normal'), position = band.blue.getAttribute('position')
  for (let i = 0; i < position.count; i++) normal.setXYZ(i, position.getX(i) / .0485, 0, position.getZ(i) / .0485)
  band.white.dispose()
  put(band.blue, decor.ceramic, COBALT)
  put(strand([[.044, .122], [.078, .126], [.09, .1], [.087, .062], [.066, .036], [.045, .034]].map(([x, y]) => vec(x, y, 0)), t => .0075 + .002 * Math.sin(Math.PI * t), compact ? 10 : 20, compact ? 5 : 8), decor.ceramic, GREY)
  // Recessed inner wall and floor remain visible when the lid swings open.
  put(turned([[.042, .147], [.041, .141], [.043, .014], [0, .014]]), decor.ceramic, GREY)
  // The lid, its knob and the thumb lift over the handle.
  put(turned([[.05, .146], [.051, .151], [.044, .158], [.034, .172], [.016, .181], [.006, .184], [.005, .19], [.009, .196], [.006, .203], [0, .205]]), decor.gloss, PEWTER)
  put(strand([vec(.048, .152, 0), vec(.066, .16, 0), vec(.07, .185, 0), vec(.062, .2, 0)], t => .004 + .003 * t, compact ? 5 : 9, compact ? 4 : 6), decor.gloss, PEWTER)
}

/** Sample the uncentred arch from inside to outside (u) and right to left (v). */
export function archCloth(u, v) {
  const y = 0, r = .7, half = .095, z = 0, swags = 5
  const s = v * swags, k = s - Math.floor(s)
  // Gathered at a tie, full between two.
  const full = Math.sin(Math.PI * k) ** .7
  const wide = half * (.34 + .66 * full), across = 2 * u - 1
  const a = Math.PI * v
  // Hanging cloth falls: between its ties it bellies a little toward the arch's middle.
  const at = r + across * wide - .018 * full
  const fold = .011 * Math.sin(5 * Math.PI * u + .6 * Math.sin(2 * Math.PI * k)) * (.45 + .55 * full)
  return vec(at * Math.cos(a), y + at * Math.sin(a), z + fold + .02 * full * (1 - across * across))
}

/** Pleated end. The middle of its cut stops at drop, the tips extend another 35 mm. */
function tailCloth(top, half, drop) {
  return (u, v) => {
    const across = 2 * u - 1, open = .55 + .45 * Math.min(1, 3 * v)
    return vec(top.x + half * across * open + .006 * Math.sin(5 * v),
      top.y - (drop * v + .035 * Math.abs(across) * v * v),
      top.z + .012 * Math.sin(3 * Math.PI * u + .8) * open)
  }
}

/** Mount cloth and hops in the host's batch. No centring, material changes or private random stream. */
export function oktoberfestParts(decor, { detail = decor.compact ? 'low' : 'high' } = {}) {
  if (!['low', 'high'].includes(detail)) throw RangeError('Check Oktoberfest detail')
  const coarse = detail === 'low'
  const vine = hops(decor, coarse)
  const positive = n => Number.isFinite(n) && n > 0
  const conesOK = n => Number.isInteger(n) && n >= 1 && n <= 32
  function checkFrame(frame) {
    if (frame !== undefined && (!frame?.isMatrix4 || !frame.elements.every(Number.isFinite) || !frame.determinant())) {
      throw RangeError('Check the mounting frame')
    }
  }
  return {
    stem(points, frame) {
      checkFrame(frame)
      const path = supportsFor(points)
      // Keep the 3 mm radius even on a scaled tower.
      if (frame) for (const p of path) p.applyMatrix4(frame)
      decor.place(strand(path, () => .003, path.length * (coarse ? 1 : 2), coarse ? 3 : 5), decor.foliage, 0x4d7a2c)
    },
    leafAt(at, yaw, roll, length, frame) {
      checkFrame(frame)
      if (!Number.isFinite(yaw) || !Number.isFinite(roll) || !positive(length)) throw RangeError('Check hop leaf')
      vine.leafAt(pointAt(at), yaw, roll, length, frame)
    },
    cluster(at, yaw, count, length, frame) {
      checkFrame(frame)
      if (!Number.isFinite(yaw) || !conesOK(count) || !positive(length)) throw RangeError('Check hop cluster')
      vine.cluster(pointAt(at), yaw, count, length, frame)
    },
    garland(points, yaw = 0, options = {}) {
      const { leaf, every, clusters, cones, cone } = { ...defaults, ...options }
      if (!Number.isFinite(yaw) || !positive(leaf) || !positive(cone) || !conesOK(cones) ||
          !Number.isFinite(every) || every < .005 ||
          (clusters !== undefined && (!Array.isArray(clusters) ||
            !Array.from(clusters).every(t => Number.isFinite(t) && t >= 0 && t <= 1)))) throw RangeError('Check hop garland')
      vine.garland(supportsFor(points), yaw, { leaf, every, clusters, cones, cone })
    },
    arch(at) {
      const centre = pointAt(at)
      const surface = (u, v) => archCloth(u, v).add(centre)
      drapery(decor, surface, 3, 25, vec(0, 0, 1), !coarse)
      return surface
    },
    tail(at, { half = .056, drop = .23 } = {}) {
      if (!positive(half) || !positive(drop)) throw RangeError('Check tail dimensions')
      drapery(decor, tailCloth(pointAt(at), half, drop), 2, 4, vec(0, 0, 1), !coarse)
    },
    dispose: vine.dispose,
  }
}

const colours = { original: BLUE, wine: 0x962940, gold: 0xc28b2e, pine: 0x25654a }
class Festival extends DecorBatch {
  cloth = surface('Woven cloth', .82, 0, { side: THREE.DoubleSide })
  foliage = surface('Leaves and biscuit', .83, 0, { side: THREE.DoubleSide })
  ceramic = surface('Glaze', .32, 0, { side: THREE.DoubleSide })
  gloss = surface('Pewter', .29, .89, { side: THREE.DoubleSide })

  place(g, material, colour) {
    if (this.tint !== BLUE && [BLUE, 0x1f3f8f, 0x4a8fd0, 0xa6ba66, 0x98b259, 0xb2c278].includes(colour)) colour = this.tint
    super.place(g, material, colour)
  }
}

function valance(d, path) {
  const curve = new THREE.CatmullRomCurve3(path)
  const panels = Math.max(1, Math.round(curve.getLength() / .6))
  drapery(d, (u, v) => {
    const k = Math.abs(Math.sin(Math.PI * panels * v))
    const fold = .012 * Math.sin(3 * Math.PI * u + .5) * (.4 + .6 * k) + .015 * k * Math.sin(Math.PI * u)
    const tangent = curve.getTangentAt(v)
    const normal = vec(-tangent.z, 0, tangent.x).normalize()
    return curve.getPointAt(v).addScaledVector(normal, fold).add(vec(0, -.025 * k - u * (.07 + .075 * k ** .7), 0))
  }, 2, panels * 9, vec(0, 0, 1), !d.compact)
}

function banner(d) {
  drapery(d, (u, v) => {
    const across = 2 * u - 1
    return vec(.125 * across, -.8 * v - .07 * Math.abs(across) * v ** 3, .012 * Math.sin(2.5 * Math.PI * u + 2 * v) * (.4 + v))
  }, 3, 8, vec(0, 0, 1), !d.compact)
  d.place(new THREE.CylinderGeometry(.007, .007, .29, d.compact ? 6 : 8).rotateZ(Math.PI / 2).translate(0, .002, 0), d.foliage, 0x8a5a2e)
}

const pieces = {
  stein: d => stein(d, vec(0, 0, 0), 1, 0),
  arch: d => drapery(d, archCloth, 3, 25, vec(0, 0, 1), !d.compact),
  banner,
  bunting: valance,
  hops(d, path) {
    const vine = hops(d)
    vine.garland(path, 0, defaults)
    vine.dispose()
  }
}

export function oktoberfest({
  piece = 'stein', seed = 4791, colour = 'original', size = 1, detail = 'high', points,
} = {}) {
  const strand = piece === 'hops' || piece === 'bunting'
  if (!Object.hasOwn(pieces, piece) || !Object.hasOwn(colours, colour) ||
      !Number.isInteger(seed) || seed < 0 || seed > 65535 ||
      !Number.isFinite(size) || size < .5 || size > 2 ||
      !['low', 'high'].includes(detail) ||
      (points !== undefined && !strand)) throw RangeError('Check Oktoberfest piece, path, lettering and finish')
  const d = new Festival(seed, detail === 'low')
  if (piece === 'stein' && !d.compact) d.gloss = material('steel', { resolution: 128, polish: 'polished', side: THREE.DoubleSide, vertexColors: true })
  if (piece === 'hops' && !d.compact) d.foliage = leafMaterial(d.foliage.name, d.foliage.roughness)
  d.tint = colours[colour]
  const path = points === undefined ? [vec(-.6, 0, 0), vec(0, piece === 'hops' ? -.12 : 0, 0), vec(.6, 0, 0)]
    : supportsFor(points).map(p => p.divideScalar(size))
  pieces[piece](d, path)
  const { root } = d
  root.name = 'Oktoberfest-' + piece
  const holder = new THREE.Group()
  holder.name = piece === 'stein' ? 'Foot' : 'Support'
  if (strand) holder.position.copy(path[0])
  root.add(holder)
  for (const [material, parts] of d.parts) {
    if (material === d.gloss && material.map) {
      for (const g of parts) steelUV(g, g.type === 'LatheGeometry' ? 'turned' : 'loop', size)
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts), material)
    if (material === d.ceramic) applyGlaze(material, mesh.geometry, (y, r) => {
      if (y > .14) return [-Math.min(1, (y - .14) / .007)]
      return [r < .044 && r > .04 && y < .02 ? 1 : 0]
    })
    const pivot = material === d.gloss ? vec(.05, .146, 0) : holder.position
    mesh.geometry.translate(-pivot.x, -pivot.y, -pivot.z)
    mesh.position.subVectors(pivot, holder.position)
    mesh.name = material === d.gloss ? 'Lid' : material.name
    holder.add(mesh)
  }
  if (points === undefined) {
    const box = new THREE.Box3().setFromObject(root, true)
    const centre = box.getCenter(vec(0, 0, 0)).setY(box.min.y)
    if (piece === 'stein') centre.set(0, box.min.y, 0)
    holder.position.sub(centre)
  }
  root.scale.setScalar(size)
  root.updateMatrixWorld(true)
  return { root }
}
