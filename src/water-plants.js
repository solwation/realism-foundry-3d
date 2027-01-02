import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshStandardMaterial, Sphere, Vector3 } from 'three'
import { insideOutline } from './grass-length.js'
import { clamp, linear, mud, smooth, waves } from './grass-parts.js'
import { leafLight } from './leaf-light.js'
import { noise, random } from './noise.js'
import { drain, never } from './steps.js'
import { ownWaterMonth as ownMonth, waterSeasons, waterShape, waterSpecies, waterTints } from './water-plant-shapes.js'

export { waterSeasons, waterSpecies } from './water-plant-shapes.js'

// Plants in and along a river or a pond. `waterPlants` makes a stretch of bank to look at or save, and `waterPlantField`
// puts the same plants where a host's own bed and bank let them grow. Metres, and the current in metres a second.

const { PI, abs, ceil, cos, exp, floor, hypot, max, min, sin, sqrt } = Math, TAU = 2*PI
const names = Object.keys(waterSpecies)
/** How a stem leaves the vertical on its way up: late if it stands, sooner in the water. Also in the shader. */
const bow = { stand: 2, float: 1.4, hang: 1.3 }
/** From afar fewer plants are drawn, and each is wider. */
const fewer = { full: [1, 1], light: [1, 1], far: [.55, 1.3] }

/** What a mixture is called, and what is in it. */
export const waterMixes = { river: () => true, edge: k => k.layer === 'edge', water: k => k.layer !== 'edge' }
function settingsOf({ species = 'river', season = 'summer', month = ownMonth[season], density = 1, height = 1, seed = 1, ...rest } = {}) {
  const extra = Object.keys(rest)[0]
  if (extra) throw RangeError('Unknown option: ' + extra)
  if (!Object.hasOwn(ownMonth, season)) throw RangeError('Invalid season: ' + season)
  if (!Number.isInteger(month) || month < 1 || month > 12) throw RangeError('Invalid month: ' + month)
  if (!(density >= .2 && density <= 2)) throw RangeError('Invalid density: ' + density)
  if (!(height >= .5 && height <= 1.5)) throw RangeError('Invalid height: ' + height)
  if (!Number.isInteger(seed) || seed < 0 || seed > 9999) throw RangeError('Invalid seed: ' + seed)
  let mixture
  if (typeof species === 'object' && species) {
    for (const [name, n] of Object.entries(species)) if (!Object.hasOwn(waterSpecies, name) || !(n >= 0 && n <= 20)) throw RangeError(`Invalid species: ${name} ${n}`)
    mixture = Object.fromEntries(Object.entries(species).filter(([, n]) => n > 0))
  } else if (Object.hasOwn(waterMixes, species)) mixture = Object.fromEntries(names.filter(n => waterMixes[species](waterSpecies[n])).map(n => [n, waterSpecies[n].share]))
  else if (Object.hasOwn(waterSpecies, species)) mixture = { [species]: 1 }
  else throw RangeError('Invalid species: ' + species)
  return { mixture, season, month, density, height, seed }
}

/** One plant's shape in a season: the living lean towards the season's colour, and flowers keep their own. */
function shapeIn(name, detail, form, { season, month }) {
  const shape = waterShape(name, detail, form, month), [tint, much] = waterTints[season]
  if (form === 'green' && much) for (let i = 0; i < shape.on.length; i++) if (!shape.head[i]) for (let c = 0; c < 3; c++) { const v = shape.colour[3*i + c]; shape.colour[3*i + c] = v + (tint[c] - v)*much }
  return shape
}
/** The share of its plants that has a flower or a seed head then. */
const headed = (name, form, month) => form === 'dry' ? .85 : waterSpecies[name].months.includes(month) || name === 'iris' && month > 7 && month < 11 ? { yellowLily: .8, whiteLily: .75, sedge: .7, butterbur: .9 }[name] ?? .88 : 0

/**
 * Where everything stands. Each cell of half a metre asks how deep it is there and how far it is to the water's edge, and
 * the species that like it there share it. Stands are mostly of one kind, for each has its own favourite places.
 */
