// A quilted rug for a pony. tools/pony-blanket.js lets the cut cloth fall over the hide once and
// saves how it lies. Here it gets its binding, straps and buckles, and the joints that swing it.
// Centimetres in the same sculpt as the hide, facing +Z.
import { Bone, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix4, Quaternion, QuaternionKeyframeTrack, RepeatWrapping, Vector3 } from 'three'
import { clothPanel } from './cloth.js'
import { clamp, ease } from './fur.js'
import { solid } from './implicit.js'
import { blanketData } from './pony-blanket-data.js'

export const ACROSS = 24, ALONG = 45, WIDE = 2*ACROSS + 1, DROP = 74
/** The number of a corner: i from -24 on the right to 24 on the left, j from 0 in front to 45. */
export const corner = (i, j) => j*WIDE + i + ACROSS
/** Where a corner lies on the flat cloth: how far forward, and how far out from the spine. In front it
 * reaches round the shoulder to the breast. */
export function cut(i, j) {
  const t = Math.abs(i)/ACROSS, front = 45 + 31*ease(t, .24, .6) - 7*ease(t, .84, 1), rear = -64.5 - 11*ease(t, .08, .5) + 4*ease(t, .88, 1)
  return [front + (rear - front)*j/ALONG, t*DROP*Math.sign(i)]
}

const tau = 2*Math.PI, lerp = (a, b, t) => a + (b - a)*t
const V = (x, y, z) => new Vector3(x, y, z)
const CELL = .015, CELLS = 40, ROOM = 72
// Six joints on each side carry what hangs free, from the breast to the quarters.
const COLUMNS = 6, FIRST = 4, GAP = 7.6, HINGE = 12
const name = (side, k) => 'Blanket_' + (side > 0 ? 'L' : 'R') + k
const hanging = i => ease(Math.abs(i)/ACROSS, .38, .66)

// The neckline is cut back from where the cloth fell, so that the neck has room to bend.
const trimmed = j => j + 1.6*(1 - j/ALONG)

/** The lying cloth, read at any place on it. */
function lie(lift) {
  const bytes = Uint8Array.from(atob(blanketData), letter => letter.charCodeAt(0)), p = Float32Array.from(new Int16Array(bytes.buffer), v => v/100)
  const normals = new Float32Array(p.length), at = (i, j) => { const n = 3*corner(i, j); return V(p[n], p[n + 1], p[n + 2]) }
  for (let j = 0; j <= ALONG; j++) for (let i = -ACROSS; i <= ACROSS; i++) {
    const a = at(Math.min(i + 1, ACROSS), j).sub(at(Math.max(i - 1, -ACROSS), j)), b = at(i, Math.max(j - 1, 0)).sub(at(i, Math.min(j + 1, ALONG)))
    b.cross(a).normalize().toArray(normals, 3*corner(i, j))
  }
  // The collar and the doubled fronts stand a little off the neck and breast.
  for (let j = 0; j <= ALONG; j++) for (let i = -ACROSS; i <= ACROSS; i++) {
    const n = 3*corner(i, j), out = lift + 1.6*ease(Math.abs(i), 6, 12)*ease(j, 7, 2)
    for (let k = 0; k < 3; k++) p[n + k] += out*normals[n + k]
  }
  const read = (data, i, j) => {
    i = clamp(i, -ACROSS, ACROSS); j = trimmed(clamp(j, 0, ALONG))
    const u = Math.min(Math.floor(i), ACROSS - 1), v = Math.min(Math.floor(j), ALONG - 1), a = i - u, b = j - v, n = [corner(u, v), corner(u + 1, v), corner(u, v + 1), corner(u + 1, v + 1)]
    return V(...[0, 1, 2].map(k => lerp(lerp(data[3*n[0] + k], data[3*n[1] + k], a), lerp(data[3*n[2] + k], data[3*n[3] + k], a), b)))
  }
  return { place: (i, j, out = 0) => out ? read(p, i, j).addScaledVector(read(normals, i, j), out) : read(p, i, j), facing: (i, j) => read(normals, i, j).normalize() }
}

