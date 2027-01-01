import test from 'node:test'
import assert from 'node:assert/strict'
import { child, faceSurface, human } from '../src/people.js'
import { blushes, eyeMakeups, lipstickColours } from '../src/make-up.js'
import { lipAt } from '../src/face-detail.js'
import { byteGain, skinLayout } from '../src/skin-map.js'
import { Color } from 'three'

const figure = { figure: 1, hair: 'bob', skeleton: 'humanoid', expressions: 'live' }
const part = (root, name) => root.getObjectByName(name)
/** The colour the skin is drawn in at a vertex: its own colour times the map there. */
const shown = (root, want) => {
  const { geometry, material } = part(root, 'Skin'), { uv, color } = geometry.attributes, { data, width, height } = material.map.image, { at, uv: laid } = faceSurface(), sum = [0, 0, 0]
  const places = new Map(at.map((p, i) => [[laid[2*i], laid[2*i+1]].join(), p])) // low detail keeps fewer vertices
  let n = 0
  for (let i = 0; i < uv.count; i++) {
    const place = places.get([uv.getX(i), uv.getY(i)].join())
    if (!place || !want(place)) continue
    const k = 4*(Math.round(uv.getY(i)*height - .5)*width + Math.round(uv.getX(i)*width - .5)); n++
    sum[0] += color.getX(i)*byteGain(data[k])/skinLayout.gain; sum[1] += color.getY(i)*byteGain(data[k+1])/skinLayout.gain; sum[2] += color.getZ(i)*byteGain(data[k+2])/skinLayout.gain
  }
  assert.ok(n > 5); return sum.map(v => v/n)
}
const lips = p => (lipAt(p)?.red ?? 0) > .95 && lipAt(p).line < .05, round = ([x, y, z]) => Math.abs(x) < 20 && y > -98 && y < -50 && z > 0 && !lipAt([x, y, z])?.red && !lipAt([x, y, z])?.line

test('every lipstick shows its own colour on light and on dark skin and leaves the skin round the mouth', () => {
  for (const skin of ['porcelain', 'deep']) {
    const bare = human({ ...figure, skin }).root
    for (const [lipstick, hex] of Object.entries(lipstickColours)) {
      const root = human({ ...figure, skin, lipstick }).root, got = shown(root, lips), dye = new Color(hex)
      for (const [c, k] of ['r', 'g', 'b'].entries()) assert.ok(got[c] > dye[k]*.5 && got[c] < dye[k]*1.1 + .05, `${skin} ${lipstick} ${k}: ${got[c].toFixed(3)} for ${dye[k].toFixed(3)}`)
      const [a, b] = [shown(bare, round), shown(root, round)]
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(a[c] - b[c]) < .004 + .03*a[c], `${skin} ${lipstick} round the lips`)
    }
  }
})

test('mascara lengthens the lashes, a liner darkens the lid and a blush reddens the cheek', () => {
  const bare = human(figure).root, box = (root, name) => { const { geometry } = part(root, name); geometry.computeBoundingBox(); return geometry.boundingBox }
  const mascara = human({ ...figure, eyeMakeup: 'mascara' }).root
  assert.ok(box(mascara, 'Lashes').max.z > box(bare, 'Lashes').max.z + .0003)
  assert.deepEqual(Object.keys(part(mascara, 'Lashes').morphTargetDictionary), Object.keys(part(bare, 'Lashes').morphTargetDictionary))
  const dark = root => part(root, 'Skin').material.map.image.data.reduce((n, v, i) => n + (i % 4 === 1 && v < 60), 0)
  assert.ok(dark(human({ ...figure, eyeMakeup: 'liner' }).root) > dark(bare) + 60)
  const cheek = ([x, y, z]) => Math.hypot(Math.abs(x) - 47, y + 31) < 8 && z > -25, redness = root => { const [r, g] = shown(root, cheek); return r/g }
  const [none, light, strong] = Object.keys(blushes).map(blush => redness(human({ ...figure, blush }).root))
  assert.ok(none*1.06 < light && light*1.06 < strong)
})

test('low detail wears it too, at no cost in triangles, and other choices are refused', () => {
  const size = root => { let n = 0; root.traverse(o => { n += (o.geometry?.index?.count ?? 0)/3 }); return n }
  const low = { ...figure, detail: 'low', meshes: 'merged', skin: 'deep' }
  assert.equal(size(human({ ...low, lipstick: 'pink', eyeMakeup: 'mascara-liner', blush: 'strong' }).root), size(human(low).root))
  const got = shown(human({ ...low, meshes: 'parts', lipstick: 'pink' }).root, lips)
  assert.ok(got[0] > .2)
  for (const bad of [{ lipstick: 'green' }, { eyeMakeup: 'both' }, { blush: 'some' }]) assert.throws(() => human(bad), RangeError)
  assert.throws(() => child({ lipstick: 'red' }), RangeError)
  assert.equal(Object.keys(eyeMakeups).length, 4)
})
