import { Box3, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, Euler, FloatType, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, RGBAFormat, RGFormat, RepeatWrapping, SRGBColorSpace, Sphere, Vector3, Vector4 } from 'three'
import { flowerMix, flowerShape, flowers, flowersIn, standing } from './grass-flowers.js'
import { grassLength, insideOutline } from './grass-length.js'
import { along, clamp, grassPicture, grassSettings, grassTile, kinds, laidDown, laidGLSL, levels, lightAt, linear, mud, profile, profileGLSL, seasons, smooth, tileTurn, trodden, troddenGLSL, turned, waves, wavesGLSL, wornLeft } from './grass-parts.js'
import { leafLight } from './leaf-light.js'
import { noise } from './noise.js'

export { flowers, grassLength, kinds, seasons }

// Grass and meadow. `grass` makes a piece to look at or save. `grassField` covers the ground of a running app round its
// viewer. Both are made from the same square metre of blades and cut by the same length map. Metres.

const { PI, abs, atan, atan2, ceil, cos, floor, fround, hypot, max, min, round, sin } = Math
const TAU = 2*PI
const fract = v => v - floor(v), upright = [0, 0, 0]
const stemRows = [0, .45, .74, .8, .87, .94, 1]
const rowsOf = (stem, rows) => stem ? rows > 1 ? stemRows : [0, .74, .87, 1] : Array.from({ length: rows + 1 }, (_, i) => i/rows)
/** How wavy the height is where the map says `v`: a bitten or mown lawn is even. */
const cutLength = (v, top, jitter) => v*top*(.82 + .36*jitter)
const jitterOf = (rank, hash) => fract(rank*57.31 + hash*13.7)
/** Each metre is also moved within itself, or its blades would stand in rows towards the horizon. */
const shifted = hash => fract(hash*37)
const shareIn = name => .6 + .3*fract(name*7.13)

const pictureMap = ({ pixels, size }) => {
  const map = new DataTexture(pixels, size, size)
  map.name = 'Grass from above'
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.wrapS = map.wrapT = RepeatWrapping
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  map.generateMipmaps = map.needsUpdate = true
  return map
}
const leafy = name => leafLight(new MeshStandardMaterial({ name, vertexColors: true, roughness: .74, side: DoubleSide }), .42)
/** How much darker the ground is under grass of this length, where blades stand on it. */
const underAt = (settings, v) => 1 - (1 - settings.shade)*.75*smooth(.02, .25, v*settings.height)

/**
 * A square of grass on a little soil, standing on y = 0. `length` is its length map and `refresh()` shows a change of it.
 * Everything in it is ordinary geometry, so it can be saved.
 *
 * `lay(x, z)` tells what has been trodden down there: [along X, along Z, worn], where the first two are which way the blades
 * lie and how much, 0–1. `refresh(true)` asks it again.
 */
