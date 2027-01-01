// Builds src/human-data.js: one person's surface in several body types, all with
// the same vertices in the same order, from the CC0 base mesh hm08.
//
//   node tools/human-data.js          rebuild
//   node tools/human-data.js --check  fail if the committed file differs
//
// The base mesh, targets and rig are CC0 1.0 (MakeHuman LICENSE.md, section C).
// They are read from a cache outside the repository and fetched there once, at a
// pinned commit. Set HM_DATA to use a local copy of makehuman/data.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { deflateRawSync, gzipSync } from 'node:zlib'
import { earlier, guess, planes } from '../src/body-pack.js'
import { boneShare, childAgeOf, cross, eyeOf, humanBuilder, idsOf, parseObj, parseSkeleton, parseTarget, parseWeights, Pose, rotation, sub, dot, unit } from '../src/human.ts'

const COMMIT = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482'
const cache = process.env.HM_DATA ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'realism-foundry-3d', COMMIT)
async function source(path) {
  const file = join(cache, path)
  if (!existsSync(file)) {
    if (process.env.NO_NETWORK) throw Error(`NO_NETWORK is set and ${path} is not in ${cache}`)
    const response = await fetch(`https://raw.githubusercontent.com/makehumancommunity/makehuman/${COMMIT}/makehuman/data/${path}`)
    if (!response.ok) throw Error(path + ': HTTP ' + response.status)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  }
  return readFileSync(file, 'utf8')
}

const base = parseObj(await source('3dobjs/base.obj'))
const skeleton = parseSkeleton(await source('rigs/default.mhskel')), weights = parseWeights(await source('rigs/default_weights.mhw'))
const group = name => base.faces.filter(f => f.group === name).map(f => f.ids)
const eyeIds = ['l', 'r'].map(side => idsOf(base.faces.filter(f => f.group === `helper-${side}-eye`)))
const build = humanBuilder(base, async name => parseTarget(await source(`targets/${name}.target`)))

// The rig in 52 bones with the names of VRM's humanoid, a parent before its children. Each
// takes over the weights of the rig's own bones, and its joint is the head of the first.
const digits = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'], joint3 = n => n ? ['Proximal', 'Intermediate', 'Distal'] : ['Metacarpal', 'Proximal', 'Distal']
const humanoid = [['hips', null, 'root', 'pelvis.L', 'pelvis.R'], ['spine', 'hips', 'spine05', 'spine04'], ['chest', 'spine', 'spine03'], ['upperChest', 'chest', 'spine02', 'spine01', 'breast.L', 'breast.R'],
  ['neck', 'upperChest', 'neck01', 'neck02', 'neck03'], ['head', 'neck', 'head'],
  ...[['left', 'L'], ['right', 'R']].flatMap(([side, s]) => {
    const of = (name, parent, ...own) => [side + name, parent[0] === '=' ? parent.slice(1) : side + parent, ...own.map(b => b + '.' + s)]
    return [of('Shoulder', '=upperChest', 'clavicle', 'shoulder01'), of('UpperArm', 'Shoulder', 'upperarm01', 'upperarm02'), of('LowerArm', 'UpperArm', 'lowerarm01', 'lowerarm02'),
      of('Hand', 'LowerArm', 'wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4'),
      ...digits.flatMap((digit, n) => joint3(n).map((part, k) => of(digit + part, k ? digit + joint3(n)[k - 1] : 'Hand', `finger${n + 1}-${k + 1}`))),
      of('UpperLeg', '=hips', 'upperleg01', 'upperleg02'), of('LowerLeg', 'UpperLeg', 'lowerleg01', 'lowerleg02'), of('Foot', 'LowerLeg', 'foot'),
      of('Toes', 'Foot', 'toe2-1', ...[1, 2, 3, 4, 5].flatMap(t => [1, 2, 3].map(k => `toe${t}-${k}`)).filter(b => b !== 'toe2-1' && b !== 'toe1-3'))]
  })]
const parentOf = new Map(skeleton.map(b => [b.name, b.parent])), owner = new Map(humanoid.flatMap(([, , ...own], n) => own.map(b => [b, n])))
// Bones without an entry, all in the face, follow the nearest one above them.
const ownerOf = bone => { while (!owner.has(bone)) bone = parentOf.get(bone); return owner.get(bone) }

