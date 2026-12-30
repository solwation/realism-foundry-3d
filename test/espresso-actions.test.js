import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Group, Matrix4, ShaderLib, Vector3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { drink } from '../src/drink.js'
import { espresso } from '../src/espresso.js'
import { espressoActions, pourEspresso } from '../src/espresso-actions.js'
import { mug, mugInside } from '../src/mug.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const small = { height: .06, radius: .032, bowl: .8, wall: .003, handle: .014, tube: .004, attachment: .036 }
const at = (root, name) => root.getObjectByName(name)
/** Everything an app can see of a model: its tree, pose, looks and shapes. */
function snapshot(root) {
  const all = []
  root.traverse(node => all.push(node.uuid, node.name, node.parent?.uuid, node.visible, ...node.position, ...node.quaternion, ...node.scale, node.geometry?.uuid, node.material?.uuid, node.children.length))
  return all
}
/** The numbers that the drink's shader gets, still tied to the running action. */
function surface(root) {
  const cap = at(root, 'Crema'), shader = { uniforms: {}, ...ShaderLib.physical }
  shader.uniforms = {}
  cap.material.onBeforeCompile(shader)
  const { drinkSurface, drinkSpan } = shader.uniforms
  return { get level() { return drinkSurface.value.x }, get foam() { return drinkSpan.value.z }, get lean() { return Math.hypot(drinkSurface.value.y, drinkSurface.value.z) } }
}
/** The points of the streams that are in use, in the frame of the drink. */
function points(root) {
  const mesh = at(root, 'Coffee stream'), glass = at(root, 'Drink'), p = mesh.geometry.attributes.position, index = mesh.geometry.index, list = []
  root.updateWorldMatrix(true, true)
  const move = new Matrix4().copy(glass.matrixWorld).invert().multiply(mesh.matrixWorld), [a, b, c] = [0, 1, 2].map(() => new Vector3())
  for (let i = 0; i < index.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, index.getX(i + k)))
    if (b.clone().sub(a).cross(c.clone().sub(a)).length() < 1e-14) continue
    list.push(...[a, b, c].map(v => v.clone().applyMatrix4(move)))
  }
  return list
}
const poses = {
  still: () => new Group(),
  moved: () => { const g = new Group(); g.position.set(3, .9, -2); g.rotation.y = 2.2; return g },
  scaled: () => { const g = new Group(), inner = new Group(); g.scale.setScalar(2.5); g.position.x = -4; inner.rotation.y = -1; inner.position.z = 1; g.add(inner); return g }
}

for (const [name, options, more] of [['double', {}, {}], ['single', { width: .28, groups: 1, style: 'plain', segments: 12 }, { detail: 'light' }], ['widest', { width: .9, height: .32, segments: 96 }, {}], ['lowest', { width: .4, height: .21 }, { detail: 'light', seconds: 3 }]]) {
  for (const [pose, make] of Object.entries(poses)) test(`the coffee of a ${name} machine, ${pose}, stays in the cup`, () => {
    const world = make(), { root } = espresso(options)
    ;(world.children[0] ?? world).add(root)
    const count = root.userData.points.groups.length
    for (let group = 1; group <= count; group++) {
      const pour = pourEspresso(root, { ...more, group }), { inside, level } = drink(pour.contents)
      pour.sample(0)
      const now = surface(root), cup = at(root, 'Drink')
      assert.deepEqual(cup.position.toArray(), root.userData.points.groups[group - 1].cup)
      let before = 0
      for (let t = 0; t <= pour.duration; t += .13) {
        pour.sample(t)
        const top = now.level + (inside.brim - level) * now.foam, all = points(root)
        assert.ok(now.level >= before - 1e-9, 'the level falls')
        assert.ok(top <= inside.brim + 1e-9 && inside.brim < inside.rim - .005, 'over the brim')
        before = now.level
        for (const p of all) {
          assert.ok(p.y > inside.floor - .001 && p.y > Math.min(top, inside.rim) - .001, `${p.y} is under the coffee at ${top}, ${t} s`)
          if (p.y < inside.rim) assert.ok(Math.hypot(p.x, p.z) < inside.radius(p.y) + 2e-4, 'through the wall')
        }
        // While it runs, both streams reach what is in the cup.
        if (t > pour.flow[0] + .4 && t < pour.flow[1] - .1) for (const side of [-1, 1]) {
          const x = p => p.clone().applyMatrix4(cup.matrix).x - cup.position.x, low = Math.min(...all.filter(p => side * x(p) > 0).map(p => p.y))
          assert.ok(low < Math.max(top, inside.floor + .006), `ends at ${low} over ${top}`)
        }
      }
      near(before, level)
      near(now.foam, 1)
      pour.reset()
    }
  })
}

