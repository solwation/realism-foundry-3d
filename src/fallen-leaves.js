import { BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, Frustum, Group, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, ShapeUtils, Sphere, SRGBColorSpace, Vector2, Vector3 } from 'three'
import { leafLight } from './leaf-light.js'
import { noise, random } from './noise.js'
import { halves, outline } from './tree-paint.js'

// Leaves that have fallen from the trees and lie on the ground. Metres, +Y up.
const { abs, ceil, cos, exp, floor, hypot, max, min, PI, round, sin, sqrt } = Math
const clamp = x => min(1, max(0, x)), lerp = (a, b, t) => a + (b - a)*t, smooth = (a, b, x) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }

/** `long` is the blade in metres and `stalk` its share of that. `fresh` is what has just come down, and `old` what has lain. */
export const leafKinds = {
  maple: { long: .115, stalk: .8, curl: 1, fresh: [0xe2a52c, 0xd9802a, 0xb8472a, 0xd8b43c], old: [0x8a5a34, 0x6f4a30] },
  linden: { long: .085, stalk: .45, curl: .8, fresh: [0xdcbb45, 0xcfae3e, 0xb9a548], old: [0x93703f, 0x735436] },
  oak: { long: .105, stalk: .07, curl: 1.25, fresh: [0xb07a3a, 0xa0692f, 0xb58d48], old: [0x80552f, 0x67452b] },
  birch: { long: .05, stalk: .35, curl: .6, fresh: [0xe3bd3e, 0xd6ab33, 0xc7ad4a], old: [0x9a7338, 0x7a5832] },
  willow: { long: .095, stalk: .07, curl: 1.2, fresh: [0xcdb950, 0xb9ac54, 0xd8bd48], old: [0x86734a, 0x6b5a3c] },
  cherry: { long: .085, stalk: .25, curl: 1, fresh: [0xd5742f, 0xbd4a2c, 0xdb9a38], old: [0x86502f, 0x643e2b] }
}
export const leafMixtures = { mixed: { maple: .3, linden: .25, birch: .3, oak: .15 } }
/** How closely a level follows the outline, in shares of the blade. The far one is a folded kite. */
const levels = { full: { near: .014, spine: 5, stalk: 2 }, light: { near: .075, spine: 2, stalk: 1 }, far: { spine: 0, stalk: 0 } }
const kinds = Object.keys(leafKinds), variants = 3, cell = 128, across = 4

