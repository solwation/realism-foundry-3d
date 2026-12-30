import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
import { human } from '../src/people.js'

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
