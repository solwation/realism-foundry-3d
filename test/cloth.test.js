import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, Mesh, PlaneGeometry, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { pixelRows } from '../ci/pixels.js'
import { clothMotion, clothPanel } from '../src/cloth.js'
import { human } from '../src/people.js'
import { winter } from '../src/winter.js'
import { banquette } from '../src/furniture.js'
import { animations } from '../site/playback.js'

const part = (root, name) => root.getObjectByName(name)
const point = (mesh, i) => mesh.getVertexPosition(i, new Vector3()).toArray().join()
const positions = mesh => mesh.geometry.attributes.position
const load = name => new GLTFLoader().register(pixelRows).parseAsync(
  Uint8Array.from(readFileSync(new URL('../examples/' + name + '.glb', import.meta.url))).buffer, '')

test('rigid covers, undergarments, old files and reduced motion stay fixed', () => {
  for (const root of [banquette().root, new Group(), human({ shirt: 'none', trousers: 'none', figure: 0 }).root]) {
    assert.equal(clothMotion(root), null)
  }
  for (const [options, name] of [[{ shirt: 'none', figure: 0 }, 'SportsTop'], [{ trousers: 'none' }, 'Briefs']]) {
    const { root } = human(options), layer = part(root, name), original = layer.geometry
    assert.equal(clothMotion(root, { reducedMotion: true }), null)
    const cloth = clothMotion(root)
    root.position.x += .07
    cloth.update(1/30)
    assert.equal(layer.geometry, original)
    assert.equal(layer.material.opacity, 1)
    assert.equal(layer.material.transparent, false)
  }
})

test('baked and rigged seams follow the cut through turns, stops and reversals', () => {
  for (const options of [{}, { detail: 'low', top: 'button-up', skeleton: 'humanoid' }, { height: 2.1, weight: -1, top: 'polo', figure: 1, hold: 'both' },
    { height: 1.45, weight: 1, figure: 0, top: 'button-up', skeleton: 'humanoid', stand: 'seat', hold: 'left-mug' }]) {
    const { root } = human(options), cloth = clothMotion(root), joins = []
    const shirt = part(root, 'Shirt'), trousers = part(root, 'Trousers'), binding = part(root, 'Bindings')
    root.updateMatrixWorld(true)
    const rim = new Map(Array.from({ length: positions(shirt).count }, (_, i) => [point(shirt, i), i]))
    const cuff = part(root, 'Sleeves') ?? part(root, 'Tailoring')
    if (cuff) {
      for (let i = 0; i < positions(cuff).count; i++) {
        const j = rim.get(point(cuff, i))
        if (j !== undefined) joins.push([i, j])
      }
      assert.ok(joins.length >= 24)
    }
    const meshes = root.children.filter(m => m.geometry?.attributes._cloth)
    const original = meshes.map(positions)
    for (const x of [.03, .06, .03, 0, 0]) {
      root.position.x = x
      root.rotation.y += x*2
      cloth.update(1/60)
      root.updateMatrixWorld(true)
      const cut = new Set([shirt, trousers].flatMap(mesh =>
        Array.from({ length: positions(mesh).count }, (_, i) => point(mesh, i))))
      for (let i = 0; i < positions(binding).count; i += options.detail === 'low' ? 2 : 5) assert.ok(cut.has(point(binding, i)))
      for (const [i, j] of joins) assert.equal(point(cuff, i), point(shirt, j))
      for (const [k, mesh] of meshes.entries()) {
        const { position, normal, _cloth: mask } = mesh.geometry.attributes
        const delta = new Vector3(), before = new Vector3()
        let max = 0
        for (let i = 0; i < position.count; i++) {
          delta.fromBufferAttribute(position, i).sub(before.fromBufferAttribute(original[k], i))
          if (!mask.getX(i)) assert.equal(delta.length(), 0)
          else if (options.skeleton) {
            const outward = (mask.getZ(i)-128)*delta.x + (mask.getW(i)-128)*delta.z
            assert.ok(outward/127 > -.0001)
          }
          max = Math.max(max, delta.length())
        }
        assert.ok(max > 0 && max < .024, mesh.name + ' ' + max)
        assert.ok(normal.array.every(Number.isFinite))
      }
    }
  }
})

test('ribbon settles under gravity, lags, pauses, sleeps, wakes and resets', async () => {
  const { scene } = await load('wreath'), cloth = clothMotion(scene)
  const mesh = part(scene, 'Velvet'), original = mesh.geometry, { _cloth: map, position } = original.attributes
  const i = Array.from({ length: map.count }, (_, i) => i).find(i => map.getY(i) === 255)
  assert.throws(() => cloth.update(-1), RangeError)
  cloth.update(1)
  const rest = positions(mesh).getX(i)
  assert.ok(Math.abs(rest - position.getX(i)) > .01)
  assert.equal(cloth.update(1/60), false)
  scene.position.x += .035
  cloth.update(1/60)
  const lag = positions(mesh).getX(i)
  assert.ok(lag < rest - .01)
  assert.equal(cloth.update(0), false)
  assert.equal(positions(mesh).getX(i), lag)
  for (let n = 0; n < 180; n++) cloth.update(1/60)
  assert.ok(cloth.sleeping)
  assert.ok(Math.abs(positions(mesh).getX(i) - rest) < .00001)
  scene.rotation.z = .5
  assert.ok(cloth.update(1/60))
  scene.rotation.z = 0
  cloth.update(30)
  assert.equal(positions(mesh).getX(i), rest)
  cloth.reset()
  assert.equal(mesh.geometry, original)
})

