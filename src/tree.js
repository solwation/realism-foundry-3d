import { BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'
import { noise } from './noise.js'
import { drain, never } from './steps.js'
import { barkPixels, twigPixels } from './tree-paint.js'
import { branchesOf, clamp, crownOf, growSteps, kinds, lerp, smooth, spraysOf } from './tree-shape.js'

const { ceil, cos, exp, hypot, max, min, PI, round, sin, sqrt } = Math

/** Each level keeps the same skeleton. `cover` is how densely leaves cover the crown, `open` how much they face outwards, `fine` how small a leaf is on its card, `thin` is the thinnest branch in metres, `leaves` the twigs with leaves, `picture` the pixels. */
export const levels = {
  full: { leaves: 8000, cover: 5, open: .8, folds: 1, fine: 1, thin: .009, sides: [16, 9, 5, 3], picture: 1024, bark: 512 },
  light: { leaves: 1900, cover: 5, open: 1.3, folds: 1, fine: .6, thin: .024, sides: [8, 5, 3, 3], picture: 512, bark: 256 },
  far: { leaves: 340, cover: 4.8, open: 2.2, folds: 1, fine: .42, thin: .05, sides: [5, 3, 3, 3], picture: 256, bark: 128 },
  distant: { leaves: 110, cover: 4.6, open: 2.6, folds: 1, fine: .3, thin: .09, sides: [4, 3, 3, 3], picture: 256, bark: 128 }
}
const summer = { maple: 0x6b8f3a, youngMaple: 0x789b40, linden: 0x76983c, oak: 0x64843a, birch: 0x7e9b46, cherry: 0x6a8c3e }
const autumn = { maple: 0xe39a2e, youngMaple: 0xe8862c, linden: 0xe0bc45, oak: 0xa87436, birch: 0xe6bf3c, cherry: 0xd2622f }
/** How a season dresses the twigs: leaf colour, leaf size, the share of twigs with leaves, and how much leaves differ. */
export const seasons = {
  bud: { size: .5, share: .75, colour: () => 0xb4bf52, vary: .12 },
  blossom: { size: .8, share: .95, colour: () => 0xffffff, vary: .05, flowers: true },
  spring: { size: .85, share: 1, colour: k => new Color(summer[k]).lerp(new Color(0xb4cc4c), .5), vary: .1 },
  summer: { size: 1, share: 1, colour: k => summer[k], vary: .12 },
  autumn: { size: 1, share: .8, colour: k => autumn[k], vary: .4 },
  bare: { size: 1.15, share: .45, colour: () => 0x6b5a4c, vary: .1, bare: true }
}

const texture = (pixels, width, height, colour, repeat) => {
  const map = new DataTexture(pixels, width, height)
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  map.anisotropy = 4
  if (colour) map.colorSpace = SRGBColorSpace
  if (repeat) map.wrapS = map.wrapT = RepeatWrapping
  return map
}

// Pictures are made once for each species and size. Every tree gets its own texture of them.
const pictures = new Map()
function* picture(key, make) {
  if (!pictures.has(key)) pictures.set(key, yield* make())
  return pictures.get(key)
}

/**
 * Light through leaves: a side turned from the sun glows a little in the leaf's own colour, and the back of a leaf keeps
 * the crown's soft shading. For a running app. It does not travel in a GLB.
 */
export function leafLight(material, amount = .55, twigs = false) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey
  material.onBeforeCompile = function (shader, renderer) {
    before?.call(this, shader, renderer)
    // Far away a bare twig covers part of a pixel. It then shows in that share of them.
    if (twigs) shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', 'if (diffuseColor.a < .06 + .88*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        vec3 leafTint = vec3(0.);
        void leafDirect(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in PhysicalMaterial m, inout ReflectedLight sum) {
          RE_Direct_Physical(light, p, n, v, c, m, sum);
          sum.directDiffuse += light.color*BRDF_Lambert(leafTint)*${amount.toFixed(3)}*saturate(.35 - dot(n, light.direction));
        }
        #undef RE_Direct
        #define RE_Direct leafDirect`)
      .replace('#include <lights_fragment_begin>', 'leafTint = diffuseColor.rgb*vec3(1.05, 1.1, .6);\n#include <lights_fragment_begin>')
  }
  material.customProgramCacheKey = function () { return key.call(this) + '|leafLight' + amount + twigs }
  return material
}

const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]]
const unit = a => { const l = hypot(...a) || 1; return a.map(v => v/l) }
const geometryOf = ({ P, N, U, C, I, T }) => {
  const g = new BufferGeometry()
  for (const [name, list, size] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3], ['tangent', T, 4]]) if (list) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size))
  g.setIndex(new BufferAttribute(P.length/3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1))
  return g
}

