import { BufferAttribute, BufferGeometry, DoubleSide, Euler, Float32BufferAttribute, Group, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bakedSheen, beechDetail, crispDetail, crustDetail, noise, nutDetail, shellDetail, textileTangents } from './finishes.ts'
import { material } from './materials.js'
import { arc, turn } from './mug.js'
import { HEART, dillCrown, icingText, pegOf, ribbon, shapes } from './snack-shapes.js'
import { glaze as applyGlaze } from './glaze.js'

const known = new Set(['food', 'serving', 'size', 'fill', 'seed', 'finish', 'word', 'ribbon', 'detail'])
const HALF = Math.PI / 2, TAU = 2 * Math.PI
const RIBBONS = { blue: 0x2356a8, red: 0xb3202c, green: 0x2c7a45 }
// Metres. How many there are, how far they may tilt, and the bowl they come in.
const CUP = { radius: .06, height: .0425, foot: .031 }, SMALL = { radius: .047, height: .031, foot: .025 }, DISH = { radius: .09, height: .036, foot: .05, cell: .0024 }, WIDE = { radius: .1, height: .044, foot: .054, cell: .0024 }
const SERVED = {
  crisps: { name: 'Crisps', count: 22, clearance: .0012, tilt: .54, bowl: CUP, spread: .84 },
  nuts: { name: 'Nuts', count: 40, tilt: .5, bowl: SMALL, spread: .9 },
  buns: { name: 'Buns', count: 7, tilt: .35, bowl: DISH, spread: .62 },
  crayfish: { name: 'Crayfish', count: 9, tilt: .2, bowl: WIDE, spread: .5, star: true },
  pretzels: { name: 'Pretzels', count: 2 },
  heart: { name: 'Heart', count: 1 }
}
const COAT = { crisps: .5, nuts: .5, pretzels: .34, heart: .62, buns: .4, crayfish: .3 }
const lerp = (a, b, t) => a + (b - a) * t
const WALL = .0036

/** A thrown bowl with a foot ring. Its line gives [radius, height, normal, normal, shade]. */
function bowlLine({ radius, height, foot }, light) {
  const lip = WALL / 2, steps = light ? 2 : 10, up = height - lip, ring = .0035
  // The wall leaves the foot nearly level and climbs almost upright.
  const wall = (side, k) => {
    const a = HALF * (.1 + .8 * k), n = [Math.sin(a), -Math.cos(a)], span = 1 - Math.cos(HALF * .9), low = Math.sin(HALF * .1), long = Math.sin(HALF * .9) - low
    const r = foot + (radius - lip - foot) * (Math.sin(a) - low) / long, y = ring + (up - ring) * (Math.cos(HALF * .1) - Math.cos(a)) / (span - 1 + Math.cos(HALF * .1))
    // An ellipse's normal, wide in one way and tall in the other.
    const u = n[0] / (radius - foot), w = n[1] / up, l = Math.hypot(u, w)
    return [r + side * lip * u / l, y + side * lip * w / l, side * u / l, side * w / l]
  }
  const list = Array.from({ length: steps + 1 }, (_, i) => i / steps), end = wall(1, 1), tip = Math.atan2(end[3], end[2])
  const inside = list.map(k => wall(-1, k)).reverse(), floor = inside.at(-1)
  const outside = [...light ? [[0, 0, 0, -1, .5], [foot, 0, .7, -.7, .5]] : [[0, .0015, 0, -1, .4], [foot - .006, .0015, 0, -1, .4], [foot - .0045, .0004, -.5, -.86, .5], [foot - .0035, 0, 0, -1, .55], [foot - .0012, 0, 0, -1, .55], [foot - .0003, .0008, .9, -.4, .6]],
    ...list.map(k => [...wall(1, k), .72 + .28 * k])]
  const rim = arc(radius - lip, up, lip, tip, tip + Math.PI, light ? 2 : 8).slice(1, -1).map(p => [...p, 1])
  return [...outside, ...rim, ...inside.map((p, i) => [...p, 1 - .42 * i / inside.length]), ...light ? [] : [[floor[0] * .6, floor[1] - .0003, -.04, 1, .56]], [0, floor[1] - .0005, 0, 1, .55]]
}
function bowlGeometry(line, sides) {
  const g = turn(line, sides, (r, y, u) => [u, y]).deleteAttribute('uv')
  return g.setAttribute('color', new Float32BufferAttribute(line.flatMap(p => Array(sides + 1).fill([p[4], p[4], p[4]]).flat()), 3))
}