let quilt
/** Diamonds held by rows of stitches, 7 cm across, on a plain weave. The tile is 14 cm. */
function quilting() {
  if (quilt) return quilt
  const n = 256, height = new Float32Array(n*n), data = new Uint8Array(4*n*n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (x + y)/n*2, b = (x - y)/n*2, off = v => Math.abs(v - Math.round(v)), d = Math.min(off(a), off(b)), along = off(a) < off(b) ? b : a
    const puff = 1 - (1 - Math.min(1, d*2.3))**2.4, stitch = .22*Math.exp(-((d/.022)**2))*(.5 + .5*Math.cos(tau*along*12))
    height[y*n + x] = 7*puff + 2.2*stitch + .1*Math.sin(tau*x/4)*Math.sin(tau*y/4)
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const h = (i, j) => height[(j + n) % n*n + (i + n) % n], dx = (h(x - 1, y) - h(x + 1, y))*1.1, dy = (h(x, y - 1) - h(x, y + 1))*1.1, l = Math.hypot(dx, dy, 1), to = 4*(y*n + x)
    data[to] = Math.round(127.5 + 127.5*dx/l); data[to + 1] = Math.round(127.5 + 127.5*dy/l); data[to + 2] = Math.round(127.5 + 127.5/l); data[to + 3] = 255
  }
  quilt = new DataTexture(data, n, n)
  return Object.assign(quilt, { name: 'Quilting', wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true })
}

/** Lays the rug on a pony. `point` puts a place of the sculpt on this build, `parts` are the solids of
 * its hide, and the new joints join `bones` under `body`. */
export function layBlanket({ parts, point, bones, ids, body, light, winter, graze }) {
  // A winter coat lifts it, and so do the flat faces of the light hide.
  const coat = (winter ? 1.3 : 0) + (light ? 2.2 : 0), { place, facing } = lie(coat), field = solid(parts), all = parts.map((_, i) => i)
  // Out from the hide along a direction until there is room for a strap.
  const clear = (p, way, room) => { for (let n = 0; n < 24; n++) { const d = field(p.x, p.y, p.z, all) - coat - room; if (d > -.02) break; p.addScaledVector(way, Math.max(.05, -d)) } return p }
  const metres = p => point(p.x, p.y, p.z).multiplyScalar(.01)
  // The collar lies where the neck grows out of the breast, and follows it. With the head all the way down only the
  // middle does, and the two fronts open.
  const collar = p => ease(p.y + .64*(p.z - 42), 110, 141)*ease(p.y, 92, 108)*ease(p.z, 20, 30)
  const columns = []
  for (const side of [1, -1]) for (let k = 0; k < COLUMNS; k++) {
    // The first one hinges where its hold on the cloth ends, so that the front opens like a door.
    const j = FIRST + k*GAP, pivot = metres(place(side*HINGE, k ? j : j + GAP)), out = V(0, 0, 0)
    for (let v = -3; v <= 3; v++) for (const i of [13, 17, 21]) out.add(facing(side*i, clamp(j + v, 0, ALONG)))
    out.setY(0).normalize()
    const bone = new Bone()
    bone.name = 'Joint_' + name(side, k)
    bone.userData.rest = pivot
    bone.position.copy(pivot).sub(body.userData.rest)
    body.add(bone)
    ids[name(side, k)] = bones.length
    bones.push(bone)
    columns.push({ side, k, j, pivot, out, bone })
  }
  /** What a place on the cloth hangs in. */
  function mix(i, j, share = 1) {
    const w = hanging(i)*share, f = clamp((j - FIRST)/GAP, 0, COLUMNS - 1), k = Math.min(Math.floor(f), COLUMNS - 2), side = i < 0 ? -1 : 1, t = f - k, n = collar(place(i, j))*(graze ? 1 - ease(Math.abs(i), 4 + .5*j, 11 + .5*j) : 1 - w)
    return even([[ids.Body, 1 - w - n], [ids.Neck, n], [ids[name(side, k)], w*(1 - t)], [ids[name(side, k + 1)], w*t]].filter(([, v]) => v > 1e-4))
  }
  // With the head down, the straps over the breast fold in under the neck.
  const tuck = (joints, t) => graze ? [...joints.map(([k, w]) => [k, w*(1 - .55*Math.sin(Math.PI*t))]).slice(0, 3), [ids.Neck, .55*Math.sin(Math.PI*t)]] : joints
  return { columns, mix, tuck, place, facing, clear, metres, light, point }
}

