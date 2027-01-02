import { BufferAttribute, BufferGeometry, Color, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three'
import { grass } from './grass.js'
import { random } from './noise.js'
import { around, drift, driftOf, grain, grainCells, grainSize, look, rings, thin } from './snow-look.js'
import { groundTracks, snowField } from './track-ground.js'
import { feet, footLength, fromHalf, shoeLength, sinks, trackLog, trackWindow, treads, wheels } from './track-map.js'
import { riders, trail, walkers } from './track-gaits.js'

export { feet, footLength, groundTracks, riders, shoeLength, sinks, snowField, trackLog, trackWindow, trail, treads, walkers, wheels }

// Tracks in snow and grass: feet, paws, hooves and tyres. `tracks` makes a piece to look at or save. In a running app
// `groundTracks` remembers what has pressed the ground, `snowField` lays snow with the tracks in it and `grassField` lies
// down where they say. All of them read the same map. Metres.

const { ceil, floor, hypot, max, min, round } = Math
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a)/(b - a)); return t*t*(3 - 2*t) }
const linear = hex => new Color(hex).toArray()
/** Flat winter grass and earth, where no snow is left. */
const under = [0x5d5a38, 0x767046].map(linear)

export const levels = { full: { step: .007, picture: 512 }, light: { step: .016, picture: 256 } }
/** What may be walked on. Long grass stays down for longer. `rise` is in seconds: see trackLog. */
export const surfaces = { snow: {}, lawn: { type: 'lawn', rise: 1800 }, long: { type: 'long', rise: 14400 }, meadow: { type: 'meadow', rise: 9000 } }
/** Who may have gone by: what each leaves, and how long its print is. */
export const passers = {
  boots: { by: 'shoe', tread: 'boot' }, trainers: { by: 'shoe', tread: 'trainer', length: shoeLength(39) }, sneakers: { by: 'shoe', tread: 'sneaker', length: shoeLength(37) }, shoes: { by: 'shoe', tread: 'dress' }, childBoots: { by: 'shoe', tread: 'boot', length: shoeLength(27) }, bareFeet: { by: 'bareFoot' },
  cat: { by: 'cat' }, dog: { by: 'dog' }, hedgehog: { by: 'hedgehog' }, squirrel: { by: 'squirrel' }, duck: { by: 'duck' }, bird: { by: 'bird' }, pony: { by: 'pony' }, bicycle: { by: 'bicycle' }, escooter: { by: 'escooter' }, car: { by: 'car' }
}
const choice = (v, name, list) => { if (!Object.hasOwn(list, v)) throw RangeError(`Invalid ${name}: ${v}`) }
const range = (v, name, low, high, whole) => { if (!Number.isFinite(v) || v < low || v > high || whole && !Number.isInteger(v)) throw RangeError(`Invalid ${name}: ${v}`) }

/** The ways that `passes` of them take over a piece, side by side or each in its own direction. */
function ways(by, size, passes, bend, seed) {
  const rnd = random(seed*31 + 5), list = [], far = size*.5 + ({ bicycle: 1.5, escooter: 1.4, car: 3.1 }[by] ?? .9)
  for (let n = 0; n < passes; n++) {
    const back = n % 2 === 1 && rnd() > .3, aside = (by === 'car' ? .76 : 0) + (n ? (rnd() - .5)*size*.5 : 0), b = bend*size*.6*(rnd() > .5 && n ? -1 : 1), way = [-far, -far/3, far/3, far].map(z => [aside + b*(1 - (z/far)**2*1.6) - b*.35 + (n ? (rnd() - .5)*.12 : 0), z])
    list.push(back && by !== 'car' ? way.reverse() : way)
  }
  return list
}

/**
 * A square piece of ground that somebody has crossed, standing on Y=0. Returns root, the log with its marks, and
 * `refresh()`, which shows what has happened in the log since. `walk(part)` lays as much of the tracks, 0–1.
 *
 * In snow, `snow` is how deep it lay, `fallen` what has fallen since and `melted` what has melted. In grass, `wet` is how soft
 * the ground is and `hours` how long ago it was.
 */
