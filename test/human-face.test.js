import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Ray, Triangle, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { installCanvas } from '../tools/node-canvas.js'
import { pixelRows } from '../ci/pixels.js'
import { child, gazeRange, human, humanActions, humanFace } from '../src/people.js'
import { animations } from '../site/playback.js'

const live = { skeleton: 'humanoid', expressions: 'live' }, names = ['smile', 'speech', 'blink', 'pucker', 'browLift'], rest = Object.fromEntries(names.map(name => [name, 0]))
const near = (a, b, delta, what = '') => assert.ok(Math.abs(a - b) < delta, `${what} ${a} expected near ${b}`)
const positions = mesh => mesh.geometry.attributes.position
const morph = (mesh, name, key = 'position') => mesh.geometry.morphAttributes[key]?.[mesh.morphTargetDictionary[name]]?.array
/** Every vertex as it is drawn, with the live expressions and the bones. */
function drawn(mesh) {
  let top = mesh
  while (top.parent) top = top.parent
  top.updateMatrixWorld(true)
  return Array.from({ length: positions(mesh).count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
}
const furthest = (a, b) => a.reduce((most, p, i) => Math.max(most, p.distanceTo(b[i])), 0)
const people = [
  {},
  { figure: 0, age: 80, weight: 1, eyeSize: 1, headWidth: 1, jaw: -1, shirt: 'none', trousers: 'none', beard: 'goatee' },
  { figure: .4, height: 2, eyeSize: -1, headLength: 1, beard: 'full', detail: 'low' },
  { eyeDetail: 'low', beard: 'moustache', stand: 'step' },
  { figure: 0, eyeOpening: 1, noseBridge: 1, noseTip: -1, beard: 'moustache' },
  { eyeOpening: -1, noseBridge: -1, noseTip: 1, age: 60, beard: 'full' }
]

test('a live face is chosen, needs the rig and refuses what it does not know', () => {
  for (const options of [{}, { skeleton: 'humanoid' }, { expressions: 'live', smile: 1 }]) {
    const { root } = human(options)
    assert.equal(humanFace(root), null)
    root.traverse(node => assert.ok(!Object.keys(node.geometry?.morphAttributes ?? {}).length && !/^(left|right)Eye/.test(node.name)))
  }
  assert.equal(human({ skeleton: 'humanoid' }).root.getObjectByName('Skin').skeleton.bones.length, 52)
  assert.throws(() => human({ expressions: 'yes' }), RangeError)
  const face = humanFace(human(live).root)
  for (const values of [{ frown: 1 }, { smile: 1.1 }, { blink: -.1 }, { speech: NaN }, { browLift: -.5 }, { browLift: 1.1 }]) assert.throws(() => face.set(values), RangeError)
  for (const gaze of [[gazeRange.side + .01, 0], [0, gazeRange.up + .01], [0, -gazeRange.down - .01], [NaN, 0], [.8*gazeRange.side, .8*gazeRange.up], [-.8*gazeRange.side, -.8*gazeRange.down]]) assert.throws(() => face.look(...gaze), RangeError)
  // A refused call changes nothing.
  assert.throws(() => face.set({ smile: .5, blink: 2 }), RangeError)
  assert.deepEqual(face.get(), rest)
})

test('smiling eyes keep unit normals before export, even during a blink', () => {
  for (const options of [{ smile: .5 }, { smile: .5, blink: .4 }, { smile: 1, blink: 1 }]) {
    const { root } = human(options), direction = new Vector3()
    for (const name of ['Eyes', 'Lashes']) {
      const normal = root.getObjectByName(name).geometry.attributes.normal, what = name + ' ' + JSON.stringify(options)
      for (let i = 0; i < normal.count; i++) near(direction.fromBufferAttribute(normal, i).length(), 1, 1e-5, what)
    }
  }
})

test('every expression, alone or together, is the figure built with it, and at 0 the figure at rest', () => {
  const mixes = [{}, ...names.map(name => ({ [name]: 1 })), { browLift: -.4 }, { smile: 1, speech: 1, blink: 1, pucker: 1, browLift: 1 }, { smile: .5, speech: .3, pucker: .8, browLift: -.3 }]
  for (const options of people) {
    const { root } = human({ ...options, ...live }), face = humanFace(root), fine = !options.detail && !options.eyeDetail
    for (const mix of mixes) {
      const built = human({ ...options, skeleton: 'humanoid', ...mix }).root, what = JSON.stringify([options, mix])
      face.set({ ...rest, ...mix })
      for (const name of ['Skin', 'Mouth', ...fine ? ['Eyes', 'Lashes'] : [], ...Object.keys(mix).length ? [] : ['Bristles']]) {
        const mine = root.getObjectByName(name), other = built.getObjectByName(name)
        assert.deepEqual(mine.geometry.index.array, other.geometry.index.array, what)
        assert.ok(furthest(drawn(mine), drawn(other)) < 5e-6, what + ' ' + name)
        const [only, ...more] = Object.keys(mix)
        if (!only || more.length || mix[only] !== 1) continue
        const turned = morph(mine, only, 'normal'), at = mine.geometry.attributes.normal.array
        assert.ok(other.geometry.attributes.normal.array.every((n, i) => Math.abs(at[i] + (turned?.[i] ?? 0) - n) < 1e-5), what + ' normals of ' + name)
      }
    }
  }
})

test('beard and brows move with the skin under them, and nothing opens at the neck', () => {
  for (const options of people) {
    const { root } = human({ ...options, ...live }), skin = root.getObjectByName('Skin'), hairs = root.getObjectByName('Bristles')
    const strand = options.detail ? 3 : 5, at = positions(skin).array, hair = positions(hairs).array, what = JSON.stringify(options)
    // Skin that meets the bare shoulders and arms, or lies under a collar, stays where it is. Heights are enough
    // for these people. A long or old chin hangs lower than the collar at the nape, far in front of it: see below.
    const collar = root.getObjectByName('Shoulders') ?? root.getObjectByName('Shirt'), top = Math.max(...drawn(collar).map(p => p.y))
    let still = 0
    for (let i = 0; i < at.length; i += 3) if (at[i + 1] < top) {
      still++
      for (const name of names) assert.ok(morph(skin, name).subarray(i, i + 3).every(v => v === 0), what + ' neck ' + name)
    }
    assert.ok(still > 100)
    // How the skin under a root moves, read inside the triangle it grows from. Few triangles are near enough to look at closely.
    const faces = Array.from({ length: skin.geometry.index.count/3 }, (_, t) => {
      const ids = [0, 1, 2].map(k => skin.geometry.index.getX(3*t + k)), face = new Triangle(...ids.map(i => new Vector3().fromArray(at, 3*i)))
      return { ids, face, box: new Box3().setFromPoints([face.a, face.b, face.c]) }
    }).filter(({ face }) => face.getArea() > 0), spot3 = new Vector3()
    const under = (root, moves) => {
      let least = Infinity, best
      for (const one of faces) {
        if (one.box.distanceToPoint(root)**2 >= least) continue
        const d = one.face.closestPointToPoint(root, spot3).distanceToSquared(root)
        if (d < least) { least = d; best = { ...one, spot: spot3.clone() } }
      }
      return best.face.getInterpolation(best.spot, ...best.ids.map(i => new Vector3().fromArray(moves, 3*i)), new Vector3())
    }
    let moved = 0
    for (const name of names) if (name in hairs.morphTargetDictionary) for (let s = 0; s < hair.length/3; s += 7*strand) {
      const by = new Vector3().fromArray(morph(hairs, name), 3*s)
      moved = Math.max(moved, by.length())
      near(by.distanceTo(under(new Vector3().fromArray(hair, 3*s), morph(skin, name))), 0, .002, what + ' ' + name)
    }
    if (options.beard) assert.ok(moved > .003, what + ' beard moves ' + moved)
  }
})

test('the brows rise and sink with the forehead, and the lids still close', () => {
  for (const [make, options] of [[human, {}], [human, { figure: 0, age: 80, eyeOpening: 1, browHeight: 1 }], [human, { detail: 'low', headLength: 1 }], [child, { age: 5 }], [child, { age: 12, detail: 'low' }]]) {
    const { root } = make({ ...options, ...live }), face = humanFace(root), what = make.name + JSON.stringify(options), eyes = root.getObjectByName('leftEye').getWorldPosition(new Vector3())
    const high = () => { const at = drawn(root.getObjectByName('Bristles')).map(p => 1000*(p.y - eyes.y)); return at.reduce((a, b) => a + b)/at.length }
    const lids = () => drawn(root.getObjectByName('Skin')).filter(p => Math.abs(p.x - eyes.x) < .012 && Math.abs(p.y - eyes.y) < .004 && p.z > eyes.z)
    const still = high(), shut = mix => { face.set({ ...rest, ...mix, blink: 1 }); return lids() }, closed = shut({})
    face.set({ browLift: 1, blink: 0 })
    const up = high() - still
    face.set({ browLift: -.4 })
    const down = high() - still
    // Size follows the head, which is smaller on a child.
    assert.ok(up > 3 && up < 7.5, what + ' up ' + up)
    near(down, -.4*up, 1e-3, what)
    for (const browLift of [1, -.4]) {
      const now = shut({ browLift })
      assert.ok(closed.length > 10 || options.detail, what)
      assert.ok(furthest(closed, now) < 1e-4, what + ' lids ' + furthest(closed, now))
    }
    face.set(rest)
    near(high(), still, 1e-9, what)
  }
})

test('a file from before the brows could move works as it did', () => {
  const { root } = human({ ...live, detail: 'low' })
  root.traverse(node => { if (node.morphTargetDictionary) delete node.morphTargetDictionary.browLift })
  const face = humanFace(root)
  face.set({ smile: .5, browLift: 1 })
  assert.deepEqual(face.get(), { smile: .5, speech: 0, blink: 0, pucker: 0 })
})

/** Every triangle of a mesh as it is drawn, with its box, or only those with a vertex in the set. */
function triangles(mesh, only) {
  const at = drawn(mesh), { array } = mesh.geometry.index, list = []
  for (let t = 0; t < array.length; t += 3) {
    const ids = [...array.subarray(t, t + 3)]
    if (only && !ids.some(i => only.has(i))) continue
    const corners = ids.map(i => at[i])
    list.push([corners, new Box3().setFromPoints(corners)])
  }
  return list
}
/** How many of the first triangles pass through the others. */
function crossings(some, others) {
  const ray = new Ray(), at = new Vector3(), reach = some.reduce((all, [, box]) => all.union(box), new Box3())
  const near = others.filter(([, box]) => box.intersectsBox(reach))
  const through = (edges, [a, b, c]) => edges.some((from, k) => {
    const to = edges[(k + 1) % 3]
    ray.origin.copy(from); ray.direction.subVectors(to, from).normalize()
    return ray.intersectTriangle(a, b, c, false, at) && at.distanceTo(from) < to.distanceTo(from)
  })
  return some.filter(([t, box]) => near.some(([c, room]) => room.intersectsBox(box) && (through(t, c) || through(c, t)))).length
}

test('an old chin that speaks never reaches the shirt or its collar', () => {
  const old = [{ age: 85 }, { age: 90, weight: 1, headLength: 1, jaw: 1 }, { age: 90, figure: 0, weight: -1, muscle: -1, headLength: 1 }]
  for (const [n, shape] of old.entries()) for (const [k, top] of ['t-shirt', 'polo', 'button-up'].entries()) {
    const options = { ...shape, top, detail: (n + k) % 2 ? 'low' : 'high' }, what = JSON.stringify(options)
    const { root } = human({ ...options, ...live }), face = humanFace(root), skin = root.getObjectByName('Skin')
    const cloth = ['Shirt', 'Tailoring'].map(name => root.getObjectByName(name)).filter(Boolean), worn = cloth.flatMap(mesh => triangles(mesh))
    assert.equal(cloth.length, top === 't-shirt' ? 1 : 2)
    const stirred = new Set()
    for (const name of ['smile', 'speech', 'pucker']) morph(skin, name).forEach((v, i) => { if (v) stirred.add(i/3 | 0) })
    for (const mix of [{}, { speech: 1 }, { speech: 1, smile: 1, pucker: 1 }]) {
      face.set({ ...rest, ...mix })
      assert.equal(crossings(triangles(skin, stirred), worn), 0, what + ' ' + JSON.stringify(mix))
    }
    // The measure does see a collar that is 10 cm too high.
    const raise = new Vector3(0, .1, 0)
    if (top === 'polo') assert.ok(crossings(triangles(skin, stirred), worn.map(([t, box]) => [t.map(p => p.clone().add(raise)), box.clone().translate(raise)])) > 0, what + ' raised')
    // The cloth is cut to the body, not to the face.
    if (n === k) {
      const [still, talks] = [{}, { speech: 1, smile: 1, pucker: 1 }].map(mix => human({ ...options, ...mix }).root)
      for (const { name } of cloth) assert.deepEqual(positions(talks.getObjectByName(name)).array, positions(still.getObjectByName(name)).array, what + ' ' + name)
    }
  }
})

test('both pupils face straight ahead at rest and after resetting a sideways gaze', () => {
  for (const make of [human, child]) for (const detail of ['high', 'low']) {
    const { root } = make({ ...live, detail }), eyes = root.getObjectByName('Eyes'), face = humanFace(root)
    const { uv } = eyes.geometry.attributes
    const check = () => {
      const points = drawn(eyes), seen = new Set()
      for (let i = 0; i < uv.count; i++) {
        if (uv.getX(i) !== .5 || uv.getY(i) !== .5) continue
        const side = points[i].x > 0 ? 'left' : 'right'
        const centre = root.getObjectByName(side + 'Eye').getWorldPosition(new Vector3())
        const axis = points[i].clone().sub(centre).normalize()
        near(axis.z, 1, 1e-6, make.name + ' ' + detail + ' ' + side)
        seen.add(side)
      }
      assert.equal(seen.size, 2)
    }
    check()
    face.look(.2, 0)
    face.look(0, 0)
    check()
  }
})

test('the gaze turns both eyes in place, under open and closed lids', () => {
  for (const options of [{}, { eyeSize: 1, headWidth: 1, headLength: -1, figure: 0 }, { detail: 'low' }, { eyeOpening: 1, figure: 0 }, { eyeOpening: -1 }]) {
    const { root } = human({ ...options, ...live }), face = humanFace(root), eyes = root.getObjectByName('Eyes'), what = JSON.stringify(options)
    const { bones } = eyes.skeleton, carrier = i => bones[eyes.geometry.attributes.skinIndex.getX(i)].name
    const { uv } = eyes.geometry.attributes
    const ids = Array.from({ length: uv.count }, (_, i) => i), of = side => ids.filter(i => carrier(i) === side + 'Eye')
    const pupil = side => of(side).find(i => uv.getX(i) === .5 && uv.getY(i) === .5)
    const still = drawn(eyes), wet = ids.filter(i => carrier(i) === 'head')
    assert.equal(wet.length > 0, options.detail !== 'low')
    const centre = side => root.getObjectByName(side + 'Eye').getWorldPosition(new Vector3())
    // How far each vertex lies from the middle of its eye, measured in the socket: no gaze may push the eye out through a lid.
    const socket = side => root.getObjectByName(side + 'EyeSocket').scale
    if (wet.length) for (const side of ['left', 'right']) {
      const c = centre(side), s = socket(side), reach = key => Math.max(...of(side).map(i => Math.abs(still[i][key] - c[key])))/s[key]
      near(reach('x')/reach('y'), 1, .02, what + ' as round as its socket')
    }
    for (const [across, up] of [[gazeRange.side, 0], [-gazeRange.side, 0], [0, gazeRange.up], [0, -gazeRange.down], [.2, -.2]]) {
      face.look(across, up)
      const now = drawn(eyes)
      for (const i of wet) assert.ok(now[i].distanceTo(still[i]) < 1e-7, what + ' tears stay')
      for (const side of ['left', 'right']) {
        const by = now[pupil(side)].clone().sub(still[pupil(side)]), c = centre(side), s = socket(side)
        if (across) assert.ok(Math.sign(across)*by.x > .4*Math.abs(across)*.013, what + ' ' + side)
        if (up) assert.ok(Math.sign(up)*by.y > .4*Math.abs(up)*.013, what + ' ' + side)
        for (const i of of(side)) {
          const [a, b] = [still[i], now[i]].map(p => Math.hypot((p.x - c.x)/s.x, (p.y - c.y)/s.y, p.z - c.z))
          near(a, b, 1e-6, what + ' round')
        }
      }
    }
    // Eyes that look aside stay behind closed lids: every ray from the pupil forward meets the skin.
    face.set({ blink: 1 })
    const skin = root.getObjectByName('Skin'), lids = drawn(skin), { array } = skin.geometry.index
    for (const [across, up] of [[0, 0], [gazeRange.side, 0], [-.7*gazeRange.side, -.7*gazeRange.down], [0, gazeRange.up], [0, -gazeRange.down]]) {
      face.look(across, up)
      const now = drawn(eyes)
      for (const side of ['left', 'right']) {
        const p = now[pupil(side)]
        let front = -Infinity
        for (let t = 0; t < array.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map(k => lids[array[t + k]]), det = (b.x - a.x)*(c.y - a.y) - (b.y - a.y)*(c.x - a.x)
          if (det <= 0) continue
          const v = ((p.x - a.x)*(c.y - a.y) - (p.y - a.y)*(c.x - a.x))/det, w = ((b.x - a.x)*(p.y - a.y) - (b.y - a.y)*(p.x - a.x))/det
          if (v >= 0 && w >= 0 && v + w <= 1) front = Math.max(front, a.z*(1 - v - w) + b.z*v + c.z*w)
        }
        assert.ok(front > p.z, `${what} ${side} pupil shows through the lid at ${across}, ${up}`)
      }
    }
    face.look(0)
    face.set({ blink: 0 })
    assert.ok(furthest(drawn(eyes), still) < 1e-9)
  }
})

/** How much of each pupil shows from straight ahead, 0 to 1. Skin and the rest of the eye can cover it. */
function pupils(root) {
  const near = root.getObjectByName('leftEye').getWorldPosition(new Vector3()), cover = []
  const [skin, eyes] = ['Skin', 'Eyes'].map(name => { const mesh = root.getObjectByName(name); return { at: drawn(mesh), index: mesh.geometry.index.array, mesh } })
  for (const { at, index } of [skin, eyes]) for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => at[index[t + k]]), area = (b.x - a.x)*(c.y - a.y) - (b.y - a.y)*(c.x - a.x)
    if (area > 1e-14 && Math.abs(a.y - near.y) < .04 && a.z > near.z - .03) cover.push([a, b, c, area])
  }
  const inside = ([a, b, c, area], x, y) => {
    const v = ((x - a.x)*(c.y - a.y) - (y - a.y)*(c.x - a.x))/area, w = ((b.x - a.x)*(y - a.y) - (b.y - a.y)*(x - a.x))/area
    return v >= -1e-9 && w >= -1e-9 && v + w <= 1 + 1e-9 && [1 - v - w, v, w]
  }
  const { geometry: { attributes: { uv, skinIndex } }, skeleton: { bones } } = eyes.mesh
  return ['left', 'right'].map(side => {
    const disc = []
    for (let t = 0; t < eyes.index.length; t += 3) {
      const ids = [0, 1, 2].map(k => eyes.index[t + k])
      if (bones[skinIndex.getX(ids[0])].name !== side + 'Eye' || ids.some(i => uv.getX(i) === Math.fround(.02))) continue
      const [a, b, c] = ids.map(i => ({ x: uv.getX(i), y: uv.getY(i) }))
      disc.push([ids, [a, b, c, (b.x - a.x)*(c.y - a.y) - (b.y - a.y)*(c.x - a.x)]])
    }
    let seen = 0
    for (let n = 0; n < 48; n++) {
      // On the iris map the pupil is a disc 1.95 mm wide each way, and the map 12.8 mm.
      const r = [.4, .9][n % 2]*1.95/12.8, a = n*Math.PI/24, x = .5 + r*Math.cos(a), y = .5 + r*Math.sin(a)
      const p = new Vector3(), [ids, corners] = disc.find(([, corners]) => inside(corners, x, y))
      inside(corners, x, y).forEach((share, k) => p.addScaledVector(eyes.at[ids[k]], share))
      seen += !cover.some(t => { const w = inside(t, p.x, p.y); return w && t[0].z*w[0] + t[1].z*w[1] + t[2].z*w[2] > p.z + 5e-5 })
    }
    return seen/48
  })
}

