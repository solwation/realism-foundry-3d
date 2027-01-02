import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Uint16BufferAttribute, Vector3 } from 'three'
import { ball, cone, loft, skinSteps } from './implicit.js'
import { clamp, ease, noise, random } from './fur.js'
import { drain, never } from './steps.js'

// A red squirrel's skin and hair. One closed skin holds the body, legs, head and the core of the tail.
// Hairs are single triangles on top of it. The skin is made once for each level, and the coats only colour it.

export const SQUIRREL_JOINTS = ['Root', 'Haunch', 'Spine', 'Chest', 'Head', 'Snout', 'Ear_L', 'Ear_R', 'Arm_L', 'Forearm_L', 'Paw_L',
  'Arm_R', 'Forearm_R', 'Paw_R', 'Thigh_L', 'Foot_L', 'Thigh_R', 'Foot_R', 'Tail_0', 'Tail_1', 'Tail_2', 'Tail_3', 'Tail_4', 'Tail_5', 'Tail_Tip'].map(n => 'Joint_' + n)
const joint = Object.fromEntries(SQUIRREL_JOINTS.map((name, i) => [name.slice(6), i]))

/** Where the tail's seven joints lie at rest, as [y, z]. The bone is 19 cm and the last hairs reach 3 cm further. */
export const TAIL = { rest: [[.078, -.094], [.096, -.121], [.126, -.137], [.158, -.139], [.188, -.127], [.212, -.106], [.228, -.08]] }
const EYE = [.0207, .1462, .1085], eyeSize = .0061

/** The solid, with the joint that moves each part. Names ending in _ have a left and a right. */
function partsOf(far) {
  // Far away the paws and feet keep finer cells than the rest, or they would be lost.
  const coarser = to => /Paw|Foot|Snout/.test(to) ? 2 : to === 'Forearm_' ? 2.6 : 3.6
  const list = [], add = (to, k, cell, d) => list.push({ to, k, cell: far ? cell*coarser(to) : cell, d })
  add('body', .01, .0085, loft([
    [-.108, .086, .056, .014], [-.094, .107, .038, .03], [-.066, .124, .027, .0395], [-.03, .127, .027, .0395],
    [.008, .126, .034, .0345], [.04, .129, .042, .032], [.066, .134, .056, .0285], [.084, .144, .08, .021]], { egg: -.1, soft: .012 }))
  add('Chest', .018, .0072, cone([0, .1, .046], [0, .131, .084], .0325, .0265))
  // A deep wedge: a high round skull, full cheeks and a short blunt muzzle. Nape and throat run straight on into the body.
  add('Head', .014, .0042, ball([0, .1425, .0905], [.0248, .0258, .0305]))
  add('Head', .01, .004, ball([.0105, .1275, .1015], [.0152, .018, .0205]))
  add('Head', .009, .0034, cone([0, .1365, .1105], [0, .1297, .1288], .0178, .0092))
  add('Head', .006, .0034, cone([0, .1225, .106], [0, .1222, .1248], .0132, .0074))
  add('Snout', .002, .0022, ball([0, .1325, .138], [.0034, .0026, .0026]))
  // The haunch lies flat against the side. Below it the shank folds back to the heel.
  add('Thigh_', .012, .0072, cone([.027, .079, -.066], [.0375, .044, -.039], .0305, .0175, { flat: [[1, 0, 0], .66] }))
  add('Thigh_', .006, .0045, cone([.038, .04, -.04], [.0365, .0155, -.081], .0155, .0084))
  add('Foot_', .005, .0036, cone([.0365, .0088, -.086], [.0375, .0066, -.046], .0074, .0066, { flat: [[0, 1, 0], .86] }))
  add('Foot_', .004, .0032, cone([.0375, .0058, -.048], [.0385, .0048, -.034], .0074, .0062, { flat: [[0, 1, 0], .7] }))
  add('Arm_', .012, .0056, cone([.0215, .088, .05], [.0265, .046, .0775], .0235, .0128, { flat: [[1, 0, 0], .74] }))
  add('Forearm_', .005, .0038, cone([.0267, .044, .0795], [.026, .0125, .092], .0118, .0068))
  add('Paw_', .004, .003, cone([.026, .0085, .0925], [.026, .0055, .1], .0064, .006, { flat: [[0, 1, 0], .8] }))
  for (let i = 0; i < TAIL.rest.length - 1; i++) {
    const [a, b] = [TAIL.rest[i], TAIL.rest[i + 1]], r = n => .0052*(1 - n/8) + (n ? 0 : .0055)
    add('tail', i ? .004 : .014, .0052, cone([0, a[0], a[1] + (i ? 0 : .012)], [0, ...b], r(i), r(i + 1)))
  }
  return list
}