// The one mix of ancestry for everybody, so skin colour never decides a shape.
const ethnic = { african: 1/3, asian: 1/3, caucasian: 1/3 }
function person({ male, age, muscle = .5, weight = .5 }) {
  // The macro weight hardly touches a face, so a detail target follows it.
  const detail = 'head/head-fat-' + (weight ? 'incr' : 'decr')
  return build({ male, age, muscle, weight, height: .5, ethnic }, weight === .5 ? {} : { [detail]: .8 })
}
// Gender-neutral child shape from MakeHuman's CC0 baby and child targets via childAgeOf.
// Scaled uniformly so its head matches the adult base scale in millimetres, preserving all
// child proportions while letting face, eye, hair and hat pipelines reuse the same head scale.
async function childPerson({ years, weight = .5 }, refEyeX) {
  const age = childAgeOf(years), detail = 'head/head-fat-' + (weight ? 'incr' : 'decr')
  const extra = weight === .5 ? {} : { [detail]: .5 }
  const [boy, girl] = await Promise.all([true, false].map(male => build({ male, age, muscle: .5, weight, height: .5, ethnic }, extra)))
  const out = boy.map((p, i) => [(p[0] + girl[i][0]) / 2, (p[1] + girl[i][1]) / 2, (p[2] + girl[i][2]) / 2])
  const lEye = eyeOf(out, eyeIds[0]).centre, rEye = eyeOf(out, eyeIds[1]).centre
  const k = refEyeX / (Math.abs(lEye[0] - rEye[0]) / 2)
  return out.map(([x, y, z]) => [x * k, y * k, z * k])
}
// Two sexes by two ages by three weights, then two muscle shapes for each sex,
// followed by two child age anchors (4 and 9 years) by three weights (indices 16..21).
const list = []
for (const male of [true, false]) for (const age of [.5, 1]) for (const weight of [.5, 0, 1]) list.push({ male, age, weight })
for (const male of [true, false]) for (const muscle of [0, 1]) list.push({ male, age: .5, muscle })
for (const years of [4, 9]) for (const weight of [.5, 0, 1]) list.push({ child: true, years, weight })

// Standing at ease: feet under the hips, arms down, elbows and fingers a little bent.
function relax(rest, child = false) {
  const pose = new Pose(skeleton, rest), hips = ['L', 'R'].map(s => pose.head('upperleg01.' + s))
  const middle = hips[0].map((v, k) => (v + hips[1][k])/2)
  for (const [s, side] of [['L', 1], ['R', -1]]) {
    const hip = pose.head('upperleg01.' + s), ankle = pose.head('foot.' + s)
    pose.reach('upperleg01.' + s, 'lowerleg01.' + s, 'foot.' + s, [side*(child ? Math.abs(hip[0])*.98 : Math.max(.85, Math.abs(hip[0])*.98)), ankle[1], middle[2] - .22], [side*.12, 0, 1])
    // Toes a little out and level, as the rest pose has them.
    const was = pose.rest.get('foot.' + s), length = sub(was.tail, was.head), flat = Math.hypot(length[0], length[2]), head = pose.head('foot.' + s)
    pose.aim('foot.' + s, pose.tail('foot.' + s), [head[0] + side*flat*Math.sin(.16), head[1] + length[1], head[2] + flat*Math.cos(.16)])
    const shoulder = pose.head('upperarm01.' + s), elbow = pose.head('lowerarm01.' + s), arm = Math.hypot(...sub(elbow, shoulder))
    pose.turn('clavicle.' + s, rotation([0, 0, 1], -side*.05))
    const from = pose.head('upperarm01.' + s), down = unit([side*.195, -1, -.05])
    pose.aim('upperarm01.' + s, pose.head('lowerarm01.' + s), from.map((v, k) => v + arm*down[k]))
    const joint = pose.head('lowerarm01.' + s), wrist = pose.head('wrist.' + s), reach = Math.hypot(...sub(wrist, joint)), low = unit([side*.08, -1, .20])
    pose.aim('lowerarm01.' + s, wrist, joint.map((v, k) => v + reach*low[k]))
    // Turn the forearm until the palm faces the thigh.
    const at = pose.head('wrist.' + s), knuckle = pose.head('finger3-1.' + s), along = unit(sub(knuckle, at))
    const across = sub(pose.head('finger2-1.' + s), pose.head('finger5-1.' + s)), want = unit(sub([side*-.25, 0, 1], along.map(v => v*dot([side*-.25, 0, 1], along))))
    const now = unit(sub(across, along.map(v => v*dot(across, along))))
    const roll = Math.atan2(dot(cross(now, want), along), dot(now, want))
    pose.turn('lowerarm01.' + s, rotation(along, roll*.35))
    pose.turn('lowerarm02.' + s, rotation(along, roll*.3))
    pose.turn('wrist.' + s, rotation(along, roll*.35))
    for (let finger = 2; finger <= 5; finger++) for (const [joint, bend] of [[1, .2 + .05*finger], [2, .34 + .04*finger], [3, .22]]) {
      const a = pose.head(`finger${finger}-1.${s}`), dir = unit(sub(pose.tail(`finger${finger}-${joint}.${s}`), pose.head(`finger${finger}-${joint}.${s}`)))
      const palm = unit(cross(sub(pose.head('finger2-1.' + s), pose.head('finger5-1.' + s)), sub(a, pose.head('wrist.' + s)))).map(v => v*side)
      pose.turn(`finger${finger}-${joint}.${s}`, rotation(cross(dir, palm.map(v => -v)), bend))
    }
  }
  return { points: pose.skin(rest, weights), pose, middle }
}

