import test from 'node:test'
import assert from 'node:assert/strict'
import { human, child } from '../src/people.js'

for (const make of [human, child]) for (const detail of ['high', 'low']) {
  test(make.name + ' brow height moves both eyebrows and their shade, ' + detail, () => {
    const build = browHeight => {
      const { root } = make({ detail, browHeight, hair: 'none', eyebrowColour: 'black', brows: .35 })
      const skin = root.getObjectByName('Skin'), hairs = root.getObjectByName('Bristles').geometry.attributes.position
      const mean = side => {
        let total = 0, n = 0
        for (let i = 0; i < hairs.count; i++) if (side * hairs.getX(i) > 0) {
          total += hairs.getY(i)
          n++
        }
        return total / n
      }
      return { count: hairs.count, skin: skin.geometry.attributes.position.array, shade: skin.material.map.image.data, left: mean(-1), right: mean(1) }
    }
    const base = build(undefined)
    for (const step of [-1, 1]) {
      const moved = build(step)
      for (const side of ['left', 'right']) assert.ok(step * (moved[side] - base[side]) > .0015)
      assert.equal(moved.count, base.count)
      assert.deepEqual(moved.skin, base.skin)
      assert.notDeepEqual(moved.shade, base.shade)
    }
    assert.throws(() => make({ browHeight: 1.01 }), RangeError)
  })
}
