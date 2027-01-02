import { clamp, feet, kindOf, print, smooth, treads, tyre, wheels } from './track-shapes.js'
import { noise } from './noise.js'

export { feet, treads, wheels }
export { footLength, shoeLength } from './track-shapes.js'

// Ground that remembers what has pressed it. `trackLog` keeps what happened as a short list: each foot, each stretch of a
// wheel, each fall of snow. `trackWindow` draws the part of it that lies round the viewer as a map of numbers, which snow,
// grass and feet all read. The same list gives the same ground to everyone. Plain numbers, without Three.js.
// Metres, radians and seconds. Heading 0 faces +Z and pi/2 faces +X.

const { PI, abs, ceil, cos, exp, floor, hypot, imul, max, min, round, sign, sin } = Math, TAU = 2*PI
const kinds = [...feet, ...wheels]
/** How fast new snow fills a hole and covers what is packed, as metres of it that leave a third. */
const fills = { hole: .022, pack: .007 }, mudKeeps = 3*86400, wearKeeps = 10*86400

// Half floats, which every phone can draw smoothly.
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer)
export function toHalf(v) {
  f32[0] = v
  const x = u32[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 0xff) - 112, m = x & 0x7fffff
  if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >> 1 - e) + 0x1000 >> 13
  return e > 30 ? s | 0x7bff : s + (e << 10) + (m + 0x1000 >> 13)
}
const halves = new Float32Array(65536)
for (let h = 0; h < 65536; h++) { const e = h >> 10 & 31, m = h & 1023; halves[h] = (h & 0x8000 ? -1 : 1)*(e ? 2**(e - 15)*(1 + m/1024) : 2**-14*m/1024) }
export const fromHalf = h => halves[h]

const number = (v, name, low = -Infinity, high = Infinity) => { if (!Number.isFinite(v) || v < low || v > high) throw RangeError(`Invalid ${name}: ${v}`); return v }

/**
 * What has happened to an area. `snow` is how deep it lies at the start, in metres, `wet` how soft bare ground is, 0–1, and
 * `rise` the seconds after which a third of a bent blade's lean is left, or a function of (x, z) where grass differs. `cover(x, z)` tells how much of the snow lies at a
 * point, 0–1, for what is ploughed or under a roof. Only the newest `most` marks are kept.
 */
