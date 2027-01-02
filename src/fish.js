import * as THREE from 'three'
import { fishMapSteps, girth, kinds, painter, skinAt, uvOf } from './fish-skin.js'
import { drain, never } from './steps.js'
import { bends } from './swim.js'

// A river fish in one draw: a closed body, domed eyes and fins that are fans of rays. Its skin is painted in fish-skin.js.
// The nose is at +Z and the tail's tips at -Z, half a length from the middle.
const FLEX = { amplitude: .14, eel: .23, waves: 7, frequency: 5.5 }
const shapes = {}

function shapeOf(species, light) {
  const key = species + light
  if (shapes[key]) return shapes[key]
  const kind = kinds[species], position = [], uv = [], index = [], parts = [], rad = Math.PI/180
  const add = (x, y, z, part, a, b) => { position.push(x, y, z); uv.push(...uvOf(part, a, b)); parts.push([part, a, b]); return position.length/3 - 1 }
  const quad = (a, b, c, d) => index.push(a, b, c, b, d, c)

  // The body: rings that lie closer on the head. Both sides share one half of the picture.
  // Close by, the two halves part along the back and the belly, where the picture turns.
  const rings = light ? 17 : 56, half = light ? 6 : 15, count = light ? 2*half : 2*half + 2, nose = add(0, 0, .5, 'body', 0, .5), seams = []
  const strips = Array.from({ length: 2*half }, (_, j) => light ? [j, (j + 1) % count] : j < half ? [j, j + 1] : [j + 1, j + 2])
  for (let i = 0; i < rings; i++) {
    const t = (i + .35)/(rings - .65), s = kind.body*(light ? t : .55*t*t + .45*t), first = nose + 1 + i*count
    for (let j = 0; j < count; j++) {
      const turn = j <= half ? j/half : light ? 2 - j/half : (2*half + 1 - j)/half, [x, y, z] = skinAt(kind, s, turn)
      add(j > half ? -x : x, y, z, 'body', s/kind.body, turn)
    }
    if (!light) seams.push([first, first + count - 1], [first + half, first + half + 1])
    for (const [j, k] of strips) { const a = first + j, b = first + k; if (i) quad(a - count, b - count, a, b); else index.push(nose, b, a) }
  }
  const end = add(0, 0, .5 - kind.body - .004, 'body', 1, .5), last = nose + 1 + (rings - 1)*count
  for (const [j, k] of strips) index.push(end, last + j, last + k)

  /** A fan of rays. `root`, `way` and `long` give each ray's foot, direction and length from front to rear. */
  const fan = (part, columns, rows, root, way, long, bow = 0) => {
    const first = position.length/3
    for (let i = 0; i <= columns; i++) {
      const t = i/columns, o = root(t), d = way(t), l = long(t, i), side = bow*Math.sin(Math.PI*t)
      for (let j = 0; j <= rows; j++) { const r = j/rows, c = side*Math.sin(Math.PI*r*.9); add(o[0] + d[0]*l*r + c, o[1] + d[1]*l*r, o[2] + d[2]*l*r, part, t, r) }
      if (i) for (let j = 0; j < rows; j++) { const a = first + (i - 1)*(rows + 1) + j, b = a + rows + 1; quad(a, b, a + 1, b + 1) }
    }
  }
  const along = (list, t) => { const x = t*(list.length - 1), i = Math.min(list.length - 2, Math.floor(x)), k = x - i; return list[i] + (list[i + 1] - list[i])*k }
  for (const [part, up] of [['dorsal', 1], ['second', 1], ['fat', 1], ['anal', -1]]) {
    const f = kind[part]
    if (!f) continue
    const columns = light ? (f.to - f.from > .4 ? 7 : part === 'fat' ? 2 : 5) : f.spiny ? 2*(f.rays - 1) : part === 'fat' ? 8 : Math.min(36, 2*f.rays)
    fan(part, columns, light ? 1 : 3, t => { const s = f.from + (f.to - f.from)*t, g = girth(kind, s); return [0, up > 0 ? g[0]*.94 : g[1]*.94, .5 - s] },
      t => { const a = (f.lean[0] + (f.lean[1] - f.lean[0])*t)*rad; return [0, up*Math.cos(a), -Math.sin(a)] }, (t, i) => (along(f.long, t) + .006)*(f.spiny && i % 2 && !light ? .84 : 1), .0025)
  }
  {
    const f = kind.tail, s = kind.body - .012, [top, bottom] = girth(kind, s), turn = t => (f.fan - 2*f.fan*t)*rad, columns = light ? 6 : 2*f.rays - 2
    // The longest lobe ends at the fish's own length.
    const room = 1 - s, most = Math.max(...Array.from({ length: columns + 1 }, (_, i) => along(f.long, i/columns)*Math.cos(turn(i/columns))))
    fan('tail', columns, light ? 1 : 4, t => [0, (bottom + (top - bottom)*(1 - t))*.96, .5 - s], t => [0, Math.sin(turn(t)), -Math.cos(turn(t))], t => along(f.long, t)*room/most, .003)
  }
  for (const side of [1, -1]) {
    const fins = []
    if (kind.pectoral) { const { at, height, long } = kind.pectoral; fins.push(['pectoral', at, height, long, .012, t => [.42*side, .22 - .95*t, -.9 + .25*t], t => .62 + .38*Math.sin(Math.PI*Math.min(1, .28 + .72*t))]) }
    if (kind.pelvic) { const { at, long } = kind.pelvic; fins.push(['pelvic', at, girth(kind, at)[1]*.93, long, .016, t => [(.42 - .25*t)*side, -1 + .72*t, -.42 - .5*t], t => .72 + .28*Math.sin(Math.PI*Math.min(1, .3 + .8*t)) - .3*t]) }
    for (const [part, at, height, long, base, way, share] of fins) {
      // The place on the side at that height.
      let low = .02, high = .98
      for (let i = 0; i < 24; i++) { const m = (low + high)/2; if (skinAt(kind, at, m)[1] > height) low = m; else high = m }
      const foot = t => { const p = skinAt(kind, at + base*(part === 'pelvic' ? t : .25*t), low); return [side*p[0]*.95, p[1] - (part === 'pelvic' ? 0 : base*t), p[2]] }
      fan(part, light ? 3 : kind[part].rays - 1, light ? 1 : 4, foot, t => { const d = way(t), l = Math.hypot(...d); return d.map(x => x/l) }, t => long*share(t), side*.006)
    }
    // The eye: a low dome on the skin.
    const [s, y, r] = kind.eye, sides = light ? 6 : 16, rows = light ? 1 : 4
    let low = .02, high = .6
    for (let i = 0; i < 24; i++) { const m = (low + high)/2; if (skinAt(kind, s, m)[1] > y) low = m; else high = m }
    const V = (q, t) => new THREE.Vector3(...skinAt(kind, q, t)), p = V(s, low), e1 = V(s - .006, low).sub(V(s + .006, low)).normalize(), e2 = V(s, low - .03).sub(V(s, low + .03)).normalize(), n = e2.clone().cross(e1).normalize()
    if (n.x < 0) n.negate()
    const put = (a, b, out) => { const q = p.clone().addScaledVector(e1, r*a).addScaledVector(e2, r*b).addScaledVector(n, out); const k = light ? .31 : .5; return add(side*q.x, q.y, q.z, 'eye', .5 - a*k, .5 + b*k) }
    const middle = put(0, 0, r*(light ? .2 : .34))
    for (let j = 1; j <= rows; j++) for (let i = 0; i < sides; i++) {
      const a = i/sides*2*Math.PI, q = j/rows, k = put(q*Math.cos(a), q*Math.sin(a), r*(light ? .05 : .42*Math.sqrt(1 - q*q*.96) - .09)), on = i + 1 < sides ? k + 1 : k + 1 - sides, tri = (...m) => index.push(...(side > 0 ? m : m.reverse()))
      if (j === 1) tri(middle, on, k); else { tri(k - sides, on - sides, k); tri(on - sides, on, k) }
    }
  }
  return shapes[key] = { position, uv, index, parts, seams }
}

