import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, MeshStandardMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { palm, swayAt, swaying } from '../src/palm.js'
import { animations } from '../site/playback.js'

const part = (made, name) => made.root.getObjectByName(name)
const triangles = mesh => (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3
const box = object => new Box3().setFromObject(object, true)
// Every vertex of the plant in the palm's own space, with its attributes.
function* points(made) {
  const plant = part(made, 'Plant'), { position, thin, sway } = plant.geometry.attributes
  for (let i = 0; i < position.count; i++) yield { p: new Vector3().fromBufferAttribute(position, i).add(plant.position), leaf: thin.getX(i) === 1, metres: sway.getX(i) }
}

test('the palm is as tall as asked and stands on its base', () => {
  for (const options of [{}, { detail: 'light' }, { height: .9 }, { height: 3 }, { stem: 0 }, { stem: .6 }, { fronds: 5 }, { fronds: 24 }, { pot: .25 }, { pot: .8 }]) {
    const { min, max } = box(palm(options).root), what = JSON.stringify(options)
    assert.ok(Math.abs(min.y) < 1e-6, what + ' stands at ' + min.y)
    assert.ok(Math.abs(max.y - (options.height ?? 1.9)) < 1e-5, what + ' reaches ' + max.y)
  }
  const { min, max } = box(part(palm({ pot: .4 }), 'Pot'))
  assert.ok(Math.abs(max.x - min.x - .4) < .002)
})

test('the light version keeps the parts, fronds and size within a phone budget', () => {
  const full = palm(), light = palm({ detail: 'light' })
  assert.deepEqual(light.root.children.map(m => m.name), ['Pot', 'Soil', 'Plant'])
  assert.deepEqual(full.root.children.map(m => m.name), ['Pot', 'Soil', 'Plant'])
  const count = made => made.root.children.reduce((sum, m) => sum + triangles(m), 0)
  assert.ok(count(light) <= 4900, count(light) + ' triangles')
  assert.ok(count(full) <= 36000, count(full) + ' triangles')
  const [a, b] = [box(full.root), box(light.root)]
  assert.ok(a.min.distanceTo(b.min) < .04 && a.max.distanceTo(b.max) < .04)
})

test('leaves keep to their room and out of the pot', () => {
  for (const detail of ['full', 'light']) for (const seed of [0, 1797, 4797, 65535]) for (const options of [{}, { stem: 0, wall: .33, spread: 1.32 }]) {
    const made = palm({ detail, seed, ...options }), { spread = 1.4, wall = 2 } = options, rim = box(part(made, 'Pot'))
    for (const { p, leaf } of points(made)) {
      assert.ok(Math.hypot(p.x, p.z) <= spread / 2 && p.z >= -wall, 'outside its room')
      if (leaf) assert.ok(p.y > rim.max.y || Math.hypot(p.x, p.z) > rim.max.x, `seed ${seed} grows through the pot`)
    }
  }
})

test('surfaces have sound normals and the same options give the same palm', () => {
  for (const detail of ['full', 'light']) {
    const made = palm({ detail }), again = palm({ detail }), other = palm({ detail, seed: 5 })
    for (const mesh of made.root.children) {
      const { position, normal } = mesh.geometry.attributes
      assert.ok(position.array.every(Number.isFinite))
      for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3, mesh.name)
      assert.deepEqual(part(again, mesh.name).geometry.attributes.position.array, position.array)
    }
    assert.notDeepEqual(part(other, 'Plant').geometry.attributes.position.array, part(made, 'Plant').geometry.attributes.position.array)
    const soil = part(made, 'Soil').geometry.attributes.normal
    assert.ok(soil.getY(0) > .5)
  }
})

