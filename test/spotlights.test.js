import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { spotlights, aimSpot, spotBeams } from '../src/spotlights.js'

const near = (x, y, by = 1e-5) => assert.ok(Math.abs(x - y) < by, [x, y].join(' vs '))
const box = o => { o.updateWorldMatrix(true, true); return new Box3().setFromObject(o, true) }

test('the bar hangs from the ceiling at the size asked for', () => {
  for (const options of [{}, { detail: 'low' }, { length: 2, spots: 8 }, { length: .5, spots: 2, metal: 'white' }]) {
    const { root } = spotlights({ ...options, pose: 'down' }), { min, max } = box(root), { length = .8, spots = 4 } = options
    near(max.x - min.x, length); near(max.z - min.z, .125); near(max.y, 0); near(min.y, -.17)
    assert.equal(spotBeams(root).length, spots)
  }
})

test('normals and positions are finite and normals have length one', () => {
  for (const detail of ['low', 'high']) spotlights({ detail }).root.traverse(o => {
    if (!o.isMesh) return
    const { position, normal } = o.geometry.attributes, n = new Vector3()
    assert.ok(position.array.every(Number.isFinite), o.name)
    for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1, 1e-3)
  })
})

test('a beam leaves the lens the way the spot points, at any turn and tilt', () => {
  const { root, aim, beams } = spotlights({ detail: 'low' })
  aim(0, { turn: 0, tilt: 90 }); aim(1, { turn: 90, tilt: 90 }); aim(2, { tilt: 0 })
  for (const [i, want] of [[0, [0, 0, 1]], [1, [1, 0, 0]], [2, [0, -1, 0]]]) beams()[i].direction.forEach((v, k) => near(v, want[k]))
  for (const [turn, tilt] of [[0, 0], [33, 45], [200, 90], [-70, 62]]) {
    aim(3, { turn, tilt })
    root.updateWorldMatrix(true, true)
    const { position, direction } = beams()[3], way = new Vector3(...direction)
    // Look back into the housing from outside. The glass is the first thing hit.
    const eye = new Vector3(...position).addScaledVector(way, .5)
    const [hit] = new Raycaster(eye, way.clone().negate()).intersectObject(root, true)
    assert.equal(hit.object.name, 'Lens4'); near(hit.distance, .5, .003)
  }
})

test('the housing clears the bar and its stem at every tilt', () => {
  const { root } = spotlights({ detail: 'high' }), head = root.getObjectByName('Head1'), stem = root.getObjectByName('Spot1')
  const p = new Vector3()
  for (let tilt = 0; tilt <= 90; tilt += 5) {
    aimSpot(root, 0, { turn: 0, tilt })
    root.updateWorldMatrix(true, true)
    const inverse = stem.matrixWorld.clone().invert()
    head.traverse(o => {
      if (!o.isMesh || !/Coat/.test(o.name)) return
      for (let i = 0; i < o.geometry.attributes.position.count; i++) {
        p.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld)
        assert.ok(p.y < -.057, 'bar at ' + tilt)
        p.applyMatrix4(inverse)
        assert.ok(p.y < 0 || Math.hypot(p.x, p.z) > .0042, 'stem at ' + tilt)
      }
    })
  }
})

test('wrong options and aims are refused', () => {
  for (const bad of [{ length: .4 }, { spots: 1 }, { spots: 2.5 }, { length: .5, spots: 5 }, { metal: 'gold' }, { pose: 'up' }, { colour: 'red' }, { glow: 2 }, { detail: 'mid' }])
    assert.throws(() => spotlights(bad), RangeError)
  const { aim } = spotlights({ detail: 'low' })
  for (const args of [[4, { turn: 0 }], [0, { tilt: 120 }], [0, { turn: NaN }]]) assert.throws(() => aim(...args), RangeError)
})
