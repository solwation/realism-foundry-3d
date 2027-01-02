import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readFileSync } from 'node:fs'
import { hedgehog, hedgehogSteps } from '../src/hedgehog.js'
import { drain, never } from '../src/steps.js'
import { bodyOf } from '../src/hedgehog-body.js'
import { mantleOf, painter, scatter, spineColours } from '../src/hedgehog-coat.js'
import { skinSteps } from '../src/implicit.js'
import { random } from '../src/fur.js'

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

// Measured beside photographs, see issue 477 and RECIPES.md.
test('the face, the ears and the spines follow photographs', () => {
  const b = bodyOf('adult', 'normal', false), { eye, R, H, world } = b.head, flat = (p, q) => Math.hypot(p[1] - q[1], p[2] - q[2])
  const ears = b.parts.find(p => p.region === 'ear'), snout = flat(eye, world([0, -.66, 6.5])), paint = painter(b), light = c => .21*c[0] + .72*c[1] + .07*c[2]
  // The ear in profile, between its lowest and its highest point.
  const inEar = []
  for (let y = 4; y < 12; y += .05) for (let z = 5; z < 11; z += .05) for (let x = 1.5; x < 4; x += .05) if (ears.d(x, y, z) < 0) inEar.push([x, y, z])
  const mean = list => list.reduce((t, v) => t + v, 0)/list.length, high = inEar.map(p => p[1]), ear = [0, mean(high), mean(inEar.map(p => p[2]))]
  const tall = Math.max(...high) - Math.min(...high)
  for (const [name, value, low, top] of [['eye', 2*R/snout, .19, .27], ['ear', tall/snout, .45, .62], ['from eye to ear', flat(eye, ear)/snout, .72, 1.05]]) assert.ok(value > low && value < top, name + ' ' + value)
  // Darker round the eyes and along the nose than on the brow.
  const tone = points => mean(points.map(p => light(paint(...world(p), 'head', 2))))
  const mask = tone([[.7, .3, 4], [.5, 0, 4.6], [1.1, -.3, 3.8]]), brow = tone([[.3, 2, 2], [.8, 1.9, 1.8], [0, 2, 2.3], [1, 1.7, 2]])
  assert.ok(mask/brow > .3 && mask/brow < .7, 'mask ' + mask/brow)
  // Dark below the tip, and pale at it.
  const [, shaft, band, tip] = spineColours({ tone: 1 }, 0, false).map(light)
  assert.ok(band < .1*tip && shaft < .5*tip, [shaft, band, tip].join())
})

test('the mantle spreads evenly round the ball', () => {
  for (const age of ['juvenile', 'adult']) {
    const b = bodyOf(age, 'normal', false), mantle = drain(mantleOf(b, never)), skin = drain(skinSteps(b.parts, { centre: [0, 5, 1], size: 32, levels: 8 }, never)), { position: p, index } = skin
    const t = Array.from({ length: p.length/3 }, (_, i) => mantle(p[3*i], p[3*i + 1], p[3*i + 2]).t), shares = Array(8).fill(0), rounds = Array(8).fill(0)
    const spots = drain(scatter(skin, random(3), 4000, i => t[index[i]] + t[index[i + 1]] + t[index[i + 2]] < 3 ? 1 : 0, 0))
    for (const [, at] of spots) { const e = mantle.even(mantle(...at)); shares[Math.min(7, Math.floor(e.share*8))]++; rounds[Math.min(7, Math.floor(Math.abs(e.phi)/Math.PI*8))]++ }
    for (const n of [...shares, ...rounds]) assert.ok(n > 380 && n < 640, age + ' ' + shares + ' | ' + rounds)
  }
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
