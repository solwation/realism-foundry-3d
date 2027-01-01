import test from 'node:test'
import assert from 'node:assert/strict'
import { Color } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import catalog from '../catalog.json' with { type: 'json' }
import { human, shadeTights } from '../src/people.js'
import { figurePart } from '../src/merged-figure.js'
import { modelHash, readModel } from '../tools/share.js'
import { installCanvas } from '../tools/node-canvas.js'
import { pixelRows } from '../ci/pixels.js'

const outfit = { hair: 'none', figure: 0, bottom: 'skirt', tights: '#171a32', tightsSheerness: .3, nails: '#aa0b34', nailLength: 'long' }

test('polish and tights round-trip through model links and reject malformed choices', () => {
  const { options } = readModel(catalog, modelHash(catalog, 'human', outfit))
  for (const [k, v] of Object.entries(outfit)) assert.equal(options[k], v)
  for (const bad of [{ tights: 'pink' }, { tightsSheerness: -.1 }, { tightsSheerness: 1.1 }, { nails: '#abc' }, { nailLength: 'extra' }]) {
    assert.throws(() => human(bad), RangeError)
    assert.throws(() => modelHash(catalog, 'human', bad), RangeError)
  }
})

test('the colour continues into each shoe opening, with no change to the shoe', () => {
  const bare = human({ hair: 'none', detail: 'low', bottom: 'dress' }).root.getObjectByName('Legs').material.color
  for (const [foot, shoe] of [['Feet', { shoes: 'none' }], ['Ankles', {}], ['Instep', { shoeStyle: 'heels' }]]) {
    const { root } = human({ ...outfit, ...shoe, detail: 'low', bottom: 'dress', nails: 'none' })
    const leg = root.getObjectByName('Legs')
    assert.ok(leg.material.color.equals(root.getObjectByName(foot).material.color))
    assert.ok(leg.material.color.equals(new Color(outfit.tights).lerp(bare, outfit.tightsSheerness)))
    assert.ok(leg.geometry.attributes.tights.array.every(n => n === 1))
    assert.equal(root.getObjectByName('Shoes')?.geometry.attributes.tights, undefined)
  }
})

// All ten fingertips must contain the centre of the lacquer swatch, even
// when the low-detail hand has just a few triangles on the back of a finger.
test('polish follows the distal bones through a grip, independent of detail level', () => {
  for (const [detail, nailLength] of [['low', 'short'], ['high', 'long']]) {
    const { root } = human({ ...outfit, detail, nailLength, hold: 'left', skeleton: 'humanoid', expressions: 'live' })
    const { geometry, material, skeleton } = root.getObjectByName('Skin')
    const { uv, skinIndex } = geometry.attributes, index = geometry.index.array
    const { width, height, data } = material.map.image, x = 96, y = height - 96, at = 4*(y*width+x)
    assert.deepEqual([...data.slice(at, at+3)], [170, 11, 52])
    assert.ok(material.roughnessMap.image.data[at+1] < 128)
    const covered = new Set(), side = (a, b) => a[0]*b[1] - a[1]*b[0]
    for (let i = 0; i < index.length; i += 3) {
      if (uv.getY(index[i])*height < height - 192) continue
      const [a, b, c] = [0, 1, 2].map(k => [uv.getX(index[i+k])*width-x, uv.getY(index[i+k])*height-y])
      if (side(a,b) >= 0 && side(b,c) >= 0 && side(c,a) >= 0) covered.add(skeleton.bones[skinIndex.getX(index[i])].name)
    }
    assert.equal(covered.size, 10)
    assert.ok([...covered].every(name => name.endsWith('Distal')))
    for (const target of geometry.morphAttributes.position) assert.equal(target.count, uv.count)
  }
})

test('a seated person with crossed legs stays merged and the finish can be restored after export', async () => {
  const { root } = human({ ...outfit, stand: 'seat', legs: 'left-knee', detail: 'low', meshes: 'merged' })
  assert.deepEqual(root.children.filter(m => m.isMesh).map(m => m.name), ['Figure', 'Seat'])
  installCanvas()
  const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  for (const name of ['Legs', 'Ankles', 'Skin', 'Shoes']) {
    const { _tights } = figurePart(scene, name).geometry.attributes
    assert.ok(_tights.array.every(n => n === Number(name === 'Legs' || name === 'Ankles')))
  }
  const { geometry, material } = scene.getObjectByName('Figure')
  const mask = geometry.attributes._tights
  shadeTights(scene)
  assert.equal(geometry.attributes.tights, mask)
  assert.equal(geometry.attributes._tights, undefined)
  const hook = material.onBeforeCompile
  assert.match(material.customProgramCacheKey(), /^tights\|/)
  shadeTights(scene)
  assert.equal(material.onBeforeCompile, hook)
})

test('the fingernail seams keep the same vertex indices across body shapes', () => {
  const hands = figure => human({ ...outfit, detail: 'low', figure }).root.getObjectByName('Skin').geometry
  const a = hands(0), b = hands(1)
  assert.deepEqual(a.index.array, b.index.array)
  assert.deepEqual(a.attributes.uv.array, b.attributes.uv.array)
})
