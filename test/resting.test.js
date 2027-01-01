import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { human } from '../src/people.js'
import { crossings } from '../ci/crossings.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const quick = { detail: 'low', hair: 'none', skeleton: 'humanoid', stand: 'seat' }, bar = { seat: .76, surface: 1.04 }
const v = (...at) => new T.Vector3(...at)

/** Every drawn corner of a figure as posed, with its mesh and the bone that carries most of it, and its triangles. */
function seen(root) {
  root.updateMatrixWorld(true)
  const parts = {}
  root.traverse(mesh => {
    if (!mesh.isMesh) return
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes, index = mesh.geometry.index?.array ?? [...Array(position.count).keys()]
    const at = Array.from({ length: position.count }, (_, i) => mesh.getVertexPosition(i, v()).applyMatrix4(mesh.matrixWorld))
    const bone = at.map((_, i) => mesh.isSkinnedMesh ? mesh.skeleton.bones[[0, 1, 2, 3].reduce((most, k) => skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most) ? k : most, 0)] && mesh.skeleton.bones[skinIndex.getComponent(i, [0, 1, 2, 3].reduce((most, k) => skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most) ? k : most, 0))].name : mesh.name)
    parts[mesh.name] = { at, bone, faces: Array.from({ length: index.length/3 }, (_, f) => [0, 1, 2].map(k => index[3*f+k])) }
  })
  return parts
}
const all = parts => Object.entries(parts).filter(([name]) => !['Seat', 'Surface'].includes(name)).flatMap(([, { at, bone }]) => at.map((p, i) => [p, bone[i]]))
/** Points all over the triangles whose corners pass keep, no further than step apart. */
const spread = ({ at, bone, faces }, keep, step = .004) => faces.filter(f => f.every(i => keep(bone[i], at[i]))).flatMap(f => {
  const [a, b, c] = f.map(i => at[i]), n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))/step)), out = []
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) out.push(a.clone().addScaledVector(b.clone().sub(a), i/n).addScaledVector(c.clone().sub(a), j/n))
  return out
})

/** The hand lies flat on the board, and nothing else is where the board is. */
function rests(parts, side, { surface = .75, surfaceEdge = .26 }, name) {
  const { at, bone } = parts.Skin, low = part => Math.min(...at.filter((_, i) => bone[i].startsWith(side + part)).map(p => p.y)) - surface
  for (const part of ['Hand', 'IndexDistal', 'MiddleDistal', 'RingDistal', 'LittleDistal']) assert.ok(low(part) > -.0005 && low(part) < .005, `${name}: ${side}${part} is ${low(part)} from the surface`)
  // A claw stands on its fingertips. A flat hand has every joint near the surface.
  for (const part of ['IndexProximal', 'MiddleProximal', 'RingProximal', 'LittleProximal', 'ThumbDistal']) assert.ok(low(part) < .02, `${name}: ${side}${part} stands ${low(part)} up`)
  const wrist = at.filter((_, i) => bone[i] === side + 'Hand').reduce((least, p) => Math.min(least, p.z), Infinity)
  assert.ok(wrist > surfaceEdge - .03, `${name}: the palm lies past the edge at ${wrist}`)
  for (const [p, on] of all(parts)) assert.ok(!(Math.abs(p.x) < .4999 && p.z > surfaceEdge + .0005 && p.y < surface - .0005 && p.y > surface - .0395), `${name}: ${on} is in the board at ${p.toArray()}`)
}

test('a free hand rests flat on a surface, also at the limits', () => {
  for (const [side, options] of [
    ['left', {}], ['right', { surface: .72 }], ['left', { surface: .65, seat: .38, height: 1.45, figure: 0 }], ['right', { surface: .92, weight: 1 }], ['left', { surface: 1.2, seat: .8 }],
    ['left', { ...bar, figure: 0, bottom: 'dress', hold: 'right' }], ['right', { ...bar, height: 1.9 }], ['left', { height: 2.1, weight: 1, muscle: 1, surface: .85, hold: 'right-mug' }],
    ['left', { height: 1.45, figure: 0, weight: 1, muscle: -1, bottom: 'skirt' }], ['right', { height: 2.1, weight: -1, muscle: -1, surface: .9, surfaceEdge: .5 }], ['left', { detail: 'high' }]]) {
    const name = JSON.stringify(options), { root } = human({ ...quick, ...options, rest: side }), parts = seen(root)
    rests(parts, side, options, name)
    const board = new T.Box3().setFromObject(root.getObjectByName('Surface'))
    assert.ok(Math.abs(board.max.y - (options.surface ?? .75)) < 1e-6 && Math.abs(board.min.z - (options.surfaceEdge ?? .26)) < 1e-6, name)
    // The other hand is on the thigh, beside the seat, or round what it holds, but never left in the air over the board.
    const other = side === 'left' ? 'right' : 'left', { at, bone } = parts.Skin
    if (!options.hold) assert.ok(at.every((p, i) => !bone[i].startsWith(other + 'Hand') || p.y < (options.surface ?? .75) + .05), name)
  }
  for (const side of ['left', 'right']) rests(seen(human({ ...quick, ...bar, rest: 'both' }).root), side, bar, 'both')
})