test('a draught moves the leaves and leaves the stem and soil alone', () => {
  const made = palm(), low = .15 * 1.9 + .465
  let most = 0
  for (const { p, leaf, metres } of points(made)) {
    if (p.y < low && !leaf) assert.ok(metres < 1e-3, 'moves at the root')
    most = Math.max(most, metres)
  }
  assert.ok(most > .008 && most < .03, most + ' m')
  assert.ok(part(made, 'Soil').geometry.attributes.sway.array.every(n => n === 0))
  assert.deepEqual([made.wind.time.value, made.wind.strength.value], [0, 0])
  made.sway(12, 2)
  assert.deepEqual([made.wind.time.value, made.wind.strength.value], [12, 2])
  assert.ok(swayAt(.01, 1, 12, 0).every(n => n === 0))
  assert.ok(Math.hypot(...swayAt(.01, 1, 12, 2)) <= .026)
  const [draught] = animations('palm', {}, made)
  draught.sample(3)
  assert.equal(made.wind.time.value, 3)
  draught.reset()
  assert.equal(made.wind.strength.value, 0)
})

test('swaying keeps a hook that a material already has', () => {
  let called = 0
  const mine = new MeshStandardMaterial(), wind = { time: { value: 0 }, strength: { value: 1 } }
  mine.onBeforeCompile = () => called++
  mine.customProgramCacheKey = () => 'mine'
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>' }
  swaying(mine, wind).onBeforeCompile(shader)
  assert.equal(called, 1)
  assert.equal(shader.uniforms.palmTime, wind.time)
  assert.match(mine.customProgramCacheKey(), /^mine/)
  assert.throws(() => mine.onBeforeCompile({ uniforms: {}, vertexShader: '' }), /begin_vertex/)
})

test('the palm refuses invalid and unknown options', () => {
  for (const options of [{ height: .8 }, { height: 3.1 }, { height: NaN }, { fronds: 4 }, { fronds: 7.5 }, { stem: -.1 }, { stem: .7 }, { spread: .7 }, { wall: .2 }, { pot: .9 }, { seed: -1 }, { seed: 1.5 }, { finish: 'gold' }, { detail: 'low' }, { leaves: 3 }, { height: .9, pot: .8 }, { wall: .3, pot: .7 }]) assert.throws(() => palm(options), RangeError, JSON.stringify(options))
})

test('the saved palm reloads with its parts, colours and sway', async () => {
  const file = readFileSync(new URL('../examples/palm.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '')
  assert.deepEqual(scene.getObjectByName('Palm').children.map(m => m.name), ['Pot', 'Soil', 'Plant'])
  const { attributes } = scene.getObjectByName('Plant').geometry
  assert.ok(attributes.color && attributes._sway && attributes._thin, Object.keys(attributes).join())
  assert.ok(Math.abs(box(scene).max.y - 1.9) < 1e-4)
})

test('the soil meets the pot all the way round', () => {
  for (const detail of ['full', 'light']) for (const pot of [.25, .8]) {
    const made = palm({ detail, pot }), edge = part(made, 'Soil'), wall = part(made, 'Pot').geometry.attributes.position
    const near = made => { const { position } = made.geometry.attributes, list = new Map(); for (let i = 0; i < position.count; i++) { const r = Math.hypot(position.getX(i), position.getZ(i)); list.set(Math.round(r * 1e5), [r, position.getY(i) + made.position.y]) } return [...list.values()].sort((a, b) => b[0] - a[0])[0] }
    const [r, y] = near(edge), inside = []
    // The wall's inner line around the height of the soil's edge: the last rows of the pot.
    const rows = detail === 'full' ? 7 : 3, sides = wall.count
    for (let i = sides - 1, last = null; inside.length < rows; i--) { const h = wall.getY(i); if (last === null || Math.abs(h - last) > 1e-7) inside.push([Math.hypot(wall.getX(i), wall.getZ(i)), last = h]) }
    const above = inside.findIndex(p => p[1] >= y), [a, b] = [inside[above - 1], inside[above]]
    const at = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])
    assert.ok(r >= at && r - at < .012 * pot, `${detail} ${pot}: soil ${r}, wall ${at}`)
  }
})