test('the shot starts, runs, thins and ends, at the same time every time', () => {
  const { root } = espresso(), pour = pourEspresso(root, { seconds: 6 }), paddle = at(root, 'Paddle-1'), rest = paddle.quaternion.clone()
  const state = t => { pour.sample(t); return [...at(root, 'Coffee stream').geometry.attributes.position.array, ...at(root, 'Coffee stream').geometry.attributes.color.array, ...paddle.quaternion] }
  assert.deepEqual([pour.name, pour.group, pour.loop], ['Pour espresso', 1, false])
  near(pour.flow[1] - pour.flow[0], 6.9)
  assert.ok(pour.duration > pour.flow[1] + 2 && pour.duration < pour.flow[1] + 3)
  // The first drops are there before the stream.
  pour.sample(.2)
  assert.ok(paddle.quaternion.angleTo(rest) > .1)
  assert.equal(points(root).length, 0)
  pour.sample(1)
  assert.ok(points(root).length > 0)
  const width = t => { pour.sample(t); const all = points(root).filter(p => p.y > .063 && p.y < .068), x = all.map(p => p.x), z = all.map(p => p.z); return all.length && Math.max(...x) - Math.min(...x) + Math.max(...z) - Math.min(...z) }
  // Thinner as it stops, and then nothing.
  const [full, thin] = [width(5), width(pour.flow[1] - .1)]
  assert.ok(full && thin && thin < full - .0004, thin + ' vs ' + full)
  assert.equal(width(pour.flow[1] + .27), 0)
  near(paddle.quaternion.angleTo(rest), 0)
  const mid = state(4)
  state(9)
  assert.deepEqual(state(4), mid)
  pour.reset()
  assert.deepEqual(state(4), mid)
  // It holds its last moment: a cup of coffee, and nothing in the air.
  pour.sample(1e6)
  assert.equal(at(root, 'Coffee stream').visible, false)
  assert.ok(at(root, 'Crema').visible)
  assert.ok(state(1e6).every(Number.isFinite))
  assert.throws(() => pour.sample(NaN), RangeError)
  pour.reset()
})

test('the stream narrows as it falls, and stands still for reduced motion but for its flow', () => {
  const { root } = espresso({ height: .32 }), pour = pourEspresso(root, { reducedMotion: true })
  pour.sample(5)
  const now = surface(root)
  assert.equal(now.lean, 0)
  const wide = y => { const all = points(root).filter(p => Math.abs(p.y - y) < .004); return new Box3().setFromPoints(all).getSize(new Vector3()) }, x = y => wide(y).x + wide(y).z
  assert.ok(x(.17) > x(.12) && x(.12) > x(.07))
  const { normal } = at(root, 'Coffee stream').geometry.attributes
  for (let i = 0; i < normal.count; i++) near(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1, 1e-4)
  pour.reset()
})

test('a reset gives back the exact machine and frees what was made for it, before and after a replay', () => {
  const world = new Group(), { root } = espresso()
  world.add(root)
  at(root, 'Paddle-2').rotation.z = .3
  const start = snapshot(world), list = espressoActions(root)
  assert.deepEqual(list.map(a => [a.name, a.group]), [['Pour espresso · left group', 1], ['Pour espresso · right group', 2]])
  assert.deepEqual(snapshot(world), start, 'nothing changes before the first sample')
  for (let round = 0; round < 2; round++) for (const pour of list) {
    let made = 0, freed = 0
    pour.sample(0)
    world.traverse(node => {
      if (!node.isMesh || start.includes(node.uuid)) return
      made += 2
      for (const thing of [node.geometry, node.material]) { let once = false; thing.addEventListener('dispose', () => { freed += once ? 0 : 1; once = true }) }
    })
    assert.ok(made >= 14)
    for (const t of [3, 8, 11]) pour.sample(t)
    pour.reset()
    pour.reset()
    assert.equal(freed, made)
    assert.deepEqual(snapshot(world), start)
  }
  assert.deepEqual(root.animations, [])
})

test('both groups and two machines run at once without a word to each other', () => {
  const one = espresso().root, two = espresso({ width: .3 }).root, still = snapshot(two), [left, right] = espressoActions(one), other = pourEspresso(two)
  left.sample(4)
  assert.deepEqual(snapshot(two), still)
  right.sample(2)
  other.sample(6)
  const shape = root => [...at(root, 'Coffee stream').geometry.attributes.position.array], before = shape(two)
  left.sample(5)
  assert.deepEqual(shape(two), before)
  const cups = one.children.filter(part => part.name === 'Drink')
  assert.equal(cups.length, 2)
  left.reset()
  assert.deepEqual(one.children.filter(part => part.name === 'Drink'), [cups[1]])
  assert.ok(at(two, 'Drink'))
  right.reset()
  other.reset()
  assert.deepEqual(snapshot(two), still)
  assert.deepEqual(espressoActions(two).map(a => a.name), ['Pour espresso'])
})