export function trackLog({ snow = 0, wet = 0, rise = 1800, cover, most = 6000 } = {}) {
  number(snow, 'snow', 0, 1); number(wet, 'wet', 0, 1); if (typeof rise !== 'function') number(rise, 'rise', 1); number(most, 'most', 10)
  const log = { rise, cover, marks: [], weather: [{ at: 0, deep: round(snow*1000)/1000, wet, fell: 0, low: 0 }], time: 0, version: 0, listeners: new Set() }, rolling = new Map()
  let owed = 0
  const now = () => log.weather.at(-1), tell = mark => { log.version++; for (const hear of log.listeners) hear(mark) }
  const mm = v => round(v*1000)/1000
  const add = mark => {
    log.marks.push(mark)
    if (log.marks.length > most) log.marks.splice(0, ceil(most*.1))
    tell(mark)
    return mark
  }
  /** Moves the clock on. Bent grass rises with it. */
  log.tick = at => { number(at, 'time'); if (at > log.time) log.time = round(at*10)/10 }
  /** How deep the snow lies now, and at a point. */
  log.deepAt = (x, z) => now().deep*(log.cover ? clamp(log.cover(x, z)) : 1)
  /**
   * One foot, or anything else that presses once. `side` is 1 for a right foot and -1 for a left one. (x, z) is the middle of
   * the print. `press` is how hard it presses, 0–1.
   */
  log.stamp = ({ by = 'shoe', x, z, heading = 0, side = 1, length = kindOf(by)?.length, press = kindOf(by)?.press, tread = 'trainer' }) => {
    if (!feet.includes(by)) throw RangeError('Invalid foot: ' + by)
    if (!treads.includes(tread)) throw RangeError('Invalid tread: ' + tread)
    number(x, 'x'); number(z, 'z'); number(heading, 'heading'); number(length, 'length', ...kindOf(by).limits); number(press, 'press', 0, 1)
    return add({ by, x: mm(x), z: mm(z), turn: round(heading/TAU*256) & 255, side: side < 0 ? -1 : 1, length: mm(length), press: round(press*255)/255, tread, at: log.time, after: log.weather.length })
  }
  /** A wheel, or a thing that is dragged, comes to (x, z). Points with the same `id` make one unbroken track. */
  log.roll = (id, { by = 'bicycle', x, z, width = tyre(by)?.width, press = tyre(by)?.press }) => {
    if (!wheels.includes(by)) throw RangeError('Invalid wheel: ' + by)
    number(x, 'x'); number(z, 'z'); number(width, 'width', ...tyre(by).limits); number(press, 'press', 0, 1)
    const last = rolling.get(id)
    if (!last || last.by !== by) { rolling.set(id, { by, x: mm(x), z: mm(z), phase: 0 }); return }
    const dx = x - last.x, dz = z - last.z, l = hypot(dx, dz)
    if (l < .03) return
    const to = [mm(x), mm(z)], turn = Math.atan2(dx, dz), m = last.mark
    // A wheel that goes straight on makes its last mark longer, if nothing else has pressed there since.
    const part = { by, x: last.x, z: last.z, tx: to[0], tz: to[1], width: mm(width), press: round(press*255)/255, phase: last.phase, at: log.time, after: log.weather.length }
    if (m && abs(Math.atan2(sin(turn - last.turn), cos(turn - last.turn))) < .006 && m.after === part.after && part.at - m.at <= 2 && hypot(to[0] - m.x, to[1] - m.z) < 1.5 && log.marks.slice(-8).includes(m) && log.marks.slice(log.marks.lastIndexOf(m) + 1).every(o => o.tx !== undefined)) {
      m.tx = to[0]; m.tz = to[1]
      tell(part)
    } else { last.mark = add(part); last.turn = turn }
    last.phase = mm((last.phase + l) % 8.16)
    last.x = to[0]; last.z = to[1]
  }
  /** The wheel leaves the ground. */
  log.lift = id => { rolling.delete(id) }
  /** Snow that falls and melts, in metres, and how wet the ground is now. Small amounts add up. */
  log.change = ({ snow: fell = 0, melt = 0, wet: soaked } = {}) => {
    number(fell, 'snow', 0); number(melt, 'melt', 0)
    if (soaked !== undefined) number(soaked, 'wet', 0, 1)
    owed += fell - melt
    const step = abs(owed) >= .001 ? sign(owed)*floor(abs(owed)*1000 + 1e-6)/1000 : 0, w = now(), soft = soaked === undefined ? w.wet : round(soaked*100)/100
    if (!step && soft === w.wet) return
    owed -= step
    const deep = mm(max(0, w.deep + step))
    log.weather.push({ at: log.time, deep, wet: soft, fell: max(0, step), low: min(0, step) })
    // What lay in snow that is gone, or under a thick new layer, is not seen again.
    if (!deep && w.deep) log.marks = log.marks.filter(m => !log.weather[m.after - 1].deep)
    for (const last of rolling.values()) last.mark = undefined
    tell()
  }
  log.clear = () => { log.marks.length = 0; rolling.clear(); log.version++; for (const hear of log.listeners) hear(null) }

  /** Everything as bytes, about a dozen for each footprint. */
  log.save = () => {
    const out = [1], int = v => { let n = v < 0 ? -2*v - 1 : 2*v; while (n > 127) { out.push(n % 128 | 128); n = floor(n/128) } out.push(n) }
    let t = 0, x = 0, z = 0, w = 1
    const time = at => { int(round((at - t)*10)); t = at }, place = (px, pz) => { int(round((px - x)*1000)); int(round((pz - z)*1000)); x = px; z = pz }
    const sky = ({ at, deep, wet: soft, fell, low }) => { out.push(255); time(at); int(round(deep*1000)); int(round(soft*100)); int(round((fell || low)*1000)) }
    int(round(log.time*10))
    sky(log.weather[0])
    for (const m of log.marks) {
      while (w < m.after) sky(log.weather[w++])
      out.push(kinds.indexOf(m.by)); time(m.at); place(m.x, m.z); int(round(m.press*255))
      if (m.tx === undefined) { out.push(m.turn, (m.side < 0 ? 1 : 0) + 2*treads.indexOf(m.tread)); int(round(m.length*1000)) }
      else { place(m.tx, m.tz); int(round(m.width*1000)); int(round(m.phase*1000)) }
    }
    while (w < log.weather.length) sky(log.weather[w++])
    return Uint8Array.from(out)
  }
  /** Replaces everything with what `save` gave. */
  log.load = bytes => {
    let i = 0
    const byte = () => { if (i >= bytes.length) throw RangeError('The tracks end too early'); return bytes[i++] }, int = () => { let n = 0, k = 1, b; do { b = byte(); n += (b & 127)*k; k *= 128 } while (b > 127); return n % 2 ? -(n + 1)/2 : n/2 }
    if (byte() !== 1) throw RangeError('Unknown tracks')
    const time = int()/10, marks = [], weather = []
    let t = 0, x = 0, z = 0
    const tick = () => t = round(t*10 + int())/10, place = () => [x = round(x*1000 + int())/1000, z = round(z*1000 + int())/1000]
    while (i < bytes.length) {
      const k = byte(), at = tick()
      if (k === 255) { const deep = int()/1000, soft = int()/100, step = int()/1000; weather.push({ at, deep, wet: soft, fell: max(0, step), low: min(0, step) }); continue }
      const by = kinds[k]
      if (!by) throw RangeError('Unknown mark: ' + k)
      const [px, pz] = place(), press = int()/255, mark = { by, x: px, z: pz, press, at, after: weather.length }
      if (feet.includes(by)) { const turn = byte(), flags = byte(); Object.assign(mark, { turn, side: flags & 1 ? -1 : 1, length: int()/1000, tread: treads[flags >> 1] }) }
      else { const [tx, tz] = place(); Object.assign(mark, { tx, tz, width: int()/1000, phase: int()/1000 }) }
      marks.push(mark)
    }
    if (!weather.length) throw RangeError('The tracks have no start')
    Object.assign(log, { marks, weather, time })
    rolling.clear(); owed = 0
    log.version++
    for (const hear of log.listeners) hear(null)
  }
  return log
}

