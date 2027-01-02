import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, Frustum, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Sphere, SRGBColorSpace, Vector3 } from 'three'
import { leafLight } from './leaf-light.js'
import { scatter } from './scatter.js'
import { drain, never } from './steps.js'
import { farPicture, farPlant, levels, mixtureOf, mixtures, picturesOf, seasons, weedPicture, weedPlant, weeds as kinds } from './weed-parts.js'

// Weeds in gaps, along walls and on ground that nobody tends. Metres, +Y up.
export { kinds as weedKinds, mixtures as weedMixtures, scatter, seasons as weedSeasons }

const { cos, floor, max, min, sin } = Math, variants = 3
const texture = ({ pixels, size }) => {
  const map = new DataTexture(pixels, size, size)
  map.magFilter = LinearFilter; map.minFilter = LinearMipmapLinearFilter; map.generateMipmaps = map.needsUpdate = true; map.anisotropy = 4; map.colorSpace = SRGBColorSpace
  return map
}
// From afar a leaf covers part of a pixel, and `fades` shows it in that share of them, made up for what the thinning takes.
const leafy = (name, map, far, fades) => leafLight(new MeshStandardMaterial({ name, map, vertexColors: true, roughness: .8, side: DoubleSide, alphaTest: far ? .32 : .42, opacity: fades ? 2.1 : 1 }), .5, fades)
const checked = ({ season = 'summer', growth = 1, density = 1, seed = 1 }) => {
  if (!Object.hasOwn(seasons, season)) throw RangeError('Invalid season: ' + season)
  for (const [name, v, a, b] of [['growth', growth, .4, 1.5], ['density', density, .1, 2]]) if (!Number.isFinite(v) || v < a || v > b) throw RangeError(`Invalid ${name}: ${v}`)
  if (!Number.isInteger(seed) || seed < 0 || seed > 9999) throw RangeError('Invalid seed: ' + seed)
  return { season, growth, density, seed }
}

/** The plants and the pictures of a mixture at one level: each kind has a few variants. */
function* grow({ mixture, season, growth, detail }, spent, near) {
  const names = Object.keys(mixture), far = detail === 'far', level = far ? levels.light : levels[detail], picture = near ?? (yield* weedPicture([...new Set(names.flatMap(name => picturesOf(name, season)))], far ? 128 : level.cell, spent)), made = {}
  const plant = (species, variant, at) => weedPlant({ species, season, growth, variant, detail: at })
  if (far) {
    const whole = names.map(name => plant(name, 0, 'full')), seen = yield* farPicture(whole, picture, levels.far.cell, spent)
    names.forEach((name, k) => { const P = farPlant(seen.boxes[k]); made[name] = [{ ...P, uv: P.at }] })
    return { made, picture: seen }
  }
  for (const name of names) {
    made[name] = []
    for (let v = 0; v < (detail === 'full' ? variants : 1); v++) { if (spent()) yield; const P = plant(name, v, detail); made[name].push({ ...P, uv: P.cells.flatMap((cell, i) => picture.place(cell, P.uv[2*i], P.uv[2*i + 1])) }) }
  }
  return { made, picture }
}
const perMetre = (density, season) => name => kinds[name].per*density*(seasons[season].dead ? name === 'groundElder' ? .2 : .6 : 1)

/**
 * A strip of weeds with its middle at the origin: `length` along X and `width` along Z. Everything in it is ordinary
 * geometry, so it can be saved. `places` lists what stands where. Each vertex has `sway`, for `swaying` in palm.js: how
 * many metres it moves and its phase.
 */
