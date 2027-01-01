import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DoubleSide, Raycaster, Triangle, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { child, gazeRange, hairStyles, human, humanFace, humanRanges } from '../src/people.js'
import { frameColours, glassesShapes, headphoneColours, headphoneShapes } from '../src/headgear.js'
import { humanActions } from '../src/human-actions.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

// Everything is measured on the drawn triangles, in millimetres round the middle of the eyes.
const shapes = glassesShapes.slice(1), part = (root, name) => root.getObjectByName(name)
const middle = root => { const p = part(root, 'Eyes').geometry.attributes.position; return new Vector3().fromBufferAttribute(p, 0).add(new Vector3().fromBufferAttribute(p, p.count/2)).multiplyScalar(.5) }
const local = (root, name) => {
  const mesh = part(root, name), at = middle(root)
  // With the expressions and the gaze of a live face.
  root.updateMatrixWorld(true)
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).sub(at).multiplyScalar(1000))
}
const triangles = (root, name, floor = -Infinity) => {
  const v = local(root, name), { array } = part(root, name).geometry.index, out = []
  for (let i = 0; i < array.length; i += 3) {
    const t = new Triangle(v[array[i]], v[array[i+1]], v[array[i+2]])
    if (Math.max(t.a.y, t.b.y, t.c.y) > floor && t.getArea() > 1e-9) out.push(t)
  }
  return out
}
// How far q lies outside a surface, up to 12 mm. Negative is inside.
const boxes = new WeakMap()
function outside(list, q) {
  if (!boxes.has(list)) boxes.set(list, Float64Array.from(list.flatMap(({ a, b, c }) => ['x', 'y', 'z'].flatMap(k => [Math.min(a[k], b[k], c[k]), Math.max(a[k], b[k], c[k])]))))
  const box = boxes.get(list), close = new Vector3(), normal = new Vector3()
  let best = 12, side = 0
  for (let i = 0; i < list.length; i++) {
    const k = 6*i
    if (box[k] > q.x + best || box[k+1] < q.x - best || box[k+2] > q.y + best || box[k+3] < q.y - best || box[k+4] > q.z + best || box[k+5] < q.z - best) continue
    const t = list[i]
    t.closestPointToPoint(q, close)
    const d = close.distanceTo(q), s = t.getNormal(normal).dot(close.subVectors(q, close))
    if (d < best - 1e-4 || d < best + 1e-4 && Math.abs(s) > Math.abs(side)) { best = Math.min(d, best); side = s }
  }
  return side < 0 ? -best : best
}
/** The least distance from any of these points forward to the lenses. */
function lensGap(root, points) {
  let gap = Infinity
  for (const { a, b, c } of triangles(root, 'Lenses')) {
    const area = (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)
    if (Math.abs(area) < 1e-9) continue
    for (const p of points) {
      const v = ((p.x-a.x)*(c.y-a.y) - (p.y-a.y)*(c.x-a.x))/area, w = ((b.x-a.x)*(p.y-a.y) - (b.y-a.y)*(p.x-a.x))/area
      if (v >= 0 && w >= 0 && v + w <= 1) gap = Math.min(gap, a.z*(1-v-w) + b.z*v + c.z*w - p.z)
    }
  }
  return gap
}
function fitted(options) {
  return clear(human(options).root, JSON.stringify(options))
}
function clear(root, what) {
  const skin = triangles(root, 'Skin', -90)
  const points = local(root, 'Glasses'), gaps = points.map(p => outside(skin, p)), least = keep => Math.min(...gaps.filter((_, i) => keep(points[i])))
  assert.ok(points.every(p => Number.isFinite(p.x + p.y + p.z)), what)
  assert.ok(Math.min(...gaps) > -.3, 'glasses in the skin: ' + Math.min(...gaps) + what)
  for (const side of [1, -1]) {
    const pad = least(p => p.x*side > 0 && p.x*side < 22 && p.y < 2 && p.z < 14), ear = least(p => p.x*side > 0 && p.z < -55)
    assert.ok(pad < .6, 'a pad off the nose: ' + pad + what)
    assert.ok(ear < 1.2, 'an arm off the ear: ' + ear + what)
  }
  assert.ok(least(p => p.z > 5 && !(Math.abs(p.x) < 22 && p.y < 0)) > .4, 'the front on the face ' + what)
  const lashes = lensGap(root, ['Lashes', 'Eyes'].flatMap(name => part(root, name) ? local(root, name) : []))
  assert.ok(lashes > 1 && lashes < 16, 'lashes and lenses: ' + lashes + what)
  return root
}