/** How deep the points lie in a closed leg, from how much of their surroundings it fills. */
function depth(points, { at, faces }) {
  const [a, b, c, to] = [v(), v(), v(), v()], face = new T.Triangle(), box = new T.Box3().setFromPoints(at)
  let most = 0, least = Infinity
  for (const q of points) {
    if (box.distanceToPoint(q) > .03) continue
    let sum = 0, near = Infinity
    for (const f of faces) {
      a.subVectors(at[f[0]], q); b.subVectors(at[f[1]], q); c.subVectors(at[f[2]], q)
      const [x, y, z] = [a.length(), b.length(), c.length()]
      sum += 2*Math.atan2(a.dot(to.crossVectors(b, c)), x*y*z + a.dot(b)*z + b.dot(c)*x + c.dot(a)*y)
      if (Math.min(x, y, z) < near + .06) near = Math.min(near, face.set(at[f[0]], at[f[1]], at[f[2]]).closestPointToPoint(q, to).distanceTo(q))
    }
    if (sum > 2*Math.PI) most = Math.max(most, near)
    else least = Math.min(least, near)
  }
  return { most, least }
}
const leg = (part, side) => { const own = RegExp(`^${side}(Upper|Lower)Leg`); return { at: part.at, faces: part.faces.filter(f => f.every(i => own.test(part.bone[i]))) } }

test('crossed legs rest on each other and do not go through', () => {
  for (const [n, [options, most]] of [[{ detail: 'high' }, .006], [{ detail: 'high', figure: 0, bottom: 'skirt' }, .006], [{ height: 2.1, weight: 1, muscle: 1 }, .018], [{ height: 1.45, figure: 0, weight: 1, muscle: -1, detail: 'high' }, .01], [{ height: 1.45, figure: 0, weight: -1, bottom: 'dress' }, .018], [{ ...bar, feet: 'ring', ringHeight: .3 }, .018]].entries()) {
    const side = n%2 ? 'right' : 'left'
    const name = side + ' ' + JSON.stringify(options), { root } = human({ ...quick, ...options, legs: side + '-knee' }), parts = seen(root), part = parts.Trousers ?? parts.Legs, other = side === 'left' ? 'right' : 'left', s = side === 'left' ? 1 : -1
    const place = bone => root.getObjectByName(bone).getWorldPosition(v()), knee = place(side + 'LowerLeg'), under = place(other + 'LowerLeg'), hip = place(side + 'UpperLeg')
    assert.ok(knee.y > under.y + .04, name + ': the thigh lies on the other')
    assert.ok(s*(place(side + 'Foot').x - under.x) < -.05, name + ': the foot hangs past the other knee')
    // From a third of the way to the knee and down. Above that both thighs meet in the groin.
    const along = (p, side) => { const from = place(side + 'UpperLeg'), long = place(side + 'LowerLeg').sub(from); return p.clone().sub(from).dot(long)/long.lengthSq() }
    const upper = leg(part, side), ids = [...new Set(upper.faces.flat())].filter(i => along(part.at[i], other) > .35 && (along(part.at[i], side) > .35 || part.bone[i].endsWith('LowerLeg'))), found = depth(ids.map(i => part.at[i]), leg(part, other))
    assert.ok(found.most < most, `${name}: ${found.most} into the other leg`)
    assert.ok(found.least < .004, `${name}: ${found.least} above the other leg`)
    assert.ok(hip.y > (options.seat ?? .45) && knee.y < hip.y + .35, name)
  }
})

