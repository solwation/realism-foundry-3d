import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { choiceName, kindNames, nameOf } from '../site/words.js'
import { arrange, swatchesOf, switchOf, unplaced } from '../site/settings.js'

const catalog = JSON.parse(readFileSync('catalog.json'))
const recipes = Object.entries(catalog.recipes), choices = p => p.type === 'finish' ? catalog.finishes : p.enum

test('every setting has a place, once, and the file comes last', () => {
  for (const [kind, { parameters }] of recipes) {
    assert.deepEqual(unplaced(kind, parameters), [], kind + ': give the setting a place in site/settings.js')
    const groups = arrange(kind, parameters), keys = groups.flatMap(([, keys]) => keys)
    assert.deepEqual([...keys].sort(), Object.keys(parameters).sort(), kind)
    assert.equal(new Set(groups.map(([name]) => name)).size, groups.length)
    if (groups.some(([name]) => name === 'Export')) assert.equal(groups.at(-1)[0], 'Export')
  }
})
test('a setting without a place is still shown', () => {
  assert.deepEqual(arrange('mug', { height: {}, novelty: {} }), [['Look', ['novelty']], ['Size', ['height']]])
  assert.deepEqual(unplaced('mug', { height: {}, novelty: {} }), ['novelty'])
})
test('names in a group are told apart', () => {
  for (const [kind, { parameters }] of recipes) for (const [group, keys] of arrange(kind, parameters)) {
    const names = keys.map(key => nameOf(kind, key))
    assert.equal(new Set(names).size, names.length, `${kind} ${group}: ${names}`)
  }
  assert.equal(nameOf('human', 'shirt'), 'Shirt colour')
  assert.equal(nameOf('chest', 'seatHeight'), 'Seat height')
  assert.equal(choiceName('colour-block'), 'Colour block')
})
test('choices get a switch, colours or words', () => {
  assert.deepEqual(switchOf('ticks', [12, 60]), [12, 60])
  assert.deepEqual(switchOf('rack', ['rack', 'none']), ['none', 'rack'])
  assert.equal(switchOf('base', ['plinth', 'legs']), null)
  assert.equal(swatchesOf('base', ['plinth', 'legs']), null)
  assert.equal(swatchesOf('colour', ['navy', 'unheard-of']), null)
  assert.deepEqual(swatchesOf('skin', ['deep']), [0x4c3329])
  // A list of colours may not lose its swatches because one new colour lacks a value.
  for (const [kind, { parameters }] of recipes) for (const [key, p] of Object.entries(parameters)) {
    if ((p.type === 'colour' || p.type === 'finish') && choices(p)) assert.ok(swatchesOf(key, choices(p)), `${kind} ${key}: ${choices(p)}`)
  }
})
test('every kind of model has a name', () => {
  assert.deepEqual(Object.keys(kindNames).sort(), recipes.map(([kind]) => kind).sort(), 'name the kind in site/words.js')
  assert.ok(Object.values(kindNames).every(name => /^[A-Z]/.test(name)))
})
test("a tree's size comes before its other settings", () => {
  const groups = Object.fromEntries(arrange('tree', catalog.recipes.tree.parameters))
  assert.deepEqual(groups.Size.slice(0, 2), ['height', 'spread'])
  assert.equal(groups.Size.at(-1), 'seed')
})