const white = c => new Color(c, c, c)
export function blanketGeometry(rug, out) {
  const { mix, tuck, place, facing, clear, point, light } = rug, step = light ? 3 : 1, band = new Color(.13, .14, .17), web = new Color(.2, .21, .25), cotton = white(.9), flat = [.25, 0]
  // Where on the cloth each corner belongs, and how much it moves with it.
  const places = rug.places = []
  const add = (p, colour, { joints, at }, uv = flat) => { places.push(at); return out.add(point(p.x, p.y, p.z), colour, joints, ...uv) }
  const on = (i, j, share = 1) => ({ joints: mix(i, j, share), at: [i, j, share] })
  const quad = (a, b, c, d) => out.index.push(a, b, c, a, c, d)
  const rows = []
  for (let j = 0; j <= ALONG; j += step) {
    const row = []
    for (let i = -ACROSS; i <= ACROSS; i += step) { const [w, q] = cut(i, trimmed(j)); row.push(add(place(i, j), cotton, on(i, j), [q/14, w/14])) }
    const last = rows.at(-1)
    if (last) for (let k = 1; k < row.length; k++) quad(last[k - 1], last[k], row[k], row[k - 1])
    rows.push(row)
  }
  // A folded tape round the edge.
  const edge = []
  for (let i = -ACROSS; i < ACROSS; i += step) edge.push([i, 0])
  for (let j = 0; j < ALONG; j += step) edge.push([ACROSS, j])
  for (let i = ACROSS; i > -ACROSS; i -= step) edge.push([i, ALONG])
  for (let j = ALONG; j > 0; j -= step) edge.push([-ACROSS, j])
  const tape = edge.map(([i, j]) => {
    const inner = [clamp(i, 1 - ACROSS, ACROSS - 1), clamp(j, 1, ALONG - 1)], p = place(i, j), n = facing(i, j), into = place(...inner).sub(p), hold = on(i, j)
    into.addScaledVector(n, -into.dot(n)).normalize()
    const lay = (a, b) => add(p.clone().addScaledVector(into, a).addScaledVector(n, b), band, hold)
    return light ? [lay(2.4, .3), lay(-.2, .3)] : [lay(2.4, .22), lay(.5, .55), lay(-.35, .1), lay(.4, -.4), lay(2.2, -.2)]
  })
  tape.forEach((a, n) => { const b = tape[(n + 1) % tape.length]; for (let k = 1; k < a.length; k++) quad(a[k - 1], b[k - 1], b[k], a[k]) })
  /** Webbing through rows of { p, n, hold }. */
  function webbing(path, half) {
    let last
    path.forEach(({ p, n, hold }, k) => {
      const along = path[Math.min(k + 1, path.length - 1)].p.clone().sub(path[Math.max(k - 1, 0)].p), across = along.cross(n).normalize()
      const row = [-half, half].map(v => add(p.clone().addScaledVector(across, v), web, hold))
      if (last) quad(last[0], last[1], row[1], row[0])
      last = row
    })
  }
  rug.buckles = []
  // Two short straps over the breast, each with its buckle on the near side.
  for (const i of [13.5, 18]) {
    const path = [], sewn = light ? [3, 0] : [4, 3, 2, 1, 0]
    for (const j of sewn) path.push({ p: place(i, j, j ? .75 : .9), n: facing(i, j), hold: on(i, j) })
    const a = place(i, 0, .9), b = place(-i, 0, .9), n = light ? 2 : 6, l = mix(i, 0), r = mix(-i, 0)
    for (let k = 1; k < n; k++) {
      const t = k/n, p = clear(a.clone().lerp(b, t), V(0, 0, 1), .8)
      path.push({ p, n: facing(i, 0).lerp(facing(-i, 0), t).setY(0).normalize(), hold: { joints: even(tuck(blend(l, r, t), t)), at: t < .5 ? [i, 0, 1 - 2*t] : [-i, 0, 2*t - 1] } })
    }
    for (const j of sewn.reverse()) path.push({ p: place(-i, j, j ? .75 : .9), n: facing(-i, j), hold: on(-i, j) })
    webbing(path, 1.9)
    const at = path[light ? 2 : 5]
    rug.buckles.push(at)
  }
  // Two straps are sewn on low at the flank, go in under the hem and cross beneath the belly.
  for (const way of [1, -1]) {
    const [from, to] = way > 0 ? [17, 28] : [28, 17], lean = way*3, path = [], rowsOn = light ? [15, 24] : [14, 16.5, 19, 21.5, 24]
    for (const i of rowsOn) { const j = from - lean*(24 - i)/10; path.push({ p: place(i, j, .7), n: facing(i, j), hold: on(i, j) }) }
    const a = place(24, from), b = place(-24, to), n = light ? 6 : 16
    for (let k = 0; k <= n; k++) {
      const t = k/n, p = a.clone().lerp(b, t), fade = ease(Math.abs(t - .5), .1, .5), side = t < .5 ? 1 : -1
      p.y -= .7 + 2.6*Math.sin(Math.PI*t)
      clear(p, V(0, -1, 0), .7)
      const near = facing(side*24, side > 0 ? from : to)
      path.push({ p, n: V(0, -1, 0).lerp(near, .6*fade**6).normalize(), hold: on(side*24, side > 0 ? from : to, fade) })
    }
    for (const i of rowsOn.reverse()) { const j = to + lean*(24 - i)/10; path.push({ p: place(-i, j, .7), n: facing(-i, j), hold: on(-i, j) }) }
    webbing(path, 2)
  }
  return rug
}
function blend(a, b, t) {
  const sum = new Map()
  for (const [list, k] of [[a, 1 - t], [b, t]]) for (const [joint, w] of list) sum.set(joint, (sum.get(joint) ?? 0) + k*w)
  return even([...sum].sort((a, b) => b[1] - a[1]).slice(0, 4))
}
function even(mix) {
  const total = mix.reduce((sum, [, w]) => sum + w, 0)
  return mix.map(([joint, w]) => [joint, w/total])
}
/** The steel frames of the two buckles, drawn with the pony's other small parts. */
export function buckles({ buckles, point, light }, out) {
  const steel = white(.55)
  for (const { p, n, hold } of buckles) {
    const u = V(0, 1, 0).cross(n).normalize(), v = n.clone().cross(u)
    const bar = (x0, x1, y0, y1, z0 = .15, z1 = .75) => {
      const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map(([a, b, c]) => {
        const q = p.clone().addScaledVector(u, a).addScaledVector(v, b).addScaledVector(n, c)
        return out.add(point(q.x, q.y, q.z), steel, hold.joints)
      })
      for (const [a, b, d, e] of [[4, 5, 6, 7], [0, 4, 7, 3], [5, 1, 2, 6], [7, 6, 2, 3], [0, 1, 5, 4]]) out.index.push(c[a], c[b], c[d], c[a], c[d], c[e])
    }
    if (light) bar(-1.6, 1.6, -2.4, 2.4, .15, .5)
    else {
      bar(-2.2, 2.2, 2.1, 2.7); bar(-2.2, 2.2, -2.7, -2.1); bar(-2.2, -1.6, -2.1, 2.1); bar(1.6, 2.2, -2.1, 2.1); bar(-1.9, 2, -.25, .25, .6, .95)
    }
  }
}
export const blanketMaps = light => light ? {} : { normalMap: quilting() }
/** Tangents for the quilting. Tape and straps show one flat place of it, so theirs may point anywhere along the cloth. */
export function weaveTangents(geometry) {
  geometry.computeTangents()
  const { normal, tangent } = geometry.attributes, n = V(0, 0, 0), t = V(0, 0, 0)
  for (let i = 0; i < tangent.count; i++) {
    if (t.fromBufferAttribute(tangent, i).lengthSq() > .5) continue
    n.fromBufferAttribute(normal, i)
    t.set(0, 1, 0).cross(n)
    if (t.lengthSq() < .01) t.set(1, 0, 0).cross(n)
    tangent.setXYZW(i, ...t.normalize(), 1)
  }
}

