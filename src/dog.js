import { Box3, BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Ray, SkinnedMesh, Sphere, Uint16BufferAttribute, Uint8BufferAttribute, Vector3 } from 'three'
import { bodySteps, breeds } from './dog-body.js'
import { coats, hairMaps, noise, painter, random } from './dog-coat.js'
import { solid } from './implicit.js'
import { jointNames, resting, rigOf } from './dog-rig.js'
import { material } from './materials.js'
import { drain, never } from './steps.js'

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const bump = (x, r) => Math.exp(-x*x/(r*r)), mix = (a, b, t) => a + (b - a)*t
const centre = /^(Hips|Loin|Chest|Neck|Nape|Head|Jaw|Tail\d)$/

/** From and to of every side of the triangles: each vertex and the next one round. */
function edgesOf(index) {
  const edges = new Uint32Array(2*index.length)
  for (let i = 0, e = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { edges[e++] = index[i + k]; edges[e++] = index[i + (k + 1) % 3] }
  return edges
}
/** Adds to every vertex the `wide` numbers of its neighbours. Apart, because it runs for millions of them. */
function spread(next, now, edges, wide) {
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e]*wide, b = edges[e + 1]*wide
    for (let j = 0; j < wide; j++) next[a + j] += now[b + j]
  }
}

/** Four joints and weights for each vertex, from the parts it lies on, evened out along the skin. */
function* weigh({ position, index, lists, parts }, order, spent) {
  const count = lists.length, id = Object.fromEntries(order.map((name, i) => [name, i]))
  const wide = order.length, edges = edgesOf(index)
  let now = new Float32Array(count*wide), next = new Float32Array(count*wide)
  const even = data => { for (let i = 0; i < data.length; i += wide) { let t = 0; for (let j = i; j < i + wide; j++) t += data[j]; for (let j = i; j < i + wide; j++) data[j] /= t } }
  for (let i = 0; i < count; i++) {
    if (spent()) yield
    const x = position[3*i], y = position[3*i + 1], z = position[3*i + 2], ax = Math.abs(x), side = x < 0 ? 'Right' : 'Left'
    const near = lists[i].filter(p => !parts[p].cut).map(p => [parts[p], parts[p].d(ax, y, z)]), least = Math.min(...near.map(p => p[1]))
    for (const [part, d] of near) {
      const c = Math.exp((least - d)/.55), bone = typeof part.bone === 'function' ? part.bone(ax, y, z) : typeof part.bone === 'string' ? [[part.bone, 1]] : part.bone
      if (c > .01) for (const [name, w] of bone) if (w > .001) now[i*wide + id[centre.test(name) ? name : name + side]] += c*w
    }
  }
  even(now)
  for (let pass = 0; pass < 6; pass++) {
    if (spent()) yield
    for (let i = 0; i < next.length; i++) next[i] = 3*now[i]
    spread(next, now, edges, wide)
    even(next);
    [now, next] = [next, now]
  }
  // The four strongest joints, as bytes that add up to 255.
  const joints = new Uint16Array(count*4), weights = new Uint8Array(count*4)
  for (let i = 0; i < count; i++) {
    if (spent()) yield
    const row = now.subarray(i*wide, (i + 1)*wide), best = []
    for (let k = 0; k < 4; k++) { let j = 0; for (let n = 1; n < wide; n++) if (row[n] > row[j]) j = n; best.push([j, row[j]]); row[j] = 0 }
    const total = best.reduce((sum, w) => sum + w[1], 0)
    let left = 255
    best.forEach(([j, w], k) => { weights[4*i + k] = Math.round(w/total*255); left -= weights[4*i + k]; joints[4*i + k] = weights[4*i + k] ? j : 0 })
    weights[4*i] += left
  }
  return { joints, weights }
}

/** Where a point lies in the dog's own proportions, for the pattern and the hair. */
function surveyor(b, frame) {
  const { S, W, N, D } = frame.size, T = b.build, { o, pitch } = frame, c = Math.cos(pitch), s = Math.sin(pitch), rows = b.trunk, first = rows[0][0], last = rows.at(-1)[0], { fore, hind } = b
  const at = (z, k) => { let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++; return mix(rows[i][k], rows[i + 1][k], clamp((z - rows[i][0])/(rows[i + 1][0] - rows[i][0]))) }
  const jawC = Math.cos(frame.open), jawS = Math.sin(frame.open), stop = frame.zz(9.6), tip = frame.zz(18.6)
  return (x, y, z, region) => {
    const v = y - o[1], w = z - o[2]
    let hy = c*v - s*w, hz = s*v + c*w
    if (region === 'jaw') { const a = hy - frame.jawLocal[1], d = hz - frame.jawLocal[2]; hy = frame.jawLocal[1] + jawC*a - jawS*d; hz = frame.jawLocal[2] + jawS*a + jawC*d }
    const n = noise(x/2.4/T, y/2.4/T, z/2.4/T)*.7 + noise(x/T + 9, y/T, z/T)*.4, p = { x: x/(7*T), n, fine: noise(x*2.6/T, y*2.6/T + 5, z*2.6/T), trunk: 0, neck: 0, head: 0, ear: 0, arm: 0, thigh: 0, leg: 0, tail: 0, tailAt: 0, inner: 0, throat: 0, socket: 0, brow: 0 }
    const isFore = z > (first + last)/2, limb = isFore ? fore : hind
    p.height = (y - at(z, 2))/(at(z, 1) - at(z, 2))
    p.along = (z - first)/(last - first)
    p.front = clamp((z - first)/(last - first), 0, 1.2) - .55*ease(p.height, .45, 1)
    p.knee = (y - limb.paw[1])/((isFore ? fore.elbow[1] : hind.stifle[1]) - limb.paw[1])
    p.up = (hy + 3.2*D)/(5.2*D)
    p.snout = (hz - stop)/(tip - stop)
    p.stripe = bump(x, (.75 + .5*ease(p.snout, -.2, .4))*W)
    const ex = Math.abs(x) - frame.eye[0], ey = hy - frame.eye[1], ez = hz - frame.eye[2]
    p.brow = bump(Math.hypot(ex + .55*W, ey - 1.45*S, ez*.7), .85*S)
    p.socket = bump(Math.hypot(ex, ey, ez - .8), 1.7)
    p.hy = hy; p.hz = hz
    if (region === 'trunk') p.trunk = 1
    else if (region === 'neck') { p.neck = 1; p.trunk = ease(-hy - hz*.4, 1*T, 9*T); p.throat = ease(-hy, 2.5*D, 4*D)*ease(hz, 1.5, 5) }
    else if (region === 'fore') { p.leg = 1 - ease(y, fore.elbow[1] - 1*T, fore.elbow[1] + 3*T); p.trunk = 1 - p.leg; p.arm = p.trunk }
    else if (region === 'hind') { p.leg = 1 - ease(y, hind.stifle[1] - 3*T, hind.stifle[1] + 2*T); p.thigh = 1 - p.leg; p.trunk = p.thigh*ease(p.height, .5, .9); p.inner = (1 - ease(p.height, .25, .6))*p.thigh*ease(-Math.abs(x), -hind.hip[0], -hind.hip[0]*.4) }
    else if (region === 'paw' || region === 'toe' || region === 'pad') p.leg = 1
    else if (region === 'tail') { p.tail = 1; p.tailAt = (b.tail.base[1] - z)/(b.tail.length*.94); p.up = (y - (b.tail.base[0] + (b.tail.base[1] - z)*.36))/b.tail.r[0] }
    else if (region === 'ear') p.ear = 1
    else p.head = 1
    return p
  }
}

