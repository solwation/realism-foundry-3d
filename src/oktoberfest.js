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

// One half of the blade, from the notch at the stalk round to the tip: a low lobe at the base, a broad side lobe, a
// narrow cut and the long middle lobe. The far level draws just these points.
const LEAF = [[0, .08], [.1, -.1], [.28, -.13], [.4, -.03], [.52, .145], [.655, .33],
  [.78, .5], [.5, .53], [.24, .37], [.27, .595], [.285, .78], [.155, .95], [0, 1.08]]
// Teeth on each of those stretches, and the vein that its side veins leave: the stalk, or halfway out in a lobe.
const TEETH = [0, 1, 2, 2, 2, 2, 2, 1, 2, 2, 2, 1]
const VEINS = [[.4, .3], [0, .58]], LOBE = [0, 0, 0, 0, 1, 1, 1, 0, 0, 2, 2, 2]

/** A toothed blade hanging down −Y and facing +Z. One set of shared points per side. */
export function hopLeaf(compact) {
  const pos = [], normals = [], index = [], tones = [], n = vec(0, 0, 0)
  function vertex(x, y, tone, lift = 0) {
    const z = .3*x*x - .19*y*y + .052*Math.sin(Math.PI*y) + lift
    pos.push(x, -y, z)
    n.set(-.6*x, -.38*y + .052*Math.PI*Math.cos(Math.PI*y), 1).normalize()
    normals.push(n.x, n.y, n.z)
    tones.push((.78 + .2*y)*tone)
    return tones.length - 1
  }
  const hub = vertex(0, .1, 1.3)
  for (const sign of [-1, 1]) {
    const face = (a, b, c) => sign > 0 ? index.push(a, c, b) : index.push(a, b, c)
    const veins = compact ? [] : VEINS.map(([x, y]) => vertex(x*sign, y, 1.22, -.012))
    let last = vertex(...LEAF[0], 1), root = hub
    function edge(x, y, tone, from) {
      const current = vertex(x*sign, y, tone)
      if (from !== root) { if (from !== hub && root !== hub) { face(root, last, hub); root = hub } face(root, last, from); root = from }
      face(root, last, current)
      last = current
    }
    for (let i = 1; i < LEAF.length; i++) {
      const [x, y] = LEAF[i], [a, b] = LEAF[i-1], teeth = compact ? 0 : TEETH[i-1], from = compact ? hub : LOBE[i-1] ? veins[LOBE[i-1] - 1] : hub
      // Each tooth leans towards the tip of its lobe: a long side out and a short one back.
      const dx = x - a, dy = y - b, long = Math.hypot(dx, dy), out = [dy/long, -dx/long], inward = i === 7 || i === 8 // on the way back from a tip
      for (let k = 0; k < teeth; k++) {
        const s = (k + (inward ? .28 : .72))/teeth, h = Math.min(.03, .2*long/teeth)
        edge(a + dx*s + out[0]*h, b + dy*s + out[1]*h, 1.16, from)
        if (k < teeth - 1) edge(a + dx*(k + 1)/teeth - out[0]*.25*h, b + dy*(k + 1)/teeth - out[1]*.25*h, .84, from)
      }
      edge(x, y, i === 6 || i === 12 ? 1.2 : .9, from)
    }
  }
  const g = new THREE.BufferGeometry().setIndex(index)
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return leafSkin(g, tones, compact ? 0 : .0016)
}

