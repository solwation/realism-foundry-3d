import { BufferAttribute, BufferGeometry, Color, DataTexture, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, RepeatWrapping, ShaderChunk, Vector3, Vector4 } from 'three'
import { insideOutline } from './grass-length.js'
import { around, driftGLSL, driftOf, grain, grainCells, grainSize, look, rings, thin } from './snow-look.js'
import { toHalf, trackLog, trackWindow } from './track-map.js'

// Tracks in the ground of a running app. `groundTracks` keeps the marks and draws those round the viewer as two maps, a fine
// one close by and a coarse one further away. `snowField` lays snow that takes its shape from them, and `tracks.grass` lets
// `grassField` lie down where they say. Metres and seconds.

const { abs, ceil, hypot, max, min, round } = Math
const clamp = (v, a = 0, b = 1) => min(b, max(a, v))
/** The maps are [cells, metres for each], the snow's rings are [cells across, metres for each, how many rings]. */
export const ranges = {
  full: { near: [1024, .006], far: [512, .04], rings: [128, .02, 6], share: .12 },
  light: { near: [512, .01], far: [512, .035], rings: [64, .04, 5], share: .06 }
}
const B = 32

/** A map as a texture that is only sent where it has changed. */
function mapTexture(map, name) {
  const t = new DataTexture(map.data, map.cells, map.cells, RGBAFormat, HalfFloatType), across = map.cells/B
  t.name = name
  t.magFilter = t.minFilter = LinearFilter
  t.wrapS = t.wrapT = RepeatWrapping
  t.needsUpdate = true
  map.dirty.fill(0)
  // Until three.js has sent the whole picture once, it must not be told of parts. Older ones always send all of it.
  const parts = typeof t.addUpdateRange === 'function', clear = () => { if (parts) t.clearUpdateRanges() }
  let whole = true
  t.onUpdate = () => { whole = !parts; clear() }
  const send = () => {
    if (!map.changed) return 0
    map.changed = false
    let rows = 0
    // Three.js sends one row of cells at a time, so blocks that lie side by side go together.
    for (let j = 0; j < across; j++) {
      let any = false
      for (let i = 0; i < across; i++) if (map.dirty[j*across + i]) {
        let to = i
        while (to + 1 < across && map.dirty[j*across + to + 1]) to++
        if (!whole) for (let r = 0; r < B; r++) t.addUpdateRange(4*((j*B + r)*map.cells + i*B), 4*B*(to - i + 1))
        any = true; i = to
      }
      rows += any
    }
    map.dirty.fill(0)
    // So many parts cost more than everything, as do those that have waited for a picture that is not drawn.
    if (!whole && (rows > across*.6 || t.updateRanges.length > map.cells)) { whole = true; clear() }
    t.needsUpdate = true
    return rows
  }
  /** Sends everything again, after the graphics card has lost it. */
  const again = () => { whole = true; clear(); t.needsUpdate = true }
  return { texture: t, send, again }
}

/**
 * The marks in the ground round a viewer. Call `update(camera)` in every frame. Stamp, roll and change the weather through
 * `log`, which takes the same options as `trackLog`, or give one that exists.
 */
