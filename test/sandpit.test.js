import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Box3, Triangle, Vector3 } from 'three'
import { installCanvas } from '../tools/node-canvas.js'
import { sandToys } from '../src/sand-toys.js'
import { earthworm } from '../src/earthworm.js'
import { dugTurf } from '../src/dug-turf.js'

installCanvas()
const levels = ['full', 'light'], items = ['spade', 'bucket', 'sieve', 'rake', 'mould'], shapes = ['star', 'fish', 'heart']
const meshes = root => { const list = []; root.traverse(n => { if (n.isMesh) list.push(n) }); return list }
const triangles = root => meshes(root).reduce((n, m) => n + m.geometry.index.count/3, 0)
const bounds = root => { root.updateMatrixWorld(true); return new Box3().setFromObject(root, true) }
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} is not ${b}`)
/** Every face looks the way its vertices are lit. */
function facing(root, what, most = .002) {
  let wrong = 0, all = 0
  for (const { geometry: g } of meshes(root)) {
    const { position: p, normal: n } = g.attributes, t = new Triangle(), face = new Vector3(), lit = new Vector3(), one = new Vector3()
    assert.ok(p.array.every(Number.isFinite) && n.array.every(Number.isFinite), what)
    for (let i = 0; i < g.index.count; i += 3) {
      const ids = [0, 1, 2].map(k => g.index.getX(i + k))
      t.setFromAttributeAndIndices(p, ...ids)
      if (t.getArea() < 1e-12) continue
      t.getNormal(face)
      lit.set(0, 0, 0)
      for (const k of ids) lit.add(one.fromBufferAttribute(n, k))
      all++
      if (face.dot(lit) < -.2) wrong++
    }
  }
  assert.ok(wrong <= all*most, `${what}: ${wrong} of ${all} faces are inside out`)
}

test('sandpit toys stand on the ground, face outward and have a place to hold', () => {
  const wide = { spade: [.08, .1], rake: [.085, .1], bucket: [.15, .17], sieve: [.18, .19] }
  for (const detail of levels) for (const o of [...items.slice(0, 4).map(item => ({ item })), ...shapes.map(shape => ({ item: 'mould', shape }))]) {
    const what = Object.values(o).join(' ') + ' ' + detail, { root, places } = sandToys({ ...o, detail }), box = bounds(root), size = box.getSize(new Vector3())
    near(box.min.y, 0, 1e-6, what + ' lowest')
    facing(root, what)
    const [a, b] = wide[o.item] ?? [.09, .115]
    assert.ok(size.x > a && size.x < b, `${what} is ${size.x} m wide`)
    assert.ok(box.expandByScalar(.001).containsPoint(new Vector3(...places.grip)), what + ' grip')
    assert.deepEqual(root.getObjectByName('Grip').position.toArray(), places.grip)
  }
})

test('a spade is as long as asked for and lies on its knob and its blade', () => {
  for (const item of ['spade', 'rake']) for (const length of [.28, .34, .7]) for (const detail of levels) {
    const { root } = sandToys({ item, length, detail }), box = bounds(root), low = [Infinity, Infinity], v = new Vector3(), middle = (box.min.z + box.max.z)/2
    near(box.max.z - box.min.z, length, .012, `${item} ${length}`)
    for (const m of meshes(root)) for (let i = 0, p = m.geometry.attributes.position; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const s = v.z < middle ? 0 : 1; low[s] = Math.min(low[s], v.y) }
    assert.ok(Math.max(...low) < .0005, `${item} ${length} ${detail} floats: ${low}`)
  }
})

test('the handle of a bucket goes from its rim to upright', () => {
  for (const detail of levels) {
    const { root, nodes, places, set } = sandToys({ item: 'bucket', detail }), rim = bounds(nodes.Bucket).max.y, low = places.grip[1]
    assert.ok(bounds(nodes.Handle).min.y > rim - .03 && low < rim + .01)
    set({ lift: 1 })
    assert.ok(places.grip[1] > rim + .05)
    near(bounds(nodes.Handle).max.y, places.grip[1], .005, 'grip')
    near(places.grip[2], 0, 1e-9, 'upright')
    assert.deepEqual(root.userData.places, places)
    assert.throws(() => set({ lift: 2 }), RangeError)
  }
})

test('the light toys, worm and turf suit a phone', () => {
  for (const [make, o, most, draws] of [[sandToys, { item: 'spade' }, 300, 1], [sandToys, { item: 'rake' }, 320, 1], [sandToys, { item: 'bucket' }, 520, 2], [sandToys, { item: 'sieve' }, 620, 1], ...shapes.map(shape => [sandToys, { item: 'mould', shape }, 650, 1]), [earthworm, {}, 260, 1], [dugTurf, {}, 900, 1]]) {
    const light = make({ ...o, detail: 'light' }).root, n = triangles(light)
    assert.ok(n <= most && n < triangles(make(o).root)/3, `${make.name} ${JSON.stringify(o)} has ${n} triangles`)
    assert.equal(meshes(light).length, draws)
  }
})

/** The worm's skin as it lies, in world coordinates. */
function skin({ root, mesh }) {
  root.updateMatrixWorld(true)
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
}
test('an earthworm lies on the ground, moves there and digs itself down head first', () => {
  for (const detail of levels) for (const length of [.08, .12]) for (const pose of ['lying', 'straight']) {
    const worm = earthworm({ length, pose, detail }), what = `${detail} ${length} ${pose}`, points = skin(worm)
    facing(worm.root, what)
    near(Math.min(...points.map(p => p.y)), 0, .0012, what + ' lowest')
    assert.ok(Math.max(...points.map(p => p.y)) < .0085)
    let long = 0
    for (let i = 1; i < worm.bones.length; i++) long += worm.bones[i].position.distanceTo(worm.bones[i - 1].position)
    near(long, length, length*.03, what + ' length')
    const mixer = new AnimationMixer(worm.root), at = (clip, t) => { mixer.stopAllAction(); mixer.clipAction(clip).play(); mixer.setTime(clip.duration*t); return skin(worm) }
    const [wriggle, crawl, burrow] = worm.clips
    assert.deepEqual(worm.clips.map(c => c.name), ['Wriggle', 'Crawl', 'Burrow'])
    for (const clip of [wriggle, crawl]) {
      for (const t of [.2, .5, .8]) { const y = at(clip, t).map(p => p.y); assert.ok(Math.min(...y) > -.0015 && Math.max(...y) < .0095, `${what} ${clip.name}`) }
      for (const track of clip.tracks) { const n = track.getValueSize(); for (let k = 0; k < n; k++) near(track.values[k], track.values.at(k - n), 1e-5, clip.name + ' loops') }
    }
    const head = points => points.at(-1), tail = points => points[0]
    const half = at(burrow, .5)
    assert.ok(head(half).y < -.01 && tail(half).y > 0, what + ' goes in by its head')
    assert.ok(at(burrow, .999).every(p => p.y < 0), what + ' is gone')
  }
})

test('an earthworm has a pointed head, a soft saddle, rings that break its shine and round bends', () => {
  const rows = worm => {
    const { position, normal, color } = worm.mesh.geometry.attributes, list = new Map()
    for (let i = 0; i < position.count; i++) {
      const z = position.getZ(i).toFixed(7), row = list.get(z) ?? { z: +z, r: 0, slopes: [], red: 0, green: 0, n: 0 }
      row.r = Math.max(row.r, Math.hypot(position.getX(i), position.getY(i))); row.slopes.push(normal.getZ(i))
      row.red += color.getX(i); row.green += color.getY(i); row.n++
      list.set(z, row)
    }
    return [...list.values()].sort((a, b) => a.z - b.z)
  }
  for (const detail of ['full', 'light']) {
    const length = .1, body = rows(earthworm({ length, detail })), near = t => {
      const i = body.findIndex(b => b.z/length + .5 >= t), [a, b] = [body[i - 1], body[i]], f = ((t - .5)*length - a.z)/(b.z - a.z)
      return { r: a.r + f*(b.r - a.r), red: a.red/a.n + f*(b.red/b.n - a.red/a.n) }
    }
    // Five millimetres from the end, the head is much thinner than the part behind it and the tail is not.
    assert.ok(near(.95).r < .8*near(.82).r, `${detail}: ${near(.95).r/near(.82).r}`)
    assert.ok(near(.05).r > .82*near(.12).r, `${detail}: ${near(.05).r/near(.12).r}`)
    const saddle = near(.69), beside = near(.6)
    assert.ok(saddle.r > beside.r && saddle.r < 1.16*beside.r, `${detail}: ${saddle.r/beside.r}`)
    assert.ok(saddle.red < 1.7*beside.red, detail)
  }
  const body = rows(earthworm()), middle = body.filter(r => r.z > -.03 && r.z < .01), tilt = middle.map(r => r.slopes.reduce((a, b) => a + b, 0)/r.slopes.length)
  for (let i = 1; i < tilt.length; i++) assert.ok(tilt[i]*tilt[i - 1] < 0, 'each ring faces both ways')
  for (let i = 1; i < body.length; i++) assert.ok(Math.abs(body[i].r - body[i - 1].r) < .00045 || i < 6 || i > body.length - 6, 'no step in the body')
  // Over a finger the back of the worm turns a little at a time.
  const { mesh } = earthworm({ pose: 'hanging' }), p = new Vector3(), line = []
  for (let i = 0; i < 157; i++) line.push(mesh.getVertexPosition(15*i, p).clone())
  const spine = line.filter((_, i) => i % 4 === 0)
  for (let i = 3; i < spine.length - 3; i++) assert.ok(spine[i].clone().sub(spine[i - 1]).angleTo(spine[i + 1].clone().sub(spine[i])) < .5, `bend ${i}`)
})
test('a hanging worm has both ends below its middle', () => {
  const worm = earthworm({ pose: 'hanging' }), points = skin(worm), top = Math.max(...points.map(p => p.y))
  const { finger } = worm.places
  near(Math.min(...points.map(p => p.y)), 0, 1e-6, 'lowest')
  near(top - finger[1], .00524, .0012, 'its thickness lies over the finger')
  assert.ok(points[0].y < finger[1] - .03 && points.at(-1).y < finger[1] - .03)
  assert.deepEqual(worm.clips.map(c => c.name), ['Wriggle'])
})

test('dug-up turf lies on a lawn with a dark hole in the middle', () => {
  for (const detail of levels) for (const size of [.15, .24, .4]) for (const beside of ['sod', 'none']) for (const seed of [1, 2, 9]) {
    const what = `${detail} ${size} ${beside} ${seed}`, { root, mesh, places } = dugTurf({ size, beside, seed, detail }), box = bounds(root)
    facing(root, what, .51)
    near(box.min.y, 0, 1e-6, what + ' lowest')
    assert.ok(places.hole[1] > 0 && places.hole[1] < .012, what)
    const { position: p, color: c } = mesh.geometry.attributes, dark = [], all = []
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), r = Math.hypot(p.getX(i), p.getZ(i)), light = c.getX(i) + c.getY(i) + c.getZ(i); all.push(light); if (r < size*.1) { dark.push(light); assert.ok(y > 0 && y < .03*size/.24, what + ' has an open hole') } }
    const mean = l => l.reduce((a, b) => a + b, 0)/l.length
    assert.ok(mean(dark) < mean(all)*.4, what)
  }
  const again = () => dugTurf({ detail: 'light' }).mesh.geometry.attributes.position.array
  assert.deepEqual(again(), again())
  assert.notDeepEqual(again(), dugTurf({ detail: 'light', seed: 2 }).mesh.geometry.attributes.position.array)
})

test('sandpit models refuse what they cannot make', () => {
  for (const [make, bad] of [[sandToys, { item: 'digger' }], [sandToys, { length: 2 }], [sandToys, { shape: 'cube' }], [sandToys, { size: 1 }], [earthworm, { length: .3 }], [earthworm, { pose: 'knot' }], [earthworm, { colour: 'pink' }], [earthworm, { legs: 2 }], [dugTurf, { size: 1 }], [dugTurf, { soil: 'moon' }], [dugTurf, { beside: 'dog' }], [dugTurf, { depth: 1 }]]) assert.throws(() => make(bad), RangeError, JSON.stringify(bad))
})
