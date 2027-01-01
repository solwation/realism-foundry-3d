import assert from 'node:assert/strict'
import test from 'node:test'
import { Texture } from 'three'
import { human, humanSteps } from '../src/people.js'

const room = { detail: 'low', meshes: 'merged', skeleton: 'humanoid' }
const kinds = {
  'one mesh on a bar stool': { ...room, seed: 3, stand: 'seat', seat: .7, bottom: 'skirt', hair: 'waves', hold: 'left' },
  'one mesh with a mug and glasses': { ...room, seed: 5, hold: 'right-mug', glasses: 'round', beard: 'full', complexion: 'freckled', necklace: 'pendant', ring: 'left-ring', watch: 'left-square' },
  'one mesh with a hand on the table and a leg over the other': { ...room, seed: 4, stand: 'seat', surface: .75, rest: 'left', hold: 'right', legs: 'right-ankle', figure: 0, bottom: 'dress' },
  'one mesh in a blazer with crossed knees': { ...room, seed: 6, stand: 'seat', legs: 'left-knee', jacket: 'blazer', top: 'button-up' },
  'separate meshes that walk': { detail: 'low', skeleton: 'humanoid', animation: 'walk', headphones: 'over-ear', hair: 'short' },
  'full detail with live expressions': { seed: 7, skeleton: 'humanoid', expressions: 'live', hat: 'party', top: 'button-up', headphones: 'neck', earrings: 'hoops', bracelet: 'right-braided' },
  'one mesh in a blazer and a roll-neck, with live expressions': { ...room, seed: 2, jacket: 'blazer', top: 'roll-neck', expressions: 'live', hair: 'loose' },
  'one mesh in a roll-neck on a bar stool': { ...room, seed: 4, top: 'roll-neck', bottom: 'skirt', stand: 'seat', seat: .7 },
  'separate meshes in a zipped jacket over a tie that walk': { detail: 'low', skeleton: 'humanoid', animation: 'walk', jacket: 'zip', top: 'polo', tie: 'long' },
  'full detail in a blazer, with live expressions': { seed: 6, skeleton: 'humanoid', jacket: 'blazer', top: 'button-up', jacketPattern: 'checks', expressions: 'live' },
  'full detail in a roll-neck': { seed: 8, skeleton: 'humanoid', top: 'roll-neck' }
}

/** Every number of a person: places, normals, colours, weights, targets, textures, bones and clips. */
function numbersOf({ root }) {
  const out = [], numbers = geometry => [geometry.index?.array, ...Object.entries(geometry.attributes).map(([name, a]) => [name, a.array]),
    ...Object.entries(geometry.morphAttributes).map(([name, list]) => [name, list.map(a => [a.name, a.array])])]
  root.traverse(node => out.push([node.name, node.matrix.toArray(), node.position.toArray(), node.quaternion.toArray(), node.geometry && numbers(node.geometry),
    node.skeleton?.boneInverses.map(m => m.toArray()),
    [node.material ?? []].flat().map(m => [m.name, m.color?.toArray(), m.roughness, Object.entries(m).filter(([, v]) => v instanceof Texture).map(([name, v]) => [name, v.image?.data])])]))
  return [out, root.animations.map(clip => clip.toJSON().tracks)]
}
/** Runs the steps to the end and counts the turns. */
function finish(steps) {
  for (let turns = 0; ; turns++) { const { done, value } = steps.next(); if (done) return { turns, value } }
}

for (const [name, options] of Object.entries(kinds)) test('steps make the same person: ' + name, () => {
  const { turns, value } = finish(humanSteps(options, () => true))
  assert.ok(turns > 5000, `yields ${turns} times`)
  // Another skin in between, so that nothing is taken from the one before.
  human({ ...room, seed: 11, freckles: .4 })
  assert.deepEqual(numbersOf(value), numbersOf(human(options)))
})

test('steps wait only when the time is up', () => {
  assert.equal(humanSteps(room).next().done, true)
  let left = 3
  const { turns } = finish(humanSteps(room, () => left-- > 0))
  assert.equal(turns, 3)
  assert.throws(() => humanSteps({ ...room, hair: 'none such' }).next(), /Unknown hair/)
})

test('two people can be made at the same time', () => {
  const a = kinds['one mesh on a bar stool'], b = kinds['one mesh in a blazer and a roll-neck, with live expressions'], both = [humanSteps(a, () => true), humanSteps(b, () => true)], made = []
  while (!made[0] || !made[1]) both.forEach((steps, i) => {
    for (let n = 0; n < 7 + i && !made[i]; n++) { const { done, value } = steps.next(); if (done) made[i] = value }
  })
  assert.deepEqual(numbersOf(made[0]), numbersOf(human(a)))
  assert.deepEqual(numbersOf(made[1]), numbersOf(human(b)))
})

for (const name of ['one mesh with a mug and glasses', 'one mesh in a blazer and a roll-neck, with live expressions', 'separate meshes in a zipped jacket over a tie that walk']) test('a person that is given up halfway leaves nothing behind: ' + name, () => {
  const options = kinds[name], whole = numbersOf(human(options)), { turns } = finish(humanSteps(options, () => true))
  for (const part of [.02, .3, .6, .95]) {
    human({ ...room, seed: 12, freckles: .5 })
    const steps = humanSteps(options, () => true)
    for (let n = 0; n < turns*part; n++) steps.next()
    assert.deepEqual(steps.return(), { value: undefined, done: true })
    assert.deepEqual(numbersOf(human(options)), whole)
  }
})
