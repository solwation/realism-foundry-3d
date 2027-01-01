import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import test from 'node:test'
import { earlier, guess, planeAt, planes } from '../src/body-pack.js'

test('every step of two bytes comes back, and small ones leave the high bytes empty', () => {
  const values = [0, 1, -1, 127, -128, 300, -300, 32767, -32768, 65535, -65535], bytes = planes(values)
  assert.deepEqual(values.map((_, i) => planeAt(bytes, 0, values.length, i) << 16 >> 16), values.map(v => v << 16 >> 16))
  assert.deepEqual([...bytes.subarray(values.length, values.length + 5)], [0, 0, 0, 0, 0])
  const shifted = Uint8Array.from([9, 9, ...bytes])
  assert.equal(planeAt(shifted, 2, values.length, 5), 300)
})

test('a vertex knows its neighbours before it, each once, and none after it', () => {
  // Two triangles that share the edge 1–2, one vertex by itself, and a fan that comes back to 0.
  const { from, list } = earlier(6, [0, 1, 2, 2, 1, 3, 5, 0, 3]), of = i => [...list.subarray(from[i], from[i + 1])].sort()
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(of), [[], [0], [0, 1], [0, 1, 2], [], [0, 3]])
})

test('a guess is the twin, its mirror image or the middle of the neighbours, led by a like shape', () => {
  const near = earlier(5, [0, 1, 2, 0, 2, 4]), shape = Int16Array.from([10, 20, 30, 20, 40, 60, 31, 1, 2, 0, 0, 0, 0, 0, 0]), none = new Uint16Array(5)
  const all = (like, i, twins) => [0, 1, 2].map(k => guess(shape, like, i, k, twins, near))
  assert.deepEqual(all(undefined, 2, none), [15, 30, 45])
  assert.deepEqual(all(undefined, 0, none), [0, 0, 0])
  assert.deepEqual(all(undefined, 3, none), [31, 1, 2], 'with no neighbour before it, the vertex before it')
  assert.deepEqual(all(undefined, 4, Uint16Array.of(0, 0, 0, 0, 2*1 + 2)), [20, 40, 60])
  assert.deepEqual(all(undefined, 4, Uint16Array.of(0, 0, 0, 0, 2*1 + 3)), [-20, 40, 60])
  const like = Int16Array.from([0, 0, 0, 2, 2, 2, 8, 9, 10, 9, 9, 9, 0, 0, 0])
  assert.deepEqual(all(like, 2, none), [14 + 8, 29 + 9, 44 + 10])
  assert.deepEqual(all(like, 3, none), [31 + 1, 1, 2 - 1])
})

test('the body data stays small enough to download', () => {
  assert.ok(statSync(new URL('../src/human-data.js', import.meta.url)).size < 700_000)
})