// Every shape as [x, y, z] in metres, on y = 0 below the hips.
const shapes = []
let refEyeX
for (const profile of list) {
  const raw = profile.child ? await childPerson(profile, refEyeX) : await person(profile)
  if (refEyeX === undefined) {
    const l = eyeOf(raw, eyeIds[0]).centre, r = eyeOf(raw, eyeIds[1]).centre
    refEyeX = Math.abs(l[0] - r[0]) / 2
  }
  const { points, pose, middle } = relax(raw, Boolean(profile.child))
  let floor = Infinity
  for (const i of idsOf(base.faces.filter(f => f.group === 'body'))) floor = Math.min(floor, points[i][1])
  const place = p => [(p[0] - middle[0])/10, (p[1] - floor)/10, (p[2] - middle[2])/10]
  const joint = name => place(pose.head(name))
  shapes.push({ joint, points: points.map(place),
    marks: [...eyeIds.map(ids => place(eyeOf(points, ids).centre)), place(points[5054]), place(points[474]),
      ...['L', 'R'].flatMap(s => ['upperleg01.', 'lowerleg01.', 'foot.', 'toe2-1.'].map(b => joint(b + s))), ...humanoid.map(([, , first]) => joint(first))] })
}

// Surfaces. Every vertex is a mix of base vertices, so one recipe fits every shape.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (a, b, x) => { const t = clamp((x - a)/(b - a), 0, 1); return t*t*(3 - 2*t) }
const quads = ids => ids.length === 4 ? [[ids[0], ids[1], ids[2]], [ids[0], ids[2], ids[3]]] : [ids]
// Cuts are drawn on the mean of the standing shapes, in metres, so they stay level on every shape.
const mean = list => [0, 1, 2].map(k => list.reduce((sum, p) => sum + p[k], 0)/list.length)
const usual = shapes.slice(0, 12), rest = base.vertices.map((_, i) => mean(usual.map(s => s.points[i]))), usualJoint = name => mean(usual.map(s => s.joint(name)))
const joints = new Pose(skeleton, base.vertices), eyeLine = mean(usual.map(s => s.marks[0]))[1]
const arm = new Map([['L', 1], ['R', -1]].map(([s, side]) => [side, [usualJoint('upperarm01.' + s), usualJoint('lowerarm01.' + s)]]))
const armBones = new Set(['L', 'R'].flatMap(s => [...joints.subtree('upperarm01.' + s)])), limb = i => boneShare(weights, armBones, i)
// 0 at the shoulder joint, 1 at the elbow, further on down the forearm.
const alongArm = i => {
  const [from, to] = arm.get(Math.sign(rest[i][0]) || 1), axis = sub(to, from)
  return limb(i) > .3 ? dot(sub(rest[i], from), axis)/dot(axis, axis) : -1
}
// Metres above a plane through the collar that is lower in front.
const aboveCollar = i => rest[i][1] - eyeLine + .170 + .42*(rest[i][2] - .02) - .10*Math.abs(rest[i][0])
const hipLine = usualJoint('upperleg01.L')[1], SLEEVE = .72, HEM = hipLine - .012, WAIST = HEM + .06, CUFF = usualJoint('foot.L')[1] - .026