export function grass({ size = 1.5, flowers: wanted, bloom = 12, month, bitten = 0, detail = 'full', lay, ...rest } = {}) {
  const extra = Object.keys(rest).find(key => !['type', 'season', 'height', 'density', 'width', 'lean', 'tufts', 'dry', 'seed'].includes(key))
  if (extra) throw RangeError('Unknown option: ' + extra)
  const settings = grassSettings(rest)
  if (!Object.hasOwn(levels, detail)) throw RangeError('Invalid detail: ' + detail)
  if (!Number.isFinite(size) || size < .3 || size > 3) throw RangeError('Invalid size: ' + size)
  if (!Number.isFinite(bitten) || bitten < 0 || bitten > 1) throw RangeError('Invalid bitten: ' + bitten)
  if (lay !== undefined && typeof lay !== 'function') throw RangeError('Invalid lay')
  const mixture = flowerMix({ flowers: wanted, bloom, month, type: settings.type, season: settings.season })
  const half = size/2, level = levels[detail], map = grassLength({ x0: -half, z0: -half, x1: half, z1: half, cell: max(.03, size/64) })
  for (let n = 0, r = settings.seed*.37; bitten && n < 90*bitten; n++) map.cut(size*(fract(r + n*.618034) - .5)*(.3 + .7*bitten), size*(fract(r + n*.381966*1.7) - .5)*(.3 + .7*bitten), size*.11, settings.height > .2 ? .06 : .3)

  // What stands where, once. `shape` then bends and cuts it by the length map.
  const blades = [], plants = [], base = grassTile(settings)
  for (let i = floor(-half); i < ceil(half); i++) for (let j = floor(-half); j < ceil(half); j++) {
    // A piece is small, so each square metre of it is its own. The one from the middle is the field's.
    const [turn, hash] = tileTurn(i, j, settings.seed), tile = i || j ? grassTile({ ...settings, seed: (settings.seed + 211*i + 977*j) >>> 0 }) : base
    for (let b = 0; b < ceil(tile.count*level.keep); b++) {
      const [x, z] = turned(turn, tile.x[b] - .5, tile.z[b] - .5), fx = i + fract(x + .5 + hash), fz = j + fract(z + .5 + shifted(hash))
      if (Math.abs(fx) < half && Math.abs(fz) < half) blades.push([b, fx, fz, turned(turn, cos(tile.heading[b]), sin(tile.heading[b])), hash, tile])
    }
    for (const plant of flowersIn(mixture, [i, j], settings.seed, waves)) if (Math.abs(plant.x) < half*.96 && Math.abs(plant.z) < half*.96) plants.push(plant)
  }
  const mesh = (name, count, material) => {
    const g = new BufferGeometry()
    for (const key of ['position', 'normal', 'color']) g.setAttribute(key, new BufferAttribute(new Float32Array(3*count), 3))
    const m = new Mesh(g, material)
    m.name = name
    m.castShadow = m.receiveShadow = true
    return m
  }
  const rows = blades.map(([b, , , , , tile]) => rowsOf(tile.stem[b], min(level.rows, kinds[settings.type].rows))), index = []
  let count = 0
  for (const r of rows) { for (let k = 1; k < r.length; k++) { const a = count + 2*k - 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) } count += 2*r.length }
  const green = mesh('Blades', count, leafy('Grass blades'))
  green.geometry.setIndex(index)
  const shapes = {}, heads = plants.length && mesh('Flowers', plants.reduce((n, p) => n + (shapes[p.name] ??= flowerShape(p.name, detail === 'full')).on.length, 0), leafy('Flowers and leaves'))
  if (heads) { const list = []; let from = 0; for (const { name } of plants) { for (const v of shapes[name].index) list.push(from + v); from += shapes[name].on.length } heads.geometry.setIndex(list) }

  function shape() {
    const { position, normal, color } = green.geometry.attributes, p = position.array, n = normal.array, c = color.array
    let at = 0
    for (const [q, [b, x, z, [dx, dz], hash, tile]] of blades.entries()) {
      const wave = waves(x, z), v = map.at(x, z), stem = tile.stem[b], lean = tile.lean[b], tall = tile.height[b]*(1 + settings.waves*wave), [lx, lz, worn] = lay ? trodden(lay, x, z, tall) : upright, limit = (v > .996 && !settings.mown ? 1 : min(1, cutLength(v, settings.top, jitterOf((b + .5)/tile.count, hash))/tall))*wornLeft(worn), pressed = min(1, hypot(lx, lz))
      const deep = min(settings.height, settings.top*max(v, .03)), wide = tile.width[b]/2*level.widen, tone = 1 + .13*wave
      for (const row of rows[q]) {
        const t = min(row, limit), [out, up] = along(t, tall, lean), w = wide*profile(t, stem), [ox, oz, high] = laidDown(up, t, lx, lz), light = (lightAt(up, deep, settings.shade)*(1 - pressed) + lightAt(high, deep, settings.shade)*pressed)*(1 - .42*pressed)*tone, paler = max(.5*worn, limit < 1 && row >= limit ? settings.mown ? .1 : .3 : 0)
        const rise = 1 - .76*lean*t, run = 2*lean*t, l = hypot(rise, run)
        for (const s of [-1, 1]) {
          const nx = -.45*dx*rise/l - .28*s*dz + .3*lx, ny = 1 + .45*run/l, nz = -.45*dz*rise/l + .28*s*dx + .3*lz, m = hypot(nx, ny, nz)
          p[at] = x + dx*out - dz*w*s + ox; p[at + 1] = high; p[at + 2] = z + dz*out + dx*w*s + oz
          n[at] = nx/m; n[at + 1] = ny/m; n[at + 2] = nz/m
          for (let k = 0; k < 3; k++) c[at + k] = min(1, (tile.colour[3*b + k]*(1 - paler) + straw[k]*paler)*light)
          at += 3
        }
      }
    }
    for (const a of [position, normal, color]) a.needsUpdate = true
    green.geometry.computeBoundingSphere()
    green.geometry.computeBoundingBox()
    if (heads) shapeFlowers()
  }
  function shapeFlowers() {
    const { position, normal, color } = heads.geometry.attributes, p = position.array, n = normal.array, c = color.array
    let at = 0
    for (const plant of plants) {
      const { offset, normal: turnedTo, colour, on, head } = shapes[plant.name], v = map.at(plant.x, plant.z), tall = standing(plant.name, plant.tall, settings.height), whole = v > shareIn(plant.rank), limit = whole ? 1 : min(1, v*settings.top/tall), a = cos(plant.turn), b = sin(plant.turn), [lx, lz] = lay ? trodden(lay, plant.x, plant.z, tall) : upright, dye = detail === 'full' ? [1, 1, 1] : linear(flowers[plant.name].dot), R = detail === 'full' ? plant.size : plant.size*flowers[plant.name].size
      for (let i = 0; i < on.length; i++, at += 3) {
        const t = min(on[i], limit), gone = !whole && head[i] || on[i] > limit && on[i] > 0 ? 0 : 1, k = (detail === 'full' ? plant.size : head[i] ? R : 1)*gone*(on[i] ? 1 : .35 + .65*v), ox = offset[3*i]*k, oy = offset[3*i + 1]*k, oz = offset[3*i + 2]*k, [out, up] = along(t, tall, plant.lean), [px, pz, high] = laidDown(up, t, lx, lz)
        p[at] = plant.x + a*ox - b*oz + a*out + px; p[at + 1] = max(0, high + oy); p[at + 2] = plant.z + b*ox + a*oz + b*out + pz
        n[at] = a*turnedTo[3*i] - b*turnedTo[3*i + 2]; n[at + 1] = turnedTo[3*i + 1]; n[at + 2] = b*turnedTo[3*i] + a*turnedTo[3*i + 2]
        const light = head[i] ? 1 : lightAt(up + oy, min(settings.height, settings.top*max(v, .03)), settings.shade)
        for (let q = 0; q < 3; q++) c[at + q] = min(1, colour[3*i + q]*(head[i] ? dye[q] : 1)*light)
      }
    }
    for (const a of [position, normal, color]) a.needsUpdate = true
    heads.geometry.computeBoundingSphere()
    heads.geometry.computeBoundingBox()
  }
  const straw = linear(seasons[settings.season].dead), root = new Group(), [soil, rim] = groundSlab(size, settings, base, level.picture, lay)
  root.name = 'Grass'
  root.add(soil, rim, green)
  if (heads) root.add(heads)
  shape()
  let shown = map.version
  /** Shows the length map as it is now. */
  const refresh = trodden => { if (trodden || shown !== map.version) { shown = map.version; shape(); if (lay && trodden) soil.userData.tread() } }
  return { root, blades: green, flowers: heads || null, ground: soil, length: map, refresh, settings: { ...settings, flowers: mixture } }
}

/** A turf with the grass's own picture on top, and a rim of soil. */
function groundSlab(size, settings, tile, picture, lay) {
  const half = size/2, dark = underAt(settings, 1), above = grassPicture(settings, tile, picture), part = (name, material) => {
    const position = [], normal = [], color = [], uv = [], index = []
    return { position, normal, color, uv, index, done: () => {
      const g = new BufferGeometry(), mesh = new Mesh(g, material)
      for (const [key, list, w] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['uv', uv, 2]]) if (list.length) g.setAttribute(key, new BufferAttribute(new Float32Array(list), w))
      g.setIndex(index)
      mesh.name = name
      mesh.receiveShadow = true
      return mesh
    } }
  }
  const top = part('Ground', new MeshStandardMaterial({ name: 'Ground', vertexColors: true, roughness: 1, map: pictureMap(above) })), rim = part('Soil', new MeshStandardMaterial({ name: 'Soil', vertexColors: true, roughness: 1 }))
  // Ground that can be worn has a point for every few centimetres.
  const steps = lay ? ceil(size/.02) : 1
  for (let j = 0; j <= steps; j++) for (let i = 0; i <= steps; i++) {
    const k = top.position.length/3, x = size*i/steps - half, z = size*j/steps - half
    top.position.push(x, 0, z); top.normal.push(0, 1, 0); top.color.push(dark, dark, dark); top.uv.push(x, z)
    if (i && j) top.index.push(k - steps - 2, k - 1, k - steps - 1, k - steps - 1, k - 1, k)
  }
  const n = min(160, ceil(size*40)), brown = linear(0x5d4632), dusty = linear(0x86694b)
  for (const [ax, az] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) for (let i = 0; i <= n; i++) for (let low = 0; low < 4; low++) {
    const s = size*(i/n - .5), k = rim.position.length/3, x0 = ax*half + az*s, z0 = az*half - ax*s, rough = low && i % n ? .007*noise(x0*40, low*3.1, z0*40) - .002*low : 0, x = x0 + ax*rough, z = z0 + az*rough
    rim.position.push(x, -(.035 + .006*noise(x0*22, 1, z0*22))*low/3, z)
    const nx = ax + .6*noise(x0*90, low*2.3, z0*90), nz = az + .6*noise(z0*90, low*2.3, x0*90), l = hypot(nx, nz) || 1, t = .5 + .5*noise(x0*60, low*1.7, z0*60)
    rim.normal.push(nx/l, 0, nz/l)
    rim.color.push(...brown.map((v, c) => (v + (dusty[c] - v)*t)*(low ? 1 : .6)))
    if (i && low) rim.index.push(k - 5, k - 4, k - 1, k - 1, k - 4, k)
  }
  const soil = top.done()
  if (lay) {
    const { position, color } = soil.geometry.attributes, tread = () => {
      for (let k = 0; k < position.count; k++) { const worn = lay(position.getX(k), position.getZ(k))[2], [r, g, b] = above.mean.map((v, c) => dark + (min(1, mud[c]/v) - dark)*smooth(.1, .75, worn)); color.setXYZ(k, r, g, b) }
      color.needsUpdate = true
    }
    Object.defineProperty(soil.userData, 'tread', { value: tread })
    tread()
  }
  return [soil, rim.done()]
}