export function groundTracks({ detail = 'full', log: known, ...rest } = {}) {
  if (!Object.hasOwn(ranges, detail)) throw RangeError('Invalid detail: ' + detail)
  const extra = Object.keys(rest).find(key => !['snow', 'wet', 'rise', 'cover', 'most'].includes(key))
  if (extra) throw RangeError('Unknown option: ' + extra)
  const log = known ?? trackLog(rest), range = ranges[detail], [near, far] = ['near', 'far'].map(k => trackWindow(log, { cells: range[k][0], cell: range[k][1] })), sent = [mapTexture(near, 'Tracks near'), mapTexture(far, 'Tracks far')]
  const place = map => new Vector4(0, 0, 1/(map.cells*map.cell), map.cells*map.cell/2)
  const uniforms = { trackNear: { value: sent[0].texture }, trackFar: { value: sent[1].texture }, trackNearAt: { value: place(near) }, trackFarAt: { value: place(far) }, trackSnow: { value: log.weather.at(-1).deep } }
  const pars = `
    uniform highp sampler2D trackNear, trackFar; uniform vec4 trackNearAt, trackFarAt; uniform float trackSnow;
    // How far the ground is pushed up or down, which way grass lies along X and Z, and how worn or packed it is.
    vec4 trackAt(vec2 p) {
      vec2 n = abs(p - trackNearAt.xy)/trackNearAt.w, f = abs(p - trackFarAt.xy)/trackFarAt.w;
      float a = 1. - smoothstep(.84, .97, max(n.x, n.y)), b = 1. - smoothstep(.8, .97, max(f.x, f.y));
      return mix(textureLod(trackFar, p*trackFarAt.z, 0.)*b, textureLod(trackNear, p*trackNearAt.z, 0.), a);
    }`
  const eye = new Vector3(), ahead = new Vector3(), put = () => { for (const [map, at] of [[near, uniforms.trackNearAt], [far, uniforms.trackFarAt]]) { at.value.x = (map.x0 + map.cells/2)*map.cell; at.value.y = (map.z0 + map.cells/2)*map.cell } }
  const tracks = {
    log, near, far, detail, pars, uniforms,
    /** Draws what is round (x, z), and lets a little of the time and the weather pass over it. */
    look(x, z) {
      near.move(x, z); far.move(x, z); put()
      near.pass(range.share); far.pass(range.share)
      uniforms.trackSnow.value = log.weather.at(-1).deep
      return sent[0].send() + sent[1].send()
    },
    /** The same for where a camera looks: a little in front of it. `root` is what the ground stands in, if it is moved. */
    update(camera, root) {
      eye.setFromMatrixPosition(camera.matrixWorld)
      camera.getWorldDirection(ahead)
      const l = hypot(ahead.x, ahead.z) || 1, half = near.cells*near.cell/2
      eye.x += ahead.x/l*half*.55; eye.z += ahead.z/l*half*.55
      root?.worldToLocal(eye)
      return tracks.look(eye.x, eye.z)
    },
    /** How high snow stands at a point, or how far down its bare ground is pressed (0 or less). For feet and wheels. */
    surface(x, z) { const deep = log.deepAt(x, z), map = abs(x - uniforms.trackNearAt.value.x) < near.cells*near.cell*.45 && abs(z - uniforms.trackNearAt.value.y) < near.cells*near.cell*.45 ? near : far, [up] = map.at(x, z); return deep ? max(0, deep + up) : min(0, up) },
    /** What `grassField` needs to lie down where somebody has been: give it these with its other options. */
    grass: () => ({ lay: 'vec4 m = trackAt(foot); return trackSnow > .001 ? vec3(min(1., 2.2*m.w), 0., 0.) : m.yzw;', pars, uniforms }),
    /** Sends the maps again, for a graphics card that has lost them. */
    resend() { for (const { again } of sent) again() },
    dispose() { near.stop(); far.stop(); for (const { texture } of sent) texture.dispose() }
  }
  put()
  return tracks
}