/** The points of a line that matter at this tolerance. */
function thinned(line, near) {
  const [a, b] = [line[0], line.at(-1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1e-9
  let far = near, at = 0
  for (let i = 1; i < line.length - 1; i++) { const d = abs((b[0] - a[0])*(line[i][1] - a[1]) - (b[1] - a[1])*(line[i][0] - a[0]))/l; if (d > far) { far = d; at = i } }
  return at ? [...thinned(line.slice(0, at + 1), near).slice(0, -1), ...thinned(line.slice(at), near)] : [a, b]
}

/** A dry leaf of one metre on the ground, with its stalk towards −X, as a geometry. Its halves fold up or down and its tip curls. `variant` is 0, 1 or 2. */
export function leafShape(kind, variant, detail) {
  const level = levels[detail], { curl, stalk } = leafKinds[kind], next = random(kinds.indexOf(kind)*31 + variant*7 + 5)
  const way = [1, -1, 1][variant], fold = way*curl*(.17 + .17*next())*[1, .8, .35][variant], roll = way*curl*(.08 + .14*next()), twist = .3*curl*(next() - .5)
  const P = [], U = [], I = [], at = kinds.indexOf(kind), u0 = at % across/across, v0 = floor(at/across)/2
  const put = (x, z, ripple = 1) => {
    const w = abs(z), y = fold*w*(1 + .5*x) + roll*(2*x - .9)**2*.5 + twist*z*(x - .4)*2 + .05*curl*ripple*noise(x*5 + variant*9, z*6, at + 3)
    P.push(x, y, z); U.push(u0 + (.03 + .94*clamp(x*.9 + .09))/across, v0 + (.03 + .94*clamp(.5 + z*.9))/2)
    return P.length/3 - 1
  }
  const both = outline(kind, false), half = both.slice(0, (both.length + 1)/2)
  for (const s of [-1, 1]) {
    const edge = level.near ? thinned([[0, 0], ...half.slice(1, -1), [1, 0]], level.near) : [[0, 0], half.reduce((m, p) => p[1] > m[1] ? p : m), [1, 0]]
    // A maple's lobes give the kite too much. It covers what the whole leaf does.
    if (!level.near) { const area = half.reduce((a, p, i) => i ? a + (half[i - 1][0]*p[1] - p[0]*half[i - 1][1])/2 : 0, 0); edge[1] = [edge[1][0], 2*abs(area)] }
    const line = [...edge.slice(0, -1), ...Array.from({ length: level.spine + 1 }, (_, i) => [1 - i/(level.spine + 1), 0])], own = line.map(([x, y]) => put(x, s*y))
    for (const t of ShapeUtils.triangulateShape(line.map(p => new Vector2(...p)), [])) {
      const [a, b, c] = t, up = (line[b][0] - line[a][0])*(line[c][1] - line[a][1]) - (line[b][1] - line[a][1])*(line[c][0] - line[a][0]) < 0
      I.push(...(up === s > 0 ? [a, b, c] : [a, c, b]).map(i => own[i]))
    }
  }
  const blade = P.length/3
  if (level.stalk) {
    // It bends down to the ground and off to one side.
    const side = .5*(next() - .5), n = level.stalk + 1, y0 = P[1], path = Array.from({ length: n + 1 }, (_, k) => { const t = k/n; return [.02 - stalk*t, y0*(1 - t)**2, side*stalk*t*t, .013*(1 - .35*t) + (k === n ? .008 : 0)] })
    for (const [x, y, z, w] of path) for (const q of detail === 'full' ? [-1, 0, 1] : [-1, 1]) { P.push(x, y + (q ? 0 : w*1.2), z + q*w); U.push(u0 + .5/across/cell, v0 + .25) }
    const wide = detail === 'full' ? 3 : 2
    for (let k = 0; k < n; k++) for (let q = 0; q < wide - 1; q++) { const a = blade + k*wide + q, b = a + wide; I.push(a, a + 1, b, b, a + 1, b + 1) }
  }
  let low = Infinity
  for (let i = 1; i < P.length; i += 3) low = min(low, P[i])
  for (let i = 1; i < P.length; i += 3) P[i] -= low
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2))
  g.setIndex(new BufferAttribute(new Uint16Array(I), 1)); g.computeVertexNormals()
  return g
}

/** Veins, blotches and dry edges for all kinds, almost white. Each leaf gives its own colour. A texture for `leafShape`. */
export function leafPicture() {
  const wide = cell*across, tall = cell*2, out = new Uint8Array(wide*tall*4)
  kinds.forEach((kind, n) => {
    const { veins, edge } = halves[kind], ox = n % across*cell, oy = floor(n/across)*cell
    const rim = edge.map(p => hypot(...p))
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
      const u = ((i + .5)/cell - .03)/.94/.9 - .1, v = (((j + .5)/cell - .03)/.94 - .5)/.9, w = abs(v), o = 4*((oy + j)*wide + ox + i)
      let vein = smooth(.022, .006, w)*(u > -.05)
      if (veins) for (const [e, f] of veins) { const l = hypot(e, f), k = clamp((u*e + w*f)/l/l), d = hypot(u - e*k, w - f*k); vein = max(vein, .85*smooth(.018, .005, d)) }
      const k = (u - w*.75)*8.5, d = abs(k - round(k))/8.5
      vein = max(vein, smooth(.012, .003, d)*(veins ? .3 : .6)*smooth(-.02, .05, u - w*.75))
      const far = hypot(u, v)/max(...rim), spots = smooth(.28, .6, noise(u*7 + n*13, v*7, n + 2)), dry = smooth(.62, 1, far + .22*noise(u*9, v*9, n + 31)), grain = .05*noise(u*46, v*46, n) + .06*noise(u*14, v*14, n + 8)
      const tone = .84 + grain - .13*spots - .18*dry
      // What has dried is browner than the rest, and a vein paler.
      out[o] = 255*clamp(tone + .17*vein); out[o + 1] = 255*clamp(tone*(1 - .09*spots - .1*dry) + .15*vein); out[o + 2] = 255*clamp(tone*(1 - .05*spots) + .16*vein); out[o + 3] = 255
    }
  })
  const map = new DataTexture(out, wide, tall)
  map.magFilter = LinearFilter; map.minFilter = LinearMipmapLinearFilter; map.generateMipmaps = map.needsUpdate = true; map.anisotropy = 4; map.colorSpace = SRGBColorSpace; map.name = 'Fallen leaves'
  return map
}
const leafMaterial = () => leafLight(new MeshStandardMaterial({ name: 'Fallen leaves', map: leafPicture(), vertexColors: true, roughness: .78, side: DoubleSide }), .3)

