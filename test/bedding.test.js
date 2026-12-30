import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { modelHash, readModel } from '../tools/share.js'
import { bedLinen } from '../src/bedding.js'
import { loftBed, setBedding } from '../src/loft-bed.js'
import catalog from '../catalog.json' with { type: 'json' }

test('a furnished bed link from before the fabric controls opens with the original combination', () => {
  const hash = '#model=1.WyJtZXRyZXMiLCJsb2Z0QmVkIiwibG9mdC1iZWQtZnVybmlzaGVkIix7ImJlZGRpbmciOiJ1bm1hZGUiLCJib29rcyI6InN0YWNrIiwiY29tcHV0ZXIiOiJkZXNrdG9wIiwiZGV0YWlsIjoiaGlnaCIsImhlYWRwaG9uZXMiOiJzdGFuZCIsImxhbXAiOiJ0YWJsZSIsIm1hdHRyZXNzIjowLjEyfV0.1htk8jm'
  const { entry, options } = readModel(catalog, hash)
  assert.equal(entry.path, 'examples/loft-bed-furnished.glb')
  assert.equal(options.bedding, 'unmade')
  assert.equal(options.duvetCover, 'peach')
  assert.equal(options.pillowcase, 'mist')
})

test('the same fabrics fit either piece independently on a second bed', () => {
  const { duvetCover, pillowcase } = catalog.recipes.loftBed.parameters
  assert.deepEqual(duvetCover.enum, pillowcase.enum)
  const covers = new Map(), cases = new Map()
  for (const cover of duvetCover.enum) for (const pillow of pillowcase.enum) {
    const { root, setBedding } = bedLinen({ duvetCover: cover, pillowcase: pillow, detail: 'low' })
    assert.equal(root.children.length, 2)
    for (const [node, name, seen] of [['Duvet', cover, covers], ['Pillow', pillow, cases]]) {
      const { material } = root.getObjectByName(node)
      if (!seen.has(name)) seen.set(name, material)
      assert.deepEqual(material.map?.image.data, seen.get(name).map?.image.data)
      assert.equal(material.color.getHex(), seen.get(name).color.getHex())
    }
    for (const state of ['made', 'unmade']) {
      setBedding(state)
      const { min, max } = new Box3().setFromObject(root, true)
      assert.ok(Math.abs(min.y) < 1e-6 && min.x >= -1 && max.x <= 1 && min.z >= -.45 && max.z <= .45)
    }
  }
  for (const seen of [covers, cases]) assert.equal(new Set([...seen.values()].map(m => m.name)).size, seen.size)
  for (const options of [{ duvetCover: 'other' }, { pillowcase: null }, { bedding: 'off' }, { detail: 'medium' }]) {
    assert.throws(() => bedLinen(options), RangeError)
    assert.throws(() => loftBed(options), RangeError)
  }
})

test('shared matching and mixed sets keep print coordinates and folds through export and both poses', async () => {
  installCanvas()
  for (const choices of [
    { duvetCover: 'pineCheck', pillowcase: 'pineCheck', detail: 'high', mattress: .1, bedding: 'made' },
    { duvetCover: 'marigold', pillowcase: 'indigoStripe', detail: 'low', mattress: .15, bedding: 'unmade', computer: 'desktop', books: 'stack', lamp: 'table', headphones: 'stand' },
  ]) {
    const { options } = readModel(catalog, modelHash(catalog, 'loftBed', choices))
    const { root } = loftBed(options)
    const expected = bedLinen(choices).root
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    const duvet = scene.getObjectByName('Duvet')
    assert.equal(duvet.morphTargetInfluences[0], Number(choices.bedding === 'unmade'))
    assert.deepEqual(duvet.geometry.morphAttributes.position[0].array, expected.getObjectByName('Duvet').geometry.morphAttributes.position[0].array)
    for (const name of ['Duvet', 'Pillow']) {
      const mesh = scene.getObjectByName(name), own = expected.getObjectByName(name)
      const { width, height } = own.material.map.image
      assert.equal(mesh.material.name, own.material.name)
      assert.equal(mesh.material.map.userData.width, width)
      assert.equal(mesh.material.map.userData.height, height)
      for (const state of ['made', 'unmade', 'made']) {
        setBedding(scene, state)
        assert.equal(duvet.morphTargetInfluences[0], Number(state === 'unmade'))
        for (const key of ['uv', 'uv1', 'position']) assert.deepEqual(mesh.geometry.attributes[key]?.array, own.geometry.attributes[key]?.array)
        assert.deepEqual(mesh.geometry.index.array, own.geometry.index.array)
      }
    }
  }
})