function* planted({ outline, ground, level, flow, cell, mingled = 1, favour = () => 1, place = (kind, x, z) => [x, z], ...settings }, spent = never) {
  const { mixture, season, month, density, height: taller, seed } = settings, xs = outline.map(p => p[0]), zs = outline.map(p => p[1])
  const x0 = floor(min(...xs)/cell)*cell, z0 = floor(min(...zs)/cell)*cell, nx = ceil((max(...xs) - x0)/cell), nz = ceil((max(...zs) - z0)/cell), w = nx + 1
  if (nx*nz > 400000) throw RangeError('The outline is too large. Divide it')
  const high = new Float32Array(w*(nz + 1)), edge = new Float32Array(high.length).fill(1e6)
  for (let j = 0; j <= nz; j++) {
    if (spent()) yield
    for (let i = 0; i <= nx; i++) { const y = ground(x0 + i*cell, z0 + j*cell) - level(x0 + i*cell, z0 + j*cell); if (!Number.isFinite(y)) throw RangeError('Invalid ground or level'); high[j*w + i] = y }
  }
  // Metres to the water's edge, from where the ground crosses the surface and on over the grid in two sweeps.
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) for (const [a, b] of [[1, 0], [0, 1]]) if (i + a <= nx && j + b <= nz) {
    const k = j*w + i, n = k + a + b*w, p = high[k], q = high[n]
    if (p < 0 !== q < 0) { const t = p/(p - q); edge[k] = min(edge[k], t*cell); edge[n] = min(edge[n], (1 - t)*cell) }
  }
  const sweep = (j, i, s) => { const k = j*w + i; for (const [a, b] of [[-s, 0], [0, -s], [-s, -s], [s, -s]]) if (i + a >= 0 && i + a <= nx && j + b >= 0 && j + b <= nz) edge[k] = min(edge[k], edge[k + a + b*w] + cell*hypot(a, b)) }
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) sweep(j, i, 1)
  for (let j = nz; j >= 0; j--) for (let i = nx; i >= 0; i--) sweep(j, i, -1)
  const read = (grid, x, z) => { const u = clamp((x - x0)/cell, 0, nx), v = clamp((z - z0)/cell, 0, nz), i = min(nx - 1, floor(u)), j = min(nz - 1, floor(v)), k = j*w + i, a = u - i, b = v - j; return (grid[k]*(1 - a) + grid[k + 1]*a)*(1 - b) + (grid[k + w]*(1 - a) + grid[k + w + 1]*a)*b }
  /** The current there. Near the bank and among the reeds the water hardly moves. */
  const current = (x, z, from) => { const [a, b] = flow(x, z), k = smooth(.1, 1.8, from); return [a*k, b*k] }

  /** How well a species does at this depth, this far from the edge. */
  const suits = (kind, depth, from, speed) => {
    const [low, deep] = kind.depth
    if (depth <= low || depth >= deep) return 0
    let fit = smooth(0, 1, depth < kind.best ? (depth - low)/(kind.best - low)*1.6 : (deep - depth)/(deep - kind.best)*1.6)
    if (depth < 0) fit *= 1 - smooth(kind.bank*.7, kind.bank, from)
    if (kind.still) fit *= 1 - smooth(.02, .09, speed)
    return fit
  }
  const plants = [], list = Object.entries(mixture).map(([name, share]) => ({ name, share, kind: waterSpecies[name], year: waterSeasons[name][season], at: names.indexOf(name) }))
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (spent()) yield
    const x = x0 + (i + .5)*cell, z = z0 + (j + .5)*cell
    if (insideOutline(outline, x, z) < -cell) continue
    const depth = -read(high, x, z), from = read(edge, x, z), sum = {}
    if (depth < -1.2 || depth < 0 && from > 5) continue
    const speed = hypot(...current(x, z, from))
    const here = list.map(s => { const fit = suits(s.kind, depth, from, speed), liked = fit < .02 ? 1 : favour(s.name, x, z), k = (fit*s.share*liked*exp(2.2/mingled*waves(x*.55*mingled + s.at*7.3 + seed*.37, z*.55*mingled - s.at*3.1)))**2; if (!(liked >= 0 && liked <= 4)) throw RangeError('Invalid favour: ' + liked); sum[s.kind.layer] = (sum[s.kind.layer] ?? 0) + k; return [fit, k, liked] })
    list.forEach(({ name, kind, year, at }, n) => {
      const [fit, k, liked] = here[n]
      if (fit < .02 || !liked) return
      // The host's grid may be finer or coarser, so a plant's chance follows the cell's size.
      const r = random(Math.imul(Math.round(x/cell*2), 73856093) ^ Math.imul(Math.round(z/cell*2), 19349663) ^ Math.imul(seed + 1, 83492791) ^ at*2654435), portion = k/sum[kind.layer], alone = list.length === 1
      const cloud = alone ? 1 : kind.layer === 'edge' ? smooth(.06, .3, portion) : portion*clamp(1 + .9*waves(x*.8 + at, z*.8))
      // A belt in the water has gaps where the bank shows.
      const open = kind.layer === 'edge' && depth > .1 && !alone && mingled === 1 ? smooth(-.45, .05, waves(x*.33 + seed, z*.33)) : 1
      const want = kind.many*density*fit*cloud*open*liked*cell*cell, many = floor(want) + (r() < want % 1 ? 1 : 0)
      for (let m = 0; m < many; m++) {
        const [px, pz] = place(kind, x + (r() - .5)*cell, z + (r() - .5)*cell), rank = r(), pick = r(), a = TAU*r(), v = r(), bloom = r(), tone = r()
        const form = pick < year.green ? 'green' : pick < year.green + (year.dry ?? 0) ? 'dry' : null, y = read(high, px, pz), deep = -y
        if (!form || insideOutline(outline, px, pz) < 0 || deep <= kind.depth[0] || deep >= kind.depth[1]) continue
        const [fx, fz] = current(px, pz, read(edge, px, pz)), run = hypot(fx, fz), dye = .86 + .28*tone
        let height, size, lean
        if (kind.way === 'stand') {
          height = (kind.height[0] + (kind.height[1] - kind.height[0])*v)*taller*(form === 'green' ? year.tall : .82 + .18*tone) + (name === 'reed' ? .5*max(0, deep) : 0)
          size = (height/((kind.height[0] + kind.height[1])/2))**(name === 'butterbur' ? 1 : .6)
          const out = height*(form === 'dry' ? .22 : .07)*(.3 + r())
          lean = [out*cos(a), out*sin(a)]
        } else if (kind.way === 'float') {
          height = deep + .003*rank
          size = (year.size ?? 1)*(.8 + .4*v)
          const drift = kind.still ? 0 : min(.55, 1.3*run)*deep, k = run > 1e-4 ? drift/run : 0
          lean = [fx*k, fz*k]
        } else {
          // As long as it is, it lies over as the current takes it, and trails under the surface where the water is shallow.
          const long = (kind.height[0] + (kind.height[1] - kind.height[0])*v)*taller*year.tall, over = min(.95, run/.5), to = run > .02 ? Math.atan2(fz, fx) + .5*(r() - .5) : a
          height = max(.06, min(long*sqrt(1 - over*over), deep - .05))
          size = .75 + .25*long/((kind.height[0] + kind.height[1])/2)
          const out = sqrt(max(0, long*long - height*height))
          lean = [out*cos(to), out*sin(to)]
        }
        plants.push({ name, form, x: px, z: pz, rank, values: [px, y + level(px, pz), pz, run > .02 && kind.way === 'hang' ? Math.atan2(fz, fx) : TAU*r(), height, size, ...lean, dye*(1 + .06*(v - .5)), dye, dye*(1 - .1*v), (bloom < headed(name, form, month) ? 1 : -1)*(.02 + .96*rank)] })
      }
    })
  }
  return { plants, depth: (x, z) => -read(high, x, z), edge: (x, z) => read(edge, x, z) }
}

