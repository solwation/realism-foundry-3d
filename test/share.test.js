import { bottleClosures, bottleRadius } from '../src/bottle.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, casesFor, rejectedFor } from '../ci/cases.js'
import { settings, modelHash, readModel } from '../tools/share.js'

test('links round trip all catalogue choices, limits and presets', () => {
  for (const [kind, { parameters }] of Object.entries(catalog.recipes)) {
    for (const { options } of casesFor(kind)) {
      const hash = modelHash(catalog, kind, options)
      const model = readModel(catalog, hash)
      assert.deepEqual(model, { kind, options: settings(catalog, kind, options), entry: null })
      assert.deepEqual(Object.keys(model.options), Object.keys(parameters).sort())
      assert.equal(modelHash(catalog, kind, model.options), hash)
    }
    for (const options of rejectedFor(kind)) assert.throws(() => modelHash(catalog, kind, options))
  }
  for (const entry of catalog.saved) {
    const { kind, options } = entry
    const saved = modelHash(catalog, kind, options, entry)
    assert.equal(readModel(catalog, saved).entry, entry)
    assert.notEqual(saved, modelHash(catalog, kind, options))
  }
})

test('links resolve dependent sizes and retain intentional nulls and exact values', () => {
  assert.equal(settings(catalog, 'espresso', { width: .399 }).groups, 1)
  assert.equal(settings(catalog, 'espresso', { width: .4 }).groups, 2)
  assert.equal(settings(catalog, 'espresso', { width: .4, groups: 1 }).groups, 1)
  assert.throws(() => modelHash(catalog, 'espresso', { width: .28, groups: 2 }))
  assert.equal(settings(catalog, 'spoon', { style: 'bar' }).length, .29)
  assert.equal(settings(catalog, 'banquette', { bays: 3 }).length, 3 * .59625)
  assert.equal(settings(catalog, 'banquette', { length: 1.2 }).bays, 2)
  assert.equal(settings(catalog, 'mug', {}).attachment, .0495)
  const options = { diameter: .257, depth: .1285, second: null }
  const hash = modelHash(catalog, 'clock', options)
  const result = readModel(catalog, hash)
  for (const [key, value] of Object.entries(options)) assert.equal(result.options[key], value)
  assert.equal(hash, modelHash(catalog, 'clock', { second: null, depth: .1285, diameter: .257 }))
})

test('new controls take defaults while previously encoded choices keep their meaning', () => {
  const hash = modelHash(catalog, 'human', { seed: 65535, figure: .73 })
  const next = structuredClone(catalog)
  const defs = next.recipes.human.parameters
  defs.additional = { min: 0, max: 1, default: .48 }
  defs.age.default = 38
  assert.deepEqual(readModel(next, hash).options, { ...readModel(catalog, hash).options, additional: .48 })
  defs.height.unit = 'cm'
  assert.throws(() => readModel(next, hash))
  defs.height.unit = catalog.recipes.human.parameters.height.unit
  defs.renamed = defs.seed
  delete defs.seed
  assert.throws(() => readModel(next, hash))
})

test('reject corrupt data, private inputs, unsupported versions and unknown or changed presets', () => {
  const entry = catalog.saved.find(e => e.name === 'Walnut clock')
  const hash = modelHash(catalog, entry.kind, entry.options, entry)
  for (const bad of [hash + 'x', hash.slice(0,-2), hash.replace('1.', '2.'), '#model=1.???.a', '#model=1.' + 'x'.repeat(4096)]) {
    assert.throws(() => readModel(catalog, bad))
  }
  assert.throws(() => modelHash(catalog, 'human', { skinMap: {} }))
  assert.throws(() => modelHash(catalog, 'clock', {}, { ...entry, path: 'https://example.com/model.glb' }))
  assert.throws(() => readModel({ ...catalog, saved: [] }, hash))
  assert.throws(() => readModel({ ...catalog, saved: [{ ...entry, options: {} }] }, hash))
  assert.throws(() => readModel({ ...catalog, schemaVersion: 2 }, hash))
})

test('earlier human links keep their pose when the animation control is added', () => {
  const old = structuredClone(catalog)
  delete old.recipes.human.parameters.animation
  const entry = old.saved.find(item => item.name === 'Woman')
  for (const link of [modelHash(old, 'human', entry.options, entry), modelHash(old, 'human', { skeleton: 'humanoid', hold: 'both' })]) {
    const { options } = readModel(catalog, link)
    assert.deepEqual(options, { ...readModel(old, link).options, animation: 'none' })
  }
})

test('all bottle link sizes round trip at each height and closure limit', () => {
  for (const shape of catalog.recipes.bottle.parameters.shape.enum) for (const closure of bottleClosures(shape)) {
    for (const height of [.09, null, .45]) {
      const { min, natural, max } = bottleRadius(shape, height, closure)
      for (const radius of [min, null, max]) {
        const hash = modelHash(catalog, 'bottle', { shape, closure, height, radius })
        assert.equal(readModel(catalog, hash).options.radius, radius ?? natural)
      }
      assert.throws(() => modelHash(catalog, 'bottle', { shape, closure, height, radius: min - .0001 }))
      assert.throws(() => modelHash(catalog, 'bottle', { shape, closure, height, radius: max + .0001 }))
    }
  }
})

test('square bottle links keep their width and depth independently', () => {
  const shape = 'square'
  for (const closure of bottleClosures(shape)) for (const height of [.09, null, .45]) {
    const { min, max } = bottleRadius(shape, height, closure)
    for (const radius of [min, max]) for (const depth of [2 * min, null, 2 * max]) {
      const hash = modelHash(catalog, 'bottle', { shape, closure, height, radius, depth })
      const saved = readModel(catalog, hash).options
      assert.equal(saved.radius, radius)
      assert.equal(saved.depth, depth ?? 2 * radius)
    }
    for (const depth of [2 * min - .0001, 2 * max + .0001]) assert.throws(() => modelHash(catalog, 'bottle', { shape, closure, height, depth }))
  }
  assert.throws(() => modelHash(catalog, 'bottle', { shape: 'beer', depth: .054 }))
})