test('the lids follow the eyes, so most of both pupils shows wherever they may look', () => {
  // As far as look() goes in every direction, and half as far below.
  const edge = Array.from({ length: 12 }, (_, i) => { const a = i*Math.PI/6, up = Math.sin(a); return [gazeRange.side*Math.cos(a), up*(up > 0 ? gazeRange.up : gazeRange.down)].map(v => v*.9999) })
  for (const options of [{}, { age: 85 }, { eyeSize: -1 }, { eyeSize: 1 }, { eyeDetail: 'low', age: 85 }, { figure: 0, age: 90, weight: 1 },
    ...[-1, 1].flatMap(eyeOpening => [{ eyeOpening }, { eyeOpening, figure: 0 }, { eyeOpening, age: 90, weight: 1, eyeSize: -1 }])]) for (const detail of ['high', 'low']) {
    const { root } = human({ ...options, detail, ...live }), face = humanFace(root), what = JSON.stringify([options, detail])
    for (const [side, up] of [...edge, ...edge.map(gaze => gaze.map(v => v/2))]) {
      face.look(side, up)
      const seen = pupils(root)
      assert.ok(Math.min(...seen) > .5, `${what} at ${side}, ${up}: ${seen}`)
    }
    // A full blink shuts out all of it, whichever is set first.
    for (const [side, up] of edge.filter((_, i) => i % 3 === 0)) for (const calls of [['look', 'set'], ['set', 'look']]) {
      face.set({ blink: 0 }); face.look(0)
      for (const call of calls) call === 'set' ? face.set({ blink: 1 }) : face.look(side, up)
      assert.deepEqual(pupils(root), [0, 0], `${what} shut at ${side}, ${up}`)
    }
  }
})