const leafy = (name, glow = .4) => leafLight(new MeshStandardMaterial({ name, vertexColors: true, roughness: .62, side: DoubleSide }), glow)
function slab(name, material, draw) {
  const position = [], normal = [], color = [], index = [], put = (p, n, c) => { position.push(...p); normal.push(...n); color.push(...c); return position.length/3 - 1 }
  draw(put, (...v) => index.push(...v))
  const g = new BufferGeometry(), mesh = new Mesh(g, material)
  for (const [key, list] of [['position', position], ['normal', normal], ['color', color]]) g.setAttribute(key, new BufferAttribute(new Float32Array(list), 3))
  g.setIndex(index)
  mesh.name = name
  mesh.receiveShadow = true
  return mesh
}

/**
 * A stretch of river `size` metres along each side: land at the back, the bed down to a good metre in front, and the
 * plants of a season where they grow. The surface is at y = 0. The current goes along +X. `water: false` leaves the
 * water itself out. Everything is ordinary geometry, so it can be saved.
 */
export function waterPlants({ size = 3, flow = .15, detail = 'full', water = true, ...rest } = {}) {
  if (!Object.hasOwn(fewer, detail)) throw RangeError('Invalid detail: ' + detail)
  if (!(size >= 1.5 && size <= 6)) throw RangeError('Invalid size: ' + size)
  if (!(flow >= 0 && flow <= 1)) throw RangeError('Invalid flow: ' + flow)
  const settings = settingsOf(rest), mixed = Object.keys(settings.mixture).length > 1, half = size/2, root = new Group(), base = -1.5
  // What lives in the water and is alone on a small piece has less land and a steeper bed, or the water would be too shallow for them.
  const lone = mixed ? null : waterSpecies[Object.keys(settings.mixture)[0]], small = ['top', 'below'].includes(lone?.layer) ? max(0, 3 - size) : 0, fall = .62*(1 + small/size)
  const shore = x => -.2*size - .15*small + .12*sin(1.3*x + settings.seed), ground = (x, z) => { const t = z - shore(x); return (t < 0 ? .55*(1 - exp(.95*t)) : -1.3*(1 - exp(-fall*t))) + .018*noise(x*5, 3.4, z*5) }
  const grow = more => drain(planted({ outline: [[-half, -half], [half, -half], [half, half], [-half, half]], ground, level: () => 0, flow: () => [flow, 0], cell: .25, mingled: 2, ...settings, density: settings.density*more,
    // A piece shows all it can: the reeds stand to one side, and the lilies have their leaves inside it.
    favour: (name, x) => mixed && name === 'reed' ? smooth(.12, -.2, x/size) : mixed && waterSpecies[name].layer === 'top' ? 1.6 : 1,
    place: (kind, x, z) => kind.layer === 'top' ? [clamp(x, .8 - half, max(.8 - half, half - .8 - min(.55, 1.3*flow))), min(z, half - .75)] : [x, z] })).plants

  // All plants in one mesh. Each is bent and turned here as the shader does it in a running app.
  const shapes = new Map(), [keep, wider] = fewer[detail], inside = ({ name, x, z, values }) => ['edge', 'top'].includes(waterSpecies[name].layer) || abs(x + .5*values[6]) + .5*abs(values[6]) < half - .6*waterSpecies[name].wide && z + max(0, values[7]) < half - .6*waterSpecies[name].wide
  // Someone who asks for one species gets at least one plant of it, in the seasons when it has any.
  let whole = []
  for (let more = 1; more < 100 && !whole.length; more = lone ? more*2 : 100) whole = grow(more).filter(inside)
  const kept = whole.filter(p => p.rank < keep), drawn = kept.length || !lone ? kept : whole.slice(0, 1), made = drawn.map(p => { const key = p.name + p.form; if (!shapes.has(key)) { const s = shapeIn(p.name, detail, p.form, settings); let reach = 0; for (let i = 0; i < s.on.length; i++) reach = max(reach, hypot(s.offset[3*i], s.offset[3*i + 2])); shapes.set(key, { ...s, reach }) } return shapes.get(key) })
  const room = made.reduce((s, m) => s + m.on.length, 0), position = new Float32Array(3*room), normal = new Float32Array(3*room), color = new Uint8Array(4*room).fill(255), index = []
  let at = 0
  drawn.forEach(({ name, values: [x, y, z, turn, height, full, lx, lz, r, g, b, head] }, n) => {
    // A lily near the side of the piece is smaller, so that its leaves stay inside.
    const s = made[n], size = waterSpecies[name].layer === 'top' ? min(full, (half - max(abs(x + lx), z + lz))/s.reach) : full, c = cos(turn), d = sin(turn), power = bow[waterSpecies[name].way], stands = power === 2, sag = stands ? (lx*lx + lz*lz)/max(.05, 2*height) : 0, map = new Int32Array(s.on.length).fill(-1), dye = [r, g, b], k = size*(stands || detail !== 'far' ? 1 : wider)
    const put = i => {
      if (map[i] >= 0) return map[i]
      const t = s.on[i], [ox, oy, oz] = [0, 1, 2].map(a => s.offset[3*i + a]*k*(stands && a !== 1 ? wider : 1)), bend = t**power, nx = s.normal[3*i], nz = s.normal[3*i + 2]
      position.set([x + c*ox - d*oz + lx*bend, y + height*t + oy - sag*t*t, z + d*ox + c*oz + lz*bend], 3*at)
      normal.set([c*nx - d*nz, s.normal[3*i + 1], d*nx + c*nz], 3*at)
      for (let a = 0; a < 3; a++) color[4*at + a] = Math.round(255*clamp(s.colour[3*i + a]*dye[a]))
      return map[i] = at++
    }
    for (let i = 0; i < s.index.length; i += 3) { const [p, q, r] = s.index.subarray(i, i + 3); if (head < 0 && (s.head[p] || s.head[q] || s.head[r])) continue; index.push(put(p), put(q), put(r)) }
  })
  const g = new BufferGeometry(), green = new Mesh(g, leafy('Water plants'))
  g.setAttribute('position', new BufferAttribute(position.slice(0, 3*at), 3))
  g.setAttribute('normal', new BufferAttribute(normal.slice(0, 3*at), 3))
  g.setAttribute('color', new BufferAttribute(color.slice(0, 4*at), 4, true))
  g.setIndex(index)
  green.name = 'Plants'
  green.castShadow = green.receiveShadow = true

  const steps = ceil(size*(detail === 'full' ? 16 : 8)), line = k => size*k/steps - half, silt = linear(0x6d6244), sand = linear(0x8d7d58), turf = linear(settings.season === 'winter' ? 0x77704a : settings.season === 'autumn' ? 0x6a7038 : 0x52692c), soil = linear(0x5d4632), dusty = linear(0x86694b), blend = (a, b, t) => a.map((v, i) => v + (b[i] - v)*t)
  const bed = slab('Ground', new MeshStandardMaterial({ name: 'Ground', vertexColors: true, roughness: 1 }), (put, tri) => {
    for (let j = 0; j <= steps; j++) for (let i = 0; i <= steps; i++) {
      const x = line(i), z = line(j), y = ground(x, z), e = .02, n = [ground(x - e, z) - ground(x + e, z) + .03*noise(x*19, 1.3, z*19), 2*e, ground(x, z - e) - ground(x, z + e) + .03*noise(x*19, 5.6, z*19)], l = hypot(...n), grain = .5 + .5*noise(x*13, 2.4, z*13)
      const c = y > 0 ? blend(mud.map(v => v*1.6), turf, smooth(.03, .2, y + .05*noise(x*7, 4.5, z*7))) : blend(mud.map(v => v*1.5), blend(silt, sand, .5 + .5*noise(x*2.1, 6.4, z*2.1)), smooth(0, .3, -y)), k = put([x, y, z], n.map(v => v/l), c.map(v => v*(.72 + .5*grain)))
      if (i && j) tri(k - steps - 2, k - 1, k - steps - 1, k - steps - 1, k - 1, k)
    }
  })
  const rim = slab('Soil', new MeshStandardMaterial({ name: 'Soil', vertexColors: true, roughness: 1 }), (put, tri) => {
    for (const [ax, az] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) for (let i = 0; i <= steps; i++) for (let low = 0; low < 4; low++) {
      const s = line(i), x = ax*half + az*s, z = az*half - ax*s, top = ground(x, z), y = top + (base - top)*low/3, n = [ax + .5*noise(x*40, low*2.3, z*40), 0, az + .5*noise(z*40, low*2.3, x*40)], l = hypot(...n)
      const k = put([x, y, z], n.map(v => v/l), blend(soil, dusty, .5 + .5*noise(x*25, low*1.7, z*25)).map(v => v*(low ? 1 : .6)))
      if (i && low) tri(k - 5, k - 4, k - 1, k - 1, k - 4, k)
    }
  })
  root.add(bed, rim, green)
  if (water) {
    // The surface, and the water's cut sides where the ground is below it.
    const surface = slab('Water', new MeshStandardMaterial({ name: 'River water', color: 0x5d7358, roughness: .07, transparent: true, opacity: .3, side: DoubleSide, depthWrite: false }), (put, tri) => {
      const white = [1, 1, 1], n = detail === 'full' ? steps : 8
      for (let i = 0; i <= n; i++) for (const k of [0, 1]) { const x = size*i/n - half, v = put([x, 0, k ? half : shore(x) - .03], [0, 1, 0], white); if (i && k) tri(v - 3, v - 2, v - 1, v - 1, v - 2, v) }
      for (const [ax, az] of [[0, 1], [1, 0], [-1, 0]]) for (let i = 0; i <= n; i++) { const s = size*i/n - half, x = ax*half + az*s, z = az*half - ax*s, low = min(0, ground(x, z)); for (const y of [0, low]) { const v = put([x, y, z], [ax, 0, az], white); if (i && y === low && v % 2) tri(v - 3, v - 2, v - 1, v - 1, v - 2, v) } }
    })
    surface.geometry.deleteAttribute('color')
    surface.receiveShadow = false
    surface.renderOrder = 1
    root.add(surface)
  }
  root.name = 'WaterPlants'
  return { root, plants: green, ground, count: Object.fromEntries(Object.keys(settings.mixture).map(n => [n, drawn.filter(p => p.name === n).length])), settings: { ...settings, flow } }
}