/**
 * Drops pieces one by one into a bowl, each where it comes to lie lowest of the places tried.
 * The ground is a height for every cell, so a piece rests on what is under it and never in it. `levels` gets the ground
 * before the first piece and after each.
 */
function heap(line, { radius, cell: step = .0016 }, pieces, { tilt, spread, star, clearance = 0 }, random, levels) {
  const n = Math.ceil(2 * (radius + .05) / step), middle = n / 2, ground = new Float32Array(n * n)
  // The bowl's inside and rim, seen from above.
  const inside = line.slice(line.reduce((best, p, i) => p[1] > line[best][1] ? i : best, 0)).reverse()
  const widest = Math.max(radius, ...inside.map(p => p[0]))
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.hypot(i + .5 - middle, j + .5 - middle) * step
    if (r > widest) continue
    let k = 0
    while (k < inside.length && inside[k][0] < r) k++
    if (k && k < inside.length) { const [a, b] = [inside[k - 1], inside[k]]; ground[j * n + i] = a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0]) }
    else if (r <= radius) ground[j * n + i] = inside.at(-1)[1]
  }
  const centre = Math.floor(middle)
  levels?.push(ground.slice())
  return pieces.map((g, k) => {
    let best = null
    const reach = radius * spread * (1 - .45 * (k / pieces.length) ** 2)
    for (let turnTry = 0; turnTry < (star ? 36 : 14); turnTry++) {
      const lean = tilt * Math.sqrt(random()), way = TAU * random()
      // In a star the heads point out over the rim, one after the other around the dish.
      const out = 2.399963 * k + .5 + .5 * (random() - .5), yaw = star ? -out + .5 * (random() - .5) : TAU * random()
      const pose = new Matrix4().makeRotationFromEuler(star ? new Euler(.3 * (random() - .5), yaw, lerp(-.15, .6, random()), 'YZX') : new Euler(lean * Math.cos(way), yaw, lean * Math.sin(way), 'XZY'))
      const cells = columns(g, pose, g.userData.solid ?? g.index.count, step)
      for (let place = 0; place < (star ? 5 : 14); place++) {
        const a = star ? out : TAU * random(), r = star ? reach * (k < 6 ? .75 + .4 * random() : .45 * random()) : reach * Math.sqrt(random()), dx = Math.round(r * Math.cos(a) / step), dz = Math.round(r * Math.sin(a) / step)
        const { size, i, j, low } = cells, lowest = best ? best.y : Infinity
        let y = 0
        // As soon as it would lie no lower than the best so far, the rest of its cells do not matter.
        for (let c = 0; c < size && y < lowest; c++) {
          const x = i[c] + dx + centre, z = j[c] + dz + centre
          if (x < 0 || z < 0 || x >= n || z >= n) { y = 1; break }
          const rest = ground[z * n + x] - low[c]
          if (rest > y) y = rest
        }
        if (y < lowest) best = { y, dx, dz, pose, cells }
      }
    }
    const { size, i, j, high } = best.cells
    for (let c = 0; c < size; c++) {
      const at = (j[c] + best.dz + centre) * n + i[c] + best.dx + centre
      ground[at] = Math.max(ground[at], high[c] + best.y + clearance)
    }
    levels?.push(ground.slice())
    return best.pose.setPosition(best.dx * step, best.y + .0002, best.dz * step)
  })
}
/** A cloth over a heap: the ground each centimetre, evened out. Something light rests on it. Gives the height at [x, z]. */
function cloth(ground, { radius, cell: step = .0016 }) {
  const n = Math.sqrt(ground.length), wide = .01, share = .5*(step/wide)**2, m = Math.ceil(n * step / wide) + 1, near = (a, i, j) => a[Math.min(m - 1, Math.max(0, j)) * m + Math.min(m - 1, Math.max(0, i))]
  let high = new Float32Array(m * m)
  const mean = new Float32Array(m * m)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const at = Math.round(j * step / wide) * m + Math.round(i * step / wide)
    high[at] = Math.max(high[at], ground[j * n + i])
    mean[at] += share * ground[j * n + i]
  }
  // It sinks in between the claws that stick up.
  high = high.map((h, k) => .8 * h + .4 * mean[k])
  for (let turn = 0; turn < 2; turn++) high = high.map((_, k) => { let sum = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) sum += near(high, k % m + a, Math.floor(k / m) + b) * (2 - Math.abs(a)) * (2 - Math.abs(b)) / 16; return sum })
  return (x, z) => {
    const u = (x + n * step / 2) / wide, w = (z + n * step / 2) / wide, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j
    return (near(high, i, j) * (1 - a) + near(high, i + 1, j) * a) * (1 - b) + (near(high, i, j + 1) * (1 - a) + near(high, i + 1, j + 1) * a) * b
  }
}
// The cells under a turned piece, each with its lowest and highest point there: `size` of them in flat arrays, as a pile tries thousands.
function columns(g, pose, count, step) {
  const { position } = g.attributes, m = position.count, index = g.index.array, X = new Float64Array(m), Y = new Float64Array(m), Z = new Float64Array(m), from = position.array
  // A turn alone, so three products and two sums for each.
  const [ax, ay, az, , bx, by, bz, , cx, cy, cz] = pose.elements
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity
  for (let k = 0; k < m; k++) {
    const x = from[3 * k], y = from[3 * k + 1], z = from[3 * k + 2]
    X[k] = ax * x + bx * y + cx * z; Y[k] = ay * x + by * y + cy * z; Z[k] = az * x + bz * y + cz * z
    const i = Math.floor(X[k] / step), j = Math.floor(Z[k] / step)
    if (i < i0) i0 = i
    if (i > i1) i1 = i
    if (j < j0) j0 = j
    if (j > j1) j1 = j
  }
  // Which cell a square of the grid is, from 1; 0 has nothing in it yet.
  const wide = j1 - j0 + 1, most = (i1 - i0 + 1) * wide, cell = new Int32Array(most), I = new Int16Array(most), J = new Int16Array(most), low = new Float64Array(most), high = new Float64Array(most)
  let size = 0
  const mark = (i, j, y) => {
    const at = (i - i0) * wide + j - j0, c = cell[at] - 1
    if (c < 0) { I[size] = i; J[size] = j; low[size] = high[size] = y; cell[at] = ++size }
    else if (y < low[c]) low[c] = y
    else if (y > high[c]) high[c] = y
  }
  for (let t = 0; t < count; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2], ax = X[a], ay = Y[a], az = Z[a], bx = X[b], by = Y[b], bz = Z[b], cx = X[c], cy = Y[c], cz = Z[c]
    mark(Math.floor(ax / step), Math.floor(az / step), ay)
    mark(Math.floor(bx / step), Math.floor(bz / step), by)
    mark(Math.floor(cx / step), Math.floor(cz / step), cy)
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az)
    if (Math.abs(area) < 1e-12) continue
    const iEnd = Math.floor(Math.max(ax, bx, cx) / step), jFrom = Math.floor(Math.min(az, bz, cz) / step), jEnd = Math.floor(Math.max(az, bz, cz) / step)
    for (let i = Math.floor(Math.min(ax, bx, cx) / step); i <= iEnd; i++) for (let j = jFrom; j <= jEnd; j++) {
      const x = (i + .5) * step, z = (j + .5) * step
      const u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area, w = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area
      if (u >= 0 && w >= 0 && u + w <= 1) mark(i, j, u * ay + w * by + (1 - u - w) * cy)
    }
  }
  return { size, i: I, j: J, low, high }
}