test('glasses rest on the nose and the ears at every face limit, clear of the eyes and lashes', () => {
  const sliders = ['headWidth', 'headLength', 'jaw', 'eyeSize', 'eyeOpening', 'noseSize', 'noseWidth', 'noseBridge', 'noseTip', 'ears', 'brows', 'browLift', 'smile', 'speech', 'blink', 'figure', 'weight', 'age', 'height']
  let turn = 0
  for (const key of sliders) for (const end of [0, 1]) fitted({ [key]: humanRanges[key][end], glasses: shapes[turn++ % 3], hair: 'none' })
  const wide = { headWidth: 1, headLength: 1, noseWidth: 1, noseSize: 1, noseBridge: 1, noseTip: 1, ears: 1, eyeSize: 1, eyeOpening: 1, brows: 1 }
  const flip = o => Object.fromEntries(Object.entries(o).map(([key, v]) => [key, -v]))
  for (const glasses of shapes) for (const [look, blink] of [[wide, 1], [flip(wide), 0]]) {
    fitted({ ...look, glasses, blink, figure: 0, age: 90, weight: 1, hair: 'none' })
    fitted({ ...look, noseWidth: -look.noseWidth, ears: -look.ears, glasses, blink, weight: -1, smile: 1, hair: 'none' })
    fitted({ ...look, eyeSize: -look.eyeSize, glasses, blink, detail: 'low', hair: 'none' })
    fitted({ ...look, noseBridge: -look.noseBridge, eyeOpening: -look.eyeOpening, glasses, blink, figure: 0, hair: 'none' })
    fitted({ ...look, noseTip: -look.noseTip, glasses, blink, figure: .5, age: 60, hair: 'none' })
  }
  // Once an arm lost its place between two bends and cut through the temple.
  fitted({ glasses: 'round', height: 2.02, weight: .85, muscle: -1, headWidth: -1, headLength: -1, jaw: -1, eyeSize: -.89, noseSize: 1, noseWidth: -1, ears: -1, brows: 1, smile: .95, age: 25, hair: 'none' })
})

test('a blink never moves the glasses', () => {
  // The corner of the eye once pushed a pad 2 to 3 mm.
  for (const glasses of shapes) for (const look of [{}, { eyeSize: 1, noseSize: -1 }, { eyeOpening: 1, noseBridge: -1 }]) {
    const [open, shut] = [0, 1].map(blink => local(human({ ...look, glasses, blink }).root, 'Glasses'))
    assert.ok(Math.max(...open.map((p, i) => p.distanceTo(shut[i]))) < .3, glasses)
  }
})

test('a live face stays clear of the glasses in every expression and gaze', () => {
  const looks = [{}, { detail: 'low', weight: 1, eyeSize: 1 }, { figure: 0, age: 80, noseSize: -1, eyeSize: 1 }]
  for (const [i, look] of looks.entries()) for (const glasses of i ? [shapes[i]] : shapes) {
    const options = { ...look, glasses, hair: 'none', skeleton: 'humanoid', expressions: 'live' }, { root } = human(options), face = humanFace(root)
    for (const [mix, side, up] of [[{ blink: 1, browLift: -.4 }, 1, 0], [{ blink: .5, smile: 1 }, -.7, .7], [{ blink: 0, smile: 1, speech: 1, pucker: 1, browLift: 1 }, 0, 1], [{}, -1, 0], [{}, .7, -.7]]) {
      face.set(mix)
      face.look(side*gazeRange.side, up*(up > 0 ? gazeRange.up : gazeRange.down))
      clear(root, JSON.stringify({ ...options, ...mix, side, up }))
      // Lowered brows come down behind the lenses and at most brush the rim.
      const frame = triangles(root, 'Glasses'), brow = local(root, 'Bristles').filter(p => p.y > 5)
      assert.ok(lensGap(root, brow) > .5 && brow.every(p => outside(frame, p) > -.3), JSON.stringify({ ...options, ...mix }) + ' brows')
    }
  }
})