/** Which way the picture runs at each corner, as glTF wants it for a relief: along U, with the sign of the way up. */
function tangents(g) {
  const { position: p, normal: n, uv } = g.attributes, index = g.index.array, u = new Float64Array(3*p.count), v = new Float64Array(3*p.count), out = new Float32Array(4*p.count)
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.subarray(t, t + 3), x1 = uv.getX(b) - uv.getX(a), y1 = uv.getY(b) - uv.getY(a), x2 = uv.getX(c) - uv.getX(a), y2 = uv.getY(c) - uv.getY(a), area = x1*y2 - x2*y1
    if (Math.abs(area) < 1e-12) continue
    for (let k = 0; k < 3; k++) {
      const e1 = p.array[3*b + k] - p.array[3*a + k], e2 = p.array[3*c + k] - p.array[3*a + k], du = (e1*y2 - e2*y1)*Math.sign(area), dv = (e2*x1 - e1*x2)*Math.sign(area)
      for (const i of [a, b, c]) { u[3*i + k] += du; v[3*i + k] += dv }
    }
  }
  const N = new THREE.Vector3(), T = new THREE.Vector3(), up = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    N.fromBufferAttribute(n, i); T.fromArray(u, 3*i); T.addScaledVector(N, -N.dot(T))
    if (T.lengthSq() < 1e-20) T.set(0, 0, -1).addScaledVector(N, N.z).lengthSq() < 1e-6 && T.set(1, 0, 0)
    T.normalize(); T.toArray(out, 4*i); out[4*i + 3] = up.copy(N).cross(T).dot(new THREE.Vector3().fromArray(v, 3*i)) < 0 ? 1 : -1
  }
  return new THREE.BufferAttribute(out, 4)
}