const WOOD = [.43, .2, .078]
/** A turned post with a crossbar and two pegs. Everything on it is one mesh. */
function stand(light) {
  const sides = light ? 10 : 40, parts = []
  // The grain runs along a post from its lathe, and straight across the foot, which is a board.
  const wood = (g, lay, { board, start = 0 } = {}) => {
    const round = g.attributes.uv
    g = g.deleteAttribute('uv')
    const p = g.attributes.position, n = g.attributes.normal, color = [], uv = []
    for (let i = 0; i < p.count; i++) {
      const s = (light ? 1 : .97 + .06 * Math.sin(41 * p.getY(i) + 9 * start)) * (.86 + .14 * n.getY(i))
      color.push(...WOOD.map(c => c * s))
      uv.push(...board ? [p.getX(i) / .11, (p.getZ(i) + .25 * p.getY(i)) / .055] : [start + p.getY(i) / .11, start + round.getX(i)])
    }
    if (!light) g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    parts.push(lay(g.setAttribute('color', new Float32BufferAttribute(color, 3))))
  }
  const profile = (points, round) => points.flatMap(([r, y], i) => {
    const slope = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, (a[0] - b[0]) / l] }
    const a = points[i - 1] && slope(points[i - 1], points[i]), b = points[i + 1] && slope(points[i], points[i + 1])
    if (!a || !b || round) { const [u, w] = [(a ?? b)[0] + (b ?? a)[0], (a ?? b)[1] + (b ?? a)[1]], l = Math.hypot(u, w); return [[r, y, u / l, w / l]] }
    return [[r, y, ...a], [r, y, ...b]]
  })
  const lathe = (points, n = sides) => {
    const line = profile(points, true), g = turn(line, n, (r, y, u) => [u, y]).rotateY(HALF)
    return g
  }
  if (light) wood(lathe([[0, 0], [.06, 0], [.064, .008], [.05, .014], [.0095, .024], [.0075, .19], [.0125, .206], [0, .216]]), g => g)
  else {
    // The post is set into its foot.
    wood(lathe([[0, 0], [.059, 0], [.0605, .0008], [.0615, .0025], [.0645, .0045], [.066, .0075], [.0645, .0105], [.061, .012], [.058, .0125], [.05, .0135], [.03, .0155], [.0185, .0185], [.012, .0205], [0, .0205]]), g => g, { board: true })
    wood(lathe([[.0135, .0195], [.013, .0235], [.0105, .029], [.0118, .0315], [.0118, .0335], [.0098, .036], [.0085, .06], [.0078, .1], [.0078, .16], [.0086, .176], [.0105, .183], [.0112, .187], [.0112, .196], [.0095, .199], [.0085, .2005], [.0105, .204], [.0118, .2085], [.0108, .213], [.007, .2162], [0, .2175]]), g => g, { start: .31 })
  }
  const bar = light ? [[0, -.112], [.0055, -.108], [.0055, .108], [0, .112]] : [[0, -.113], [.004, -.1122], [.0072, -.1095], [.0082, -.106], [.0072, -.1025], [.0052, -.1], [.0058, -.09], [.0062, 0], [.0058, .09], [.0052, .1], [.0072, .1025], [.0082, .106], [.0072, .1095], [.004, .1122], [0, .113]]
  wood(lathe(bar, light ? 6 : 24), g => g.rotateZ(-HALF).translate(0, PEG.y, 0), { start: .6 })
  // The pegs lean up a little, so nothing slides off.
  const peg = light ? [[0, 0], [PEG.r, .001], [PEG.r, .029], [0, .031]] : [[0, 0], [PEG.r, .001], [PEG.r, .0255], [.0036, .0262], [.0046, .028], [.0044, .0302], [.003, .0318], [0, .0323]]
  for (const s of [-1, 1]) wood(lathe(peg, light ? 5 : 18), g => g.rotateX(HALF - PEG.lean).translate(s * PEG.x, PEG.y, 0), { start: .2 + .3 * s })
  return mergeGeometries(parts)
}
const PEG = { x: .0555, y: .19, r: .0028, lean: .12, z: .0125 }