function checked({ species = 'mixed', age = .4, density = 1, seed = 1, ...rest }) {
  if (Object.keys(rest).length) throw RangeError('Unknown option: ' + Object.keys(rest)[0])
  const mixture = typeof species === 'string' ? leafMixtures[species] ?? (Object.hasOwn(leafKinds, species) && { [species]: 1 }) : species
  if (!mixture || !Object.keys(mixture).length || !Object.entries(mixture).every(([k, v]) => Object.hasOwn(leafKinds, k) && v > 0 && v < Infinity)) throw RangeError('Invalid species: ' + JSON.stringify(species))
  for (const [name, v, a, b] of [['age', age, 0, 1], ['density', density, .05, 3]]) if (!Number.isFinite(v) || v < a || v > b) throw RangeError(`Invalid ${name}: ${v}`)
  if (!Number.isInteger(seed) || seed < 0 || seed > 9999) throw RangeError('Invalid seed: ' + seed)
  return { mixture, age, density, seed }
}
/** Leaves on a square metre where they cover most of the ground. */
const full = 90
const m = new Matrix4(), tilt = new Matrix4(), x = new Vector3(1, 0, 0), dye = new Color(), worn = new Color()

/** One leaf from five numbers of 0 to 1: its kind, how it lies and its colour. Every other one has a back that faces up. */
function leafAt(names, total, mixture, age, r) {
  let left = r()*total, kind = names[0]
  for (const name of names) { kind = name; if ((left -= mixture[name]) < 0) break }
  const { long, fresh, old } = leafKinds[kind], variant = floor(r()*variants), size = long*(.72 + .5*r()), turn = 2*PI*r(), lean = .5*(r() - .5)*r(), rank = r()
  dye.setHex(fresh[floor(r()*fresh.length)]); worn.setHex(old[floor(r()*old.length)])
  const late = r(), light = .85 + .3*r(), both = [dye, worn].map(c => c.toArray().map(v => v*light)), t = browned(age, late)
  return { kind, variant, size, turn, lean, rank, late, fresh: both[0], old: both[1], colour: both[0].map((v, i) => lerp(v, both[1][i], t)) }
}
/** How brown a leaf is at an age. `late` is its own number: 1 turns first. */
const browned = (age, late) => smooth(.15, .85, age*1.3 - .15 + .6*(late - .5))
/** They gather in drifts, with the ground showing between them. */
const drift = (px, pz, seed) => clamp(.72 + .9*noise(px*1.7, pz*1.7, seed + 5))
/** Leaves on top of each other lie higher. Its middle is over (px, pz). */
function matrixOf(leaf, px, y, pz) {
  const s = leaf.size
  return m.makeRotationY(leaf.turn).multiply(tilt.makeRotationAxis(x, leaf.lean)).scale(new Vector3(s, s, s)).setPosition(px - cos(leaf.turn)*s*.5, y + .0015 + abs(sin(leaf.lean))*s*.3 + .006*leaf.rank, pz + sin(leaf.turn)*s*.5)
}

