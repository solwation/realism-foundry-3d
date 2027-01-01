import { BufferAttribute, BufferGeometry, Color, DoubleSide, Vector3 } from 'three'
import { bindTo, fabric, forearm, leaveOut, onCloth, panel, repeat, rims, sleeve, vertices } from './clothes.js'
import { reach, ringOf, section } from './skirt.js'
import { mapped } from './steps.js'

// An open blazer and a zipped jacket over any top with sleeves.
//
// The shell is the wearer's own shirt, moved outwards. Every point keeps the bones
// of the shirt below it, so the two never cross. Below the shirt it goes on over the
// trousers or the skirt and takes their bones. On the trunk the cloth hangs from
// what stands out, instead of following the hollows. What the jacket hides is left out.
//
// The slow parts are steps, as in steps.js, and so is the `mesh` they are given.
// Metres in the figure's own frame at rest, +X to its left, +Y up and +Z forward.

export const jacketCuts = ['none', 'blazer', 'zip']
const { abs, cos, hypot, max, min, sin, PI } = Math, tau = 2*PI
const clamp = (x, a = 0, b = 1) => min(b, max(a, x))
const ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const mix = (a, b, t) => a + (b - a)*t
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const front = v(0, 0, -1), up = v(0, 1, 0)
const flat = points => points.flatMap(p => [p.x, p.y, p.z])

/** How far below the lowest point of the shirt's hem each cut ends, how loose it is, and its band. Millimetres at 1.75 m. */
const cuts = {
  blazer: { drop: 62, loose: 9, fall: .1, waist: .2, sleeve: [12, 11, 12], band: 0 },
  zip: { drop: 62, loose: 13, fall: .05, waist: .05, sleeve: [15, 14, 8], band: 44 }
}
const thick = 2.6 // The cloth with its lining.

/**
 * The outline of the trunk in a jacket at every height, as how far it reaches in each direction. `bodice` is
 * the shirt without its sleeves and `hips` is what is worn below. Both are lists of { points, index }.
 */
export function* jacketOutline(kind, { bodice, hips, top, hem, size }, spent) {
  const { loose, fall, waist, band } = cuts[kind], mm = size/1000, count = Math.ceil((top - hem)/(9*mm)), levels = []
  const directions = reach([]).map((_, i, all) => i/all.length)
  for (let i = 0; i <= count; i++) {
    if (spent()) yield
    const y = mix(top, hem, i/count), now = reach([])
    // The cut is open at its ends, so look a little further in.
    for (const { points, index } of [...bodice, ...hips]) for (const at of [y, y + 4*mm, y - 4*mm]) reach(section(points, index, at), now)
    const last = levels.at(-1)
    if (last) now.forEach((r, w) => {
      const side = sin(tau*directions[w])**2
      now[w] = max(r + loose*mm, last[w] - mix(fall, fall + waist, side)*(top - hem)/count)
    })
    else now.forEach((r, w) => { now[w] = r + loose*mm })
    levels.push(now)
  }
  // From below it widens towards the hips without a ledge.
  for (let i = count - 1; i >= 0; i--) levels[i].forEach((r, w) => { levels[i][w] = max(r, levels[i+1][w] - .3*(top - hem)/count) })
  const at = y => {
    const f = clamp((top - y)/(top - hem))*count, i = min(count - 1, Math.floor(f)), t = f - i
    return levels[i].map((r, w) => mix(r, levels[i+1][w], t))
  }
  return { waist: top, hem, size, at, band }
}

/** Where the jacket on this shirt begins below the arms and where it ends. */
export function jacketSpan(kind, points, arm, size) {
  let low = Infinity, pit = Infinity
  points.forEach((p, i) => { if (arm(i) < .05) low = min(low, p.y); if (arm(i) > .25 && arm(i) < .75) pit = min(pit, p.y) })
  return { hem: low - cuts[kind].drop*size/1000, top: pit }
}

/**
 * What hanging hair rests on: the triangles of the shirt, thicker by the jacket, and a slope over the collar.
 * Corners are [x, y, z] in millimetres. A rolled neck has a slope too.
 */
export function* underHair(shirt, index, { jacket: kind, top }, spent) {
  const worn = kind !== 'none', at = new Map(), lift = worn ? 16 : 0
  for (const [t, face] of shirt.entries()) {
    if (!(t & 255) && spent()) yield
    const [a, b, c] = face.map(p => v(...p)), n = b.clone().sub(a).cross(c.clone().sub(a))
    face.forEach((p, k) => { const i = index[3*t+k]; if (!at.has(i)) at.set(i, { p: v(...p), n: v() }); at.get(i).n.add(n) })
  }
  const over = i => { const { p, n } = at.get(i); return p.clone().addScaledVector(n.clone().normalize(), lift) }
  const ring = rims(index).sort((a, b) => b.reduce((s, i) => s + at.get(i).p.y, 0)/b.length - a.reduce((s, i) => s + at.get(i).p.y, 0)/a.length)[0]
  const middle = ring.reduce((s, i) => s.add(at.get(i).p), v()).divideScalar(ring.length), tall = kind === 'zip' ? 48 : kind === 'blazer' && top !== 'roll-neck' ? 30 : 56, wide = worn ? 24 : 12
  const rows = [[wide + 8, 0], [.5*wide, .6*tall], [-6, tall + 6], [-25, tall + 30]].map(([out, up]) => ring.map(i => { const { p } = at.get(i); return v(p.x - middle.x, 0, p.z - middle.z).normalize().multiplyScalar(out).add(p).setY(p.y + up) }))
  const faces = [], put = (...points) => faces.push(points.map(p => [p.x, p.y, p.z]))
  if (spent()) yield
  for (let t = 0; t < index.length; t += 3) put(over(index[t]), over(index[t+1]), over(index[t+2]))
  rows.slice(1).forEach((high, k) => ring.forEach((_, i) => { const low = rows[k], j = (i+1)%ring.length; put(low[i], low[j], high[j]); put(low[i], high[j], high[i]) }))
  return faces
}

/** Runs a ring's own outline: how far it reaches from `middle` towards (dx, dz). */
function radiusOf(ring, middle) {
  return (dx, dz) => {
    let to = 0
    ring.forEach((a, i) => {
      const b = ring[(i+1)%ring.length], ax = a[0] - middle[0], az = a[1] - middle[1], bx = b[0] - middle[0], bz = b[1] - middle[1], d = dx*(bz-az) - dz*(bx-ax)
      if (!d) return
      const t = (ax*(bz-az) - az*(bx-ax))/d, u = (ax*dz - az*dx)/d
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) to = max(to, t)
    })
    return to
  }
}

/** Four bones from a mix of others, given as [ties, weight]. */
function blend(list) {
  const share = new Map()
  for (const [[bones, weights], w] of list) bones.forEach((b, k) => { if (weights[k]*w) share.set(b, (share.get(b) ?? 0) + weights[k]*w) })
  const most = [...share].sort((a, b) => b[1] - a[1]).slice(0, 4)
  while (most.length < 4) most.push([0, 0])
  const total = most.reduce((sum, [, w]) => sum + w, 0) || 1, out = most.map(([, w]) => Math.round(w/total*255))
  out[0] += 255 - out.reduce((sum, w) => sum + w, 0)
  return [most.map(([b], i) => out[i] ? b : 0), out]
}

/** The bones of a point are looked up once, though its cloth, facing and edge all ask. */
const once = tie => { let found; return () => found ??= tie() }

