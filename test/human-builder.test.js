import test from 'node:test'
import assert from 'node:assert/strict'
import { ageOf, boneShare, childAgeOf, eyeOf, humanBuilder, idsOf, macroWeights, parseObj, parseSkeleton, parseTarget, parseWeights, Pose } from '../src/human.ts'

const profile = { male: false, age: .5, muscle: .5, weight: .5, height: .75, ethnic: { african: 1, asian: 0, caucasian: 0 } }
const base = parseObj(`v 0 0 0
v 1 1 1
v 2 0 0
v -1 3 1
v 1 3 1
v 0 6 1
v 0 9 3
g body
f 3 2 1
g helper-l-eye
f 4 5 6`)
const targets = new Map([
  ['macrodetails/african-female-young', parseTarget('6 0 1 0\n1 1 0 0')],
  ['macrodetails/universal-female-young-averagemuscle-averageweight', parseTarget('5 0 3 0')],
  ['macrodetails/height/female-young-averagemuscle-averageweight-maxheight', parseTarget('0 0 -2 0')],
  ['head/feature', parseTarget('1 4 0 2\n5 0 0 6')]
])

test('offline profiles keep every original index, including helper and joint-only vertices', async () => {
  const before = structuredClone(base)
  const [first, cached] = targets.entries().next().value
  const cache = new Map([[first, cached]]), calls = []
  const build = humanBuilder(base, async path => {
    calls.push(path)
    assert.ok(targets.has(path), path)
    return targets.get(path)
  }, cache)
  const [plain, detailed] = await Promise.all([build(profile), build(profile, { 'head/feature': .5, unused: 0 })])
  assert.deepEqual(plain, [[0,-1,0], [2,1,1], [2,0,0], [-1,3,1], [1,3,1], [0,9,1], [0,10,3]])
  assert.deepEqual(detailed, [[0,-1,0], [4,1,2], [2,0,0], [-1,3,1], [1,3,1], [0,9,4], [0,10,3]])
  const group = name => idsOf(base.faces.filter(f => f.group === name))
  assert.deepEqual(group('body').map(i => detailed[i]), [[2,0,0], [4,1,2], [0,-1,0]])
  assert.deepEqual(eyeOf(detailed, group('helper-l-eye')), { centre: [0,5,2], radius: 3, front: 4 })
  const rig = parseSkeleton('{"bones":{"neck":{"parent":null,"head":"a","tail":"b"}},"joints":{"a":[1,6],"b":[5]}}')
  const weights = parseWeights('{"weights":{"neck":[[1,3]],"jaw":[[1,1]]}}')
  const pose = new Pose(rig, detailed)
  assert.deepEqual(pose.head('neck'), [2,5.5,2.5])
  assert.deepEqual(pose.tail('neck'), detailed[5])
  assert.equal(boneShare(weights, new Set(['neck']), 1), .75)

  detailed[2][0] = 100
  assert.deepEqual(base, before)
  assert.deepEqual(await build(profile), plain)
  assert.deepEqual(cache, targets)
  assert.deepEqual(calls, [...targets.keys()].slice(1))
})

test('offline builds retry unavailable targets and reject unsafe details before loading them', async () => {
  let count = 0
  const build = humanBuilder(base, path => {
    if (++count === 1) throw Error('missing local file')
    assert.ok(targets.has(path), path)
    return targets.get(path)
  })
  const average = { ...profile, height: .5 }
  await assert.rejects(build(average), /missing local file/)
  assert.deepEqual((await build(average))[0], [0,0,0])
  await assert.rejects(build(average, { '../other': 1 }), RangeError)
  await assert.rejects(build(average, { invalid: NaN }), RangeError)
  assert.equal(count, 3)
})

const plainBody = age => macroWeights({ male: false, age, muscle: .5, weight: .5, height: .5, ethnic: { african: 1, asian: 0, caucasian: 0 } })
const shares = age => Object.fromEntries([...plainBody(age)].filter(([name]) => name.startsWith('african')).map(([name, w]) => [name.split('-')[2], +w.toFixed(4)]))

test('adults mix the young and the old shape alone, as before there were children', () => {
  assert.deepEqual([...plainBody(ageOf(25))], [['african-female-young', 1], ['universal-female-young-averagemuscle-averageweight', 1]])
  for (const years of [18, 25, 30, 57.5, 90]) {
    const old = 2 * ageOf(years) - 1, expected = new Map()
    for (const [age, w] of [['young', 1 - old], ['old', old]]) if (w > 1e-6) expected.set(`african-female-${age}`, w).set(`universal-female-${age}-averagemuscle-averageweight`, w)
    assert.deepEqual([...plainBody(ageOf(years))], [...expected], years + ' years')
  }
})

test('children from 4 to 14 mix the small child, the child and a little of the young adult', () => {
  assert.deepEqual(shares(childAgeOf(4)), { baby: .7143, child: .2857 })
  assert.deepEqual(shares(childAgeOf(9)), { child: 1 })
  assert.deepEqual(shares(childAgeOf(14)), { child: .6875, young: .3125 })
  let last = 0
  for (let years = 4; years <= 14; years += .25) {
    const age = childAgeOf(years), sum = Object.values(shares(age)).reduce((a, b) => a + b, 0)
    assert.ok(age > last && age < .5 && Math.abs(sum - 1) < 1e-3, years + ' years')
    last = age
  }
  for (const years of [3.9, 14.1, -1, NaN, undefined]) assert.throws(() => childAgeOf(years), RangeError)
})