const vertices = [], parts = []
function part(name, polygons, mixes) {
  const first = vertices.length, seen = new Map(), index = []
  for (const polygon of polygons) for (const tri of quads(polygon)) for (const v of tri) {
    if (!seen.has(v)) { seen.set(v, vertices.length); vertices.push({ part: name, ...mixes(v) }) }
    index.push(seen.get(v))
  }
  parts.push({ name, first, count: vertices.length - first, index })
  return seen
}
const body = group('body'), bareVertex = i => ({ of: [[i, 1]] })
const exposed = ids => ids.some(i => aboveCollar(i) > -.075 && limb(i) < .5 || alongArm(i) > SLEEVE - .22)
part('skin', body.filter(exposed), bareVertex)

// Cut the all-over layer where every field is positive. A cut edge gets a new vertex between its ends.
function tailor(name, fields, fit, surface = group('helper-tights')) {
  const corners = [], keys = new Map()
  const corner = of => { const key = JSON.stringify(of); if (!keys.has(key)) { keys.set(key, corners.length); corners.push(of) } return keys.get(key) }
  const value = (f, of) => of.reduce((sum, [i, w]) => sum + w*f(i), 0)
  let polygons = surface.map(ids => ids.map(i => corner([[i, 1]])))
  for (const f of fields) polygons = polygons.flatMap(ids => {
    const out = []
    ids.forEach((a, k) => {
      const b = ids[(k + 1) % ids.length], u = value(f, corners[a]), v = value(f, corners[b])
      if (u >= 0) out.push(a)
      if (u >= 0 !== v >= 0) {
        const [p, q, x, y] = a < b ? [a, b, u, v] : [b, a, v, u], t = x/(x - y), sum = new Map()
        for (const [of, w] of [[corners[p], 1 - t], [corners[q], t]]) for (const [i, s] of of) sum.set(i, (sum.get(i) ?? 0) + s*w)
        out.push(corner([...sum]))
      }
    })
    return out.length < 3 ? [] : out.length > 4 ? [out.slice(0, 4), [out[0], ...out.slice(3)]] : [out]
  })
  part(name, polygons, v => {
    const of = corners[v]
    const distance = fit?.sewn && Math.min(...fields.map(f => value(f, of)))
    return { of, fit, gap: fit && (fit.sewn ? .004*ease(.0001, .018, distance) : value(fit.gap, of)) }
  })
}
const torso = i => limb(i) > .4 ? 1 : 0
tailor('shirt', [i => rest[i][1] - HEM + 9*torso(i), i => -aboveCollar(i) + 9*torso(i), i => SLEEVE - alongArm(i)],
  { passes: 60, gap: i => alongArm(i) > 0 ? .006 + .012*ease(0, .7, alongArm(i)) : .007 + .009*ease(HEM + .3, HEM, rest[i][1]) })
tailor('trousers', [i => WAIST - rest[i][1] - 99*torso(i), i => rest[i][1] - CUFF],
  { passes: 40, gap: i => .005 + .013*ease(hipLine - .1, .30, rest[i][1]) - .002*ease(.16, CUFF, rest[i][1]) })

