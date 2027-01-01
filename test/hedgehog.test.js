import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readFileSync } from 'node:fs'
import { hedgehog, hedgehogSteps } from '../src/hedgehog.js'
import { drain } from '../src/steps.js'

const size = root => new Box3().setFromObject(root, true).getSize(new Vector3())
const walks = ['walk', 'run', 'sniff', 'listen', 'eat', 'freeze', 'curl', 'ball', 'uncurl', 'rest']
for (const detail of ['full', 'light']) test('hedgehog on the lawn at ' + detail, () => {
  const { root, mesh, seek, mouth, speed } = hedgehog({ detail })
  assert.equal(mesh.skeleton.bones.length, 13)
  assert.deepEqual(root.animations.map(a => a.name), walks)
  let draws = 0, triangles = 0
  root.traverse(o => { if (o.isMesh) { draws++; triangles += o.geometry.index.count/3 } })
  assert.ok(draws === (detail === 'light' ? 1 : 2) && triangles < (detail === 'light' ? 13500 : 66000), draws + ' draws, ' + triangles)
  const { x, y, z } = size(root)
  assert.ok(z > .25 && z < .28 && x > .13 && x < .17 && y > .11 && y < .14, [x, y, z].join())
  for (const { name } of root.animations) for (let i = 0; i <= 32; i += detail === 'light' ? 1 : 4) {
    seek(name, i/32)
    const floor = new Box3().setFromObject(root, true).min.y
    assert.ok(Math.abs(floor) < .0005, name + ' ' + i + ': ' + floor)
  }
  seek('eat', .25)
  const low = mouth.getWorldPosition(new Vector3()).y
  assert.ok(low > 0 && low < .0065, 'mouth ' + low)
  seek('eat', .75)
  assert.ok(mouth.getWorldPosition(new Vector3()).y > low + .02)
  seek('ball', .5)
  const ball = size(root), nose = mouth.getWorldPosition(new Vector3()), middle = new Box3().setFromObject(root, true).getCenter(new Vector3())
  assert.ok(ball.z < .17 && ball.x > .12 && ball.y > .12)
  assert.ok(nose.distanceTo(middle) < .05, 'the face lies inside')
  assert.equal(mesh.morphTargetInfluences[0], 1)
  seek('uncurl', 1)
  assert.equal(mesh.morphTargetInfluences[0], 0)
  // A paw on the ground follows it at the speed that the model tells.
  for (const [name, time] of [['walk', .76], ['run', .38]]) {
    const paw = root.getObjectByName('LeftPaw'), at = t => { seek(name, t); return paw.getWorldPosition(new Vector3()).z }
    assert.ok(Math.abs((at(.1) - at(.3))/(.2*time) - speed[name]) < .002, name)
  }
  assert.throws(() => seek('walk', -1))
  assert.throws(() => seek('squirm', 0))
})

test('hedgehogs of every age keep their size, their pace and their skin whole', () => {
  let before = 0
  for (const [age, length] of [['newborn', .07], ['nestling', .12], ['juvenile', .17], ['autumn', .22], ['adult', .265]]) {
    const { root, mesh, seek, clips, speed } = hedgehog({ age, detail: 'light' }), young = length < .15, { position, normal } = mesh.geometry.attributes
    assert.ok(Math.abs(size(root).z - length) < .006, age + ' ' + size(root).z)
    assert.ok(size(root).z > before)
    before = size(root).z
    assert.deepEqual(clips.map(c => c.name), young ? ['rest', 'squirm'] : walks)
    assert.equal(speed.walk > 0, !young)
    for (const data of [position.array, normal.array, ...mesh.geometry.morphAttributes.position.map(a => a.array), ...mesh.geometry.morphAttributes.normal.map(a => a.array)]) assert.ok(data.every(Number.isFinite), age)
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < .01)
    if (young) for (let i = 0; i <= 16; i++) { seek('squirm', i/16); assert.ok(Math.abs(new Box3().setFromObject(root, true).min.y) < .0005) }
  }
  const wide = condition => size(hedgehog({ condition, detail: 'light' }).root).x
  assert.ok(wide('slim') + .008 < wide('normal') && wide('normal') + .008 < wide('round'))
  assert.deepEqual(hedgehog({ detail: 'light' }).mesh.geometry.attributes.position.array, hedgehog({ detail: 'light' }).mesh.geometry.attributes.position.array)
  for (const bad of [{ detail: 'mini' }, { age: 'old' }, { condition: 'fat' }, { pose: 'fly' }, { pose: 'squirm' }]) assert.throws(() => hedgehog(bad), RangeError, JSON.stringify(bad))
})

test('a hedgehog made in steps is the same hedgehog', () => {
  const options = { age: 'juvenile', detail: 'light' }, whole = hedgehog(options), steps = drain(hedgehogSteps(options, () => true)), dataOf = ({ mesh: { geometry: g } }) => [g.index, ...Object.values(g.attributes), ...Object.values(g.morphAttributes).flat()].map(a => a.array)
  assert.deepEqual(dataOf(steps), dataOf(whole))
  assert.deepEqual(steps.clips.map(c => c.tracks.map(t => t.values)), whole.clips.map(c => c.tracks.map(t => t.values)))
})

test('the saved hedgehog curls, rests and walks again on its original skeleton', async () => {
  const bytes = readFileSync(new URL('../examples/hedgehog.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  assert.ok(scene.getObjectByName('Mouth'))
  const mixer = new AnimationMixer(scene)
  for (const [name, short] of [['curl', true], ['ball', true], ['uncurl', false], ['walk', false]]) {
    const clip = animations.find(a => a.name === name)
    mixer.stopAllAction()
    mixer.clipAction(clip).play()
    mixer.update(clip.duration*.99)
    scene.updateMatrixWorld(true)
    assert.equal(size(scene).z < .175, short, name)
  }
})
