import { Box3, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Matrix4, Mesh, MeshStandardMaterial, Sphere, Vector3 } from 'three'
import { TOPS, drink } from './drink.js'
import { OUTLETS } from './espresso.js'

// What an espresso machine does. Each action is a function of the seconds since it started, so an app
// can run it on any clock, seek in it and start again. It builds what it needs on the first sample.

const { PI, abs, ceil, cos, exp, hypot, max, min, sin, sqrt } = Math, TAU = 2 * PI
const mix = (a, b, t) => a + (b - a) * t
const smooth = (x, a, b) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** One action: `begin()` builds its parts and gives `sample(seconds)` and `end()`, which puts everything back. */
function action(name, duration, begin, more) {
  let running = null
  return {
    name, duration, loop: false, ...more,
    sample(seconds) {
      if (!Number.isFinite(seconds)) throw RangeError('Expected seconds')
      running ??= begin()
      running.sample(min(duration, max(0, seconds)))
    },
    reset() {
      running?.end()
      running = null
    }
  }
}
/** The model itself, which knows its points. A loaded GLB has a scene around it. */
function machineIn(root) {
  let found = null
  root.traverse(node => { if (node.userData.points?.groups) found ??= node })
  return found
}

// ── The shot, in seconds and metres ──

/** The paddle turns, the first drops fall, and the stream starts. */
const TURN = .35, FIRST = [1.05, 1.36], STREAM = 1.7
/** After the paddle is back: how long the stream thins until it lets go, and when the last drops fall after that. */
const THIN = .9, LAST = [.34, .82, 1.55], REST = .75
/** How far the paddle turns, as on the studio's own demo. */
const PADDLE = -.95
/** One stream runs 1.2 ml a second and leaves its outlet at .2 m/s. Falling makes it thinner. */
const FLOW = 1.2e-6, LEAVE = .2, G = 9.81
/** The largest hanging drop, the room kept between a stream and the wall of the cup, and how far it dips into the coffee. */
const DROP = .0016, CLEAR = .0015, DIP = .0004
const speed = s => sqrt(LEAVE * LEAVE + 2 * G * max(0, s))
const fallen = t => t > 0 ? LEAVE * t + G * t * t / 2 : 0
const falling = s => (speed(s) - LEAVE) / G
const COFFEE = '#2a1108'

/** When coffee leaves one outlet. The two are never quite alike. */
function outletFlow(side, seconds) {
  const late = .07 * side, start = STREAM + late, stop = STREAM + seconds, gone = stop + THIN + late
  // The share of the full flow that leaves at a time.
  const share = t => t < start || t > gone ? 0 : mix(.45, 1, smooth(t, start, start + .6)) * mix(1, .13, smooth(t, stop, gone)) * (1 + .07 * sin(1.7 * t + 2 * side) + .04 * sin(4.3 * t + side))
  return { start, stop, gone, first: FIRST.map(t => t + 1.3 * late), last: LAST.map((t, i) => gone + t + i * late), share }
}

