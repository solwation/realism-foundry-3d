import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationClip, Group, VectorKeyframeTrack } from 'three'
import { animations } from '../site/playback.js'
import { human } from '../src/people.js'
import { dog } from '../src/dog.js'
import { duck } from '../src/duck.js'
import { gramophone } from '../src/gramophone.js'
import { blaster, lightSabre } from '../src/toys.js'
import { bell } from '../src/bell.js'
import { chalkboard } from '../src/chalkboard.js'
import { winter } from '../src/winter.js'
import { clock, glass, bottle, shaker, toolMat, corkscrew } from '../src/objects.js'
import { fridge } from '../src/storage.js'
import { espresso } from '../src/espresso.js'
import { taps } from '../src/taps.js'
import { lamp } from '../src/lamp.js'

test('clip names, mixer replay, initial state and separate demo list', () => {
  const root = new Group(), door = new Group()
  door.name = 'Door'
  root.add(door)
  door.position.x = 2
  const track = new VectorKeyframeTrack('Door.position', [0, 1], [1, 0, 0, 5, 0, 0])
  const clips = [new AnimationClip('Slide', 1, [track])]
  const [clip, demo] = animations('fridge', {}, { root, clips })
  assert.equal(clip.name, 'Slide')
  assert.equal(clip.source, 'GLB clip')
  assert.equal(demo.source, 'Studio demo')
  assert.deepEqual(root.animations, [])
  for (let i = 0; i < 2; i++) {
    clip.sample(.5)
    assert.equal(door.position.x, 3)
    clip.sample(0)
    assert.equal(door.position.x, 1)
    clip.reset()
    assert.equal(door.position.x, 2)
  }
  root.animations = clips
  assert.equal(animations('fridge', {}, { root })[0].source, 'Model clip')
})

// Check the exact local pose as well as materials. GLBs export those values.
function snapshot(root) {
  const values = []
  root.traverse(node => {
    values.push(...node.position, ...node.quaternion, ...node.scale, node.visible)
    if (node.material?.emissive) values.push(...node.material.emissive, node.material.emissiveIntensity)
  })
  assert.ok(values.every(x => typeof x === 'boolean' || Number.isFinite(x)))
  return values
}

function review(kind, factory, options = {}) {
  const made = factory(options), start = snapshot(made.root)
  const list = animations(kind, options, made)
  assert.ok(list.length, kind)
  for (const motion of list) {
    motion.sample(1)
    const moved = snapshot(made.root)
    assert.notDeepEqual(moved, start, motion.name)
    motion.sample(3)
    motion.sample(1)
    assert.deepEqual(snapshot(made.root), moved, motion.name)
    motion.reset()
    assert.deepEqual(snapshot(made.root), start, motion.name)
  }
  assert.deepEqual(made.root.animations, [])
}

test('joint demonstrations respect the chosen settings and never become clips', () => {
  for (const [kind, factory] of Object.entries({ clock, fridge, espresso, taps, corkscrew, shaker, toolMat })) review(kind, factory)
  review('clock', clock, { second: null })
  review('gramophone', gramophone, { track: .82, lift: .5 })
  review('bell', bell, { travel: .003, press: .4 })
  for (const style of ['pistol', 'drum', 'long']) review('blaster', blaster, { style, detail: 'light' })
  review('lightSabre', lightSabre, { blade: 1, detail: 'light' })
  for (const stand of ['easel', 'hook']) review('chalkboard', chalkboard, { stand, detail: 'light' })
  for (const shape of ['beer', 'champagne', 'can', 'dash', 'malt']) review('bottle', bottle, { shape })
  review('lamp', lamp, { style: 'votive' })
  assert.deepEqual(animations('glass', {}, glass()), [])
  assert.deepEqual(animations('toolMat', {}, toolMat({ layout: 'bare' })), [])
})

test('rigged people and dogs can return to their starting pose', () => {
  review('human', human, { skeleton: 'humanoid', stand: 'seat' })
  review('dog', dog, { pose: 'standing', detail: 'light' })
  review('dog', dog, { pose: 'sleeping', detail: 'light' })
  for (const pose of ['standing', 'swimming', 'flying']) review('duck', duck, { pose, detail: 'light' })
  review('duck', duck, { bird: 'duckling', detail: 'light' })
  assert.deepEqual(animations('human', {}, human()), [])
})

test('twinkle needs moving lights and respects reduced motion', () => {
  for (const piece of ['wreath', 'candlestick']) {
    const options = { piece, lights: 'twinkle' }
    review('winter', winter, options)
    assert.deepEqual(animations('winter', options, winter(options), true), [])
  }
  for (const options of [{ piece: 'bow', lights: 'twinkle' }, { piece: 'lights', lights: 'off' },
    { piece: 'candlestick', lights: 'twinkle', lit: 0 }, { piece: 'garland', lights: 'steady' }]) {
    assert.deepEqual(animations('winter', options, winter(options)), [])
  }
})

test('the rack drives the saved wings and screw together and restores their exact pose', () => {
  const options = { shaft: 'rack', drive: .5 }
  const { root } = corkscrew(options), start = snapshot(root)
  const list = animations('corkscrew', options, { root, clips: [] })
  assert.equal(list.length, 1)
  list[0].sample(2)
  assert.deepEqual(snapshot(root), snapshot(corkscrew({ ...options, drive: 1 }).root))
  list[0].reset()
  assert.deepEqual(snapshot(root), start)
})

test('the studio moves shadows with the hands and can still play older clocks without shadows', () => {
  for (const second of [null, 48]) {
    const { root } = clock({ second })
    const names = second === null ? ['Hour', 'Minute'] : ['Hour', 'Minute', 'Second']
    const get = name => root.getObjectByName(name)
    const start = snapshot(root)
    const [demo] = animations('clock', {}, { root })
    demo.sample(2)
    for (const name of names) {
      assert.deepEqual(get(name + 'Shadow').quaternion.toArray(), get(name).quaternion.toArray())
    }
    demo.reset()
    assert.deepEqual(snapshot(root), start)
    for (const name of names) root.remove(get(name + 'Shadow'))
    const original = snapshot(root)
    const [legacy] = animations('clock', {}, { root })
    legacy.sample(2)
    assert.notDeepEqual(snapshot(root), original)
    legacy.reset()
    assert.deepEqual(snapshot(root), original)
  }
})