test('glasses fit under every hat and inside the elastic of a paper one', () => {
  for (const [i, hat] of ['felt', 'tuft', 'party', 'foil', 'knit', 'cap', 'cap-back', 'felt-plain'].entries()) for (const look of [{}, { figure: 0, headWidth: -1, ears: 1, brows: 1 }, { headWidth: 1, ears: -1, detail: 'low' }]) {
    const root = fitted({ ...look, hat, glasses: shapes[i % 3] }), cloth = triangles(root, 'Hat').filter(t => Math.min(t.a.y, t.b.y, t.c.y) < 60)
    // The arms are closed bars, so a strap inside one would lie within its half thickness of the surface.
    const gap = Math.min(...local(root, 'Glasses').map(p => Math.abs(outside(cloth, p))))
    assert.ok(gap > .02, hat + ' ' + gap)
    const arms = triangles(root, 'Glasses')
    assert.ok(local(root, 'Hat').filter(p => p.y < 60).every(p => outside(arms, p) > 0), hat + ' runs through the glasses')
  }
})

test('headphones sit round both ears and over every hairstyle', () => {
  const looks = [{}, { figure: 0, headWidth: -1, ears: 1, age: 90 }, { headWidth: 1, headLength: 1, ears: -1, detail: 'low' }, { headWidth: 1, headLength: -1, ears: 1, weight: 1 }, { headWidth: -1, headLength: 1, ears: 1 , detail: 'low' }]
  for (const [n, hair] of Object.keys(hairStyles).entries()) {
    const options = { ...looks[n % looks.length], hair, headphones: 'over-ear' }, { root } = human(options), what = JSON.stringify(options)
    const skin = triangles(root, 'Skin', -90), points = local(root, 'Headphones'), gaps = points.map(p => outside(skin, p))
    assert.ok(Math.min(...gaps) > -2.5, 'more than the give of the foam ' + Math.min(...gaps) + what)
    for (const side of [1, -1]) {
      // The foam touches the head all the way round, not in one place.
      const on = points.filter((p, i) => p.x*side > 0 && p.y < 40 && Math.abs(gaps[i]) < 1.2), heart = on.reduce((a, p) => a.add(p), new Vector3()).divideScalar(on.length)
      const sectors = new Set(on.map(p => Math.floor((Math.atan2(p.y - heart.y, p.z - heart.z) + Math.PI)/(Math.PI/4 + 1e-9))))
      assert.equal(sectors.size, 8, what)
    }
    const locks = part(root, 'Hair')
    if (!locks) continue
    // Nothing of the hair shows through the outside of the cups or the band.
    locks.material.side = DoubleSide
    root.updateMatrixWorld(true)
    const { position, normal } = part(root, 'Headphones').geometry.attributes, at = middle(root)
    let shown = 0, seen = 0
    for (let i = 0; i < position.count; i += 5) {
      const p = new Vector3().fromBufferAttribute(position, i), n = new Vector3().fromBufferAttribute(normal, i), cup = p.y < at.y + .05
      if (cup ? n.x*Math.sign(p.x - at.x) < .5 : n.y < .5) continue
      seen++
      shown += new Raycaster(p.addScaledVector(n, 3e-4), n).intersectObject(locks).length > 0
    }
    assert.ok(seen > 40 && shown/seen < .03, 'hair through the headphones ' + shown + '/' + seen + what)
  }
})

