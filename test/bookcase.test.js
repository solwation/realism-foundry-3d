import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Raycaster, Vector3 } from 'three'
import { bookcase } from '../src/bookcase.js'

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, a + ' vs ' + b)
const hits = (root, from, way, far) => { const ray = new Raycaster(new Vector3(...from), new Vector3(...way), 0, far); return ray.intersectObject(root, true) }

test('a bookcase has the size asked for and stands on the floor', () => {
  for (const options of [{}, { detail: 'low' }, { width: 1, depth: .3, height: 2.1, shelves: 6, colour: 'oak' }, { width: .35, height: .9, shelves: 2, colour: 'white' }]) {
    const { root, shelves, footprint } = bookcase(options), { width = .62, depth = .24, height = 1.65 } = options, box = new Box3().setFromObject(root, true)
    near(box.min.y, 0); near(box.max.y, height); near(box.max.z - box.min.z, depth); near(box.max.x - box.min.x, width, .002)
    assert.equal(shelves.length, options.shelves ?? 5)
    assert.deepEqual(footprint, { x0: -width/2, x1: width/2, z0: -depth/2, z1: depth/2 })
  }
})

test('things stand on every shelf, with the height above it free', () => {
  for (const detail of ['low', 'high']) {
    const { root, shelves } = bookcase({ detail })
    root.updateWorldMatrix(true, true)
    for (const { y, x, z, room } of shelves) for (const px of [x[0] + .01, 0, x[1] - .01]) for (const pz of [z[0] + .002, 0, z[1] - .002]) {
      near(hits(root, [px, y + .05, pz], [0, -1, 0], .2)[0].point.y, y, 1e-5)
      const over = hits(root, [px, y + .001, pz], [0, 1, 0], 1)
      if (room < 1) near(over[0].point.y, y + room, 1e-4); else assert.equal(over.length, 0)
    }
  }
})

test('the backs close the bays they are asked for', () => {
  const closed = backs => { const { root, shelves } = bookcase({ backs }); root.updateWorldMatrix(true, true); return shelves.slice(0, -1).map(({ y, room }) => hits(root, [.05, y + room*.3, 1], [0, 0, -1], 3).length > 0) }
  assert.deepEqual(closed('ends'), [true, false, false, true])
  assert.deepEqual(closed('all'), [true, true, true, true])
  assert.deepEqual(closed('none'), [false, false, false, false])
})

test('a bookcase refuses what it cannot build', () => {
  for (const options of [{ width: 2 }, { depth: .1 }, { height: 3 }, { shelves: 1 }, { shelves: 2.5 }, { height: .6 }, { height: .9, shelves: 8 }, { backs: 'some' }, { colour: 'toString' }, { detail: 'medium' }]) assert.throws(() => bookcase(options), RangeError)
})
