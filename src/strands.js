import { Bone, BufferAttribute, Matrix4, Quaternion, Skeleton, Vector3 } from 'three'

// Hair that hangs moves as a few guides of short links. Every vertex follows the two guides beside it, as skin
// follows bones, so the work for each frame is the same however many strands there are.

const { abs, acos, atan2, ceil, exp, floor, hypot, max, min, sin, sqrt, PI } = Math
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const G = 9.81

// What the air does to a lock: its push at 1 m/s (1/m), from the width and the weight of a hank of hair, and how
// fast the lock gives up its swing, turns back to how it was combed at the root and straightens (1/s). Estimates.
const sorts = {
  sheet: { air: .19, loss: 4, comb: 18, stiff: 24 }, tail: { air: .14, loss: 2, comb: 10, stiff: 14 },
  plait: { air: .09, loss: 2.5, comb: 20, stiff: 50 }, wisp: { air: .3, loss: 5, comb: 30, stiff: 30 },
}
/** Half of how thick the hair round a guide is, in metres on an adult's head. It lies this far off the skin and the clothes. */
const THICK = .008
/** The longest step in seconds, and the slowest wind that makes hair flutter, in m/s. */
const STEP = 1/120, CALM = .4
/** The swing, in m/s, at which a lock loses its speed twice as fast as when it hardly moves. */
const LIVELY = .8
/** The friction between hair and skin or cloth. An estimate. */
const GRIP = .5

/**
 * Lets the hair of growHair() hang from `owner`. `mesh` is its child with that hair. `to` turns a place in the
 * hair's millimetres into the mesh's own metres. `joints` names the bones of the head and the chest.
 */
export function hangHair(owner, mesh, { swing, guides, centre, chest }, to, { head = 'head', body = 'upperChest', size = 1 } = {}) {
  if (!guides.length || guides.length > 255) return
  mesh.geometry.setAttribute('_hair', new BufferAttribute(Uint8Array.from(swing), 4))
  owner.userData.hair = { guides, size, head: { at: to(centre), joint: head }, ...chest && { body: { at: to(chest), joint: body } } }
}

/** A statue has no bones. Its hair turns with the whole of it, from where the pose put it. */
export function poseHair(root, p) {
  const { head, body } = root.userData.hair ?? {}
  for (const part of [head, body]) if (part) {
    part.at = new Vector3(...part.at).sub(p.rest.get(part.joint)).applyQuaternion(p.facing(part.joint)).add(p.place(part.joint)).toArray()
    delete part.joint
  }
}

const whole = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
/** Whether a file's extras describe hair that this version can move. */
export const isHair = hair => Array.isArray(hair?.guides) && hair.guides.length > 0 && hair.guides.length < 256 && whole(hair.head?.at) && (!hair.body || whole(hair.body.at)) &&
  hair.guides.every(g => Object.hasOwn(sorts, g.kind) && Number.isInteger(g.parts) && g.parts > 0 && g.parts < 33 && (g.hold === undefined || Number.isInteger(g.hold) && g.hold >= 0 && g.hold < g.parts))