test('every bar, pad, lens and cup faces outward and its low level is lighter', () => {
  for (const glasses of shapes) {
    const look = { glasses, headphones: 'over-ear', hair: 'none' }, [high, low] = ['high', 'low'].map(detail => human({ ...look, detail }).root)
    for (const [name, most] of [['Glasses', 3600], ['Lenses', 400], ['Headphones', 5200]]) {
      const count = [high, low].map(root => part(root, name).geometry.index.count/3)
      assert.ok(count[0] <= most && count[1] < count[0]/2, name + count)
    }
    // Volume over triangles is positive only when a closed shape faces outward.
    for (const root of [high, low]) for (const name of ['Glasses', 'Headphones']) {
      const { index, attributes: { position } } = part(root, name).geometry, v = local(root, name), boss = Array.from({ length: position.count }, (_, i) => i)
      const find = i => { while (boss[i] !== i) i = boss[i] = boss[boss[i]]; return i }, seen = new Map()
      v.forEach((p, i) => { const key = p.toArray().map(x => Math.round(x*1e3)).join(); if (seen.has(key)) boss[find(i)] = find(seen.get(key)); else seen.set(key, i) })
      for (let i = 0; i < index.count; i += 3) for (const k of [1, 2]) boss[find(index.array[i+k])] = find(index.array[i])
      const volume = new Map(), edges = new Map()
      for (let i = 0; i < index.count; i += 3) for (const k of [0, 1, 2]) { const ends = [index.array[i+k], index.array[i+(k+1)%3]].map(j => v[j].toArray().map(x => Math.round(x*1e3)).join()), key = ends.sort().join(' '), edge = edges.get(key) ?? [0, index.array[i]]; edge[0]++; edges.set(key, edge) }
      const loose = new Set([...edges.values()].filter(([n]) => n === 1).map(([, i]) => find(i)))
      for (let i = 0; i < index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => v[index.array[i+k]]), key = find(index.array[i]); volume.set(key, (volume.get(key) ?? 0) + a.dot(b.clone().cross(c))/6) }
      // Each shell is open where the foam covers it and faces out. The cloth inside it faces the ear.
      const outer = [...loose].filter(key => volume.get(key) > 0).length
      assert.deepEqual([outer, loose.size - outer], name === 'Glasses' ? [0, 0] : [2, 2], name)
      const inward = [...volume].filter(([key, x]) => x < 0 && !loose.has(key))
      assert.equal(inward.length, 0, name + ' faces inward')
    }
  }
})

test('unknown choices and headphones under a hat are refused, and nothing is worn unless asked for', () => {
  for (const bad of [{ glasses: 'x' }, { glassesColour: 'x' }, { lenses: 'x' }, { headphones: 'x' }, { headphonesColour: 'toString' }]) assert.throws(() => human(bad), RangeError)
  for (const hat of ['felt', 'tuft', 'party', 'foil']) assert.throws(() => human({ hat, headphones: 'over-ear' }), /Choose headphones or a hat/)
  // The colours alone put nothing on and change nothing.
  const [bare, plain] = [{}, { glassesColour: 'gold', lenses: 'dark', headphonesColour: 'red' }].map(o => human({ ...o, hair: 'bob' }).root)
  assert.deepEqual(plain.children.map(m => m.name), bare.children.map(m => m.name))
  for (const { name, geometry } of bare.children) if (geometry) assert.deepEqual(part(plain, name).geometry.attributes.position.array, geometry.attributes.position.array, name)
  // Glasses leave the figure alone.
  const worn = human({ glasses: 'square', hair: 'bob' }).root
  for (const { name, geometry } of bare.children) if (geometry) assert.deepEqual(part(worn, name).geometry.attributes.position.array, geometry.attributes.position.array, name)
  const colour = (name, o) => part(human({ hair: 'none', ...o }).root, name).geometry.attributes.color.array.slice(0, 3).join()
  assert.equal(new Set(Object.keys(frameColours).map(glassesColour => colour('Glasses', { glasses: 'round', glassesColour }))).size, 7)
  assert.equal(new Set(Object.keys(headphoneColours).map(headphonesColour => local(human({ hair: 'none', headphones: 'over-ear', headphonesColour }).root, 'Headphones').length)).size, 1)
})

