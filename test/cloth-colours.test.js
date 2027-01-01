import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Color } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { child, clothColours, human } from '../src/people.js'
import { validate } from '../tools/validate.js'
import { modelHash, readModel } from '../tools/share.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const catalog = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url)))
const part = (root, name) => root.getObjectByName(name)
const hexOf = value => new Color(value).getHex()

test('existing 18 cloth colours stay byte-identical and 14 new named colours are added', () => {
  const original = {
    white: 0xe8e8e0, charcoal: 0x3a3f4a, navy: 0x2a3650, blue: 0x2f6db5, teal: 0x2e8a90, green: 0x3c7a4e,
    sand: 0xb7a684, ochre: 0xc9912e, red: 0xa5382f, purple: 0x6a4a90, denim: 0x3f5673, black: 0x1f2125,
    'dark-green': 0x1f4733, wine: 0x6b2231, plum: 0x592e4e, orange: 0xc85c24, brown: 0x5c3d2b, grey: 0x80848a
  }
  for (const [name, hex] of Object.entries(original)) {
    assert.equal(clothColours[name], hex, `${name} stayed unchanged`)
  }
  const added = ['light-pink', 'dark-pink', 'coral', 'yellow', 'mint', 'olive', 'turquoise', 'light-blue', 'lavender', 'burgundy', 'cream', 'khaki', 'rust', 'light-grey']
  for (const name of added) {
    assert.equal(typeof clothColours[name], 'number', `${name} is defined`)
    assert.ok(clothColours[name] >= 0 && clothColours[name] <= 0xffffff, `${name} is a valid sRGB hex`)
  }
  assert.equal(new Set(Object.values(clothColours)).size, Object.keys(clothColours).length, 'every named cloth colour is distinct')
})

test('new named cloth colours work on human and child garments and patterns', () => {
  const added = ['light-pink', 'dark-pink', 'coral', 'yellow', 'mint', 'olive', 'turquoise', 'light-blue', 'lavender', 'burgundy', 'cream', 'khaki', 'rust', 'light-grey']
  for (const colour of added) {
    const { root } = human({ detail: 'low', hair: 'none', shirt: colour, trousers: colour, shoes: colour, jacket: 'blazer', jacketColour: colour, hat: 'felt', hatColour: colour, top: 'button-up', tie: 'long', tieColour: colour, scarf: 'loop', scarfColour: colour })
    assert.equal(part(root, 'Shirt').material.color.getHex(), hexOf(clothColours[colour]), `human shirt ${colour}`)
    assert.equal(part(root, 'Trousers').material.color.getHex(), hexOf(clothColours[colour]), `human trousers ${colour}`)
    assert.equal(part(root, 'Shoes').material.color.getHex(), hexOf(clothColours[colour]), `human shoes ${colour}`)
    assert.equal(part(root, 'Jacket').material.color.getHex(), hexOf(clothColours[colour]), `human jacket ${colour}`)
    assert.ok(part(root, 'Hat'), `human hat ${colour}`)
    assert.ok(part(root, 'Tie'), `human tie ${colour}`)
    assert.ok(part(root, 'Scarf'), `human scarf ${colour}`)
  }
  for (const pattern of ['plain', 'stripes', 'checks', 'marl']) {
    const { root } = human({ detail: 'low', hair: 'none', shirt: 'wine', pattern, jacket: 'zip', jacketColour: 'dark-green', jacketPattern: pattern, bottom: 'skirt', skirt: 'plum', skirtPattern: pattern })
    if (pattern === 'plain') {
      assert.equal(part(root, 'Shirt').material.color.getHex(), hexOf(clothColours.wine))
      assert.equal(part(root, 'Jacket').material.color.getHex(), hexOf(clothColours['dark-green']))
      assert.equal(part(root, 'Skirt').material.color.getHex(), hexOf(clothColours.plum))
    } else {
      assert.equal(part(root, 'Shirt').material.map?.name, pattern)
      assert.equal(part(root, 'Jacket').material.map?.name, pattern)
      assert.equal(part(root, 'Skirt').material.map?.name, pattern)
    }
  }
  const kid = child({ detail: 'low', hair: 'none', shirt: 'orange', trousers: 'brown', shoes: 'grey', jacket: 'zip', jacketColour: 'dark-green', hat: 'felt', hatColour: 'wine' }).root
  assert.equal(part(kid, 'Shirt').material.color.getHex(), hexOf(clothColours.orange))
  assert.equal(part(kid, 'Trousers').material.color.getHex(), hexOf(clothColours.brown))
  assert.equal(part(kid, 'Jacket').material.color.getHex(), hexOf(clothColours['dark-green']))
  const kidSkirt = child({ detail: 'low', hair: 'none', bottom: 'skirt', skirt: 'plum' }).root
  assert.equal(part(kidSkirt, 'Skirt').material.color.getHex(), hexOf(clothColours.plum))
})