/** How many of the blades are drawn at a distance in metres. They get wider instead. */
/** Heights of the eye over the ground, in metres, that a cap is worked out for. */
const eyes = [.2, .7, 1.5, 3, 6, 12]
/** The blades of a tile as a picture, three pixels each, in rows of 256. Where there is no blade the rank is 9, which never shows. */
function bladeTable(tile) {
  const high = ceil((tile.count + 64)/256), data = new Float32Array(high*768*4).fill(9)
  // Stalks with seed heads come first, because a meadow is known by them, and thin ones show less than wide blades.
  const order = Array.from({ length: tile.count }, (_, b) => b).sort((a, b) => a*(tile.stem[a] ? .3 : 1) - b*(tile.stem[b] ? .3 : 1))
  order.forEach((b, n) => data.set([tile.x[b], tile.height[b], tile.z[b], tile.heading[b], tile.stem[b] ? -tile.lean[b] : tile.lean[b], tile.width[b]/2, 0, 0, tile.colour[3*b], tile.colour[3*b + 1], tile.colour[3*b + 2], (n + .5)/tile.count], 12*n))
  const t = new DataTexture(data, 768, high, RGBAFormat, FloatType)
  t.needsUpdate = true
  return t
}
/** The geometry of a few blades: which one it is, the side, and how far up. A blade is three triangles, or one where it is short. */
function bunchOf({ bunch, each }) {
  const g = new InstancedBufferGeometry(), position = [], index = []
  for (let b = 0; b < bunch; b++) {
    const a = 5*b, c = 3*b
    if (each === 3) { position.push(b, -1, 0, b, 1, 0, b, -1, .5, b, 1, .5, b, 0, 1); index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 2, a + 3, a + 4) } else { position.push(b, -1, 0, b, 1, 0, b, 0, 1); index.push(c, c + 1, c + 2) }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  g.setAttribute('normal', new BufferAttribute(new Int8Array(position.length/3*4).fill(127), 4, true))
  g.setIndex(index)
  return g
}
const keepAt = (d, near) => min(1, (near/max(d, 1e-3))**1.7)
const ranges = { full: { near: 2.2, steps: [0, 2, 3.5, 6, 10, 17, 27], far: 1, plants: 6 }, light: { near: 1.3, steps: [0, 1.2, 2.2, 4, 8, 14], far: .5, plants: 3 } }

/**
 * Grass over the ground of a running app. `outline` is its edge as [x, z] corners, and `ground(x, z)` gives the height.
 * Add `root` to the scene and call `update(camera)` in every frame. Give `ground.material` to the mesh that is the lawn.
 *
 * `push` is GLSL for wind and feet: the body of `vec2 grassPush(vec2 foot, float height, float phase)`, which returns how
 * many metres the top of a blade is moved. `lay` is GLSL for what has been trodden down: the body of `vec3 grassLay(vec2 foot)`,
 * which returns which way the blades lie and how much, 0–1, and how worn the ground is, 0–1. Their uniforms are in
 * `uniforms`, and are declared in `pars`.
 *
 * Give `where(x, z)` in place of an outline, and the field goes with the camera over ground of any size. It returns how long
 * the grass is at a point, 0–1, and 0 where none grows, as on a path. `refresh` asks it again.
 */
