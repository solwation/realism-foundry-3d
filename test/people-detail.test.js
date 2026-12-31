import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Vector3 } from 'three'
import { human, humanActions } from '../src/people.js'

const part = (root, name) => root.getObjectByName(name).geometry
const count = root => root.children.reduce((sum, mesh) =>
  mesh.isMesh && mesh.name !== 'Seat' ? sum + mesh.geometry.index.count/3 : sum, 0)
const bounds = root => new Box3().setFromObject(root, true)

test('room detail is opt-in and budgets a dressed guest including hair and facial hair', () => {
  for (const bad of [false, null, 'room', 'medium']) assert.throws(() => human({ detail: bad }), RangeError)
  assert.throws(() => human({ detail: 'low', shoeDetail: 'unknown' }), RangeError)
  const guest = { hairDetail: 'low', shoeDetail: 'low', stand: 'seat', hold: 'right', beard: 'full' }
  const old = human(guest).root, high = human({ ...guest, detail: 'high' }).root
  assert.ok(count(old) > 45000)
  for (const { name, geometry } of old.children) if (geometry) {
    assert.deepEqual(part(high, name).index.array, geometry.index.array)
    assert.deepEqual(part(high, name).attributes.position.array, geometry.attributes.position.array)
  }
  for (const options of [{}, guest, { figure: 0, hair: 'waves', top: 'button-up', pattern: 'checks' },
    { hair: 'curly', top: 'polo', beard: 'goatee', shoeStyle: 'trainers' }]) {
    const { root } = human({ ...options, detail: 'low' })
    assert.ok(count(root) < 8000, JSON.stringify(options) + ' ' + count(root))
    for (const mesh of root.children) if (mesh.isMesh) {
      const { index, attributes } = mesh.geometry
      assert.ok(index.array.every(i => i < attributes.position.count))
      for (const a of Object.values(attributes)) {
        assert.equal(a.count, attributes.position.count)
        assert.ok(a.array.every(Number.isFinite))
      }
    }
  }
})

test('room vertices keep the same correspondence, stature, eyes and joint weights across builds', () => {
  const options = { detail: 'low', skeleton: 'humanoid', hair: 'none' }
  const ref = human(options).root
  for (const body of [{ height: 1.45, figure: 0, shoes: 'none' }, { height: 2.1, weight: 1, muscle: -1 },
    { height: 1.62, figure: .5, weight: -1, age: 90 }]) {
    const { root } = human({ ...options, ...body })
    const skin = root.getObjectByName('Skin')
    assert.ok(Math.abs(bounds(root).min.y) < 1e-5)
    assert.ok(Math.abs(bounds(skin).max.y - body.height) < 1e-5)
    const eyes = part(root, 'Eyes').attributes.position, pupils = eyes.getX(0) - eyes.getX(eyes.count/2)
    assert.ok(pupils > .05 && pupils < .08)
    for (const name of ['Skin', 'Shirt', 'Trousers']) {
      const g = part(root, name), other = part(ref, name)
      assert.deepEqual(g.index.array, other.index.array)
      for (const key of ['skinIndex', 'skinWeight']) assert.deepEqual(g.attributes[key].array, other.attributes[key].array)
      assert.ok(g.attributes.skinWeight.normalized)
    }
  }
})

// The left and right of a face are mirror images. Cut apart, one side of it drooped (#174).
test('the room face keeps the same places on both sides, with no gap down the middle', () => {
  for (const options of [{}, { shirt: 'none', trousers: 'none' }]) {
    const skin = part(human({ detail: 'low', hair: 'none', ...options }).root, 'Skin'), at = skin.attributes.position
    const kept = [...new Set(skin.index.array)].map(i => new Vector3().fromBufferAttribute(at, i)), top = Math.max(...kept.map(p => p.y))
    const face = kept.filter(p => p.y > top - .23 && p.z > .04), other = new Vector3()
    assert.ok(face.length > 500)
    for (const p of face) assert.ok(face.some(q => q.distanceTo(other.set(-p.x, p.y, p.z)) < .0005), 'alone at ' + p.toArray())
    // Every edge has two triangles, but for those round the neck or the wrists.
    const place = i => [at.getX(i), at.getY(i), at.getZ(i)].map(v => v.toFixed(5)).join(), edges = new Map()
    for (let i = 0; i < skin.index.count; i += 3) for (let k = 0; k < 3; k++) {
      const pair = [skin.index.getX(i+k), skin.index.getX(i + (k+1)%3)], key = pair.map(place).sort().join('|')
      edges.set(key, [...edges.get(key) ?? [], pair])
    }
    for (const [[a, b], ...more] of edges.values()) {
      assert.ok(more.length < 2)
      if (!more.length) assert.ok(at.getY(a) < top - .23 && at.getY(b) < top - .23, 'open at ' + place(a))
    }
  }
})

// Points of the trousers that lie above the hem of the shirt as the figure is built, as [corners, shares].
function underHem(root) {
  const shirt = part(root, 'Shirt'), legs = part(root, 'Trousers'), open = new Map(), at = legs.attributes.position, s = shirt.attributes.position
  for (let i = 0; i < shirt.index.count; i += 3) for (let k = 0; k < 3; k++) {
    const pair = [shirt.index.getX(i+k), shirt.index.getX(i + (k+1)%3)].sort((a, b) => a - b), key = pair.join()
    open.set(key, open.has(key) ? null : pair)
  }
  const rim = [...open.values()].filter(Boolean).flat(), lowest = Math.min(...rim.map(i => s.getY(i))), hem = rim.filter(i => s.getY(i) < lowest + .1)
  const over = p => p.y - s.getY(hem.reduce((a, b) => Math.hypot(s.getX(b) - p.x, s.getZ(b) - p.z) < Math.hypot(s.getX(a) - p.x, s.getZ(a) - p.z) ? b : a))
  const points = [], { index } = legs
  for (let i = 0; i < index.count; i += 3) for (const share of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1/3, 1/3, 1/3]]) {
    const corners = [0, 1, 2].map(k => index.getX(i+k)), p = new Vector3()
    corners.forEach((v, k) => p.addScaledVector(new Vector3().fromBufferAttribute(at, v), share[k]))
    if (p.y > lowest && over(p) > .004) points.push([corners, share])
  }
  return points
}