/** Keeps the part of a surface where `inside` is above 0, with new points exactly on the line between. */
function* clip({ points, index, ties }, inside, spent) {
  const side = yield* mapped(points, inside, spent), out = { points: [], index: [], ties: [] }, made = new Map()
  const keep = i => { if (!made.has(i)) { made.set(i, out.points.push(points[i]) - 1); out.ties.push(ties[i]) } return made.get(i) }
  const cross = (a, b) => {
    const key = min(a, b) + ',' + max(a, b)
    if (!made.has(key)) {
      let [lo, hi] = side[a] > 0 ? [a, b] : [b, a], from = 0, to = 1
      for (let k = 0; k < 26; k++) { const t = (from + to)/2; if (inside(points[lo].clone().lerp(points[hi], t)) > 0) from = t; else to = t }
      made.set(key, out.points.push(points[lo].clone().lerp(points[hi], from)) - 1)
      out.ties.push(() => blend([[ties[lo](), 1 - from], [ties[hi](), from]]))
    }
    return made.get(key)
  }
  for (let t = 0; t < index.length; t += 3) {
    if (spent()) yield
    const face = [index[t], index[t+1], index[t+2]], corners = []
    face.forEach((a, k) => {
      const b = face[(k+1)%3]
      if (side[a] > 0) corners.push(keep(a))
      if (side[a] > 0 !== side[b] > 0) corners.push(cross(a, b))
    })
    for (let k = 2; k < corners.length; k++) out.index.push(corners[0], corners[k-1], corners[k])
  }
  return out
}

/** Cuts the front of a surface in two along the line where `value` is 0, and keeps both sides. */
function split({ points, index, ties }, value, behind) {
  points = [...points]; ties = [...ties]
  const side = points.map(value), out = [], made = new Map(), cut = (a, b) => {
    if (side[a]*side[b] >= 0 || points[a].z + points[b].z < 2*behind) return
    const key = min(a, b) + ',' + max(a, b), t = side[a]/(side[a] - side[b])
    if (!made.has(key)) { ties.push(() => blend([[ties[a](), 1 - t], [ties[b](), t]])); made.set(key, points.push(points[a].clone().lerp(points[b], t)) - 1) }
    return made.get(key)
  }
  for (let t = 0; t < index.length; t += 3) {
    const face = [index[t], index[t+1], index[t+2]], cuts = face.map((a, k) => cut(a, face[(k+1)%3])), k = cuts.findIndex(c => c !== undefined)
    if (k < 0) { out.push(...face); continue }
    // From the first cut edge, a to b, with c the third corner.
    const [a, b, c] = [0, 1, 2].map(i => face[(k+i)%3]), p = cuts[k], [q, r] = [cuts[(k+1)%3], cuts[(k+2)%3]]
    if (q !== undefined) out.push(p, b, q, p, q, c, p, c, a)
    else if (r !== undefined) out.push(a, p, r, p, b, c, p, c, r)
    else out.push(a, p, c, p, b, c)
  }
  return { points, index: out, ties }
}

/** A surface as a mesh that `onCloth` and `bindTo` can read. */
function* clothOf({ points, index, ties }, bones, spent) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(flat(points)), 3))
  geometry.setIndex([...index])
  if (spent()) yield
  geometry.computeVertexNormals()
  if (spent()) yield
  if (bones) {
    const all = yield* mapped(ties, tie => tie(), spent)
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(all.flatMap(t => [...t[0]])), 4))
    geometry.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(all.flatMap(t => [...t[1]])), 4, true))
  }
  return { geometry }
}

const triangles = ({ geometry: { index } }, keep) => { const out = [], all = index.array; for (let i = 0; i < all.length; i += 3) if (keep(all[i], all[i+1], all[i+2])) out.push(all[i], all[i+1], all[i+2]); return out }

/**
 * Sews the jacket over the shirt of a figure at rest and leaves out what it hides.
 * `arm(i)` is how much of vertex i of the shirt goes with an arm, `ties(i)` its bones, and `shoulder`
 * and `lowerArm` places of joints on the left. `straight(p)` is how much of the cloth at a point hangs from the bone
 * `hips` instead of lying on a thigh.
 */
