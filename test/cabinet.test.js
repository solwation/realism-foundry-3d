import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Raycaster, Vector3 } from 'three'
import { cabinet, openPart, slideDoor } from '../src/cabinet.js'

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, a + ' vs ' + b)
const hits = (root, from, way, far) => { root.updateWorldMatrix(true, true); return new Raycaster(new Vector3(...from), new Vector3(...way), 0, far).intersectObject(root, true) }

test('a cabinet has the size asked for and stands on the floor', () => {
  for (const options of [{}, { detail: 'low' }, { width: .82, height: .8, doors: 'glass', shelves: 1, colour: 'darkOak' }, { width: 1.6, depth: .45, height: 2, doors: 'wood,wood', shelves: 5, colour: 'white' }]) {
    const { root, doors, shelves, footprint } = cabinet(options), { width = 2.451, depth = .37, height = 1.2, doors: kinds = 'wood,glass,wood', shelves: count = 2 } = options
    const box = new Box3().setFromObject(root, true), n = kinds.split(',').length
    near(box.min.y, 0); near(box.max.y, height); near(box.max.z - box.min.z, depth); near(box.max.x - box.min.x, width, .002)
    assert.equal(doors.length, 2*n); assert.equal(shelves.length, n*(count + 1))
    assert.deepEqual(footprint, { x0: -width/2, x1: width/2, z0: -depth/2, z1: depth/2 })
  }
})

test('each door slides past the other, stays in its opening and uncovers half of it', () => {
  for (const detail of ['low', 'high']) {
    const { root, doors, shelves } = cabinet({ detail })
    for (const [i, door] of doors.entries()) {
      const { x: [from, to], y } = shelves[door.userData.section*3], mine = () => new Box3().setFromObject(door, true)
      const at = i % 2 ? to - .1 : from + .1, seen = () => hits(root, [at, y + .1, 1], [0, 0, -1], 2).filter(h => h.object.parent === door).length
      assert.ok(seen())
      slideDoor(root, i, 1)
      assert.equal(seen(), 0)
      assert.ok(mine().min.x > from - 1e-6 && mine().max.x < to + 1e-6)
      // The pair never meets.
      const other = new Box3().setFromObject(doors[i % 2 ? i - 1 : i + 1], true)
      assert.ok(!mine().intersectsBox(other))
      slideDoor(root, i, 0)
      near(i % 2 ? mine().max.x : mine().min.x, i % 2 ? to : from, 1e-6)
    }
  }
})

test('things stand on every shelf behind the doors, with the height above it free', () => {
  const { root, doors, shelves } = cabinet()
  for (const door of doors) door.visible = false
  for (const { y, x, z, room } of shelves) for (const px of [x[0] + .01, (x[0] + x[1])/2, x[1] - .01]) for (const pz of [z[0] + .003, 0, z[1] - .003]) {
    const solid = h => h.object.visible && !/^Door/.test(h.object.parent.name)
    near(hits(root, [px, y + .05, pz], [0, -1, 0], .2).filter(solid)[0].point.y, y, 1e-5)
    near(hits(root, [px, y + .001, pz], [0, 1, 0], 1).filter(solid)[0].point.y, y + room, 1e-4)
  }
  // Nothing on a shelf reaches the doors.
  const rear = Math.min(...doors.map(door => new Box3().setFromObject(door, true).min.z))
  for (const { z } of shelves) assert.ok(z[1] < rear)
})

test('only glazed doors can be seen through', () => {
  const { root, shelves } = cabinet()
  const through = k => { const { x: [a, b], y, room } = shelves[3*k + 1]; return hits(root, [a + (b - a)*.25, y + room/2, 1], [0, 0, -1], 2)[0].object.material.name }
  assert.deepEqual([0, 1, 2].map(through), ['Wood', 'Glass', 'Wood'])
})

const sideboard = { width: 1.6, depth: .4, height: .8, plinth: .19, doors: 'wood,glass,wood', shelves: 1, bare: 2, opening: 'hinge', base: 'legs' }
test('a sideboard stands on legs, and its doors swing clear of each other', () => {
  for (const detail of ['low', 'high']) for (const options of [{}, { base: 'plinth' }, { width: .6, doors: 'wood' }, { width: 2.451 }]) {
    const { root, doors, shelves } = cabinet({ ...sideboard, detail, bare: options.doors ? 0 : 2, ...options }), box = new Box3().setFromObject(root, true)
    near(box.min.y, 0); near(box.max.y, .8); near(box.max.z - box.min.z, .4); near(box.max.x - box.min.x, options.width ?? 1.6)
    // Air under the body on legs, seen from the front between them.
    assert.equal(hits(root, [0, .1, 1], [0, 0, -1], 2).length > 0, options.base === 'plinth')
    if (!options.doors) assert.deepEqual(shelves.map(s => s.section), [0, 0, 1, 2, 2])
    for (const i of doors.keys()) slideDoor(root, i, 1)
    for (const { x, y, z } of shelves) {
      const found = hits(root, [(x[0] + x[1])/2, y + .1, 1], [0, 0, -1], 2)
      assert.ok(found[0].point.z < z[0] + .001, 'the way in is free')
    }
    const open = doors.map(door => new Box3().setFromObject(door, true))
    for (const [i, a] of open.entries()) for (const b of open.slice(i + 1)) assert.ok(!a.intersectsBox(b))
    for (const i of doors.keys()) slideDoor(root, i, 0)
    near(new Box3().setFromObject(root, true).max.z, .2)
  }
})

