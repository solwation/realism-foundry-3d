import test from 'node:test'
import assert from 'node:assert/strict'
import { growHair, hairStyles, strandTexture } from '../src/hair.js'

// A head of any origin: here an egg 180 mm deep round a point 78 mm behind the eyes, on a pair of shoulders.
const at = (a, p, [x, y, z], [rx, ry, rz]) => [x + rx*Math.sin(a)*Math.sin(p), y + ry*Math.cos(p), z + rz*Math.cos(a)*Math.sin(p)]
const ball = (centre, size, n = 24) => Array.from({ length: n*n }, (_, k) => {
  const [i, j] = [k % n, Math.floor(k/n)], q = (s, t) => at((i + s)/n*2*Math.PI, (j + t)/n*Math.PI, centre, size)
  return [[q(0, 0), q(0, 1), q(1, 0)], [q(1, 0), q(0, 1), q(1, 1)]]
}).flat().filter(([p, a, b]) => Math.hypot(...p.map((v, i) => v - a[i])) > .01 && Math.hypot(...p.map((v, i) => v - b[i])) > .01)
const head = { skin: ball([0, -5, -78], [75, 115, 98]), shirt: ball([0, -330, -80], [200, 150, 110]), age: 30, figure: .5 }
const lowest = hair => Math.min(...hair.position.filter((_, i) => i % 3 === 1))

test('every style grows on a head and shoulders that are not from this library', () => {
  for (const name of Object.keys(hairStyles)) for (const detail of ['low', 'room']) {
    const hair = growHair(name, { ...head, detail })
    if (name === 'none') { assert.equal(hair, null); continue }
    assert(hair.position.every(Number.isFinite), name)
    assert(hair.index.every(i => i < hair.tones.length), name)
    assert(hair.index.length/3 < (detail === 'low' ? 5800 : 1450), `${name} ${detail} ${hair.index.length/3}`)
    assert(hair.light()(0, 108, -78) <= 1)
  }
  assert.equal(strandTexture(), strandTexture())
})

test('length cuts and lets out the hair, and 1 changes nothing', () => {
  const grow = (name, length) => growHair(name, { ...head, detail: 'low', length })
  assert.deepEqual(grow('bob', 1).position, growHair('bob', { ...head, detail: 'low' }).position)
  assert(lowest(grow('loose', .6)) > lowest(grow('loose', 1)) + 100)
  assert(lowest(grow('low-tail', 1.2)) < lowest(grow('low-tail', 1)) - 50)
  assert.equal(hairStyles.bob.fall.length, 120)
})

test('one grid gives every length the same mesh', () => {
  const grow = (length, grid) => growHair('loose', { ...head, detail: 'low', length, grid })
  const [short, usual, long] = [.6, 1, 1.3].map(length => grow(length, 1))
  for (const hair of [short, long]) {
    assert.deepEqual(hair.index, usual.index)
    assert.deepEqual(hair.uv, usual.uv)
    assert.notDeepEqual(hair.position, usual.position)
  }
  assert.ok(grow(1.3).position.length > long.position.length, 'without it longer hair gets more rows')
})