/** Square rings of triangles, each twice as coarse as the one inside it. Y holds the size of a cell. */
function ringGeometry(across, step, levels) {
  const position = [], index = [], half = across/2
  for (let level = 0; level < levels; level++) {
    const s = step*2**level, base = position.length/3, hole = level ? across/4 - 3 : 0, n = across + 1
    for (let j = 0; j <= across; j++) for (let i = 0; i <= across; i++) position.push(i - half, s, j - half)
    for (let j = 0; j < across; j++) for (let i = 0; i < across; i++) {
      const u = i - half, v = j - half
      if (u >= -hole && u + 1 <= hole && v >= -hole && v + 1 <= hole) continue
      const a = base + j*n + i
      ;(i + j) % 2 ? index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1) : index.push(a, a + n, a + n + 1, a, a + n + 1, a + 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  g.setAttribute('normal', new BufferAttribute(new Int8Array(position.length).map((_, k) => k % 3 === 1 ? 127 : 0), 3, true))
  g.setIndex(index)
  return g
}

let grains
const grainTexture = () => {
  if (grains) return grains
  const a = grain(), n = grainCells
  grains = new DataTexture(Uint8Array.from({ length: 4*n*n }, (_, k) => 127.5 + 127.5*a[k >> 2]), n, n)
  grains.name = 'Grains of snow'
  grains.magFilter = LinearFilter
  grains.minFilter = LinearMipmapLinearFilter
  grains.wrapS = grains.wrapT = RepeatWrapping
  grains.generateMipmaps = grains.needsUpdate = true
  return grains
}

/**
 * Snow over the ground of a running app, as deep as `tracks.log` says. `outline` is its edge as [x, z] corners, `ground(x, z)`
 * gives the height of what it lies on, and the log's `cover(x, z)` where it is ploughed or sheltered. Add `root` to the scene and
 * call `update(camera)` in every frame: it also updates the tracks. Where no snow is left nothing is drawn, so the
 * host's own ground shows.
 */
export function snowField({ tracks, outline, ground = () => 0, cell = .25, ...rest } = {}) {
  const extra = Object.keys(rest)[0]
  if (extra) throw RangeError('Unknown option: ' + extra)
  if (!tracks?.log) throw RangeError('Snow needs tracks: see groundTracks')
  if (!Array.isArray(outline) || outline.length < 3 || !outline.flat().every(Number.isFinite)) throw RangeError('An outline needs three corners or more')
  if (!(cell >= .05 && cell <= 2)) throw RangeError('Invalid cell: ' + cell)
  const { log, detail } = tracks, full = detail === 'full', xs = outline.map(p => p[0]), zs = outline.map(p => p[1]), x0 = min(...xs) - cell, z0 = min(...zs) - cell, width = ceil((max(...xs) + cell - x0)/cell) + 1, height = ceil((max(...zs) + cell - z0)/cell) + 1
  if (width*height > 4e6) throw RangeError('Too large an area for cells of ' + cell)
  // The height is kept as a rough and a fine part, since a half float alone is too coarse for it.
  const cells = new Uint16Array(4*width*height), lie = new DataTexture(cells, width, height, RGBAFormat, HalfFloatType), root = new Group()
  lie.name = 'Ground under snow'
  lie.magFilter = lie.minFilter = LinearFilter
  /** Reads the ground and the cover again, after something has been built, ploughed or roofed. */
  const survey = () => {
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const x = x0 + i*cell, z = z0 + j*cell, y = ground(x, z), rough = round(y*4)/4, k = 4*(j*width + i)
      cells[k] = toHalf(rough); cells[k + 1] = toHalf(y - rough); cells[k + 2] = toHalf(log.cover ? clamp(log.cover(x, z)) : 1); cells[k + 3] = toHalf(clamp(insideOutline(outline, x, z), -1, 1))
    }
    lie.needsUpdate = true
  }
  survey()
  const [across, step, levels] = ranges[detail].rings, uniforms = {
    ...tracks.uniforms, snowLie: { value: lie }, snowArea: { value: new Vector4(x0 - cell/2, z0 - cell/2, 1/(width*cell), 1/(height*cell)) }, snowEye: { value: new Vector3() }, snowDrifts: { value: 0 }, snowGrain: { value: grainTexture() },
    snowFresh: { value: new Color(...look.fresh) }, snowPacked: { value: new Color(...look.packed) }, snowHollow: { value: new Color(...look.hollow) }, snowTexel: { value: tracks.near.cell }
  }
  const common = `
    ${tracks.pars}
    uniform highp sampler2D snowLie; uniform vec4 snowArea; uniform vec3 snowEye; uniform float snowDrifts;
    ${driftGLSL}
    vec4 snowUnder(vec2 p) { return textureLod(snowLie, (p - snowArea.xy)*snowArea.zw, 0.); }
    // How much snow stands on the ground here.
    float snowDepth(vec2 p, vec4 mark, float cover) { float deep = trackSnow*cover; return max(0., deep + max(mark.x, -deep) + snowDrifts*cover*snowDrift(p)*(1. - mark.w)); }`
  const material = new MeshStandardMaterial({ name: 'Snow', roughness: look.rough })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 snowHere;${common}`)
      .replace('#include <begin_vertex>', `
        vec2 snowP = (floor(snowEye.xz/(2.*position.y) + .5)*2. + position.xz)*position.y;
        vec4 snowU = snowUnder(snowP);
        float snowUp = snowDepth(snowP, trackAt(snowP), snowU.z);
        vec3 transformed = vec3(snowP.x, snowU.x + snowU.y + snowUp, snowP.y);
        snowHere = transformed;`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 snowHere; uniform vec3 snowFresh, snowPacked, snowHollow; uniform float snowTexel; uniform sampler2D snowGrain; uniform mat3 normalMatrix;${common}
      float snowTall(vec2 p) { vec4 u = snowUnder(p); return snowDepth(p, trackAt(p), u.z); }
      float snowHash(vec2 p) { vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
      float snowNow; vec3 snowUpright;
      // The walls of a hole shade it, finer than a shadow map can show, and grains that face the sun just right glitter.
      vec3 snowSun(vec3 toLight) {
        vec3 l = normalize(toLight*normalMatrix);
        float away = distance(snowEye, snowHere), lit = 1., run = length(l.xz);
        if (l.y > 0. && away < ${full ? '9.' : '5.'} && run > .05) {
          vec2 way = l.xz/run; float climb = l.y/run, most = min(.16, trackSnow/climb), block = 0.;
          for (int i = 1; i <= ${full ? 9 : 5}; i++) {
            float d = most*pow(float(i)/${full ? '9.' : '5.'}, 1.4);
            vec4 m = trackAt(snowHere.xz + way*d);
            block = max(block, (max(0., trackSnow + max(m.x, -trackSnow)) - snowNow - d*climb)/(.002 + .12*d));
          }
          lit = 1. - smoothstep(0., 1., block)*(1. - smoothstep(${full ? '6., 9.' : '3., 5.'}, away));
        }
        ${full ? `vec2 grainAt = floor(snowHere.xz/.0016); float pick = snowHash(grainAt);
        if (pick > .965 && away < 5.) {
          vec3 facing = normalize(vec3(snowHash(grainAt + 7.) - .5, .55, snowHash(grainAt + 19.) - .5)), view = normalize(snowEye - snowHere);
          lit *= 1. + 14.*smoothstep(.988, 1., dot(facing, normalize(l + view)))*(1. - smoothstep(2., 5., away));
        }` : ''}
        return vec3(lit);
      }`)
      .replace('#include <map_fragment>', `
        vec2 snowP = snowHere.xz;
        vec4 snowU = snowUnder(snowP), snowM = trackAt(snowP);
        float snowFar = distance(snowEye, snowHere);
        snowNow = snowDepth(snowP, snowM, snowU.z);
        vec2 grainUV = snowP/${grainSize.toFixed(3)};
        vec2 turnedUV = mat2(.8, .6, -.6, .8)*grainUV*.37 + .31;
        float g0 = texture2D(snowGrain, grainUV).r;
        // Thin snow ends in crumbs.
        if (snowU.w < 0. || snowNow < ${thin[0].toFixed(4)} + .0022*g0) discard;
        float e = max(snowTexel, snowFar*.0012);
        vec4 snowX = trackAt(snowP + vec2(e, 0.)), snowZ = trackAt(snowP + vec2(0., e)), snowW = trackAt(snowP - vec2(e, 0.)), snowN = trackAt(snowP - vec2(0., e));
        vec2 slope = vec2(snowDepth(snowP + vec2(e, 0.), snowX, snowU.z) - snowDepth(snowP - vec2(e, 0.), snowW, snowU.z), snowDepth(snowP + vec2(0., e), snowZ, snowU.z) - snowDepth(snowP - vec2(0., e), snowN, snowU.z))/(2.*e);
        float w = 1./(2.*snowArea.z*float(textureSize(snowLie, 0).x));
        vec4 ua = snowUnder(snowP + vec2(w, 0.)), ub = snowUnder(snowP - vec2(w, 0.)), uc = snowUnder(snowP + vec2(0., w)), ud = snowUnder(snowP - vec2(0., w));
        slope += vec2(ua.x + ua.y - ub.x - ub.y + trackSnow*(ua.z - ub.z), uc.x + uc.y - ud.x - ud.y + trackSnow*(uc.z - ud.z))/(2.*w);
        float grainy = .0009*(1. - .6*snowM.w)*(1. - smoothstep(4., 14., snowFar))/.0025/2.;
        slope += grainy*vec2(texture2D(snowGrain, grainUV + vec2(${(1/grainCells).toFixed(5)}, 0.)).r - texture2D(snowGrain, grainUV - vec2(${(1/grainCells).toFixed(5)}, 0.)).r, texture2D(snowGrain, grainUV + vec2(0., ${(1/grainCells).toFixed(5)})).r - texture2D(snowGrain, grainUV - vec2(0., ${(1/grainCells).toFixed(5)})).r);
        snowUpright = normalize(vec3(-slope.x, 1., -slope.y));
        float hollow = 0.;
        if (snowFar < ${full ? '8.' : '4.'}) {
          ${rings.slice(full ? 0 : 1).map(([r, weight]) => around.filter((_, i) => full || i % 2 === 0).map(([a, b]) => `hollow += ${(weight/(full ? 8 : 2)).toFixed(4)}*clamp((snowDepth(snowP, trackAt(snowP + vec2(${(a*r).toFixed(4)}, ${(b*r).toFixed(4)})), snowU.z) - snowNow)/${r.toFixed(3)}, 0., 1.6);`).join('\n          ')).join('\n          ')}
          hollow *= 1. - smoothstep(${full ? '5., 8.' : '2.5, 4.'}, snowFar);
        }
        diffuseColor.rgb = mix(snowFresh, snowPacked, clamp(snowM.w*1.1, 0., 1.))*mix(vec3(1.), snowHollow, clamp(1.5*hollow, 0., 1.))*(.97 + .03*texture2D(snowGrain, turnedUV).r);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(roughness, ${look.shiny.toFixed(2)}, smoothstep(.3, .95, snowM.w));`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normalMatrix*snowUpright);')
      // The height map's own shadow goes with each light from the sky.
      .replace('#include <lights_fragment_begin>', () => ShaderChunk.lights_fragment_begin.replace(/get(Directional|Sun)LightInfo\([^;]*;/g, '$& directLight.color *= snowSun(directLight.direction);'))
  }
  material.customProgramCacheKey = () => 'snow-' + detail + tracks.near.cell
  const mesh = new Mesh(ringGeometry(across, step, levels), material)
  mesh.name = 'Snow'
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  root.name = 'SnowField'
  root.add(mesh)
  return {
    root, mesh, material, uniforms, survey,
    update(camera) {
      camera.updateMatrixWorld()
      root.updateWorldMatrix(true, false)
      tracks.update(camera, root)
      const deep = uniforms.trackSnow.value
      mesh.visible = deep > 0
      uniforms.snowDrifts.value = driftOf(deep)
      root.worldToLocal(uniforms.snowEye.value.setFromMatrixPosition(camera.matrixWorld))
    },
    /** Triangles and draws in a picture. */
    cost: () => ({ triangles: mesh.visible ? mesh.geometry.index.count/3 : 0, draws: +mesh.visible }),
    dispose() { mesh.geometry.dispose(); material.dispose(); lie.dispose() }
  }
}