test('both follow the head through the four actions and the turn of a posed head', () => {
  const { root } = human({ glasses: 'aviator', headphones: 'over-ear', skeleton: 'humanoid', hair: 'short' }), head = part(root, 'head')
  const actions = humanActions(root)
  assert.deepEqual(actions.map(a => a.name), ['Idle', 'Walk', 'Run', 'Sit'])
  const names = ['Glasses', 'Lenses', 'Headphones'], at = (mesh, i) => head.worldToLocal(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
  root.updateMatrixWorld(true)
  const rest = names.map(name => { const mesh = part(root, name); return [0, 90, 190].map(i => at(mesh, i)) }), start = head.getWorldPosition(new Vector3())
  let moved = 0
  const check = what => {
    root.updateMatrixWorld(true)
    names.forEach((name, n) => [0, 90, 190].forEach((i, k) => assert.ok(at(part(root, name), i).distanceTo(rest[n][k]) < 1e-5, name + ' ' + what)))
    moved = Math.max(moved, head.getWorldPosition(new Vector3()).distanceTo(start))
  }
  for (const action of actions) for (const t of [.2, .55, .9]) { action.sample(t*action.duration); check(action.name) }
  assert.ok(moved > .2)
  head.rotation.set(.3, .5, .1)
  check('turned')
})

function checkBandHair(root, detail, what) {
  const hair = part(root, 'Hair'), neck = part(root, 'neck').getWorldPosition(new Vector3())
  const hp = part(root, 'Headphones')
  hair.material.side = DoubleSide
  const { position, normal } = hp.geometry.attributes
  let inside = 0, seen = 0
  for (let i = 0; i < position.count; i += detail === 'low' ? 1 : 6) {
    const p = new Vector3().fromBufferAttribute(position, i), n = new Vector3().fromBufferAttribute(normal, i)
    if (p.z > neck.z || n.z > -.5) continue
    seen++
    if (new Raycaster(p.addScaledVector(n, .0005), n.negate(), 0, .012).intersectObject(hair).length) inside++
  }
  assert.ok(seen > 15 && inside/seen < .05, 'hair inside band ' + inside + '/' + seen + ' ' + what)
}

test('headphones round the neck clear the collar, chin and hair, fit with hats and follow upperChest', () => {
  const skinSurfs = ['Skin', 'Chest', 'Shoulders'], clothSurfs = ['Shirt', 'Tailoring', 'SportsTop']
  const worldTris = (root, names) => {
    const out = []
    for (const name of names) {
      const m = part(root, name)
      if (!m) continue
      const p = m.geometry.attributes.position, idx = m.geometry.index.array
      for (let i = 0; i < idx.length; i += 3) {
        const t = new Triangle(
          new Vector3().fromBufferAttribute(p, idx[i]).multiplyScalar(1000),
          new Vector3().fromBufferAttribute(p, idx[i+1]).multiplyScalar(1000),
          new Vector3().fromBufferAttribute(p, idx[i+2]).multiplyScalar(1000)
        )
        if (t.getArea() > 1e-6) out.push(t)
      }
    }
    return out
  }
  const cases = [
    { top: 't-shirt', hair: 'none' },
    { top: 'polo', hair: 'short', weight: 1, jaw: 1 },
    { top: 'button-up', hat: 'felt', hair: 'short', headLength: 1, age: 90 },
    { top: 'button-up', hat: 'party', figure: 0, weight: -1, height: 1.45, hair: 'bob' },
    { shirt: 'none', figure: 0, hair: 'loose' },
    { shirt: 'none', figure: 1, muscle: 1, height: 2.1, hair: 'none', detail: 'low' },
    { top: 't-shirt', figure: 0, hair: 'waves', hat: 'tuft' },
    { top: 't-shirt', figure: 0, hair: 'low-tail' },
    { top: 't-shirt', figure: 0, hair: 'plait', detail: 'low' },
    { top: 't-shirt', figure: 0, hair: 'high-tail', hat: 'foil' },
  ]
  for (const options of cases) {
    const { root } = human({ ...options, headphones: 'neck', skeleton: 'humanoid' }), what = JSON.stringify(options)
    root.updateMatrixWorld(true)
    const hp = part(root, 'Headphones'), pos = hp.geometry.attributes.position
    const body = worldTris(root, skinSurfs), cloth = worldTris(root, clothSurfs)
    let minGap = Infinity, minCloth = Infinity
    const hpVerts = []
    for (let i = 0; i < pos.count; i++) {
      const q = new Vector3().fromBufferAttribute(pos, i).multiplyScalar(1000)
      hpVerts.push(q)
      minGap = Math.min(minGap, outside(body, q))
      if (cloth.length) minCloth = Math.min(minCloth, Math.abs(outside(cloth, q)))
    }
    assert.ok(minGap > -.2, 'neck headphones in skin: ' + minGap + ' ' + what)
    assert.ok(minCloth > .15, 'neck headphones through cloth/collar: ' + minCloth + ' ' + what)
    // Clear of the chin in 3D.
    const neck = part(root, 'neck').getWorldPosition(new Vector3()).multiplyScalar(1000)
    const head = part(root, 'head').getWorldPosition(new Vector3()).multiplyScalar(1000)
    const sp = part(root, 'Skin').geometry.attributes.position
    let chinDist = Infinity
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i)*1000, y = sp.getY(i)*1000, z = sp.getZ(i)*1000
      if (Math.abs(x) < 48 && y > neck.y - 10 && y < head.y - 25 && z > neck.z + 30) {
        const c = new Vector3(x, y, z)
        for (let k = 0; k < hpVerts.length; k += 4) chinDist = Math.min(chinDist, c.distanceTo(hpVerts[k]))
      }
    }
    assert.ok(chinDist > 25, 'too close to chin: ' + chinDist + ' ' + what)
    // Hair does not poke forward through the inside of the band.
    if (['loose', 'waves', 'low-tail', 'plait'].includes(options.hair)) checkBandHair(root, options.detail, what)
  }
  // High vs low triangle budget and outward normals.
  const [high, low] = ['high', 'low'].map(detail => human({ headphones: 'neck', hair: 'none', detail }).root)
  const count = [high, low].map(root => part(root, 'Headphones').geometry.index.count/3)
  assert.ok(count[0] <= 5200 && count[1] < count[0]/2, 'neck headphones tris: ' + count)
  for (const root of [high, low]) {
    const { index, attributes: { position } } = part(root, 'Headphones').geometry, v = local(root, 'Headphones'), boss = Array.from({ length: position.count }, (_, i) => i)
    const find = i => { while (boss[i] !== i) i = boss[i] = boss[boss[i]]; return i }, seen = new Map()
    v.forEach((p, i) => { const key = p.toArray().map(x => Math.round(x*1e2)).join(); if (seen.has(key)) boss[find(i)] = find(seen.get(key)); else seen.set(key, i) })
    for (let i = 0; i < index.count; i += 3) for (const k of [1, 2]) boss[find(index.array[i+k])] = find(index.array[i])
    const volume = new Map(), edges = new Map()
    for (let i = 0; i < index.count; i += 3) for (const k of [0, 1, 2]) { const ends = [index.array[i+k], index.array[i+(k+1)%3]].map(j => v[j].toArray().map(x => Math.round(x*1e2)).join()), key = ends.sort().join(' '), edge = edges.get(key) ?? [0, index.array[i]]; edge[0]++; edges.set(key, edge) }
    const loose = new Set([...edges.values()].filter(([n]) => n === 1).map(([, i]) => find(i)))
    for (let i = 0; i < index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => v[index.array[i+k]]), key = find(index.array[i]); volume.set(key, (volume.get(key) ?? 0) + a.dot(b.clone().cross(c))/6) }
    const outer = [...loose].filter(key => volume.get(key) > 0).length
    assert.deepEqual([outer, loose.size - outer], [2, 2], 'neck headphones shells')
    assert.equal([...volume].filter(([key, x]) => x < 0 && !loose.has(key)).length, 0, 'neck headphones faces inward')
  }
  // Follows upperChest in all four actions, and stays still when only the head turns.
  const { root } = human({ headphones: 'neck', hat: 'felt', skeleton: 'humanoid', hair: 'short' }), uc = part(root, 'upperChest'), hp = part(root, 'Headphones')
  const actions = humanActions(root), at = i => uc.worldToLocal(hp.getVertexPosition(i, new Vector3()).applyMatrix4(hp.matrixWorld))
  root.updateMatrixWorld(true)
  const rest = [0, 80, 200].map(at)
  for (const action of actions) for (const t of [.2, .55, .9]) {
    action.sample(t*action.duration); root.updateMatrixWorld(true)
    rest.forEach((p, k) => assert.ok(at([0, 80, 200][k]).distanceTo(p) < 1e-5, action.name))
  }
  part(root, 'head').rotation.set(.3, .5, .1)
  root.updateMatrixWorld(true)
  rest.forEach((p, k) => assert.ok(at([0, 80, 200][k]).distanceTo(p) < 1e-5, 'head turn'))
})

