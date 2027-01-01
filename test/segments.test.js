import test from 'node:test'
import assert from 'node:assert/strict'
import catalog from '../catalog.json' with { type: 'json' }
import { glass, jigger, shaker } from '../src/objects.js'
import { coaster } from '../src/bar-tools.js'
import { bottle } from '../src/bottle.js'
import { bell } from '../src/bell.js'
import { drink } from '../src/drink.js'
import { bean, espresso, grinder, jug } from '../src/espresso.js'
import { gramophone } from '../src/gramophone.js'
import { mug } from '../src/mug.js'
import { saucer } from '../src/saucer.js'
import { spoon } from '../src/spoon.js'
import { board } from '../src/timber.js'
import { DISTANCES, TOLERANCE, adviceFor, controlsOf, pixelScale, roundSize, sidesFor, smoothFrom, suggest, widestRing } from '../site/segments.js'

const factories = { glass, jigger, shaker, espresso, grinder, jug, gramophone, mug, saucer, spoon, coaster, bean, bell, drink }
const { recipes } = catalog, screen = { fov: 36, height: 724 }
const measure = (kind, params, root = factories[kind](params).root) => roundSize(root, controlsOf(recipes[kind], params).segments, segments => factories[kind]({ ...params, segments }).root)
const segmented = Object.keys(recipes).filter(kind => recipes[kind].parameters.segments)