const bare = { nose: 1, pad: 1, gum: 1 }
export const poses = {
  standing: {}, sitting: { hips: 0 }, lying: { hips: 0, chest: 0 }, sleeping: { hips: 0, chest: 0, look: 0, eyes: 0 }
}
export const collarColours = { none: null, leather: 0x4a2d1c, black: 0x1d1c1e, red: 0xa32a24, blue: 0x24518a, teal: 0x17665f, yellow: 0xd0982c, purple: 0x71336a }

const known = (name, value, table) => { if (typeof value !== 'string' || !Object.hasOwn(table, value)) throw RangeError(`Unknown ${name}: ${value}`) }
const within = (name, value, low, high) => { if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`) }
const details = { full: 1.6, light: 2.8 }

// The skin of the last dog, since most changes leave it as it is.
let last
function* skinFor(breed, detail, spent) {
  if (last?.breed === breed && last.detail === detail) return last
  const body = yield* bodySteps(breed, details[detail], spent)
  return last = { breed, detail, body, ...yield* weigh(body, jointNames(breed, body.frame), spent) }
}

/** One dog, facing +Z with the paws on Y=0. Returns { root, joints, setPose, withers }.
 * joints holds the named bones. setPose moves the whole dog and keeps its feet on the ground. */
export function dog(options) { return drain(dogSteps(options)) }

/** The same dog for a host that spreads the work over several frames. It yields wherever `spent()` is true. */
export function* dogSteps(options = {}, spent = never) {
  const o = { breed: 'beagle', coat: 'usual', size: 1, pose: 'standing', collar: 'leather', mouth: 0, detail: 'full' }
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(o, key)) throw RangeError('Unknown option: ' + key)
    if (value !== undefined) o[key] = value
  }
  const { breed, coat, size, pose, collar, mouth, detail } = o
  known('breed', breed, breeds); known('coat', coat, { usual: 1, ...coats }); known('pose', pose, poses); known('collar', collar, collarColours); known('detail', detail, details)
  within('size', size, .7, 1.3); within('mouth', mouth, 0, 1)

  const b = breeds[breed], look = coat === 'usual' ? b.coat : coat, colours = coats[look], light = detail === 'light'
  const { body, joints, weights } = yield* skinFor(breed, detail, spent), { position, normal, index, parts, lists, frame } = body, scale = .01*size, count = lists.length
  const rig = rigOf(breed, frame, scale), T = b.build
  const survey = surveyor(b, frame), paint = painter(look), rgb = new Float32Array(count*3), owner = new Array(count), places = new Array(count)
  const rim = new Color(colours.rim).toArray(), leather = new Color(colours.nose).toArray(), gum = new Color(0x7d4341).toArray(), pinna = new Color(0xb98472).toArray()
  const gumPart = parts.find(p => p.region === 'gum'), nosePart = parts.find(p => p.region === 'nose'), muzzlePart = parts.find(p => p.region === 'muzzle')
  for (let i = 0; i < count; i++) {
    if (spent()) yield
    const x = position[3*i], y = position[3*i + 1], z = position[3*i + 2], ax = Math.abs(x)
    let best = Infinity, part
    for (const p of lists[i]) { const d = Math.abs(parts[p].d(ax, y, z)); if (d < best) { best = d; part = parts[p] } }
    const region = owner[i] = part.region, p = places[i] = survey(x, y, z, region)
    let c = paint(p)
    const over = (to, k) => { if (k > 0) c = c.map((v, n) => mix(v, to[n], clamp(k))) }
    const nosy = /nose|muzzle/.test(region) ? ease(muzzlePart.d(ax, y, z) - nosePart.d(ax, y, z), -.1, .22) : 0
    if (region === 'nose') { over(rim, .5); over(leather, nosy) }
    else if (region === 'pad') over(leather, .92)
    else if (region === 'gum') { over(gum, 1); over(rim, ease(-p.hy, 1.9*frame.size.D, 2.6*frame.size.D)) }
    else if (region === 'ear') { if (b.ear.kind !== 'rose') over(pinna, .5*ease(b.ear.kind === 'pricked' ? normal[3*i + 2] : -normal[3*i]*Math.sign(x), .72, .97)) }
    else if (region === 'muzzle' || region === 'jaw' || region === 'head') {
      // Dark lips and eyelids.
      if (region !== 'head' && gumPart) over(rim, ease(-Math.abs(gumPart.d(ax, y, z)), -.3*frame.size.N, -.05))
      const { N, D } = frame.size
      if (region === 'muzzle') over(rim, .9*ease(-normal[3*i + 1], .25, .8)*ease(-p.hy, 2.6*D, 3.3*D))
      if (region === 'jaw') { over(rim, .85*ease(normal[3*i + 1], -.1, .3)); over(gum, ease(normal[3*i + 1], .4, .75)) }
      if (region === 'muzzle') over(rim, .55*bump(Math.hypot(x*.7, p.hy + .8*N, p.hz - frame.zz(18.4)), 1*N))
      over(rim, .4*bump(Math.hypot((ax - frame.eye[0])*.9, (p.hy - frame.eye[1])*1.25, p.hz - frame.eye[2] - frame.R*.9), frame.R*.85))
      if (nosy) over(leather, nosy)
    } else if (region === 'toe') over(rim, .25*(1 - ease(y, 0, 1)))
    // Less light reaches the inside of the legs and the skin between them.
    const hidden = /fore|hind|trunk|tail/.test(region) ? 1 - .38*ease(-normal[3*i]*Math.sign(x), .1, .9) - .18*ease(-normal[3*i + 1], .3, 1) : 1
    rgb.set(c.map(v => clamp(v*hidden)), 3*i)
  }

  const long = b.hair ?? 1, nk = frame.neck, nc = Math.cos(nk.up), ns = Math.sin(nk.up)
  // How far a point lies in front of the middle of the collar, along the neck. Only the neck and the chest around it count.
  const strap = { wide: 1.05*Math.sqrt(T), thick: .32, puff: long > 1 ? .35 : .12 }, worn = collarColours[collar] !== null
  const ahead = (x, y, z) => ns*(y - nk.o[1]) + nc*(z - nk.o[2]) - nk.length*.5
  // Long hair carries its colour over its neighbours, so no edge follows a part of the body.
  if (long > 1) {
    const run = owner.map(r => /trunk|neck|fore|hind|tail/.test(r)), sum = new Float32Array(count*4)
    for (let pass = 0; pass < 14; pass++) {
      if (spent()) yield
      sum.fill(0)
      for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { const a = index[i + k], c = index[i + (k + 1) % 3]; for (let j = 0; j < 3; j++) sum[4*a + j] += rgb[3*c + j]; sum[4*a + 3]++ }
      for (let i = 0; i < count; i++) if (run[i] && sum[4*i + 3]) for (let j = 0; j < 3; j++) rgb[3*i + j] = mix(rgb[3*i + j], sum[4*i + j]/sum[4*i + 3], .6)
    }
    // Less light reaches the parting beside the collar.
    if (worn) for (let i = 0; i < count; i++) if (/trunk|neck|fore/.test(owner[i]) && position[3*i + 1] > b.trunk.at(-1)[2]) {
      const dim = 1 - .3*bump(Math.max(0, Math.abs(ahead(position[3*i], position[3*i + 1], position[3*i + 2])) - strap.wide), .7)
      for (let j = 0; j < 3; j++) rgb[3*i + j] *= dim
    }
  }

  // Hair direction and the place in the hair texture, one unrolled piece per region.
  const chart = region => ({ trunk: 'trunk', neck: 'neck', fore: 'fore', hind: 'hind', paw: 'paw', toe: 'paw', pad: 'paw', tail: 'tail', ear: 'ear' })[region] ?? 'head'
  const { fore, hind } = b
  const line = (pts, y) => { let i = 0; while (i < pts.length - 2 && y < pts[i + 1][1]) i++; const [p, q] = [pts[i], pts[i + 1]], t = clamp((y - p[1])/(q[1] - p[1]), -.2, 1.2); return [mix(p[0], q[0], t), mix(p[2], q[2], t)] }
  const unroll = {
    trunk: (x, y, z) => [Math.atan2(x, y - (b.trunk[3][1] + b.trunk[3][2])/2), 7*T, -z],
    neck: (x, y, z) => { const v = y - nk.o[1], w = z - nk.o[2]; return [Math.atan2(x, nc*v - ns*w), 5*T, -(ns*v + nc*w)] },
    head: (x, y, z, p) => [Math.atan2(x, p.hy - .4), 4.4*frame.size.S, -p.hz],
    fore: (x, y, z) => { const [cx, cz] = line([fore.shoulder, fore.elbow, fore.wrist, fore.paw], y); return [Math.atan2(cz - z, (Math.abs(x) - cx))*Math.sign(x), 1.9*T, -y] },
    hind: (x, y, z) => { const [cx, cz] = line([hind.hip, hind.stifle, hind.hock, hind.paw], y); return [Math.atan2(cz - z, (Math.abs(x) - cx))*Math.sign(x), 2.6*T, -y] },
    paw: (x, y, z) => [x, 1, z - y*.6], tail: (x, y, z) => [Math.atan2(x, y - b.tail.base[0] + (z - b.tail.base[1])*.36), 1.6*T, -z], ear: (x, y, z) => [z*Math.sign(x), 1, -y]
  }
  const flows = {
    trunk: () => [0, -.4, -1], neck: () => [0, -ns, -nc], head: (x, y, z, p) => [x*.35, .25, -1], fore: () => [0, -1, -.22], paw: () => [0, -.5, 1],
    hind: (x, y, z) => y > hind.stifle[1] - 1 ? [0, -.8, -.6] : y > hind.hock[1] ? [0, -.8, -.75] : [0, -1, .1], tail: () => [0, .34, -.94], ear: () => [0, -1, -.1]
  }
  // Dark hair shows the body by its sheen, a highlight across the hairs. Light hair shows it by its shade.
  const base = new Color(colours.base), gloss = 1 - ease(.2126*base.r + .7152*base.g + .0722*base.b, .01, .05), shiny = long === 1 && gloss > 0, combed = (long > 1 || shiny) && (yield* comb())
  const tile = 5.2*Math.min(1.3, Math.sqrt(T))
  const sources = [] // the vertex of the skin and the piece of texture behind each vertex of the coat
  function* build(keep, name, mat, textured) {
    const made = new Map(), P = [], Nn = [], C = [], U = [], J = [], W = [], I = []
    for (let i = 0; i < index.length; i += 3) {
      if (spent()) yield
      const tri = [index[i], index[i + 1], index[i + 2]], regions = tri.map(v => owner[v])
      if ((regions.filter(r => bare[r]).length > 1) === keep) continue
      const which = chart(regions.find(r => !bare[r]) ?? 'paw'), un = tri.map(v => unroll[which](position[3*v], position[3*v + 1], position[3*v + 2], places[v]))
      tri.forEach((v, k) => {
        let id
        if (textured) {
          // Keep the three corners on the same side of the seam.
          let turn = 0
          if (un[k][1] !== 1) { const d = un[k][0] - un[0][0]; turn = d > Math.PI ? -1 : d < -Math.PI ? 1 : 0 }
          const key = v*64 + (turn + 1)*16 + ['trunk', 'neck', 'head', 'fore', 'hind', 'paw', 'tail', 'ear'].indexOf(which)
          id = made.get(key)
          if (id === undefined) { made.set(key, id = P.length/3); add(v, which + Math.sign(position[3*v])); U.push((un[k][0] + turn*2*Math.PI)*un[k][1]/tile, un[k][2]/tile) }
        } else { id = made.get(v); if (id === undefined) { made.set(v, id = P.length/3); add(v) } }
        I.push(id)
      })
    }
    function add(v, piece) { if (textured) sources.push([v, piece]); for (let k = 0; k < 3; k++) { P.push(position[3*v + k]*scale); Nn.push(normal[3*v + k]); C.push(rgb[3*v + k]) } for (let k = 0; k < 4; k++) { J.push(joints[4*v + k]); W.push(weights[4*v + k]) } }
    return skinned(name, mat, P, Nn, C, J, W, I, textured && U)
  }
  function skinned(name, mat, P, N, C, J, W, I, U) {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(P, 3))
    g.setAttribute('normal', new Float32BufferAttribute(N, 3))
    if (U) g.setAttribute('uv', new Float32BufferAttribute(U, 2))
    if (C) g.setAttribute('color', new Uint8BufferAttribute(colour(C), 4, true))
    g.setAttribute('skinIndex', new Uint16BufferAttribute(J, 4))
    g.setAttribute('skinWeight', new Uint8BufferAttribute(W, 4, true))
    if (I) g.setIndex(I)
    const m = new SkinnedMesh(g, mat)
    m.name = name
    return m
  }
  const root = new Group()
  root.name = 'Dog'
  root.add(rig.joints.Hips)
  // Three.js draws the material made first, first. Long hair hides most of the skin, which then costs nothing to draw.
  const fur = new MeshPhysicalMaterial({ name: 'Fur', vertexColors: true, roughness: mix(.7, .55, gloss), specularIntensity: mix(.28, .34, gloss) })
  const hair = new MeshPhysicalMaterial({ name: 'Coat', vertexColors: true, roughness: long > 1 ? .8 : mix(.6, .48, gloss), specularIntensity: long > 1 ? .28 : mix(.28, .34, gloss), anisotropy: long > 1 ? 0 : .8*gloss, ...hairMaps() })
  hair.normalScale.setScalar(long > 1 ? .4 : .75)
  const coatMesh = yield* build(true, 'Coat', hair, true), skin = yield* build(false, 'Skin', new MeshStandardMaterial({ name: 'Bare skin', vertexColors: true, roughness: .45 }))
  if (spent()) yield
  along(coatMesh.geometry)
  if (spent()) yield
  // The body in the rest pose, for hair that has to stay outside it.
  const solids = parts.map((_, i) => i).filter(i => !parts[i].cut), whole = solid(parts), inside = (x, y, z) => whole(x, y, z, solids)
  root.add(coatMesh, skin)
  addFace()
  if (spent()) yield
  addClaws()
  if (spent()) yield
  if (collarColours[collar] !== null) root.add(...collarOf())
  root.updateMatrixWorld(true)
  root.traverse(m => { if (m.isSkinnedMesh) m.bind(rig.skeleton) })

  /** The hair direction at every vertex, running evenly from one part of the body to the next. */
  function* comb() {
    let now = new Float32Array(count*3)
    const edges = edgesOf(index), n = new Vector3(), way = new Vector3(), lay = (out, i) => {
      n.fromArray(normal, 3*i)
      way.addScaledVector(n, -way.dot(n))
      if (way.lengthSq() > 1e-6) way.normalize().toArray(out, 3*i)
    }
    for (let i = 0; i < count; i++) { way.fromArray(flows[chart(owner[i])](position[3*i], position[3*i + 1], position[3*i + 2], places[i])).normalize(); lay(now, i) }
    for (let pass = 0; pass < 24; pass++) {
      if (spent()) yield
      const next = now.slice()
      spread(next, now, edges, 3)
      for (let i = 0; i < count; i++) { way.fromArray(next, 3*i); lay(next, i) }
      now = next
    }
    return now
  }
  /** Tangents across the hairs, so that every viewer shows the relief the same way. */
  function along(g) {
    g.computeTangents()
    const { tangent, normal } = g.attributes, t = new Vector3(), n = new Vector3()
    for (let i = 0; i < tangent.count; i++) {
      t.fromBufferAttribute(tangent, i)
      if (Math.abs(t.length() - 1) < .001) continue
      n.fromBufferAttribute(normal, i)
      t.set(1, 0, 0).addScaledVector(n, -n.x)
      if (t.length() < .1) t.set(0, 0, 1).addScaledVector(n, -n.z)
      t.normalize()
      tangent.setXYZW(i, t.x, t.y, t.z, 1)
    }
    if (!shiny) return
    // A highlight needs the same direction on both sides of a texture seam. Each piece keeps the side its relief faces.
    const across = sources.map(([v], i) => { n.fromBufferAttribute(normal, i); return new Vector3().fromArray(combed, 3*v).cross(n).normalize() }), facing = {}
    sources.forEach(([, piece], i) => { facing[piece] = (facing[piece] ?? 0) + across[i].dot(t.fromBufferAttribute(tangent, i)) })
    sources.forEach(([, piece], i) => { if (across[i].lengthSq() > .5) { t.copy(across[i]).multiplyScalar(facing[piece] < 0 ? -1 : 1); tangent.setXYZ(i, t.x, t.y, t.z) } })
  }
  /** Where the pose puts every vertex of the skin, in centimetres. */
  function posed() {
    const out = new Float32Array(count*3), e = rig.order.map(name => new Matrix4().makeTranslation(...rig.rest[name].clone().negate().multiplyScalar(scale)).premultiply(rig.joints[name].matrixWorld).elements)
    for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) {
      const w = weights[4*i + k]/255, m = e[joints[4*i + k]]
      if (w) for (let a = 0; a < 3; a++) out[3*i + a] += w*(m[a]*position[3*i] + m[4 + a]*position[3*i + 1] + m[8 + a]*position[3*i + 2] + m[12 + a]/scale)
    }
    return out
  }
  function areaOf(at, [a, b, c]) {
    const u = [0, 1, 2].map(k => at[3*b + k] - at[3*a + k]), v = [0, 1, 2].map(k => at[3*c + k] - at[3*a + k])
    return Math.hypot(u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0])
  }
  /** Loose hairs over the skin, a triangle each. */
  function* tufts() {
    const next = random(77), P = [], N = [], C = [], J = [], W = [], areas = [], tris = [], share = long > 1 ? { neck: .8, hind: 1.3, fore: 1.5, tail: 1.25, paw: .8, ear: .6 } : {}
    // Long hair covers the skin where it is stretched the most, in any of the poses.
    const stretched = []
    if (long > 1) for (const way of Object.values(poses)) {
      if (spent()) yield
      rig.pose(way)
      stretched.push(posed())
    }
    let total = 0
    for (let i = 0; i < index.length; i += 3) {
      if (spent()) yield
      const t = [index[i], index[i + 1], index[i + 2]]
      if (t.some(v => bare[owner[v]] || owner[v] === 'toe')) continue
      const [a, c, d] = t.map(v => new Vector3(position[3*v], position[3*v + 1], position[3*v + 2]))
      total += Math.max(c.sub(a).cross(d.sub(a)).length(), ...stretched.map(at => areaOf(at, t)))/2*(share[owner[t[0]]] ?? 1)*(long > 1 ? 1 + 5*ease(places[t[0]].tailAt, .82, 1) : 1)*(long > 1 && worn && /neck|trunk|fore/.test(owner[t[0]]) && position[3*t[0] + 1] > b.trunk.at(-1)[2] ? 1 + 3*bump(Math.abs(ahead(...position.subarray(3*t[0], 3*t[0] + 3))) - strap.wide - .5, 1.4) : 1)
      areas.push(total); tris.push(t)
    }
    const amount = Math.round((light ? 1400 : 6500)*(long > 1 ? 2.2 : 1)), n = new Vector3(), at = new Vector3(), flow = new Vector3(), wide = new Vector3()
    const put = (e, normal, colour, v, u = v) => {
      P.push(e.x*scale, e.y*scale, e.z*scale); N.push(normal.x, normal.y, normal.z); C.push(...colour.map(q => clamp(q)))
      if (u === v) { for (let j = 0; j < 4; j++) { J.push(joints[4*v + j]); W.push(weights[4*v + j]) } return }
      // The end of a long hair follows the skin below it as much as its root.
      const sum = {}
      for (const w of [v, u]) for (let j = 0; j < 4; j++) if (weights[4*w + j]) sum[joints[4*w + j]] = (sum[joints[4*w + j]] ?? 0) + weights[4*w + j]
      const most = Object.entries(sum).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), all = most.reduce((t, [, w]) => t + w, 0)
      const bytes = most.map(([, w]) => Math.round(w/all*255))
      bytes[0] += 255 - bytes.reduce((t, w) => t + w, 0)
      for (let j = 0; j < 4; j++) { J.push(most[j] ? +most[j][0] : 0); W.push(bytes[j] ?? 0) }
    }
    // The next vertices along the skin, to find what lies under the end of a long hair.
    const beside = long > 1 && Array.from({ length: count }, () => [])
    if (beside) for (let i = 0; i < index.length; i++) beside[index[i]].push(index[i % 3 === 2 ? i - 2 : i + 1])
    const under = (e, v) => {
      const far = u => (position[3*u] - e.x)**2 + (position[3*u + 1] - e.y)**2 + (position[3*u + 2] - e.z)**2
      for (let least = far(v), on = true; on;) { on = false; for (const u of beside[v]) { const d = far(u); if (d < least) { least = d; v = u; on = true } } }
      return v
    }
    for (let i = 0, t = 0; i < amount; i++) {
      if (spent()) yield
      const want = (i + next())/amount*total
      while (areas[t] < want) t++
      const tri = tris[t], q = next(), r = next()*(1 - q), w = [1 - q - r, q, r], v = tri[0], region = owner[v], which = chart(region), p = places[v]
      at.set(0, 0, 0); n.set(0, 0, 0)
      tri.forEach((u, k) => { at.x += position[3*u]*w[k]; at.y += position[3*u + 1]*w[k]; at.z += position[3*u + 2]*w[k]; n.x += normal[3*u]*w[k]; n.y += normal[3*u + 1]*w[k]; n.z += normal[3*u + 2]*w[k] })
      n.normalize()
      if (region === 'jaw' && n.y > 0) continue
      // Where the hair points straight out, as at the end of the tail, it stands instead of lying over the skin.
      const outward = long > 1 ? Math.max(0, flow.fromArray(flows[which](at.x, at.y, at.z, p)).normalize().dot(n)) : 0
      if (long > 1) flow.fromArray(combed, 3*v)
      else flow.fromArray(flows[which](at.x, at.y, at.z, p)).normalize()
      flow.addScaledVector(n, -flow.dot(n))
      if (flow.length() < .15) continue
      flow.normalize()
      const own = [0, 1, 2].map(j => (rgb[3*tri[0] + j]*w[0] + rgb[3*tri[1] + j]*w[1] + rgb[3*tri[2] + j]*w[2]) + .002*gloss)
      if (long > 1) { longHair(at, n, flow, own, which, p, v, outward); continue }
      if (worn && which !== 'ear' && which !== 'head') {
        const on = ahead(at.x, at.y, at.z), wide = 1.05*Math.sqrt(T)
        if (on > -wide - .2 && on < wide + 1.1*Math.sqrt(T) && at.y > b.trunk.at(-1)[2]) continue
      }
      const lengthOf = { trunk: 1.2, neck: 1.2, head: .5, ear: .6, fore: .8, hind: 1.1, tail: 1.3, paw: .5 }[which]*(which === 'head' ? ease(-p.snout, -.4, .3)*.8 + .2 : 1)
      const l = lengthOf*long*Math.sqrt(T)*(.6 + .7*next()), lift = .07 + .11*next()
      wide.crossVectors(n, flow).multiplyScalar(mix(.065, .04, gloss)*Math.sqrt(T)*(light ? 1.5 : 1)*(.7 + .6*next()))
      flow.addScaledVector(wide, (next() - .5)*3)
      const tone = .82 + .36*next(), root = at.clone().addScaledVector(n, -.05)
      const tip = root.clone().addScaledVector(flow, l).addScaledVector(n, l*lift)
      for (const [e, k] of [[root.clone().add(wide), .86], [root.clone().sub(wide), .86], [tip, 1.12]]) put(e, n, own.map(q => q*tone*k), v)
    }
    return skinned('Fur', fur, P, N, C, J, W)

    /** A long coat has a dense undercoat that stands, and fewer, longer hairs that lie over it. Neighbours turn together. */
    function longHair(at, n, flow, own, which, p, v, outward) {
      const S = Math.sqrt(T), clump = noise(at.x/1.5 + 31, at.y/1.5, at.z/1.5), over = next() < .22, free = p.head || which === 'ear' || which === 'paw'
      // Behind the front legs and the thighs the hair is long too.
      const fringe = which === 'fore' ? ease(-n.z, .1, .7)*ease(at.y, fore.wrist[1], fore.wrist[1] + 3*T) : which === 'hind' ? ease(-n.z, 0, .5)*ease(at.y, hind.hock[1] - T, hind.hock[1] + 2*T) : 0
      const short = p.leg*(1 - fringe), base = { trunk: 1.65, neck: 1.75, head: .55, ear: .6, fore: 1.3, hind: 1.65, tail: 1.65, paw: .5 }[which]*(which === 'head' ? ease(-p.snout, -.4, .3)*.8 + .2 : 1)
      let l = base*long*S*mix(1, .85, short)*(over ? .88 + .22*next() : .7 + .28*next()), up = free ? .42 + .14*next() : mix(over ? .55 + .15*next() : .82 + .2*next(), .5, short), broad = 1, pressed = false
      if (p.tail) { up += .4*outward**2; l *= 1 + .15*ease(p.tailAt, .7, 1); broad = 1 + .5*outward }
      const side = new Vector3().crossVectors(n, flow), turn = clump*.6 + (next() - .5)*.6, pull = new Vector3()
      const way = flow.clone().multiplyScalar(Math.cos(turn)).addScaledVector(side, Math.sin(turn))
      if (worn && !free && !p.tail && at.y > b.trunk.at(-1)[2]) {
        const on = ahead(at.x, at.y, at.z)
        if (on > .35 - strap.wide && on < strap.wide) return
        if (on > 0 && at.z > nk.o[2]) l *= 1 - .4*bump(at.x, 3*S)
        if (on > 0 && on - l < strap.wide*1.3) {
          // The collar presses the coat. Hair in front of it falls over its edge in uneven tufts that leave the tag free.
          const y = nc*(at.y - nk.o[1]) - ns*(at.z - nk.o[2]), r = Math.hypot(at.x, y), around = Math.atan2(at.x, y)*r/1.5 + .3*clump, tuft = Math.floor(around), chance = noise(tuft*.77 + 3, 1.5, .5)
          const reach = strap.wide*(.55 + .75*chance + .35*next())*(1 - .6*(y < 0 ? bump(at.x, 2.2*S) : 0))
          way.copy(flow)
          pull.copy(side).multiplyScalar((around - tuft - .5)*1.5*.7)
          l = Math.min(l, on - strap.wide + reach); up = .3; broad = 1.25; pressed = true
        } else if (on < 0 && at.z > nk.o[2]) { const tag = bump(at.x, 1.8)*bump(Math.max(0, -on - 3*S), 2*S); up *= 1 - .9*tag; l *= 1 - .55*tag }
        if (l < .4) return
      }
      l = Math.min(l, 4.2/Math.sin(up))
      wide.crossVectors(n, way)
      const root = at.clone().addScaledVector(n, -.05), tip = root.clone().addScaledVector(way, l*Math.cos(up)).addScaledVector(n, l*Math.sin(up)).add(pull)
      // Keep the hair outside the body where the skin turns toward it, and above the band.
      for (let k = 0; k < 3; k++) { const d = inside(tip.x, tip.y, tip.z); if (d < .15) tip.addScaledVector(n, .17 - d) }
      if (pressed && ahead(tip.x, tip.y, tip.z) < strap.wide + .3) tip.addScaledVector(n, Math.max(0, strap.puff*.6 + strap.thick + .15 + .4*next() - inside(tip.x, tip.y, tip.z)))
      const roll = (next() - .5)*(1.2 + 2*outward)
      wide.multiplyScalar(Math.cos(roll)).addScaledVector(n, Math.sin(roll)).multiplyScalar(.068*S*(light ? 1.5 : 1)*(.7 + .6*next())*broad)
      // Lit like the skin below it, and a little more from above, as light passes through the tips.
      const tone = 1 + .08*clump + .2*(next() - .5), lit = n.clone(), deep = n.clone()
      if (!free) { lit.y += .45; deep.y += .15; deep.normalize() }
      for (const s of [1, -1]) put(root.clone().addScaledVector(wide, s), deep, own.map(q => q*tone*.8), v)
      put(tip, lit.normalize(), own.map(q => q*tone*1.1), v, under(tip, v))
    }
  }

  /** A plain mesh that rides on one joint. Points are given in the body's centimetres. */
  function ride(name, joint, mat, points, normals, triangles, colourList) {
    const g = new BufferGeometry(), at = rig.rest[joint]
    g.setAttribute('position', new Float32BufferAttribute(points.flatMap(p => [(p[0] - at.x)*scale, (p[1] - at.y)*scale, (p[2] - at.z)*scale]), 3))
    if (colourList) g.setAttribute('color', new Uint8BufferAttribute(colour(colourList.flat()), 4, true))
    g.setIndex(triangles)
    if (normals) g.setAttribute('normal', new Float32BufferAttribute(normals.flat(), 3))
    else g.computeVertexNormals()
    const m = new Mesh(g, mat)
    m.name = name
    rig.joints[joint].add(m)
    return m
  }
  function addFace() {
    const { eye, R, yaw, on } = frame, { N, D } = frame.size, zz = frame.zz, seg = light ? 14 : 28
    const iris = new Color(colours.eye), white = new Color(0x6d5a48), black = new Color(0x050404), brown = new Color(0x1d100a)
    const wet = new MeshStandardMaterial({ name: 'Eye', vertexColors: true, roughness: .1 }), lidMaterial = new MeshPhysicalMaterial({ name: 'Eyelid', vertexColors: true, roughness: .55, specularIntensity: .5 })
    for (const s of [1, -1]) {
      const side = s > 0 ? 'Left' : 'Right', c = Math.cos(yaw), n = Math.sin(yaw)
      // Eye space: x outward along the lids, y up, z out of the eye.
      const place = ([x, y, z]) => on([s*(eye[0] + c*x + n*z), eye[1] + y, eye[2] - n*x + c*z]), turn = v => { const a = place(v), o = place([0, 0, 0]); return a.map((q, i) => q - o[i]) }
      const P = [], C = [], Nn = [], I = [], rings = [0, 5, 12, 16, 17.5, 21, 27, 33, 39, 44, 46, 49, 54, 64, 80, 105]
      rings.forEach((deg, r) => { for (let k = 0; k < seg; k++) {
        const a = deg*Math.PI/180, f = k/seg*2*Math.PI, q = R*(1 + .055*ease(-deg, -44, -14)), gx = -.06
        const v = [Math.sin(a)*Math.cos(f) + gx*Math.cos(a), Math.sin(a)*Math.sin(f), Math.cos(a)], l = Math.hypot(...v), d = v.map(x => x/l)
        P.push(place(d.map(x => x*q))); Nn.push(turn(d))
        const spoke = 1 + .22*Math.sin(k*2.4 + 3*Math.sin(k*1.7))*(deg > 17 && deg < 44)
        const col = deg <= 16 ? black : deg < 46 ? iris.clone().multiplyScalar((.55 + .75*bump(deg - 30, 11))*spoke) : deg < 50 ? brown : white.clone().lerp(brown, ease(deg, 58, 80)*.8 + .1)
        C.push(col.toArray().map(x => clamp(x)))
        if (r) { const a0 = (r - 1)*seg + k, a1 = (r - 1)*seg + (k + 1) % seg, b0 = a0 + seg, b1 = a1 + seg; I.push(...(s > 0 ? [a0, b0, b1, a0, b1, a1] : [a0, b1, b0, a0, a1, b1])) }
      } })
      ride('Eye' + side, 'Head', wet, P, Nn, I, C)
      for (const [joint, up] of [['UpperLid', 1], ['LowerLid', -1]]) {
        const P = [], C = [], I = [], across = light ? 8 : 16, reach = 66*Math.PI/180
        const near = survey(s*eye[0], ...place([0, up*R*1.3, R*.5]).slice(1), 'head'), fur = paint({ ...near, socket: 1 })
        const deep = [[-.02, 1.0], [-.02, 1.045], [.03, 1.1], [.12, 1.115], [.3, 1.115], [.7, 1.11], [1.3, 1.1]]
        deep.forEach(([back, r], j) => { for (let i = 0; i <= across; i++) {
          const a = (i/across*2 - 1)*reach, e = (i/across*2 - 1), rimAt = (up > 0 ? .52*Math.sqrt(1 - e*e)*(1 - .12*e) + .03 : .36*Math.sqrt(1 - e*e)) + .02*e*up, t = up*(rimAt + back), q = R*(r + (up > 0 ? .012 : 0))
          P.push(place([Math.sin(a)*q, Math.cos(a)*Math.sin(t)*q + .07*Math.sin(a)*q, Math.cos(a)*Math.cos(t)*q]))
          const k = [1, 1, 1, .75, .4, .22, .18][j]
          C.push(fur.map((v, m) => clamp(mix(v, rim[m], k))))
          if (j && i) { const m = across + 1, b1 = j*m + i, a1 = b1 - m; I.push(...((s > 0) === (up > 0) ? [a1 - 1, a1, b1, a1 - 1, b1, b1 - 1] : [a1 - 1, b1, a1, a1 - 1, b1 - 1, b1])) }
        } })
        ride(joint + side, joint + side, lidMaterial, P, null, I, C)
      }
    }
    // Teeth and tongue.
    const ivory = new MeshStandardMaterial({ name: 'Teeth', color: 0xe4dcc6, roughness: .3 }), k = N
    for (const [name, joint, up] of [['UpperTeeth', 'Head', 1], ['LowerTeeth', 'Jaw', -1]]) {
      const P = [], I = [], sides = light ? 4 : 7, inJaw = p => { const a = p[1] - frame.jawLocal[1], d = p[2] - frame.jawLocal[2], c = Math.cos(frame.open), n = Math.sin(frame.open); return on([p[0], frame.jawLocal[1] + c*a + n*d, frame.jawLocal[2] - n*a + c*d]) }
      const tooth = (x, z, h, r, lean = 0) => {
        const y = up > 0 ? -1.62*D : -1.95*D, start = P.length
        for (let j = 0; j < 4; j++) for (let i = 0; i < sides; i++) {
          const t = j/3, a = i/sides*2*Math.PI, q = r*(1 - t**1.6*.92)
          const p = [x + Math.cos(a)*q*.8, y - up*(h*t - .15), zz(z) + Math.sin(a)*q + lean*t*t]
          P.push(up > 0 ? on(p) : inJaw(p))
          if (j) { const i1 = (i + 1) % sides, a0 = start + (j - 1)*sides + i, a1 = start + (j - 1)*sides + i1, b0 = a0 + sides, b1 = a1 + sides; I.push(...(up > 0 ? [a0, a1, b1, a0, b1, b0] : [a0, b1, a1, a0, b0, b1])) }
        }
      }
      for (const s of [1, -1]) {
        tooth(s*1.25*k*(up > 0 ? 1 : .85), up > 0 ? 16.3 : 15.9, 1*k, .27*k, up > 0 ? -.3 : .1)
        for (const i of [0, 1, 2]) tooth(s*(.18 + .34*i)*k*(up > 0 ? 1 : .8), (up > 0 ? 17.6 : 16.8) - .2*i*i, .42*k, .17*k)
        for (const i of [0, 1, 2, 3]) tooth(s*(1.5 + .1*i)*k*(up > 0 ? 1.03 : .85), 15.2 - 1.25*i, (.35 + .12*i)*k, (.32 + .07*i)*k)
      }
      ride(name, joint, ivory, P, null, I)
    }
    const P = [], I = [], C = [], pink = new Color(0xb4585a).toArray(), round = light ? 8 : 14, rows = light ? 7 : 12
    const local = frame.jawLocal, co = Math.cos(frame.open), si = Math.sin(frame.open)
    for (let j = 0; j <= rows; j++) for (let i = 0; i < round; i++) {
      const t = j/rows, a = i/round*2*Math.PI, w = 1.25*k*Math.sqrt(Math.max(0, 1 - Math.max(0, (t - .72)/.29)**2))*(.9 + .1*t), h = .32*D*Math.sqrt(Math.max(.02, 1 - Math.max(0, (t - .8)/.21)**2))
      const x = Math.cos(a)*w, y = -1.72*D + Math.sin(a)*h - .16*D*bump(x, .25*k)*(Math.sin(a) > 0) - local[1], z = zz(mix(7.5, 16.2, t)) - local[2]
      P.push(on([x, local[1] + co*y + si*z, local[2] - si*y + co*z])); C.push(pink.map(v => v*(.75 + .3*t)))
      if (j) { const i1 = (i + 1) % round, a0 = (j - 1)*round + i, a1 = (j - 1)*round + i1; I.push(a0, a1, a1 + round, a0, a1 + round, a0 + round) }
    }
    ride('Tongue', 'Jaw', new MeshStandardMaterial({ name: 'Tongue', vertexColors: true, roughness: .35 }), P, null, I, C)
  }
  function addClaws() {
    const horn = new MeshStandardMaterial({ name: 'Claw', color: colours.claw, roughness: .4 }), sides = light ? 4 : 6
    for (const bone of ['FrontPaw', 'HindPaw']) for (const [side, s] of [['Left', 1], ['Right', -1]]) {
      const P = [], I = []
      for (const { at, r, length } of frame.claws.filter(c => c.bone === bone)) {
        const start = P.length
        for (let j = 0; j < 4; j++) for (let i = 0; i < sides; i++) {
          const t = j/3, a = i/sides*2*Math.PI, q = r*(1 - .9*t**1.4)
          P.push([s*(at[0] + Math.cos(a)*q*.75), at[1] - length*.62*t*t - length*.12*t + Math.sin(a)*q*(1 - .4*t), at[2] - .25 + length*(1.1*t - .25*t*t) + Math.sin(a)*q*.5*t])
          if (j) { const i1 = (i + 1) % sides, a0 = start + (j - 1)*sides + i, a1 = start + (j - 1)*sides + i1, b0 = a0 + sides, b1 = a1 + sides; I.push(...(s > 0 ? [a0, a1, b1, a0, b1, b0] : [a0, b1, a1, a0, b0, b1])) }
        }
      }
      ride('Claws' + bone + side, bone + side, horn, P, null, I)
    }
  }
  function collarOf() {
    const id = Object.fromEntries(rig.order.map((n, i) => [n, i])), t = .5, at = nk.length*t, P = [], I = [], J = [], W = [], round = light ? 24 : 48
    const near = parts.map((_, i) => i).filter(i => /neck|trunk|fore|head/.test(parts[i].region)), solid = (x, y, z) => { let f = 1e3; for (const i of near) { const { d, k, cut } = parts[i]; if (cut) continue; const e = d(Math.abs(x), y, z), h = Math.max(k - Math.abs(f - e), 0)/k; f = Math.min(f, e) - h*h*k/4 } return f }
    const { wide, thick, puff } = strap
    const world = (x, y, z) => [x, nk.o[1] + nc*y + ns*z, nk.o[2] - ns*y + nc*z], section = [[-1, 0], [-.94, .8], [-.8, 1], [.8, 1], [.94, .8], [1, 0]]
    const reach = []
    for (let i = 0; i < round; i++) {
      const a = i/round*2*Math.PI, dx = Math.sin(a), dy = Math.cos(a)
      const far = [-1, 0, 1].map(e => { let lo = 1, hi = 12*T; for (let n = 0; n < 22; n++) { const m = (lo + hi)/2; if (solid(...world(dx*m, dy*m, at + e*wide)) < 0) lo = m; else hi = m } return lo })
      const rise = Math.max(0, far[1] - (far[0] + far[2])/2)
      reach.push([far[0] + rise, far[2] + rise])
    }
    for (let i = 0; i < round; i++) section.forEach(([e, o], j) => {
      const a = i/round*2*Math.PI, r = mix(reach[i][0], reach[i][1], (e + 1)/2) + puff*.6 + o*thick, m = section.length
      P.push(...world(Math.sin(a)*r, Math.cos(a)*r, at + e*wide).map(v => v*scale))
      J.push(id.Neck, id.Nape, 0, 0); W.push(128, 127, 0, 0)
      if (j) { const n = (i + 1) % round; I.push(i*m + j - 1, i*m + j, n*m + j, i*m + j - 1, n*m + j, n*m + j - 1) }
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(P, 3))
    g.setAttribute('skinIndex', new Uint16BufferAttribute(J, 4))
    g.setAttribute('skinWeight', new Uint8BufferAttribute(W, 4, true))
    g.setIndex(I)
    g.computeVertexNormals()
    const band = new SkinnedMesh(g, new MeshStandardMaterial({ name: 'Collar ' + collar, color: collarColours[collar], roughness: .5 }))
    band.name = 'Collar'
    // A ring and a round tag below the throat.
    const brass = material('brass'), bottom = (reach[round/2][0] + reach[round/2][1])/2 + puff + thick, RP = [], RI = [], hang = (x, down, out) => [x, nk.o[1] - nc*bottom + ns*at - down, nk.o[2] + ns*bottom + nc*at + out], ring = (down, R, r) => {
      const m = light ? 14 : 28, n = light ? 5 : 8, start = RP.length/3
      for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
        const a = i/m*2*Math.PI, c = j/n*2*Math.PI, q = R + r*Math.cos(c)
        RP.push(...hang(q*Math.sin(a), down + q*Math.cos(a), .1 + r*Math.sin(c)).map(v => v*scale))
        const i1 = (i + 1) % m, j1 = (j + 1) % n
        RI.push(start + i*n + j, start + i1*n + j, start + i1*n + j1, start + i*n + j, start + i1*n + j1, start + i*n + j1)
      }
    }
    ring(.35, .55, .09)
    const start = RP.length/3, m = light ? 16 : 32
    const face = [[0, .07], [.85, .07], [.95, .03], [.95, -.03], [.85, -.07], [0, -.07]]
    for (let i = 0; i < m; i++) face.forEach(([r, h], j) => { const a = i/m*2*Math.PI; RP.push(...hang(r*Math.sin(a), 1.75 - r*Math.cos(a), .1 + h).map(v => v*scale)); if (j) { const n = (i + 1) % m, k = face.length; RI.push(start + i*k + j - 1, start + i*k + j, start + n*k + j, start + i*k + j - 1, start + n*k + j, start + n*k + j - 1) } })
    const rg = new BufferGeometry(), total = RP.length/3
    rg.setAttribute('position', new Float32BufferAttribute(RP, 3))
    rg.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: total }, () => [id.Neck, id.Nape, 0, 0]).flat(), 4))
    rg.setAttribute('skinWeight', new Uint8BufferAttribute(Array.from({ length: total }, () => [128, 127, 0, 0]).flat(), 4, true))
    rg.setIndex(RI)
    rg.computeVertexNormals()
    const tag = new SkinnedMesh(rg, brass)
    tag.name = 'Tag'
    return [band, tag]
  }

  // Let the skin find how low each end can go.
  const { low, S0, H0 } = rig, v = new Vector3(), main = coatMesh.geometry.attributes, first = i => rig.order[main.skinIndex.getX(i)]
  const groups = { trunk: /Chest|Loin/, rear: /Hips|Thigh|Shin|Tail1/, head: /Head|Jaw/, ear: /Ear/ }, members = Object.fromEntries(Object.entries(groups).map(([k, re]) => [k, Array.from({ length: main.position.count }, (_, i) => i).filter(i => re.test(first(i)))]))
  const lowest = group => { let least = Infinity; for (const i of members[group]) least = Math.min(least, coatMesh.getVertexPosition(i, v).y); return least/scale }
  Object.assign(low, { chest: S0.y - Math.min(...b.trunk.map(r => r[2])) + .5, hips: H0.y - b.trunk[1][2] + .5, sit: H0.y*.3, neck: 1.2 })
  const rests = long > 1 ? .45 : .05*T // the hair lies between the skin and the ground
  for (let i = 0; i < 3; i++) {
    rig.pose({ hips: 0, chest: 0 })
    low.chest += rests - lowest('trunk')
    if (spent()) yield
    low.hips += rests - lowest('rear')
    if (spent()) yield
    rig.pose({ hips: 0, chest: 1 })
    low.sit += rests - lowest('rear')
    if (spent()) yield
  }
  let from = 0, to = 2.2
  for (let i = 0; i < 10; i++) { if (spent()) yield; low.neck = (from + to)/2; rig.pose({ hips: 0, chest: 0, look: 0 }); if (lowest('head') > .1) from = low.neck; else to = low.neck }
  if (b.ear.kind === 'hanging') for (let i = 0; i < 12 && lowest('ear') < .05; i++) { if (spent()) yield; low.ear += .12; rig.pose({ hips: 0, chest: 0, look: 0 }) }
  const tuft = yield* tufts()
  root.add(tuft)
  root.children.splice(root.children.indexOf(skin) + 1, 0, root.children.pop())
  tuft.updateMatrixWorld(true)
  tuft.bind(rig.skeleton, coatMesh.bindMatrix)
  /** Long hairs that would run through the collar or its tag in one of the poses. */
  function* pierced() {
    const found = new Set(), hit = new Vector3(), ray = new Ray()
    const at = (mesh, count) => Array.from({ length: count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
    for (const way of Object.values(poses)) {
      rig.pose(way)
      const close = new Box3()
      // The faces in short pieces, each with the ball around it.
      const pieces = ['Collar', 'Tag'].flatMap(name => {
        const mesh = root.getObjectByName(name), { index: { array }, attributes: { position: { count } } } = mesh.geometry, points = at(mesh, count)
        for (const p of points) close.expandByPoint(p)
        return Array.from({ length: Math.ceil(array.length/30) }, (_, i) => { const corners = [...array.subarray(30*i, 30*i + 30)].map(k => points[k]); return { corners, ball: new Sphere().setFromPoints(corners) } })
      })
      close.expandByScalar(5*Math.sqrt(T)*scale)
      const crosses = (a, b) => {
        const l = a.distanceTo(b)
        if (l < 1e-7) return false
        ray.set(a, b.clone().sub(a).divideScalar(l))
        for (const { corners, ball } of pieces) if (ball.center.distanceTo(a) < l + ball.radius) {
          for (let f = 0; f < corners.length; f += 3) if (ray.intersectTriangle(corners[f], corners[f + 1], corners[f + 2], false, hit) && hit.distanceTo(a) < l) return true
        }
        return false
      }
      // The neck, and also the tail where it curls over the back.
      for (let i = 0; i < hairs; i++) {
        if (spent()) yield
        if (found.has(i) || !close.containsPoint(tuft.getVertexPosition(3*i, v))) continue
        const [a, b, tip] = [0, 1, 2].map(k => tuft.getVertexPosition(3*i + k, new Vector3()))
        if (crosses(a, tip) || crosses(b, tip) || crosses(a.lerp(b, .5), tip)) found.add(i)
      }
    }
    return found
  }
  // Flatten hairs that would stick into the ground in one of the poses, and leave out the few that still do.
  const hairs = tuft.geometry.attributes.position.count/3, strand = tuft.geometry.attributes.position, upright = tuft.geometry.attributes.normal
  function* below(among) {
    const found = new Set()
    for (const way of Object.values(poses)) {
      rig.pose(way)
      for (const i of among) {
        if (spent()) yield
        if (!found.has(i)) for (let k = 0; k < 3; k++) if (tuft.getVertexPosition(3*i + k, v).y < .0002) { found.add(i); break }
      }
    }
    return found
  }
  let buried = yield* below(Array.from({ length: hairs }, (_, i) => i))
  for (const keep of [.35, 0]) {
    for (const i of buried) {
      const middle = [0, 1, 2].map(a => (strand.array[9*i + a] + strand.array[9*i + 3 + a])/2), n = [0, 1, 2].map(a => upright.array[9*i + a]), out = [0, 1, 2].map(a => strand.array[9*i + 6 + a] - middle[a])
      const lift = out.reduce((s, q, a) => s + q*n[a], 0)
      for (let a = 0; a < 3; a++) strand.array[9*i + 6 + a] = middle[a] + (out[a] - n[a]*lift*(1 - keep))*(keep ? .85 : .6)
    }
    buried = yield* below(buried)
  }
  if (long > 1) for (let i = 0; i < hairs; i++) {
    if (spent()) yield
    if (inside(...[6, 7, 8].map(a => strand.array[9*i + a]/scale)) < -.1) buried.add(i)
  }
  if (long > 1 && worn) for (const i of yield* pierced()) buried.add(i)
  const kept = Array.from({ length: hairs }, (_, i) => i).filter(i => !buried.has(i))
  for (const [name, { array, itemSize, normalized }] of Object.entries(tuft.geometry.attributes)) {
    const out = new array.constructor(kept.length*3*itemSize)
    kept.forEach((i, n) => out.set(array.subarray(3*i*itemSize, 3*(i + 1)*itemSize), 3*n*itemSize))
    tuft.geometry.setAttribute(name, new BufferAttribute(out, itemSize, normalized))
  }
  tuft.geometry.setIndex(null)
  // Any pose stays inside this box, so a moving dog is never culled or missed by a ray.
  const reach = 1.15*Math.max(frame.on([0, 0, frame.zz(19)])[2], b.tail.length - b.tail.base[1])*scale, box = new Box3(new Vector3(-reach, -.1*reach, -reach), new Vector3(reach, 1.5*Math.max(reach, b.withers*scale), reach))
  root.traverse(m => { if (m.isSkinnedMesh) { m.boundingBox = box.clone(); m.boundingSphere = box.getBoundingSphere(new Sphere()) } })

  const chosen = { ...poses[pose], jaw: mouth }, withers = b.withers*scale
  rig.pose(chosen)
  // The last hundredths of a millimetre.
  let floor = Infinity
  root.updateMatrixWorld(true)
  const touching = []
  root.traverse(m => { if (m.isMesh && /Skin|Coat|Fur|Claws/.test(m.name)) touching.push(m) })
  for (const m of touching) for (let i = 0; i < m.geometry.attributes.position.count; i++) {
    if (spent()) yield
    floor = Math.min(floor, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y)
  }
  low.floor = floor/scale
  rig.pose(chosen)
  root.userData = { breed, coat: look, withers }
  return { root, joints: rig.joints, withers, setPose(next = {}) {
    for (const [key, value] of Object.entries(next)) {
      if (!Object.hasOwn(resting, key)) throw RangeError('Unknown movement: ' + key)
      if (!Number.isFinite(value)) throw RangeError('Expected a number for ' + key)
    }
    const { breath = 0, travel = 0 } = next
    rig.pose({ ...chosen, ...next, breath: breath/scale, travel: travel/scale })
  } }
}
/** Linear colours as bytes with room for the dark ones: glTF reads COLOR_0 as linear. */
function colour(list) {
  const out = new Uint8Array(list.length/3*4)
  for (let i = 0; i < list.length/3; i++) { for (let k = 0; k < 3; k++) out[4*i + k] = Math.round(list[3*i + k]*255); out[4*i + 3] = 255 }
  return out
}
