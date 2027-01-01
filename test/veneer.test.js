import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, BoxGeometry, Vector3 } from 'three'
import { grainUv, moulding, veneer, VENEER } from '../src/veneer.js'
import { counterFront } from '../src/joinery.js'
import { slab } from '../src/slab.js'
import { fridge, glassShelf } from '../src/storage.js'

const near = (a, b, e = 1e-5) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b)
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length

test('the grain meets itself lengthwise and runs along the picture', () => {
  for (const low of [false, true]) {
    const { width, height, data } = veneer({ low }).map.image, at = (x, y) => data[4 * (y * width + x)]
    const rows = Array.from({ length: height - 1 }, (_, y) => y), step = (x, next) => mean(rows.map(y => Math.abs(at(x, y) - at(next, y))))
    // The step over the edge is like any other step.
    const inside = Array.from({ length: width - 1 }, (_, x) => step(x, x + 1))
    assert.ok(step(width - 1, 0) < 1.1 * Math.max(...inside), step(width - 1, 0) + ' at the edge')
    const metre = [VENEER[0] / width, VENEER[1] / height], reach = Math.max(1, Math.round(metre[0] / metre[1]))
    const across = mean(rows.slice(0, height - reach).map(y => Math.abs(at(9, y) - at(9, y + reach))))
    assert.ok(mean(inside) < across, mean(inside) + ' along, ' + across + ' across')
  }
  // Each model gets a copy to work on.
  const first = veneer(), second = veneer()
  first.map.image.data.fill(0)
  assert.ok(second.map.image.data.some(n => n > 200 && n < 255))
})

test('a part is mapped along its own grain, in metres and inside one sheet', () => {
  for (const along of ['x', 'y', 'z']) for (const seed of [0, 1, 7, 40]) {
    const g = grainUv(new BoxGeometry(.5, .3, .2).translate(3, -2, 9), along, seed), { position: p, normal: n, uv } = g.attributes
    const axis = 'xyz'.indexOf(along)
    for (let i = 0; i < p.count; i += 4) {
      if (Math.abs(n.getComponent(i, axis)) > .5) continue
      for (let k = i + 1; k < i + 4; k++) near(Math.abs(uv.getX(k) - uv.getX(i)) * VENEER[0], Math.abs(p.getComponent(k, axis) - p.getComponent(i, axis)))
    }
    for (let i = 0; i < p.count; i++) assert.ok(uv.getY(i) > -1e-6 && uv.getY(i) < 1 + 1e-6)
  }
})

test('chosen sides of a moulding are those of the whole', () => {
  const profile = [[0, 0], [.01, -.02], [.03, -.01]], whole = [...moulding(1, .6, profile).attributes.position.array]
  assert.deepEqual([0, 1, 2, 3].flatMap(side => [...moulding(1, .6, profile, [side]).attributes.position.array]), whole)
})

test('the brass of a front is brushed along each strip', () => {
  const { position, uv } = counterFront({ fittings: 'lines' }).root.getObjectByName('Fittings').geometry.attributes
  for (let i = 0; i < position.count; i += 3) for (const k of [i + 1, i + 2]) {
    // On the long faces the picture follows the height and nothing else.
    if (Math.abs(position.getY(k) - position.getY(i)) > .1) near(Math.abs(uv.getX(k) - uv.getX(i)), 1.5 * Math.abs(position.getY(k) - position.getY(i)))
  }
})

test('varnish is a clear coat, and rings are in the coat', () => {
  for (const { root } of [slab({ finish: 'varnish' }), counterFront(), fridge(), glassShelf()]) {
    const coats = new Set()
    root.traverse(m => { if (m.material?.clearcoat) coats.add(m.material) })
    assert.equal(coats.size, 1)
    for (const coat of coats) assert.ok(coat.clearcoat === 1 && coat.metalness === 0)
  }
  const { material } = slab({ finish: 'varnish' }).root.getObjectByName('Slab')
  assert.equal(material.clearcoatRoughnessMap, material.roughnessMap)
  assert.equal(slab({ finish: 'marble' }).root.getObjectByName('Slab').material.clearcoat, undefined)
})

test('the cold unit fits above the top shelf at every size, and low detail leaves it out', () => {
  for (const width of [.55, .84, 1.2]) for (const height of [.68, .88, 1.2]) for (const shelves of [1, 2, 3, 4]) {
    const { root, places } = fridge({ width, height, shelves }), top = Math.max(...places.map(p => p.y)), ceiling = height - .06
    const [led, dark, liner] = ['LED', 'Vent recess', 'Liner'].map(name => root.getObjectByName(name).geometry.attributes.position)
    // Everything on the cover stands in front of it, between the strips and clear of the shelf.
    const cover = new Box3(), digits = new Box3(), p = new Vector3()
    for (let i = 0; i < liner.count; i++) {
      p.fromBufferAttribute(liner, i)
      if (p.z > -.2795 && p.z < -.2635) cover.expandByPoint(p)
    }
    for (let i = 0; i < led.count; i++) {
      p.fromBufferAttribute(led, i)
      if (Math.abs(p.z + .2596) < 1e-5) digits.expandByPoint(p)
    }
    const strip = (width / 2 - .016) / 2
    assert.ok(cover.min.y > top + .015 && cover.max.y < ceiling - .015, [cover.min.y - top, ceiling - cover.max.y])
    assert.ok(cover.max.x < strip - .02 && cover.min.x > .02 - strip)
    assert.ok(!digits.isEmpty() && digits.min.x > cover.min.x && digits.max.x < 0 && digits.min.y > cover.min.y && digits.max.y < cover.max.y)
    for (let i = 0; i < dark.count; i++) {
      p.fromBufferAttribute(dark, i)
      if (p.z > -.2641 && p.z < 0) assert.ok(p.x > cover.min.x && p.x < cover.max.x && p.y > cover.min.y && p.y < cover.max.y, p.toArray())
    }
  }
  fridge({ detail: 'low' }).root.traverse(m => { if (m.isMesh) assert.ok(!m.material.map && !m.material.clearcoat) })
})
