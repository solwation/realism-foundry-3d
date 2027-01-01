import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { hit } from '../src/hats.js'
import { human } from '../src/people.js'

const shapes = [{ figure: 0 }, { figure: 1 }, { figure: 0, headWidth: 1, headLength: -1 }, { figure: 1, headWidth: -1, headLength: 1, weight: 1 }, { figure: 1, hairLength: -1 }, { figure: 0, hairLength: 1 }]
const cuts = ['buzz', 'cropped', 'short', 'tousled', 'side-parting', 'combed-back', 'curly', 'pixie', 'curls']

/** The least that the hair lies outside the scalp (mm), from `top` to `low` (radians from straight up) `wide` round the back. */
function cover(options, top, low, wide) {
  const { root } = human({ detail: 'low', seed: 7, ...options })
  // A knitted cuff comes low at the back, so what it hides counts as covered.
  const [skin, hair] = [['Skin'], /^(knit|cap)/.test(options.hat) ? ['Hair', 'Hat'] : ['Hair']].map(names => names.flatMap(name => {
    const { index, attributes: { position } } = root.getObjectByName(name).geometry, out = []
    for (let i = 0; i < index.count; i++) out.push(...new Vector3().fromBufferAttribute(position, index.getX(i)).multiplyScalar(1000))
    return out
  }))
  const crown = Math.max(...skin.filter((_, i) => i % 3 === 1)), high = [Infinity, -Infinity]
  for (let i = 0; i < skin.length; i += 3) if (skin[i+1] > crown - 60) { high[0] = Math.min(high[0], skin[i+2]); high[1] = Math.max(high[1], skin[i+2]) }
  const middle = new Vector3(0, crown - 105, (high[0] + high[1])/2), out = new Vector3()
  let least = Infinity
  for (let polar = top; polar <= low; polar += .11) for (let a = Math.PI - wide; a <= Math.PI + wide; a += .13) {
    out.setFromSphericalCoords(1, polar, a)
    const from = middle.clone().addScaledVector(out, 300), way = out.clone().negate()
    least = Math.min(least, hit(skin, from, way) - hit(hair, from, way))
  }
  return least
}

for (const hat of ['none', 'party', 'foil', 'felt', 'felt-plain', 'tuft', 'knit', 'cap', 'cap-back']) test('no scalp shows through short hair at low detail, hat: ' + hat, () => {
  // A felt hat hides the top of the head, and the hair is pressed in there.
  const [top, low, wide] = /^(knit|cap)/.test(hat) ? [.15, 1.55, .75] : hat.startsWith('felt') || hat === 'tuft' ? [1.25, 1.55, .75] : [.15, 1.3, 1.25]
  for (const hair of cuts) for (const shape of shapes) {
    const least = cover({ hat, hair, ...shape }, top, low, wide)
    assert.ok(least > .2, [hat, hair, JSON.stringify(shape), least.toFixed(2)].join(' '))
  }
})
