import test from 'node:test'
import assert from 'node:assert/strict'
import { mug } from '../src/mug.js'
import { saucer } from '../src/saucer.js'
import { snacks } from '../src/snacks.js'
import { oktoberfest } from '../src/oktoberfest.js'
import { material } from '../src/materials.js'

// Sample the same texel centres as the viewer, within the UV quantisation error.
function samples(mesh) {
  const { material, geometry: { attributes } } = mesh
  const { image, channel } = material.roughnessMap
  assert.equal(material.map.channel, channel)
  assert.equal(material.metalness, 0)
  const uv = channel ? attributes.uv1 : attributes.uv
  return Array.from({ length: uv.count }, (_, i) => {
    const x = Math.floor(uv.getX(i) * image.width), y = Math.floor(uv.getY(i) * image.height)
    return { height: attributes.position.getY(i), roughness: image.data[4 * (y * image.width + x) + 1] / 255 }
  })
}

test('the rim is less glossy than the wall, the inside pool glossier, the foot dry', () => {
  for (const glaze of ['porcelain', 'creamware', 'celadon']) {
    const { root } = mug({ glaze, interior: glaze })
    const body = samples(root.getObjectByName('Body')), rim = body.at(-1), wall = samples(root.getObjectByName('Handle'))[0]
    assert.ok(rim.roughness > wall.roughness && wall.roughness < .15)
    assert.ok(samples(root.getObjectByName('Cavity')).some(p => p.roughness < wall.roughness))
    for (const mesh of [root.getObjectByName('Base'), saucer({ glaze }).root.getObjectByName('Plate'),
      ...['full', 'light'].map(detail => snacks({ finish: glaze, detail, fill: 0 }).root.getObjectByName('Bowl'))]) {
      const points = samples(mesh), contacts = points.filter(p => p.height === 0)
      assert.ok(contacts.length && contacts.every(p => p.roughness > .7), mesh.name)
      assert.ok(points.some(p => p.roughness < .15), mesh.name)
    }
  }
  assert.ok(samples(oktoberfest().root.getObjectByName('Glaze')).some(p => p.roughness < .15))
})

test('ceramic maps stay off unrelated surfaces and independent copies do not share textures', () => {
  const body = glaze => mug({ glaze }).root.getObjectByName('Body').material
  for (const finish of ['glass', 'steel', 'enamel']) {
    const coat = body(finish)
    assert.equal(coat.map, null)
    assert.equal(coat.roughnessMap, null)
    assert.equal(coat.roughness, material(finish).roughness)
  }
  assert.equal(material('porcelain').map, null)
  const a = body('celadon'), b = body('celadon')
  assert.notEqual(a.map, b.map)
  assert.deepEqual(a.map.image.data, b.map.image.data)
})

test('glaze collects above the dry foot on the outside of straight and curved cups', () => {
  for (const bowl of [0, 1]) {
    const body = samples(mug({ bowl }).root.getObjectByName('Body'))
    assert.ok(body.some(p => p.height > .0004 && p.height < .005 && p.roughness < .1))
    assert.ok(body.filter(p => p.height === 0).every(p => p.roughness > .7))
  }
})