// Shoes are lofted round each shape's own foot, so they need no vertices from the base.
const RINGS = 24, ROUND = 20, SOLE = .019
for (const name of ['shoes', 'soles']) {
  const first = vertices.length, index = []
  for (const side of [1, -1]) {
    const start = vertices.length, rows = name === 'shoes' ? ROUND : 8
    for (let r = 0; r < RINGS; r++) for (let a = 0; a < rows; a++) vertices.push({ part: name, shoe: [side, r, a] })
    for (let r = 0; r < RINGS - 1; r++) for (let a = 0; a < rows; a++) {
      const b = (a + 1) % rows, q = [r*rows + a, r*rows + b, (r + 1)*rows + b, (r + 1)*rows + a].map(n => start + n)
      for (const tri of quads(side > 0 ? q : q.reverse())) index.push(...tri)
    }
    for (const r of [0, RINGS - 1]) for (let a = 1; a < rows - 1; a++) {
      const tri = [0, a, a + 1].map(n => start + r*rows + n)
      index.push(...(r === 0) === (side > 0) ? tri.reverse() : tri)
    }
  }
  parts.push({ name, first, count: vertices.length - first, index })
}

// A scoop neck and two armholes leave wide straps over the shoulders.
const band = hipLine + .213, ankle = usualJoint('foot.L')[1]
const neck = i => hipLine + .391 + .20*ease(.015, .110, Math.abs(rest[i][0])) - rest[i][1]
const armhole = i => .147 - Math.abs(rest[i][0]) - .025*ease(.355, .465, rest[i][1] - hipLine)
  + .032*ease(.382, .340, rest[i][1] - hipLine) - .070*limb(i)
tailor('sportsTop', [i => rest[i][1] - band - torso(i), neck, armhole],
  { passes: 9, gap: () => .005 })
const armPatch = ids => !exposed(ids) && ids.some(i => alongArm(i) > .14)
const midriff = ids => ids.every(i => !torso(i) && rest[i][1] > hipLine && rest[i][1] < band + .042)
const chestPatch = ids => ids.every(i => rest[i][1] > hipLine) && !exposed(ids) && !armPatch(ids) && !midriff(ids)
part('shoulders', body.filter(ids => chestPatch(ids) && ids.some(i => neck(i) < .035 || armhole(i) < .030)), bareVertex)
part('arms', body.filter(armPatch), bareVertex)
// The waistband meets the midriff exactly. Only looser trousers need a
// continuation inside them when the figure sits.
const waist = i => WAIST - rest[i][1]
tailor('midriff', [i => -waist(i)], null, body.filter(midriff))
tailor('tuck', [waist], null, body.filter(midriff))

// One curved cut gives the briefs and thighs exactly the same rim vertices
// and weights. Rise at the outside hip but keep full coverage at the back.
// Only the smoothed garment is kept above this cut, never the underlying skin.
const below = ids => ids.some(i => rest[i][1] < ankle + .04)
const lower = body.filter(ids => !below(ids) && ids.every(i => !torso(i) && rest[i][1] < WAIST + .1))
const opening = i => rest[i][1] - hipLine + .103 -
  .096*ease(.024, .158, Math.abs(rest[i][0]))*(.18 + .82*ease(-.096, .026, rest[i][2]))
tailor('briefs', [opening, waist], { passes: 28, sewn: true }, lower)
tailor('legs', [i => -opening(i)], null, lower)
part('ankles', body.filter(ids => below(ids) && ids.every(i => rest[i][1] > ankle - .046)), bareVertex)
part('feet', body.filter(below), bareVertex)
// Fill only the gap between the existing patches. These two central quads in
// hm08 locate the nipples even as the ribcage changes shape.
const chest = part('chest', body.filter(chestPatch), bareVertex)
const nipples = [[1789, 1781], [8461, 8453]].map(([a, b]) =>
  body.find(ids => ids.includes(a) && ids.includes(b)).map(i => chest.get(i) - parts.at(-1).first))