test('eyeOpening moves the lids over a still eye, noseBridge and noseTip shape the profile, on the same vertices', () => {
  const at = (options, name = 'Skin') => { const mesh = human({ hair: 'none', ...options }).root.getObjectByName(name); return Array.from({ length: positions(mesh).count }, (_, i) => new Vector3().fromBufferAttribute(positions(mesh), i).multiplyScalar(1000)) }
  for (const base of [{}, { figure: 0, age: 85, eyeSize: 1, noseSize: -1 }, { figure: .4, headWidth: -1, headLength: 1, detail: 'low' }]) {
    const what = JSON.stringify(base), usual = at(base), eyes = at({ ...base, eyeDetail: 'low' }, 'Eyes')
    const moves = (key, value) => at({ ...base, [key]: value }).map((p, i) => p.sub(usual[i]))
    const ends = moves => ['x', 'y', 'z'].map(k => [Math.min(...moves.map(p => p[k])), Math.max(...moves.map(p => p[k]))])
    for (const value of [-1, 1]) {
      // The eyeball keeps its place and size, whatever the lids do.
      assert.ok(furthest(at({ ...base, eyeDetail: 'low', eyeOpening: value }, 'Eyes'), eyes) < 1e-9, what)
      const [, [down, up]] = ends(moves('eyeOpening', value)), wide = up - down
      assert.ok(wide > .7 && wide < 4, `${what} lids at ${value}: ${down} to ${up}`)
      if (value > 0) assert.ok(up > -down)
      const [, , [back, ahead]] = ends(moves('noseBridge', value)), [, [low, high]] = ends(moves('noseTip', value))
      assert.ok(value > 0 ? ahead > 2.5 && back > -.01 : back < -1.8 && ahead < .01, `${what} bridge at ${value}: ${back} to ${ahead}`)
      assert.ok(value > 0 ? high > 3.5 && low > -.01 : low < -3.5 && high < .01, `${what} tip at ${value}: ${low} to ${high}`)
    }
    if (base.detail) for (const key of ['eyeOpening', 'noseBridge', 'noseTip']) {
      assert.throws(() => human({ ...base, [key]: 1.01 }), RangeError)
      // Half way is between, so a slider never jumps.
      const [half, whole] = [.5, 1].map(v => Math.max(...moves(key, v).map(p => p.length())))
      assert.ok(half > .3*whole && half < .75*whole, `${what} ${key} ${half} of ${whole}`)
    }
  }
})