// How far these points stand outside the shirt, along the normal of the trousers. The shirt further in than
// 30 mm is its other side, seen past a bent thigh.
function outside(root, points) {
  root.updateMatrixWorld(true)
  const [shirt, legs] = ['Shirt', 'Trousers'].map(name => {
    const mesh = root.getObjectByName(name)
    return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
  })
  const cloth = part(root, 'Shirt').index.array, index = part(root, 'Trousers').index.array, normals = legs.map(() => new Vector3()), faces = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index.subarray(i, i+3), n = legs[b].clone().sub(legs[a]).cross(legs[c].clone().sub(legs[a]))
    for (const v of [a, b, c]) normals[v].add(n)
  }
  for (const n of normals) n.normalize()
  for (let i = 0; i < cloth.length; i += 3) {
    const [a, b, c] = [...cloth.subarray(i, i+3)].map(v => shirt[v])
    faces.push([a, b.clone().sub(a), c.clone().sub(a)])
  }
  let worst = 0
  for (const [corners, share] of points) {
    const p = new Vector3(), n = new Vector3(), h = new Vector3(), o = new Vector3(), r = new Vector3()
    corners.forEach((v, k) => { p.addScaledVector(legs[v], share[k]); n.addScaledVector(normals[v], share[k]) })
    n.normalize()
    let near = Infinity
    for (const [a, e, f] of faces) {
      const det = e.dot(h.crossVectors(n, f)), u = o.subVectors(p, a).dot(h)/det
      if (!(u >= 0 && u <= 1)) continue
      const v = n.dot(r.crossVectors(o, e))/det, t = f.dot(r)/det
      if (v >= 0 && u + v <= 1 && Math.abs(t) < Math.abs(near)) near = t
    }
    if (near > -.03) worst = Math.max(worst, -near)
  }
  return worst
}

// Area in mm² that has turned inside out at the hips, away from the crease of the lap.
function turnedHips(root) {
  const mesh = root.getObjectByName('Trousers'), { index, attributes: { position, normal } } = mesh.geometry
  let area = 0
  for (let i = 0; i < index.count; i += 3) {
    const face = [0, 1, 2].map(k => index.getX(i+k))
    if (!face.every(v => Math.abs(position.getX(v)) > .1) || face.every(v => position.getZ(v) > .08)) continue
    const [a, b, c] = face.map(v => mesh.getVertexPosition(v, new Vector3())), out = new Vector3()
    for (const [k, v] of face.entries()) {
      const rest = new Vector3().fromBufferAttribute(position, v).addScaledVector(new Vector3().fromBufferAttribute(normal, v), .001)
      out.add(mesh.applyBoneTransform(v, rest).sub([a, b, c][k]).normalize())
    }
    const n = b.sub(a).cross(c.sub(a))
    if (n.dot(out) < 0) area += n.length()/2*1e6
  }
  return area
}

test('the hem of the shirt covers the coarse trousers, standing and in every action', () => {
  const bodies = [['t-shirt', {}], ['polo', { figure: 1, weight: -1, muscle: -1 }], ['button-up', { figure: 0, weight: 1, muscle: 1 }],
    ['t-shirt', { figure: 1, weight: 1, muscle: 1 }], ['polo', { figure: 0, weight: -1, muscle: -1 }], ['button-up', { weight: -1 }]]
  for (const [top, body] of bodies) {
    const { root } = human({ detail: 'low', skeleton: 'humanoid', hair: 'none', top, ...body }), points = underHem(root)
    // Enough of the trousers is left under the shirt to close the gap.
    assert.ok(points.length > 200, top)
    const check = pose => { const d = outside(root, points); assert.ok(d < .004, `${top} ${JSON.stringify(body)} ${pose}: ${(d*1000).toFixed(1)} mm`) }
    check('standing')
    for (const action of humanActions(root)) for (const t of action.name === 'Sit' ? [1] : action.name === 'Idle' ? [.3] : [0, .25, .5, .75]) {
      action.sample(action.duration*t)
      check(action.name + ' ' + t)
      if (action.name === 'Sit') assert.ok(turnedHips(root) < 400, `${top} ${JSON.stringify(body)}: ${turnedHips(root).toFixed()} mm² of the hips inside out`)
    }
  }
  // Without a shirt the waistband stays where high detail has it.
  const [low, high] = ['low', 'high'].map(detail => bounds(human({ detail, shirt: 'none' }).root.getObjectByName('Trousers')).max.y)
  assert.ok(Math.abs(low - high) < 1e-4)
})

test('room detail retains the closed opaque undergarments', () => {
  const { root } = human({ figure: 0, detail: 'low', shirt: 'none', trousers: 'none', shoes: 'none' })
  for (const name of ['SportsTop', 'Briefs']) {
    const { material, geometry } = root.getObjectByName(name)
    assert.equal(material.transparent, false)
    const edges = new Set(), index = geometry.index.array
    for (let i = 0; i < index.length; i += 3) for (let j = 0; j < 3; j++) {
      const a = index[i+j], b = index[i+(j+1)%3]
      if (!edges.delete(b + ',' + a)) edges.add(a + ',' + b)
    }
    assert.equal(edges.size, 0)
  }
})