// How far the body reaches from a point in it, in every direction. Found once for all copies of a person.
const COLS = 48, ROWS = 24, fields = new WeakMap()
function fieldOf(meshes, from, keep) {
  const grid = new Float32Array(COLS*ROWS), a = new Vector3(), b = new Vector3(), c = new Vector3()
  const mark = (x, y, z) => {
    if (!keep(x, y, z)) return
    x -= from.x; y -= from.y; z -= from.z
    const r = hypot(x, y, z), i = min(COLS - 1, floor((atan2(x, z) + PI)/(2*PI)*COLS)), j = min(ROWS - 1, floor(acos(clamp(y/(r || 1), -1, 1))/PI*ROWS))
    if (r > grid[j*COLS + i]) grid[j*COLS + i] = r
  }
  for (const { geometry, skip } of meshes) {
    const { position } = geometry.attributes, index = geometry.index, n = index?.count ?? position.count
    for (let t = 0; t < n; t += 3) {
      const ids = index ? [index.getX(t), index.getX(t+1), index.getX(t+2)] : [t, t+1, t+2]
      if (skip?.(ids[0])) continue
      a.fromBufferAttribute(position, ids[0])
      // Nothing of the legs and the hands comes near.
      if (abs(a.x - from.x) > .4 || a.y < from.y - .45) continue
      b.fromBufferAttribute(position, ids[1]); c.fromBufferAttribute(position, ids[2])
      const steps = min(24, ceil(max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c))/.012))
      for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
        const u = i/steps || 0, v = j/steps || 0, w = 1 - u - v
        mark(a.x*w + b.x*u + c.x*v, a.y*w + b.y*u + c.y*v, a.z*w + b.z*u + c.z*v)
      }
    }
  }
  // Directions that nothing was seen in take after their neighbours.
  for (let pass = 0; pass < 6; pass++) {
    const was = grid.slice()
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) if (!was[j*COLS + i]) {
      const near = [was[j*COLS + (i + 1)%COLS], was[j*COLS + (i + COLS - 1)%COLS], j && was[(j - 1)*COLS + i], j < ROWS - 1 && was[(j + 1)*COLS + i]].filter(Boolean)
      if (near.length) grid[j*COLS + i] = near.reduce((s, r) => s + r)/near.length
    }
  }
  return grid
}
/** The reach of a field along a direction of length r, between its cells. */
function reach(grid, x, y, z, r) {
  const u = (atan2(x, z) + PI)/(2*PI)*COLS - .5, v = acos(clamp(y/r, -1, 1))/PI*ROWS - .5, i = floor(u), j = floor(v), s = u - i, t = v - j
  const left = (i + COLS)%COLS, right = (i + 1)%COLS, top = max(0, j)*COLS, low = min(ROWS - 1, j + 1)*COLS
  return (grid[top + left]*(1 - s) + grid[top + right]*s)*(1 - t) + (grid[low + left]*(1 - s) + grid[low + right]*s)*t
}

/** Where the joints of each guide lie in the cut, as the hair round them lies, in the frame that its bones are bound in. */
function jointsOf(mesh, guides, map, bind) {
  const { position } = mesh.geometry.attributes, p = new Vector3(), starts = [], sums = []
  let count = 0
  for (const { parts } of guides) { starts.push(count); count += parts + 1; sums.push(Array.from({ length: parts + 1 }, () => [0, 0, 0, 0, 0, 0, 0, 0, 0])) }
  const add = (g, along, weight) => {
    const f = along*guides[g].parts, k = min(guides[g].parts - 1, floor(f)), t = f - k, [one, two] = [sums[g][k], sums[g][k + 1]]
    one[0] += weight*(1 - t)**2; one[1] += weight*t*(1 - t); two[0] += weight*t*t
    one[5] += weight*(1 - t); two[5] += weight*t
    for (let n = 0; n < 3; n++) { const v = weight*p.getComponent(n); one[2 + n] += (1 - t)*v; two[2 + n] += t*v; one[6 + n] += (1 - t)*v; two[6 + n] += t*v }
  }
  const seen = new Set()
  for (let i = 0; i < map.count; i++) {
    const a = map.getX(i), along = map.getY(i)/255
    // Both ends gather hair that lies beyond them.
    if (!a || !along || along === 1) continue
    // A place counts once, however many corners of the pattern meet there. A merged figure has more of them.
    const spot = (position.getX(i)*1009 + position.getY(i))*1013 + position.getZ(i)
    if (seen.has(spot)) continue
    seen.add(spot)
    p.fromBufferAttribute(position, i).applyMatrix4(bind)
    const mixed = map.getW(i)/255
    if (mixed < .5) add(a - 1, along, 1 - mixed)
    if (mixed > .5) add(map.getZ(i) - 1, along, mixed)
  }
  // Least squares, one band beside the middle.
  const rest = new Float64Array(3*count)
  sums.forEach((rows, g) => {
    // At low detail few strands follow a guide. Hold each joint a little to the middle of the hair near it, or on from those above.
    const all = rows.reduce((sum, row) => sum + row[5], 0)/rows.length
    let above, higher
    for (const row of rows) {
      const middle = [0, 1, 2].map(n => row[5] > .02*all ? row[6 + n]/row[5] : above ? 2*above[n] - (higher ?? above)[n] : 0)
      row[0] += .01*all + 1e-7
      for (let n = 0; n < 3; n++) row[2 + n] += (.01*all + 1e-7)*middle[n]
      higher = above; above = middle
    }
    for (let k = 1; k < rows.length; k++) { const f = rows[k-1][1]/rows[k-1][0]; rows[k][0] -= f*rows[k-1][1]; for (let n = 2; n < 5; n++) rows[k][n] -= f*rows[k-1][n] }
    for (let k = rows.length - 1; k >= 0; k--) for (let n = 0; n < 3; n++) rest[3*(starts[g] + k) + n] = (rows[k][2 + n] - (k < rows.length - 1 ? rows[k][1]*rest[3*(starts[g] + k + 1) + n] : 0))/rows[k][0]
  })
  return { starts, count, rest }
}