test('the order of blink and gaze does not matter, and a new control goes on from the figure', async () => {
  installCanvas()
  const make = () => human({ ...live, detail: 'low' }).root, weights = root => ['Skin', 'Eyes'].map(name => [...root.getObjectByName(name).morphTargetInfluences])
  const [one, other] = [make(), make()], lids = root => { const { morphTargetDictionary: at, morphTargetInfluences: w } = root.getObjectByName('Skin'); return w[at.lids] }
  humanFace(one).look(0, gazeRange.up); humanFace(one).set({ blink: .3 })
  humanFace(other).set({ blink: .3 }); humanFace(other).look(0, gazeRange.up)
  assert.deepEqual(weights(one), weights(other))
  assert.equal(humanFace(one).get().blink, .3)
  near(lids(one), .7, 1e-9)
  const bytes = await new GLTFExporter().parseAsync(one, { binary: true }), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  for (const root of [one, scene]) {
    const face = humanFace(root)
    assert.equal(face.get().blink, .3)
    face.set({ blink: 0 })
    near(lids(root), 1, 1e-6)
    face.look(0, -gazeRange.down)
    assert.ok(lids(root) < -.3)
    face.look(0)
    assert.equal(lids(root), 0)
  }
})

test('Idle, Walk, Run and Sit leave the face to the host, at both levels of detail', () => {
  for (const options of [{}, { detail: 'low', figure: 0, hold: 'right-mug' }]) {
    const { root } = human({ ...options, ...live }), plain = human({ ...options, skeleton: 'humanoid' }).root, face = humanFace(root)
    const [mine, other] = [root, plain].map(figure => humanActions(figure, { seat: .6 })), eyes = ['left', 'right'].map(side => root.getObjectByName(side + 'Eye'))
    assert.deepEqual(mine.map(a => [a.name, a.stride]), other.map(a => [a.name, a.stride]))
    mine.forEach((action, n) => {
      action.sample(.3); other[n].sample(.3)
      // Set while the action plays, as a host does, and kept through the frames that follow.
      face.set({ smile: .6, speech: .2, blink: .4, pucker: .1, browLift: .7 }); face.look(.25, -.1)
      const held = eyes.map(eye => eye.quaternion.toArray())
      assert.ok(held[0].some((v, i) => Math.abs(v - [0, 0, 0, 1][i]) > .1))
      for (const share of [.4, .7, 1]) {
        const seconds = share*action.duration
        action.sample(seconds); other[n].sample(seconds)
        assert.deepEqual(eyes.map(eye => eye.quaternion.toArray()), held, action.name)
        assert.deepEqual(face.get(), { smile: .6, speech: .2, blink: .4, pucker: .1, browLift: .7 }, action.name)
        // The body moves exactly as without the live face.
        root.updateMatrixWorld(true); plain.updateMatrixWorld(true)
        for (const bone of plain.getObjectByName('Skin').skeleton.bones) {
          const twin = root.getObjectByName(bone.name)
          assert.ok(twin.getWorldPosition(new Vector3()).distanceTo(bone.getWorldPosition(new Vector3())) < 1e-6, action.name + ' ' + bone.name)
        }
      }
      action.reset(); other[n].reset()
      assert.deepEqual(eyes.map(eye => eye.quaternion.toArray()), held, action.name + ' reset')
      face.look(0)
    })
  }
})

