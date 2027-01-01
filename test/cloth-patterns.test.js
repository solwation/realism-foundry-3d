import test from 'node:test'
import assert from 'node:assert/strict'
import { LinearMipmapLinearFilter } from 'three'
import { child, clothColours, human } from '../src/people.js'
import { fabricPatterns, motifs, topPatterns } from '../src/clothes.js'
import { validate } from '../tools/validate.js'
import catalog from '../catalog.json' with { type: 'json' }

const both = ['shirt', 'jacket', 'waistcoat', 'trouser', 'skirt', 'sock', 'shoe', 'hat']
const custom = '#ff0044'
for (const [kind, make] of Object.entries({ human, child })) {
  const parameters = catalog.recipes[kind].parameters
  test(kind + ' offers the complete set of prints and yarns on each applicable garment', () => {
    for (const stem of kind === 'human' ? [...both, 'apron', 'tights', 'tie', 'scarf'] : both) {
      const key = stem === 'shirt' ? 'pattern' : stem + 'Pattern', accent = stem + 'Accent'
      const patterns = stem === 'shirt' ? topPatterns : ['tie', 'scarf'].includes(stem)
        ? ['plain', 'stripes', stem === 'tie' ? 'dots' : 'checks', ...Object.keys(motifs)] : fabricPatterns
      assert.deepEqual(parameters[key].enum, patterns)
      assert.equal(parameters[key].default, 'plain')
      assert.equal(parameters[accent].default, 'auto')
      assert.deepEqual(parameters[accent].enum, ['auto', ...Object.keys(clothColours)])
      assert.deepEqual(parameters[accent].when[key], patterns.slice(1))
      for (const pattern of patterns) validate(catalog, kind, { [key]: pattern, [accent]: custom })
      for (const bad of [{ [key]: 'unknown' }, { [accent]: 'toString' }]) {
        assert.throws(() => make(bad), RangeError)
        assert.throws(() => validate(catalog, kind, bad), RangeError)
      }
    }
  })

  test(kind + ' keeps the same print coordinates on both sides of the dress waist and shoulders', () => {
    const height = kind === 'human' ? 1.75 : 1.32, turns = Math.round(height*.48/.06)
    const { root } = make({ height, detail: 'low', top: 'button-up', sleeves: 'long', bottom: 'dress', pattern: 'tartan',
      shirtAccent: custom, skeleton: 'humanoid', animation: 'walk' })
    for (const name of ['Shirt', 'Sleeves', 'Skirt']) {
      const { geometry, material } = root.getObjectByName(name)
      const { position, uv } = geometry.attributes
      assert.equal(material.map.name, 'tartan')
      assert.equal(material.map.minFilter, LinearMipmapLinearFilter)
      assert.equal(material.map.generateMipmaps, true)
      assert.deepEqual([...material.map.image.data.slice(0, 3)], [255, 0, 68])
      for (let i = 0; i < uv.count; i++) {
        const x = position.getX(i), z = position.getZ(i)
        const extra = Math.sign(x)*Math.max(0, Math.abs(x) - .11*height)
        const phase = uv.getX(i) - turns*Math.atan2(x, z)/(2*Math.PI) - extra/.06
        assert.ok(Math.abs(phase - Math.round(phase)) < 1e-5)
        assert.ok(Math.abs(uv.getY(i)*.06 - position.getY(i)) < 1e-6)
      }
    }
  })

  test(kind + ' adds no draw to a merged outfit and leaves leather plain', () => {
    const options = { detail: 'low', hair: 'none', bottom: 'shorts', socks: 'mint', shoeStyle: 'trainers', shoes: '#000000', hat: 'knit' }
    const prints = { pattern: 'flowers', sockPattern: 'gingham', shoePattern: 'camouflage', hatPattern: 'herringbone', trouserPattern: 'tartan' }
    const { root } = make({ ...options, ...prints })
    for (const name of ['Shirt', 'Socks', 'Shoes', 'Hat', 'Trousers']) {
      const piece = root.getObjectByName(name)
      assert.ok(Object.values(prints).includes(piece.material.map.name))
      if (piece.geometry.attributes.color) assert.ok(piece.geometry.attributes.color.array.every(x => x >= 0 && x <= 1))
    }
    for (const extra of [{}, prints]) {
      const merged = make({ ...options, ...extra, meshes: 'merged' }).root
      assert.deepEqual(merged.children.filter(p => p.isMesh).map(p => p.name), ['Figure'])
    }
    const leather = make({ ...options, ...prints, shoeStyle: 'leather' }).root.getObjectByName('Shoes')
    assert.notEqual(leather.material.map?.name, prints.shoePattern)
  })
}
