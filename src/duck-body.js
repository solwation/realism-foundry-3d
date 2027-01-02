import { clamp, ease, mix, normalsOf, Shell, spineOn, tangentsOf } from './bird-kit.js'
import { never } from './steps.js'

// The shape of a duck and what moves it, in plain numbers: centimetres, feet on y = 0, facing +Z. Nothing here needs Three.js.
// One closed shell runs along the spine from the tail to the bill. Everything else is fixed to it.

/** Along the spine: z, y, tilt of the cross section in degrees, half width, height above and below. */
const mallard = [
  [-19.2, 15.9, 8, 1.7, .6, 1.0], [-16.8, 15.3, 6, 3.5, 1.8, 2.8], [-12.7, 14.7, 1, 5.7, 3.8, 4.8], [-8.2, 14.3, -1, 7.4, 5.4, 6.0], [-3.5, 14.1, 2, 8.3, 6.3, 6.9],
  [1.3, 14.5, 7, 8.3, 5.9, 7.0], [4.8, 15.7, 19, 7.5, 5.5, 6.7], [6.6, 18.1, 43, 5.8, 4.6, 5.2], [6.7, 21.4, 72, 3.8, 3.2, 3.3], [6.4, 24.8, 88, 2.4, 2.15, 2.15],
  [6.3, 27.3, 86, 1.95, 2.0, 1.95], [6.85, 29.5, 63, 2.05, 2.25, 2.3], [8.6, 31.05, 40, 2.25, 2.8, 2.8], [10.4, 31.65, 19, 2.15, 2.65, 2.6], [11.65, 31.2, 1, 1.7, 1.9, 1.95], [12.3, 30.35, -14, 1.12, 1.1, 1.12]]
// A mallard a day old: 32 g, a tarsus of 20 mm and a bill of 15 mm. A ball of down with another ball on top, and hardly any neck.
const downy = [
  [-4.5, 4.75, 10, .35, .25, .3], [-3.95, 4.6, 8, 1.05, .8, .85], [-2.95, 4.45, 5, 1.75, 1.5, 1.5], [-1.7, 4.4, 3, 2.2, 2.0, 1.95], [-.4, 4.45, 6, 2.35, 2.15, 2.1],
  [.7, 4.65, 14, 2.3, 2.1, 2.1], [1.4, 5.1, 30, 2.05, 1.85, 2.0], [1.75, 5.7, 50, 1.72, 1.6, 1.75], [1.9, 6.2, 64, 1.5, 1.4, 1.5], [2.0, 6.6, 72, 1.4, 1.28, 1.36],
  [2.1, 6.95, 72, 1.38, 1.26, 1.28], [2.35, 7.3, 58, 1.42, 1.4, 1.3], [2.8, 7.65, 36, 1.45, 1.55, 1.36], [3.4, 7.72, 15, 1.36, 1.5, 1.24], [4.0, 7.5, -3, 1.0, 1.05, .9], [4.4, 7.25, -14, .52, .5, .5]]