test('a GLB keeps the expressions, the gaze and the face it was built with', async () => {
  installCanvas()
  for (const options of [{ smile: .4, blink: .25, browLift: -.25, beard: 'goatee' }, { detail: 'low', eyeSize: .5 }]) {
    const { root } = human({ ...options, ...live }), bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, ''), made = humanFace(root), read = humanFace(scene), what = JSON.stringify(options)
    assert.deepEqual(made.get(), { ...rest, ...Object.fromEntries(names.filter(n => n in options).map(n => [n, options[n]])) })
    for (const name of names) near(read.get()[name], options[name] ?? 0, 1e-6, what)
    // The stature is read from the skin alone, not from the reach of its expressions.
    humanActions(scene).forEach((action, n) => action.stride && near(action.stride, humanActions(root)[n].stride, 1e-6, what))
    for (const face of [made, read]) { face.set({ smile: .3, speech: .7, blink: .5, pucker: .9, browLift: -.4 }); face.look(-.2, .1) }
    for (const mesh of root.children.filter(m => m.morphTargetDictionary)) {
      const other = scene.getObjectByName(mesh.name)
      assert.deepEqual(other.morphTargetDictionary, mesh.morphTargetDictionary, what)
      assert.ok(furthest(drawn(mesh), drawn(other)) < 2e-6, what + ' ' + mesh.name)
    }
  }
})