const mixed = (points, of) => [0, 1, 2].map(k => of.reduce((sum, [i, w]) => sum + w*points[i][k], 0))
function normalsOf(points, index) {
  const out = points.map(() => [0, 0, 0])
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.slice(i, i + 3), n = cross(sub(points[b], points[a]), sub(points[c], points[a]))
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) out[v][k] += n[k]
  }
  return out.map(unit)
}
// Cloth: relax the layer so it spans hollows, never closer to the body than its gap.
function drape(layer, index, gap, passes) {
  const normal = normalsOf(layer, index), near = layer.map(() => new Set()), edges = new Map()
  for (let i = 0; i < index.length; i += 3) for (let c = 0; c < 3; c++) {
    const a = index[i + c], b = index[i + (c + 1) % 3], key = Math.min(a, b) + ' ' + Math.max(a, b)
    near[a].add(b); near[b].add(a); edges.set(key, (edges.get(key) ?? 0) + 1)
  }
  const rim = layer.map(() => new Set())
  for (const [key, n] of edges) if (n === 1) { const [a, b] = key.split(' ').map(Number); rim[a].add(b); rim[b].add(a) }
  let points = layer.map((p, i) => p.map((v, k) => v + gap[i]*normal[i][k]))
  for (let pass = 0; pass < passes; pass++) points = points.map((p, i) => {
    if (!gap[i]) return p // Sewn to skin.
    const list = [...rim[i].size ? rim[i] : near[i]], q = p.map((v, k) => .5*v + .5*list.reduce((s, n) => s + points[n][k], 0)/list.length)
    const d = dot(sub(q, layer[i]), normal[i])
    return d < gap[i] ? q.map((v, k) => v + (gap[i] - d)*normal[i][k]) : q
  })
  return points
}
const footBones = Object.fromEntries([[1, 'L'], [-1, 'R']].map(([side, s]) => [side, new Set([...joints.subtree('foot.' + s)])]))
const footIds = side => idsOf(base.faces.filter(f => f.group === 'body')).filter(i => boneShare(weights, footBones[side], i) > .5)
// Cross-sections of the foot, rounded out into a shoe. The bare sole is at y = 0.
function lastOf(points, side, marks) {
  const [,, ankle, toe] = marks.slice(side > 0 ? 4 : 8), ahead = unit([toe[0] - ankle[0], 0, toe[2] - ankle[2]]), out = [ahead[2], 0, -ahead[0]]
  const at = footIds(side).map(i => { const d = sub(points[i], ankle); return [dot(d, out)*side, points[i][1], dot(d, ahead)] })
  const heel = Math.min(...at.map(p => p[2])) - .007, tip = Math.max(...at.map(p => p[2])) + .012
  const ring = t => {
    const s = heel + (tip - heel)*t, reach = angle => {
      let most = -Infinity
      for (const [x, y, z] of at) if (y < .1 && Math.abs(z - clamp(s, heel + .02, tip - .024)) < .016) most = Math.max(most, x*Math.cos(angle) + (Math.min(y, .085) - .03)*Math.sin(angle))
      return most + .0055
    }
    const n = 72
    return { s, t, h: Array.from({ length: n }, (_, a) => reach(a*2*Math.PI/n)) }
  }
  const world = (x, y, s) => [ankle[0] + out[0]*side*x + ahead[0]*s, y, ankle[2] + out[2]*side*x + ahead[2]*s]
  // Rings crowd toward the heel and the toe, where the outline turns.
  const spread = r => { const t = r/(RINGS - 1); return t < .4 ? .3*(t/.4)**1.7 : 1 - .7*((1 - t)/.6)**1.8 }
  const rings = Array.from({ length: RINGS }, (_, r) => ring(spread(r)))
  for (let pass = 0; pass < 3; pass++) {
    const was = rings.map(r => r.h)
    rings.forEach((r, i) => { r.h = r.h.map((v, a) => (was[Math.max(0, i-1)][a] + 2*v + was[Math.min(RINGS-1, i+1)][a])/4) })
  }
  // The support in every direction gives a taut outline.
  const hull = (h, angle) => {
    const n = h.length, f = ((angle/(2*Math.PI) % 1) + 1) % 1*n, a = Math.floor(f), w = f - a, m = i => h[(i + n) % n]
    const r = m(a) + (m(a + 1) - m(a))*w, d = ((m(a + 1) - m(a - 1))*(1 - w) + (m(a + 2) - m(a))*w)/2/(2*Math.PI/n)
    return [r*Math.cos(angle) - d*Math.sin(angle), r*Math.sin(angle) + d*Math.cos(angle)]
  }
  return (name, r, a) => {
    const { s, t, h } = rings[r], [right, left] = [hull(h, -.25)[0], hull(h, Math.PI + .25)[0]], mid = (right + left)/2
    // Heel and toe close as an ellipse does.
    const u = Math.max(clamp((.12 - t)/.12, 0, 1)*.90, clamp((t - .68)/.32, 0, 1)*.993), close = Math.sqrt(1 - u*u)
    if (name === 'shoes') {
      const [x, y] = hull(h, a/ROUND*2*Math.PI), high = .03 + y, full = t > .5 ? .45 + .55*close : 1
      return world(mid + (x - mid)*close, Math.max(-.004, high < .012 ? high : .012 + (high - .012)*full), s)
    }
    // The sole: a rounded slab a little wider than the shoe.
    const half = (right - left)/2*close + .0035
    const [x, y] = [[1, .007], [1.01, -.003], [1.0, .004 - SOLE], [.95, -SOLE], [-.95, -SOLE], [-1.0, .004 - SOLE], [-1.01, -.003], [-1, .007]][a]
    return world(mid + x*half, y, s + (r === 0 ? -.003 : r === RINGS - 1 ? .003 : 0))
  }
}