/** How deep something presses snow that is `deep`: it packs what is under it, and deep snow carries it in the end. */
export function sinks(deep, press) {
  const room = .07 + .5*press, left = (1 - (.5 + .36*press))*smooth(.004, .03, deep)
  return room*(1 - exp(-deep*(1 - left)/room))
}

/**
 * The map round a viewer: `cells` by `cells` points, `cell` metres apart, that wrap round as it moves. Each holds four half
 * floats in `data`: how far the surface is moved up or down, which way grass is bent along X and Z (0–1 flat), and how
 * worn or packed it is. `rows` lists what has changed since a picture was last made of it.
 */
export function trackWindow(log, { cells = 1024, cell = .006, x = 0, z = 0 } = {}) {
  if (!Number.isInteger(Math.log2(cells)) || cells < 64 || cells > 4096) throw RangeError('Invalid cells: ' + cells)
  number(cell, 'cell', .001, 1)
  const B = 32, across = cells/B, data = new Uint16Array(4*cells*cells), blocks = Array.from({ length: across*across }, () => ({ used: false, at: 0, after: 1, deep: 0 })), dirty = new Uint8Array(across*across)
  const fine = smooth(.013, .007, cell), map = { log, cells, cell, data, x0: 0, z0: 0, dirty, blocks, changed: true }
  const wrap = v => ((v % cells) + cells) % cells, blockOf = (i, j) => (wrap(j) >> 5)*across + (wrap(i) >> 5)
  const coverAt = (px, pz) => log.cover ? clamp(log.cover(px, pz)) : 1

  /** Lets time and weather pass over a block, up to weather entry `after` and time `at`. `all` also takes the smallest steps. */
  function age(n, after, at, all) {
    const b = blocks[n]
    if (!b.used) { b.at = at; b.after = after; return }
    let hole = 1, pack = 1, lean = 0, dry = 0, t = b.at
    const steps = [], { weather } = log
    for (let w = b.after; w < after; w++) {
      const e = weather[w], was = weather[w - 1].deep
      if (was) { /* frozen */ } else dry += e.at - t
      lean += e.at - t; t = e.at
      if (e.fell) { hole *= exp(-e.fell/fills.hole); pack *= exp(-e.fell/fills.pack) }
      if (e.low) { steps.push([hole, pack, e.deep]); hole = pack = 1 }
    }
    lean += at - t
    if (!weather[after - 1].deep) dry += at - t
    if (!all && !steps.length && hole > .985 && lean < 30) return
    const i0 = (n % across)*B, j0 = floor(n/across)*B, cx = (map.x0 + wrap(i0 - map.x0) + B/2)*cell, cz = (map.z0 + wrap(j0 - map.z0) + B/2)*cell, under = steps.length ? coverAt(cx, cz) : 1, rise = typeof log.rise === 'function' ? max(1, log.rise(cx, cz)) : log.rise, rises = exp(-lean/rise), slow = exp(-lean/rise/5), mud = exp(-dry/mudKeeps), worn = exp(-dry/wearKeeps)
    if (!all && !steps.length && hole > .985 && lean < rise*.015) return
    b.at = at; b.after = after
    let most = 0
    for (let j = j0; j < j0 + B; j++) for (let i = i0, k = 4*(j*cells + i); i < i0 + B; i++, k += 4) {
      if (!(data[k] | data[k + 1] | data[k + 2] | data[k + 3])) continue
      let h = halves[data[k]], a = halves[data[k + 3]]
      for (const [f, p, deep] of steps) { h = deep ? max(h*f, -deep*under) : 0; a = deep ? a*p : 0 }
      // A path that is often walked stays down longer.
      const keep = rises + (slow - rises)*clamp(a)
      h *= hole*mud; a *= pack*worn
      const u = halves[data[k + 1]]*keep, v = halves[data[k + 2]]*keep
      most = max(most, abs(h)*100, abs(u), abs(v), a)
      data[k] = toHalf(h); data[k + 1] = toHalf(u); data[k + 2] = toHalf(v); data[k + 3] = toHalf(a)
    }
    if (most < .01) { b.used = false; for (let j = j0; j < j0 + B; j++) data.fill(0, 4*(j*cells + i0), 4*(j*cells + i0 + B)) }
    dirty[n] = 1; map.changed = true
  }

  /** Presses one mark into the cells from (i0, j0) up to (i1, j1). */
  function press(m, i0, j0, i1, j1) {
    const rolled = m.tx !== undefined, shape = rolled ? tyre(m.by) : print(m.by, m.length, m.tread), weather = log.weather[m.after - 1], deep = weather.deep*coverAt(m.x, m.z), bare = deep < .002
    const D = bare ? weather.wet*.016*m.press*(shape.bowl ? .3 : 1) : sinks(deep, m.press), lug = shape.bowl ? D : min(shape.lug*(rolled ? m.width/shape.width : 1), max(D*.7, bare ? 0 : deep*.5))*fine
    // The wall of a hole, and the soft edge that is pushed up round it.
    const wall = max(.0025 + .24*D, cell*.9), rim = bare ? .1*D : .035*D + .1*min(D, .05), rimWide = max(.011 + .42*min(D, .1), cell), reach = wall + rimWide + .012 + cell
    const ax = m.x, az = m.z, dx = rolled ? m.tx - ax : 0, dz = rolled ? m.tz - az : 0, run = hypot(dx, dz), turn = rolled ? 0 : m.turn/256*TAU, fx = rolled ? dx/run : sin(turn), fz = rolled ? dz/run : cos(turn), rx = -fz, rz = fx, half = rolled ? m.width/2 : 0
    const wide = (rolled ? half : hypot(shape.length, shape.width)/2) + reach, side = m.side ?? 1, strength = clamp(.25 + .8*m.press), from = [min(ax, ax + dx) - wide, min(az, az + dz) - wide], until = [max(ax, ax + dx) + wide, max(az, az + dz) + wide]
    i0 = max(i0, floor(from[0]/cell)); i1 = min(i1, ceil(until[0]/cell)); j0 = max(j0, floor(from[1]/cell)); j1 = min(j1, ceil(until[1]/cell))
    if (i0 >= i1 || j0 >= j1) return
    for (let j = floor(j0/B); j*B < j1; j++) for (let i = floor(i0/B); i*B < i1; i++) { const n = blockOf(i*B, j*B); age(n, m.after, m.at); blocks[n].used = true; dirty[n] = 1 }
    map.changed = true
    const { edge, bears, nu, nv, u0, v0 } = shape
    for (let j = j0; j < j1; j++) {
      const wz = (j + .5)*cell, row = wrap(j)*cells
      for (let i = i0; i < i1; i++) {
        const wx = (i + .5)*cell, px = wx - ax, pz = wz - az, v = px*fx + pz*fz
        let u = (px*rx + pz*rz)*side, e, r, end = 0, cap = false
        if (rolled) {
          const over = v < 0 ? -v : v > run ? v - run : 0
          e = half - hypot(u, over)
          // The round end only closes the gap in a bend. The next stretch packs it.
          cap = over > 0
          if (e < -reach || cap && e < 0) continue
          r = fine ? shape.at(u*shape.width/m.width, m.phase + v)*fine + .65*(1 - fine) : .65
          r -= shape.round*(u/half)**2/max(shape.lug, 1e-4)
        } else {
          // Beyond the picture of the print the distance goes on from its border.
          const gu = (u - u0)/shape.cell, gv = (v - v0)/shape.cell, p = clamp(gu, 0, nu - 1.001), q = clamp(gv, 0, nv - 1.001), past = hypot(gu - p, gv - q)*shape.cell
          if (past > reach) continue
          const a = floor(p), b = floor(q), s = p - a, t = q - b, n = b*nu + a
          e = (edge[n]*(1 - s) + edge[n + 1]*s)*(1 - t) + (edge[n + nu]*(1 - s) + edge[n + nu + 1]*s)*t - past
          if (e < -reach) continue
          r = past ? 1 : (bears[n]*(1 - s) + bears[n + 1]*s)*(1 - t) + (bears[n + nu]*(1 - s) + bears[n + nu + 1]*s)*t
          // A foot goes in and out at a slant, so the hole is longer than the sole.
          if (!shape.bowl) end = smooth(.3, .5, abs(v)/shape.length)
        }
        const k = 4*(row + wrap(i)), was = halves[data[k]], worn = halves[data[k + 3]]
        if (!bare || D) {
          const grain = noise(wx*55, 3, wz*55), crumbs = noise(wx*170, 7, wz*170)*fine, slope = wall*(1 + 1.7*end), q = smooth(-.55, .5, (e + (.0012 + .05*D)*grain)/slope)
          const floorAt = -D + (shape.bowl ? (1 - r)*D : (1 - r)*lug) + D*.03*grain + min(.0012, D*.05)*crumbs
          const out = -e/rimWide, heap = e < .2*slope && !(rolled && (v < 0 || v > run)) ? rim*smooth(-.15, .22, out)*(1 - smooth(.25, 1, out))*(.75 + .5*grain + .35*crumbs)*smooth(-.3, -.05, was/max(D, .002))*(1 - .8*worn) : 0
          const base = max(was, min(was + heap, heap)), goal = was < floorAt - 2*lug - .002 ? was : floorAt
          const h = q > .97 ? goal : min(base, (base > 0 ? base : 0)*(1 - q) + floorAt*q)
          data[k] = toHalf(h)
          if (!bare && !cap) { if (q > .01) data[k + 3] = toHalf(worn + (1 - worn)*(.1 + .36*m.press)*q*(shape.bowl ? .5*r : .6 + .4*clamp(r))) }
        }
        if (deep < .03) {
          // Grass goes down in the direction of travel, and outwards at the sides.
          const q = smooth(-.011, .006, e)*strength*(1 - deep/.03)
          if (q > .01) {
            const way = rolled ? sign(u)*min(1, abs(u)/half) : clamp(u/(shape.width*.5), -1, 1), bx = fx + rx*side*way*.45, bz = fz + rz*side*way*.45, l = hypot(bx, bz)
            const bu = halves[data[k + 1]], bv = halves[data[k + 2]]
            data[k + 1] = toHalf(bu + (bx/l*q - bu)*q); data[k + 2] = toHalf(bv + (bz/l*q - bv)*q)
            if (bare && !cap) data[k + 3] = toHalf(worn + (1 - worn)*(.045 + .13*weather.wet)*q)
          }
        }
      }
    }
  }
  const reachOf = m => (m.tx === undefined ? hypot(m.length, m.length)*.7 : m.width/2) + .35
  const fill = (i0, j0, i1, j1) => {
    if (i0 >= i1 || j0 >= j1) return
    const [x0, z0, x1, z1] = [i0, j0, i1, j1].map(v => v*cell)
    for (const m of log.marks) { const r = reachOf(m), tx = m.tx ?? m.x, tz = m.tz ?? m.z; if (max(m.x, tx) > x0 - r && min(m.x, tx) < x1 + r && max(m.z, tz) > z0 - r && min(m.z, tz) < z1 + r) press(m, i0, j0, i1, j1) }
  }
  const empty = () => { data.fill(0); dirty.fill(1); for (const b of blocks) Object.assign(b, { used: false, at: log.time, after: log.weather.length }); map.changed = true }
  const all = () => { empty(); fill(map.x0, map.z0, map.x0 + cells, map.z0 + cells) }
  /** Puts the middle near (x, z). Only what comes into view is drawn again. */
  map.move = (px, pz) => {
    const i = round(px/cell/B)*B - cells/2, j = round(pz/cell/B)*B - cells/2, di = i - map.x0, dj = j - map.z0
    if (!di && !dj) return false
    map.x0 = i; map.z0 = j
    if (abs(di) >= cells || abs(dj) >= cells) { all(); return true }
    const strips = []
    if (di) strips.push(di > 0 ? [i + cells - di, j, i + cells, j + cells] : [i, j, i - di, j + cells])
    if (dj) { const [a, b] = di > 0 ? [i, i + cells - di] : [i - di, i + cells]; strips.push(dj > 0 ? [a, j + cells - dj, b, j + cells] : [a, j, b, j - dj]) }
    for (const [i0, j0, i1, j1] of strips) {
      for (let bj = j0; bj < j1; bj += B) for (let bi = i0; bi < i1; bi += B) { const n = blockOf(bi, bj), a = wrap(bi); for (let r = 0; r < B; r++) { const k = 4*(wrap(bj + r)*cells + a); data.fill(0, k, k + 4*B) } Object.assign(blocks[n], { used: false, at: log.time, after: log.weather.length }); dirty[n] = 1 }
      map.changed = true
      // A block starts when its first mark is made.
      for (let bj = j0; bj < j1; bj += B) for (let bi = i0; bi < i1; bi += B) Object.assign(blocks[blockOf(bi, bj)], { at: 0, after: 1 })
      fill(i0, j0, i1, j1)
    }
    return true
  }
  /** Lets the weather and the time since last time show. Spread over calls: `share` of the blocks each. */
  let turn = 0
  map.pass = (share = 1) => { const n = ceil(blocks.length*share); for (let k = 0; k < n; k++, turn = (turn + 1) % blocks.length) age(turn, log.weather.length, log.time, false) }
  /** What the map says at a point, smooth between the cells: [up or down, bent along X, along Z, worn]. Zero outside. */
  map.at = (px, pz) => {
    const u = px/cell - .5, v = pz/cell - .5, i = floor(u), j = floor(v), s = u - i, t = v - j
    if (i < map.x0 || j < map.z0 || i + 1 >= map.x0 + cells || j + 1 >= map.z0 + cells) return [0, 0, 0, 0]
    const [a, b, c, d] = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([p, q]) => 4*(wrap(q)*cells + wrap(p)))
    return [0, 1, 2, 3].map(k => (halves[data[a + k]]*(1 - s) + halves[data[b + k]]*s)*(1 - t) + (halves[data[c + k]]*(1 - s) + halves[data[d + k]]*s)*t)
  }
  /** How high the snow stands at a point after all that has pressed it. For feet: see foot-contact.js. */
  map.surface = (px, pz) => max(0, log.deepAt(px, pz) + map.at(px, pz)[0])
  const hear = mark => mark === null ? all() : mark && press(mark, map.x0, map.z0, map.x0 + cells, map.z0 + cells)
  log.listeners.add(hear)
  map.stop = () => log.listeners.delete(hear)
  map.x0 = round(x/cell/B)*B - cells/2; map.z0 = round(z/cell/B)*B - cells/2
  all()
  return map
}