/** The streams from the outlets as one mesh. Every body in it is turned about its own line of fall and closes at both ends. */
function streams(outlets, seconds, light, calm) {
  const sides = light ? 6 : 10, rows = light ? { column: 22, drop: 7 } : { column: 40, drop: 10 }
  const each = rows.column + 2 * rows.drop, count = outlets.length * each * (sides + 1)
  const position = new Float32Array(3 * count), normal = new Float32Array(3 * count), colour = new Float32Array(3 * count), index = []
  for (let k = 0; k < outlets.length; k++) for (const [from, to] of [[0, rows.column], [rows.column, rows.column + rows.drop], [rows.column + rows.drop, each]]) {
    for (let j = from + 1; j < to; j++) for (let i = 1; i <= sides; i++) {
      const c = (k * each + j) * (sides + 1) + i, a = c - sides - 1
      index.push(a - 1, a, c - 1, a, c, c - 1)
    }
  }
  const geometry = new BufferGeometry()
  for (const [name, all] of [['position', position], ['normal', normal], ['color', colour]]) geometry.setAttribute(name, new BufferAttribute(all, 3).setUsage(DynamicDrawUsage))
  geometry.setIndex(index)
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: 'Coffee stream', vertexColors: true, roughness: .16 }))
  mesh.name = 'Coffee stream'

  // Dark at first, then the colour of the crema, and paler as the coffee gives out.
  const crema = new Color(TOPS.crema.colour), tints = [new Color(COFFEE).lerp(crema, .1), crema.clone().lerp(new Color(COFFEE), .52), crema.clone().lerp(new Color(COFFEE), .12)], tint = new Color()
  const around = Array.from({ length: sides + 1 }, (_, i) => [cos(TAU * (i % sides) / sides), sin(TAU * (i % sides) / sides)])
  const middle = outlets.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(outlets.length)
  const S = new Float32Array(rows.column), R = new Float32Array(rows.column)

  /** Writes one body from `S`, how far down each row is, and `R`, how wide. */
  function body(k, from, count, t, flow) {
    const o = outlets[k], drift = calm ? 0 : 1
    for (let j = 0; j < count; j++) {
      const s = S[j], r = R[j], before = max(0, j - 1), after = min(count - 1, j + 1), ds = S[after] - S[before], dr = R[after] - R[before], steep = hypot(ds, dr) || 1
      // It wavers more the further it falls, and draws a little toward its neighbour.
      const loose = max(0, s) / .08, inward = .05 * (1 - exp(-max(0, s) / .02))
      const x = o.x + (middle.x - o.x) * inward + drift * loose * .00034 * (sin(2.3 * t + 3 * k + 38 * s) + .5 * sin(5.3 * t + k - 71 * s))
      const z = o.z + (middle.z - o.z) * inward + drift * loose * .00034 * (sin(1.9 * t + 2 * k + 44 * s + 1) + .5 * sin(4.7 * t - k - 63 * s))
      // Two outlets' worth of swirl leaves it a little flat, and the flat side turns on the way down.
      const flat = .16 * smooth(s, .001, .012), turn = 210 * s + drift * .8 * sin(.9 * t + k)
      const age = (t - falling(s) - flow.start) / seconds
      tint.copy(tints[0]).lerp(tints[1], smooth(age, -.03, .28)).lerp(tints[2], smooth(age, .45, 1.05))
      for (let i = 0; i <= sides; i++) {
        const c = 3 * ((k * each + from + j) * (sides + 1) + i), [a, b] = around[i], angle = TAU * (i % sides) / sides
        const wide = r * (1 + flat * cos(2 * (angle - turn))), streak = 1 - .3 * smooth(sin(angle - .7 * turn + 26 * s + 1.1 * t * drift), .2, 1)
        position[c] = x + a * wide
        position[c + 1] = o.y - s
        position[c + 2] = z + b * wide
        normal[c] = a * ds / steep
        normal[c + 1] = dr / steep
        normal[c + 2] = b * ds / steep
        if (!ds && !dr) normal[c + 1] = 1
        colour[c] = tint.r * streak
        colour[c + 1] = tint.g * streak
        colour[c + 2] = tint.b * streak
      }
    }
  }
  /** A body between two depths, its rows closest together at the ends. */
  function shape(k, from, count, t, flow, a, b, wide) {
    for (let j = 0; j < count; j++) {
      const u = j / (count - 1)
      S[j] = mix(a, b, u - .13 * sin(TAU * u))
      R[j] = wide(S[j])
    }
    body(k, from, count, t, flow)
  }
  /** Nothing to see: every point in one place. */
  function none(k, from, count) {
    for (let c = (k * each + from) * (sides + 1), end = c + count * (sides + 1); c < end; c++) {
      position.set([outlets[k].x, outlets[k].y, outlets[k].z], 3 * c)
      normal.set([0, 1, 0], 3 * c)
      colour.fill(0, 3 * c, 3 * c + 3)
    }
  }
  // A round end: 0 at the very end, 1 from there on.
  const dome = u => sqrt(max(0, 1 - (1 - min(1, max(0, u))) ** 2))

  /** The coffee under every outlet at a time. `ends[k]` is how far down stream k meets the cup or the coffee. */
  function write(t, flows, ends) {
    flows.forEach((flow, k) => {
      const end = ends[k], { start, gone, first, last, share } = flow, falls = t > gone, runs = t > start && !falls
      // The column. Its head falls from the start on, and its tail once it has let go.
      const head = fallen(t - start), landed = head >= end, a = falls ? fallen(t - gone) : -.001, b = landed ? end + DIP : head
      if (t <= start || a > b - .001) none(k, 0, rows.column)
      else shape(k, 0, rows.column, t, flow, a, b, s => {
        const full = share(min(gone, max(start, t - falling(s)))), thin = 1 - smooth(full, .16, .55)
        // A thin stream begins to fall apart into drops.
        let r = sqrt(FLOW * full / (PI * speed(s))) * (1 + thin * .5 * s / (.015 + max(0, s)) * sin(TAU * s / .0085 - 7 * t - k))
        // At the outlet it wets the whole mouth. Where it goes into the coffee it spreads.
        r = falls ? r * dome((s - a) / .014) : r + (.0029 - r) * exp(-max(0, s) / mix(.0014, .0026, full))
        return landed ? r + .0009 * exp((s - b) / .0007) : (r + .0004 * exp((s - b) / .002)) * dome((b - s) / .0018)
      })
      // What hangs at the mouth grows until it falls, or until it runs. The last of it draws back.
      const times = falls ? [gone, ...last] : [first[0] - .6, ...first, start], next = times.findIndex(time => time > t)
      const swell = runs || !next ? 0 : next < 0 ? .5 * (1 - smooth(t, times.at(-1), times.at(-1) + REST)) : ((t - times[next - 1]) / (times[next] - times[next - 1])) ** (1 / 3)
      if (swell < .02) none(k, rows.column, rows.drop)
      else {
        const long = .0046 * swell ** 2 + .0004
        shape(k, rows.column, rows.drop, t, flow, -.001, long, s => {
          const u = (s + .001) / (long + .001)
          return mix(mix(.0029, .0011, smooth(u, 0, .5)), DROP * swell, smooth(u, .3, .7)) * dome((1 - u) / .55)
        })
      }
      // A drop on its way, drawn out by its fall.
      const left = [...first, ...last].findLast(time => time <= t) ?? -Infinity, s = .0028 + G * (t - left) ** 2 / 2, half = DROP * (1 + .5 * smooth(s, 0, .06))
      if (s + half > end) none(k, rows.column + rows.drop, rows.drop)
      else shape(k, rows.column + rows.drop, rows.drop, t, flow, s - 1.3 * half, s + half, y => DROP * .92 * (y < s ? dome(1 - (s - y) / (1.3 * half)) ** 1.3 : dome(1 - (y - s) / half)))
    })
    for (const name of ['position', 'normal', 'color']) geometry.attributes[name].needsUpdate = true
  }
  return { mesh, write }
}

