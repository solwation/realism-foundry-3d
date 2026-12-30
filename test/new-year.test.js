import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { newYear } from '../src/new-year.js'
import { animations } from '../site/playback.js'

test('New Year pieces stand on their still base and retain individual pivots', () => {
  for (const piece of ['cluster', 'bouquet', 'letters', 'streamers', 'confetti', 'fireworks']) {
    const triangles = []
    for (const detail of ['high', 'low']) {
      const { root } = newYear({ piece, detail })
      const box = new Box3().setFromObject(root, true)
      assert.ok(Math.abs(box.min.y) < 1e-6)
      assert.ok(Math.abs(box.min.x + box.max.x) < 1e-6)
      assert.ok(Math.abs(box.min.z + box.max.z) < 1e-6)
      let count = 0
      root.traverse(o => {
        assert.ok(o.name)
        if (!o.isMesh) return
        assert.ok(o.material.isMeshStandardMaterial)
        count += o.geometry.index.count / 3
      })
      triangles.push(count)
    }
    if (piece !== 'confetti') assert.ok(triangles[1] < triangles[0], piece)
  }
})

test('All balloon bodies, necks and knots have room in the fan and sill arrangements', () => {
  for (const piece of ['cluster', 'bouquet']) for (const seed of [0, 1, 23, 571, 65535]) {
    for (let count = 1; count <= 10; count++) {
      const { root } = newYear({ piece, count, seed, detail: 'low' })
      const { balloons } = root.userData
      assert.equal(balloons.length, count)
      const rooms = balloons.map(({ at, r, mouth }, i) => {
        assert.ok(root.getObjectByName('Balloon-' + i))
        return [[0, 1.06], [.74, .59], [1.31, .137]].map(([along, radius]) =>
          ({ centre: at.clone().addScaledVector(mouth, along * r), radius: radius * r }))
      })
      rooms.forEach((room, i) => {
        for (const other of rooms.slice(0, i)) for (const a of room) for (const b of other) {
          assert.ok(a.centre.distanceTo(b.centre) >= a.radius + b.radius)
        }
      })
    }
  }
})

test('Neon accepts Swedish marks, numbers and a second line', () => {
  const { root, setTime } = newYear({ piece: 'letters', text: 'Skål!\n2031' })
  const letters = root.children.filter(o => o.name.startsWith('Letter-'))
  assert.equal(letters.length, 9)
  assert.ok(letters[0].position.y > letters[5].position.y)
  const lamp = letters[0].children.find(o => o.material.name === 'Glass-0').material
  setTime(1)
  assert.notEqual(lamp.emissiveIntensity, 2)
  setTime(null)
  assert.equal(lamp.emissiveIntensity, 2)
})

test('App-provided seconds seek deterministically, including before a launch and back to the still', () => {
  const options = { piece: 'fireworks', count: 3, colour: 'midnight' }
  const made = newYear(options)
  const { root, setTime } = made
  const mesh = root.getObjectByName('Burst-0')
  const sample = t => {
    setTime(t)
    return mesh.geometry.attributes.position.array.slice()
  }
  const still = sample(null)
  const launch = sample(0)
  assert.equal(mesh.geometry.drawRange.count, 24)
  const top = sample(.9)
  assert.ok(top[1] > launch[1])
  const burst = sample(1.47)
  assert.notDeepEqual(burst, top)
  assert.deepEqual(sample(0), launch)
  sample(120)
  assert.deepEqual(sample(1.47), burst)
  assert.deepEqual(sample(null), still)
  assert.equal(animations('newYear', options, made, true).length, 0)
  const [demo] = animations('newYear', options, made)
  demo.sample(1.47)
  assert.deepEqual(mesh.geometry.attributes.position.array, burst)
  demo.reset()
  assert.deepEqual(mesh.geometry.attributes.position.array, still)
  for (const time of [-1, NaN, Infinity, '0']) assert.throws(() => setTime(time))
})

test('New Year limits are enforced by the module', () => {
  for (const options of [{ piece: 'bad' }, { count: 0 }, { count: 11 }, { seed: -1 }, { size: 2.1 },
    { detail: 'medium' }, { colour: 'bad' }, { scatter: 241 }, { piece: 'letters', text: ' ' }]) {
    assert.throws(() => newYear(options), RangeError)
  }
})

test('a small handful covers less table with the same foil size', () => {
  const width = scatter => {
    const { root } = newYear({ piece: 'confetti', scatter })
    const { min, max } = new Box3().setFromObject(root, true)
    return max.x - min.x
  }
  assert.ok(width(12) < .17)
  assert.ok(width(96) > .4)
  assert.ok(width(240) < .46)
})