function surface(species, light) {
  const shape = shapeOf(species, light), g = new THREE.BufferGeometry(), paint = painter(species), out = [0, 0, 0, 0]
  g.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3))
  // A school wears its colours in the corners. Close by, the skin is a picture.
  let lum = 0, n = 0
  const colours = shape.parts.flatMap(([part, a, b]) => {
    paint(part, a, b, out)
    // A corner far from the next one wears the mean of the skin around it, so that one spot never fills a side.
    if (light && part === 'body' && a > .3) {
      const sum = [0, 0, 0]
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { paint(part, Math.min(1, a + i*.011), Math.min(1, Math.max(0, b + j*.03)), out); for (let k = 0; k < 3; k++) sum[k] += out[k]/25 }
      out.splice(0, 3, ...sum)
    }
    if (part === 'body') { lum += out[0]*.2126 + out[1]*.7152 + out[2]*.0722; n++ }
    return light ? out.slice(0, 3).map(x => Math.min(1, x)) : []
  })
  if (light) g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  else g.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2))
  g.setIndex(shape.index)
  g.computeVertexNormals()
  for (const [a, b] of shape.seams) { const n = g.attributes.normal, y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(y, z); n.setXYZ(a, 0, y/l, z/l); n.setXYZ(b, 0, y/l, z/l) }
  if (!light) g.setAttribute('tangent', tangents(g))
  g.computeBoundingBox()
  g.computeBoundingSphere()
  g.userData = { species, lum: lum/n }
  return g
}

/** One fish. Its skin takes a moment to paint the first time for each kind at full detail. */
export function fish(options) { return drain(fishSteps(options)) }

/** The same fish for a host that spreads the work over several frames. It yields wherever `spent()` is true, see steps.js. */
export function* fishSteps({ species = 'perch', pose = 'swim', detail = 'full' } = {}, spent = never) {
  if (
    !Object.hasOwn(kinds, species) ||
    !['swim', 'flap', 'hang'].includes(pose) ||
    !['light', 'full'].includes(detail)
  )
    throw Error('Unknown fish option')
  const length = kinds[species].metres, light = detail === 'light', maps = light ? { vertexColors: true } : yield* fishMapSteps(species, spent), g = surface(species, light)
  g.scale(length, length, length)
  const held = pose !== 'swim'
  bends(g, length, species === 'eel' ? FLEX.eel : FLEX.amplitude, FLEX.waves)
  const root = new THREE.Group()
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ roughness: .3, metalness: kinds[species].shine, side: THREE.DoubleSide, ...maps }),
  )
  mesh.name = 'RiverFish'
  root.add(mesh)
  if (held) mesh.rotation.set(-Math.PI / 2, 1.15, 0, 'YXZ')
  else mesh.rotation.y = Math.PI / 2
  root.updateMatrixWorld(true)
  root.position.y = -new THREE.Box3().setFromObject(root, true).min.y
  root.updateMatrixWorld(true)
  const grip = new THREE.Vector3(0, 0, length * 0.5).applyQuaternion(mesh.quaternion).add(root.position)
  root.userData.mouth = grip.toArray()
  const strength = pose === 'flap' ? 1.35 : 1
  function bend(phase, amount = 1) {
    if (!Number.isFinite(phase) || !(amount >= 0 && amount <= 1) || !Number.isFinite(amount))
      throw Error('Invalid phase or strength')
    mesh.morphTargetInfluences[0] = Math.cos(phase) * strength * amount
    mesh.morphTargetInfluences[1] = Math.sin(phase) * strength * amount
  }
  if (pose !== 'hang') {
    const duration = pose === 'swim' ? (Math.PI * 2) / FLEX.frequency : 0.46
    const times = Array.from({ length: 25 }, (_, i) => (duration * i) / 24)
    const weights = times.flatMap((t, i) => {
      bend((i * Math.PI) / 12)
      return [...mesh.morphTargetInfluences]
    })
    bend(0, 0)
    const track = new THREE.NumberKeyframeTrack('RiverFish.morphTargetInfluences', times, weights)
    root.animations = [new THREE.AnimationClip(held ? 'Flap' : 'Swim', duration, [track])]
  }
  return { root, mesh, grip, bend }
}
