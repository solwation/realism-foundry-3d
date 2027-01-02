import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { reach } from '../src/jackets.js'
import { child, human } from '../src/people.js'

const at = (root, name) => {
  root.updateMatrixWorld(true)
  const mesh = root.getObjectByName(name), { position } = mesh.geometry.attributes
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
}
/** How wide and how deep it is about a height, without what hangs beside it. */
const size = (root, name, y, band = .025) => {
  const near = at(root, name).filter(p => Math.abs(p.y - y) < band && Math.abs(p.x) < .205), x = near.map(p => p.x), z = near.map(p => p.z)
  return [Math.max(...x) - Math.min(...x), Math.max(...z) - Math.min(...z)]
}
const worn = { height: 1.8, detail: 'medium', top: 'button-up', sleeves: 'long', tucked: 'yes', shirt: 'white', waistcoat: 'navy', trousers: 'charcoal' }
const [slim, usual, full] = [-1, 0, 1].map(waist => human({ ...worn, waist }).root)

test('the waist goes in and out with the waistcoat over it, and the chest hardly at all', () => {
  const waist = [slim, usual, full].map(r => size(r, 'Waistcoat', 1.16)), chest = [slim, usual, full].map(r => size(r, 'Waistcoat', 1.38))
  for (const k of [0, 1]) {
    assert.ok(waist[0][k] < .86*waist[1][k] && waist[2][k] > 1.1*waist[1][k], waist.map(w => w[k]).join())
    assert.ok(Math.abs(chest[0][k] - chest[1][k]) < .05*chest[1][k] && Math.abs(chest[2][k] - chest[1][k]) < .05*chest[1][k], chest.map(w => w[k]).join())
  }
  assert.ok(size(slim, 'Trousers', 1)[0] < size(usual, 'Trousers', 1)[0] - .02)
})

test('head, hands, feet and height stay', () => {
  for (const name of ['Skin', 'Shoes']) for (const other of [slim, full]) {
    const a = at(usual, name), b = at(other, name)
    assert.equal(a.length, b.length)
    // A little of the chest goes with the neck, under the shirt.
    const bare = a.filter(p => p.y > 1.48 || Math.abs(p.x) > .25 || p.y < .2)
    assert.ok(bare.length > 100)
    a.forEach((p, i) => { if (bare.includes(p)) assert.ok(p.distanceTo(b[i]) < 1e-6, name) })
  }
})

test('the waistcoat lies over the shirt and the bib inside the trunk of every waist', () => {
  for (const waist of [-1, -.5, 1]) for (const detail of ['medium', 'low']) {
    const { root } = human({ ...worn, waist, detail, apron: 'green' }), front = name => reach(root.getObjectByName(name).geometry.index.array, at(root, name), ['x', 'y', 'z'])
    const vest = front('Waistcoat'), shirt = front('Shirt'), bib = front('Apron')
    for (let x = -.09; x <= .09; x += .02) for (let y = 1.08; y < 1.2; y += .02) {
      assert.ok(vest(x, y) > shirt(x, y), `the shirt comes through at ${x}, ${y}, waist ${waist} ${detail}`)
      assert.ok(bib(x, y) > vest(x, y), `the waistcoat comes through at ${x}, ${y}, waist ${waist} ${detail}`)
    }
    for (const y of [1.1, 1.16, 1.22]) assert.ok(size(root, 'Apron', y, .03)[0] < size(root, 'Waistcoat', y, .03)[0] + .004, `the bib stands out at ${y}, waist ${waist} ${detail}`)
  }
})

test('it takes -1 to 1, and is only for grown people', () => {
  for (const waist of [-1.1, 1.1, NaN, '0']) assert.throws(() => human({ waist }), RangeError)
  assert.throws(() => child({ waist: 0 }), RangeError)
})
