import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { installCanvas } from '../tools/node-canvas.js'
import { pixelRows } from '../ci/pixels.js'
import { figurePart } from '../src/merged-figure.js'
import { child, human, humanArms } from '../src/people.js'

const bones = { skeleton: 'humanoid' }, tank = { ...bones, top: 'tank-top' }, sides = ['left', 'right']
const meshes = root => { const all = []; root.traverse(node => { if (node.isSkinnedMesh) all.push(node) }); return all }
const stored = root => meshes(root).map(({ geometry: { attributes: { position, normal } } }) => [position.array.slice(), normal.array.slice()])
/** An upper arm as it was built: where it starts, its way down and its length. */
function arm(root, side) {
  const { skeleton } = meshes(root)[0], place = name => new Vector3().setFromMatrixPosition(skeleton.boneInverses[skeleton.bones.findIndex(bone => bone.name === side + name)].clone().invert())
  const from = place('UpperArm'), axis = place('LowerArm').sub(from), length = axis.length()
  return { from, axis: axis.divideScalar(length), length }
}
/** The mean distance from the bone to the bare skin from `low` to `high` along an arm. */
function thickness(root, side, low, high) {
  const { from, axis, length } = arm(root, side), all = [], p = new Vector3()
  for (const name of ['Skin', 'Arms']) {
    const position = figurePart(root, name)?.geometry.attributes.position
    for (let i = 0; i < (position?.count ?? 0); i++) {
      const t = p.fromBufferAttribute(position, i).sub(from).dot(axis), r = p.addScaledVector(axis, -t).length()
      if (t > low*length && t < high*length && r < .5*length && p.x*(side === 'left' ? 1 : -1) > -.28*length) all.push(r)
    }
  }
  return all.reduce((sum, r) => sum + r, 0)/all.length
}
/** How many points of the skin on the arms have a sleeve just inside them. */
function through(root) {
  const skin = figurePart(root, 'Skin').geometry, { position } = skin.attributes, index = skin.index.array, ray = new Raycaster()
  const cloth = ['Shirt', 'Jacket'].map(name => figurePart(root, name)).filter(Boolean).map(({ geometry }) => new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide })))
  let n = 0, tried = 0
  for (const side of sides) {
    const { from, axis, length } = arm(root, side)
    for (let t = 0; t < index.length; t += 3) for (const w of [[1/3, 1/3, 1/3], [.6, .2, .2], [.2, .6, .2], [.2, .2, .6]]) {
      const p = new Vector3()
      w.forEach((k, c) => p.addScaledVector(new Vector3().fromBufferAttribute(position, index[t + c]), k))
      const out = p.clone().sub(from), down = out.dot(axis)
      if (down < .15*length || down > .95*length) continue
      const r = out.addScaledVector(axis, -down).length()
      if (r > .34*length || out.x*(side === 'left' ? 1 : -1) < -.2*r) continue
      ray.set(p, out.normalize()); ray.far = .1
      tried++
      if (ray.intersectObjects(cloth).length) continue
      ray.set(p, out.negate()); ray.far = .02
      if (ray.intersectObjects(cloth).length) n++
    }
  }
  assert.ok(tried > 50, 'skin to look at: ' + tried)
  return n
}

test('the upper arms of a person or a child grow and shrink again, in every detail', () => {
  for (const [make, options] of [[human, { figure: 1 }], [human, { figure: 0 }], [child, {}]]) for (const detail of [{ detail: 'high' }, { detail: 'medium' }, { detail: 'low' }, { detail: 'low', meshes: 'merged' }]) {
    const { root } = make({ ...tank, ...options, ...detail }), before = stored(root), control = humanArms(root), what = `${make.name} ${JSON.stringify({ ...options, ...detail })}`
    const size = (low, high) => sides.map(side => thickness(root, side, low, high)), was = size(.4, .6)
    assert.equal(control.get(), 0)
    control.set(0)
    assert.deepEqual(stored(root), before, what)
    control.set(.5)
    const half = size(.4, .6)
    control.set(1)
    assert.equal(control.get(), 1)
    size(.4, .6).forEach((now, i) => {
      assert.ok(now/was[i] > 1.2 && now/was[i] < 1.45, `${what}: ${now/was[i]}`)
      assert.ok(Math.abs(half[i] - (now + was[i])/2) < .002, `${what}: half way`)
    })
    control.set(0)
    assert.deepEqual(stored(root), before, `${what}: back`)
  }
})

test('elbows, forearms and the trunk stay, and normals keep their length', () => {
  const { root } = human({ ...tank, detail: 'medium', expressions: 'live' }), before = stored(root)
  humanArms(root).set(1)
  const number = name => meshes(root)[0].skeleton.bones.findIndex(bone => bone.name === name), arms = sides.flatMap(side => [number(side + 'UpperArm'), number(side + 'LowerArm')])
  let moved = 0
  meshes(root).forEach(({ geometry: { attributes: { position, normal, skinIndex, skinWeight } } }, k) => {
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i), old = new Vector3().fromArray(before[k][0], 3*i)
      if (p.equals(old)) continue
      moved++
      assert.ok([0, 1, 2, 3].some(c => skinWeight.getComponent(i, c) && arms.includes(skinIndex.getComponent(i, c))), 'only what an arm carries')
      const { from, axis, length } = arm(root, old.x > 0 ? 'left' : 'right')
      assert.ok(old.sub(from).dot(axis) < length, 'nothing below the elbow')
      assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-4)
    }
  })
  assert.ok(moved > 100)
})

test('no skin comes through a sleeve', () => {
  for (const [make, options] of [[human, { figure: 1, detail: 'medium' }], [human, { figure: 1, muscle: 1, detail: 'low', meshes: 'merged' }], [human, { figure: 0, weight: 1, muscle: -1, detail: 'low', meshes: 'merged' }], [child, { detail: 'low', meshes: 'merged' }], [child, { detail: 'medium' }]]) {
    const { root } = make({ ...bones, top: 't-shirt', ...options }), control = humanArms(root)
    for (const size of [0, .5, 1]) { control.set(size); assert.equal(through(root), 0, `${make.name} ${JSON.stringify(options)} at ${size}`) }
  }
})

test('two controls agree, a wrong size is refused and a figure without bones has none', () => {
  assert.equal(humanArms(human({ detail: 'low' }).root), null)
  const { root } = human({ ...tank, detail: 'low' }), one = humanArms(root)
  for (const size of [-.1, 1.1, NaN, '1']) assert.throws(() => one.set(size), RangeError)
  one.set(.4)
  assert.equal(humanArms(root).get(), .4)
})

test('the arms of a loaded file grow too', async () => {
  installCanvas()
  const { root } = human({ ...tank, detail: 'low', meshes: 'merged' })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(await new GLTFExporter().parseAsync(root, { binary: true }), '')
  const was = thickness(scene, 'left', .4, .6)
  humanArms(scene).set(1)
  assert.ok(thickness(scene, 'left', .4, .6)/was > 1.2)
})