export function grassField({ outline, where, tint, ground = () => 0, cell = .25, bytes, length: shared, flowers: wanted, bloom = 12, month, detail = 'full', far, triangles, push, lay, pars = '', uniforms: own = {}, ...rest } = {}) {
  if (where ? typeof where !== 'function' || outline || bytes || shared : !Array.isArray(outline) || outline.length < 3 || !outline.flat().every(Number.isFinite)) throw RangeError('Grass needs an outline with three corners or more, or where(x, z)')
  if (where && !(cell <= 1 && Number.isInteger(1/cell))) throw RangeError('A metre must be a whole number of cells: ' + cell)
  if (!Object.hasOwn(ranges, detail)) throw RangeError('Invalid detail: ' + detail)
  if (far !== undefined && !(far >= 4 && far <= 200)) throw RangeError('Invalid far: ' + far)
  if (triangles !== undefined && !(Number.isInteger(triangles) && triangles >= 5000 && triangles <= 2e6)) throw RangeError('Invalid triangles: ' + triangles)
  const settings = grassSettings(rest), reaches = far ?? kinds[settings.type].far*ranges[detail].far, range = { ...ranges[detail], far: reaches, steps: ranges[detail].steps.filter(from => from < reaches) }, mixture = flowerMix({ flowers: wanted, bloom, month, type: settings.type, season: settings.season })
  const tile = grassTile(settings), straw = new Color(seasons[settings.season].dead)
  // A map that goes with the camera is a square that wraps round: what comes in on one side takes the place of what went out on the other.
  const stride = 4, side = 2*ceil(range.far + 2 + stride), squareMap = () => ({ x0: NaN, z0: NaN, cell, width: side/cell, height: side/cell, version: 0 })
  const boundsOf = ps => { const xs = ps.map(p => p[0]), zs = ps.map(p => p[1]); return { x0: min(...xs), z0: min(...zs), x1: max(...xs), z1: max(...zs) } }
  const map = where ? squareMap() : shared ?? grassLength({ ...boundsOf(outline), cell, bytes })
  // The map for the shader: the length, and which side of the outline each cell is on.
  const cells = new Uint8Array(2*map.width*map.height)
  if (!where) for (let j = 0; j < map.height; j++) for (let i = 0; i < map.width; i++) cells[2*(j*map.width + i) + 1] = 255*clamp(.5 + insideOutline(outline, map.x0 + (i + .5)*map.cell, map.z0 + (j + .5)*map.cell)/map.cell/2)
  const lengths = new DataTexture(cells, map.width, map.height, RGFormat)
  lengths.magFilter = lengths.minFilter = LinearFilter
  if (where) lengths.wrapS = lengths.wrapT = RepeatWrapping
  lengths.unpackAlignment = 1
  let shown = -1
  const upload = () => { if (shown === map.version) return; shown = map.version; if (!where) for (let i = 0; i < map.bytes.length; i++) cells[2*i] = map.bytes[i]; lengths.needsUpdate = true }
  upload()

  const uniforms = {
    ...own, grassMap: { value: lengths }, grassArea: { value: new Vector4(where ? 0 : map.x0, where ? 0 : map.z0, 1/(map.width*map.cell), 1/(map.height*map.cell)) }, grassEye: { value: new Vector3() },
    grassSize: { value: new Vector4(settings.top, settings.height, settings.shade, settings.waves) }, grassFar: { value: new Vector4(range.near, range.far, settings.mown ? 2 : .996, range.far) }, grassStraw: { value: straw }
  }
  const common = `
    uniform sampler2D grassMap; uniform vec4 grassArea, grassSize, grassFar; uniform vec3 grassEye, grassStraw;
    ${pars}
    ${wavesGLSL}
    ${profileGLSL}
    vec2 grassPush(vec2 foot, float height, float phase) { ${push ?? 'return vec2(0.);'} }
    vec3 grassLay(vec2 foot) { ${lay ?? 'return vec3(0.);'} }
    ${laidGLSL}
    ${lay ? troddenGLSL : 'vec3 grassTrodden(vec2 foot, float height) { return vec3(0.); }'}
    float grassLight(float y, float deep) { return grassSize.z*.5 + (1. - grassSize.z*.5)*smoothstep(0., 1., y/max(.005, deep*.85)); }
    vec2 grassAlong(float t, float height, float lean) { return vec2(height*lean*t*t, height*t*(1. - .38*lean*t)); }`
  const shaded = (material, attributes, main) => {
    const before = material.onBeforeCompile, key = material.customProgramCacheKey
    material.onBeforeCompile = function (shader, renderer) {
      before.call(this, shader, renderer)
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + attributes + common)
        .replace('#include <uv_vertex>', main + '\n#include <uv_vertex>')
        .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = grassColour;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = grassNormal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = grassAt;')
    }
    material.customProgramCacheKey = function () { return key.call(this) + '|' + material.name + settings.mown + push + lay + pars + (triangles ? 'capped' : '') }
    return material
  }
  // Under a cap all blades are one draw. Each instance is a few blades that follow on `start` in the order of the tile, and the shader looks them up.
  const capped = triangles && { bunch: settings.height > .15 ? 24 : 64, each: settings.height > .15 ? 3 : 1, table: bladeTable(tile) }
  if (capped) uniforms.grassBlades = { value: capped.table }
  const blade = capped ? `
    int nth = int(start + position.x + .5); ivec2 cell = ivec2((nth % 256)*3, nth / 256);
    vec4 b0 = texelFetch(grassBlades, cell, 0), b1 = texelFetch(grassBlades, cell + ivec2(1, 0), 0), b2 = texelFetch(grassBlades, cell + ivec2(2, 0), 0);
    vec3 blade = b0.xyz, own = b2.rgb; float rank = b2.w;
    vec4 bent = vec4(b0.w, b1.x, b1.y*position.y, position.z == .5 && b1.x < 0. ? .82 : position.z);` : 'vec3 blade = position, own = color; vec4 bent = bend;'
  const bladeMaterial = shaded(leafy('Grass blades'), capped ? 'attribute vec4 lie, corners; attribute float start; uniform highp sampler2D grassBlades;' : 'attribute vec4 bend, lie, corners; attribute float rank;', `
    ${blade}
    float ca = lie.z == 0. ? 1. : lie.z == 2. ? -1. : 0., sa = lie.z == 1. ? 1. : lie.z == 3. ? -1. : 0.;
    vec2 inTile = blade.xz - .5, way = vec2(cos(bent.x), sin(bent.x));
    inTile = vec2(ca*inTile.x - sa*inTile.y, sa*inTile.x + ca*inTile.y);
    way = vec2(ca*way.x - sa*way.y, sa*way.x + ca*way.y);
    vec2 part = fract(inTile + .5 + vec2(lie.w, fract(lie.w*37.))), foot = lie.xy + part;
    float level = mix(mix(corners.x, corners.y, part.x), mix(corners.z, corners.w, part.x), part.y);
    vec2 cover = texture2D(grassMap, (foot - grassArea.xy)*grassArea.zw).rg;
    float away = distance(grassEye, vec3(foot.x, level, foot.y)), keep = min(1., pow(grassFar.x/max(away, .001), 1.7)), wave = grassWaves(foot), v = cover.r;
    float there = step(.5, cover.g)*smoothstep(0., .25, (keep*(1. - smoothstep(grassFar.y*.72, grassFar.y, away)) - rank)/keep + (keep < 1. ? 0. : .25));
    bool stem = bent.y < 0.;
    float lean = abs(bent.y), phase = fract(rank*57.31 + lie.w*13.7), tall = blade.y*(1. + grassSize.w*wave);
    vec3 lay = grassTrodden(foot, tall);
    float limit = (v > grassFar.z ? 1. : min(1., v*grassSize.x*(.82 + .36*phase)/tall))*(1. - .8*lay.z), t = min(bent.w, limit), deep = min(grassSize.y, grassSize.x*max(v, .03));
    vec2 curve = grassAlong(t, tall, lean)*there;
    vec3 laid = grassLaid(curve.y, t, lay.xy);
    vec2 pushed = grassPush(foot, tall*limit, phase)*t*t/max(.01, limit*limit);
    float w = bent.z*grassProfile(t, stem)*pow(max(1., away/grassFar.x), ${capped ? '(stem ? .35 : .7)' : '.8'})*there;
    float down = min(laid.z*.92, dot(pushed, pushed)/max(.02, 2.*tall));
    vec3 grassAt = vec3(foot.x + way.x*curve.x - way.y*w + pushed.x + laid.x, level + laid.z - down, foot.y + way.y*curve.x + way.x*w + pushed.y + laid.y);
    float rise = 1. - .76*lean*t, run = 2.*lean*t, l = length(vec2(rise, run)), s = sign(bent.z);
    vec3 grassNormal = normalize(vec3(-.45*way.x*rise/l - .28*s*way.y + .3*lay.x, 1. + .45*run/l, -.45*way.y*rise/l + .28*s*way.x + .3*lay.y));
    vec3 grassColour = mix(own, grassStraw, max(.5*lay.z, limit < 1. && bent.w >= limit ? ${settings.mown ? .1 : .3} : 0.))*mix(mix(grassLight(curve.y, deep), grassLight(laid.z, deep), min(1., length(lay.xy))), 1., .35*smoothstep(8., 30., away))*(1. - .42*min(1., length(lay.xy)))*(1. + .2*dot(lay.xy, foot - grassEye.xz)/max(.01, away))*(1. + .13*wave);`)
  const plantMaterial = shaded(leafy('Flowers and leaves'), 'attribute vec2 part; attribute vec4 plant, habit; attribute vec3 dye;', `
    vec2 foot = plant.xy, way = vec2(cos(plant.z), sin(plant.z));
    vec2 cover = texture2D(grassMap, (foot - grassArea.xy)*grassArea.zw).rg;
    float away = distance(grassEye, vec3(foot.x, habit.x, foot.y)), v = cover.r, rank = habit.w, tall = plant.w;
    float there = step(.5, cover.g)*(1. - smoothstep(grassFar.w*(.3 + .5*rank), grassFar.w*(.5 + .5*rank), away));
    bool whole = v > .6 + .3*fract(rank*7.13);
    float limit = whole ? 1. : min(1., v*grassSize.x/tall), t = min(part.x, limit);
    float gone = (!whole && part.y > .5) || (part.x > limit && part.x > 0.) ? 0. : 1.;
    vec3 off = position*(dye.x < 0. ? 1. : part.y > .5 ? habit.z*sqrt(max(1., away/8.)) : 1.)*(dye.x < 0. ? habit.z : 1.)*gone*(part.x > 0. ? 1. : .35 + .65*v)*there;
    vec2 curve = grassAlong(t, tall, habit.y)*there, pushed = grassPush(foot, tall, rank)*t*t;
    vec3 laid = grassLaid(curve.y, t, grassTrodden(foot, tall).xy);
    vec3 grassAt = vec3(foot.x + way.x*off.x - way.y*off.z + way.x*curve.x + pushed.x + laid.x, habit.x + max(0., laid.z + off.y - dot(pushed, pushed)/max(.02, 2.*tall)), foot.y + way.y*off.x + way.x*off.z + way.y*curve.x + pushed.y + laid.y);
    vec3 grassNormal = vec3(way.x*normal.x - way.y*normal.z, normal.y, way.y*normal.x + way.x*normal.z);
    vec3 grassColour = color*(part.y > .5 ? max(dye, step(dye, vec3(-.5))) : vec3(1.))*(part.y > .5 ? 1. : grassLight(curve.y + off.y, min(grassSize.y, grassSize.x*max(v, .03))));`)

  // One geometry of blades that all levels share. Each draws fewer of them, with fewer steps.
  const position = [], bend = [], color = [], rank = [], first = [], most = kinds[settings.type].rows
  for (let b = 0; b < tile.count && !capped; b++) {
    first.push(rank.length)
    for (const t of rowsOf(tile.stem[b], most)) for (const s of [-1, 1]) { position.push(tile.x[b], tile.height[b], tile.z[b]); bend.push(tile.heading[b], tile.stem[b] ? -tile.lean[b] : tile.lean[b], s*tile.width[b]/2, t); color.push(tile.colour[3*b], tile.colour[3*b + 1], tile.colour[3*b + 2]); rank.push((b + .5)/tile.count) }
  }
  const shape = { position: new BufferAttribute(new Float32Array(position), 3), bend: new BufferAttribute(new Float32Array(bend), 4), color: new BufferAttribute(new Float32Array(color), 3), rank: new BufferAttribute(new Float32Array(rank), 1),
    // The shader makes the normals. Without this three.js would shade each triangle flat.
    normal: new BufferAttribute(new Int8Array(4*rank.length).fill(127), 4, true) }
  const root = new Group(), perLevel = capped ? [instanced(bunchOf(capped), { lie: 4, corners: 4, start: 1 }, floor(triangles/capped.bunch/capped.each), 'Blades', bladeMaterial)] : range.steps.map((from, n) => {
    const g = new InstancedBufferGeometry(), index = [], rows = max(settings.height > .2 && n < 4 ? 2 : 1, most - n), outer = range.steps[n + 1] ?? range.far, room = ceil(PI*(outer + 1.5)**2 - PI*max(0, from - 1.5)**2) + 16
    for (let b = 0; b < tile.count*keepAt(from, range.near); b++) {
      const all = rowsOf(tile.stem[b], most), used = tile.stem[b] ? n < 3 ? all.map((_, i) => i) : all.length > 4 ? [0, 2, 4, 6] : [0, 1, 2, 3] : Array.from({ length: rows + 1 }, (_, i) => Math.round(i*most/rows))
      for (let k = 1; k < used.length; k++) { const a = first[b] + 2*used[k - 1], c = first[b] + 2*used[k]; index.push(a, a + 1, c, a + 1, c + 1, c) }
    }
    for (const [name, a] of Object.entries(shape)) g.setAttribute(name, a)
    g.setIndex(index)
    return { from, ...instanced(g, { lie: 4, corners: 4 }, room, 'Blades' + n, bladeMaterial) }
  })
  function instanced(g, sizes, room, name, material) {
    const data = Object.entries(sizes).map(([key, size]) => { const a = new InstancedBufferAttribute(new Float32Array(room*size), size); a.setUsage(DynamicDrawUsage); g.setAttribute(key, a); return a })
    g.instanceCount = 0
    const mesh = new Mesh(g, material)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    root.add(mesh)
    return { mesh, data, room, used: 0 }
  }
  const plantGeometry = (name, full) => {
    const { offset, normal, colour, on, head, index } = flowerShape(name, full), g = new InstancedBufferGeometry(), part = new Float32Array(2*on.length)
    on.forEach((v, i) => { part[2*i] = v; part[2*i + 1] = head[i] })
    for (const [key, a, w] of [['position', offset, 3], ['normal', normal, 3], ['color', colour, 3], ['part', part, 2]]) g.setAttribute(key, new BufferAttribute(a, w))
    g.setIndex(new BufferAttribute(index, 1))
    return g
  }
  const sum = Object.values(mixture).reduce((a, b) => a + b, 0), habits = { plant: 4, habit: 4, dye: 3 }, near = {}
  if (!capped) for (const [name, n] of Object.entries(mixture)) near[name] = instanced(plantGeometry(name, true), habits, ceil(PI*(range.plants + 1.5)**2*(2.2*n + 1)), name[0].toUpperCase() + name.slice(1), plantMaterial)
  const dots = sum && instanced(plantGeometry('daisy', false), habits, min(60000, ceil(PI*range.far**2*(2.2*sum + 1))), 'FlowersFar', plantMaterial)
  root.name = 'GrassField'

  // How close the grass is whole and how far flowers are seen, for the cap. It follows from the lens, the height of the eye and the ground around it, never
  // from where the camera turns, so the grass does not change when someone looks around.
  const dotSize = dots ? dots.mesh.geometry.index.count/3 : 0, chunks = (d, full) => ceil(tile.count*keepAt(d, full)*(1 - smooth(range.far*.72, range.far, d))/capped.bunch)*capped.bunch*capped.each
  const fits = (low, high, ok) => { for (let n = 0; n < 16; n++) { const mid = (low + high)/2; if (ok(mid)) low = mid; else high = mid } return low }
  const around = ceil(range.far) + 2, across = 2*around + 1, bins = ceil(range.far*2)
  let lens = [], plans = []
  const planFor = (camera, n) => {
    const e = camera.projectionMatrix.elements
    // A lens that zooms gets a new plan for every twentieth, and what lies between is caught by the cap itself.
    if (!(abs(e[0]/lens[0] - 1) < .05 && abs(e[5]/lens[1] - 1) < .05)) { lens = [e[0], e[5]]; plans = []; wholeAt.set(Infinity, 0, 0) }
    return plans[n] ??= planAt(camera, eyes[n])
  }
  // Which metres some views over level ground show, and how far off each is in half metres.
  const planAt = (camera, h) => {
    const views = [], eye = new Vector3(0, h, 0), turn = new Matrix4(), seen = new Frustum(), half = .5 + reachBox, top = reachBox + 1.2*settings.height
    for (let n = 0; n < 36; n++) {
      const yaw = n*.6, down = [0, .25, .6, 1.1][n % 4], at = [], bin = [], x = fract(n*.37), z = fract(n*.71)
      turn.makeRotationFromEuler(new Euler(-down, yaw, 0, 'YXZ')).setPosition(eye.setX(x).setZ(z)).invert()
      const planes = seen.setFromProjectionMatrix(turn.premultiply(camera.projectionMatrix)).planes.map(({ normal: { x, y, z }, constant }) => [x, z, constant + y*(top - reachBox)/2 + abs(x)*half + abs(z)*half + abs(y)*(top + reachBox)/2])
      for (let j = 1 - around; j < around; j++) for (let i = 1 - around; i < around; i++) {
        const d = hypot(max(0, i - x, x - i - 1), h, max(0, j - z, z - j - 1))
        if (d < range.far && planes.every(([a, b, c]) => a*(i + .5) + b*(j + .5) + c >= 0)) { at.push((j + around)*across + i + around); bin.push(floor(2*d)) }
      }
      views.push([Uint32Array.from(at), Uint8Array.from(bin)])
    }
    return { views, blooms: dots ? fits(0, range.far, r => views.every(([, bin]) => bin.reduce((s, d) => s + (d/2 < r)*sum*1.3*dotSize, 0) < triangles*.3)) : 0 }
  }
  // Paths, houses and water leave blades for the rest. So how close it is whole is worked out again after every metre, from the grass that is there, and
  // it changes little by little on the way.
  const wholeAt = new Vector3(Infinity, 0, 0), wentTo = new Vector3(), grows = new Uint8Array(across**2), count = new Uint16Array(bins)
  let aim = 0, shows = 0
  function wholeHere(near) {
    const step = shows ? eye.distanceTo(wentTo) : Infinity
    wentTo.copy(eye)
    if (!(wholeAt.distanceTo(eye) < 1)) {
      wholeAt.copy(eye)
      const x0 = floor(eye.x) - around, z0 = floor(eye.z) - around
      for (let j = 0; j < across; j++) for (let i = 0; i < across; i++) grows[j*across + i] = hypot(i - around, j - around) < around && onMap(x0 + i, z0 + j) && (where ? anyIn(x0 + i, z0 + j) : metre(x0 + i, z0 + j)) ? 1 : 0
      const views = near.flatMap(({ views, blooms }) => views.map(([at, bin]) => {
        count.fill(0)
        for (let k = 0; k < at.length; k++) count[bin[k]] += grows[at[k]]
        let flowering = 0
        for (let b = 0; b < 2*blooms; b++) flowering += count[b]*sum*1.3*dotSize
        return [Array.from(count), flowering]
      }))
      aim = fits(.05, 6, full => { const each = Array.from(count, (_, b) => chunks(b/2, full)); return views.every(([c, flowering]) => c.reduce((s, v, b) => s + v*each[b], flowering) < triangles*.95) })
    }
    if (step > .9) return shows = aim
    const most = Math.exp(.4*step)
    return shows *= clamp(aim/shows, 1/most, most)
  }
  const onMap = (i, j) => i > map.x0 - 1 && j > map.z0 - 1 && i < map.x0 + map.width*map.cell && j < map.z0 + map.height*map.cell
  const reachBox = .1 + .3*settings.height
  function boxAt(box, i, j, low, high) {
    box.min.set(i, low, j); box.max.set(i + 1, high, j + 1)
    return { away(eye) { const d = box.distanceToPoint(eye); box.expandByScalar(reachBox); box.max.y += 1.2*settings.height; return d } }
  }

  // A flower close by has its own colours and no dye.
  const unseen = [-1, -1, -1], heights = new Map(), known = new Map(), heightAt = (i, j) => { const key = i + ',' + j; let y = heights.get(key); if (y === undefined) heights.set(key, y = fround(ground(i, j))); return y }
  // Asks `where` about the cells from a to b that were not in the map already, and forgets what stood there.
  const ask = (x0, z0, x1, z1, kept) => {
    const n = map.width, u1 = round(x1/cell), v1 = round(z1/cell)
    for (let v = round(z0/cell); v < v1; v++) for (let u = round(x0/cell); u < u1; u++) {
      const x = (u + .5)*cell, z = (v + .5)*cell
      if (kept && x > kept.x0 && x < kept.x0 + side && z > kept.z0 && z < kept.z0 + side) { u = round((kept.x0 + side)/cell) - 1; continue }
      const k = 2*((v % n + n) % n*n + (u % n + n) % n), long = clamp(where(x, z))
      cells[k] = long > 0 ? max(1, 255*long) : 0
      cells[k + 1] = long > 0 ? 255 : 0
    }
    map.version++
  }
  const forget = gone => { for (const key of known.keys()) { const [i, j] = key.split(','); if (gone(+i, +j)) known.delete(key) } }
  /** Moves the map when the eye has gone a stride from its middle. */
  const follow = () => {
    if (abs(eye.x - map.x0 - side/2) <= stride*.75 && abs(eye.z - map.z0 - side/2) <= stride*.75) return
    const old = map.x0 === map.x0 && { x0: map.x0, z0: map.z0 }
    map.x0 = round(eye.x/stride)*stride - side/2
    map.z0 = round(eye.z/stride)*stride - side/2
    ask(map.x0, map.z0, map.x0 + side, map.z0 + side, old)
    forget((i, j) => i < map.x0 || j < map.z0 || i >= map.x0 + side || j >= map.z0 + side)
    if (heights.size > 4*side*side) heights.clear()
  }
  /** Asks `where` and `ground` again, in all of the map or from (x0, z0) to (x1, z1). */
  const refresh = ({ x0 = -Infinity, z0 = -Infinity, x1 = Infinity, z1 = Infinity } = {}) => {
    if (!where || map.x0 !== map.x0) return
    const a = max(map.x0, floor(x0)), b = max(map.z0, floor(z0)), c = min(map.x0 + side, ceil(x1)), d = min(map.z0 + side, ceil(z1))
    if (a >= c || b >= d) return
    ask(a, b, c, d)
    heights.clear()
    forget((i, j) => i >= a && i < c && j >= b && j < d)
    lastView.elements.fill(0)
  }
  const anyIn = (i, j) => {
    const n = map.width, each = 1/cell
    for (let v = 0; v < each; v++) for (let u = 0; u < each; u++) if (cells[2*(((j*each + v) % n + n) % n*n + ((i*each + u) % n + n) % n) + 1]) return true
    return false
  }
  const metre = (i, j) => {
    const key = i + ',' + j
    let m = known.get(key)
    if (m !== undefined) return m
    const middle = where ? 0 : insideOutline(outline, i + .5, j + .5), grows = where ? (x, z) => where(x, z) > .6 : (x, z) => insideOutline(outline, x, z) > .02
    if (where ? !anyIn(i, j) : middle < -.72) m = null
    else {
      const corners = [heightAt(i, j), heightAt(i + 1, j), heightAt(i, j + 1), heightAt(i + 1, j + 1)]
      // The flowers are placed when they are first seen.
      let placed
      const blooming = () => {
        const lists = {}, dotted = [[], [], []], add = (name, full, ...v) => v.forEach((a, k) => (full ? lists[name] ??= [[], [], []] : dotted)[k].push(...a))
        for (const p of flowersIn(mixture, [i, j], settings.seed, waves)) if (middle > .75 || grows(p.x, p.z)) {
          const u = p.x - i, v = p.z - j, y = (corners[0]*(1 - u) + corners[1]*u)*(1 - v) + (corners[2]*(1 - u) + corners[3]*u)*v, tall = standing(p.name, p.tall, settings.height)
          add(p.name, true, [p.x, p.z, p.turn, tall], [y, p.lean, p.size, p.rank], unseen)
          // Under a cap this is also seen close by. Then a wide head is a handful of small ones, each on its own stalk from the same root.
          const wide = flowers[p.name].size, many = capped && wide > .03 ? 7 : 1
          for (let n = 0; n < many; n++) { const a = p.turn + 2.4*n, r = n && p.size*wide*(.62 + .28*(n & 1)); add(p.name, false, [p.x + r*cos(a), p.z + r*sin(a), a, tall*(1 - (many > 1)*(.03 + .012*n))], [y, p.lean, p.size*wide/(many > 1 ? 2.6 : 1), p.rank], linear(flowers[p.name].dot)) }
        }
        return { near: Object.entries(lists).map(([name, l]) => [name, l.map(v => new Float32Array(v))]), far: dotted.map(v => new Float32Array(v)) }
      }
      m = { lie: [i, j, ...tileTurn(i, j, settings.seed)], corners, y: (corners[0] + corners[3])/2, get near() { return (placed ??= blooming()).near }, get far() { return (placed ??= blooming()).far } }
    }
    known.set(key, m)
    return m
  }
  const put = (to, ...values) => { const n = values[0].length/to.data[0].itemSize; if (to.used + n > to.room) return; values.forEach((v, k) => to.data[k].set(v, to.used*to.data[k].itemSize)); to.used += n }
  const view = new Matrix4(), frustum = new Frustum(), ball = new Sphere(new Vector3(), 0), eye = uniforms.grassEye.value, all = [...perLevel, ...Object.values(near), ...dots ? [dots] : []], lastView = new Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
  /** Places the grass round this camera. Cheap when it has not moved. */
  function update(camera) {
    if (!where) upload()
    camera.updateMatrixWorld()
    root.updateWorldMatrix(true, false)
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld)
    if (view.equals(lastView)) return
    lastView.copy(view)
    frustum.setFromProjectionMatrix(view)
    root.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
    if (where) { follow(); upload() }
    for (const to of all) to.used = 0
    if (capped) return updateCapped(camera)
    const reach = range.far
    for (let j = floor(max(map.z0, eye.z - reach)); j < min(map.z0 + map.height*map.cell, eye.z + reach); j++) for (let i = floor(max(map.x0, eye.x - reach)); i < min(map.x0 + map.width*map.cell, eye.x + reach); i++) {
      if (hypot(i + .5 - eye.x, j + .5 - eye.z) > reach + .7) continue
      const m = metre(i, j)
      if (!m) continue
      ball.center.set(i + .5, m.y + settings.height/2, j + .5)
      ball.radius = 1 + settings.height
      if (!frustum.intersectsSphere(ball)) continue
      const away = ball.center.distanceTo(eye), closest = max(0, away - .9)
      if (closest < reach) put(perLevel[range.steps.findLastIndex(from => closest >= from)], m.lie, m.corners)
      if (away < range.plants) for (const [name, list] of m.near) put(near[name], ...list)
      else if (sum && away < reach) put(dots, ...m.far)
    }
    send()
  }
  function send() {
    for (const { mesh, data, used } of all) {
      mesh.geometry.instanceCount = used
      mesh.visible = used > 0
      for (const a of data) { a.clearUpdateRanges(); if (used) { a.addUpdateRange(0, used*a.itemSize); a.needsUpdate = true } }
    }
  }

  const cube = new Box3(), one = [0]
  let level = 0
  function updateCapped(camera) {
    const reach = range.far, seen = [], x = clamp(eye.x, map.x0, map.x0 + map.width*map.cell), z = clamp(eye.z, map.z0, map.z0 + map.height*map.cell), i0 = floor(x), j0 = floor(z), u = x - i0, v = z - j0
    const under = (heightAt(i0, j0)*(1 - u) + heightAt(i0 + 1, j0)*u)*(1 - v) + (heightAt(i0, j0 + 1)*(1 - u) + heightAt(i0 + 1, j0 + 1)*u)*v
    if (Number.isFinite(under)) level = under
    const h = clamp(eye.y - level, eyes[0], eyes.at(-1)), n = min(eyes.length - 2, eyes.findLastIndex(e => h >= e)), t = (h - eyes[n])/(eyes[n + 1] - eyes[n]), plan = [planFor(camera, n), planFor(camera, n + 1)], blooms = plan[0].blooms + (plan[1].blooms - plan[0].blooms)*t, full = wholeHere(plan)
    for (let j = floor(max(map.z0, eye.z - reach)); j < min(map.z0 + map.height*map.cell, eye.z + reach); j++) for (let i = floor(max(map.x0, eye.x - reach)); i < min(map.x0 + map.width*map.cell, eye.x + reach); i++) {
      if (hypot(i + .5 - eye.x, j + .5 - eye.z) > reach + .7) continue
      const m = metre(i, j), away = m ? boxAt(cube, i, j, min(...m.corners), max(...m.corners)).away(eye) : reach
      if (away < reach && frustum.intersectsBox(cube)) seen.push([m, away])
    }
    // Hills can show more than level ground. Then all of it is thinned a little.
    let whole = full, flowering = blooms
    const costs = () => seen.reduce((s, [m, d]) => s + chunks(d, whole) + (d < flowering ? m.far[0].length/4*dotSize : 0), 0)
    for (let n = 0; n < 300 && costs() > triangles; n++) { whole *= .99; flowering *= .99 }
    uniforms.grassFar.value.x = whole; uniforms.grassFar.value.w = max(.01, flowering)
    for (const [m, d] of seen) {
      for (let b = 0, end = chunks(d, whole)/capped.each; b < end; b += capped.bunch) { one[0] = b; put(perLevel[0], m.lie, m.corners, one) }
      if (dots && d < flowering) put(dots, ...m.far)
    }
    send()
  }

  const above = grassPicture(settings, tile, tint !== undefined ? 128 : detail === 'full' ? 512 : 256), picture = pictureMap(above), groundMaterial = new MeshStandardMaterial({ name: 'Grass ground', map: picture, roughness: 1 })
  const bloomColour = Object.entries(mixture).reduce((s, [name, n]) => { const c = linear(flowers[name].dot), part = n*PI*flowers[name].size**2; return [s[0] + c[0]*part, s[1] + c[1]*part, s[2] + c[2]*part, s[3] + part] }, [0, 0, 0, 0])
  groundMaterial.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, { grassMud: { value: new Vector3(...mud) }, grassBloom: { value: new Vector4(...bloomColour) }, grassFrame: { value: root.matrixWorld }, grassSide: { value: new Vector3(...above.side.map((v, c) => v/above.mean[c])) } })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 grassFrame; varying vec3 grassHere;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ngrassHere = (inverse(grassFrame)*modelMatrix*vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D grassMap; uniform vec4 grassArea, grassSize, grassFar, grassBloom; uniform vec3 grassEye, grassStraw, grassSide, grassMud; varying vec3 grassHere;\n${wavesGLSL}
      ${lay ? pars : ''}
      vec3 grassLay(vec2 foot) { ${lay ?? 'return vec3(0.);'} }`)
      .replace('#include <map_fragment>', `
        vec2 here = grassHere.xz;
        // The same picture twice, turned and scaled, so that no square metre is seen to repeat.
        vec3 above = mix(texture2D(map, here).rgb, texture2D(map, mat2(.79, .61, -.61, .79)*here*.731 + .37).rgb, smoothstep(-.25, .25, grassWaves(here*.9 + 7.)));
        float v = texture2D(grassMap, (here - grassArea.xy)*grassArea.zw).r, away = distance(grassEye, grassHere), wave = grassWaves(here), far = smoothstep(grassFar.y*.25, grassFar.y, away);
        float stands = v*grassSize.y;
        above *= 1. + .13*wave;
        // Bitten grass is paler and lets the soil show.
        above = mix(mix(above, grassStraw*.5, .3), above, smoothstep(0., .7, v));
        above *= mix(1. - (1. - grassSize.z)*.75*smoothstep(.02, .25, stands), 1., far);
        // Far away it is seen from the side, where the lit tops hide what is below them.
        above *= mix(vec3(1.), grassSide, far*(1. - clamp(dot(normalize(grassEye - grassHere), vec3(0., 1., 0.)), 0., 1.))*min(1., v*1.5));
        above = mix(above, grassBloom.rgb/max(grassBloom.a, 1e-6), min(.5, grassBloom.a*1.6)*far*smoothstep(.6, .9, v));
        vec3 lay = grassLay(here);
        // Where many have walked there is earth, and grass that lies away from you shines.
        above = mix(above*(1. - .4*length(lay.xy))*(1. + .22*dot(lay.xy, here - grassEye.xz)/max(.01, away)), grassMud, smoothstep(.1, .75, lay.z));
        diffuseColor.rgb *= above;`)
  }
  groundMaterial.customProgramCacheKey = () => 'grassGround' + lay + (lay ? pars : '')
  /** Gives the grass this colour, as the app's own ground has below it. Blades have it as they are seen by someone who stands there. */
  const tinted = colour => { const wanted = new Color(colour).toArray(); for (const [m, own] of [[bladeMaterial, above.side], [groundMaterial, above.mean]]) m.color.setRGB(...own.map((v, c) => min(4, wanted[c]/v))) }
  if (tint !== undefined) tinted(tint)
  /** What a picture takes to draw now: triangles and draws. */
  const cost = () => all.reduce((s, { mesh, used }) => ({ triangles: s.triangles + used*mesh.geometry.index.count/3, draws: s.draws + (used > 0) }), { triangles: 0, draws: 0 })
  const metres = to => { if (!(to >= 0)) throw RangeError('Invalid length: ' + to); return min(1, to/settings.top) }
  return {
    root, settings: { ...settings, flowers: mixture }, ground: { material: groundMaterial }, uniforms, update, cost, refresh, tint: tinted,
    // Where the host says how long the grass is, the host keeps what has been bitten and mown.
    ...!where && {
      length: map,
      /** Bitten round a point down to `to` metres. Returns what was eaten, in square metres of full grass. */
      graze: (x, z, radius = .09, to = .02) => map.cut(x, z, radius, metres(to)),
      /** Mown along a line to `to` metres. */
      mow: (from, until, width = .5, to = .04) => map.mow(from, until, width/2, metres(to)),
      grow: amount => map.grow(amount)
    },
    dispose() { for (const { mesh } of all) mesh.geometry.dispose(); for (const o of [bladeMaterial, plantMaterial, groundMaterial, picture, lengths, ...capped ? [capped.table] : []]) o.dispose() }
  }
}