test('the studio plays the live face and puts it back', () => {
  const list = root => animations('human', {}, { root }).filter(a => ['Expressions', 'Move the eyes'].includes(a.name))
  assert.equal(list(human({ skeleton: 'humanoid' }).root).length, 0)
  const { root } = human({ ...live, smile: .4 }), face = humanFace(root), eye = root.getObjectByName('leftEye')
  const [show, move] = list(root)
  names.forEach((name, i) => {
    show.sample(2*i + 1)
    assert.deepEqual(face.get(), { ...rest, [name]: 1 })
  })
  show.reset()
  assert.deepEqual(face.get(), { ...rest, smile: .4 })
  for (let t = 0; t < 7; t += .1) move.sample(t)
  move.sample(1.5)
  assert.equal(face.get().blink, 1)
  assert.ok(eye.quaternion.y > .1)
  move.reset()
  assert.deepEqual([...eye.quaternion.toArray(), face.get().blink], [0, 0, 0, 1, 0])
})

test('combed moustaches clear the upper lip and turn with the live face', () => {
  for (const detail of ['low', 'high']) {
    const sign = detail === 'low' ? -1 : 1
    const widths = []
    for (const beard of ['pencil', 'trimmed-moustache', 'handlebar']) {
      const { root } = human({ ...live, detail, beard, hair: 'none', grey: .4, noseTip: sign, noseWidth: -sign,
        noseSize: -sign, noseBridge: sign, jaw: sign, headLength: -sign, headWidth: sign })
      const hair = root.getObjectByName('Bristles'), mouth = root.getObjectByName('Mouth'), face = humanFace(root)
      // The corner of the mouth rises with the cheeks. Measure from the centre.
      const lip = Math.max(...drawn(mouth).filter(p => Math.abs(p.x) < .001).map(p => p.y))
      // Separate the moustache from the eyebrows by the space between them.
      const indices = drawn(hair).flatMap((p, i) => p.y < lip + .035 ? [i] : [])
      const strands = () => { const points = drawn(hair); return indices.map(i => points[i]) }
      const rest = strands(), width = Math.max(...rest.map(p => p.x))
      widths.push(width)
      assert.ok(rest.length > 50)
      for (const p of rest) assert.ok(p.y > lip + (Math.abs(p.x) < .008 ? .004 : 0), beard + ' at ' + p.x)
      if (beard !== 'pencil') for (const side of [-1, 1]) {
        const half = rest.filter(p => p.x*side > 0)
        const end = half.reduce((a, b) => a.x*side > b.x*side ? a : b)
        assert.ok(end.y > Math.min(...half.map(p => p.y)) + .001, beard + ' tip')
      }
      face.set({ smile: 1 })
      assert.ok(Math.max(...strands().map(p => p.x)) > width + .001)
      face.set({ smile: 0, speech: 1 })
      assert.ok(strands().every(p => p.y > lip), beard + ' speech')
      face.set({ speech: 0, pucker: 1 })
      assert.ok(Math.max(...strands().map(p => p.x)) < width - .001)
      face.set({ pucker: 0 })
      assert.equal(furthest(rest, strands()), 0)
    }
    assert.ok(widths[0] < widths[1] && widths[1] < widths[2])
  }
})