/** Trunk and branches as tubes that start inside what they grow from. */
function* woodSteps(crown, nodes, level, thin, kind, seed, spent) {
  const P = [], N = [], U = [], C = [], I = [], T = level.bark > 128 ? [] : null, { trunk, wide, low, tall } = crown, full = level.fine === 1
  for (const { run, own } of branchesOf(nodes)) {
    if (spent()) yield
    const thick = nodes[run[own]].r
    if (own && thick < thin) continue
    // Places along the run: smoothed, and closer together at the foot of the trunk.
    let line = run.map((i, k) => {
      const n = nodes[i], a = nodes[run[max(own ? 1 : 0, k - 1)]].p, b = nodes[run[min(run.length - 1, k + 1)]].p
      return { p: k && k < run.length - 1 && !(own && k === 1) ? n.p.map((v, j) => v*.5 + (a[j] + b[j])*.25) : n.p, r: own && !k ? thick*1.25 : n.r }
    })
    for (let k = line.length - 2; k > 1; k--) line[k].p = line[k].p.map((v, j) => v*.5 + (line[k - 1].p[j] + line[k + 1].p[j])*.25)
    if (own) {
      const keep = line.findIndex((n, k) => k > 1 && n.r < thin)
      if (keep > 0) line = line.slice(0, keep + 1)
      // A limb swells where it joins.
      if (line.length > 2) line.splice(1, 0, { p: line[0].p.map((v, j) => lerp(v, line[1].p[j], .45)), r: thick*1.12 })
    } else {
      const [a, b] = line, foot = (full ? [.012, .035, .07, .13, .22, .36, .55] : [.06, .22]).map(y => y*crown.height*.1*1.6).filter(y => y < b.p[1]*.9)
      line.splice(1, 0, ...foot.map(y => ({ p: a.p.map((v, j) => lerp(v, b.p[j], y/b.p[1])), r: lerp(a.r, b.r, y/b.p[1]) })))
      const tip = line.findIndex(n => n.r < level.thin*.7)
      if (tip > 0) line = line.slice(0, tip + 1)
      if (!full && level.thin > .03) line = line.filter((n, k) => k < 2 || k % 3 === 0 || k === line.length - 1)
    }
    const r0 = own ? thick : trunk*1.3, sides = level.sides[r0 > .09 ? 0 : r0 > .035 ? 1 : r0 > .014 ? 2 : 3], turns = max(1, round(2*PI*thick/.42)), first = P.length/3
    let side = null, along = own ? .37*run[1] : 0, last = null
    for (const [k, { p, r }] of line.entries()) {
      const a = line[max(0, k - 1)].p, b = line[min(line.length - 1, k + 1)].p, way = unit(b.map((v, j) => v - a[j]))
      if (!own && !k) way.splice(0, 3, 0, 1, 0)
      if (!side) side = unit(cross(way, Math.abs(way[1]) > .9 ? [1, 0, 0] : [0, 1, 0]))
      const dot = side.reduce((t, v, j) => t + v*way[j], 0)
      side = unit(side.map((v, j) => v - way[j]*dot))
      const up = cross(way, side), end = k === line.length - 1
      if (last) along += hypot(...p.map((v, j) => v - last[j]))
      last = p
      // Roots spread at the foot. Higher up the trunk is only a little uneven.
      const y = p[1], flare = own ? 0 : exp(-y/(trunk*2.1)), t = clamp((y - low)/tall), deep = clamp(1 - hypot(p[0], p[2])/max(.1, wide*crown.outline(clamp(t, .05, .95))))
      const dim = (own ? 1 : lerp(1, .78, flare))*lerp(1, .55, smooth(.1, .8, t > 0 ? deep : 0)), twig = smooth(.03, .008, r)
      for (let s = 0; s <= sides; s++) {
        const q = 2*PI*(s % sides)/sides, c = cos(q), d = sin(q), root = flare*(.42 + .5*max(0, noise(c*1.5 + seed, d*1.5, 4))*1.9), uneven = own ? 0 : .07*noise(c*1.4 + seed, d*1.4 + y*1.3, 8)*(1 - flare)
        const R = (end && (own || r < .02) ? 0 : r)*(1 + root + uneven), n = side.map((v, j) => v*c + up[j]*d)
        P.push(...p.map((v, j) => max(j === 1 ? 0 : -Infinity, v + n[j]*R)))
        N.push(...unit(own ? n : n.map((v, j) => v + (j === 1 ? .8*flare : 0))))
        U.push(s/sides*turns, along/.84)
        T?.push(...side.map((v, j) => up[j]*c - v*d), 1)
        // Young twigs are smooth and brown, also on a birch, whose foot is dark and split.
        const base = kind === 'birch' ? [lerp(1, .2, twig), lerp(1, .15, twig), lerp(1, .12, twig)] : [lerp(1, .95, twig), lerp(1, .84, twig), lerp(1, .74, twig)]
        const burnt = kind === 'birch' && !own ? lerp(1, .22, smooth(.1, .5, exp(-y/(trunk*5)) + .25*noise(c*2 + 3, y*3, d*2 + seed))) : 1
        C.push(...base.map(v => v*dim*burnt))
      }
      if (k) for (let s = 0; s < sides; s++) { const a = first + (k - 1)*(sides + 1) + s, b = a + sides + 1; I.push(a, a + 1, b, a + 1, b + 1, b) }
    }
  }
  return geometryOf({ P, N, U, C, I, T })
}