/** What there is room for: the cup's volume up to `SLICES` heights, from its floor to the surface of the finished shot. */
const SLICES = 64
function volumes({ floor, radius }, level) {
  const all = [0]
  for (let i = 1; i <= SLICES; i++) all.push(all[i - 1] + radius(floor + (level - floor) * (i - .5) / SLICES) ** 2)
  return all.map(v => v / all[SLICES])
}
const between = (table, x) => { const i = min(table.length - 2, Math.floor(x)); return mix(table[i], table[i + 1], x - i) }

/** The lowest place where the inside of the cup is as wide as `r`: where a drop lands in an empty one. */
function landing({ floor, rim, radius }, r) {
  let low = floor, high = rim
  for (let i = 0; i < 24; i++) {
    const y = (low + high) / 2
    if (radius(y) < r) low = y; else high = y
  }
  return high
}

function shot(machine, { group, cup, seconds, detail, reducedMotion, contents }, flows, duration) {
  const at = machine.userData.points.groups[group - 1], light = detail === 'light'
  if (cup?.getObjectByName('Liquid')) throw RangeError('There is already a drink in the cup')
  const poured = drink({ ...contents, vessel: cup ? 'hidden' : 'shown', segments: light ? 32 : 64 }), { floor, rim, brim, radius } = poured.inside
  // The cup turns its handle to the barista's right.
  if (!cup) {
    poured.root.position.set(...at.cup)
    poured.root.rotation.y = -.6
    poured.root.updateMatrix()
  }

  // Lengths on the way down are in the machine's own frame, the rest in the cup's.
  machine.updateWorldMatrix(true, true)
  const back = machine.matrixWorld.clone().invert(), holder = machine.getObjectByName('Portafilter-' + group), move = new Matrix4()
  if (holder) move.multiplyMatrices(back, holder.matrixWorld)
  else move.setPosition(...at.handle)
  const outlets = OUTLETS.map(p => new Vector3(...p).applyMatrix4(move))
  if (cup) {
    cup.updateWorldMatrix(true, false)
    move.multiplyMatrices(back, cup.matrixWorld)
  } else move.copy(poured.root.matrix)
  move.invert()
  const falls = outlets.map(o => {
    const from = o.clone().applyMatrix4(move), way = o.clone().setY(o.y - 1).applyMatrix4(move).sub(from), out = hypot(from.x, from.z)
    if (-way.y < .99 * way.length()) throw RangeError('The cup must stand upright, like the machine')
    if (from.y < rim + .003) throw RangeError('The cup is too tall to stand under the portafilter')
    for (let i = 0; i <= 8; i++) if (radius(mix(brim, rim, i / 8)) < out + CLEAR) throw RangeError('The coffee would miss the cup. Put it on the point `cup` of the group.')
    return { height: from.y, rate: -way.y, wall: landing(poured.inside, out) }
  })
  const depth = (fall, y) => (fall.height - max(fall.wall, y)) / fall.rate

  // How full it is follows from what has left the outlets, a fall ago.
  const table = volumes(poured.inside, poured.level), late = falling(max(...falls.map(fall => depth(fall, floor)))), step = 1 / 30, sum = [0]
  for (let i = 1; i <= ceil(duration / step); i++) {
    const t = (i - .5) * step
    sum.push(sum[i - 1] + flows.reduce((all, { share, first, last }) => all + share(t) * step + .03 * [...first, ...last].filter(d => abs(d - t) <= step / 2).length, 0))
  }
  function filled(t) {
    const v = t < late ? 0 : between(sum, (t - late) / step) / sum.at(-1), i = table.findLastIndex(x => x <= v)
    return i >= SLICES ? 1 : (i + (v - table[i]) / (table[i + 1] - table[i])) / SLICES
  }

  const coffee = streams(outlets, seconds, light, reducedMotion), { mesh } = coffee, reach = max(...falls.map(fall => depth(fall, floor)))
  // Where the coffee can be, so that no camera loses it as it moves.
  mesh.geometry.boundingBox = new Box3().setFromPoints(outlets.flatMap(o => [o, o.clone().setY(o.y - reach)])).expandByScalar(.004)
  mesh.geometry.boundingSphere = mesh.geometry.boundingBox.getBoundingSphere(new Sphere())
  const update = poured.live({ detail }), paddle = machine.getObjectByName('Paddle-' + group), rest = paddle?.quaternion.clone(), stop = flows[0].stop
  ;(cup ?? machine).add(poured.root)
  machine.add(mesh)
  return {
    sample(t) {
      paddle?.quaternion.copy(rest)
      paddle?.rotateZ(PADDLE * smooth(t, 0, TURN) * (1 - smooth(t, stop - TURN, stop)))
      const level = filled(t), foam = mix(.15, 1, smooth(level, 0, .6)), surface = mix(floor, poured.level, level) + (brim - poured.level) * foam
      // The coffee trembles where the streams go in.
      const stir = reducedMotion ? 0 : .012 * flows[0].share(t - late)
      update(t, { level, foam, tilt: [stir * sin(9.1 * t), stir * sin(7.3 * t + 1)] })
      mesh.visible = t < duration
      coffee.write(t, flows, falls.map(fall => depth(fall, level > .004 ? surface : floor)))
    },
    end() {
      paddle?.quaternion.copy(rest)
      for (const part of [mesh, poured.root]) {
        part.removeFromParent()
        // Its textures are shared with other drinks.
        part.traverse(({ geometry, material }) => { geometry?.dispose(); material?.dispose() })
      }
    }
  }
}