test('an app fills its own cup, wherever it hangs in the scene, and keeps it', () => {
  // The machine and the cup have different parents. The counter is turned and scaled.
  const scene = new Group(), counter = new Group(), shelf = new Group(), { root } = espresso({ height: .3 })
  counter.position.set(1, .9, 0)
  counter.rotation.y = .7
  scene.add(counter, shelf)
  counter.add(root)
  shelf.scale.setScalar(.5)
  const own = { height: .07, radius: .036, wall: .004, handle: .016, tube: .005, attachment: .036, segments: 40 }, { root: cup } = mug(own)
  shelf.add(cup)
  scene.updateMatrixWorld(true)
  cup.position.copy(root.localToWorld(new Vector3(...root.userData.points.groups[1].cup))).divideScalar(.5)
  cup.scale.setScalar(2)
  let freed = 0
  cup.traverse(part => { part.geometry?.addEventListener('dispose', () => freed++); part.material?.addEventListener('dispose', () => freed++) })
  const start = snapshot(scene), pour = pourEspresso(root, { group: 2, cup, glass: own, fill: .7 })
  pour.sample(6)
  assert.equal(at(cup, 'Drink').parent, cup)
  assert.equal(root.children.some(part => part.name === 'Drink'), false)
  assert.equal(at(cup, 'Cup'), undefined, 'no second cup')
  const { inside } = drink(pour.contents)
  near(inside.radius(.04), mugInside(.04, own), .0003)
  for (const p of points(scene)) if (p.y < inside.rim) assert.ok(Math.hypot(p.x, p.z) < inside.radius(Math.max(p.y, inside.floor)))
  pour.reset()
  assert.deepEqual(snapshot(scene), start)
  assert.equal(freed, 0)
  // The coffee that the app keeps in it afterwards is the same as at the end of the pour.
  const kept = drink({ ...pour.contents, vessel: 'hidden' })
  cup.add(kept.root)
  assert.throws(() => pour.sample(0), /already/)
  kept.root.removeFromParent()
})

test('it refuses a cup that the coffee would miss, and leaves the scene alone', () => {
  const { root, points: { groups } } = espresso(), put = (options, [x, y, z], turn = 0) => {
    const { root: cup } = mug(options)
    cup.position.set(x, y, z)
    cup.rotation.x = turn
    root.add(cup)
    const start = snapshot(root), pour = pourEspresso(root, { cup, glass: options })
    return error => { assert.throws(() => pour.sample(0), error); assert.deepEqual(snapshot(root), start); cup.removeFromParent() }
  }
  const [x, y, z] = groups[0].cup
  put(small, [x + .02, y, z])(/miss the cup/)
  put(small, groups[1].cup)(/miss the cup/)
  put({}, [x, y, z])(/too tall/)
  put(small, [x, y, z], .4)(/upright/)
  for (const bad of [{ group: 3 }, { group: 0 }, { seconds: 2 }, { seconds: Infinity }, { detail: 'low' }, { cups: 1 }]) assert.throws(() => pourEspresso(root, bad), RangeError, JSON.stringify(bad))
  assert.throws(() => pourEspresso(root, { fill: 2 }).sample(0), RangeError)
  assert.throws(() => pourEspresso(new Group()), TypeError)
  assert.deepEqual(espressoActions(mug().root), [])
})

test('a machine from its GLB pours too', async () => {
  const bytes = readFileSync('examples/espresso.glb'), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  const start = snapshot(scene), fresh = espresso().root, [, a] = espressoActions(scene), [, b] = espressoActions(fresh)
  a.sample(5)
  b.sample(5)
  const [p, q] = [scene, fresh].map(root => at(root, 'Coffee stream').geometry.attributes.position.array)
  p.forEach((value, i) => near(value, q[i], 1e-5))
  assert.ok(at(scene, 'Paddle-2').quaternion.angleTo(at(scene, 'Paddle-1').quaternion) > .8)
  a.reset()
  assert.deepEqual(snapshot(scene), start)
  // A machine merged into still parts has its points, and that is enough.
  const plain = new Group()
  plain.userData.points = fresh.userData.points
  const pour = pourEspresso(plain, { group: 2 })
  pour.sample(5)
  ;[...at(plain, 'Coffee stream').geometry.attributes.position.array].forEach((value, i) => near(value, q[i], 1e-5))
  pour.reset()
  assert.equal(plain.children.length, 0)
})

test('it stays light', () => {
  const count = detail => {
    const { root } = espresso(), pour = pourEspresso(root, { detail }), before = new Set()
    root.traverse(part => before.add(part))
    pour.sample(5)
    let meshes = 0, triangles = 0, coffee = 0
    root.traverse(part => { if (part.isMesh && part.visible && !before.has(part)) { meshes++; triangles += part.geometry.index.count / 3; if (part.name === 'Coffee stream') coffee = part.geometry.index.count / 3 } })
    pour.reset()
    return { meshes, triangles, coffee }
  }
  const full = count('full'), light = count('light')
  assert.deepEqual([full.meshes, light.meshes], [6, 6])
  assert.ok(full.triangles < 20500 && light.triangles < 9000, JSON.stringify([full, light]))
  assert.ok(full.coffee < 2400 && light.coffee < 850, JSON.stringify([full, light]))
})