export function tracks({ surface = 'snow', by = 'boots', snow = .07, fallen = 0, melted = 0, wet = .3, hours = 0, passes = 1, bend = .15, size = 1.4, seed = 1, detail = 'full', ...rest } = {}) {
  const extra = Object.keys(rest)[0]
  if (extra) throw RangeError('Unknown option: ' + extra)
  choice(surface, 'surface', surfaces); choice(by, 'by', passers); choice(detail, 'detail', levels)
  range(snow, 'snow', .004, .3); range(fallen, 'fallen', 0, .1); range(melted, 'melted', 0, .1); range(wet, 'wet', 0, 1); range(hours, 'hours', 0, 48); range(passes, 'passes', 0, 40, true); range(bend, 'bend', 0, 1); range(size, 'size', .5, 2); range(seed, 'seed', 0, 9999, true)
  const inSnow = surface === 'snow', level = levels[detail], N = inSnow ? level.picture : 256, cell = size/(N - 32), log = trackLog(inSnow ? { snow } : { wet, rise: surfaces[surface].rise }), map = trackWindow(log, { cells: N, cell }), who = passers[by]
  const all = ways(who.by, size, passes, bend, seed).flatMap((points, n) => trail({ ...who, points, seed: seed*97 + n, name: 'w' + n + '-' })).map(([, lay]) => lay), start = log.save()
  const body = inSnow ? snowPiece(log, map, size, level) : grassPiece(map, { type: surfaces[surface].type, size, seed, detail })
  let laid = 0, shown = -1, clock = -1, whole = -1, since = 0
  const after = () => { if (!inSnow) log.tick(log.time + hours*3600); if (inSnow && fallen) log.change({ snow: fallen }); if (inSnow && melted) log.change({ melt: melted }) }
  const refresh = () => { if (shown === log.version && clock === log.time) return; shown = log.version; clock = log.time; map.pass(); body.shape() }
  /** Lays the first `part` of the marks, 0–1, on untouched ground. Time and weather pass when all of them are there. */
  const walk = part => {
    const n = round(clamp(part)*all.length)
    if (n === all.length && whole === log.version && since === log.time) return
    if (n < laid || laid === all.length) { log.load(start); laid = 0 }
    while (laid < n) all[laid++](log)
    if (laid === all.length) { after(); whole = log.version; since = log.time }
    refresh()
  }
  walk(1)
  body.root.name = 'Tracks'
  return { root: body.root, log, map, refresh, walk, who, settings: { surface, by, snow, fallen, melted, wet, hours, passes, size } }
}

/** Grass that lies down where the map says. */
function grassPiece(map, options) {
  let tall = 1
  const half = options.size/2, piece = grass({ ...options, lay: (x, z) => {
    const [, u, v, worn] = map.at(x, z), p = hypot(u, v)
    if (p < .01) return [0, 0, worn]
    // Long blades do not lie out over the edge.
    const room = min(u ? (half*Math.sign(u) - x)/u : 9, v ? (half*Math.sign(v) - z)/v : 9)*p, k = tall > .1 ? smooth(-.1, 1, room/tall) : 1
    return [u*k, v*k, worn]
  } })
  tall = piece.settings.height
  return { root: piece.root, shape: () => piece.refresh(true) }
}