/** Lets clothMotion sway the hanging sides on top of the clip, when the pony turns, starts or stops, or in wind. */
export function liveBlanket({ places, place, facing, metres }, root, mesh) {
  const sides = [1, -1].map(side => { const edge = metres(place(side*ACROSS, ALONG/2)); return { edge, paint: clothPanel(root, 'rug', edge, { joint: 'Joint_Body' }) } })
  places.forEach((at, n) => {
    if (!at) return
    const { edge, paint } = sides[at[0] > 0 ? 0 : 1]
    paint(mesh, n, hanging(at[0])*at[2], facing(at[0], at[1]).setY(0).add(edge))
  })
}

/** Swings the joints through a clip. Where a leg or the breast comes out, it pushes the cloth ahead of it. Then the
 * cloth falls back in its own time, a little late and a little too far. */
export function blanketTracks({ columns, place, metres }, { tracks, times, duration, pose }, skin, bones, body) {
  const frames = times.length - 1, moving = pose === 'walk' || pose === 'trot', lively = pose === 'trot' ? 1.5 : 1
  const { position, skinIndex, skinWeight } = skin.attributes, near = []
  for (let i = 0; i < position.count; i++) if (position.getY(i) > .45 && position.getZ(i) < .85) near.push(i)
  const doors = columns.filter(c => !c.k), wide = new Float32Array(2*ROOM*ROOM)
  const room = (side, y, z) => (side > 0 ? 0 : ROOM*ROOM) + clamp(Math.round(y/.025), 0, ROOM - 1)*ROOM + clamp(Math.round(z/.025), 0, ROOM - 1)
  for (const c of doors) {
    c.open = new Float64Array(frames)
    c.front = []
    for (let i = 14; i <= ACROSS; i++) for (let j = 0; j <= 8; j++) { const p = metres(place(c.side*i, j)), w = hanging(i)*(1 - clamp((j - FIRST)/GAP)); if (p.z > c.pivot.z + .08) c.front.push([p, w]) }
  }
  for (const c of columns) {
    c.along = V(-c.out.z, 0, c.out.x)
    c.reach = c.pivot.y - metres(place(c.side*ACROSS, c.j)).y
    c.middle = metres(place(c.side*HINGE, c.j)).sub(c.pivot).dot(c.along)
    // A map of the cloth seen from outside, in cells of 1.5 cm: how far out it lies, and how much it swings.
    c.map = new Float32Array(CELLS*CELLS).fill(Infinity)
    c.share = new Float32Array(CELLS*CELLS)
    for (let i = HINGE; i <= ACROSS; i += .5) for (let j = Math.max(0, c.j - 10); j <= Math.min(ALONG, c.j + 10); j += .5) {
      const p = metres(place(c.side*i, j)).sub(c.pivot), x = Math.round((p.dot(c.along) - c.middle)/CELL + CELLS/2), y = Math.round(-p.y/CELL), out = p.dot(c.out)
      if (x < 0 || x >= CELLS || y < 0 || y >= CELLS || out > c.map[y*CELLS + x]) continue
      c.map[y*CELLS + x] = out
      c.share[y*CELLS + x] = hanging(i)
    }
    c.push = new Float64Array(frames).fill(-Infinity)
  }
  const inverse = bones.map(b => new Matrix4().makeTranslation(b.userData.rest.clone().negate())), home = new Matrix4().makeTranslation(body.userData.rest)
  const m = bones.map(() => new Matrix4()), p = V(0, 0, 0), q = V(0, 0, 0), sum = V(0, 0, 0), back = new Matrix4(), every = 2
  const set = f => { for (const t of tracks) { const [bone, key] = t.name.split('.'), size = t.getValueSize(); bones.find(b => b.name === bone)[key].fromArray(t.values, f*size) } }
  const top = bones[0]
  for (let f = 0; f < frames; f += every) {
    set(f)
    top.updateMatrixWorld(true)
    back.copy(body.matrixWorld).invert()
    bones.forEach((b, k) => m[k].copy(home).multiply(back).multiply(b.matrixWorld).multiply(inverse[k]))
    wide.fill(0)
    for (const i of near) {
      p.fromBufferAttribute(position, i)
      sum.set(0, 0, 0)
      for (let k = 0; k < 4; k++) { const w = skinWeight.getComponent(i, k); if (w) sum.addScaledVector(q.copy(p).applyMatrix4(m[skinIndex.getComponent(i, k)]), w) }
      if (sum.distanceToSquared(p) > .01) { const cell = room(sum.x, sum.y, sum.z); wide[cell] = Math.max(wide[cell], Math.abs(sum.x)) }
      for (const c of columns) {
        if (sum.x*c.side < -.02) continue
        q.copy(sum).sub(c.pivot)
        const depth = -q.y, along = q.dot(c.along) - c.middle
        if (Math.abs(along) > (c.k ? .28 : .65)*c.reach || depth < .22*c.reach || depth >= (CELLS - 1)*CELL) continue
        const cell = Math.round(depth/CELL)*CELLS + Math.round(along/CELL + CELLS/2), arm = depth*c.share[cell]
        if (arm < .18*c.reach) continue
        const need = (q.dot(c.out) + .01 - c.map[cell])/arm
        if (need > c.push[f]) c.push[f] = need
      }
    }
    // The neck comes down between the two fronts and opens them like doors.
    for (const c of doors) for (let pass = 0; pass < 4; pass++) for (const [r, w] of c.front) {
      const a = c.open[f]*w, x = c.side*(r.x - c.pivot.x), z = r.z - c.pivot.z, out = c.side*c.pivot.x + x*Math.cos(a) + z*Math.sin(a), ahead = c.pivot.z + z*Math.cos(a) - x*Math.sin(a)
      let w0 = 0
      for (const dy of [-.025, 0, .025]) for (const dz of [-.025, 0, .025]) w0 = Math.max(w0, wide[room(c.side, r.y + dy, ahead + dz)])
      if (w0 + .008 > out) c.open[f] = Math.min(.8, c.open[f] + (w0 + .008 - out)/(w*z))
    }
  }
  set(0)
  const made = []
  for (const c of columns) {
    if (c.open) for (let f = 1; f < frames; f += every) c.open[f] = Math.max(c.open[f - 1], c.open[(f + 1) % frames])
    for (let f = 1; f < frames; f += every) c.push[f] = Math.max(c.push[f - 1], c.push[(f + 1) % frames])
    const swing = new Float64Array(frames), dt = duration/frames/4, omega = 6.5, damping = .3
    const beat = u => moving ? .035*lively*(1 + Math.sin(tau*u + c.side*Math.PI/2 - .45*c.k)) : .008*(1 + Math.sin(tau*u - .5*c.k + c.side))
    let x = Math.max(0, c.push[0]), v = 0
    for (let step = 0; step < 6*frames*4; step++) {
      const f = Math.floor(step/4) % frames, u = (step/4 % frames)/frames, low = lerp(c.push[f], c.push[(f + 1) % frames], step % 4/4)
      v += dt*(omega*omega*(beat(u) - x) - 2*damping*omega*v)
      x += dt*v
      if (x < low) { v = Math.max(v, Math.min((low - x)/dt*.5, 1.6)); x = low }
      if (step % 4 === 0) swing[f] = x
    }
    const even = swing.map((v, f) => Math.max(c.push[f], (swing[(f + frames - 1) % frames] + 2*v + swing[(f + 1) % frames])/4))
    const leg = tracks.find(t => t.name === `Joint_Leg_${c.k < 3 ? 'Front' : 'Back'}_${c.side > 0 ? 'L' : 'R'}.quaternion`), values = []
    for (let f = 0; f <= frames; f++) {
      const g = f % frames, late = (g + frames - 3) % frames, drag = (leg && moving ? .22*2*Math.asin(clamp(leg.values[4*late], -1, 1)) : 0)*[.15, .6, .5, .5, .9, 1][c.k] + (moving ? .03*lively*Math.sin(2*tau*g/frames - .5*c.k) : 0)
      const turn = new Quaternion().setFromAxisAngle(c.along, even[g]), slide = new Quaternion().setFromAxisAngle(V(1, 0, 0), drag)
      if (c.open) slide.multiply(new Quaternion().setFromAxisAngle(V(0, 1, 0), c.side*c.open[g]))
      values.push(...slide.multiply(turn).toArray())
    }
    made.push(new QuaternionKeyframeTrack(c.bone.name + '.quaternion', times, values))
  }
  for (const t of made) { const [bone, key] = t.name.split('.'); bones.find(b => b.name === bone)[key].fromArray(t.values) }
  return made
}