for (const shape of shapes) {
  const out = vertices.map(v => v.of && mixed(shape.points, v.of))
  for (const { name, first, count, index } of parts) if (vertices[first].fit) {
    drape(out.slice(first, first + count), index.map(i => i - first), vertices.slice(first, first + count).map(v => v.gap), vertices[first].fit.passes).forEach((p, i) => {
      out[first + i] = p
    })
  }
  const last = { 1: lastOf(shape.points, 1, shape.marks), [-1]: lastOf(shape.points, -1, shape.marks) }
  vertices.forEach((v, i) => { if (v.shoe) out[i] = last[v.shoe[0]](v.part, v.shoe[1], v.shoe[2]) })
  // The shoes stand on the floor.
  for (const p of [...out, ...shape.marks]) p[1] += SOLE
  shape.out = out
}

// Which four bones carry a vertex, and how much of 255 each of them has.
const bone = Object.fromEntries(humanoid.map(([name], n) => [name, n])), carried = []
// Cloth moves with the skin under it, found in the pose of the base mesh, where nothing touches.
const bare = idsOf(base.faces.filter(f => f.group === 'body')).filter(i => weights.has(i))
const under = p => {
  const near = []
  for (const i of bare) {
    const d = (base.vertices[i][0] - p[0])**2 + (base.vertices[i][1] - p[1])**2 + (base.vertices[i][2] - p[2])**2
    if (near.length < 6 || d < near[5][1]) { near.push([i, d]); near.sort((a, b) => a[1] - b[1]); near.length = Math.min(6, near.length) }
  }
  return near.map(([i, d]) => [i, 1/(d + .01)])
}
for (const v of vertices) {
  const share = new Map(), give = (n, w) => share.set(n, (share.get(n) ?? 0) + w)
  if (v.shoe) {
    // A shoe creases across the ball of the foot, about seven tenths of the way to its tip.
    const toes = ease(.60, .82, v.shoe[1]/(RINGS - 1)), side = v.shoe[0] > 0 ? 'left' : 'right'
    give(bone[side + 'Foot'], 1 - toes); give(bone[side + 'Toes'], toes)
  } else for (const [i, w] of v.fit && !v.fit.sewn ? under(mixed(base.vertices, v.of)) : v.of) for (const [name, part] of weights.get(i) ?? [['root', 1]]) {
    // The hem hangs from the hips, so a thigh that lifts goes up behind it.
    const n = ownerOf(name)
    give(v.part === 'shirt' && /UpperLeg/.test(humanoid[n][0]) ? bone.hips : n, w*part)
  }
  const most = [...share].filter(([, w]) => w > .004).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), total = most.reduce((s, [, w]) => s + w, 0)
  while (most.length < 4) most.push([0, 0])
  const parts = most.map(([, w]) => Math.round(w/total*255))
  parts[0] += 255 - parts.reduce((s, w) => s + w, 0)
  carried.push(...most.map(([n], k) => parts[k] ? n : 0), ...parts)
}