const Y = new Vector3(0, 1, 0), identity = new Matrix4()

/** The hair of one person. `mesh` carries it, on its own or with the rest of a merged figure. */
export function hairMotion(owner, mesh) {
  const { guides, size = 1, head, body } = owner.userData.hair, original = mesh.geometry, { _hair: map } = original.attributes
  const skeleton = mesh.isSkinnedMesh && mesh.skeleton, bind = skeleton ? mesh.bindMatrix : identity
  const { starts, count, rest } = jointsOf(mesh, guides, map, bind), span = mesh.userData.parts?.Hair
  const from = { head: new Vector3(...head.at), body: body && new Vector3(...body.at) }
  if (!fields.has(original)) {
    const loose = /^(Hair|Bristles|Lashes|Seat|Ground|Surface)$/
    const meshes = owner.children.filter(m => m.isMesh && m.geometry?.attributes.position && !loose.test(m.name) && (m !== mesh || span)).map(({ geometry, userData }) => {
      const spans = Object.entries(userData.parts ?? {}).filter(([name]) => loose.test(name)).map(([, span]) => span)
      return { geometry, skip: spans.length ? i => spans.some(([first, n]) => i >= first && i < first + n) : undefined }
    })
    // The chin and the nape divide them. The neck counts to the chest, whose clothes it stands in.
    const line = from.head.y - .128*size, wide = .22*size
    fields.set(original, { head: fieldOf(meshes, from.head, (x, y, z) => y > line - .012*size && hypot(x - from.head.x, z - from.head.z) < wide),
      body: body && fieldOf(meshes, from.body, (x, y) => y < line && abs(x - from.body.x) < .21*size) })
  }
  const grids = fields.get(original)

  // A frame moves a point of the cut to where its bone or the whole statue has it now.
  const frame = ({ joint } = {}) => {
    const bone = skeleton && joint && skeleton.getBoneByName(joint), inverse = bone && skeleton.boneInverses[skeleton.bones.indexOf(bone)]
    const now = { at: new Vector3(), turn: new Quaternion() }, last = { at: new Vector3(), turn: new Quaternion() }, matrix = new Matrix4(), scale = new Vector3()
    const held = { now, last, mid: { at: new Vector3(), turn: new Quaternion() }, before: { at: new Vector3(), turn: new Quaternion() }, size: 1,
      sample() {
        const source = bone || owner
        source.updateWorldMatrix(true, false)
        last.at.copy(now.at); last.turn.copy(now.turn)
        matrix.copy(source.matrixWorld)
        if (bone) matrix.multiply(inverse)
        matrix.decompose(now.at, now.turn, scale)
        now.turn.normalize()
        held.size = scale.y || 1
      } }
    return held
  }
  const skull = frame(head), trunk = body && frame(body), frames = trunk ? [skull, trunk] : [skull]
  const solids = [[skull, grids.head, from.head], ...trunk ? [[trunk, grids.body, from.body]] : []]

  // Each link's length and way, its load when it hangs in its cut, and how far off the body it then lies.
  const long = new Float64Array(count), load = new Float64Array(3*count), bow = new Float64Array(3*count), gaps = solids.map(() => new Float64Array(count)), tangents = Array.from({ length: count }, () => new Vector3())
  const side = (n, k) => rest[3*n + k] - rest[3*(n - 1) + k]
  guides.forEach(({ parts }, g) => {
    const s = starts[g]
    for (let k = 1; k <= parts; k++) long[s + k] = hypot(side(s + k, 0), side(s + k, 1), side(s + k, 2)) || 1e-4
    for (let k = 0; k <= parts; k++) for (let c = 0; c < 3; c++) {
      const up = k ? side(s + k, c)/long[s + k] : side(s + 1, c)/long[s + 1], down = k < parts ? side(s + k + 1, c)/long[s + k + 1] : 0
      // What holds the cut up against gravity: the pull of all that hangs below, less what goes on.
      load[3*(s + k) + c] = G*((parts - k + 1)*up - (parts - k)*down)
      bow[3*(s + k) + c] = k && k < parts ? side(s + k + 1, c) - side(s + k, c) : 0
      tangents[s + k].setComponent(c, up + (k && k < parts ? down : 0))
    }
    for (let k = 0; k <= parts; k++) tangents[s + k].normalize()
  })
  // `leans` tells how much of a joint's bend comes from the body that it lies on, and `holds` what is left of that now. In the air it hangs straight.
  const leans = solids.map(() => new Float64Array(count)), frees = solids.map(() => new Float64Array(count)), most = new Float64Array(count), touches = new Float64Array(count), holds = new Float64Array(count)
  // The cosine of each bend in the cut itself.
  const tight = Float64Array.from(long, (l, i) => i && l && long[i-1] ? (side(i, 0)*side(i-1, 0) + side(i, 1)*side(i-1, 1) + side(i, 2)*side(i-1, 2))/l/long[i-1] - 1e-6 : 1)
  solids.forEach(([, grid, at], n) => {
    for (let i = 0; i < count; i++) {
      const x = rest[3*i] - at.x, y = rest[3*i+1] - at.y, z = rest[3*i+2] - at.z, r = hypot(x, y, z), free = r - reach(grid, x, y, z, r)
      gaps[n][i] = min(THICK*size, free)
      frees[n][i] = free
      most[i] = max(most[i], leans[n][i] = 1 - ease(free, .02*size, .045*size))
    }
  })
  // How fast a joint closes up with the one beside it (1/s). Hair parted over the shoulder is one until it gets there.
  const joins = (next, i) => next === 'apart' ? 60*(1 - ease(from.head.y - rest[3*i+1], .09*size, .17*size)) : 14
  const bent = i => 1 - most[i] + holds[i]

  const x = new Float64Array(3*count), v = new Float64Array(3*count), old = new Float64Array(3*count), ways = new Float64Array(3*count), air = new Vector3(), blown = new Vector3(NaN), drift = new Vector3(), pace = new Vector3()
  const upright = new Quaternion(), swing = new Quaternion(), back = new Quaternion(), p = new Vector3(), q = new Vector3(), d = new Vector3(), w = new Vector3()
  let clock = 0, quiet = 0, calm = 0, asleep = false, started = false

  /** The turn that keeps the face's way but hangs straight down, whichever way the head leans. */
  const hangs = turn => upright.copy(turn).premultiply(swing.setFromUnitVectors(p.copy(Y).applyQuaternion(turn), Y))
  const turned = (list, i, turn) => d.set(list[3*i], list[3*i+1], list[3*i+2]).applyQuaternion(turn)
  const root = (i, { at, turn }, size) => p.set(rest[3*i], rest[3*i+1], rest[3*i+2]).multiplyScalar(size).applyQuaternion(turn).add(at)

  /** Moves a joint out of the body and tells how deep it was. */
  function clear(i) {
    let deep = 0
    touches[i] = 0
    for (let n = 0; n < solids.length; n++) {
      const [{ mid, size }, grid, at] = solids[n]
      q.copy(at).multiplyScalar(size).applyQuaternion(mid.turn).add(mid.at)
      w.set(x[3*i] - q.x, x[3*i+1] - q.y, x[3*i+2] - q.z)
      const r = w.length()
      if (r > .45*size || !r) continue
      p.copy(w).applyQuaternion(back.copy(mid.turn).invert())
      const far = reach(grid, p.x, p.y, p.z, r), least = (far + gaps[n][i])*size
      touches[i] = max(touches[i], leans[n][i]*(1 - ease(r/size - far - frees[n][i], .004*size, .045*size)))
      if (r >= least) continue
      deep = max(deep, least - r)
      for (let c = 0; c < 3; c++) x[3*i + c] += w.getComponent(c)*(least/r - 1)
    }
    return deep
  }
  /** Brings a joint to its own distance from the one above. */
  function tie(i) {
    const a = 3*(i - 1), b = 3*i, X = x[b] - x[a], Y = x[b+1] - x[a+1], Z = x[b+2] - x[a+2], f = long[i]*skull.size/(hypot(X, Y, Z) || 1)
    x[b] = x[a] + X*f; x[b+1] = x[a+1] + Y*f; x[b+2] = x[a+2] + Z*f
  }

  // The pull along every link of a lock at once, so that the load of its end reaches the root in the same step.
  const way = new Float64Array(3*40), share = new Float64Array(40), pulls = new Float64Array(40)
  function pull(s, parts) {
    for (let k = 1; k <= parts; k++) {
      const a = 3*(s + k - 1), b = 3*(s + k), X = x[b] - x[a], Y = x[b+1] - x[a+1], Z = x[b+2] - x[a+2], r = hypot(X, Y, Z) || 1
      way[3*k] = X/r; way[3*k+1] = Y/r; way[3*k+2] = Z/r
      const beside = k > 1 ? -(way[3*k]*way[3*k-3] + way[3*k+1]*way[3*k-2] + way[3*k+2]*way[3*k-1]) : 0, full = (k > 1 ? 2 : 1) - beside*share[k-1]
      pulls[k] = (r - long[s + k]*skull.size - beside*pulls[k-1])/full
      share[k] = k < parts ? -(way[3*k]*(x[b+3] - x[b]) + way[3*k+1]*(x[b+4] - x[b+1]) + way[3*k+2]*(x[b+5] - x[b+2]))/(hypot(x[b+3] - x[b], x[b+4] - x[b+1], x[b+5] - x[b+2]) || 1)/full : 0
    }
    for (let k = parts - 1; k; k--) pulls[k] -= share[k]*pulls[k+1]
    for (let k = 1; k <= parts; k++) for (let n = 0; n < 3; n++) x[3*(s + k) + n] += (k < parts ? pulls[k+1]*way[3*k+3+n] : 0) - pulls[k]*way[3*k+n]
  }

  /** A lock bends, but it does not fold: each link stays within some way of the one above, and the first of how it was combed. */
  function fold(i, first) {
    const a = 3*(i - 1), b = 3*i, l = long[i]*skull.size
    w.set(x[b] - x[a], x[b+1] - x[a+1], x[b+2] - x[a+2]).divideScalar(l)
    if (first) q.set(side(i, 0), side(i, 1), side(i, 2)).divideScalar(long[i]).applyQuaternion(skull.mid.turn)
    else q.set(x[a] - x[a-3], x[a+1] - x[a-2], x[a+2] - x[a-1]).divideScalar(long[i-1]*skull.size)
    const c = w.dot(q), least = first ? -.1 : min(.8, tight[i])
    if (c >= least) return
    // Turn it back toward the other in the plane of the two.
    w.addScaledVector(q, -c)
    const r = w.length() || 1, f = sqrt(1 - least*least)/r
    for (let n = 0; n < 3; n++) x[b + n] = x[a + n] + l*(least*q.getComponent(n) + f*w.getComponent(n))
  }

  /** Puts the joints that stay on the head where it is now. The last one is the root of what swings. */
  function grip(g, at) {
    const s = starts[g] + (guides[g].hold ?? 0)
    for (let i = starts[g]; i <= s; i++) root(i, at, skull.size).toArray(x, 3*i)
    return s
  }

  /** Hangs every guide where it comes to rest under the head as it is now. */
  function settle() {
    for (const f of frames) { f.last.at.copy(f.now.at); f.last.turn.copy(f.now.turn); f.mid.at.copy(f.now.at); f.mid.turn.copy(f.now.turn); f.before.at.copy(f.now.at); f.before.turn.copy(f.now.turn) }
    hangs(skull.now.turn)
    guides.forEach(({ parts }, g) => {
      const s = grip(g, skull.now), end = starts[g] + parts
      for (let i = s + 1; i <= end; i++) {
        d.set(side(i, 0), side(i, 1), side(i, 2)).applyQuaternion(upright).multiplyScalar(skull.size)
        for (let c = 0; c < 3; c++) x[3*i + c] = x[3*(i - 1) + c] + d.getComponent(c)
        for (let n = 0; n < 3 && clear(i); n++) tie(i)
        holds[i] = touches[i]
      }
    })
    v.fill(0); drift.setScalar(0); pace.setScalar(0)
  }

  function step(h, wind) {
    clock += h
    hangs(skull.mid.turn)
    const gone = p.subVectors(skull.mid.at, skull.before.at).divideScalar(h)
    pace.copy(gone)
    old.set(x)
    // Once nothing has moved it for a while, strands that touch each other hold on.
    const stuck = 30*ease(calm, .8, 3), gust = wind.length(), flutters = ease(gust, CALM, 3)
    guides.forEach(({ kind, parts: all, hold = 0 }, g) => {
      const s = grip(g, skull.mid), parts = all - hold, { air: push, loss, comb, stiff } = sorts[kind]
      // Hair behind the head lies in its lee.
      const lee = d.set(rest[3*s] - from.head.x, 0, rest[3*s+2] - from.head.z).normalize().applyQuaternion(skull.mid.turn).dot(w.copy(wind).normalize()), open = push*(1 - .35*max(0, lee))
      for (let b = 3*(s + 1); b <= 3*(s + parts); b += 3) {
        const X = x[b] - x[b-3], Y = x[b+1] - x[b-2], Z = x[b+2] - x[b-1], r = hypot(X, Y, Z) || 1
        ways[b] = X/r; ways[b+1] = Y/r; ways[b+2] = Z/r
      }
      for (let k = 1; k <= parts; k++) {
        const i = s + k, b = 3*i, far = k/parts
        // Its own weight and what holds its cut, the air that it goes through, and the drag of the hair beside it.
        turned(load, i, upright)
        const cut = bent(i)
        d.multiplyScalar(cut).y -= (1 - cut)*G
        // Less the pull of the links as they are. In the cut the two cancel out, so that hair at rest stays there.
        for (let n = 0; n < 3; n++) d.setComponent(n, d.getComponent(n) - G*((parts - k + 1)*ways[b + n] - (k < parts ? (parts - k)*ways[b + 3 + n] : 0)))
        // Strands rub on each other, the more the faster they swing.
        const keep = exp(-loss*(1 + hypot(v[b] - pace.x, v[b+1] - pace.y, v[b+2] - pace.z)/LIVELY)*h - stuck*h)
        q.set(pace.x + (v[b] - pace.x)*keep, pace.y + (v[b+1] - pace.y)*keep, pace.z + (v[b+2] - pace.z)*keep)
        w.copy(wind)
        if (flutters) {
          const beat = clock*(4 + 1.5*gust) - 2.6*far + 2.1*g, wave = flutters*far*(.55*sin(beat) + .3*sin(1.73*beat + g))
          // Across the wind, and a little harder and softer.
          w.multiplyScalar(1 + .09*flutters*sin(.43*beat + 1.3*g))
          w.x += wave*wind.z*.8; w.z -= wave*wind.x*.8; w.y += .3*gust*wave*sin(.77*beat + 2*g)
        }
        const c = open*(.5 + .5*far)*w.distanceTo(q)*h
        for (let n = 0; n < 3; n++) { const u = (q.getComponent(n) + h*d.getComponent(n) + c*w.getComponent(n))/(1 + c); v[b + n] = u; x[b + n] += h*u }
      }
      // Turn back to the cut: most at the root, where the hair is bound or grown in its way.
      for (let k = 0; k < parts; k++) {
        const i = s + k, b = 3*i, share = 1 - exp(-h*(k ? stiff*(.8 + 2.4/(k + 1)**2) : comb))
        if (!k) {
          // The first link leaves the head the way it was combed.
          d.set(side(i + 1, 0), side(i + 1, 1), side(i + 1, 2)).applyQuaternion(skull.mid.turn).multiplyScalar(skull.size)
          for (let n = 0; n < 3; n++) x[b + 3 + n] += share*(x[b + n] + d.getComponent(n) - x[b + 3 + n])
          continue
        }
        turned(bow, i, upright).multiplyScalar(skull.size*bent(i))
        for (let n = 0; n < 3; n++) {
          const bend = share*(x[b - 3 + n] + x[b + 3 + n] - 2*x[b + n] - d.getComponent(n))
          x[b + n] += bend*.5; x[b + 3 + n] -= bend*.25
          if (k > 1) x[b - 3 + n] -= bend*.25
        }
      }
      pull(s, parts)
    })
    // Hair beside hair keeps together. Where it is parted over the shoulder, only above it.
    guides.forEach(({ next, parts }, g) => {
      if (!next) return
      const s = starts[g], t = starts[g + 1]
      for (let k = 1 + max(guides[g].hold ?? 0, guides[g + 1].hold ?? 0); k <= parts; k++) {
        const together = (1 - exp(-h*joins(next, s + k)))/2
        d.set(rest[3*(t + k)] - rest[3*(s + k)], rest[3*(t + k) + 1] - rest[3*(s + k) + 1], rest[3*(t + k) + 2] - rest[3*(s + k) + 2]).applyQuaternion(upright).multiplyScalar(skull.size)
        for (let n = 0; n < 3; n++) { const near = together*(x[3*(t + k) + n] - x[3*(s + k) + n] - d.getComponent(n)); x[3*(s + k) + n] += near; x[3*(t + k) + n] -= near }
      }
    })
    guides.forEach(({ parts, hold = 0 }, g) => {
      const s = starts[g] + hold
      for (let i = s + 1; i <= starts[g] + parts; i++) {
        tie(i)
        fold(i, i === s + 1)
        const deep = clear(i)
        if (deep) for (let n = 0; n < 6; n++) { tie(i); if (!clear(i)) break }
        // Slowly, or a lock that just touches the body would tremble there.
        holds[i] += (touches[i] - holds[i])*(1 - exp(-4*h))
        for (let n = 0; n < 3; n++) v[3*i + n] = (x[3*i + n] - old[3*i + n])/h
        if (!deep) continue
        // What lies on the body goes along with it as hard as it is pressed there.
        const f = trunk ?? skull
        q.set(old[3*i], old[3*i+1], old[3*i+2]).sub(f.before.at).applyQuaternion(back.copy(f.before.turn).invert()).applyQuaternion(f.mid.turn).add(f.mid.at)
        for (let n = 0; n < 3; n++) q.setComponent(n, (q.getComponent(n) - old[3*i + n])/h - v[3*i + n])
        const rub = min(1, GRIP*deep/h/(q.length() || 1))
        for (let n = 0; n < 3; n++) v[3*i + n] += rub*q.getComponent(n)
      }
    })
  }

  // Drawing: a bone at every joint, in no scene, that the vertices follow on the graphics card.
  const bones = [], turns = Array.from({ length: count }, () => new Quaternion()), one = new Vector3(1, 1, 1)
  let moving = null, bone0 = null
  function start(geometry) {
    moving = { skeleton: mesh.skeleton, sphere: mesh.boundingSphere }
    const inverses = skeleton ? [...skeleton.boneInverses] : [new Matrix4()], all = skeleton ? [...skeleton.bones] : [bone0 = new Bone()], first = all.length
    for (let i = 0; i < count; i++) { bones[i] = new Bone(); all.push(bones[i]); inverses.push(new Matrix4().makeTranslation(-rest[3*i], -rest[3*i+1], -rest[3*i+2])) }
    const index = new Uint16Array(4*map.count), weight = new Float32Array(4*map.count), { skinIndex, skinWeight } = geometry.attributes
    for (let i = 0; i < map.count; i++) {
      const a = map.getX(i), along = map.getY(i)/255
      if (!a || !along) { for (let n = 0; n < 4; n++) { index[4*i + n] = skinIndex ? skinIndex.getComponent(i, n) : 0; weight[4*i + n] = skinWeight ? skinWeight.getComponent(i, n) : +!n } continue }
      const mixed = map.getW(i)/255
      for (const [n, g, share] of [[0, a - 1, 1 - mixed], [2, max(0, map.getZ(i) - 1), mixed]]) {
        const { parts } = guides[g], f = along*parts, k = min(parts - 1, floor(f))
        index[4*i + n] = first + starts[g] + k; index[4*i + n + 1] = first + starts[g] + k + 1
        weight[4*i + n] = share*(1 - f + k); weight[4*i + n + 1] = share*(f - k)
      }
    }
    geometry.setAttribute('skinIndex', new BufferAttribute(index, 4))
    geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4))
    const reached = .45*size
    if (geometry.boundingSphere) geometry.boundingSphere.radius += reached
    geometry.boundingBox?.expandByScalar(reached)
    if (mesh.boundingSphere) { mesh.boundingSphere = mesh.boundingSphere.clone(); mesh.boundingSphere.radius += reached }
    mesh.skeleton = new Skeleton(all, inverses)
    // A statue's mesh takes bones for as long as its hair moves.
    if (!skeleton) Object.assign(mesh, { isSkinnedMesh: true, bindMatrix: new Matrix4(), bindMatrixInverse: new Matrix4() })
  }
  function draw() {
    guides.forEach(({ parts, hold = 0 }, g) => {
      const s = starts[g]
      for (let k = 0; k <= parts; k++) {
        const i = s + k
        if (k <= hold) turns[i].copy(skull.now.turn)
        else {
          // Carry the turn along the lock and bend it the shortest way, so that the lock never twists.
          const a = 3*(i - 1), b = 3*i, e = k < parts ? b + 3 : b
          d.set(x[b] - x[a], x[b+1] - x[a+1], x[b+2] - x[a+2]).normalize()
          if (k < parts) d.add(q.set(x[e] - x[b], x[e+1] - x[b+1], x[e+2] - x[b+2]).normalize()).normalize()
          p.copy(tangents[i]).applyQuaternion(turns[i - 1])
          turns[i].copy(turns[i - 1]).premultiply(swing.setFromUnitVectors(p, d))
        }
        bones[i].matrixWorld.compose(q.set(x[3*i], x[3*i+1], x[3*i+2]), turns[i], one.setScalar(skull.size))
      }
    })
    if (bone0) { mesh.updateWorldMatrix(true, false); bone0.matrixWorld.copy(mesh.matrixWorld); mesh.bindMatrixInverse.copy(mesh.matrixWorld).invert() }
  }

  return {
    /** `joints` is for tests: where each guide's joints are in the world. */
    joints: () => guides.map(({ parts }, g) => Array.from({ length: parts + 1 }, (_, k) => new Vector3().fromArray(x, 3*(starts[g] + k)))),
    get asleep() { return asleep },
    start, draw,
    /** Returns false when nothing has changed since the last call. */
    advance(dt, shift, wind) {
      for (const f of frames) f.sample()
      air.set(wind?.x ?? 0, wind?.y ?? 0, wind?.z ?? 0)
      const still = frames.every(({ now, last }) => now.at.distanceToSquared(last.at) < 1e-14 && 1 - abs(now.turn.dot(last.turn)) < 1e-12) && !shift?.lengthSq() && air.length() < CALM && air.distanceToSquared(blown) < 1e-6
      if (asleep && still) return false
      blown.copy(air)
      const far = p.copy(skull.now.at).sub(skull.last.at).length()
      if (!started || dt > .2 || far > .5 && far > 25*dt) {
        settle()
        started = true; quiet = calm = 0; asleep = dt > .2
        // Where few frames are drawn, hair in the wind is shown as it hangs in the wind.
        if (asleep && air.length() >= CALM) for (let k = 0; k < 1/STEP; k++) step(STEP, air)
        return true
      }
      // The start of a pan throws the hair back, and the end throws it on.
      w.copy(shift ?? p.setScalar(0)).divideScalar(dt)
      if (w.distanceToSquared(drift) > 1e-12) {
        for (let i = 0; i < count; i++) for (let n = 0; n < 3; n++) v[3*i + n] -= w.getComponent(n) - drift.getComponent(n)
        drift.copy(w)
      }
      const n = ceil(dt/STEP - 1e-6)
      calm = still ? calm + dt : 0
      for (const f of frames) { f.before.at.copy(f.last.at); f.before.turn.copy(f.last.turn) }
      for (let k = 1; k <= n; k++) {
        for (const f of frames) { f.mid.at.lerpVectors(f.last.at, f.now.at, k/n); f.mid.turn.slerpQuaternions(f.last.turn, f.now.turn, k/n) }
        step(dt/n, air)
        for (const f of frames) { f.before.at.copy(f.mid.at); f.before.turn.copy(f.mid.turn) }
      }
      let fastest = 0
      for (let i = 0; i < 3*count; i++) fastest = max(fastest, abs(v[i]))
      quiet = still && fastest < .004 ? quiet + dt : 0
      asleep = quiet > .5
      return true
    },
    reset() {
      if (moving) {
        mesh.skeleton.boneTexture?.dispose()
        mesh.skeleton = moving.skeleton
        mesh.boundingSphere = moving.sphere
        if (!skeleton) for (const key of ['isSkinnedMesh', 'skeleton', 'bindMatrix', 'bindMatrixInverse', 'boundingSphere']) delete mesh[key]
        else if (moving.sphere === undefined) delete mesh.boundingSphere
      }
      moving = null; started = asleep = false; quiet = calm = clock = 0; blown.setScalar(NaN)
    }
  }
}
