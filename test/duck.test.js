import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { duck, duckBones, duckMoves, duckPaintSteps, duckShapeSteps, duckSteps, poses, resting } from '../src/duck.js'
import { birds, jointNames, parentOf } from '../src/duck-body.js'
import { drain } from '../src/steps.js'
import { duckFace, mallard } from '../tools/bird-face.js'

const light = { detail: 'light' }, kinds = Object.keys(birds), near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what ?? ''} ${a} instead of ${b}`)
const boxOf = made => { made.root.updateMatrixWorld(true); const m = made.root.getObjectByProperty('isMesh', true), out = new Box3(), p = new Vector3(); for (let i = 0; i < m.geometry.attributes.position.count; i++) out.expandByPoint(m.applyBoneTransform(i, p.fromBufferAttribute(m.geometry.attributes.position, i)).applyMatrix4(m.matrixWorld)); return out }
const placeOf = (made, name) => { made.root.updateMatrixWorld(true); return new Vector3().setFromMatrixPosition(made.joints[name].matrixWorld) }

test('the birds have their own size and stand on the ground in every saved pose', () => {
  // Mallards are 50–65 cm long with the neck stretched out. Standing, the body and the head are all there is of it.
  for (const [bird, low, top] of [['drake', .53, .65], ['hen', .5, .6]]) { const { min, max } = boxOf(duck({ bird, pose: 'flying', ...light })), long = max.z - min.z; assert.ok(long > low && long < top, `${bird} ${long}`) }
  for (const [bird, long, high] of [['drake', .425, .34], ['hen', .4, .33], ['duckling', .11, .093]]) {
    const { min, max } = boxOf(duck({ bird, ...light }))
    near(max.z - min.z, long, long*.12, bird + ' length'); near(max.y, high, high*.08, bird + ' height')
    near(max.x + min.x, 0, 1e-4, bird + ' is even')
    for (const pose of Object.keys(poses)) {
      if (bird === 'duckling' && /off|fly|land/.test(pose)) { assert.throws(() => duck({ bird, pose }), /cannot fly/); continue }
      const made = duck({ bird, pose, ...light })
      near(boxOf(made).min.y, 0, 1e-5, bird + ' ' + pose)
      assert.equal(made.water > 0, Boolean(poses[pose].afloat), pose)
    }
  }
})

test('grown ducks have the heads of photographed mallards', () => {
  for (const bird of ['drake', 'hen']) { const face = duckFace(bird); for (const k in face) assert.ok(Math.abs(face[k]/mallard[k] - 1) < .1, `${bird} ${k} ${face[k]}`) }
})

test('a duckling is a day old: its bill, tarsus and body have the measures of a hatchling', () => {
  const { duckling, drake } = birds, far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), s = drain(duckShapeSteps({ bird: 'duckling' }))
  near(far(duckling.heel, duckling.toe), 2, .05, 'tarsus'); near(duckling.bill.long, 1.53, .05, 'bill'); near(far(drake.heel, drake.toe), 4.7, .25, 'tarsus of a drake')
  // Wisps of down carry the light of the skin they grow from.
  const { start, count } = s.parts.find(p => p.name === 'Down'), v = s.index[start]
  assert.ok(count > 6000); near(Math.hypot(s.normal[3*v], s.normal[3*v + 1], s.normal[3*v + 2]), 1, 1e-5)
})

test('one mesh, one material and a light level for a phone', () => {
  for (const bird of kinds) for (const [detail, most] of [['full', 12500], ['light', 2600]]) {
    const made = duck({ bird, detail }), meshes = []
    made.root.traverse(m => m.isMesh && meshes.push(m))
    assert.equal(meshes.length, 1)
    assert.ok(meshes[0].geometry.index.count/3 < most, `${bird} ${detail}: ${meshes[0].geometry.index.count/3}`)
    assert.equal(meshes[0].geometry.index.array.constructor, Uint16Array)
    assert.equal(meshes[0].material.map.image.width, detail === 'full' ? 1024 : 512)
    assert.equal(duck({ bird, detail }).material, made.material, 'a flock shares its plumage')
  }
})

test('every face looks outwards and every number is sound', () => {
  for (const bird of kinds) for (const detail of ['full', 'light']) {
    const s = drain(duckShapeSteps({ bird, detail })), at = i => [...s.position.slice(3*i, 3*i + 3)]
    for (const key of ['position', 'normal', 'tangent', 'uv', 'weights']) assert.ok(s[key].every(Number.isFinite), key)
    assert.ok(s.uv.every(v => v >= 0 && v <= 1))
    for (let i = 0; i < s.weights.length; i += 4) near(s.weights[i] + s.weights[i + 1] + s.weights[i + 2] + s.weights[i + 3], 1, 1e-6)
    for (const { name, start, count } of s.parts) {
      const middle = [0, 0, 0]
      let much = 0
      for (let i = start; i < start + count; i++) at(s.index[i]).forEach((v, k) => { middle[k] += v/count })
      for (let i = start; i < start + count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => new Vector3(...at(s.index[i + k]))), n = b.clone().sub(a).cross(c.sub(a)); much += n.dot(a.sub(new Vector3(...middle))) }
      // The underside of a wing looks down into its own arch, and the curls and the down have both sides.
      if (!/under|Curls|Down/.test(name)) assert.ok(much > 0, `${bird} ${detail} ${name}`)
    }
  }
})

test('the feet stay where they stand while the duck walks', () => {
  for (const bird of kinds) {
    const made = duck({ bird, ...light }), k = made.withers/.2, still = {}
    for (let i = 0; i < 200; i++) {
      const travel = .001 + i*.0025*k
      made.setPose({ travel })
      for (const side of ['Left', 'Right']) {
        const foot = placeOf(made, 'Foot' + side), at = foot.z + travel
        if (foot.y < .0078*k) { if (still[side] !== undefined) near(at, still[side], .0015*k, bird + ' ' + side); still[side] = at } else still[side] = undefined
      }
    }
  }
})

test('the head goes under water, back among the feathers and to the wing', () => {
  const made = duck(light), head = pose => { made.setPose(pose); return placeOf(made, 'Jaw') }
  assert.ok(head({ afloat: 1 }).y > .15); assert.ok(head({ afloat: 1, dip: 1, pitch: .2 }).y < 0, 'dabbling'); assert.ok(head({ afloat: 1, upend: 1 }).y < -.15, 'upended')
  const tail = placeOf(made, 'Tail')
  assert.ok(tail.y > .05, 'the tail stays above the water')
  assert.ok(head({ sit: 1, tuck: 1 }).z < .07); for (const side of [1, -1]) assert.ok(side*head({ preen: 1, side }).x > .05)
})

test('moves are smooth, known and come back to where they began', () => {
  for (const bird of kinds) for (const [name, { at, long }] of Object.entries(duckMoves)) for (const afloat of [0, 1]) {
    if (bird === 'duckling' && /takeOff|fly|glide|land|flapWings/.test(name)) continue
    let before
    for (let t = 0; t <= (long ?? 4); t += 1/120) {
      // A duckling walks as fast for its size as a grown duck.
      const pose = at(t, { afloat, ...name === 'walk' && { speed: .016*birds[bird].withers } }), bones = duckBones(bird, pose)
      for (const [key, value] of Object.entries(pose)) assert.ok(Object.hasOwn(resting, key) && Number.isFinite(value), name + ' ' + key)
      for (const joint of jointNames) {
        const { turn, at: place } = bones[joint]
        near(Math.hypot(...turn), 1, 1e-6, name + ' ' + joint)
        if (before) {
          const same = Math.abs(turn.reduce((s, v, i) => s + v*before[joint].turn[i], 0)), moved = Math.hypot(...place.map((v, i) => v - before[joint].at[i]))
          assert.ok(same > .93, `${bird} ${name} ${joint} jumps at ${t.toFixed(2)}: ${same}`); assert.ok(moved < 2.5, `${name} ${joint} moves ${moved}`)
        }
      }
      before = bones
    }
  }
})

test('a duck made in steps is the same duck, and its numbers need no Three.js', () => {
  const steps = duckSteps({ bird: 'hen', ...light }, () => true)
  while (!steps.next().done);
  for (const file of ['duck-body.js', 'duck-plumage.js', 'duck-rig.js', 'noise.js', 'steps.js']) assert.doesNotMatch(readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), /from 'three/, file)
  const a = drain(duckPaintSteps({ bird: 'drake', size: 128 })), b = drain(duckPaintSteps({ bird: 'drake', size: 128 }, () => true))
  assert.deepEqual(a, b)
  assert.ok(structuredClone(a).colour.length === 128*128*4)
  for (const name of Object.keys(parentOf)) assert.ok(jointNames.indexOf(parentOf[name]) < jointNames.indexOf(name), name)
})

test('ducks refuse what they do not know', () => {
  for (const bad of [{ bird: 'goose' }, { pose: 'sitting' }, { detail: 'low' }, { size: 2 }, { size: NaN }, { bird: 'duckling', pose: 'flying' }]) assert.throws(() => duck(bad), RangeError, JSON.stringify(bad))
  const { setPose } = duck(light)
  assert.throws(() => setPose({ jump: 1 }), /Unknown movement/); assert.throws(() => setPose({ look: NaN }), /Expected a number/)
  near(duck({ size: 1.3, ...light }).withers, .26, 1e-9)
})

test('a duck that stops brings its feet under itself without a jump, and blinks', () => {
  const { joints, setPose, root } = duck({ detail: 'light' }), foot = () => { root.updateMatrixWorld(true); return joints.FootLeft.getWorldPosition(new Vector3()) }
  setPose({ travel: .05, stepping: 0 }); const stopped = foot()
  setPose({}); assert.ok(stopped.distanceTo(foot()) < 1e-6)
  let last = null
  for (let i = 0; i <= 40; i++) { setPose({ travel: .05, stepping: i/40 }); const at = foot(); if (last) assert.ok(last.distanceTo(at) < .004); last = at }
  const eyes = Array.from({ length: 600 }, (_, i) => duckMoves.stand.at(i/60).eyes)
  assert.ok(Math.min(...eyes) < .2 && eyes.filter(e => e === 1).length > 540)
})