test('crossed ankles keep both feet by the floor and apart', () => {
  for (const [n, options] of [{}, { figure: 0, bottom: 'skirt' }, { height: 2.1, weight: 1, muscle: -1, figure: 0 }, { height: 1.45, weight: -1, muscle: 1, bottom: 'dress' }].entries()) {
    const side = n%2 ? 'right' : 'left'
    const name = side + ' ' + JSON.stringify(options), { root } = human({ ...quick, ...options, legs: side + '-ankle' }), parts = seen(root), s = side === 'left' ? 1 : -1, other = side === 'left' ? 'right' : 'left'
    const place = bone => root.getObjectByName(bone).getWorldPosition(v())
    assert.ok(s*(place(side + 'Foot').x - place(other + 'Foot').x) < -.05, name + ': the ankles cross')
    assert.ok(place(side + 'Foot').z > place(other + 'Foot').z + .04, name + ': in front')
    const part = parts.Trousers ?? parts.Legs, upper = leg(part, side), found = depth([...new Set(upper.faces.flat())].filter(i => part.at[i].y < place(side + 'LowerLeg').y).map(i => part.at[i]), leg(part, other))
    assert.ok(found.most < .012, `${name}: ${found.most} into the other shin`)
    const soles = on => Math.min(...all(parts).filter(([, bone]) => bone.startsWith(on + 'Foot') || bone.startsWith(on + 'Toes')).map(([p]) => p.y))
    for (const on of ['left', 'right']) assert.ok(soles(on) > -.002, name + ': the floor')
  }
})

test('the cloth lies over crossed thighs and leaves none of them bare', () => {
  for (const [side, options] of [['left', { bottom: 'skirt' }], ['right', { bottom: 'dress', height: 2.1, weight: 1 }], ['left', { bottom: 'dress', height: 1.45, weight: -1 }]]) {
    const { root } = human({ ...quick, figure: 0, ...options, legs: side + '-knee' }), parts = seen(root), up = v(0, 1, 0), hit = v(), ray = new T.Ray()
    const from = root.getObjectByName(side + 'UpperLeg').getWorldPosition(v()), to = root.getObjectByName(side + 'LowerLeg').getWorldPosition(v()), long = to.clone().sub(from)
    let bare = 0, count = 0
    const points = spread(parts.Legs, bone => bone === side + 'UpperLeg', .03).filter(p => { const t = p.clone().sub(from).dot(long)/long.lengthSq(); return t > .2 && t < .45 })
    const top = points.filter(p => !points.some(q => Math.hypot(p.x - q.x, p.z - q.z) < .03 && q.y > p.y + .01))
    for (const p of top) {
      count++
      ray.set(p.clone().addScaledVector(up, -.004), up)
      if (![parts.Skirt, parts.Shirt].some(cloth => cloth.faces.some(f => ray.intersectTriangle(...f.map(i => cloth.at[i]), false, hit)))) bare++
    }
    assert.ok(count > 20 && bare <= .02*count, `${side} ${JSON.stringify(options)}: ${bare} of ${count} bare`)
  }
})

test('both feet stand on the ring of a stool', () => {
  for (const options of [{ ...bar, ringHeight: .3 }, { ...bar, ringHeight: .3, figure: 0, bottom: 'skirt' }, { seat: .8, ringHeight: .35, height: 2.1, weight: 1 }, {}, { ringHeight: .15, ringRadius: .25, height: 1.45, figure: 0, weight: 1 }]) {
    const name = JSON.stringify(options), { root } = human({ ...quick, ...options, feet: 'ring' }), parts = seen(root), { seat = .45, ringHeight: ring = .05, ringRadius = .145 } = options
    for (const side of ['left', 'right']) {
      const sole = ['Shoes', 'Soles'].flatMap(mesh => spread(parts[mesh], bone => /Foot|Toes/.test(bone) && bone.startsWith(side), .003))
      const gap = Math.min(...sole.map(p => Math.hypot(Math.hypot(p.x, p.z - .02) - ringRadius, p.y - ring) - .009))
      assert.ok(gap > -.0015 && gap < .003, `${name}: ${side} is ${gap} from the ring`)
      assert.ok(sole.every(p => p.y > 0), name + ': the floor')
    }
    // The pad is 8 cm thick, and only the lap may press into it.
    const lower = ['left', 'right'].flatMap(side => [parts.Trousers ?? parts.Legs, parts.Shoes].flatMap(part => spread(part, bone => RegExp(`^${side}(LowerLeg|Foot|Toes)`).test(bone), .01)))
    for (const p of lower) assert.ok(Math.hypot(p.x, p.z - .02) > .178 || p.y > seat - .013 || p.y < seat - .078, `${name}: ${p.toArray()} in the pad`)
    assert.ok(Math.abs(new T.Box3().setFromObject(root.getObjectByName('Seat')).max.y - seat) < 1e-6)
  }
})