const kinds = {
  openBay: {"width":1.62,"depth":0.44,"height":0.7,"plinth":0.22,"doors":"wood,wood,open","shelves":1,"opening":"hinge","look":"cover","base":"legs","hinges":"lrr"},
  drawers: {"width":1.8,"depth":0.42,"height":0.75,"plinth":0.24,"doors":"wood,wood,drawers,wood","shelves":1,"opening":"hinge","look":"shadow","base":"squareLegs","hinges":"lrlr"},
  display: {"width":1.05,"depth":0.436,"height":1.66,"plinth":0.3,"doors":"wood,glass","shares":"4,7","shelves":3,"opening":"hinge","look":"cover","base":"legs","hinges":"lr"}
}
test('covering and shadow fronts keep the size, and every room can be reached', () => {
  for (const [name, options] of Object.entries(kinds)) for (const detail of ['low', 'high']) {
    const { root, doors, drawers, shelves } = cabinet({ ...options, detail }), box = new Box3().setFromObject(root, true)
    near(box.min.y, 0); near(box.max.y, options.height); near(box.max.z - box.min.z, options.depth, .0011); near(box.max.x - box.min.x, options.width, .0011)
    assert.deepEqual([doors.length, drawers.length, shelves.length], { openBay: [2, 0, 6], drawers: [3, 2, 4], display: [2, 0, 8] }[name])
    const all = [...doors, ...drawers.map(d => d.node)], closed = all.map(node => new Box3().setFromObject(node, true))
    for (const [i, a] of closed.entries()) for (const b of closed.slice(i + 1)) assert.ok(!a.intersectsBox(b), name + ' closed')
    for (const node of all) openPart(root, node.name, 1)
    for (const { x, y, z, room } of shelves) for (const part of [.3, .7]) {
      const found = hits(root, [x[0] + (x[1] - x[0])*part, y + room*.4, 1], [0, 0, -1], 2).filter(h => h.object.parent === root)
      assert.ok(found[0].point.z < z[0] + .001, name + ' is open to the back')
      near(hits(root, [x[0] + (x[1] - x[0])*part, y + .02, 0], [0, -1, 0], .1)[0].point.y, y, 1e-5)
    }
    const open = all.map(node => new Box3().setFromObject(node, true))
    for (const [i, a] of open.entries()) for (const b of open.slice(i + 1)) assert.ok(!a.intersectsBox(b), name + ' open')
  }
})

test('things lie on the bottom of a drawer', () => {
  const { root, drawers } = cabinet(kinds.drawers)
  for (const { node, travel, space: { x, y, z } } of drawers) {
    openPart(root, node.name, 1); near(node.position.z, travel)
    for (const px of [x[0] + .005, x[1] - .005]) for (const pz of [z[0] + .005, z[1] - .005]) near(hits(node, [px, y[1], pz + travel], [0, -1, 0], .5)[0].point.y, y[0], 1e-5)
  }
})

test('sliding doors leave out what only hinged doors have', () => {
  const made = options => { const found = []; cabinet({ detail: 'low', ...options }).root.traverse(o => o.isMesh && found.push([...o.geometry.attributes.position.array])); return found }, plain = made({})
  for (const options of [{ base: 'legs' }, { look: 'shadow' }, { shares: '1,2,1' }, { hinges: 'lrl' }]) assert.deepEqual(made(options), plain)
})

test('a cabinet refuses what it cannot build', () => {
  for (const options of [{ width: 5 }, { depth: .1 }, { height: 3 }, { plinth: 0 }, { doors: 'steel' }, { doors: 'wood,' }, { doors: 'wood', width: 2 }, { doors: 'wood,glass,wood', width: 1.2 }, { shelves: 1.5 }, { shelves: 5, height: .8 }, { opening: 'push' }, { look: 'bold' }, { base: 'wheels' }, { doors: 'open' }, { ...sideboard, hinges: 'lx' }, { ...sideboard, hinges: 'l' }, { ...sideboard, shares: '1,9,1' }, { ...sideboard, shares: '1,2' }, { bare: 4 }, { ...sideboard, width: 3 }, { colour: 'toString' }, { detail: 'medium' }]) assert.throws(() => cabinet(options), RangeError, JSON.stringify(options))
  const { root } = cabinet({ detail: 'low' })
  assert.throws(() => openPart(root, 'Drawer1', 1), RangeError)
  for (const [i, amount] of [[6, 0], [-1, 0], [.5, 0], [0, 2]]) assert.throws(() => slideDoor(root, i, amount), RangeError)
})

test('each triangle of an eased edge has one normal, so that edge smoothing gives no dark dots', () => {
  const { root } = cabinet(), a = new Vector3(), b = new Vector3()
  let bent = 0
  root.traverse(({ isMesh, name, geometry }) => {
    if (!isMesh || !name.endsWith('Wood')) return
    const { index, attributes: { normal } } = geometry
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(normal, index.getX(i))
      for (const k of [1, 2]) if (a.dot(b.fromBufferAttribute(normal, index.getX(i + k))) < .9) bent++
    }
  })
  assert.equal(bent, 0)
})