export function* sewJacket(root, mesh, { jacket: kind, jacketPattern: pattern, top, tie: knotted, height, detail }, { dye, arm, ties, shoulder, lowerArm, straight, hips, bones }, spent) {
  const size = height/1.75, mm = size/1000, room = detail === 'low', cut = cuts[kind], open = kind === 'blazer'
  const shirt = root.getObjectByName('Shirt'), body = vertices(shirt), normal = vertices({ geometry: { attributes: { position: shirt.geometry.attributes.normal } } })
  const arms = body.map((_, i) => arm(i)), rings = rims(shirt.geometry.index.array).sort((a, b) => b.reduce((s, i) => s + body[i].y, 0)/b.length - a.reduce((s, i) => s + body[i].y, 0)/a.length)
  const neck = rings[0], hemRing = rings.at(-1), sleeves = rings.slice(1, 3)
  const below = ['Skirt', 'Trousers'].map(name => root.getObjectByName(name)).find(Boolean), under = ['Skirt', 'Trousers', 'Seams', 'Briefs', 'Legs'].flatMap(name => root.getObjectByName(name) ?? [])

  // ——— The shell: the shirt moved out, hanging on the trunk and going on over the hips ———
  const span = jacketSpan(kind, body, arm, size), outline = yield* jacketOutline(kind, { ...span, size,
    bodice: [{ points: flat(body), index: triangles(shirt, (...f) => f.every(i => arms[i] < .5)) }], hips: under.map(m => ({ points: m.geometry.attributes.position.array, index: m.geometry.index.array })) }, spent)
  const { hem, top: pit } = span, floor = hem + cut.band*mm, circles = new Map()
  const round = y => {
    const key = Math.round(y/(2*mm))
    if (!circles.has(key)) {
      const { ring } = ringOf(outline.at(key*2*mm)), xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), middle = [0, (min(...zs) + max(...zs))/2]
      circles.set(key, { middle, radius: radiusOf(ring, middle), wide: max(...xs) })
    }
    return circles.get(key)
  }
  const trunk = (p, y, less = 0) => {
    const { middle, radius } = round(y), dx = p.x - middle[0], dz = p.z - middle[1], long = hypot(dx, dz) || 1, r = radius(dx, dz) - less/long
    return v(middle[0] + dx*r, y, middle[1] + dz*r)
  }
  const ring = neck.map(i => body[i]), centre = ring.reduce((s, p) => s.add(p), v()).divideScalar(ring.length)
  const beside = p => ring.reduce((best, a, i) => {
    const b = ring[(i+1)%ring.length], way = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(way)/way.lengthSq())
    return min(best, a.clone().addScaledVector(way, t).distanceTo(p))
  }, Infinity)
  // A shirt collar or a rolled neck needs room under the jacket's own.
  const collared = top === 'polo' || top === 'button-up', bulk = collared ? 7 : top === 'roll-neck' ? 7 : 0, gapNeck = (collared ? 20 : top === 'roll-neck' ? 18 : 9)*mm
  const shell = { index: [...shirt.geometry.index.array], tones: [], ties: body.map((_, i) => () => ties(i)), points: yield* mapped(body, (p, i) => {
    const out = p.clone().addScaledVector(normal[i], (7 + 2*ease(arms[i], .3, .9) + bulk*(1 - ease(beside(p), 65*mm, 130*mm)))*mm)
    const held = (1 - ease(p.y, pit - 80*mm, pit - 5*mm))*(1 - ease(arms[i], .02, .25))
    return held ? out.lerp(trunk(p, p.y), held) : out
  }, spent) }
  yield* smoothHem()
  // A tie is worn under it. The cloth goes over the blade, and the front opens round the knot or the wings of a bow.
  const silk = root.getObjectByName('Tie'), knot = silk && vertices(silk), bow = knotted === 'bow' && { wide: max(...knot.map(p => p.x)), low: min(...knot.map(p => p.y)) }
  if (knotted === 'long') yield* overBlade()
  if (spent()) yield
  // The jacket goes over to the bones of what is worn below. A shirt ends inside a skirt, so there it does at the
  // waistband. Over trousers it begins above the shirt's hem, and a raised thigh bends more cloth than one row.
  const lying = bones && underneath(below ?? shirt), hanging = [[hips, 0, 0, 0], [255, 0, 0, 0]]
  const seat = straight ? p => blend([[lying(p), 1 - straight(p)], [hanging, straight(p)]]) : lying, skirted = below?.name === 'Skirt'
  if (bones && below) {
    const [from, to, most] = skirted ? [-55, -15, 1].map((d, k) => k < 2 ? max(...vertices(below).map(p => p.y)) + d*mm : d) : [0, 80, .6].map((d, k) => k < 2 ? min(...hemRing.map(i => body[i].y)) + d*mm : d)
    if (spent()) yield
    shell.ties = shell.ties.map((own, i) => {
      const share = arms[i] < .05 ? most*(1 - ease(body[i].y, from, to)) : 0
      return share ? () => blend([[own(), 1 - share], [seat(shell.points[i]), share]]) : own
    })
  }
  // The hem follows the hips: the cloth takes over the bones of what it lies on.
  const edge = hemRing.map(i => shell.points[i])
  const add = (rows, first) => rows.reduce((last, row) => {
    const ids = row.map(([p, tie]) => { shell.ties.push(tie); return shell.points.push(p) - 1 }), n = last.length, twice = ids.length/n
    for (let i = 0; i < n; i++) {
      const [a, b] = [last[i], last[(i+1)%n]], m = Array.from({ length: twice + 1 }, (_, k) => ids[(i*twice + k)%ids.length])
      if (twice === 1) shell.index.push(a, m[0], m[1], m[1], b, a)
      else shell.index.push(a, m[0], m[1], a, m[1], b, b, m[1], m[2])
    }
    return ids
  }, first)
  const downs = cut.band ? room ? [[.6, 0, 1], [1, 0, 1], [1, 2.6, 0], [1, 2, -1]] : [[.35, 0, 1], [.7, 0, 1], [1, 0, 1], [1, 2.6, 0], [1, 1.4, -.12], [1, .6, -.5], [1, 1.6, -1]] : (room ? [.33, .66, 1] : [.25, .5, .75, 1]).map(t => [t, 0, 1])
  add(yield* mapped(downs, ([t, less, last]) => edge.map((p, i) => {
    const y = last === 1 ? mix(p.y, floor + (cut.band ? 6*mm : 0), t) : floor + last*(floor - hem), share = ease(t, 0, .6)
    return [trunk(p, y, less*mm), () => blend([[shell.ties[hemRing[i]](), 1 - share], [seat(trunk(p, cut.band && t === 1 && last >= 0 ? floor : y)), share]])]
  }), spent), hemRing)
  // Long sleeves from the short ones of the shirt.
  const lower = [-1, 1].map(side => forearm(lowerArm, side)), upArm = p => lower[Number(p.x > 0)].above(p)
  const skin = root.getObjectByName('Skin'), hand = vertices(skin), armTies = bones && bindTo(skin, hand)
  for (const start of sleeves) {
    add((yield* sleeve(start.map(i => shell.points[i]), hand, lower[Number(body[start[0]].x > 0)], { end: open ? 7 : 1, mm, room, ease: cut.sleeve, band: cut.band && 40, twice: !room, folds: !room }, spent)).map(row => row.map(p => [p, () => armTies(p)])), start)
  }

  // ——— The opening ———
  shell.ties = shell.ties.map(once)
  const whole = yield* clothOf(shell, bones, spent), { cast, tie } = onCloth(whole), facing = (x, y) => cast(v(x, y, 1), front, 2)
  const chest = min(...ring.map(p => p.y)), wide = round(pit - 60*mm).wide/(.19*size)
  // Where the edge of the front leaves the neck, seen from the front.
  const along = angle => {
    // The point of the shirt's neckline in a direction, 0 in front, and the way down the cloth from there.
    const dx = sin(angle), dz = cos(angle)
    let best
    neck.forEach((_, i) => {
      const a = ring[i], j = (i+1)%ring.length, b = ring[j], ax = a.x - centre.x, az = a.z - centre.z, bx = b.x - centre.x, bz = b.z - centre.z, d = dx*(bz-az) - dz*(bx-ax)
      const t = (ax*(bz-az) - az*(bx-ax))/d, u = (ax*dz - az*dx)/d
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = { p: a.clone().lerp(b, u), n: normal[neck[i]].clone().lerp(normal[neck[j]], u).normalize() }
    })
    const out = v(dx, 0, dz)
    return { ...best, away: out.addScaledVector(best.n, -out.dot(best.n)).normalize() }
  }
  const lay = ({ p, n, away }, d) => cast(p.clone().addScaledVector(away, d).addScaledVector(n, 45*mm), n.clone().negate(), .12*size)
  let turnAt = (open ? 50 : 22)*PI/180
  while (bow && turnAt < 1.3 && lay(along(turnAt), gapNeck).at.x < bow.wide + 12*mm) turnAt += .02
  const notch = lay(along(turnAt), gapNeck).at, clasp = open ? hem + 238*mm : chest - (bow ? 130 : 92)*mm
  const gap = open ? { clasp: 43*mm*wide, hem: 60*mm*wide } : { clasp: 0 }
  const edgeAt = y => {
    if (bow && !open && y > clasp) return mix(0, bow.wide + 8*mm, clamp((y - clasp)/(bow.low - 8*mm - clasp))) + mix(0, notch.x - bow.wide - 8*mm, clamp((y - bow.low + 8*mm)/(notch.y - bow.low + 8*mm)))
    if (y > clasp) return mix(gap.clasp, notch.x, ((y - clasp)/(notch.y - clasp))**(open ? 1.12 : 1))
    if (!open) return -1
    const corner = 46*mm, low = clamp((hem + corner - y)/corner)
    return mix(gap.clasp, gap.hem, (clasp - y)/(clasp - hem)) + corner*(1 - Math.sqrt(1 - low*low))
  }
  const byNeck = p => {
    let best = Infinity
    neck.forEach((i, k) => {
      const a = shell.points[i], way = shell.points[neck[(k+1)%neck.length]].clone().sub(a), t = clamp(p.clone().sub(a).dot(way)/way.lengthSq())
      best = min(best, a.clone().addScaledVector(way, t).distanceTo(p))
    })
    return best
  }
  const middle = round(pit - 60*mm).middle[1], ahead = p => p.z > middle ? abs(p.x) - edgeAt(p.y) : Infinity
  // Beside and behind the neck the cloth goes on further in, under the collar.
  const gapAt = angle => open ? mix(gapNeck, (collared ? 18 : top === 'roll-neck' ? 12 : 2)*mm, ease(angle, turnAt, turnAt + .5)) + 6*mm*ease(angle, turnAt, turnAt + .12)*(1 - ease(angle, turnAt + .4, turnAt + .9)) : gapNeck
  const inside = p => min(ahead(p), byNeck(p) - gapAt(Math.atan2(abs(p.x - centre.x), p.z - centre.z)))
  // Coarse cloth needs corners where the edge of the front turns, and down the middle.
  const lines = [p => p.x, p => p.y - clasp, ...open ? [p => p.y - hem - 46*mm, p => p.y - hem - 14*mm, p => p.y - (clasp + notch.y)/2] : bow ? [p => p.y - bow.low + 8*mm] : []]
  let uncut = shell
  for (const line of lines) {
    if (spent()) yield
    uncut = split(uncut, line, middle)
  }
  const worn = yield* clip(uncut, inside, spent)
  worn.ties = worn.ties.map(once)
  const outer = (yield* clothOf(worn, false, spent)).geometry.attributes.normal
  const normals = worn.points.map((_, i) => v().fromBufferAttribute(outer, i))

  // How a lapel and the collar lie: the share of the width from the fold, the height over the cloth and the shade.
  const gorge = .5, leaf = room ? [[0, .3, .9], [.14, 5, 1], [gorge, 4.6, 1], [1, 3.4, 1], [1, .3, .55]] : [[0, .3, .84], [.03, 3.4, .95], [.12, 5.2, 1], [.3, 5, 1], [gorge, 4.6, 1], [.75, 4, 1], [.985, 3.4, 1.02], [1, 2.4, .8], [1, .2, .5]]
  // The point of the lapel, the inside of the notch and the corner of the collar.
  const tip = v(notch.x + 66*mm*wide, notch.y - 40*mm), corner = v(mix(notch.x, tip.x, gorge), mix(notch.y, tip.y, gorge)), end = v(corner.x + 32*mm*wide, corner.y + 5*mm)

  // ——— Sewing ———
  const part = { position: [], index: [], tones: [], ties: [] }, trimmed = { position: [], index: [], colours: [], ties: [] }
  const put = (p, tone, bind) => { part.position.push(p.x, p.y, p.z); part.tones.push(tone); part.ties.push(bind); return part.ties.length - 1 }
  const banded = p => cut.band && (p.y < floor - 1*mm && abs(p.x) < round(p.y).wide + 9*mm || upArm(p) < 40*mm && armSide(p)) ? .74 : 1
  const armSide = p => abs(p.x) > round(p.y).wide - 4*mm
  worn.points.forEach((p, i) => put(p, banded(p), worn.ties[i]))
  part.index.push(...worn.index)
  // The turned edge and a facing inside it, as far in as anyone can look.
  const loops = rims(worn.index), rimmed = loops.flat().map(i => worn.points[i]), deep = (cut.band ? 26 : room ? 30 : 42)*mm
  const seen = yield* mapped(worn.points, p => rimmed.some(q => q.distanceToSquared(p) < deep*deep), spent), lined = new Map()
  const line = i => { if (!lined.has(i)) lined.set(i, put(worn.points[i].clone().addScaledVector(normals[i], -thick*mm), .42, worn.ties[i])); return lined.get(i) }
  for (let t = 0; t < worn.index.length; t += 3) {
    const [a, b, c] = worn.index.slice(t, t + 3)
    if (seen[a] || seen[b] || seen[c]) part.index.push(line(a), line(c), line(b))
  }
  const strip = (rows, closed, flip) => rows.reduce((last, row) => {
    const ids = row.map(([p, tone, bind]) => put(p, tone, bind))
    if (last) for (let i = 0; i < ids.length - (closed ? 0 : 1); i++) { const j = (i+1)%ids.length; part.index.push(...flip ? [last[i], ids[j], ids[i], ids[j], last[i], last[j]] : [last[i], ids[i], ids[j], ids[j], last[j], last[i]]) }
    return ids
  }, null)
  for (const loop of loops) {
    if (spent()) yield
    const outward = loop.map((i, k) => worn.points[loop[(k+1)%loop.length]].clone().sub(worn.points[loop.at(k-1)]).cross(normals[i]).normalize())
    strip((room ? [[0, 0, .8], [0, 1, .5]] : [[0, 0, .92], [1.1, .28, .8], [1.1, .72, .66], [0, 1, .5]]).map(([off, down, tone]) =>
      loop.map((i, k) => [worn.points[i].clone().addScaledVector(outward[k], off*mm).addScaledVector(normals[i], -down*thick*mm), tone, worn.ties[i]])), true)
  }
  /** Points on the cloth with a height over it: rows of [hit, lift, tone], left to right as seen and downwards. */
  const laid = (rows, flip) => strip(rows.map(row => { const line = row.map(([hit, lift, tone]) => [hit.at.clone().addScaledVector(hit.out, lift*mm), tone, () => tie(hit.at)]); return flip ? line.reverse() : line }))
  if (open) for (const side of [1, -1]) yield* lapel(side)
  yield* collar()
  if (!room) yield* seams()
  if (open) yield* pockets()
  yield* fasten()

  // The bones of the cloth straight inside a point, so that both move as one.
  function underneath(piece) {
    const { cast, tie } = onCloth(piece), near = bindTo(piece, vertices(piece))
    return p => { const { middle } = round(p.y), way = v(-p.x, 0, middle[1] - p.z).normalize(), hit = cast(p, way, .09*size); return hit ? tie(hit.at) : near(p) }
  }

  // The shirt has a small fold in the hollow of the back. The jacket hangs clear of it, so its cloth is even there.
  function* smoothHem() {
    const { points, index } = shell, low = min(...hemRing.map(i => body[i].y)), near = new Map(), own = new Set(hemRing)
    const beside = (a, b) => { if (!near.has(a)) near.set(a, new Set()); near.get(a).add(b) }
    for (let t = 0; t < index.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const [i, j] = [index[t+a], index[t+b]]
      if (own.has(i) === own.has(j)) { beside(i, j); beside(j, i) } else beside(own.has(i) ? j : i, own.has(i) ? i : j)
    }
    const loose = [...near.keys()].filter(i => body[i].y < min(low + 105*mm, pit - 85*mm))
    for (let pass = 0; pass < 6; pass++) {
      if (spent()) yield
      const next = loose.map(i => [...near.get(i)].reduce((sum, j) => sum.add(points[j]), v()).divideScalar(near.get(i).size).lerp(points[i], .5))
      loose.forEach((i, k) => { points[i] = trunk(next[k], next[k].y) })
    }
  }

  // Lifts the front of the shell off the blade of a tie, with an even slope beside it and room for its own lining.
  function* overBlade() {
    const { array } = silk.geometry.index, top = max(...knot.map(p => p.y)) - 45*mm, blade = [], { points, index } = shell, need = 5*mm
    for (let t = 0; t < array.length; t += 3) {
      if (!(t % 768) && spent()) yield
      const [a, b, c] = [0, 1, 2].map(k => knot[array[t+k]]), n = Math.ceil(max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))/(8*mm))
      if (min(a.y, b.y, c.y) < top) for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) blade.push(a.clone().multiplyScalar(n - i - j).addScaledVector(b, i).addScaledVector(c, j).divideScalar(n))
    }
    // The foremost of the blade in each 6 mm is enough.
    const cells = new Map()
    for (const p of blade) { const key = Math.round(p.x/(6*mm)) + ',' + Math.round(p.y/(6*mm)); if (!(cells.get(key)?.z >= p.z)) cells.set(key, p) }
    const over = [...cells.values()], own = new Set(points.map((p, i) => i).filter(i => normal[i].z > 0 && body[i].z > centre.z && arms[i] < .3)), faces = []
    for (let t = 0; t < index.length; t += 3) { const f = index.slice(t, t + 3); if (f.every(i => own.has(i))) faces.push(f) }
    // How much each place on the blade lacks, as [place, lack, face].
    const lacking = function* () {
      const found = []
      for (const f of faces) {
        if (spent()) yield
        const [a, b, c] = f.map(i => points[i]), d = (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)
        if (abs(d) > 1e-12) for (const q of over) {
          const u = ((q.x-a.x)*(c.y-a.y) - (q.y-a.y)*(c.x-a.x))/d, w = ((b.x-a.x)*(q.y-a.y) - (b.y-a.y)*(q.x-a.x))/d, short = q.z + need - a.z - u*(b.z-a.z) - w*(c.z-a.z)
          if (u >= 0 && w >= 0 && u + w <= 1 && short > 0) found.push([q, short, f])
        }
      }
      return found
    }
    const short = yield* lacking(), near = [...own]
    const lifts = yield* mapped(near, i => short.reduce((most, [q, lack]) => max(most, lack*(1 - ease(hypot(points[i].x - q.x, points[i].y - q.y), 10*mm, 70*mm))), 0), spent)
    near.forEach((i, k) => { points[i].z += lifts[k] })
    // Coarse faces span more than that. Lift their corners until every place is clear.
    for (let pass = 0; pass < 3; pass++) {
      const raise = new Map()
      for (const [, lack, f] of yield* lacking()) for (const i of f) raise.set(i, max(raise.get(i) ?? 0, lack))
      for (const [i, lack] of raise) points[i].z += lack
    }
  }

  /** A lapel: the point `u` of the way out from the fold and `t` of the way down, on the cloth. */
  function onLapel(side, u, t) {
    const y = mix(notch.y, clasp, t), low = mix(tip.y, clasp, t), out = edgeAt(low) + (tip.x - edgeAt(tip.y))*((1 - t)**.8*(1 + .16*sin(PI*t)))
    return facing(side*mix(edgeAt(y) + .4*mm, out, u), mix(y, low, u)) ?? facing(side*(edgeAt(y) + 2*mm), y)
  }

  function* lapel(side) {
    const rows = room ? 6 : 16, row = (t, across = leaf) => across.map(([u, lift, tone]) => [onLapel(side, u, t), mix(.2, lift, clamp((1 - t)*7)), tone])
    laid(yield* mapped(Array.from({ length: rows + 1 }), (_, k) => row((k/rows)**1.05), spent), side < 0)
    // The gorge joins the first half of the upper edge to the collar. The rest is free and has an edge of its own.
    if (spent()) yield
    const free = leaf.filter(([u]) => u >= gorge)
    laid([row(0, free.map(([u, lift]) => [u, .1, .5])), row(0, free.map(([u, lift]) => [u, lift, .8]))], side < 0)
    // The seam itself, pressed flat.
    const sewn = leaf.filter(([u]) => u <= gorge)
    laid(yield* mapped([[-2.2, .1, .95], [0, .5, .5], [2.2, .1, .95]], ([down, lift, tone]) => sewn.map(([u, own]) => {
      const { at, out } = onLapel(side, u, 0), hit = facing(at.x, at.y - down*mm)
      return [hit && hit.out.dot(out) > .5 ? hit : { at, out }, own + lift, tone]
    }), spent), side < 0)
  }

  /**
   * The collar of a blazer folds close round the neck, or round the collar of the shirt, and falls on the shoulders.
   * In front it is sewn to the lapel along the gorge and then leaves it at the notch.
   */
  function* turnedCollar() {
    // What it goes round, near the neck.
    const low = min(...ring.map(p => p.y)) - 45*mm, high = max(...ring.map(p => p.y)) + 50*mm, worn = []
    for (const name of ['Skin', 'Shirt', 'Bindings', 'Tailoring']) {
      const own = root.getObjectByName(name)
      if (!own) continue
      const points = vertices(own), { array } = own.geometry.index
      for (let i = 0; i < array.length; i += 3) {
        const face = [points[array[i]], points[array[i+1]], points[array[i+2]]]
        if (face.every(p => abs(p.x) < 170*mm && p.y > low && p.y < high)) worn.push(face)
      }
    }
    /** How far out it reaches from the middle of the neck in a direction at a height. */
    const reaches = (angle, y) => {
      const dx = sin(angle), dz = cos(angle)
      let far = 0
      for (const face of worn) {
        const cut = []
        for (let k = 0; k < 3; k++) {
          const a = face[k], b = face[(k+1)%3]
          if (a.y > y !== b.y > y) { const t = (y - a.y)/(b.y - a.y); cut.push(mix(a.x, b.x, t) - centre.x, mix(a.z, b.z, t) - centre.z) }
        }
        if (cut.length < 4) continue
        const [ax, az, bx, bz] = cut, d = dx*(bz-az) - dz*(bx-ax), t = (ax*(bz-az) - az*(bx-ax))/d, u = (ax*dz - az*dx)/d
        if (u >= -1e-6 && u <= 1 + 1e-6 && t < 170*mm) far = max(far, t)
      }
      return far
    }
    /** How high it reaches at a place. */
    const heightAt = ({ x, z }) => {
      let most = -Infinity
      for (const [a, b, c] of worn) {
        const d = (b.x-a.x)*(c.z-a.z) - (b.z-a.z)*(c.x-a.x), s = ((x-a.x)*(c.z-a.z) - (z-a.z)*(c.x-a.x))/d, t = ((b.x-a.x)*(z-a.z) - (b.z-a.z)*(x-a.x))/d
        if (s >= 0 && t >= 0 && s + t <= 1) most = max(most, a.y + s*(b.y-a.y) + t*(c.y-a.y))
      }
      return most
    }
    // Moves a point out from the neck until it is clear of the collar of the shirt.
    const clear = (p, by) => {
      const dx = p.x - centre.x, dz = p.z - centre.z, own = hypot(dx, dz), far = max(own, reaches(Math.atan2(dx, dz), p.y) + by)
      return v(centre.x + dx/own*far, p.y, centre.z + dz/own*far)
    }
    const far = p => hypot(p.x - centre.x, p.z - centre.z), dressed = collared || top === 'roll-neck', snug = (dressed ? 1.5 : 6)*mm, tall = collared ? [12, 15] : [16, 22], long = 46*mm
    // Closer together in front, where the collar turns.
    const half = room ? [0, .06, .13, .22, .34, .5, .67, .84, 1] : Array.from({ length: 25 }, (_, k) => (k/24)**1.25)
    const spokes = yield* mapped([...half, ...half.slice(0, -1).reverse().map(t => 2 - t)], t => {
      const f = min(t, 2 - t), side = t <= 1 ? 1 : -1, turn = mix(turnAt, PI, f), angle = side*turn, at = along(angle), out = v(sin(angle), 0, cos(angle))
      const start = onLapel(side, 0, 0).at, away = ease(turn, turnAt, turnAt + .42)
      return { f, side, turn, angle, at, out, away, from: hypot(start.x - centre.x, start.z - centre.z), y: mix(start.y, at.p.y + mix(...tall, ease(turn, PI/2, PI))*mm, away) }
    }, spent)
    for (let round = 0; round < 3; round++) {
      for (const s of spokes) {
        if (spent()) yield
        s.near = max(reaches(s.angle, s.y), reaches(s.angle, s.y - 3*mm)) + snug
        s.r = mix(s.from, s.near + 3*mm, ease(s.turn, turnAt, turnAt + .5))
      }
      // An even curve that stays clear.
      if (!room) for (let pass = 0; pass < 3; pass++) spokes.map((s, i) => i && i < spokes.length - 1 ? max(s.near + 3*mm*s.away, (spokes[i-1].r + 2*s.r + spokes[i+1].r)/4) : s.r).forEach((r, i) => { spokes[i].r = r })
      // The fold lies over the edge of the cloth it is sewn to.
      for (const s of spokes) if (s.f) {
        if (spent()) yield
        s.y = max(s.y, lay(s.at, gapAt(s.turn)).at.y + 3*mm*ease(s.turn, turnAt - .02, turnAt + .3))
      }
    }
    // Coarse cloth runs straight from one point to the next. It has to clear what is between them too.
    if (room) for (let pass = 0; pass < 3; pass++) for (const [i, b] of spokes.slice(1).entries()) {
      if (spent()) yield
      const a = spokes[i], at = s => v(s.out.x*(s.r - 2.8*mm), s.y - 3.4*mm, s.out.z*(s.r - 2.8*mm)), short = max(...[.2, .4, .6, .8].map(t => { const p = at(a).lerp(at(b), t); return reaches(Math.atan2(p.x, p.z), p.y) + (dressed ? 1 : 5.5)*mm - hypot(p.x, p.z) }))
      if (short > 0) for (const s of [a, b]) if (s.f) s.r += short*(a.f && b.f ? 1 : 2)*.8
    }
    // The fold goes mostly with the neck, or with the collar it lies on.
    const inside = bones && (piece => bindTo(piece, vertices(piece)))(root.getObjectByName(dressed ? 'Tailoring' : 'Skin')), going = (own, p, share) => share ? once(() => blend([[own(), 1 - share], [inside(p), share]])) : own
    const columns = yield* mapped(spokes, ({ f, side, turn, angle, at, out, away, y, r }) => {
      const place = (r, y) => v(centre.x + out.x*r, y, centre.z + out.z*r), first = onLapel(side, 0, 0), fold = away ? place(r, y) : first.at.clone()
      const sewn = lay(at, gapAt(turn)), foot = lay(at, gapAt(turn) + 9*mm) ?? sewn, sewnTo = () => tie(sewn.at), hold = (p, t = 1) => going(sewnTo, p, .75*t*away), roll = mix(0, 1, ease(away, 0, .5))*mm
      const inner = place(r - 2.8*roll, y - 3.4*roll), column = [[foot.at.clone().addScaledVector(foot.out, -(room ? 3 : 1.6)*mm), .5, () => tie(foot.at)]]
      for (const t of room ? [0, .5] : [0, .3, .65]) {
        let p = away ? sewn.at.clone().lerp(inner, t) : fold.clone()
        if (t && away) {
          if (dressed) p = clear(p, snug)
          else p.y = max(p.y - 4*mm*sin(PI*t), min(heightAt(p) + 2*mm, y - 2*mm))
        }
        column.push([t || !room ? p : p.addScaledVector(sewn.out, -2.5*mm*away), .5, hold(p, t)])
      }
      column.push([away ? inner : fold.clone(), .6, hold(inner)])
      if (!room) column.push([away ? place(r - 1.3*roll, y - .7*roll) : fold.clone(), .75, hold(fold)])
      // What the fall lies on, from the fold outwards: the stand and then the cloth, as [how far out, how high].
      const bed = column.slice(1, room ? 4 : 5).map(([p]) => [far(p), p.y]).reverse(), stands = bed.length - 1
      for (let d = room ? 6 : 3; d < 90; d += room ? 6 : 3) { const hit = lay(at, gapAt(turn) + d*mm); if (hit) bed.push([far(hit.at), hit.at.y]) }
      // From the fold it hangs taut over that, until it is long enough and well past the edge of the cloth.
      const taut = [[r, fold.y]], lift = (room ? 5.5 : 4.5)*mm
      const past = stands + (room ? 2 : 4)
      let line = taut, length = 0, fall = long
      for (let i = 1; i < bed.length && (length < fall || i <= past); i++) {
        const [a, b] = [bed[i-1], bed[i]], x = b[0] - a[0], y = b[1] - a[1], own = hypot(x, y)
        if (!own) continue
        taut.push(...(i > 1 ? [a, b] : [b]).map(p => [p[0] - y/own*lift, p[1] + x/own*lift]))
        line = []
        for (const p of taut) {
          while (line.length > 1 && (line.at(-1)[1] - line.at(-2)[1])*(p[0] - line.at(-2)[0]) <= (p[1] - line.at(-2)[1])*(line.at(-1)[0] - line.at(-2)[0])) line.pop()
          line.push(p)
        }
        length = i > stands ? line.slice(1).reduce((sum, p, i) => sum + hypot(p[0] - line[i][0], p[1] - line[i][1]), 0) : 0
        if (i === past) fall = max(long, length)
      }
      const hung = u => {
        let left = u*min(fall, length)
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [line[i-1], line[i]], own = hypot(b[0] - a[0], b[1] - a[1])
          if (left <= own || i === line.length - 1) { const t = min(1, left/own); return place(mix(a[0], b[0], t), mix(a[1], b[1], t)) }
          left -= own
        }
      }
      // The end of the collar: along the lapel to the notch, and then up and out from it.
      const free = ease(turn, turnAt - .2, 2), seam = leaf.map(([u]) => u <= gorge ? onLapel(side, u, 0) : facing(side*mix(corner.x, end.x, (u - gorge)/(1 - gorge)), mix(corner.y, end.y, (u - gorge)/(1 - gorge))))
      return { f, away, fold, hold, bed, stands, column, seam, places: leaf.map(([u], k) => fold.clone().add(seam[k].at.clone().sub(first.at).lerp(hung(u).sub(fold), f ? free : 0))), free }
    }, spent)
    if (!room) for (let pass = 0; pass < 4; pass++) columns.map(({ places }, i) => places.map((p, k) => k && i && i < columns.length - 1 ? columns[i-1].places[k].clone().add(columns[i+1].places[k]).multiplyScalar(.25).addScaledVector(p, .5) : p)).forEach((places, i) => { columns[i].places = places })
    const sewn = yield* mapped(columns, ({ f, away, fold, hold, bed, stands, column, seam, places, free }) => {
      leaf.forEach(([u, lift, tone], k) => {
        if (!f) { column.push([seam[k].at.clone().addScaledVector(seam[k].out, lift*mm), u && u <= gorge ? .7*tone : tone, () => tie(seam[k].at)]); return }
        // Clear of its bed, straight out from the nearest place on it.
        const p = places[k].clone(), from = far(p), aside = v((p.x - centre.x)/from, 0, (p.z - centre.z)/from)
        let near = [Infinity]
        for (let i = 1; i < bed.length; i++) {
          const [a, b] = [bed[i-1], bed[i]], x = b[0] - a[0], y = b[1] - a[1], t = clamp(((from - a[0])*x + (p.y - a[1])*y)/(x*x + y*y || 1)), dx = from - mix(a[0], b[0], t), dy = p.y - mix(a[1], b[1], t), long = hypot(x, y)
          if (long && hypot(dx, dy) < near[0]) near = [hypot(dx, dy), i, aside.clone().multiplyScalar(-y/long).setY(x/long), (dy*x - dx*y)/long]
        }
        const [, segment, normal, over] = near, short = (room ? 5.5 : 4.5)*mm*ease(u, 0, .1) - over
        if (u && short > 0) p.addScaledVector(normal, min(short, 9*mm))
        const hit = u && segment > stands && cast(p.clone().addScaledVector(normal, 40*mm), normal.clone().negate(), .1*size)
        if (!hit) { const at = u ? p : fold; column.push([at, tone, hold(at, 1 - u)]); return }
        const rise = p.clone().sub(hit.at).dot(hit.out), last = k > leaf.length - 3
        column.push([last ? hit.at.clone().addScaledVector(hit.out, lift*mm) : p.clone().addScaledVector(hit.out, mix(max(rise, lift*mm), lift*mm, ease(u, .35, .95)*(1 - free) + ease(u, .9, 1)*free) - rise), tone, going(() => tie(hit.at), p, .75*away*(1 - ease(u, 0, .6)))])
      })
      return column
    }, spent)
    strip(sewn[0].map((_, k) => sewn.map(column => column[k])))
    // The free end between the notch and the corner.
    for (const [column, side] of [[sewn[0], 1], [sewn.at(-1), -1]]) {
      const end = column.slice(-leaf.length).filter((_, k) => leaf[k][0] >= gorge), foot = end.map(([p, , bind], k) => { const [u, lift] = leaf[leaf.length - end.length + k], hit = u <= gorge ? onLapel(side, u, 0) : facing(p.x, p.y); return [p.clone().addScaledVector(hit.out, (.1 - lift)*mm), .5, bind] }), top = end.map(([p, , bind]) => [p.clone(), .8, bind])
      strip(side > 0 ? [top, foot] : [foot, top])
    }
  }

  function* collar() {
    if (open) return yield* turnedCollar()
    const arc = room ? 14 : 40, lean = collared ? .12 : .42
    const spokes = yield* mapped(Array.from({ length: arc + 1 }), (_, k) => {
      const t = k/arc, angle = mix(turnAt, tau - turnAt, t), at = along(angle), f = 1 - min(t, 1 - t)*2
      // Its foot is sewn on a little below the edge of the cloth.
      const root = lay(at, gapNeck), foot = lay(at, gapNeck + 9*mm) ?? root, stand = v(-sin(angle)*lean, 1, -cos(angle)*lean).normalize()
      // Straight out through the collar, for its thickness.
      return { t, f, root, foot, stand, out: v(sin(angle), lean, cos(angle)).normalize() }
    }, spent)
    // A standing collar of the same cloth, a little open in front.
    const rows = room ? [[0, 0, .9], [1, 0, 1], [1, 1, .8], [.1, 1, .5]] : [[0, 0, .7], [.06, 0, 1], [.5, 0, 1], [.93, 0, 1], [1, .3, .95], [1, .8, .8], [.9, 1, .6], [.05, 1, .45]]
    strip([spokes.map(({ foot }) => [foot.at.clone().addScaledVector(foot.out, -(room ? 3 : 1.6)*mm), .8, () => tie(foot.at)]), ...rows.map(([u, into, tone]) => spokes.map(({ f, root, stand, out }) => {
      const h = mix(44, 38, ease(f, .5, 1))*mm
      return [root.at.clone().addScaledVector(stand, h*u).addScaledVector(out, -into*4*mm + (u > 0 ? .6 : 0)*mm), tone, () => tie(root.at)]
    }))], false, true)
    for (const spoke of [spokes[0], spokes.at(-1)]) {
      const line = rows.map(([u, into]) => spoke.root.at.clone().addScaledVector(spoke.stand, 38*mm*u).addScaledVector(spoke.out, -into*4*mm + (u > 0 ? .6 : 0)*mm)), half = line.length/2
      const bind = () => tie(spoke.root.at), pair = [line.slice(0, half), line.slice(half).reverse()]
      strip((spoke.t ? pair : pair.reverse()).map(row => row.map(p => [p, .6, bind])))
    }
  }

  /** The line where `value` crosses 0 on the outside, as a pressed seam. */
  function* trace(value, where) {
    for (let t = 0; t < worn.index.length; t += 3) {
      if (!(t % 768) && spent()) yield
      const face = worn.index.slice(t, t + 3), cross = []
      if (!face.every(i => where(worn.points[i]))) continue
      face.forEach((a, k) => {
        const b = face[(k+1)%3], [x, y] = [value(a), value(b)]
        if (x > 0 === y > 0) return
        const s = x/(x - y)
        cross.push([worn.points[a].clone().lerp(worn.points[b], s), normals[a].clone().lerp(normals[b], s).normalize(), () => blend([[worn.ties[a](), 1 - s], [worn.ties[b](), s]]), x > 0])
      })
      if (cross.length !== 2) continue
      if (!cross[0][3]) cross.reverse()
      const way = cross[1][0].clone().sub(cross[0][0])
      if (way.length() < .5*mm) continue
      strip([[-3, .5, .92], [0, .7, .56], [3, .5, .92]].map(([off, lift, tone]) => cross.map(([p, n, bind]) => [p.clone().addScaledVector(way.clone().cross(n).normalize(), off*mm).addScaledVector(n, lift*mm), tone, bind])))
    }
  }

  function* seams() {
    // The sleeve is set in on a plane from the armpit to the end of the shoulder.
    const fold = body.filter((p, i) => arms[i] > .2 && arms[i] < .8 && p.y < pit + 20*mm), inner = fold.reduce((sum, p) => sum + abs(p.x), 0)/fold.length
    yield* trace(i => { const p = worn.points[i], t = clamp((p.y - pit)/(shoulder[1] - pit), 0, 1.3); return abs(p.x) - mix(inner, shoulder[0] - 4*mm, t) + 9*mm*sin(PI*min(1, t)) }, p => p.y > pit + 24*mm)
    yield* trace(i => worn.points[i].x + 1e-5, p => p.z < middle && p.y > hem && abs(p.x) < 90*mm)
  }

  function* pockets() {
    const toward = (angle, y) => { const { middle } = round(y), way = v(sin(angle), 0, cos(angle)); return cast(v(0, y, middle[1]), way, 2) }
    const cols = room ? [0, .33, .67, 1] : [0, .03, .15, .3, .5, .7, .85, .97, 1], rows = room ? [[0, 0, .5], [0, 6, 1], [.5, 6.5, 1], [1, 6, 1], [1, .2, .5]] : [[0, 0, .4], [0, 2.4, .92], [.12, 3.4, 1], [.35, 3.8, 1], [.65, 3.8, 1], [.96, 3.2, 1], [1, 1.6, .8], [1, 0, .5]]
    for (const side of [1, -1]) laid(yield* mapped(rows, ([down, lift, tone]) => cols.map((u, k) => {
      const angle = mix(34, 74, u)*PI/180, rim = !room && (k === 0 || k === cols.length - 1), hit = toward(side*angle, hem + (104 - 9*u - 44*down)*mm)
      return [hit, rim ? .2 : lift, rim ? .6 : tone]
    }), spent), side < 0)
    // A welt on the wearer's left breast, half under the lapel.
    if (!room) laid((yield* mapped([[0, .2, .5], [0, 1.6, .9], [.2, 2.2, 1], [.55, 2.4, 1], [.9, 2.2, 1], [1, .2, .5]], ([down, lift, tone]) => [0, .02, .17, .34, .5, .66, .83, .98, 1].map((u, k) => [facing(mix(92, 152, u)*mm*wide, pit + (2 + 9*u - 20*down)*mm), k%8 ? lift : .1, tone]), spent)).filter(row => row.every(([hit]) => hit)))
  }

  function* fasten() {
    const row = list => list.map(([p, colour, bind]) => { trimmed.ties.push(bind); return [p, colour, p] })
    const sew = { ...trimmed, anchors: [] }
    if (open) {
      const horn = dye.clone().multiplyScalar(.45).lerp(new Color(0x3a2c22), .55)
      const button = (hit, r) => hit && panel(sew, (room ? [[1, 0, .6], [1, 2.6, 1.3], [.1, 2.4, 1]] : [[1, 0, .5], [1, 2.4, 1.1], [.84, 3.2, 1.7], [.66, 2.6, 1.2], [.1, 2.5, .9]]).map(([share, lift, tone]) => {
        const right = up.clone().cross(hit.out).normalize(), over = hit.out.clone().cross(right), sides = room ? 6 : 14
        return row(Array.from({ length: sides }, (_, i) => { const a = i*tau/sides; return [hit.at.clone().addScaledVector(right, r*share*sin(a)*mm).addScaledVector(over, r*share*cos(a)*mm).addScaledVector(hit.out, lift*mm), horn.clone().multiplyScalar(tone), () => tie(hit.at)] }))
      }))
      for (const down of [6, 92]) { if (spent()) yield; button(facing(-(edgeAt(clasp - down*mm) + 17*mm), clasp - down*mm), 9.5) }
      if (!room) for (const side of [1, -1]) for (const high of [28, 44, 60]) {
        if (spent()) yield
        const arm = lower[Number(side > 0)], from = arm.end.clone().addScaledVector(arm.up, high*mm)
        button(cast(from.addScaledVector(v(side*.6, 0, -.8), .1*size), v(-side*.6, 0, .8), .2*size), 6)
      }
    } else {
      // The zip: two tapes, their teeth and the slider at the top of the closed part.
      const metal = new Color(0xb9b6ae), tape = dye.clone().multiplyScalar(.4), rowsOf = function* (from, to, line) {
        const steps = Math.ceil((from - to)/(room ? 24*mm : 4.5*mm))
        panel(sew, yield* mapped(Array.from({ length: steps + 1 }), (_, i) => row(line(mix(from, to, i/steps), i)), spent), false)
      }
      const teeth = i => room ? metal.clone().multiplyScalar(.6) : metal.clone().multiplyScalar(i%2 ? .9 : .3)
      yield* rowsOf(clasp - 2*mm, hem + 1*mm, (y, i) => [[-9, .4, tape], [-3.2, 1, tape], [-3, 2.1, teeth(i)], [3, 2.1, teeth(i)], [3.2, 1, tape], [9, .4, tape]].filter((_, k) => !room || k%5 && k !== 2 || k%5 === 0).map(([x, lift, colour]) => { const hit = facing(x*mm, y); return [hit.at.clone().addScaledVector(hit.out, (lift + (room ? 1.5 : 0))*mm), colour, () => tie(hit.at)] }))
      const hit = facing(0, clasp - 6*mm)
      panel(sew, [[5, 9, 2], [5, 9, 5], [3.4, 7, 6], [.1, .1, 6]].map(([w, h, lift]) => row(Array.from({ length: 8 }, (_, i) => { const a = i*tau/8; return [hit.at.clone().add(v(w*sin(a)*mm, h*cos(a)*mm, lift*mm)), metal, () => tie(hit.at)] }))))
      // The pull lies on the teeth.
      panel(sew, [[2.4, 13, 2], [2.4, 13, 4.5], [.1, .1, 4.5]].map(([w, h, lift]) => row(Array.from({ length: 8 }, (_, i) => { const a = i*tau/8; const on = facing(w*sin(a)*mm, clasp + (h*cos(a) - 24)*mm); return [on.at.clone().addScaledVector(on.out, lift*mm), metal.clone().multiplyScalar(.9), () => tie(on.at)] }))))
    }
    Object.assign(trimmed, { position: sew.position, index: sew.index, colours: sew.colours })
  }

  if (spent()) yield
  const piece = yield* mesh('Jacket', { position: part.position, index: part.index, colours: part.tones.flatMap(t => [t, t, t]) },
    { name: open ? 'suiting' : 'poplin', color: dye, roughness: .84, side: DoubleSide }, i => part.ties[i](), 1)
  // Where a lapel or a flap ends in a point its faces have no area and give no normal.
  const { normal: made, position } = piece.geometry.attributes
  for (let i = 0; i < made.count; i++) if (!made.getX(i) && !made.getY(i) && !made.getZ(i)) {
    const out = v(position.getX(i), 0, position.getZ(i) - middle).normalize()
    made.setXYZ(i, out.x, out.y, out.z)
  }
  if (spent()) yield
  if (pattern !== 'plain') fabric(piece, null, pattern, Array.from({ length: part.ties.length }, (_, i) => [part.position[3*i]/repeat(pattern), part.position[3*i+1]/repeat(pattern)]).flat())
  yield* mesh('Fastenings', trimmed, open ? { name: 'horn', roughness: .4 } : { name: 'zip', roughness: .45, metalness: .35 }, i => trimmed.ties[i](), 1)

  // ——— Leave out what the jacket hides, a little inside its edges ———
  const armAt = p => { let best = Infinity, at = 0; body.forEach((q, i) => { const d = q.distanceToSquared(p); if (d < best) { best = d; at = i } }); return arms[at] }
  const short = min(...sleeves.flat().map(i => body[i].y)), onArm = p => p.y < short ? armSide(p) : armAt(p) > .35
  const hidden = p => onArm(p) ? upArm(p) > 48*mm : min(ahead(p), beside(p) - gapNeck) > 40*mm
  // The trousers go in a little below it, so no fold at the hip comes out through the hem.
  const legs = root.getObjectByName('Trousers')
  if (legs) {
    const { position, normal } = legs.geometry.attributes
    vertices(legs).forEach((p, i) => {
      const depth = (room ? 20 : 12)*mm*ease(p.y, hem + 2*mm, hem + 26*mm)*ease(ahead(p), 6*mm, 40*mm)
      position.setXYZ(i, p.x - depth*normal.getX(i), p.y, p.z - depth*normal.getZ(i))
    })
  }
  for (const [name, high, far] of [['Seams', 6, 8], ['Trousers', 24, 45], ['Skirt', 24, 45]]) {
    if (spent()) yield
    const own = root.getObjectByName(name), gone = own && vertices(own).map(p => p.y > hem + high*mm && ahead(p) > far*mm)
    if (own) leaveOut(own.geometry, i => gone[i])
  }
  for (const name of ['Shirt', 'Bindings', 'Tailoring', 'Sleeves']) {
    const own = root.getObjectByName(name)
    if (!own) continue
    const gone = yield* mapped(vertices(own), p => hidden(p), spent)
    leaveOut(own.geometry, i => gone[i])
    // A placket and the points of a collar stand out from the shirt. Under the cloth of the jacket they lie flat.
    if (name === 'Tailoring') {
      const { position } = own.geometry.attributes, points = vertices(own)
      for (const i of new Set(own.geometry.index.array)) {
        if (spent()) yield
        const p = points[i], out = v(p.x, 0, p.z - middle).normalize()
        if (onArm(p) || (open ? inside : ahead)(p) <= 0) continue
        const hit = cast(p.clone().addScaledVector(out, 40*mm), out.clone().negate(), .08*size), over = hit && p.clone().sub(hit.at).dot(hit.out) + 4*mm
        if (over > 0) position.setXYZ(i, ...p.addScaledVector(hit.out, -over).toArray())
      }
    }
  }
}