const ranges = { full: { full: 3.5, light: 11, far: 90 }, light: { full: 0, light: 5, far: 45 } }, order = ['full', 'light', 'far'], block = 2

/**
 * The plants of a host's own water. `outline` is the edge of the area as [x, z] corners, land and water alike, `ground(x, z)`
 * the height of bed and bank, `level` the surface's height and `flow` the current as [x, z] in metres a second, each of them
 * also as a function of the place. Add `root` to the scene and call `update(camera)` in every frame.
 *
 * `favour(name, x, z)` from 0 to 4 is how much the host wants of a species at a place: 0 keeps it free, and 1 is the usual.
 *
 * A long river is laid in stretches: leave `outline` out and `add(outline)` them one by one, or run `addSteps(outline, spent)`
 * over several frames. Stretches that share an edge meet without a seam, and all of them share meshes and draws.
 *
 * `push` is GLSL for wind and waves: the body of `vec3 plantPush(vec2 foot, float height, float phase, int way)`, which
 * returns how many metres the top moves. `way` is 0 for what stands, 1 for what floats and 2 for what hangs in the water.
 * Its uniforms are in `uniforms`, and are declared in `pars`.
 */
export function waterPlantField({ outline, ground, level = 0, flow = [0, 0], favour, cell = .5, detail = 'full', far, push, pars = '', uniforms = {}, ...rest } = {}) {
  if (typeof ground !== 'function') throw RangeError('The field needs ground(x, z)')
  if (typeof level !== 'function' && !Number.isFinite(level)) throw RangeError('Invalid level: ' + level)
  if (typeof flow !== 'function' && !(Array.isArray(flow) && flow.length === 2 && flow.every(Number.isFinite))) throw RangeError('Invalid flow')
  if (favour !== undefined && typeof favour !== 'function') throw RangeError('favour is a function of the name and the place')
  if (!(cell >= .2 && cell <= 1)) throw RangeError('Invalid cell: ' + cell)
  if (!Object.hasOwn(ranges, detail)) throw RangeError('Invalid detail: ' + detail)
  if (far !== undefined && !(far >= 4 && far <= 300)) throw RangeError('Invalid far: ' + far)
  const settings = settingsOf(rest), range = { ...ranges[detail], far: far ?? ranges[detail].far }
  const water = { ground, level: typeof level === 'function' ? level : () => level, flow: typeof flow === 'function' ? flow : () => flow, favour, cell, ...settings }
  const materials = Object.fromEntries(Object.keys(bow).map((way, n) => {
    const material = leafy('Water plants ' + way), before = material.onBeforeCompile, key = material.customProgramCacheKey
    material.onBeforeCompile = function (shader, renderer) {
      before.call(this, shader, renderer)
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 part; attribute vec4 plant, habit, dye;
        ${pars}
        vec3 plantPush(vec2 foot, float height, float phase, int way) { ${push ?? 'return vec3(0.);'} }`)
        .replace('#include <uv_vertex>', `
        float t = part.x, ca = cos(plant.w), sa = sin(plant.w), bend = pow(t, ${bow[way].toFixed(1)});
        vec3 off = position*habit.y*(part.y > .5 && dye.w < 0. ? 0. : 1.), moved = plantPush(plant.xz, habit.x, abs(dye.w), ${n})*${n === 1 ? 'bend' : 't*t'};
        vec3 plantAt = plant.xyz + vec3(ca*off.x - sa*off.z, off.y + habit.x*t, sa*off.x + ca*off.z) + vec3(habit.z*bend, 0., habit.w*bend) + moved;
        ${n ? '' : 'vec2 over = habit.zw*t*t + moved.xz; plantAt.y -= dot(over, over)/max(.05, 2.*habit.x);'}
        vec3 plantNormal = vec3(ca*normal.x - sa*normal.z, normal.y, sa*normal.x + ca*normal.z);
        #include <uv_vertex>`)
        .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= dye.rgb;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = plantNormal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = plantAt;')
    }
    material.customProgramCacheKey = function () { return key.call(this) + '|waterPlants' + n + push + pars }
    return [way, material]
  }))

  // Squares of two metres are seen or not, near or far, as a whole. In each the plants are in the order they are left out.
  const blocks = [], stretches = [], sown = [], root = new Group(), layers = order.filter(d => range[d] > 0), meshes = {}, all = [], last = new Matrix4().multiplyScalar(0)
  /** Room for `many` plants in a mesh. The old buffers go with the geometry's next `dispose`. */
  function makeRoom(to, many) {
    if (many <= to.room) return
    const g = to.mesh.geometry
    if (to.room) g.dispose()
    to.room = many
    last.multiplyScalar(0)
    to.data = ['plant', 'habit', 'dye'].map(key => { const a = new InstancedBufferAttribute(new Float32Array(4*many), 4); a.setUsage(DynamicDrawUsage); g.setAttribute(key, a); return a })
  }
  function meshesOf(kind) {
    if (meshes[kind]) return meshes[kind]
    const [name, form] = kind.split(' ')
    meshes[kind] = {}
    for (const d of layers) {
      const { offset, normal, colour, on, head, index } = shapeIn(name, d, form, settings), g = new InstancedBufferGeometry(), part = new Float32Array(2*on.length), mesh = new Mesh(g, materials[waterSpecies[name].way])
      on.forEach((v, i) => { part[2*i] = v; part[2*i + 1] = head[i] })
      for (const [key, a, w] of [['position', offset, 3], ['normal', normal, 3], ['color', colour, 3], ['part', part, 2]]) g.setAttribute(key, new BufferAttribute(a, w))
      g.setIndex(new BufferAttribute(index, 1))
      g.instanceCount = 0
      mesh.name = [name, form === 'dry' ? 'Dry' : '', d[0].toUpperCase() + d.slice(1)].join('')
      mesh.frustumCulled = mesh.visible = false
      mesh.receiveShadow = true
      root.add(mesh)
      all.push(meshes[kind][d] = { mesh, data: null, room: 0, many: 0, used: 0 })
    }
    return meshes[kind]
  }
  /** Plants one more stretch, a little at a time. It is seen from the next picture after the last step. */
  function* addSteps(outline, spent = never) {
    if (!Array.isArray(outline) || outline.length < 3 || !outline.flat().every(Number.isFinite)) throw RangeError('An outline needs three corners or more')
    const { plants, depth, edge } = yield* planted({ outline, ...water }, spent), mine = new Map(), kinds = new Map()
    for (const p of plants) {
      const key = floor(p.x/block) + ',' + floor(p.z/block), kind = p.name + ' ' + p.form
      if (!mine.has(key)) mine.set(key, { lists: new Map(), low: Infinity, high: -Infinity, x: (floor(p.x/block) + .5)*block, z: (floor(p.z/block) + .5)*block })
      const b = mine.get(key)
      if (!b.lists.has(kind)) b.lists.set(kind, [])
      b.lists.get(kind).push(p)
      b.low = min(b.low, p.values[1]); b.high = max(b.high, p.values[1] + p.values[4])
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1)
    }
    for (const b of mine.values()) {
      if (spent()) yield
      b.ball = new Sphere(new Vector3(b.x, (b.low + b.high)/2, b.z), hypot(block*.71 + .8, (b.high - b.low)/2 + .2))
      b.packed = [...b.lists].map(([kind, list]) => {
        list.sort((a, c) => a.rank - c.rank)
        const few = list.filter(p => p.rank < fewer.far[0]), pack = (from, wider) => [0, 4, 8].map(k => new Float32Array(from.flatMap(({ values }) => values.slice(k, k + 4).map((v, i) => k + i === 5 ? v*wider : v))))
        return [kind, pack(list, 1), pack(few, fewer.far[1])]
      })
      delete b.lists
    }
    for (const [kind, many] of kinds) {
      if (spent()) yield
      for (const to of Object.values(meshesOf(kind))) { to.many += many; makeRoom(to, to.room ? max(to.many, ceil(to.room*1.5)) : many) }
    }
    blocks.push(...mine.values())
    stretches.push({ outline, depth, edge })
    for (const { name, form, x, z, values } of plants) sown.push({ name, form, x, y: values[1], z, height: values[4] })
    last.multiplyScalar(0)
  }
  /** One empty mesh for each material, so that a host can compile them before the first stretch is laid. */
  function prepare() {
    const ways = new Set(all.map(to => to.mesh.material))
    for (const name of Object.keys(settings.mixture)) {
      const material = materials[waterSpecies[name].way]
      if (ways.has(material)) continue
      ways.add(material)
      for (const to of Object.values(meshesOf(name + ' green'))) makeRoom(to, 1)
    }
  }
  const add = outline => drain(addSteps(outline)), at = (x, z) => stretches.find(s => insideOutline(s.outline, x, z) >= 0) ?? stretches[0]
  if (outline !== undefined) add(outline)
  root.name = 'WaterPlantField'
  const view = new Matrix4(), frustum = new Frustum(), eye = new Vector3()
  /** Places the plants that this camera sees. Cheap when it has not moved. `reach` below 1 draws all three distances nearer, for a slower machine. */
  let held = 1
  function update(camera, reach = 1) {
    if (!(reach > 0 && reach <= 1)) throw RangeError('Invalid reach: ' + reach)
    camera.updateMatrixWorld()
    root.updateWorldMatrix(true, false)
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld)
    if (view.equals(last) && reach === held) return
    held = reach
    last.copy(view)
    frustum.setFromProjectionMatrix(view)
    root.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
    for (const to of all) to.used = 0
    for (const b of blocks) {
      const away = max(0, hypot(b.x - eye.x, b.z - eye.z) - block*.6)
      if (away > range.far*reach || !frustum.intersectsSphere(b.ball)) continue
      const d = layers.find(name => away < range[name]*reach) ?? 'far'
      for (const [kind, near, few] of b.packed) { const to = meshes[kind][d], from = d === 'far' ? few : near; from.forEach((v, k) => to.data[k].set(v, 4*to.used)); to.used += from[0].length/4 }
    }
    for (const { mesh, data, used } of all) {
      mesh.geometry.instanceCount = used
      mesh.visible = used > 0
      for (const a of data) { a.clearUpdateRanges(); if (used) { a.addUpdateRange(0, 4*used); a.needsUpdate = true } }
    }
  }
  return {
    root, update, uniforms, settings, add, addSteps, prepare, plants: sown,
    depth: (x, z) => at(x, z)?.depth(x, z), edge: (x, z) => at(x, z)?.edge(x, z),
    /** What the last picture took. */
    cost: () => all.reduce((s, { mesh, used }) => used ? { triangles: s.triangles + used*mesh.geometry.index.count/3, draws: s.draws + 1 } : s, { triangles: 0, draws: 0 }),
    dispose() { for (const { mesh } of all) mesh.geometry.dispose(); for (const m of Object.values(materials)) m.dispose(); root.removeFromParent() }
  }
}