function checked(options) {
  for (const name of Object.keys(options)) if (!known.has(name)) throw RangeError('Unknown option: ' + name)
  const { food = 'crisps', serving = 'dish', size = 1, fill = 1, seed = 571, finish = 'creamware', word = 'Prost', ribbon: colour = 'blue', detail = 'full' } = options
  if (!Object.hasOwn(SERVED, food)) throw RangeError('Expected food: ' + Object.keys(SERVED).join(', '))
  if (!['dish', 'piece'].includes(serving)) throw RangeError('Expected a dish or a piece')
  if (!Number.isFinite(size) || size < .5 || size > 2) throw RangeError('Expected size from 0.5 to 2')
  if (!Number.isFinite(fill) || fill < 0 || fill > 1) throw RangeError('Expected fill from 0 to 1')
  if (!Number.isInteger(seed) || seed < 0 || seed > 65535) throw RangeError('Expected a whole seed from 0 to 65535')
  if (typeof word !== 'string' || word.length > 12) throw RangeError('Expected a word of up to 12 characters')
  if (!Object.hasOwn(RIBBONS, colour)) throw RangeError('Expected ribbon: ' + Object.keys(RIBBONS).join(', '))
  if (!['full', 'light'].includes(detail)) throw RangeError('Expected full or light detail')
  return { food, dish: serving === 'dish', size, served: fill, seed, finish, word: icingText(word), colour, light: detail === 'light' }
}