/** What share of a place follows each joint, at most four. */
function weigher(parts) {
  const spine = [[-.075, 'Haunch'], [-.005, 'Spine'], [.05, 'Chest']], sum = new Float64Array(SQUIRREL_JOINTS.length)
  return (x, y, z, list) => {
    sum.fill(0)
    for (const part of list) {
      const w = Math.exp(-Math.max(0, part.d(Math.abs(x), y, z))/.0035) - .002
      if (w <= 0) continue
      if (part.to === 'body') {
        const i = z < spine[1][0] ? 0 : 1, t = ease(z, spine[i][0], spine[i + 1][0])
        sum[joint[spine[i][1]]] += w*(1 - t); sum[joint[spine[i + 1][1]]] += w*t
      } else if (part.to === 'tail') for (const [id, share] of tailShares(y, z)) sum[id] += w*share
      else sum[joint[part.to.endsWith('_') ? part.to + (x < 0 ? 'R' : 'L') : part.to]] += w
    }
    return most(sum)
  }
}
function most(sum) {
  const best = [...sum].map((w, id) => [id, w]).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((n, [, w]) => n + w, 0)
  while (best.length < 4) best.push([0, 0])
  return best.map(([id, w]) => [id, w/all])
}
function tailShares(y, z) {
  let near = Infinity, out
  for (let i = 0; i < TAIL.rest.length - 1; i++) {
    const [a, b] = [TAIL.rest[i], TAIL.rest[i + 1]], dy = b[0] - a[0], dz = b[1] - a[1], t = clamp(((y - a[0])*dy + (z - a[1])*dz)/(dy*dy + dz*dz))
    const d = (y - a[0] - t*dy)**2 + (z - a[1] - t*dz)**2
    if (d < near) { near = d; out = [[18 + i, 1 - t], [19 + i, t]] }
  }
  return out
}

const skins = {}
/** The closed skin as numbers, with each corner's joints and part. It comes first in the mesh. */
export const skinOf = far => drain(skinMade(far))

function* skinMade(far, spent = never) {
  const level = far ? 'light' : 'full'
  if (skins[level]) return skins[level]
  const parts = partsOf(far), made = yield* skinSteps(parts, { centre: [0, .12, 0], size: .32, levels: far ? 7 : 8 }, spent), weigh = weigher(parts)
  const count = made.position.length/3, shares = [], zones = []
  for (let i = 0; i < count; i++) {
    if (spent()) yield
    const [x, y, z] = made.position.subarray(3*i, 3*i + 3), list = made.lists[i].map(n => parts[n])
    shares.push(weigh(x, y, z, list))
    let near = Infinity, zone
    for (const part of list) { const d = part.d(Math.abs(x), y, z); if (d < near) { near = d; zone = part.to } }
    zones.push(zone)
  }
  return skins[level] = { ...made, count, shares, zones }
}

/** The coat's colour at a place on the skin. */
function colourist(coat) {
  const c = Object.fromEntries(Object.entries(coat.colours).map(([key, hex]) => [key, new Color(hex)])), out = new Color()
  // `rough` lets hairs cross the white's edge, which the skin under them keeps even.
  return (x, y, z, nx, ny, nz, zone, rough = 0) => {
    const side = Math.abs(x), ragged = rough*(noise(x*260 + 9, y*260, z*260) - .5)
    if (zone === 'tail') return out.copy(c.tail)
    if (zone === 'Snout') return out.copy(c.nose)
    const limb = zone.endsWith('_')
    if (limb) {
      out.copy(c.flank).lerp(c.leg, zone === 'Thigh_' || zone === 'Arm_' ? ease(.075 - y, 0, .03) : 1)
      // White on the inside only, and not on the feet.
      if (zone !== 'Foot_' && zone !== 'Paw_') out.lerp(c.belly, ease(-nx*Math.sign(x) + ragged*.2, .35, .6)*ease(y, .018, .034)*ease(.1 - y, 0, .018))
      // The armpit is part of the white chest.
      if (zone === 'Arm_') out.lerp(c.belly, ease(side, .0225, .0165)*ease(.096 - y, 0, .02))
      return out
    }
    // One line from the flank along the throat to the lips.
    const line = .066 + .03*ease(z, .03, .085) + .0265*ease(z, .086, .116) + .003*Math.sin(z*70)*ease(z, .05, 0) + .034*ease(nz - ny, .75, 1.25)*ease(z, .055, .08)*ease(z, .115, .1)
    if (zone === 'Head' || z > .088) {
      out.copy(c.back).lerp(c.face, ease(z, .1, .125)*.7)
      out.lerp(c.belly, ease(line - y + ragged*.003, -.002, .002))
      const ring = Math.hypot(side - EYE[0], y - EYE[1], z - EYE[2])
      return out.lerp(c.belly, ease(ring, .0098, .0072)*.35)
    }
    out.copy(c.back).lerp(c.flank, ease(side, .012, .03)*.9)
    return out.lerp(c.belly, ease(line - y + ragged*.007, -.002, .002)*ease(z, -.1, -.085))
  }
}