/**
 * Pours an espresso from group `group` (1 or 2) of a machine from `espresso()`, or of one loaded from its GLB.
 *
 * It returns an action: `sample(seconds)` shows it at that many seconds since its start, `reset()` takes everything
 * away again, and the next `sample` starts anew. It never adds an animation clip. `flow` is when the streams run.
 *
 * Without `cup` it puts an espresso cup of its own on the tray. `cup` is your own, which stands under the outlets
 * already and stays yours. Tell with `glass` which one it is: a name that `drink` knows, or your options for `mug`.
 * `contents` are the options for a `drink` that equals what is in the cup in the end.
 */
export function pourEspresso(root, { group = 1, cup = null, glass = 'espresso', height, fill = .8, colour = COFFEE, seconds = 7, detail = 'full', reducedMotion = false, ...unknown } = {}) {
  if (Object.keys(unknown).length) throw RangeError('Unknown option: ' + Object.keys(unknown).join(', '))
  const machine = machineIn(root)
  if (!machine) throw TypeError('Expected an espresso machine with its points')
  const { length } = machine.userData.points.groups
  if (!Number.isInteger(group) || group < 1 || group > length) throw RangeError('Expected group from 1 to ' + length)
  if (!Number.isFinite(seconds) || seconds < 3 || seconds > 40) throw RangeError('Expected seconds from 3 to 40')
  if (!['full', 'light'].includes(detail)) throw RangeError('Expected detail full or light')
  if (cup && !cup.isObject3D) throw TypeError('Expected the model of your cup')
  const contents = { glass, height, colour, top: 'crema', fizz: 0, fill }
  if (height === undefined) delete contents.height
  const flows = OUTLETS.map((_, side) => outletFlow(side, seconds)), duration = max(...flows.map(flow => flow.last.at(-1))) + REST + .1
  return action('Pour espresso', duration, () => shot(machine, { group, cup, seconds, detail, reducedMotion, contents }, flows, duration),
    { group, flow: [flows[0].start, flows[0].gone], contents })
}

/** The pours of a machine, one for each group, as a list to choose from. Both can run at once. */
export function espressoActions(root, options = {}) {
  const groups = machineIn(root)?.userData.points.groups ?? []
  return groups.map((_, i) => {
    const pour = pourEspresso(root, { ...options, group: i + 1 })
    if (groups.length > 1) pour.name += i ? ' · right group' : ' · left group'
    return pour
  })
}
