// A butterfly in one draw: two pairs of wings that fold by two shapes, and a body with hair, legs and feelers.
import * as T from 'three'
import { random } from './noise.js'
import { place, plain, rings, wingMap, wings } from './butterfly-wings.js'

// Span in metres from measured ranges, and the colours of the body. The brush-footed ones stand on four feet, and some feelers are ringed in white.
const kinds = {
  peacock: { span: .066, body: 0x2a1c17, hair: 0x7a4a28, belly: 0x1b1412, feeler: 0x1e1714, tip: 0xc9a86a, leg: 0x46342a, feet: 2 },
  brimstone: { span: .06, body: 0x8d8a5a, hair: 0xf0ebc8, belly: 0xd9d68c, feeler: 0x8f4a40, tip: 0x7d3a32, leg: 0xd9d2a4, feet: 3, long: .68, eye: 0x6f7448 },
  tortoiseshell: { span: .052, body: 0x2a1f16, hair: 0x6b5130, belly: 0x1d1512, feeler: 0x221a16, tip: 0xe3c27a, leg: 0x5f4735, feet: 2, ringed: true, eye: 0x4a2c1f },
  redAdmiral: { span: .063, body: 0x17110f, hair: 0x4f3a29, belly: 0x1f1815, feeler: 0x1b1614, tip: 0xece4d4, leg: 0x55432f, feet: 2, ringed: true },
  smallWhite: { span: .048, body: 0x56585c, hair: 0xb3b7ba, belly: 0xe9e6d2, feeler: 0x4a4640, tip: 0xe8dcb4, leg: 0xcfcab4, feet: 3, ringed: true, eye: 0x8a9a78 },
  commonBlue: { span: .032, body: 0x3a4052, hair: 0xa9b6dc, belly: 0xd6d3cc, feeler: 0x2a2624, tip: 0xc98a4a, leg: 0xcac5b8, feet: 3, ringed: true },
}
/** Kinds whose hens look different. */
const pairs = ['brimstone', 'smallWhite', 'commonBlue']
const FOLD = { min: .1, max: 1.5, hz: 16 }
// In shares of half the span.
const HINGE = .035, WING = .05