/** A pendant cone of blunt scales, each round across and over the join beneath. */
export function hopCone(compact) {
  const rings = compact ? 4 : 7, around = compact ? 5 : 6
  const radius = t => .27*Math.sin(Math.PI*(.2 + .76*t))**.7
  const pos = [], normals = [], index = [], tones = [], n = vec(0, 0, 0)
  for (let k = 0; k < rings; k++) {
    const t = k/rings, r = radius(t), wide = (compact ? 1.5 : 1.3)*Math.PI/around, side = compact ? .85 : .5
    for (let j = 0; j < around; j++) {
      const a = (j + .5*(k%2))*2*Math.PI/around + .09*Math.sin(j + 3*k)
      const scale = 1 + .07*Math.cos(j*2.7 + k)
      function on(angle, out, drop, tone) {
        const b = a + angle*wide, round = a + angle*wide*1.3
        pos.push(out*Math.sin(b), -t - drop/rings, out*Math.cos(b))
        n.set(Math.sin(round), .5 - .6*t - .62*drop, Math.cos(round)).normalize()
        normals.push(n.x, n.y, n.z)
        tones.push(tone*scale)
        return tones.length - 1
      }
      const top = on(0, .76*r, -.12, .36), left = on(-1, r+.004, side, .6), right = on(1, r+.004, side, .6)
      const belly = on(0, r+.06, .6, .88), tip = on(0, r+.066, compact ? 1.15 : 1.42, 1.3)
      index.push(top, left, belly, top, belly, right)
      if (compact) index.push(left, tip, belly, belly, tip, right)
      else {
        const l = on(-.7, r+.046, 1.16, 1.16), h = on(.7, r+.046, 1.16, 1.16)
        index.push(left, l, belly, l, tip, belly, belly, tip, h, belly, h, right)
      }
    }
  }
  const bracts = new THREE.BufferGeometry().setIndex(index)
  bracts.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  bracts.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  bracts.userData.tones = tones
  const core = new THREE.SphereGeometry(.5, compact ? 4 : 6, compact ? 2 : 4).scale(.5, 1, .5).translate(0, -.5, 0)
  return { bracts, core }
}