// HUM3: counts and bones, then the triangles' corners, each as the step from that corner of the triangle before. Four bones
// and four weights in 1/255 for each vertex, a kind at a time. The twins that guess in src/body-pack.js needs. Then every shape's marks (the
// last ones are the joints) and vertices in 0.1 mm: x, y and z in turn, as what each differs from its guess. Shapes after
// the first are offsets from it, and may be guessed from one before them, in the header's `like`.
const STEP = 10000, all = shapes.map(s => [...s.marks, ...s.out].flat().map(v => Math.round(v*STEP)))
const index = parts.flatMap(p => p.index), marks = shapes[0].marks.length, count = marks + vertices.length
if (all.some(shape => shape.some(v => !Number.isFinite(v) || Math.abs(v) > 32767))) throw Error('Outside the expected range')
const own = all.map((shape, n) => Int16Array.from(shape, (v, i) => n ? v - all[0][i] : v))
const near = earlier(count, index.map(i => i + marks))

// Who lies where another lies, or opposite, give or take a step.
const twins = new Uint16Array(count), placed = new Map(), place = (x, y, z) => x + ' ' + y + ' ' + z, around = [0, -1, 1]
for (let i = 0; i < count; i++) {
  const [x, y, z] = all[0].slice(3*i, 3*i + 3), same = placed.get(place(x, y, z))
  if (same !== undefined) { twins[i] = 2*same + 2; continue }
  const other = around.flatMap(a => around.flatMap(b => around.map(c => placed.get(place(a - x, y + b, z + c))))).find(j => j !== undefined)
  if (other !== undefined) twins[i] = 2*other + 3
  placed.set(place(x, y, z), i)
}
const packed = (shape, like) => {
  const out = new Int32Array(3*count)
  for (let k = 0; k < 3; k++) for (let i = 0; i < count; i++) out[k*count + i] = shape[3*i + k] - guess(shape, like, i, k, twins, near)
  return planes(out)
}
// Each shape by itself or after the one that leaves the least.
const chosen = own.map((shape, n) => [-1, ...Array(n).keys()].map(like => {
  const bytes = packed(shape, own[like])
  return { like, bytes, size: deflateRawSync(bytes, { level: 9 }).length }
}).reduce((best, one) => one.size < best.size ? one : best))
const header = JSON.stringify({ marks, vertices: vertices.length, shapes: shapes.length, like: chosen.map(c => c.like), bones: humanoid.map(([name, parent]) => [name, parent && humanoid.findIndex(b => b[0] === parent)]),
  parts: parts.map(({ name, first, count, index }) => ({ name, first, count, triangles: index.length/3, nipples: name === 'chest' ? nipples : undefined })) })
const pad = text => text + ' '.repeat((4 - text.length % 4) % 4)
const steps = (list, by) => list.map((v, i) => v - (i < by ? 0 : list[i - by]))
const bytes = Buffer.concat([Buffer.from('HUM3'), Buffer.from(Uint32Array.of(pad(header).length).buffer), Buffer.from(pad(header)),
  planes(steps(index, 3)), Uint8Array.from(carried, (_, i) => carried[i % vertices.length*8 + Math.floor(i/vertices.length)]),
  planes(steps([...twins], 1)), ...chosen.map(c => c.bytes)])
const zipped = gzipSync(bytes, { level: 9 })
// The byte that names the operating system differs between machines.
zipped[9] = 255
const text = `// Generated by tools/human-data.js. Do not edit.
// Derived from MakeHuman's base mesh hm08, targets and rig, ${COMMIT}, CC0 1.0.
export const humanData = '${zipped.toString('base64')}'
`
const file = new URL('../src/human-data.js', import.meta.url)
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== text) throw Error('src/human-data.js is not what this tool builds')
} else writeFileSync(file, text)
console.log(vertices.length, 'vertices', index.length/3, 'triangles', zipped.length, 'bytes', parts.map(p => p.name + ' ' + p.index.length/3).join(', '))
