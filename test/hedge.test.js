import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { hedge, hedgeSteps } from '../src/hedge.js'

const bounds = made => new Box3().setFromObject(made.root, true)
test('a hedge follows the measured centre line and closes the inside and outside of a right turn', () => {
  const made = hedge({ runs: [[[0, 0], [3, 0], [3, 4]]], detail: 'light', width: .6 })
  assert.equal(made.length, 7)
  const ray = new Raycaster()
  for (const [x, z] of [[2.81, .19], [3.19, -.19], [3.05, .02], [.01, 0], [3, 3.99]]) {
    ray.set(new Vector3(x, 2, z), new Vector3(0, -1, 0))
    assert.ok(ray.intersectObject(made.root).length, [x, z])
  }
  for (const [x, z, sign] of [[-.5, 0, 1], [3, 4.5, -1]]) {
    ray.set(new Vector3(x, .35, z), new Vector3(sign > 0 ? 1 : 0, 0, sign < 0 ? -1 : 0))
    assert.ok(ray.intersectObject(made.root).some(hit => Math.abs(hit.distance - .5) < .001))
  }
  assert.equal(hedge({ runs: [[[1, 2], [4, 6], [5, 6]]] }).length, 6)
  assert.equal(hedge({ layout: 'patio', length: 4 }).length, 9.2)
})

test('one indexed draw for ten patios at each level, with a grounded base', () => {
  const runs = Array.from({ length: 10 }, (_, i) => [[4*i, 0], [4*i, 2], [4*i + 3, 2], [4*i + 3, 0]])
  for (const [detail, limit] of [['near', 105000], ['light', 15000], ['far', 1500]]) {
    const made = hedge({ runs, detail }), { root } = made
    assert.equal(made.length, 70)
    assert.ok(root.isMesh && root.material.isMaterial && !root.children.length && !root.geometry.groups.length)
    assert.ok(root.geometry.index.count/3 < limit)
    assert.equal(bounds(made).min.y, 0)
    assert.ok(bounds(made).max.x > 38.99)
  }
})

test('seeded shoots stay attached and the wind leaves the clipped core still', () => {
  const make = seed => hedge({ species: 'privet', length: 2, month: 5, seed })
  const a = make(22), b = make(22), c = make(23)
  const attrs = a.root.geometry.attributes
  for (const [key, attr] of Object.entries(attrs)) assert.deepEqual(attr.array, b.root.geometry.attributes[key].array)
  assert.notDeepEqual(attrs.position.array, c.root.geometry.attributes.position.array)
  const moving = []
  for (let i = 0; i < attrs.position.count; i++) if (attrs.sway.getX(i)) {
    assert.ok(attrs.sway.getX(i) <= .005 && attrs.position.getY(i) > 0)
    moving.push(i)
  }
  assert.ok(moving.length > 200 && moving.length < attrs.position.count/2)
  a.sway(3, .7)
  assert.equal(a.wind.time.value, 3)
  assert.equal(a.wind.strength.value, .7)
})

test('winter box stays green, beech holds brown leaves and snow lies above', () => {
  const make = (species, snow) => hedge({ species, month: 1, snow })
  const colours = species => make(species).root.geometry.attributes.color
  assert.ok(colours('box').getY(0) > colours('box').getX(0))
  assert.ok(colours('beech').getY(0) < colours('beech').getX(0))
  // A bounding box includes transparent corners of shoots. Measure the snow itself.
  const { position, color } = make('beech', .16).root.geometry.attributes
  const cap = []
  for (let i = 0; i < position.count; i++) if (color.getZ(i) > .75) cap.push(position.getY(i))
  assert.ok(cap.length > 10 && Math.min(...cap) > .96 && Math.max(...cap) > 1.2)
})

test('impossible mitres, invalid points and misspelled options are rejected', () => {
  for (const runs of [[], [[[1, 1]]], [[[0, 0], [0, 0]]], [[[0, 0], [1, Infinity]]],
    [[[0, 0], [1, 0], [0, 0]]], [[[0, 0], [.05, 0], [.05, 1]]]]) assert.throws(() => hedge({ runs }))
  assert.throws(() => hedge({ widht: 1 }))
})

test('in steps it is the same hedge, and no step is long', () => {
  const options = { species: 'beech', length: 2, seed: 8 }, whole = hedge(options).root.geometry
  let n = 0, step, out = true
  const steps = hedgeSteps(options, () => (out = !out))
  while (!(step = steps.next()).done) n++
  assert.ok(n > 100)
  for (const [key, attr] of Object.entries(whole.attributes)) assert.deepEqual(step.value.root.geometry.attributes[key].array, attr.array)
  assert.deepEqual(step.value.root.material.map.image.data, hedge(options).root.material.map.image.data)
})