test('a GLB keeps the glasses, the see-through lenses and the headphones', async () => {
  installCanvas()
  const { root } = human({ glasses: 'round', glassesColour: 'gold', lenses: 'dark', headphones: 'over-ear', skeleton: 'humanoid', detail: 'low' })
  const data = await new GLTFExporter().parseAsync(root, { binary: true }), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(data, '')
  for (const name of ['Glasses', 'Lenses', 'Headphones']) {
    const mesh = part(scene, name)
    assert.ok(mesh.isSkinnedMesh, name)
    assert.deepEqual(mesh.geometry.attributes.position.array, part(root, name).geometry.attributes.position.array)
  }
  const { material } = part(scene, 'Lenses')
  assert.ok(material.transparent && Math.abs(material.opacity - .9) < 1e-6 && material.side === DoubleSide)
  assert.equal(part(scene, 'Glasses').material.metalness, 1)
  assert.ok(part(scene, 'Headphones').material.metalness < .1)
})

test('the catalog offers the same choices as the generator', () => {
  const { parameters: p } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.human
  assert.deepEqual([p.glasses.enum, p.glassesColour.enum, p.headphones.enum, p.headphonesColour.enum], [glassesShapes, Object.keys(frameColours), headphoneShapes, Object.keys(headphoneColours)])
})

