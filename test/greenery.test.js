import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { DecorBatch, leafMaterial } from '../src/decor.js'
import { oktoberfest } from '../src/oktoberfest.js'
import { dillCrown } from '../src/snack-shapes.js'
import { summer, summerParts } from '../src/summer.js'
import { winter } from '../src/winter.js'

for (const [recipe, piece, limit, batches] of [
  [summer, 'maypole', 3676, 9], [summer, 'wreath', 1488, 5], [summer, 'twigs', 2750, 3],
  [summer, 'daffodils', 1010, 4], [summer, 'dill', 298, 1], [oktoberfest, 'hops', 1944, 1],
  [winter, 'candlestick', 1068, 7],
]) test(piece + ' preserves material batches and low triangle budget', () => {
  const layouts = ['low', 'high'].map(detail => {
    const names = [], mask = new Set()
    let triangles = 0
    recipe({ piece, detail }).root.traverse(({ isMesh, geometry, material }) => {
      if (!isMesh) return
      names.push(material.name)
      triangles += geometry.index.count / 3
      if (material.transmissionMap) {
        const { uv } = geometry.attributes
        for (let i = 0; i < uv.count; i++) mask.add(uv.getX(i))
      }
    })
    if (detail === 'low') assert.ok(triangles <= limit)
    const leaves = detail === 'high' && piece !== 'dill' && piece !== 'candlestick'
    assert.deepEqual(mask, new Set(leaves ? [.25, .75] : []))
    if (piece === 'candlestick' && detail === 'high') {
      // The four moving flames each gain a core. All candles share one wax batch.
      const extra = names.filter(name => name === 'Hot core' || name === 'Wax')
      assert.deepEqual(extra.sort(), ['Hot core', 'Hot core', 'Hot core', 'Hot core', 'Wax'])
      return names.filter(name => !extra.includes(name)).sort()
    }
    assert.equal(names.length, batches)
    return names.sort()
  })
  assert.deepEqual(...layouts)
})

test('birch blade has shared vertices, a pale underside and opposite normals', () => {
  const d = new DecorBatch(1, false)
  d.foliage = leafMaterial('Leaves', .78)
  summerParts.leaf(d, new Vector3(), 0, 1, 0x508732)
  const [g] = d.parts.get(d.foliage)
  const { normal, color } = g.attributes, n = normal.count / 2
  assert.ok(g.index.count > normal.count)
  for (let i = 0; i < n; i++) {
    const a = new Vector3().fromBufferAttribute(normal, i)
    const b = new Vector3().fromBufferAttribute(normal, n + i)
    assert.ok(a.dot(b) < -.999)
    assert.ok(color.getY(i + n) > color.getY(i))
  }
})

test('summer and plate use the same seeded dill crown at both levels', () => {
  for (const compact of [false, true]) {
    const d = new DecorBatch(7, compact), seed = new DecorBatch(7, compact)
    d.foliage = {}
    summerParts.dillCrown(d, new Vector3(), 0)
    const expected = dillCrown(() => seed.random(), compact, [0, 0, 0], [0, .075, .02])
    const [g] = d.parts.get(d.foliage)
    for (const name of ['position', 'color']) assert.deepEqual(g.attributes[name].array, expected.attributes[name].array)
  }
})