test('the same reversal at 30, 60 and 120 fps gives the same displacement', () => {
  for (const { root } of [human(), winter({ piece: 'bow' })]) {
    const cloth = clothMotion(root), mesh = part(root, 'Shirt') ?? part(root, 'Velvet')
    const sample = fps => {
      root.position.x = 0
      cloth.reset()
      for (let i = 1; i <= fps/2; i++) {
        root.position.x = Math.min(i/fps, .6-i/fps)
        cloth.update(1/fps)
      }
      return positions(mesh).array
    }
    const reference = sample(30)
    for (const fps of [60, 120]) assert.ok(sample(fps).every((v, i) => Math.abs(v-reference[i]) < 1e-6))
  }
})

test('the Studio walk moves a downloaded shirt privately and restores the original on stop', async () => {
  const { scene, animations: clips } = await load('walker')
  const root = clone(scene), other = clone(scene), shirt = part(root, 'Shirt'), original = shirt.geometry
  const [walk] = animations('human', {}, { root, clips })
  for (let i = 0; i < 24; i++) walk.sample(i/60)
  assert.ok(positions(shirt).array.some((v, i) => Math.abs(v - original.attributes.position.array[i]) > .002))
  assert.equal(part(other, 'Shirt').geometry, original)
  const second = clothMotion(other)
  other.position.x = .035
  second.update(1/60)
  const changed = part(other, 'Shirt').geometry
  assert.notEqual(changed, shirt.geometry)
  walk.reset()
  assert.equal(shirt.geometry, original)
  assert.equal(part(other, 'Shirt').geometry, changed)
  second.reset()
  assert.equal(part(other, 'Shirt').geometry, original)
  const [reduced] = animations('human', {}, { root, clips }, true)
  reduced.sample(0)
  reduced.sample(1/30)
  assert.equal(shirt.geometry, original)
})

test('a new panel can share the controller and twist about a stationary support', () => {
  const root = new Group(), panel = new Mesh(new PlaneGeometry(.1, .2))
  root.add(panel)
  const mark = clothPanel(root, 'hem', new Vector3(0, -.1, 0))
  const original = positions(panel)
  for (const i of [2, 3]) mark(panel, i, 1, new Vector3().fromBufferAttribute(original, i))
  const cloth = clothMotion(root)
  cloth.update(1)
  assert.ok(positions(panel).getY(2) < original.getY(2))
  assert.equal(positions(panel).getY(0), original.getY(0))
  root.rotateY(.15)
  cloth.update(1/60)
  assert.ok(positions(panel).getZ(3) > .001)
  assert.ok(positions(panel).getZ(2) < -.001)
})

test('camera pans and model translations give the same lag, including during playback', async () => {
  const { scene, animations: clips } = await load('walker')
  const bow = winter({ piece: 'bow' })
  for (const [model, name] of [[bow.root, 'Velvet'], [scene, 'Shirt']]) {
    const fixed = clone(model), moving = clone(model)
    const at = fixed.position.clone(), original = part(fixed, name).geometry
    const a = clothMotion(fixed), b = clothMotion(moving)
    assert.throws(() => a.update(1/60, new Vector3(NaN, 0, 0)), RangeError)
    const walk = (root, cloth) => model === scene ? animations('human', {}, { root, clips }, false, cloth)[0] : null
    const pan = walk(fixed, a), move = walk(moving, b)
    pan?.sample(0)
    move?.sample(0)
    for (const [i, x] of [.03, .05, -.06, 0, 0].entries()) {
      const shift = new Vector3(x, x / 3, x / 2)
      moving.position.add(shift)
      if (pan) {
        pan.sample((i+1)/60, shift)
        move.sample((i+1)/60)
      } else {
        a.update(1/60, shift)
        b.update(1/60)
      }
      assert.deepEqual(fixed.position, at)
      const visible = positions(part(fixed, name)).array, actual = positions(part(moving, name)).array
      assert.ok(visible.every((v, i) => Math.abs(v - actual[i]) < 1e-6))
      if (!i) assert.ok(visible.some((v, i) => v < original.attributes.position.array[i] - .002))
    }
    if (pan) pan.reset()
    else {
      a.update(1)
      assert.ok(a.sleeping)
      assert.equal(a.update(1/60, new Vector3()), false)
      assert.ok(a.update(1/60, new Vector3(.02, 0, 0)))
      a.reset()
    }
    assert.equal(part(fixed, name).geometry, original)
  }
})

test('a file that older Three.js wrote swings too, and keeps the name of its paint', async () => {
  for (const { root } of [human(), winter({ piece: 'bow' })]) {
    const meshes = []
    root.traverse(m => { if (m.geometry?.attributes._cloth) meshes.push(m) })
    assert.ok(meshes.length)
    // The exporter in r170 turns _cloth into __cloth.
    for (const { geometry } of meshes) {
      geometry.setAttribute('__cloth', geometry.attributes._cloth)
      geometry.deleteAttribute('_cloth')
    }
    const cloth = clothMotion(root)
    for (const { geometry } of meshes) assert.ok(geometry.attributes._cloth && !geometry.attributes.__cloth)
    root.position.x += .05
    assert.ok(cloth.update(1/60))
    cloth.reset()
  }
})