test('children use the same headphone options and reserve the crown for one band or hat', () => {
  const { child: kids, human: adults } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes
  for (const key of ['headphones', 'headphonesColour', 'hat']) assert.deepEqual(kids.parameters[key], adults.parameters[key])
  for (const hat of kids.parameters.hat.enum.slice(1)) assert.throws(() => child({ hat, headphones: 'over-ear' }), /Choose headphones or a hat/)
  assert.equal(part(child().root, 'Headphones'), undefined)
})

test('child headphones fit ears or collars and stay attached through actions and GLB export', async () => {
  installCanvas()
  const looks = [
    { age: 4, height: 1, weight: -1, hair: 'loose', glasses: 'round', top: 'button-up' },
    { age: 9, hair: 'bob', glasses: 'square', top: 'hoodie' },
    { age: 14, height: 1.6, weight: 1, hair: 'waves', glasses: 'aviator', top: 'button-up', jacket: 'blazer' },
    { age: 14, height: 1.85, hair: 'waves', glasses: 'round', top: 'button-up' }
  ]
  for (const look of looks) for (const detail of ['high', 'low']) for (const headphones of ['over-ear', 'neck']) {
    const over = headphones === 'over-ear', what = [look.age, detail, headphones].join(' ')
    const { root } = child({ ...look, detail, headphones, headphonesColour: 'red', skeleton: 'humanoid', hat: over ? 'none' : 'felt' })
    const hp = part(root, 'Headphones'), points = local(root, 'Headphones'), skin = triangles(root, 'Skin', -300)
    const gaps = points.map(p => outside(skin, p)), lenses = triangles(root, 'Lenses')
    assert.ok(points.every(p => p.toArray().every(Number.isFinite) && Math.abs(outside(lenses, p)) > 2), what)
    if (over) {
      assert.ok(Math.min(...gaps) > -2.5, 'foam ' + what)
      for (const side of [-1, 1]) {
        const pads = points.filter((p, i) => p.x*side > 0 && p.y < 40 && Math.abs(gaps[i]) < 1.2)
        assert.ok(pads.length > 20, 'pad contact ' + what)
      }
    } else {
      const collar = ['Shirt', 'Tailoring'].flatMap(name => triangles(root, name, -300))
      const cloth = points.map(p => Math.abs(outside(collar, p)))
      assert.ok(Math.min(...gaps) > -.2, 'neck ' + what)
      assert.ok(Math.min(...cloth) > .15 && Math.min(...cloth) < 2, 'collar ' + Math.min(...cloth) + ' ' + what)
      // Loose ends fall behind the padding without splaying out over the shoulders.
      const width = Math.max(...local(root, 'Hair').map(p => Math.abs(p.x)))
      assert.ok(width < 110, 'hair width ' + width + ' ' + what)
      checkBandHair(root, detail, what)
    }
    const bone = part(root, over ? 'head' : 'upperChest')
    const at = i => bone.worldToLocal(hp.getVertexPosition(i, new Vector3()).applyMatrix4(hp.matrixWorld))
    const sample = [0, Math.floor(points.length/3), points.length - 1], rest = sample.map(at)
    for (const action of humanActions(root, { seat: look.age === 4 ? .28 : look.age === 9 ? .36 : .44 })) {
      action.sample(action.duration * (action.name === 'Sit' ? 1 : .25))
      root.updateMatrixWorld(true)
      sample.forEach((i, j) => assert.ok(at(i).distanceTo(rest[j]) < 1e-5, action.name + ' ' + what))
      action.reset()
    }
    if (look.age !== 9) continue
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    const loaded = part(scene, 'Headphones')
    assert.ok(loaded.isSkinnedMesh)
    assert.equal(loaded.skeleton.bones[loaded.geometry.attributes.skinIndex.getX(0)].name, bone.name)
    assert.deepEqual(loaded.geometry.attributes.position.array, hp.geometry.attributes.position.array)
  }
})