/** Each bird: its spine, and where the other parts sit. Rows are places along the spine, and turns go from the back (0) to the belly (1). */
export const birds = {
  drake: { rows: mallard, eye: { row: 13, turn: .42, r: .59 }, bill: { long: 5.5, wide: 1.25, high: 2.2, tilt: 24 }, hip: [4.1, 11.4, -1], heel: [4.4, 5.1, -1.5], toe: [4.6, .75, .35], foot: 6.2, shank: .48, tail: { long: 7.4, wide: 4.2 }, curls: 1, wings: true, withers: 20 },
  hen: { rows: mallard.map(([z, y, tilt, w, up, down]) => [z*.94, y > 20 ? 20 + .94*(y - 20) : y, tilt, w*.95, up*.95, down*.95]), eye: { row: 13, turn: .42, r: .55 }, bill: { long: 5.15, wide: 1.2, high: 2.08, tilt: 24 }, hip: [3.9, 11.4, -.9], heel: [4.2, 5.1, -1.4], toe: [4.4, .75, .3], foot: 5.9, shank: .46, tail: { long: 6.9, wide: 4 }, curls: 0, wings: true, withers: 20 },
  duckling: { rows: downy, eye: { row: 13, turn: .43, r: .27 }, bill: { long: 1.5, wide: .46, high: .92, tilt: 20 }, hip: [1.15, 3.8, -.2], heel: [1.25, 1.95, -1.05], toe: [1.35, .25, 0], foot: 2.3, shank: .17, tail: { long: .9, wide: .6 }, curls: 0, wings: false, down: .3, withers: 6 }
}
export const details = { full: { along: 78, round: 36, wing: 30, bill: [14, 16], leg: 10 }, light: { along: 26, round: 14, wing: 14, bill: [6, 8], leg: 5 } }
const SIDES = ['Left', 'Right'], LIMBS = ['Lid', 'Wing', 'Arm', 'Forearm', 'Hand', 'Thigh', 'Shin', 'Foot']
/** The bones in the order of the rig, whatever the bird. Left is +X. */
export const jointNames = ['Hips', 'Tail', 'Neck1', 'Neck2', 'Neck3', 'Head', 'Jaw', ...SIDES.flatMap(side => LIMBS.map(name => name + side))]
export const parentOf = { Tail: 'Hips', Neck1: 'Hips', Neck2: 'Neck1', Neck3: 'Neck2', Head: 'Neck3', Jaw: 'Head', ...Object.fromEntries(SIDES.flatMap(s => [['Lid', 'Head'], ['Wing', 'Hips'], ['Arm', 'Hips'], ['Forearm', 'Arm'], ['Hand', 'Forearm'], ['Thigh', 'Hips'], ['Shin', 'Thigh'], ['Foot', 'Shin']].map(([a, b]) => [a + s, LIMBS.includes(b) ? b + s : b]))) }

/** Where each picture lies in the texture: u, v, width and height, in shares. */
export const islands = { body: [0, 0, 1, .5], folded: [0, .505, 1, .17], top: [0, .68, .5, .195], under: [.5, .68, .5, .195], tail: [0, .88, .2, .12], bill: [.22, .88, .2, .12], foot: [.44, .88, .12, .12], eye: [.58, .88, .05, .12], curl: [.65, .88, .05, .12], lid: [.72, .88, .05, .12] }
const inside = (name, u, v) => { const [x, y, w, h] = islands[name], e = .0025; return [x + e + clamp(u)*(w - 2*e), y + e + clamp(v)*(h - 2*e)] }

export const spineOf = bird => spineOn(birds[bird].rows)

/** A place on the bill as [y, z]: t from the feathers (0) to the tip (1) along its slope, h over its middle in shares of its height. */
const billAt = ({ long, high, tilt }, { y, z }) => { const a = tilt*Math.PI/180; return (t, h) => [y - t*long*Math.sin(a) + h*high*Math.cos(a), z + t*long*Math.cos(a) + h*high*Math.sin(a)] }
/** The bones of a standing bird, in centimetres. */
export function restOf(bird) {
  const b = birds[bird], spine = spineOf(bird), point = row => { const p = spine.at(row); return [0, p.y, p.z] }, k = b.withers/20, out = {
    Hips: [0, spine.at(4).y, spine.at(4).z], Tail: point(1.3), Neck1: point(7.1), Neck2: point(9), Neck3: point(10.6), Head: point(12)
  }
  const face = spine.at(spine.last)
  const gape = billAt(b.bill, face)(-.08, -.33)
  out.Jaw = [0, ...gape]
  SIDES.forEach((side, i) => {
    const s = i ? -1 : 1, flip = ([x, y, z]) => [s*x, y, z]
    out['Lid' + side] = flip(spine.on(b.eye.row, b.eye.turn, -.5*b.eye.r))
    out['Wing' + side] = flip(spine.on(6.4, .3))
    out['Arm' + side] = flip([5.4*k, 17.2*k, 6.4*k])
    out['Forearm' + side] = flip([16.4*k, 17.6*k, 3.2*k])
    out['Hand' + side] = flip([27.5*k, 17.6*k, 7.4*k])
    out['Thigh' + side] = flip(b.hip); out['Shin' + side] = flip(b.heel); out['Foot' + side] = flip(b.toe)
  })
  return out
}