export function butterfly({ species = 'peacock', sex = 'male', pose = 'open', detail = 'full' } = {}) {
  if (!Object.hasOwn(kinds, species) || !['male', 'female'].includes(sex) || !['open', 'closed', 'flap'].includes(pose) || !['full', 'light'].includes(detail))
    throw Error('Unknown butterfly option')
  const light = detail === 'light', kind = kinds[species], female = sex === 'female' && pairs.includes(species), both = wings(species)
  const reach = Math.max(...both[0].path.map(p => p[0])), half = kind.span/2, size = half*(1 - HINGE)/reach, hinge = HINGE*half, wingY = WING*half
  const xyz = [], rgb = [], uv = [], index = [], white = new T.Color(1, 1, 1)
  const add = (x, y, z, colour, [u, v] = plain) => { xyz.push(x, y, z); rgb.push(colour.r, colour.g, colour.b); uv.push(u, v); return xyz.length/3 - 1 }
  const face = (flip, a, b, c) => index.push(a, ...flip ? [c, b] : [b, c])

  // Each wing is a fan of rows from the root out to the edge, once for each side.
  for (const side of [-1, 1]) for (const back of [0, 1]) for (const under of [0, 1]) {
    const w = both[back], rows = light ? [1] : [.36, .7, 1], [from, to] = w.marks, end = w.path.length - 1
    // The free edge gets the most corners, as it has the teeth. Each corner goes where the outline needs it.
    const picks = light ? follow(w.path, 0, from, 2).concat(follow(w.path, from, to, back ? 6 : 5), follow(w.path, to, end, 2), end) : follow(w.path, 0, from, 9).concat(follow(w.path, from, to, 28), follow(w.path, to, end, 7), end)
    const put = (x, z) => {
      const arch = .05*Math.sin(Math.PI*Math.min(1, x))*(1 - .5*back) - .03*x*x
      return add(side*(hinge + size*x), wingY + size*(arch - (light ? .02 : .004)*back), size*z, white, place(w, x, z, back, under))
    }
    const root = put(...w.root), flip = side < 0 !== !!under
    let last
    for (const t of rows) {
      const row = picks.map(n => put(...[0, 1].map(k => w.root[k] + (w.path[n][k] - w.root[k])*t)))
      for (let i = 1; i < row.length; i++) {
        if (!last) face(flip, root, row[i - 1], row[i])
        else { face(flip, last[i - 1], row[i - 1], row[i]); face(flip, last[i - 1], row[i], last[i]) }
      }
      last = row
    }
  }
  const wingCount = xyz.length/3

  const tint = hex => new T.Color(hex), at = (x, y, z) => new T.Vector3(x, y, z).multiplyScalar(half)
  const [body, hair, belly, feeler, tip, leg] = [kind.body, kind.hair, kind.belly, kind.feeler, kind.tip, kind.leg].map(tint), eye = tint(kind.eye ?? 0x1d1512), furred = body.clone().lerp(hair, .4)
  /** A tube through rows of [place, half width, half height, colour, colour below, place on the map], closed at both ends. */
  function tube(rows, sides) {
    let last
    rows.forEach(([p, a, b, colour, under = colour, spot], n) => {
      const along = rows[Math.min(n + 1, rows.length - 1)][0].clone().sub(rows[Math.max(n - 1, 0)][0]).normalize()
      const across = new T.Vector3(0, 1, 0).cross(along)
      if (across.lengthSq() < 1e-4) across.set(1, 0, 0)
      across.normalize()
      const up = along.clone().cross(across), row = []
      for (let i = 0; i < sides; i++) {
        const t = 2*Math.PI*i/sides, q = p.clone().addScaledVector(across, Math.cos(t)*a*half).addScaledVector(up, Math.sin(t)*b*half)
        row.push(add(q.x, q.y, q.z, Math.sin(t) < -.3 ? under : colour, spot))
      }
      if (last) row.forEach((c, i) => { const j = (i + 1) % sides; index.push(last[i], last[j], row[j], last[i], row[j], c) })
      else for (let i = 2; i < sides; i++) index.push(row[0], row[i], row[i - 1])
      last = row
    })
    for (let i = 2; i < sides; i++) index.push(last[0], last[i - 1], last[i])
  }
  const ringed = kind.ringed && !light
  // The body from the tail to the face. Rings part the abdomen, and the chest is broad and furred.
  const profile = light
    ? [[-.52, .012, -.012], [-.36, .04, -.008], [-.08, .036, .006], [.06, .062, .012], [.19, .036, .01], [.28, .02, .004]]
    : [[-.535, .006, -.016], [-.52, .02, -.015], ...[0, 1, 2, 3, 4, 5].flatMap(n => { const z = -.48 + .066*n, r = .032 + .012*Math.sin(Math.PI*(n + .5)/6); return [[z, r*.93, -.012 + .003*n], [z + .04, r, -.011 + .003*n]] }),
      [-.075, .032, .004], [-.05, .046, .008], [.02, .065, .012], [.1, .067, .014], [.165, .05, .013], [.195, .031, .01], [.215, .036, .01], [.25, .038, .008], [.28, .026, .004], [.292, .01, .001]]
  tube(profile.map(([z, r, y], n) => [at(0, y, z), r, r*(z < -.06 ? .95 : 1.05), z > -.06 && z < .19 ? hair.clone().lerp(body, .25) : !light && z < -.06 && n % 2 ? body.clone().lerp(hair, .25) : body, belly]), light ? 5 : 9)
  for (const side of [-1, 1]) {
    // Eyes, and two lips that stick out in front.
    if (!light) {
      tube([[0, .008], [.009, .021], [.02, .024], [.031, .018], [.037, .007]].map(([x, r]) => [at(side*(.018 + x), .012, .243), r, r*1.15, eye]), 9)
      tube([[at(side*.008, -.006, .265), .008, .008, body], [at(side*.01, .002, .295), .008, .01, furred], [at(side*.008, .012, .318), .002, .003, body]], 5)
    }
    // The feelers end in a club.
    const long = kind.long ?? 1, line = t => at(side*(.014 + .22*t*long + .03*t*t), .03 + .13*t - .05*t*t, .262 + .42*t*long)
    tube((light ? [0, .84, 1] : [0, .3, .6, .82, .87, .91, .96, 1]).map(t => { const club = ease(t, .8, .91), r = (light ? .006 : .0042) + .0095*club*(1 - .55*ease(t, .96, 1)); return [line(t), r, r, t > .97 ? tip : ringed && t < .8 ? white : feeler, undefined, ringed && t < .84 ? rings(t/.82) : plain] }), light ? 3 : 4)
    // Thigh, shin and foot.
    for (let n = 3 - kind.feet; n < 3; n++) {
      const z = .15 - .085*n, lean = [.16, .05, -.14][n], out = [.13, .17, .19][n]
      const points = [at(side*.025, -.035, z), at(side*out*.72, -.03, z + lean*.5), at(side*out, -.15, z + lean*.85), at(side*(out + .045), -.166, z + lean*1.15)]
      tube((light ? [points[0], points[1], points[3]] : points).map((p, k) => [p, [.011, .009, .006, .004][k], [.011, .009, .006, .004][k], k ? leg : belly]), 3)
    }
  }
  const pile = xyz.length/3, out = []
  if (!light) {
    // Loose hair lies back over the head, the chest and the first rings. It is lit as the body under it.
    const next = random(413)
    for (let n = 0; n < 260; n++) {
      const z = -.13 + .38*next(), turn = Math.PI*(-.2 + 1.4*next()), c = Math.cos(turn), s = Math.sin(turn)
      const r = Math.max(.032, .069 - 2.1*(z - .07)**2), long = (.03 + .034*next())*(z > .19 ? .6 : 1), lift = .35 + .5*next(), w = .003
      const p = at(c*r, .012 + s*r, z), q = at(c*(r + long*lift), .012 + s*(r + long*lift), z - long), shade = hair.clone().lerp(body, .6*next())
      const a = add(p.x - s*w*half, p.y + c*w*half, p.z, shade), b = add(p.x + s*w*half, p.y - c*w*half, p.z, shade), d = add(q.x, q.y, q.z, shade)
      for (let k = 0; k < 3; k++) out.push(c, s, 0)
      index.push(a, b, d, a, d, b)
    }
  }

  const g = new T.BufferGeometry(), attribute = (a, n = 3) => new T.Float32BufferAttribute(a, n)
  g.setAttribute('position', attribute(xyz))
  g.setAttribute('color', attribute(rgb))
  g.setAttribute('uv', attribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  g.attributes.normal.array.set(out, 3*pile)
  // Two relative targets span an exact rotation. Mirrored wings turn in opposite directions.
  g.morphTargetsRelative = true
  for (const key of ['position', 'normal']) {
    const p = g.attributes[key], radial = new Float32Array(3*p.count), tangent = radial.slice(), from = key === 'position'
    for (let i = 0; i < wingCount; i++) {
      const side = Math.sign(xyz[3*i]), x = p.getX(i) - (from ? side*hinge : 0), y = p.getY(i) - (from ? wingY : 0)
      radial.set([x, y, 0], 3*i)
      tangent.set([-side*y, side*x, 0], 3*i)
    }
    g.morphAttributes[key] = [attribute(radial), attribute(tangent)]
  }
  const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, map: wingMap(species, female, light ? 128 : 512), roughness: .8 }))
  mesh.name = 'Butterfly'
  const root = new T.Group()
  root.add(mesh)
  const weights = a => [Math.cos(a) - 1, Math.sin(a)]
  function fold(amount) {
    if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw Error('Fold must be between 0 and 1')
    mesh.morphTargetInfluences.splice(0, 2, ...weights(FOLD.max*amount))
  }
  fold(pose === 'closed' ? 1 : 0)
  if (pose === 'flap') {
    const times = Array.from({ length: 25 }, (_, i) => i*Math.PI/(24*FOLD.hz))
    const values = times.flatMap(t => weights(FOLD.max - (FOLD.max - FOLD.min)*Math.abs(Math.sin(t*FOLD.hz))))
    root.animations = [new T.AnimationClip('Flap', times.at(-1), [new T.NumberKeyframeTrack('Butterfly.morphTargetInfluences', times, values)])]
  }
  root.position.y = -new T.Box3().setFromObject(mesh, true).min.y
  root.updateMatrixWorld(true)
  return { root, mesh, fold }
}

const ease = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a)/(b - a))); return t*t*(3 - 2*t) }
/** The first ends of n straight lines that follow a path closest from one place to another. */
function follow(path, a, b, n) {
  const ends = [a, b], off = []
  const worst = (i, j) => {
    const [x, z] = path[i], dx = path[j][0] - x, dz = path[j][1] - z, l = Math.hypot(dx, dz) || 1
    let far = -1, at = i
    for (let k = i + 1; k < j; k++) { const d = Math.abs((path[k][0] - x)*dz - (path[k][1] - z)*dx)/l + 1e-4*Math.min(k - i, j - k); if (d > far) { far = d; at = k } }
    return [far, at]
  }
  off.push(worst(a, b))
  while (ends.length <= n) {
    const k = off.reduce((best, o, i) => o[0] > off[best][0] ? i : best, 0), at = off[k][1]
    ends.splice(k + 1, 0, at); off.splice(k, 1, worst(ends[k], at), worst(at, ends[k + 2]))
  }
  return ends.slice(0, -1)
}