export const squirrelRigGeometry = (coat, far = false) => drain(squirrelRigSteps(coat, far))

/** The same for a host that spreads the work over several frames. It yields wherever `spent()` is true, see steps.js. */
export function* squirrelRigSteps(coat, far = false, spent = never) {
  const skin = yield* skinMade(far, spent), next = random(1716), paint = colourist(coat), positions = [...skin.position], normals = [...skin.normal], index = [...skin.index]
  const colours = [], ids = [], weights = [], v = new Vector3(), w = new Vector3(), colour = new Color()
  const bind = share => { for (const [id, k] of share) { ids.push(k ? id : 0); weights.push(k) } }
  for (let i = 0; i < skin.count; i++) {
    const p = skin.position.subarray(3*i, 3*i + 3), n = skin.normal.subarray(3*i, 3*i + 3)
    paint(...p, ...n, skin.zones[i]).multiplyScalar(.94 + .12*next()).toArray(colours, colours.length)
    bind(skin.shares[i])
  }
  /** One hair: a narrow triangle with its face toward `face` and its light from `light`. */
  const hair = (from, along, length, wide, face, root, tip, share, light = face) => {
    const k = positions.length/3
    v.crossVectors(face, along).normalize().multiplyScalar(wide)
    w.copy(from).addScaledVector(along, length)
    positions.push(from.x + v.x, from.y + v.y, from.z + v.z, w.x, w.y, w.z, from.x - v.x, from.y - v.y, from.z - v.z)
    for (const c of [root, tip, root]) { normals.push(light.x, light.y, light.z); c.toArray(colours, colours.length); bind(share) }
    index.push(k, k + 2, k + 1)
  }
  const at = new Vector3(), n = new Vector3(), along = new Vector3(), root = new Color(), tip = new Color(), light = new Vector3(), pale = new Color(coat.colours.belly)

  // A short coat over the whole animal. The hairs lie back and down along the skin and cover each other like shingles.
  // Dark and pale ones among the red give the fine speckle of a real one.
  if (!far) for (let t = 0; t < skin.index.length; t += 3) {
    if (spent()) yield
    const [a, b, c] = skin.index.slice(t, t + 3), zone = skin.zones[a]
    if (zone === 'tail' || zone === 'Snout') continue
    const get = (i, to) => to.fromArray(skin.position, 3*i), A = get(a, new Vector3()), B = get(b, new Vector3()), C = get(c, new Vector3())
    const area = v.subVectors(B, A).cross(w.subVectors(C, A)).length()/2, foot = zone === 'Foot_' || zone === 'Paw_', head = zone === 'Head', small = head || foot || zone === 'Forearm_'
    // More where white meets red.
    const reds = [a, b, c].map(i => colours[3*i + 2]), edge = Math.max(...reds) - Math.min(...reds) > .2 ? 2 : 1
    let many = area*edge*(head ? 1.65e5 : small ? 1.1e5 : 8.2e4) + next()
    for (; many >= 1; many--) {
      let r = next(), s = next(); if (r + s > 1) { r = 1 - r; s = 1 - s }
      at.copy(A).addScaledVector(B.clone().sub(A), r).addScaledVector(C.clone().sub(A), s)
      n.fromArray(skin.normal, 3*a).multiplyScalar(1 - r - s).addScaledVector(v.fromArray(skin.normal, 3*b), r).addScaledVector(v.fromArray(skin.normal, 3*c), s).normalize()
      const eye = Math.hypot(Math.abs(at.x) - EYE[0], at.y - EYE[1], at.z - EYE[2]), muzzle = head ? ease(at.z, .112, .134) : 0
      if (eye < .0078 || head && at.z > .1345) continue
      if (head) along.set(0, .1, -1)
      else if (foot) along.set(0, -.2, 1)
      else if (zone.endsWith('_')) along.set(0, -1, -.35)
      else along.set(0, -.28 - Math.max(0, n.z)*3, -1)
      along.x += (next() - .5)*.5; along.y += (next() - .5)*.5
      along.addScaledVector(n, -along.dot(n)).normalize().addScaledVector(n, (foot ? .07 : .1) + .16*next()*(1 - muzzle*.5)).normalize()
      const long = (head ? .0064 - .0034*muzzle : foot ? .0036 : small ? .0062 : .0094)*(.7 + .6*next())*(coat.winter ? 1.25 : 1)*(eye < .013 ? .5 : 1)
      const speckle = next(), shade = .78 + .42*next()
      colour.copy(paint(at.x, at.y, at.z, n.x, n.y, n.z, zone, 1)); root.copy(colour).multiplyScalar(shade*(.72 + .16*ease(colour.b, .2, .5))); tip.copy(colour).multiplyScalar(Math.min(1.2, shade*1.15))
      if (colour.b < .35) { if (speckle < .2) tip.multiplyScalar(.5); else if (speckle > .8) tip.lerp(pale, .16) }
      at.addScaledVector(n, -.0001)
      // Each catches the light a little its own way, or the coat would look as smooth as the skin.
      light.set(next() - .5, next() - .5, next() - .5).multiplyScalar(.7 - .3*muzzle).add(n).normalize()
      hair(at, along, long, small ? .0006 - .0002*muzzle : .0009, n, root, tip, skin.shares[a], light)
    }
  }

  // The tail: long hairs combed to both sides of a thin core, few above and below.
  const curve = new CatmullRomCurve3(TAIL.rest.map(([y, z]) => new Vector3(0, y, z))), sideways = new Vector3(1, 0, 0), t = new Vector3(), up = new Vector3(), out = new Vector3()
  const own = new Color(coat.colours.tail), fade = new Color(coat.colours.tip), dark = new Color(coat.colours.tailRoot), count = far ? 260 : 2200
  for (let i = 0; i < count; i++) {
    if (spent()) yield
    const u = Math.min(1, .03 + .97*((i + next())/count)**.94), turn = next()*Math.PI*2, side = Math.sign(Math.cos(turn))*Math.abs(Math.cos(turn))**.45, rise = Math.sign(Math.sin(turn))*Math.abs(Math.sin(turn))**1.5
    curve.getPointAt(u, at); curve.getTangentAt(u, t); up.crossVectors(t, sideways).normalize()
    out.copy(sideways).multiplyScalar(side).addScaledVector(up, rise*.5).normalize()
    const spread = (.95 - .62*ease(u, .72, 1))*(.62 + .55*next()), long = (.014 + .031*ease(u, .02, .3))*(.72 + .5*next())*(coat.winter ? 1.08 : 1)
    along.copy(t).multiplyScalar(Math.cos(spread)).addScaledVector(out, Math.sin(spread)).normalize()
    at.addScaledVector(out, .0025)
    const face = n.copy(up).multiplyScalar(Math.abs(rise) > .25 ? Math.sign(rise) : next() < .5 ? 1 : -1).addScaledVector(sideways, side*.25)
    face.addScaledVector(along, -face.dot(along)).normalize()
    light.copy(face).addScaledVector(out, .55).addScaledVector(along, .12).normalize()
    const shade = .74 + .5*next()
    root.copy(dark).lerp(own, .3 + .4*next()).multiplyScalar(shade)
    tip.copy(own).lerp(fade, (.25 + .75*ease(u, .45, 1))*(.35 + .65*next())).multiplyScalar(shade*1.15)
    hair(at, along, long, far ? .0052 : .0012 + .0007*next(), face, root, tip, most(shareOf(at)), light)
  }

  const whisker = new Color(coat.colours.whisker), tuft = new Color(coat.colours.tuft), head = [[joint.Head, 1], [0, 0], [0, 0], [0, 0]]
  for (const k of [1, -1]) {
    ellipsoid([k*EYE[0], EYE[1], EYE[2]], [eyeSize*.82, eyeSize, eyeSize], far ? [6, 4] : [12, 8], [k*.86, .12, .5], new Color(coat.colours.eye))
    ellipsoid([k*(EYE[0] + .62*eyeSize), EYE[1] + .47*eyeSize, EYE[2] + .47*eyeSize], [.0008, .0009, .0009], [5, 3], null, new Color(0xffffff))
    if (!far) lid(k)
    pinna(k)
    // A tuft from each ear's point: long in winter, a few short hairs in summer.
    const ear = onEar(k), hairs = far ? 4 : coat.winter ? 46 : 16
    for (let i = 0; i < hairs; i++) {
      at.copy(earAt(k, .5*(next() - .5), .62 + .36*next(), 0))
      along.set(k*(.22 + .3*(next() - .5)), 1, -.16 + .32*(next() - .5)).normalize()
      n.set(next() < .5 ? k*.5 : -k*.5, .1, next() < .5 ? 1 : -1); n.addScaledVector(along, -n.dot(along)).normalize()
      tip.copy(tuft).multiplyScalar(.8 + .5*next())
      hair(at, along, (coat.winter ? .03 : .01)*(.65 + .45*next()), far ? .0022 : .0008, n, root.copy(tuft), tip, ear)
    }
    if (!far) for (let i = 0; i < 7; i++) {
      at.set(k*.0078, .1305 - .0011*(i % 4), .1295 - .0016*Math.floor(i/4))
      along.set(k, .42 - .19*(i % 4) + .1*next(), .1 - .22*Math.floor(i/4) - .1*next()).normalize(); n.set(0, .8, .6); n.addScaledVector(along, -n.dot(along)).normalize()
      hair(at, along, .036 + .014*next(), .00022, n, whisker, whisker, head)
    }
    // Four toes in front and five behind, each with a dark claw.
    if (!far) for (const [name, toes, x, z, long] of [['Paw_', 4, .026, .1012, .0082], ['Foot_', 5, .0385, -.0335, .0112]]) for (let i = 0; i < toes; i++) {
      const s = i - (toes - 1)/2, lie = [[joint[name + (k > 0 ? 'L' : 'R')], 1], [0, 0], [0, 0], [0, 0]], a = [k*x + s*.0024, .0034, z - .0011*s*s*(toes > 4 ? .8 : 1)], dir = [s*.13, -.06, 1]
      prong(a, dir, long, .0021, .0015, new Color(coat.colours.leg).multiplyScalar(.86), lie)
      prong(a.map((q, j) => q + dir[j]*long*.9), [s*.13, -.42, 1], .0042, .0009, .00005, new Color(coat.colours.claw), lie)
    }
  }
  /** The pale rim of the eyelids: broad above and below, narrow and dark in the corners. */
  function lid(k) {
    const d = new Vector3(k*.86, .12, .5).normalize(), fore = new Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(), over = new Vector3().crossVectors(d, fore).multiplyScalar(-k), first = positions.length/3, around = 18
    const dark = new Color(coat.colours.eye), light = new Color(coat.colours.belly)
    for (let j = 0; j < 4; j++) for (let i = 0; i < around; i++) {
      const a = i/around*Math.PI*2, c = Math.cos(a), s = Math.sin(a), wide = 1 - .75*Math.abs(c)**3, out = [.86, .97, 1 + .11*wide, 1.03 + .27*wide][j], lift = [.5, .5, .38, .1][j]
      const q = fore.clone().multiplyScalar(c*(1 + .08*Math.abs(c))).addScaledVector(over, s*.96)
      positions.push(...[0, 1, 2].map(n => EYE[n]*(n ? 1 : k) + eyeSize*(q.getComponent(n)*out + d.getComponent(n)*lift)))
      const f = d.clone().addScaledVector(q, j > 1 ? .5 : -.1).normalize(); normals.push(f.x, f.y, f.z)
      colour.copy(j ? light : dark).lerp(dark, j === 1 ? .35 : 0)
      if (j > 1) colour.lerp(new Color(coat.colours.face), j === 3 ? .8 : .2 + .5*(1 - wide))
      colour.toArray(colours, colours.length); bind(head)
      if (j === 3) continue
      const A = first + j*around + i, B = first + j*around + (i + 1) % around
      if (k < 0) index.push(A, A + around, B, B, A + around, B + around); else index.push(A, B, A + around, B, B + around, A + around)
    }
  }
  function onEar(k) { return [[joint[k > 0 ? 'Ear_L' : 'Ear_R'], 1], [0, 0], [0, 0], [0, 0]] }
  /** A place on an ear: across from -1 to 1, up from 0 to 1, and how far behind its hollow. */
  function earAt(k, s, h, behind) {
    const half = .0088*Math.sin(Math.PI*Math.min(1, .3 + .7*h)**1.25)**.8*(h > .999 ? 0 : 1), x = s*half, deep = .0052*(1 - s*s)*(1 - .6*h) + behind*(1 - .5*h)
    // The opening looks forward and out.
    return new Vector3(k*(.0125 + .0062*h + x*.82 - deep*.5), .1585 + .0275*h - Math.abs(s)*.002*(1 - h), .086 - .004*h - x*.55 - deep*.8)
  }
  function pinna(k) {
    const [across, rows] = far ? [2, 2] : [6, 7], back = new Color(coat.colours.back), inside = new Color(coat.colours.ear), share = onEar(k), a = new Vector3(), b = new Vector3()
    for (const behind of [0, .0013]) {
      const first = positions.length/3, face = behind ? -1 : 1
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= across; i++) {
        const s = 2*i/across - 1, h = j/rows, p = earAt(k, s, h, behind*(1 - s*s)), e = .03
        a.copy(earAt(k, s + e, Math.min(.96, h), behind)).sub(earAt(k, s - e, Math.min(.96, h), behind)); b.copy(earAt(k, s, Math.min(.96, h) + e, behind)).sub(earAt(k, s, Math.min(.96, h) - e, behind))
        a.cross(b).normalize().multiplyScalar(face*k*(1)); positions.push(p.x, p.y, p.z); normals.push(a.x, a.y, a.z)
        colour.copy(back); if (!behind) colour.lerp(inside, .85*(1 - Math.abs(s)**3)*(1 - h*h*.7)); colour.multiplyScalar(.9 + .2*next()).toArray(colours, colours.length); bind(share)
        if (i === across || j === rows) continue
        const A = first + j*(across + 1) + i, C = A + across + 1
        if (face*k > 0) index.push(A, A + 1, C, A + 1, C + 1, C); else index.push(A, C, A + 1, A + 1, C, C + 1)
      }
    }
  }
  function shareOf(p) { const sum = new Float64Array(SQUIRREL_JOINTS.length); for (const [id, k] of tailShares(p.y, p.z)) sum[id] = k; return sum }
  function ellipsoid(centre, size, [around, rows], _, c) {
    const first = positions.length/3
    for (let j = 0; j <= rows; j++) for (let i = 0; i < around; i++) {
      const a = i/around*Math.PI*2, b = j/rows*Math.PI, q = [Math.sin(b)*Math.cos(a), Math.cos(b), Math.sin(b)*Math.sin(a)]
      positions.push(...q.map((s, l) => centre[l] + s*size[l])); normals.push(...q); c.toArray(colours, colours.length); bind(head)
      if (j === rows) continue
      const A = first + j*around + i, B = first + j*around + (i + 1) % around
      if (j) index.push(A, B, A + around)
      if (j < rows - 1) index.push(B, B + around, A + around)
    }
  }
  function prong(from, dir, length, r0, r1, c, share) {
    const first = positions.length/3, d = new Vector3(...dir).normalize(), right = new Vector3(1, 0, 0).addScaledVector(d, -d.x).normalize(), over = new Vector3().crossVectors(d, right), sides = 5
    for (const [s, r] of [[0, r0], [1, r1]]) for (let i = 0; i < sides; i++) {
      const a = i/sides*Math.PI*2, q = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(over, Math.sin(a))
      positions.push(from[0] + d.x*length*s + q.x*r, from[1] + d.y*length*s + q.y*r, from[2] + d.z*length*s + q.z*r); normals.push(q.x, q.y, q.z); c.toArray(colours, colours.length); bind(share)
    }
    for (let i = 0; i < sides; i++) { const a = first + i, b = first + (i + 1) % sides; index.push(a, b, a + sides, b, b + sides, a + sides) }
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3)); g.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  g.setAttribute('color', new Float32BufferAttribute(colours.map(x => Math.min(1, x)), 3))
  g.setAttribute('skinIndex', new Uint16BufferAttribute(ids, 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  g.setIndex(index); g.computeBoundingBox(); g.computeBoundingSphere()
  return g
}