/** What the hops are built from, once per season; `coarse` where they are only seen from across the room. */
function hops(decor, coarse = decor.compact) {
  const leaf = hopLeaf(coarse), cone = hopCone(coarse)
  const greens = [0x2f6a26, 0x47812f, 0x3a7529, 0x5b9138], pale = [0xa9bd52, 0x95b143, 0xb6c265]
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

// The lid turns about this line, across the handle.
const HINGE = vec(.0555, .1465, 0)
const smooth = t => { t = Math.min(1, t); return t*t*(3 - 2*t) }

/** A flat bar with rounded edges along a path in the XY plane. `half(t)` gives half its width across Z and half its
 * thickness. Both ends are closed. */
function bar(path, half, steps, sides) {
  const curve = new THREE.CatmullRomCurve3(path), pos = [], normals = [], index = []
  const soft = v => Math.sign(v)*Math.sqrt(Math.abs(v))
  for (let k = 0; k <= steps; k++) {
    const t = k/steps, p = curve.getPoint(t), along = curve.getTangent(t), [wide, thick] = half(t)
    const out = vec(along.y, -along.x, 0)
    for (let i = 0; i <= sides; i++) {
      const a = 2*Math.PI*(i + .5)/sides, c = soft(Math.cos(a)), s = soft(Math.sin(a))
      const q = p.clone().addScaledVector(out, thick*s).add(vec(0, 0, wide*c))
      const n = out.clone().multiplyScalar(s**3/thick).add(vec(0, 0, c**3/wide)).normalize()
      pos.push(q.x, q.y, q.z)
      normals.push(n.x, n.y, n.z)
    }
  }
  const row = sides + 1
  for (let k = 0; k < steps; k++) for (let i = 0; i < sides; i++) {
    const a = k*row + i, b = a + row
    index.push(a, a + 1, b, a + 1, b + 1, b)
  }
  for (let i = 1; i < sides - 1; i++) {
    const end = steps*row
    index.push(0, i + 1, i, end, end + i, end + i + 1)
  }
  const g = new THREE.BufferGeometry().setIndex(index)
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return g
}

/** #4791: a stoneware stein at `at` (its foot), its handle turned `yaw` from the right: salt-glazed grey, cobalt rings
 * and a painted band of lozenges, under a domed pewter lid. */
function stein(decor, at, scale, yaw) {
  const { compact } = decor, sides = compact ? 18 : 40
  const frame = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(vec(0, 1, 0), yaw), vec(scale, scale, scale))
  const put = (g, mat, color) => decor.place(g.applyMatrix4(frame), mat, color)
  const turned = (profile, count = sides) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), count)
  const GREY = 0xb3aea2, COBALT = decor.tint === BLUE ? 0x1f3f8f : decor.tint, PEWTER = decor.gloss.map ? 0xffffff : 0xa9aeb4
  // The cobalt collects in the grooves turned into the same wall. No sleeves of
  // colour floating over the stoneware, even where it narrows toward the mouth.
  function wall(profile) {
    const g = turned(profile), colors = [], c = new THREE.Color()
    for (let i = 0; i <= sides; i++) for (const [, y, blue] of profile) {
      c.set(blue ? COBALT : GREY).multiplyScalar(1 + .045*Math.sin(y*691 + i*2*Math.PI*7/sides))
      colors.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    put(g, decor.ceramic, null)
  }
  wall([[0, 0], [.05, 0], [.053, .006], [.048, .02], ...compact ? [[.0482, .039]] : [
    [.049, .022], [.049, .024, true], [.048, .026], [.0475, .038], [.0488, .04],
  ], [.048, .042, true], [.0475, .047]])
  // Alternate diagonals of the four courses to make two rows of diamonds.
  // Sink each blue centre into the clay and soften the arris in the glaze.
  const relief = (x, row) => {
    const a = 2*Math.PI*x/sides, y = .047 + row*.014
    const centre = row % 2 && x % 2
    const r = .0475 - .0003*row - (centre ? .00065 : 0)
    return [r*Math.sin(a), y, r*Math.cos(a)]
  }
  const pos = [], normals = [], colors = [], index = [], seen = new Map(), c = new THREE.Color()
  function corner(x, row, blue) {
    const id = (x%sides)*10 + 2*row + Number(blue)
    if (!seen.has(id)) {
      const [px, y, pz] = relief(x, row), n = vec(px, .001, pz).normalize()
      seen.set(id, pos.length/3)
      pos.push(px, y, pz)
      normals.push(n.x, n.y, n.z)
      c.set(blue ? COBALT : GREY).multiplyScalar(blue && row%2 && x%2 ? .56 : 1)
      colors.push(c.r, c.g, c.b)
    }
    return seen.get(id)
  }
  for (let x = 0; x < sides; x++) for (let row = 0; row < 4; row++) {
    // One corner is a blue centre, the opposite corner is plain clay.
    const u = x + 1 - x%2, v = row + 1 - row%2, dx = u === x ? 1 : -1, dy = v === row ? 1 : -1
    for (const blue of [true, false]) {
      const i = corner(u + dx, v, blue), j = corner(u, v + dy, blue)
      index.push(blue ? corner(u, v, true) : corner(u + dx, v + dy, false), ...((dx*dy > 0) === blue ? [i, j] : [j, i]))
    }
  }
  const band = new THREE.BufferGeometry().setIndex(index)
  for (const [name, values] of Object.entries({ position: pos, normal: normals, color: colors })) band.setAttribute(name, new THREE.Float32BufferAttribute(values, 3))
  put(band, decor.ceramic, null)
  wall([[.0463, .103], [.0475, .108, true], ...compact ? [[.046, .111]] : [
    [.048, .11], [.046, .112], [.0455, .122], [.047, .124], [.046, .126, true], [.046, .128],
  ], [.045, .135], [.047, .145], [.042, .147], [.043, .014], [0, .014]])
  const grip = [[.044, .122], [.078, .126], [.09, .1], [.087, .062], [.066, .036], [.045, .034]].map(([x, y]) => vec(x, y, 0))
  const thick = t => .0075 + .002 * Math.sin(Math.PI * t)
  put(strand(grip, thick, compact ? 7 : 24, compact ? 5 : 14), decor.ceramic, GREY)

  // A pewter strap round the handle stays still. Three of the hinge's five rings belong to it, the other two to the lid.
  const fixed = g => { g.userData.part = 'Strap'; put(g, decor.gloss, PEWTER) }
  const held = .1, clay = new THREE.CatmullRomCurve3(grip), middle = clay.getPointAt(held), lean = clay.getTangentAt(held), wide = thick(held)
  fixed(turned(compact ? [[wide - .001, -.0045], [wide + .0016, -.0045], [wide + .0016, .0045], [wide - .001, .0045]] : [
    [wide - .001, -.005], [wide + .0009, -.005], [wide + .0016, -.0042], [wide + .0016, .0042], [wide + .0009, .005], [wide - .001, .005],
  ], compact ? 6 : 28).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), lean)).translate(middle.x, middle.y, 0))
  fixed(bar([vec(middle.x + .001, middle.y + wide, 0), vec(.0605, .1385, 0), vec(HINGE.x + .0012, HINGE.y - .0036, 0)], t => [.0062 + .0028*smooth(t), .0016], compact ? 2 : 8, compact ? 4 : 12))
  const ring = (i, r, h = .0017) => turned(compact ? [[0, -h], [r, -h], [r, h], [0, h]] : [
    [0, -h], [r - .0005, -h], [r, .0005 - h], [r, h - .0005], [r - .0005, h], [0, h],
  ], compact ? 6 : 16).rotateX(Math.PI/2).translate(HINGE.x, HINGE.y, .0036*(i - 2))
  // Far off the rings read as one barrel.
  if (compact) fixed(ring(2, .0038, .0089))
  else for (const i of [0, 2, 4]) fixed(ring(i, .0038))
  for (const i of [1, 3]) {
    if (!compact) put(ring(i, .0034), decor.gloss, PEWTER)
    put(bar([vec(HINGE.x, HINGE.y + .002, .0036*(i - 2)), vec(HINGE.x - .0008, HINGE.y + .0068, .0036*(i - 2))], () => [.0017, .0022], 1, compact ? 4 : 8), decor.gloss, PEWTER)
  }
  // The pin is riveted over at both ends.
  if (!compact) for (const side of [-1, 1]) fixed(new THREE.SphereGeometry(.0021, 12, 6).scale(1, 1, .6).translate(HINGE.x, HINGE.y, side*.0089))
  put(turned([[.05, .146], [.051, .151], ...compact ? [] : [
    [.05, .153], [.044, .155], [.043, .157], [.044, .158],
  ], [.034, .168], [.017, .18], ...compact ? [] : [
    [.016, .182], [.016, .184], [.013, .185], [.008, .186],
  ], [.005, .189], ...compact ? [] : [
    [.005, .191], [.007, .192], [.0086, .194],
  ], [.009, .196], ...compact ? [] : [[.0087, .199], [.0076, .201]], [.006, .203], [0, .205]], compact ? 17 : 40), decor.gloss, PEWTER)
  // One arm runs from the rim over the rings and up to the thumb.
  const lift = [[.039, .1562], [.0465, .1542], [.0535, .154], [.0588, .157], [.0655, .1655], [.0685, .177], [.0675, .1875], [.063, .196]].map(([x, y]) => vec(x, y, 0))
  put(bar(lift, t => [.0068 - .0032*smooth(1.5*t), .0017 + .0007*t], compact ? 5 : 18, compact ? 4 : 10), decor.gloss, PEWTER)
  // The thumb presses a rounded pad rather than the open end of a tube.
  put(new THREE.SphereGeometry(.007, compact ? 5 : 16, compact ? 3 : 10).scale(.96, 1, 1.45).translate(.062, .197, 0), decor.gloss, PEWTER)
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
    vine.garland(path, 0, { ...defaults, cone: .061, cones: d.compact ? 3 : 4 })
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
  // The strap is pewter like the lid, but stays on the handle.
  const groups = [...d.parts].flatMap(([material, parts]) => piece !== 'stein' || material !== d.gloss ? [[material, parts, material.name]]
    : ['Lid', 'Strap'].map(name => [material, parts.filter(g => (g.userData.part ?? 'Lid') === name), name]))
  for (const [material, parts, name] of groups) {
    if (material === d.gloss && material.map) {
      for (const g of parts) steelUV(g, g.type === 'LatheGeometry' ? 'turned' : 'loop', size)
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts), material)
    if (material === d.ceramic) applyGlaze(material, mesh.geometry, (y, r) => {
      if (y > .14) return [-Math.min(1, (y - .14) / .007)]
      return [r < .044 && r > .04 && y < .02 ? 1 : 0]
    })
    const pivot = name === 'Lid' ? HINGE : holder.position
    mesh.geometry.translate(-pivot.x, -pivot.y, -pivot.z)
    mesh.position.subVectors(pivot, holder.position)
    mesh.name = name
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