test('the fewest sides that stay within the tolerance of the true circle', () => {
  for (const radius of [.02, .045, .15, .4]) for (const distance of DISTANCES) {
    const sides = sidesFor({ radius, distance, ...screen })
    const error = n => radius * (1 - Math.cos(Math.PI / n)) * pixelScale(screen.fov, screen.height) / distance
    assert.ok(error(sides) <= TOLERANCE + 1e-9)
    assert.ok(sides === 3 || error(sides - 1) > TOLERANCE)
    assert.ok(smoothFrom({ radius, sides, ...screen }) <= distance + 1e-9)
    assert.ok(sides === 3 || smoothFrom({ radius, sides: sides - 1, ...screen }) > distance)
  }
  // By hand: one metre covers 1000 pixels here, so the 100 mm radius covers 100. acos(1 - .25 / 100) is .07072, and pi over that is 44.4.
  assert.equal(sidesFor({ radius: .1, distance: 1, fov: 2 * Math.atan(.5) * 180 / Math.PI, height: 1000 }), 45)
})
test('farther, smaller, wider angled and shorter views never need more', () => {
  const never = (list, to) => list.map(to).reduce((last, n) => { assert.ok(n <= last, `${n} after ${last}`); return n }, Infinity)
  const from = { radius: .1, distance: 1, ...screen }, far = Array.from({ length: 200 }, (_, i) => .02 * 1.06 ** i)
  assert.equal(never(far, distance => sidesFor({ ...from, distance })), 3)
  for (const kind of segmented) never(far, distance => suggest({ ...from, distance }, recipes[kind].parameters.segments).count)
  never([.4, .2, .1, .05, .01], radius => sidesFor({ ...from, radius }))
  never([20, 36, 60, 90], fov => sidesFor({ ...from, fov }))
  never([2000, 1000, 500, 200], height => sidesFor({ ...from, height }))
  assert.ok(sidesFor({ ...from, radius: .3 }) > sidesFor({ ...from, radius: .03 }) * 2)
})
test('suggestions fit the limits of each recipe', () => {
  assert.ok(segmented.length >= 10)
  for (const kind of segmented) {
    const limits = recipes[kind].parameters.segments
    for (const [distance, count, limit] of [[1e-4, limits.max, 'maximum'], [1e4, limits.min, 'minimum']]) {
      const s = suggest({ radius: .05, distance, ...screen }, limits)
      assert.equal(s.count, count)
      assert.equal(s.limit, limit)
    }
    for (const distance of DISTANCES) {
      const { count, needed, limit } = suggest({ radius: .05, distance, ...screen }, limits)
      assert.ok(Number.isInteger(count) && (limit || count % 4 === 0) && count >= limits.min && count <= limits.max)
      assert.ok(limit || (count >= needed && count < needed + 4))
    }
  }
})
test('the round size comes from the model, whatever its segments are', () => {
  for (const kind of Object.keys(factories)) {
    const { min, max } = recipes[kind].parameters.segments
    const found = [min, min + 5, Math.min(max, 100)].map(segments => [segments, widestRing(factories[kind]({ segments }).root)])
    if (kind === 'spoon' || kind === 'bean') {
      assert.ok(found.every(([, ring]) => ring === null))
      continue
    }
    for (const [segments, ring] of found) {
      // A bell has an even number, and a record more sides than segments. Never fewer.
      assert.ok(['bell', 'gramophone'].includes(kind) ? ring.sides >= segments : ring.sides === segments, `${kind} has ${ring.sides} sides at ${segments}`)
      assert.ok(Math.abs(ring.radius / found[0][1].radius - 1) < .01, kind)
    }
  }
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < .01, `${a} is not ${b}`)
  near(widestRing(saucer({ radius: .1 }).root).radius, .1)
  near(widestRing(saucer({ radius: .05, well: .02 }).root).radius, .05)
  // The handle is not part of the circle.
  near(widestRing(mug().root).radius, .04)
  // Whichever way it faces, and wherever it stands.
  const { root } = jigger()
  root.rotation.set(1, 2, 3)
  root.position.set(5, 1, 0)
  near(widestRing(root).radius, .0205)
  assert.equal(widestRing(board().root), null)
})
test('every number of segments that a recipe allows gives a sound model', () => {
  assert.deepEqual(Object.keys(factories).sort(), [...segmented].sort())
  for (const kind of segmented) {
    const { min, max } = recipes[kind].parameters.segments
    for (let segments = min; segments <= max; segments++) factories[kind]({ segments }).root.traverse(({ name, geometry }) => {
      if (geometry) for (const attribute of ['position', 'normal']) {
        // One number that is not finite makes the sum so too.
        let sum = 0
        for (const n of geometry.attributes[attribute].array) sum += n
        assert.ok(Number.isFinite(sum), `${kind} at ${segments}: ${attribute} of ${name}`)
      }
    })
  }
})
test('advice compares sizes and leaves the model and its options alone', () => {
  const advise = (kind, params, { root }) => adviceFor({ recipe: recipes[kind], params, size: measure(kind, params, root), view: .3, ...screen })
  const params = Object.freeze({ radius: .1, segments: 48 }), model = saucer(params)
  const before = model.root.children.map(m => [...m.geometry.attributes.position.array])
  const large = advise('saucer', params, model), small = advise('jigger', {}, jigger())
  assert.deepEqual(model.root.children.map(m => [...m.geometry.attributes.position.array]), before)
  assert.deepEqual(large.rows.map(r => r.distance), [...DISTANCES, .3])
  for (const [i, row] of large.rows.entries()) assert.ok(row.count > small.rows[i].count || row.limit === 'minimum')
  assert.match(large.intro, /^Now 48 segments.*200\u00a0mm across with 48 sides/)
  assert.match(large.why, /estimate for a smooth outline/)
  assert.equal(large.rows[0].enough, false)
  assert.equal(large.rows[3].enough, true)
  assert.match(advise('spoon', {}, spoon()).intro, /no full circle/)
  // The beer mug keeps enough sides for its flat columns, however few segments it is given.
  const mugs = advise('glass', { shape: 'beerMug', segments: 12 }, glass({ shape: 'beerMug', segments: 12 }))
  assert.match(mugs.intro, /^Now 12 segments.*with 40 sides/)
  assert.equal(mugs.rows[1].enough, true)
})
test('a suggestion that is used makes enough sides', () => {
  for (const [kind, options] of [...Object.keys(factories).map(kind => [kind, {}]), ['gramophone', { detail: 'light' }], ['gramophone', { detail: 'light', segments: 32 }], ['bell', { detail: 'light' }], ['bell', { detail: 'light', segments: 24 }], ['glass', { shape: 'beerMug' }]]) {
    const advise = params => adviceFor({ recipe: recipes[kind], params, size: measure(kind, params), view: .3, ...screen })
    for (const [i, { count, limit }] of advise(options).rows.entries()) {
      const { rows, now } = advise({ ...options, segments: count })
      assert.equal(now, count)
      assert.ok(rows[i].enough || limit === 'maximum', `${kind} ${JSON.stringify(options)} at ${rows[i].distance} m with ${count}`)
    }
  }
})
test('a model without segments says so and names its own choice', () => {
  const plain = adviceFor({ recipe: recipes.board, params: {}, size: roundSize(board().root), view: 1, ...screen })
  assert.deepEqual(plain, { intro: 'This model has no adjustable segments. Its recipe sets the detail itself.', rows: [] })
  const low = adviceFor({ recipe: recipes.bottle, params: { detail: 'low' }, size: roundSize(bottle({ detail: 'low' }).root), view: 1, ...screen })
  assert.match(low.intro, /no adjustable segments\. Level of detail sets.*now Low \(Shelf, Low, High\)\..*with 24 sides/)
  assert.equal(low.rows.length, 0)
  // The whole figure has detail even without hair. Low overrides all local choices.
  const whole = { key: 'detail', choices: ['high', 'medium', 'low'], value: 'high' }, local = key => ({ key, choices: ['high', 'low'], value: 'high' })
  const dressed = { hat: 'felt', shoeStyle: 'heels' }
  assert.deepEqual(controlsOf(recipes.human, { hair: 'none' }).details, [whole, local('eyeDetail'), local('trouserDetail')])
  assert.deepEqual(controlsOf(recipes.human).details, [whole, local('hairDetail'), local('eyeDetail'), local('trouserDetail')])
  assert.deepEqual(controlsOf(recipes.human, dressed).details.map(d => d.key), ['detail', 'hairDetail', 'eyeDetail', 'hatDetail', 'trouserDetail', 'shoeDetail'])
  assert.deepEqual(controlsOf(recipes.human, { ...dressed, detail: 'low' }).details, [{ ...whole, value: 'low' }])
  // Trouser detail rests until trousers are worn.
  assert.deepEqual(controlsOf(recipes.human, { trousers: 'none' }).details.map(d => d.key), ['detail', 'hairDetail', 'eyeDetail'])
})