/** Something to eat, in its bowl or on its stand, or one piece alone. Metres, base centre on the origin, +Y up. */
export function snacks(options = {}) {
  const { food, dish, size, served, seed, finish, word, colour, light } = checked(options)
  const { name, count, bowl } = SERVED[food], shape = shapes[food], root = new Group()
  root.name = 'Snacks'
  const bare = light || dish && !Math.round(served * count), surface = { name: food, vertexColors: true, roughness: COAT[food], metalness: 0 }
  // Boiled crayfish come out of their brine wet. A lye crust shines and the crumb in its cut is matt.
  const coat = food === 'crayfish' && !bare ? new MeshPhysicalMaterial({ ...surface, roughness: .5, specularIntensity: .2, clearcoat: .4, ...shellDetail() }) : new MeshStandardMaterial(surface)
  if (food === 'pretzels' && !bare) {
    Object.assign(coat, crustDetail(), bakedSheen())
    coat.roughnessMap.channel = 1
  }
  if (food === 'buns' && !bare) {
    Object.assign(coat, crustDetail(), bakedSheen())
    coat.normalScale.setScalar(.4)
    coat.roughnessMap.channel = 1
  }
  if (food === 'nuts' && !bare) Object.assign(coat, nutDetail())
  // The light crisp is one sheet.
  if (food === 'crisps') {
    if (light) coat.side = DoubleSide
    else if (!bare) { Object.assign(coat, crispDetail()); coat.normalScale.setScalar(.5) }
  }
  function add(part, geometry, material) {
    const mesh = new Mesh(geometry.scale(size, size, size), material)
    mesh.name = part
    root.add(mesh)
    return mesh
  }
  // Each piece has its own shape, the same one in the bowl, in the hand and for either detail.
  const piece = (i, small = light, packing = false) => {
    const geometry = shape(noise((seed + 1) * 7919 + i * 104729), small, i, { word, packing })
    if (food !== 'heart' && !small) textileTangents(geometry, 0)
    return geometry
  }
  const boxed = g => { g.computeBoundingBox(); return g.boundingBox }

  if (!dish) {
    const g = piece(seed), { min, max } = boxed(g)
    const mesh = add(name, g.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2), coat)
    return { root, food: mesh, count: 1, left: 1, point: root.userData.point = [0, boxed(mesh.geometry).max.y, 0] }
  }

  let places, rough, dill
  const total = count, left = Math.round(served * total)
  if (bowl) {
    const line = bowlLine(bowl, light), random = noise(seed + 1)
    const base = material(finish, { vertexColors: true })
    const vessel = bowlGeometry(line, light ? bowl.radius > .07 ? 20 : 16 : 56)
    applyGlaze(base, vessel, (y, r, up) => {
      if (y > bowl.height - WALL / 2) return [-Math.max(0, up)]
      if (up > 0) return [Math.exp(-Math.abs(r - bowl.foot) / .008)]
      return [0, y < .0005 ? 1 : 0]
    })
    add('Bowl', vessel, base)
    const levels = food === 'crayfish' ? [] : undefined
    // Use the same contact surface at both detail levels. A single sheet
    // reserves clearance for its thickness and the bubbles on both faces.
    rough = Array.from({ length: total }, (_, i) => piece(i, true, true))
    places = heap(bowlLine(bowl, false), bowl, rough, SERVED[food], random, levels)
    // Crowns of dill lie over what is left, each with its stalk across the dish, and sink with it.
    if (levels) {
      const level = n => cloth(levels[n], bowl), under = level(left), rest = p => p.setY(under(p.x, p.z) + .0014 + .0018 * Math.log(1 + Math.exp(p.y / .004)))
      const crowns = [[2.5, .042], [.35, .05], [-1.5, .046]].map(([a, r], i) => {
        const top = [r * Math.cos(a), .01, r * Math.sin(a)], way = a - .9
        return dillCrown(noise(seed * 3 + i), light, [top[0] - .088 * Math.cos(way), 0, top[2] - .088 * Math.sin(way)], top, undefined, rest)
      })
      const at = add('Dill', mergeGeometries(crowns), new MeshStandardMaterial({ name: 'dill', vertexColors: true, roughness: .75 })).geometry, { position } = at.attributes, first = position.array.slice()
      dill = n => {
        const now = level(n)
        for (let i = 0; i < position.count; i++) {
          const x = first[3 * i] / size, z = first[3 * i + 2] / size
          position.setY(i, first[3 * i + 1] + size * (now(x, z) - under(x, z)))
        }
        position.needsUpdate = true
        at.boundingBox = at.boundingSphere = null
      }
    }
  } else if (food === 'pretzels') {
    add('Stand', stand(light), new MeshStandardMaterial({ name: 'beech', vertexColors: true, roughness: light ? .5 : 1, ...!light && beechDetail() }))
    places = [-1, 1].map((s, i) => new Matrix4().compose(new Vector3(s * PEG.x, PEG.y + (PEG.z + .0215) * Math.tan(PEG.lean) - pegOf * .1 + .0007, PEG.z), new Quaternion().setFromEuler(new Euler(HALF, 0, s * .02 * (1 + i))), new Vector3(1, 1, 1)))
  } else {
    places = [new Matrix4().makeRotationX(HALF).setPosition(0, HEART.foot * .2, 0)]
    add('Ribbon', ribbon(.2, light, RIBBONS[colour]), new MeshStandardMaterial({ name: 'ribbon', vertexColors: true, roughness: .55 }))
  }

  const pieces = places.slice(0, left || (food === 'heart' ? 1 : 0)).map((at, i) => ({ at, geometry: light && food !== 'crisps' && rough?.[i] || piece(i) }))
  const parts = pieces.map(({ at, geometry }) => geometry.clone().applyMatrix4(at))
  const ends = [0]
  for (const g of parts) ends.push(ends.at(-1) + g.index.count)
  const mesh = parts.length ? add(name, mergeGeometries(parts), coat) : null
  const tops = parts.map(g => { const { min, max } = boxed(g); return [(min.x + max.x) / 2 * size, max.y * size, (min.z + max.z) / 2 * size] })
  const state = { root, food: mesh, count: total, left: pieces.length, point: null, fill, take }
  // Pieces are in the order they were put there, so showing fewer lowers the pile from its top.
  function show(n) {
    if (n !== state.left) dill?.(n)
    state.left = n
    state.point = root.userData.point = tops[n - 1] ?? null
    root.userData.left = n
    if (mesh) { mesh.geometry.setDrawRange(0, n === pieces.length ? Infinity : ends[n]); mesh.visible = n > 0 }
  }
  /** Leaves this share of a full dish, from 0 up to what was served. */
  function fill(amount) {
    const n = Math.round(amount * total)
    if (!Number.isFinite(amount) || amount < 0 || n > pieces.length) throw RangeError('Expected fill from 0 to ' + pieces.length / total)
    show(n)
  }
  /** Takes the top piece away and gives it back as its own mesh, lying where it lay. */
  function take() {
    if (!state.left) return null
    const { at, geometry } = pieces[state.left - 1], one = new Mesh(geometry.clone().scale(size, size, size), coat)
    one.name = 'Piece'
    one.applyMatrix4(new Matrix4().makeScale(size, size, size).multiply(at).multiply(new Matrix4().makeScale(1 / size, 1 / size, 1 / size)))
    show(state.left - 1)
    return one
  }
  show(pieces.length)
  return state
}