/** Snow as a solid slab with the map's tracks in its top. */
function snowPiece(log, map, size, level) {
  const { cells: N, cell } = map
  const colours = new Uint8Array(4*N*N), normals = new Uint8Array(4*N*N), roughs = new Uint8Array(4*N*N), picture = (data, name, colour) => {
    const t = new DataTexture(data, N, N)
    t.name = name; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8
    if (colour) t.colorSpace = SRGBColorSpace
    return t
  }
  const pictures = [picture(colours, 'Snow', true), picture(normals, 'Snow relief'), picture(roughs, 'Snow shine')]
  const steps = ceil(size/level.step), geometry = new BufferGeometry(), count = (steps + 1)**2, position = new Float32Array(3*(count + 8*(steps + 1))), normal = new Float32Array(position.length), uv = new Float32Array(position.length/3*2), tangent = new Float32Array(position.length/3*4), index = []
  const rim = (i, s) => [[i, 0], [steps, i], [steps - i, steps], [0, steps - i]][s]
  for (let j = 0; j <= steps; j++) for (let i = 0; i <= steps; i++) {
    const k = j*(steps + 1) + i, x = size*(i/steps - .5), z = size*(j/steps - .5)
    position[3*k] = x; position[3*k + 2] = z; normal[3*k + 1] = 1; tangent[4*k] = 1; tangent[4*k + 3] = -1; uv[2*k] = x/cell/N + .5; uv[2*k + 1] = z/cell/N + .5
    if (i && j) { const a = k - steps - 2; (i + j) % 2 ? index.push(a, k - 1, a + 1, a + 1, k - 1, k) : index.push(a, k - 1, k, a, k, a + 1) }
  }
  for (let s = 0; s < 4; s++) for (let i = 0; i <= steps; i++) for (const low of [0, 1]) {
    const k = count + (s*(steps + 1) + i)*2 + low, [p, q] = rim(i, s), from = q*(steps + 1) + p
    position[3*k] = position[3*from]; position[3*k + 2] = position[3*from + 2]; normal.set([[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][s], 3*k); tangent.set(s % 2 ? [0, 0, 1, 1] : [1, 0, 0, 1], 4*k); uv[2*k] = uv[2*from]; uv[2*k + 1] = uv[2*from + 1]
    if (i && low) index.push(k - 3, k - 1, k - 2, k - 1, k, k - 2)
  }
  for (const [name, array, w] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['tangent', tangent, 4]]) geometry.setAttribute(name, new BufferAttribute(array, w))
  // The relief is drawn for the top. The sides are cut snow, and a picture with no relief of their own suits them.
  const topCount = 6*steps*steps
  geometry.setIndex(index)
  geometry.addGroup(0, topCount, 0); geometry.addGroup(topCount, index.length - topCount, 1)
  const material = new MeshStandardMaterial({ name: 'Snow', map: pictures[0], normalMap: pictures[1], roughnessMap: pictures[2], metalnessMap: pictures[2], metalness: 0, roughness: 1 }), cut = new MeshStandardMaterial({ name: 'Cut snow', color: new Color(...look.fresh).multiplyScalar(.96), roughness: .95 })
  const mesh = new Mesh(geometry, [material, cut]), root = new Group(), fine = grain(), heights = new Float32Array(N*N), [earth, straw] = under
  mesh.name = 'Snow'; mesh.castShadow = mesh.receiveShadow = true
  root.add(mesh)

  let last = -1
  /** Draws what has changed: everything when the depth has, and else round the new marks. */
  function shape() {
    const deep = log.deepAt(0, 0), side = N/32, reaches = ceil(rings.at(-1)[0]/cell) + 2
    let i0 = 0, j0 = 0, i1 = N, j1 = N
    if (deep === last) {
      i0 = j0 = N; i1 = j1 = 0
      for (let b = 0; b < map.dirty.length; b++) if (map.dirty[b]) { const i = (b % side*32 + N/2) % N, j = (floor(b/side)*32 + N/2) % N; i0 = min(i0, i); j0 = min(j0, j); i1 = max(i1, i + 32); j1 = max(j1, j + 32) }
      if (i1 <= i0) return
    }
    last = deep
    map.dirty.fill(0)
    const wavy = driftOf(deep), at = (i, j) => heights[clamp(j, 0, N - 1)*N + clamp(i, 0, N - 1)]
    // Window cells lie from -N/2, which wraps to the middle of its picture.
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const k = 4*(((j + N/2) % N)*N + (i + N/2) % N), x = (i - N/2 + .5)*cell, z = (j - N/2 + .5)*cell, up = fromHalf(map.data[k])
      heights[j*N + i] = max(0, deep + up + wavy*drift(x, z)*(1 - fromHalf(map.data[k + 3])))
    }
    const reach = rings.map(([r, w]) => [max(1, round(r/cell)), r, w]), g = (i, j) => fine[j % grainCells*grainCells + i % grainCells], per = cell*grainCells/grainSize
    for (let j = max(0, j0 - reaches); j < min(N, j1 + reaches); j++) for (let i = max(0, i0 - reaches); i < min(N, i1 + reaches); i++) {
      const n = j*N + i, k = 4*(((j + N/2) % N)*N + (i + N/2) % N), h = heights[n], worn = fromHalf(map.data[k + 3]), x = i*per | 0, z = j*per | 0
      let hollow = 0
      for (const [c, r, w] of reach) { let s = 0; for (const [a, b] of around) s += clamp((at(i + round(a*c), j + round(b*c)) - h)/r, 0, 1.6); hollow += w*s/8 }
      const bare = 1 - smooth(...thin, h), rough = .0009*(1 - .6*worn)*(1 - bare) + .0016*bare, dx = (at(i + 1, j) - at(i - 1, j))/2/cell + rough*(g(x + 1, z) - g(x + grainCells - 1, z))/.005, dz = (at(i, j + 1) - at(i, j - 1))/2/cell + rough*(g(x, z + 1) - g(x, z + grainCells - 1))/.005, l = hypot(dx, 1, dz)
      normals[4*n] = 127.5*(1 - dx/l); normals[4*n + 1] = 127.5*(1 - dz/l); normals[4*n + 2] = 127.5*(1 + 1/l); normals[4*n + 3] = 255
      const shade = clamp(1.5*hollow), mix = .5 + .5*g(x*2, z*2)
      for (let c = 0; c < 3; c++) {
        const white = (look.fresh[c] + (look.packed[c] - look.fresh[c])*clamp(worn*1.1))*(1 + (look.hollow[c] - 1)*shade), v = white + ((earth[c] + (straw[c] - earth[c])*mix)*(1 - .5*shade) - white)*bare
        colours[4*n + c] = round(255*(v < .0031308 ? 12.92*v : 1.055*v**(1/2.4) - .055))
      }
      colours[4*n + 3] = 255
      roughs[4*n] = roughs[4*n + 2] = 0; roughs[4*n + 3] = 255
      roughs[4*n + 1] = 255*(look.rough + (look.shiny - look.rough)*smooth(.3, .95, worn)*(1 - bare) + .03*bare)
    }
    for (const t of pictures) t.needsUpdate = true
    const top = (x, z) => { const u = x/cell + N/2 - .5, v = z/cell + N/2 - .5, i = floor(u), j = floor(v), s = u - i, t = v - j; return (at(i, j)*(1 - s) + at(i + 1, j)*s)*(1 - t) + (at(i, j + 1)*(1 - s) + at(i + 1, j + 1)*s)*t }
    for (let k = 0; k < count; k++) position[3*k + 1] = top(position[3*k], position[3*k + 2])
    for (let s = 0; s < 4; s++) for (let i = 0; i <= steps; i++) { const k = count + (s*(steps + 1) + i)*2, [p, q] = rim(i, s); position[3*k + 1] = position[3*(q*(steps + 1) + p) + 1]; position[3*k + 4] = 0 }
    geometry.attributes.position.needsUpdate = true
    geometry.computeBoundingBox(); geometry.computeBoundingSphere()
  }
  return { root, shape }
}