export function weeds(options) { return drain(weedSteps(options)) }
export function* weedSteps({ species = 'mixed', length = 1.5, width = .5, detail = 'full', season, growth, density, seed, ...rest } = {}, spent = never) {
  const extra = Object.keys(rest)[0]
  if (extra) throw RangeError('Unknown option: ' + extra)
  const s = checked({ season, growth, density, seed }), mixture = mixtureOf(species)
  if (!Object.hasOwn(levels, detail)) throw RangeError('Invalid detail: ' + detail)
  for (const [name, v, a, b] of [['length', length, .3, 4], ['width', width, .1, 1.5]]) if (!Number.isFinite(v) || v < a || v > b) throw RangeError(`Invalid ${name}: ${v}`)
  const places = scatter({ outline: [[-length/2, -width/2], [length/2, -width/2], [length/2, width/2], [-length/2, width/2]], per: perMetre(s.density, s.season), mixture, patch: .45, seed: s.seed })
  // A small piece always has something in it.
  if (!places.length) places.push({ name: Object.keys(mixture)[0], x: 0, z: 0, turn: 1, size: 1, rank: 0 })
  const { made, picture } = yield* grow({ mixture, ...s, detail }, spent), P = [], N = [], C = [], U = [], I = [], W = []
  for (const { name, x, z, turn, size, rank } of places) {
    if (spent()) yield
    const p = made[name][floor(rank*997) % made[name].length], first = P.length/3, c = cos(turn), d = sin(turn), tone = .88 + .24*(rank*57.3 % 1)
    for (let i = 0; i < p.position.length; i += 3) {
      P.push(x + size*(c*p.position[i] - d*p.position[i + 2]), max(0, size*p.position[i + 1]), z + size*(d*p.position[i] + c*p.position[i + 2]))
      N.push(c*p.normal[i] - d*p.normal[i + 2], p.normal[i + 1], d*p.normal[i] + c*p.normal[i + 2])
      for (let k = 0; k < 3; k++) C.push(min(1, p.colour[i + k]*tone))
    }
    for (const v of p.uv) U.push(v)
    for (let i = 1; i < p.position.length; i += 3) W.push(.07*p.tall*size*min(1, max(0, p.position[i]/p.tall))**1.5, 2.1*x + 1.7*z + 2*rank)
    for (const i of p.index) I.push(first + i)
  }
  const low = P.reduce((m, v, i) => i % 3 === 1 ? min(m, v) : m, Infinity), g = new BufferGeometry()
  for (let i = 1; i < P.length; i += 3) P[i] -= low
  for (const [name, a, n] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['uv', U, 2]]) g.setAttribute(name, new BufferAttribute(new Float32Array(a), n))
  g.setAttribute('sway', new BufferAttribute(new Float32Array(W), 2))
  g.setIndex(new BufferAttribute(P.length/3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1))
  const root = new Group(), plants = new Mesh(g, leafy('Weeds', texture(picture), detail === 'far'))
  root.name = 'Weeds'; plants.name = 'Plants'; plants.castShadow = plants.receiveShadow = true
  root.add(plants)
  return { root, plants, places, settings: { ...s, species: mixture, length, width, detail } }
}

/**
 * Weeds over the ground of a running app, along `lines` or inside an `outline` of [x, z] corners: see `scatter`.
 * `ground(x, z)` gives the height. Add `root` to the scene and call `update(camera)` in every frame.
 * `push` is GLSL for wind and feet: the body of `vec2 grassPush(vec2 foot, float height, float phase)`, the same as for
 * `grassField`, which returns how many metres the top is moved. Its uniforms are in `uniforms`, declared in `pars`.
 */