test('custom #rrggbb cloth colours work across garments, patterns, merged mesh and GLB export', async () => {
  const custom = { shirt: '#2b593f', trousers: '#6d2e46', shoes: '#4A3728', jacketColour: '#c45b28', pocketSquareColour: '#d9a441', hatColour: '#7c8288', tieColour: '#552244', scarfColour: '#1e3d30' }
  const { root } = human({ detail: 'low', hair: 'none', top: 'button-up', jacket: 'blazer', pocketSquare: 'folded', hat: 'felt', tie: 'long', scarf: 'loop', ...custom })
  assert.equal(part(root, 'Shirt').material.color.getHex(), hexOf(0x2b593f))
  assert.equal(part(root, 'Trousers').material.color.getHex(), hexOf(0x6d2e46))
  assert.equal(part(root, 'Shoes').material.color.getHex(), hexOf(0x4a3728))
  assert.equal(part(root, 'Jacket').material.color.getHex(), hexOf(0xc45b28))
  assert.ok(part(root, 'PocketSquare'))

  const checked = human({ detail: 'low', hair: 'none', shirt: '#2b593f', pattern: 'checks', bottom: 'skirt', skirt: '#6d2e46', skirtPattern: 'stripes' }).root
  assert.equal(part(checked, 'Shirt').material.map?.name, 'checks')
  assert.equal(part(checked, 'Skirt').material.map?.name, 'stripes')

  const merged = human({ detail: 'low', meshes: 'merged', hair: 'none', shirt: '#2b593f', trousers: '#6d2e46', jacket: 'zip', jacketColour: '#c45b28' }).root
  assert.ok(part(merged, 'Figure')?.userData?.parts)

  const kid = child({ detail: 'low', hair: 'none', shirt: '#c45b28', trousers: '#2b593f', shoes: '#4a3728', jacket: 'blazer', jacketColour: '#6d2e46' }).root
  assert.equal(part(kid, 'Shirt').material.color.getHex(), hexOf(0xc45b28))
  assert.equal(part(kid, 'Trousers').material.color.getHex(), hexOf(0x2b593f))
  assert.equal(part(kid, 'Jacket').material.color.getHex(), hexOf(0x6d2e46))

  installCanvas()
  const glb = await new GLTFExporter().parseAsync(root, { binary: true })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(glb, '')
  assert.equal(scene.getObjectByName('Shirt').material.color.getHex(), hexOf(0x2b593f))
  assert.equal(scene.getObjectByName('Jacket').material.color.getHex(), hexOf(0xc45b28))
})

test('catalog, validate and share links agree on named and custom cloth colours and reject invalid values', () => {
  const names = Object.keys(clothColours)
  const h = catalog.recipes.human.parameters
  const c = catalog.recipes.child.parameters
  for (const p of [h, c]) assert.deepEqual(p.socks.enum, ['none', 'dark', ...names])
  for (const key of ['hatColour', 'jacketColour', 'pocketSquareColour', 'tieColour', 'scarfColour', 'skirt']) {
    assert.equal(h[key].type, 'colour', `human.${key}.type`)
    assert.deepEqual(h[key].enum, names, `human.${key}.enum`)
  }
  for (const key of ['shirt', 'trousers', 'shoes']) {
    assert.equal(h[key].type, 'colour', `human.${key}.type`)
    assert.deepEqual(h[key].enum, [...names, 'none'], `human.${key}.enum`)
  }
  for (const key of ['shirt', 'jacketColour', 'trousers', 'skirt', 'hatColour', 'shoes']) {
    assert.equal(c[key].type, 'colour', `child.${key}.type`)
    assert.deepEqual(c[key].enum, names, `child.${key}.enum`)
  }
  validate(catalog, 'human', { shirt: 'dark-green', trousers: 'wine', shoes: 'brown', jacket: 'blazer', jacketColour: '#335544' })
  validate(catalog, 'child', { shirt: '#c85c24', trousers: 'grey', shoes: 'plum' })
  for (const bad of ['#fff', '#12345g', 'pink', 'toString', '', 123, null]) {
    assert.throws(() => human({ shirt: bad }), RangeError)
    assert.throws(() => child({ shirt: bad }), RangeError)
    assert.throws(() => validate(catalog, 'human', { shirt: bad }), RangeError)
    assert.throws(() => validate(catalog, 'child', { shirt: bad }), RangeError)
  }
  assert.throws(() => human({ skirt: 'none' }), RangeError)
  assert.throws(() => validate(catalog, 'human', { skirt: 'none' }), RangeError)
  assert.throws(() => child({ shirt: 'none' }), RangeError)
  assert.throws(() => validate(catalog, 'child', { shirt: 'none' }), RangeError)

  const link = modelHash(catalog, 'human', { shirt: '#2b593f', trousers: 'wine', jacket: 'blazer', jacketColour: 'dark-green' })
  const back = readModel(catalog, link)
  assert.equal(back.options.shirt, '#2b593f')
  assert.equal(back.options.trousers, 'wine')
  assert.equal(back.options.jacketColour, 'dark-green')
})