test('the hands and arms keep out of the body and of each other over crossed knees', () => {
  for (const options of [{}, { figure: 0, bottom: 'dress' }, { height: 2.1, weight: 1, muscle: 1 }]) {
    const parts = seen(human({ ...quick, ...options, legs: 'left-knee' }).root), { Skin, Shirt } = parts
    const torso = { at: Shirt.at, faces: Shirt.faces.filter(f => f.every(i => /^(hips|spine|chest|upperChest)$/.test(Shirt.bone[i]))) }
    for (const side of ['left', 'right']) {
      const own = Skin.at.filter((_, i) => RegExp(`^${side}(Hand|Thumb|Index|Middle|Ring|Little)`).test(Skin.bone[i]))
      assert.ok(depth(own, torso).most < .002, `${JSON.stringify(options)}: ${side} hand in the shirt`)
      const lap = parts.Trousers ?? parts.Legs, near = Math.min(...own.map(p => Math.min(...[lap, parts.Skirt].filter(Boolean).flatMap(({ at }) => at.map(q => q.distanceTo(p))))))
      assert.ok(near < .04, `${JSON.stringify(options)}: ${side} hand is ${near} from the lap`)
    }
  }
})

test('the lower edge of a shirt or a jacket hangs level beside a crossed thigh', () => {
  for (const [n, options] of [
    {}, { detail: 'high' }, { height: 2.1, weight: 1, top: 'button-up', detail: 'high' }, { figure: 0, weight: -1, top: 'button-up' }, { top: 'roll-neck', weight: 1 },
    { jacket: 'blazer', top: 'button-up', detail: 'high' }, { jacket: 'zip', top: 'roll-neck' }, { jacket: 'zip', figure: 0, weight: 1, detail: 'high' }, { jacket: 'blazer', figure: 0, bottom: 'skirt' }].entries()) {
    const side = n%2 ? 'right' : 'left', name = side + JSON.stringify(options), { root } = human({ ...quick, ...options, legs: side + '-knee' }), parts = seen(root), size = (options.height ?? 1.75)/1.75, s = side === 'left' ? 1 : -1
    const cloth = options.jacket ? 'Jacket' : 'Shirt', { array: rest } = root.getObjectByName(cloth).geometry.attributes.position, { at, bone, faces } = parts[cloth]
    const low = faces.flat().reduce((least, i) => Math.min(least, rest[3*i+1]), Infinity), edge = [...new Set(faces.flat())].filter(i => rest[3*i+1] < low + .05*size && s*rest[3*i] > .08*size && !/Arm|Hand/.test(bone[i]))
    // Cloth that follows the thigh rides up with it at the front. Then it ends inside the thigh and shows a torn edge.
    const rise = edge.map(i => at[i].y - rest[3*i+1]), most = Math.max(...rise) - Math.min(...rise)
    assert.ok(edge.length > 5 && most < .075*size, `${name}: ${most} of ${edge.length}`)
  }
})

test('a jacket or a long sleeve keeps out of the surface, the trunk and the hands in every resting pose', () => {
  const sleeve = /^(left|right)(LowerArm|Hand)$/, trunk = /^(hips|spine|chest|upperChest)$/
  const through = (parts, some, others) => { const [a, b] = [some, others].map(([names, on]) => names.flatMap(name => parts[name]?.faces.filter(f => f.every(i => on.test(parts[name].bone[i]))).map(f => { const t = f.map(i => parts[name].at[i]); return [t, new T.Box3().setFromPoints(t)] }) ?? [])); return crossings(a, b) }
  const worn = ['Jacket', 'Shirt', 'Sleeves', 'Tailoring']
  for (const clothes of [{ jacket: 'blazer', top: 'button-up' }, { jacket: 'zip', top: 'roll-neck' }, { top: 'roll-neck' }]) for (const pose of [
    { rest: 'both' }, { rest: 'right', feet: 'ring', ringHeight: .3, ...bar }, { rest: 'right', feet: 'ring', ringHeight: .3, ...bar, height: 1.9, weight: 1 }, { legs: 'right-ankle', rest: 'left' }, { legs: 'left-knee' }]) {
    const name = JSON.stringify({ ...clothes, ...pose }), { root } = human({ ...quick, ...clothes, ...pose }), parts = seen(root)
    for (const side of ['left', 'right']) if (pose.rest === side || pose.rest === 'both') rests(parts, side, pose, name)
    if (pose.rest) assert.equal(through(parts, [worn, /./], [['Surface'], /./]), 0, name + ' surface')
    assert.ok(through(parts, [[...worn, 'Skin'], sleeve], [['Jacket', 'Shirt'], trunk]) < 4, `${name} trunk ${through(parts, [[...worn, 'Skin'], sleeve], [['Jacket', 'Shirt'], trunk])}`)
    assert.ok(through(parts, [['Skin'], /Hand$/], [worn, sleeve]) < 4, `${name} cuff ${through(parts, [['Skin'], /Hand$/], [worn, sleeve])}`)
    // The hand goes on from the forearm.
    const place = bone => root.getObjectByName(bone).getWorldPosition(v())
    if (pose.legs !== 'left-knee') for (const side of ['left', 'right']) {
      const bend = place(side + 'Hand').sub(place(side + 'LowerArm')).angleTo(place(side + 'MiddleProximal').sub(place(side + 'Hand')))
      assert.ok(bend < .7, `${name} ${side} wrist ${bend}`)
    }
  }
})