/** Which bones carry the spine at a row. */
const SPINE = [['Tail', .9], ['Hips', 2.2], ['Hips', 6.6], ['Neck1', 8], ['Neck2', 9.8], ['Neck3', 11.1], ['Head', 12.3]]
function carry(row) {
  let i = 0
  while (i < SPINE.length - 1 && row > SPINE[i + 1][1]) i++
  if (row <= SPINE[0][1] || i === SPINE.length - 1) return [[SPINE[i][0], 1]]
  const t = ease(row, SPINE[i][1], SPINE[i + 1][1])
  return SPINE[i][0] === SPINE[i + 1][0] ? [[SPINE[i][0], 1]] : [[SPINE[i][0], 1 - t], [SPINE[i + 1][0], t]]
}

/** The folded wing lies over the side: a (0 shoulder, 1 tip) and b (0 back edge, 1 lower edge) to a row and turn of the spine. */
const FOLD = [[6.6, .30, .03, 0], [6.15, .305, .125, .25], [5.4, .295, .185, .5], [4.5, .275, .215, .68], [3.6, .262, .21, .8], [2.7, .25, .185, .88], [1.9, .225, .14, .95], [1.15, .19, .085, 1.05], [.5, .16, .04, 1.15]]
function foldAt(a) {
  const x = a*(FOLD.length - 1), i = Math.min(FOLD.length - 2, Math.floor(x)), t = x - i, s = t*t*(3 - 2*t)
  return FOLD[i].map((v, k) => mix(v, FOLD[i + 1][k], k ? s : t))
}
/** A duckling has only a stub of a wing. */
const stub = ([row, turn, half, lift]) => [5.35 + .42*(row - 4.5), .37 + .5*(turn - .25), .5*half, .55*lift]
/** The open wing seen from above, along the span: leading and trailing edge. */
const LEAD = [[5, 8.2], [12, 7.2], [20, 7.4], [28, 9.8], [34, 8.6], [40, 5.6], [45, .8], [47.5, -4]], TRAIL = [[5, -6.5], [14, -7.5], [26, -7], [30, -8.6], [36, -9.4], [41, -9], [45, -7.6], [47.5, -5]]
const along = (table, x) => { let i = 0; while (i < table.length - 2 && x > table[i + 1][0]) i++; const [a, b] = [table[i], table[i + 1]]; return mix(a[1], b[1], clamp((x - a[0])/(b[0] - a[0]))) }
const SPAN = [5, 47.5]