/** A round patch of leaves, `size` metres across, thinner towards its edge. `age` goes from just fallen, 0, to brown, 1. */
export function fallenLeaves({ size = 1, detail = 'full', ...rest } = {}) {
  if (!Object.hasOwn(levels, detail)) throw RangeError('Invalid detail: ' + detail)
  if (!Number.isFinite(size) || size < .2 || size > 4) throw RangeError('Invalid size: ' + size)
  const { mixture, age, density, seed } = checked(rest), r = random(seed*6421 + 9), names = Object.keys(mixture), total = names.reduce((s, n) => s + mixture[n], 0), many = ceil(PI*(size/2)**2*full*density), shapes = new Map()
  const P = [], N = [], U = [], C = [], I = [], places = []
  for (let k = 0; k < many; k++) {
    const d = size/2*sqrt(r())*(.55 + .45*r()), a = 2*PI*r(), leaf = leafAt(names, total, mixture, age, r), key = leaf.kind + leaf.variant, far = max(0, d + leaf.size*.9 - size/2)
    if (!shapes.has(key)) shapes.set(key, leafShape(leaf.kind, leaf.variant, detail))
    const g = shapes.get(key).clone().applyMatrix4(matrixOf(leaf, cos(a)*(d - far), .008*density*(1 - 2*d/size)*r(), sin(a)*(d - far))), base = P.length/3
    for (const v of g.attributes.position.array) P.push(v)
    for (const v of g.attributes.normal.array) N.push(v)
    for (const v of g.attributes.uv.array) U.push(v)
    for (let i = base; i < P.length/3; i++) C.push(...leaf.colour)
    for (const i of g.index.array) I.push(base + i)
    places.push({ kind: leaf.kind, x: cos(a)*(d - far), z: sin(a)*(d - far) })
  }
  for (let i = 1; i < P.length; i += 3) P[i] = max(P[i], .0005)
  const g = new BufferGeometry()
  for (const [key, a, n] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(key, new BufferAttribute(new Float32Array(a), n))
  g.setIndex(new BufferAttribute(P.length/3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1))
  const leaves = new Mesh(g, leafMaterial()), root = new Group()
  leaves.name = 'Leaves'; leaves.castShadow = leaves.receiveShadow = true
  root.name = 'FallenLeaves'; root.add(leaves)
  return { root, leaves, places, dispose() { g.dispose(); leaves.material.map.dispose(); leaves.material.dispose() } }
}

/**
 * The leaves of a square with its corner at the origin, for an engine that draws them itself. Each has its `kind` and `variant` for
 * `leafShape`, the `matrix` that lays that shape down, its middle `x`, `z`, its colour `fresh` and `old` in linear light and `late`.
 * A leaf lies where the ground is covered more than `cover`, and its colour is `fresh` to `old` at smoothstep(.15, .85, 1.3 age − .15 + .6 (late − .5)).
 */
export function leafSquare({ size = 2, ...rest } = {}) {
  if (!Number.isFinite(size) || size < .5 || size > 4) throw RangeError('Invalid size: ' + size)
  const { mixture, age, density, seed } = checked(rest), names = Object.keys(mixture), total = names.reduce((t, n) => t + mixture[n], 0), r = random(seed*7907 + 3), leaves = []
  for (let k = ceil(size*size*full*density); k > 0; k--) {
    const px = size*r(), pz = size*r(), there = r(), leaf = leafAt(names, total, mixture, age, r), some = drift(px, pz, seed), cover = some ? there/some : 1
    if (cover < 1) leaves.push({ ...leaf, x: px, z: pz, cover, matrix: matrixOf(leaf, px, .012*cover*leaf.rank, pz).clone() })
  }
  return leaves
}

/**
 * Leaves on the ground around the camera of a running app, the same ones every time it comes back. Add `root` to the scene and
 * call `update(camera)` in every frame. `where(x, z)` gives how much of the ground they cover, 0–1, and `ground(x, z)` its
 * height. They are whole within `near` metres, simple until `mid` and thin out until `far`, where the ground's own colour
 * should take over. `triangles` is the most that a picture may take. An update lays leaves on `lay` new square metres at most,
 * and the next one goes on. `refresh()` asks `where` again.
 */
export function leafField({ where = () => 1, ground = () => 0, near = 2.5, mid = 6, far = 14, triangles = 60000, lay = Infinity, ...rest } = {}) {
  const s = checked(rest), { mixture, density, seed } = s, names = Object.keys(mixture), total = names.reduce((t, n) => t + mixture[n], 0)
  if (!(near >= 0 && mid >= near && far > mid && far <= 60)) throw RangeError('The distances must rise: near, mid, far')
  if (!(Number.isInteger(triangles) && triangles >= 2000 && triangles <= 1e6)) throw RangeError('Invalid triangles: ' + triangles)
  if (!(lay >= 1)) throw RangeError('Invalid lay: ' + lay)
  const root = new Group(), material = leafMaterial(), tiles = new Map(), most = ceil(full*density)
  root.name = 'LeafField'
  let age = s.age
  // Each level is one draw. Every leaf says which shape it has, and the shader looks its corners up.
  const list = names.flatMap(kind => Array.from({ length: variants }, (_, v) => kind + v))
  const meshes = ['full', 'light', 'far'].map((detail, n) => {
    const shapes = names.flatMap(kind => Array.from({ length: variants }, (_, v) => leafShape(kind, v, detail))), each = max(...shapes.map(g => g.index.count/3)), reach = [near, mid, far][n] + 1
    const corners = each*3, data = new Float32Array(corners*2*shapes.length*4)
    shapes.forEach(({ index, attributes: { position: p, normal: q, uv } }, row) => {
      // A shape with fewer corners repeats its last one, which draws nothing.
      for (let k = 0; k < corners; k++) { const i = index.array[min(k, index.count - 1)]; data.set([p.getX(i), p.getY(i), p.getZ(i), uv.getX(i), q.getX(i), q.getY(i), q.getZ(i), uv.getY(i)], 8*(row*corners + k)) }
    })
    const table = new DataTexture(data, corners*2, shapes.length, undefined, FloatType); table.needsUpdate = true
    const g = new BufferGeometry(), room = ceil(min(triangles/each, PI*reach*reach*most*1.3 + 64)), own = material.clone()
    g.setAttribute('position', new BufferAttribute(Float32Array.from({ length: 3*corners }, (_, i) => i % 3 ? 0 : i/3), 3))
    g.setAttribute('normal', new BufferAttribute(new Int8Array(4*corners).fill(127), 4, true)); g.setAttribute('uv', new BufferAttribute(new Uint8Array(2*corners), 2))
    g.setAttribute('color', new BufferAttribute(new Uint8Array(4*corners).fill(255), 4, true))
    g.setAttribute('leaf', new InstancedBufferAttribute(new Float32Array(room), 1).setUsage(DynamicDrawUsage))
    own.name = 'Fallen leaves ' + detail
    const before = material.onBeforeCompile, lit = material.customProgramCacheKey
    own.onBeforeCompile = function (shader, renderer) {
      before.call(this, shader, renderer)
      shader.uniforms.leafShapes = { value: table }
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform highp sampler2D leafShapes; attribute float leaf;')
        .replace('#include <uv_vertex>', `ivec2 leafAt = ivec2(int(position.x + .5)*2, int(leaf + .5)); vec4 leafA = texelFetch(leafShapes, leafAt, 0), leafB = texelFetch(leafShapes, leafAt + ivec2(1, 0), 0);
          #include <uv_vertex>
          vMapUv = vec2(leafA.w, leafB.w);`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = leafB.xyz;').replace('#include <begin_vertex>', 'vec3 transformed = leafA.xyz;')
    }
    own.customProgramCacheKey = function () { return lit.call(this) + '|leafField' }
    const mesh = new InstancedMesh(g, own, room)
    mesh.name = 'Leaves ' + detail; mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.setColorAt(0, dye.setScalar(1)); mesh.instanceColor.setUsage(DynamicDrawUsage)
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0
    for (const shape of shapes) shape.dispose()
    root.add(mesh)
    return { mesh, each, room, table }
  })
  /** The leaves of one square metre, the ones that stay longest first. */
  function tile(i, j) {
    const key = i + ',' + j
    if (tiles.has(key)) return tiles.get(key)
    const r = random(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ seed*83492791), leaves = []
    let low = Infinity, high = -Infinity
    for (let k = 0; k < most; k++) {
      const px = i + r(), pz = j + r(), there = r(), leaf = leafAt(names, total, mixture, age, r), cover = clamp(where(px, pz))
      if (there >= cover*drift(px, pz, seed)) continue
      const y = ground(px, pz)
      if (!Number.isFinite(y)) continue
      low = min(low, y); high = max(high, y)
      leaves.push({ rank: leaf.rank, shape: list.indexOf(leaf.kind + leaf.variant), colour: leaf.colour, matrix: new Float32Array(matrixOf(leaf, px, y + .012*cover*leaf.rank, pz).elements) })
    }
    leaves.sort((a, b) => a.rank - b.rank)
    const made = { leaves, ball: new Sphere(new Vector3(i + .5, leaves.length ? (low + high)/2 : 0, j + .5), .85 + (leaves.length ? (high - low)/2 : 0)) }
    tiles.set(key, made)
    return made
  }
  const view = new Matrix4(), last = new Matrix4(), frustum = new Frustum(), eye = new Vector3(), reach = ceil(far) + 1
  let fresh = true, shown = 1, spent = 0
  const keepAt = d => min(1, (1.5*mid/max(d, .01))**1.5)*(1 - smooth(far*.7, far, d))
  /** Chooses what is drawn for this camera. Cheap when it has not moved. */
  function update(camera) {
    camera.updateMatrixWorld(); root.updateWorldMatrix(true, false)
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld)
    if (!fresh && view.equals(last)) return
    fresh = false; last.copy(view); frustum.setFromProjectionMatrix(view); root.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
    const ci = floor(eye.x), cj = floor(eye.z), seen = []
    let left = lay
    for (let j = cj - reach; j <= cj + reach; j++) for (let i = ci - reach; i <= ci + reach; i++) {
      if (hypot(max(0, i - eye.x, eye.x - i - 1), max(0, j - eye.z, eye.z - j - 1)) >= far) continue
      if (!tiles.has(i + ',' + j) && left-- <= 0) { fresh = true; continue }
      const t = tile(i, j)
      if (!t.leaves.length || !frustum.intersectsSphere(t.ball)) continue
      const away = max(0, t.ball.center.distanceTo(eye) - .5), keep = keepAt(away)
      if (keep > 0) seen.push({ t, keep, level: away < near ? 0 : away < mid ? 1 : 2 })
    }
    for (const [key, t] of tiles) if (hypot(t.ball.center.x - eye.x, t.ball.center.z - eye.z) > far + 4) tiles.delete(key)
    // Over the limit all of it thins out alike, and grows back little by little.
    const cost = k => seen.reduce((sum, { t, keep, level }) => sum + t.leaves.length*min(1, keep*k)*meshes[level].each, 0), wanted = cost(1)
    shown = min(1, triangles*.95/max(1, wanted))
    for (const { mesh } of meshes) mesh.count = 0
    spent = 0
    for (const { t, keep: whole, level } of seen) {
      const keep = whole*shown, grown = min(1.7, keep**-.4), { mesh, each, room } = meshes[level]
      for (const leaf of t.leaves) {
        const size = keep >= 1 ? 1 : clamp((keep - leaf.rank)/.12)
        if (!size) break
        if (mesh.count >= room || spent + each > triangles) break
        const at = mesh.count++, a = mesh.instanceMatrix.array, big = size*grown
        spent += each
        a.set(leaf.matrix, 16*at); mesh.instanceColor.array.set(leaf.colour, 3*at); mesh.geometry.attributes.leaf.array[at] = leaf.shape
        if (big !== 1) for (let i = 0; i < 11; i++) a[16*at + i] *= big
      }
    }
    for (const { mesh } of meshes) {
      mesh.visible = mesh.count > 0
      for (const [a, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3], [mesh.geometry.attributes.leaf, 1]]) { a.clearUpdateRanges(); if (mesh.count) { a.addUpdateRange(0, n*mesh.count); a.needsUpdate = true } }
    }
  }
  return {
    root, settings: s, update,
    /** Asks `where` and `ground` again, and may change how brown the leaves are. */
    refresh(next = {}) { if (next.age !== undefined) age = s.age = checked({ ...rest, age: next.age }).age; tiles.clear(); fresh = true },
    /** What the picture takes to draw now: triangles and draws, without shadows. */
    cost: () => ({ triangles: spent, draws: meshes.reduce((n, { mesh }) => n + (mesh.count > 0), 0) }),
    dispose() { for (const { mesh, table } of meshes) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); table.dispose() } material.map.dispose(); material.dispose() }
  }
}