export function weedField(options) { return drain(weedFieldSteps(options)) }
export function* weedFieldSteps({ species = 'mixed', outline, lines, width, side, where, ground = () => 0, near = 7, mid = 18, far = 60, shadows = true, push, pars = '', uniforms = {}, season, growth, density, seed } = {}, spent = never) {
  const s = checked({ season, growth, density, seed }), mixture = mixtureOf(species), places = scatter({ outline, lines, width, side, where, per: perMetre(s.density, s.season), mixture, seed: s.seed })
  if (!(near >= 0 && mid >= near && far >= mid && far <= 300)) throw RangeError('The distances must rise: near, mid, far')
  const root = new Group(), groups = [], chunks = new Map(), size = 3, materials = []
  root.name = 'WeedField'
  const moved = material => {
    const before = material.onBeforeCompile, key = material.customProgramCacheKey
    if (push) {
      material.onBeforeCompile = function (shader, renderer) {
        before.call(this, shader, renderer)
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${pars}\nattribute float tall;\nvec2 grassPush(vec2 foot, float height, float phase) { ${push} }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec2 weedFoot = instanceMatrix[3].xz, weedX = instanceMatrix[0].xz, weedZ = instanceMatrix[2].xz;
            float weedSize = length(weedX), weedTall = tall*weedSize, weedUp = clamp(position.y/tall, 0., 1.);
            vec2 weedWay = grassPush(weedFoot, weedTall, fract(dot(weedFoot, vec2(7.31, 3.17))))*weedUp*weedUp;
            transformed.xz += vec2(dot(weedWay, weedX), dot(weedWay, weedZ))/(weedSize*weedSize);
            transformed.y -= min(.8*transformed.y, dot(weedWay, weedWay)/max(.02, 2.*weedTall)/weedSize);
          #endif`)
      }
      material.customProgramCacheKey = function () { return key.call(this) + '|weeds' + push + pars }
    }
    materials.push(material)
    return material
  }
  const counts = {}
  for (const p of places) { const v = floor(p.rank*997) % variants; for (const key of [p.name, p.name + v]) counts[key] = (counts[key] ?? 0) + 1; p.variant = v }
  for (const detail of ['full', 'light', 'far']) {
    const { made, picture } = yield* grow({ mixture, ...s, detail }, spent), material = moved(leafy('Weeds ' + detail, texture(picture), detail === 'far', detail === 'far')), list = {}
    for (const [name, plants] of Object.entries(made)) list[name] = plants.map((p, v) => {
      const room = counts[plants.length > 1 ? name + v : name] ?? 0
      if (!room) return null
      const g = new BufferGeometry()
      for (const [key, a, n] of [['position', p.position, 3], ['normal', p.normal, 3], ['color', p.colour, 3], ['uv', p.uv, 2], ['tall', p.cells.map(() => p.tall), 1]]) g.setAttribute(key, new BufferAttribute(new Float32Array(a), n))
      g.setIndex(new BufferAttribute(new Uint16Array(p.index), 1))
      const mesh = new InstancedMesh(g, material, room)
      mesh.name = `${name} ${detail} ${v}`; mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0
      mesh.castShadow = shadows && detail !== 'far'; mesh.receiveShadow = true
      root.add(mesh)
      return mesh
    })
    groups.push(list)
  }
  const m = new Matrix4()
  for (const p of places) {
    const key = floor(p.x/size) + ',' + floor(p.z/size), y = ground(p.x, p.z), c = cos(p.turn)*p.size, d = sin(p.turn)*p.size
    if (!Number.isFinite(y)) continue
    if (!chunks.has(key)) chunks.set(key, { plants: [], ball: new Sphere(new Vector3((floor(p.x/size) + .5)*size, y, (floor(p.z/size) + .5)*size), size*.71 + 1.6) })
    p.y = y; p.matrix = new Float32Array(m.set(c, 0, -d, p.x, 0, p.size, 0, y, d, 0, c, p.z, 0, 0, 0, 1).elements)
    chunks.get(key).plants.push(p)
  }
  for (const c of chunks.values()) c.plants.sort((a, b) => a.rank - b.rank)
  const view = new Matrix4(), last = new Matrix4(), frustum = new Frustum(), eye = new Vector3(), meshes = groups.flatMap(g => Object.values(g).flat().filter(Boolean))
  let fresh = true
  /** Chooses what is drawn for this camera. Cheap when it has not moved. */
  function update(camera) {
    camera.updateMatrixWorld(); root.updateWorldMatrix(true, false)
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld)
    if (!fresh && view.equals(last)) return
    fresh = false; last.copy(view); frustum.setFromProjectionMatrix(view)
    root.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
    for (const mesh of meshes) mesh.count = 0
    for (const { plants, ball } of chunks.values()) {
      const away = max(0, ball.center.distanceTo(eye) - 1.2)
      if (away > far || !frustum.intersectsSphere(ball)) continue
      const level = away < near ? 0 : away < mid ? 1 : 2, keep = level < 2 ? 1 : min(1, (1.7*mid/away)**.8)*(1 - max(0, (away - far*.75)/(far*.25))), grown = level < 2 ? 1 : min(1.6, keep**-.5 || 1)
      for (let k = 0, n = Math.ceil(plants.length*keep); k < n; k++) {
        const p = plants[k], list = groups[level][p.name], mesh = list[list.length > 1 ? p.variant : 0], at = 16*mesh.count++, a = mesh.instanceMatrix.array
        a.set(p.matrix, at)
        if (grown > 1) for (const i of [0, 2, 8, 10]) a[at + i] *= grown
      }
    }
    for (const mesh of meshes) { mesh.visible = mesh.count > 0; const a = mesh.instanceMatrix; a.clearUpdateRanges(); if (mesh.count) { a.addUpdateRange(0, 16*mesh.count); a.needsUpdate = true } }
  }
  return {
    root, places, settings: { ...s, species: mixture }, uniforms, update,
    /** What the picture takes to draw now: triangles and draws, without shadows. */
    cost: () => meshes.reduce((t, mesh) => ({ triangles: t.triangles + mesh.count*mesh.geometry.index.count/3, draws: t.draws + (mesh.count > 0) }), { triangles: 0, draws: 0 }),
    dispose() { for (const mesh of meshes) { mesh.geometry.dispose(); mesh.dispose() } for (const material of materials) { material.map.dispose(); material.dispose() } }
  }
}