/** Leaves as small curved cards, each a twig from the picture. */
function* leafSteps(crown, sprays, level, season, size, spent) {
  const P = [], N = [], U = [], C = [], I = [], { low, tall } = crown, folds = level.folds
  for (const { at, along, face, size: own, deep, high, cell, hue } of sprays) {
    if (spent()) yield
    const long = size*own, half = long*.5, side = cross(face, along), sag = .2*long, first = P.length/3
    const kind = season.bare ? 3 : cell, u0 = (kind & 1)*.5, v0 = (kind >> 1)*.5, flip = hue < .5 ? 1 : -1
    // The top twigs end at the tree's height,
    at[1] -= max(0, at[1] + max(0, along[1])*long + Math.abs(side[1])*half + .1*long - crown.height)
    // and no twig hangs far below the crown.
    const under = at[1] + min(0, along[1])*long - Math.abs(side[1])*half - .15*long
    at[1] += max(0, low*.55 - under)
    // Light falls off into the crown and towards its underside.
    const shade = lerp(1, .62, smooth(.05, .8, deep))*lerp(.84, 1.04, smooth(0, .8, high)), warm = season.vary*(hue*2 - 1)
    const out = unit([at[0], (at[1] - low - tall*.32)*.9, at[2]])
    for (let k = 0; k <= folds; k++) {
      const t = k/folds, centre = at.map((v, j) => v + along[j]*long*t + face[j]*sag*(t*.6 - t*t)), bow = folds > 1 ? .1*long*sin(PI*min(1, t + .2)) : 0
      for (const s of [-1, 1]) {
        P.push(...centre.map((v, j) => max(j === 1 ? .02 : -Infinity, v + side[j]*half*s - face[j]*bow*.5)))
        N.push(...unit(out.map((v, j) => v*.75 + face[j]*.45 + side[j]*s*.12 + along[j]*(t - .4)*.25)))
        U.push(u0 + .5*t, v0 + .25 + .25*s*flip)
        C.push(shade*(1 + warm*.35), shade*(1 - warm*.55), shade*(1 - warm*.3))
      }
      if (k) { const a = first + 2*k - 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
    }
  }
  return geometryOf({ P, N, U, C: C.map(v => min(1, v)), I })
}

/**
 * A broadleaf tree that stands at the origin, in metres. The same species and seed give the same tree at every level and
 * in every season. `skeleton` lists its limbs, for animals that climb and for wind.
 */
export function tree(options) { return drain(treeSteps(options)) }

/** The same tree in steps, for a host that spreads the work over several frames: see steps.js. */
export function* treeSteps({ species = 'maple', season = 'summer', height = 9, spread = 1, girth = 1, seed = 1, detail = 'full' } = {}, spent = never) {
  for (const [name, value, known] of [['species', species, kinds], ['season', season, seasons], ['detail', detail, levels]]) if (!Object.hasOwn(known, value)) throw RangeError(`Unknown ${name}: ${value}`)
  for (const [name, value, low, high] of [['height', height, 2, 30], ['spread', spread, .6, 1.6], ['girth', girth, .6, 1.8], ['seed', seed, 0, 9999]]) if (!(value >= low && value <= high)) throw RangeError(`${name} must be from ${low} to ${high}`)
  if (!Number.isInteger(seed)) throw RangeError('seed must be a whole number')
  const level = levels[detail], dress = seasons[season], crown = crownOf({ species, seed, height, spread, girth })
  const nodes = yield* growSteps(crown, seed, spent), root = new Group()
  root.name = 'Tree'

  const bark = yield* picture(`bark ${species} ${level.bark}`, () => barkPixels(species, level.bark, spent))
  const wood = new Mesh(yield* woodSteps(crown, nodes, level, level.thin*(dress.bare || season === 'bud' ? .6 : 1), species, seed, spent), new MeshStandardMaterial({
    name: 'Bark', vertexColors: true, roughness: species === 'birch' ? .78 : .95, map: texture(bark.colour.slice(), bark.width, bark.height, true, true),
    ...(level.bark < 256 ? {} : { normalMap: texture(bark.normal.slice(), bark.width, bark.height, false, true) })
  }))
  wood.name = 'Wood'
  root.add(wood)

  // Twigs cover the crown about twice over, whatever their number. Few ones are larger.
  const cover = 4*PI*crown.wide*(crown.tall + crown.wide)/3.2, count = round(level.leaves*dress.share)
  const size = min(sqrt(cover*level.cover/level.leaves), detail === 'full' ? .9 : 9)*dress.size*(dress.bare ? 1.1 : 1), sprays = spraysOf(crown, nodes, seed, count, size, level.open)
  const pixels = yield* picture(`twigs ${species} ${level.picture} ${!!dress.flowers}`, () => twigPixels(species, level.picture, level.fine, !!dress.flowers, spent))
  const leaves = new Mesh(yield* leafSteps(crown, sprays, level, dress, size, spent), leafLight(new MeshStandardMaterial({
    name: 'Leaves', vertexColors: true, color: dress.colour(species), roughness: .82, side: DoubleSide, alphaTest: dress.bare ? .36 : detail === 'full' ? .45 : .35, map: texture(pixels.slice(), level.picture, level.picture, true)
  }), .55, !!dress.bare))
  leaves.material.shadowSide = DoubleSide
  leaves.name = dress.bare ? 'Twigs' : dress.flowers ? 'Flowers' : 'Leaves'
  root.add(leaves)
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true })

  // The last part up to the exact height, a per cent or so.
  const places = [wood, leaves].map(mesh => mesh.geometry.attributes.position)
  let top = 0
  for (const { array } of places) for (let i = 1; i < array.length; i += 3) top = max(top, array[i])
  for (const { array } of places) for (let i = 1; i < array.length; i += 3) if (array[i] > crown.low) array[i] = crown.low + (array[i] - crown.low)*(height - crown.low)/(top - crown.low)

  const limbs = nodes.flatMap((n, i) => n.parent < 0 || n.r < .012 ? [] : [{ from: nodes[n.parent].p, to: n.p, r0: nodes[n.parent].stem && !n.stem ? n.r : nodes[n.parent].r, r1: n.r, trunk: n.stem }])
  // The crown is uneven: nine tenths of its leaves lie within this radius.
  const out = sprays.map(({ at }) => hypot(at[0], at[2])).sort((a, b) => a - b)
  return { root, wood, leaves, skeleton: limbs, crown: { bottom: crown.low, top: height, radius: out[Math.floor(out.length*.9)] } }
}