test('teeth show when the mouth opens, hide behind closed lips and follow their own jaw', async () => {
  const people = [[human, {}], [human, { figure: 0, age: 75 }], [human, { figure: 0, headWidth: 1, headLength: -1, jaw: 1 }], [human, { detail: 'low', jaw: -1, headLength: 1 }], [human, { detail: 'medium' }], [child, { age: 4 }], [child, { age: 11, detail: 'low' }]]
  const ray = new Ray(new Vector3(), new Vector3(0, 0, -1)), hit = new Vector3()
  for (const [make, options] of people) {
    const { root } = make({ hair: 'none', ...options, ...live }), face = humanFace(root), what = make.name + JSON.stringify(options)
    const mouth = root.getObjectByName('Mouth'), colour = mouth.geometry.attributes.color, ids = Array.from({ length: colour.count }, (_, i) => i)
    // The hollow is dark and red. Teeth are pale, or at least yellowish grey further in.
    const teeth = new Set(ids.filter(i => colour.getY(i) > .4*colour.getX(i))), skin = root.getObjectByName('Skin')
    assert.ok(teeth.size >= 64 && teeth.size < colour.count, what)
    // Both ends of the hollow run out to less than a millimetre, as a wall seen edge on shows through the cheek.
    for (const from of [0, Math.min(...teeth) - 4]) for (const k of [1, 2]) assert.ok(Math.abs(mouth.geometry.attributes.position.getZ(from + k) - mouth.geometry.attributes.position.getZ(from)) < .001, what)
    const seen = mix => {
      face.set({ ...rest, ...mix })
      const at = drawn(mouth), tooth = triangles(mouth, teeth), low = Math.min(...at.map(p => p.y)), high = Math.max(...at.map(p => p.y))
      const cover = triangles(skin).filter(([, box]) => box.max.y > low && box.min.y < high && Math.abs(box.min.x) < .05 && box.max.z > Math.min(...at.map(p => p.z)))
      const wide = Math.max(...[...teeth].map(i => at[i].x)), first = list => Math.max(-Infinity, ...list.map(([[a, b, c]]) => ray.intersectTriangle(a, b, c, false, hit) ? hit.z : -Infinity))
      let count = 0
      for (let x = -wide; x <= wide; x += .0011) for (let y = low; y <= high; y += .0004) {
        ray.origin.set(x, y, 1)
        const z = first(tooth)
        if (z > -Infinity && z > first(cover)) count++
      }
      return { count, at }
    }
    const closed = seen({}), open = seen({ speech: 1 }), glad = seen({ smile: 1 }), kiss = seen({ pucker: 1 })
    for (const [name, { count }] of Object.entries({ closed, glad, kiss })) assert.equal(count, 0, `${what} ${name}: ${count}`)
    assert.ok(open.count > 40, what + ' open: ' + open.count)
    // Speech takes the lower row down and leaves the upper one. A smile and a pucker leave both.
    const moves = [...teeth].map(i => closed.at[i].distanceTo(open.at[i]))
    assert.ok(moves.every(d => d < 1e-6 || d > .003 && d < .008), what)
    assert.ok(moves.filter(d => d < 1e-6).length === teeth.size/2, what)
    for (const { at } of [glad, kiss]) for (const i of teeth) assert.ok(at[i].distanceTo(closed.at[i]) < 1e-6, what)
  }
  installCanvas()
  const bytes = await new GLTFExporter().parseAsync(human({ ...live, detail: 'low' }).root, { binary: true }), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  const { color } = scene.getObjectByName('Mouth').geometry.attributes
  assert.ok(Array.from({ length: color.count }, (_, i) => color.getX(i)).some(v => v > .4))
})