/** The whole bird: { bird, detail, position, normal, tangent, uv, index, joints, weights, parts, rest } in typed arrays and centimetres, so a worker can hand it over. */
export function* duckShapeSteps({ bird, detail = 'full' }, spent = never) {
  if (!Object.hasOwn(birds, bird)) throw RangeError('Unknown bird: ' + bird)
  if (!Object.hasOwn(details, detail)) throw RangeError('Unknown detail: ' + detail)
  const b = birds[bird], D = details[detail], spine = spineOf(bird), rest = restOf(bird), k = b.withers/20, s = new Shell(jointNames), { last } = spine, lit = [], part = v => v - Math.floor(v)
  s.part('Body', () => {
    s.net(D.along, D.round, (i, j) => { const row = spine.rowAt(i), turn = j*2, half = turn <= 1 ? turn : 2 - turn, p = spine.on(row, half); return [[turn <= 1 ? p[0] : -p[0], p[1], p[2]], inside('body', i, half), carry(row)] }, { round: true })
    for (const row of [0, last]) {
      const c = spine.at(row), middle = s.add([0, c.y, c.z], inside('body', row/last, .5), carry(row)), from = row ? D.along*D.round : 0, first = s.index.length
      for (let j = 0; j < D.round; j++) s.index.push(middle, from + j, from + (j + 1) % D.round)
      s.face(first, [0, 0, row ? 1 : -1])
    }
  })
  // Down stands out from the skin in fine wisps, each with the colour and the light of the place where it grows.
  let bare = [0, 0]
  if (b.down) s.part('Down', () => {
    const wisps = detail === 'full' ? 1450 : 260, wide = detail === 'full' ? .032 : .08
    bare = [s.count]
    for (let n = 0; n < wisps; n++) {
      const r = part(n*.7548777), turn = part(n*.5698403), row = spine.rowAt(.03 + .93*r), a = turn*2, half = a <= 1 ? a : 2 - a, side = a <= 1 ? 1 : -1, face = row > 11.5 ? .45 : row > 8 ? .7 : 1
      const long = b.down*face*(detail === 'full' ? 1 : 1.3)*(.55 + .7*part(n*.618034)), lie = .55 + .5*part(n*.414214), from = spine.on(row, half, -.06), to = spine.on(Math.max(0, row - lie*long/(spine.long/last)*1.3), clamp(half + .05*(part(n*.3247) - .5)), long*.75), l = part(n*.8191725)*Math.PI
      const skin = spine.on(row, half, 1).map((v, k) => v - spine.on(row, half)[k]), base = [[Math.cos(l), 0, Math.sin(l)], [-Math.cos(l), 0, -Math.sin(l)]], uv = inside('body', spine.share(row), half), up = [side*skin[0], skin[1], skin[2]]
      const at = [...base.map(d => [side*from[0] + wide*d[0], from[1] + wide*d[1], from[2] + wide*d[2]]), [side*to[0], to[1], to[2]]].map(p => s.add(p, uv, carry(row)))
      s.index.push(at[0], at[1], at[2], at[1], at[0], at[2])
      lit.push(up, up, up)
    }
    bare.push(s.count)
  })
  if (spent()) yield
  // The tail: a fan of stiff feathers, a little cupped.
  s.part('Tail', () => {
    const { z, y } = spine.at(.9), n = detail === 'full' ? 16 : 8, { long, wide } = b.tail
    for (const side of [1, -1]) s.net(n === 16 ? 5 : 3, n, (i, j) => {
      const q = 2*j - 1, notch = b.wings ? .05*Math.abs(Math.sin(j*Math.PI*8)) : 0, l = long*i*(1 - .3*q*q - notch*i), w = mix(.62, 1, i)*wide*q
      return [[w, y + .3*k - .1*l - .22*w*w/wide + side*.06*k*(1 - i), z - .6*k - l], inside('tail', j, side > 0 ? i*.5 : .5 + i*.5), [['Tail', 1]]]
    }, { out: [0, side, 0] })
  })
  if (b.curls) s.part('Curls', () => {
    const { z, y } = spine.at(1), n = detail === 'full' ? 9 : 5
    for (const [x, turn, size] of [[-.55, -.35, 1], [.5, .3, .92], [0, .05, 1.12]]) for (const side of [1, -1]) s.net(n, 1, (i, across) => {
      const j = side > 0 ? across : 1 - across, a = 4.1*i, r = 1.5*size*(1 - .35*i), w = (j - .5)*.95*(1 - .6*i*i), up = y + 1.1 + r*(1 - Math.cos(a)), back = z - 1.4 - 1.6*i - r*Math.sin(a)
      return [[x + w*Math.cos(turn) + turn*2.2*i, up, back + w*Math.sin(turn)], inside('curl', j, i), [['Tail', 1]]]
    }, { out: [0, 0, side] })
  })
  if (spent()) yield
  SIDES.forEach((side, n) => {
    const sign = n ? -1 : 1, flip = ([x, y, z]) => [sign*x, y, z]
    s.part('Folded wing ' + side.toLowerCase(), () => s.net(D.wing, detail === 'full' ? 10 : 5, (i, j) => {
      const [row, turn, half, lift] = b.wings ? foldAt(i) : stub(foldAt(i)), q = 2*j - 1, edge = 1 - Math.abs(q)**3
      const p = spine.on(row, clamp(turn + q*half, .01), (lift*edge + (i > .8 ? .35*(i - .8)/.2 : 0) - .12)*k*(i > .985 ? .8 : 1))
      return [flip(p), inside('folded', i, j), [['Wing' + side, 1]]]
    }, { out: [sign, .4, 0] }))
    if (b.wings) for (const face of [1, -1]) s.part((face > 0 ? 'Wing top ' : 'Wing under ') + side.toLowerCase(), () => {
      const feathers = detail === 'full' ? 22 : 11, columns = 2*feathers, rows = detail === 'full' ? 7 : 4
      s.net(rows, columns, (i, j) => {
        const x = mix(...SPAN, j), tip = ease(x, 29, 46), lead = along(LEAD, x), trail = along(TRAIL, x), notch = Math.round(j*columns) % 2 ? 0 : mix(.02, .2, tip)*ease(i, .5, 1)
        // Feathers near the tip point outwards, so the gaps between them do too.
        const z = mix(lead, trail, i*(1 - notch)), chord = lead - trail, arch = .07*chord*Math.sin(Math.PI*Math.min(1, i*1.25)**.7)*(1 - .6*tip), thick = .055*chord*(1 - i)**1.2*Math.sqrt(Math.min(1, 9*i))*(1 - tip)
        const elbow = ease(x, 14.5, 18.5), wrist = ease(x, 25.5, 30)
        return [flip([x*k + tip*i*(j < .999 ? 1.6 : 0)*k, (17.4 + arch + face*(thick + .02) - 1.2*Math.max(0, i - .6)*(1 - tip))*k, z*k]), inside(face > 0 ? 'top' : 'under', j, i), [['Arm' + side, 1 - elbow], ['Forearm' + side, elbow*(1 - wrist)], ['Hand' + side, wrist]]]
      }, { out: [0, face, 0] })
    })
    // The eye, and a lid that turns down over it.
    const e = spine.on(b.eye.row, b.eye.turn, -.5*b.eye.r), m = detail === 'full' ? 12 : 6
    s.part('Eye ' + side.toLowerCase(), () => s.net(m/2, m, (i, j) => {
      const a = i*Math.PI/2, t = j*2*Math.PI, r = b.eye.r
      return [flip([e[0] + r*Math.cos(a)*.85, e[1] + r*Math.sin(a)*Math.sin(t), e[2] + r*Math.sin(a)*Math.cos(t)]), inside('eye', .5, i), [['Head', 1]]]
    }, { round: true, out: [sign, 0, 0] }))
    s.part('Lid ' + side.toLowerCase(), () => s.net(m, m/2, (i, j) => {
      // A slice of a ball that turns about Z: shut it covers the eye, open it lies inside the brow.
      const a = i*Math.PI, t = (j - .5)*3, r = b.eye.r*1.05
      return [flip([e[0] + r*Math.sin(a)*Math.cos(t)*.9, e[1] + r*Math.sin(a)*Math.sin(t), e[2] + r*Math.cos(a)]), inside('lid', .5, j), [['Lid' + side, 1]]]
    }, { out: [sign, 0, 0] }))
    // Leg and webbed foot.
    const full = detail === 'full', [h, e2, t] = [b.hip, b.heel, b.toe], r = b.shank, { leg } = D, between = (p, q, i) => p.map((v, a) => mix(v, q[a], i))
    /** Rings along rows of { at, way, wide, deep, held, v }, each square to its way in the plane of the leg. */
    const rings = (rows, columns, skin) => s.net(rows.length - 1, columns, (i, j) => {
      const { at, way, wide, deep = wide, held, v = 0 } = rows[Math.round(i*(rows.length - 1))], a = j*2*Math.PI, l = Math.hypot(way[1], way[2])
      return [flip([at[0] + wide*Math.cos(a), Math.max(.02*k, at[1] + deep*Math.sin(a)*way[2]/l), at[2] - deep*Math.sin(a)*way[1]/l]), skin(v, j, a), held]
    }, { round: true })
    /** A bend at `b`, rounded off `soft` before and after it. */
    const bend = (a, b, c, soft, i) => {
      const from = between(b, a, soft/Math.hypot(...b.map((v, q) => a[q] - v))), to = between(b, c, soft/Math.hypot(...b.map((v, q) => c[q] - v)))
      return { at: between(between(from, b, i), between(b, to, i), i), way: b.map((v, q) => mix(v - from[q], to[q] - v, i)) }
    }
    const thigh = [['Thigh' + side, 1]], shin = [['Shin' + side, 1]], foot = [['Foot' + side, 1]], down = e2.map((v, q) => v - h[q])
    // The feathers of the thigh end where the belly does, and the leg is bare from there.
    const bare = between(h, e2, b.wings ? .76 : .9)
    s.part('Thigh ' + side.toLowerCase(), () => rings([0, .5, 1].map(i => ({ at: between(h, bare, i), way: down, wide: mix(2.1*k, r*1.08, i**1.3), held: thigh, v: i })), leg, (v, j, a) => inside('body', .36 + .05*v, .86 + .1*Math.cos(a))))
    // One skin from there, thick at the heel and slender over the ankle, into the sole. It is deeper than it is wide.
    const sole = [t[0] + .1*k, .3*k, t[2] + 1.1*k], turn = [0, .5, 1]
    s.part('Leg ' + side.toLowerCase(), () => {
      rings([
        { at: between(h, bare, .9), way: down, wide: r*.84, deep: r, held: thigh },
        ...turn.map(i => ({ ...bend(h, e2, t, 1.5*r, i), wide: r*(.9 + .12*Math.sin(Math.PI*i)), deep: r*(1.06 + .2*Math.sin(Math.PI*i)), held: [['Thigh' + side, 1 - i], ['Shin' + side, i]], v: .2 + .1*i })),
        { at: between(e2, t, .58), way: t.map((v, q) => v - e2[q]), wide: r*.7, deep: r*.86, held: shin, v: .55 },
        ...(full ? turn : [0, 1]).map(i => ({ ...bend(e2, t, sole, 1.1*r, i), wide: r*(.76 + .3*i), deep: r*(.88 - .1*i), held: [['Shin' + side, 1 - i], ['Foot' + side, i]], v: .8 + .1*i })),
        { at: sole, way: sole.map((v, q) => v - t[q]), wide: r*.3, deep: r*.1, held: foot, v: .95 }
      ], full ? 8 : leg, (v, j) => inside('foot', .1 + .2*Math.abs(2*j - 1), v))
      /** A toe from `from` along the ground with a soft end and a small dark claw. Its root is a point inside the sole. `u` is its place in the picture. */
      const toe = (from, turned, long, thick, u, fall = 0) => {
        const points = full && !fall ? [0, .3, .6, .9, .945, 1] : [0, .92, 1], c = Math.cos(turned), x = Math.sin(turned)
        s.net(points.length - 1, points.length > 3 ? 6 : 4, (i, j) => {
          const q = points[Math.round(i*(points.length - 1))], a = j*2*Math.PI, claw = q > .94
          const w = thick*(claw ? .42*(1 - .85*(q - .945)/.055) : q ? mix(1, .6, q) : .45)*(q > .92 && !claw ? .8 : 1), high = from[1] + fall*q - (from[1] + fall - .72*w)*ease(q, 0, fall ? 1 : .3), side2 = w*Math.cos(a)
          return [flip([from[0] + long*q*x + side2*c, Math.max(.02*k, high + .85*w*Math.sin(a)), from[2] + long*q*c - side2*x]), inside('foot', clamp(u + .022*Math.cos(a), .352, .948), q*.99), foot]
        }, { round: true })
      }
      // Three toes, the middle one longest, and a small one behind that hardly reaches the ground.
      const F = b.foot, middle = .1, apart = .6, reach = [.84, 1, .93], root = [t[0], .36*k, t[2] + .15*k]
      for (const n of [0, 1, 2]) toe(root, middle + (n - 1)*apart, F*reach[n] - .6*k, .3*k, .35 + .3*n)
      toe([t[0] - .05*k, .62*k, t[2] + .1*k], Math.PI + .25, 1.6*k, .17*k, .65, -.5*k)
      // The web hangs between them a little lower than their backs, and its edge bows inwards.
      const fan = full ? 8 : 4, edge = q => { const n = Math.min(1, Math.floor(q*2)); return .88*F*mix(reach[n], reach[n + 1], q*2 - n)*(1 - .13*Math.sin(q*Math.PI*2)**2) }
      for (const face of [1, -1]) s.net(full && face > 0 ? 2 : 1, fan, (i, j) => {
        const a = middle + (2*j - 1)*apart, l = mix(.06*F, edge(j), i)
        return [flip([root[0] + l*Math.sin(a), (face > 0 ? mix(.34, .15, ease(i, 0, .5)) : .06)*k, root[2] + l*Math.cos(a)]), inside('foot', .35 + .6*j, i*.93), foot]
      }, { out: [0, face, 0] })
    })
  })
  if (spent()) yield
  // The bill: as deep as the face where it starts and soon flat, broadest near the end. Two halves, and the lower one opens.
  const { long, wide } = b.bill, face = spine.at(last), [rows, round] = D.bill, place = billAt(b.bill, face)
  const width = t => wide*(.86 - .07*Math.sin(Math.PI*clamp(t*1.6)) + .14*ease(t, .35, .8))*Math.sqrt(Math.max(0, 1 - (clamp((t - .74)/.26))**2*.97))
  const ridge = t => -.07 + .57*Math.exp(-3.1*Math.max(0, t)), keel = t => -.5 + .2*clamp(t)**2.4, mouth = t => keel(t) + .17*(1 - .6*t)
  for (const upper of [true, false]) s.part(upper ? 'Upper bill' : 'Lower bill', () => {
    const from = s.net(rows, round, (i, j) => {
      const t = -.16 + 1.16*(1 - (1 - i)**1.5), a = j*2*Math.PI, c = Math.cos(a), x = Math.sin(a), w = width(t)*(upper ? 1 : .88), m = mouth(t), e = ease(t, .2, .6)
      const h = upper ? c > 0 ? mix(m, ridge(t), c**mix(.85, .6, e)) : m + .02*c : c > 0 ? m - .012 : mix(m, keel(t), -c)
      return [[w*Math.sign(x)*Math.abs(x)**mix(.9, .75, e), ...place(upper ? t : Math.min(t, t*.97), h)], inside('bill', t, upper ? .48*(.5 + .5*c) : .55 + .4*(.5 - .5*c)), [[upper ? 'Head' : 'Jaw', 1]]]
    }, { round: true })
    const tip = s.add(s.position.slice(3*(from + rows*round), 3*(from + rows*round) + 3).map((v, q) => q ? v : 0), inside('bill', 1, upper ? .3 : .8), [[upper ? 'Head' : 'Jaw', 1]])
    const first = s.index.length
    for (let j = 0; j < round; j++) s.index.push(tip, from + rows*round + j, from + rows*round + (j + 1) % round)
    s.face(first, [0, 0, 1])
  })
  const normal = normalsOf(s.position, s.index)
  lit.forEach((n, i) => n.forEach((v, k) => { normal[3*(bare[0] + i) + k] = v/Math.hypot(...n) }))
  const tangent = tangentsOf(s, normal)
  return { bird, detail, position: new Float32Array(s.position), normal: new Float32Array(normal), tangent: new Float32Array(tangent), uv: new Float32Array(s.uv), index: new Uint32Array(s.index), joints: new Uint16Array(s.joints), weights: new Float32Array(s.weights), parts: s.parts, rest }
}