test('a pose that does not fit is refused and never clamped', () => {
  const low = { ...quick, skeleton: 'none' }
  for (const [options, message] of [
    [{ rest: 'left', hold: 'left' }, /left hand holds something/], [{ rest: 'both', hold: 'right-mug' }, /right hand holds something/],
    [{ legs: 'left-ankle', feet: 'ring' }, /ankles need the floor/], [{ rest: 'left', surface: 1.2 }, /too high|does not clear/], [{ rest: 'left', surface: .65, height: 1.9 }, /cuts the legs/],
    [{ rest: 'right', surfaceEdge: .5 }, /right hand does not reach a surface at 0.75 m with its edge 0.5 m ahead/], [{ rest: 'left', surfaceEdge: .15, height: 2.1, surface: .9, weight: 1 }, /edge of the surface/],
    [{ feet: 'ring', ringHeight: .05, seat: .8 }, /do not reach a ring at 0.05 m/], [{ feet: 'ring', ringHeight: .45 }, /does not fit under a seat/], [{ feet: 'ring', ringHeight: .15 }, /calves meet the seat at 0.45 m with the feet on a ring at 0.15 m/], [{ feet: 'ring', ringHeight: .3, seat: .76, height: 1.45, figure: 0 }, /do not reach a ring/],
    [{ legs: 'left-knee', rest: 'left' }, /cuts the legs.*cross the ankles instead/],
    [{ surface: .5 }, /surface/], [{ surface: 1.3 }, /surface/], [{ ringHeight: .6 }, /ringHeight/], [{ ringRadius: 0 }, /ringRadius/], [{ surfaceEdge: 1 }, /surfaceEdge/], [{ rest: 'none such' }, /rest/], [{ legs: 'crossed' }, /legs/], [{ legs: 'toString' }, /legs/], [{ feet: 'bar' }, /feet/]])
    assert.throws(() => human({ ...low, ...options }), error => error instanceof RangeError && message.test(error.message) || assert.fail(`${JSON.stringify(options)}: ${error.message}`))
})

test('only a seated figure takes a resting pose, and the props stay apart from it', async () => {
  const standing = human({ detail: 'low', rest: 'left', legs: 'left-knee', feet: 'ring' }).root, plain = human({ detail: 'low' }).root
  assert.ok(!standing.getObjectByName('Surface') && !standing.getObjectByName('Seat'))
  assert.deepEqual(standing.getObjectByName('Trousers').geometry.attributes.position.array, plain.getObjectByName('Trousers').geometry.attributes.position.array)
  const options = { ...quick, ...bar, meshes: 'merged', figure: 0, bottom: 'dress', rest: 'left', hold: 'right', legs: 'right-ankle', seat: .45, surface: .75 }, { root } = human(options)
  assert.deepEqual(root.children.filter(m => m.isMesh).map(m => m.name).sort(), ['Figure', 'Seat', 'Surface'])
  const own = seen(root)
  installCanvas()
  const saved = await new GLTFExporter().parseAsync(root, { binary: true }), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(saved, '')
  const loaded = seen(scene)
  for (const mesh of ['Figure', 'Seat', 'Surface']) {
    assert.equal(loaded[mesh].at.length, own[mesh].at.length)
    loaded[mesh].at.forEach((p, i) => assert.ok(p.distanceTo(own[mesh].at[i]) < 1e-4, mesh))
  }
  rests({ ...loaded, Skin: loaded.Figure }, 'left', { surface: .75 }, 'from the file')
})
