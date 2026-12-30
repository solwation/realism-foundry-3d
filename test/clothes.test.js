import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { human } from '../src/people.js'

const part = (root, name) => root.getObjectByName(name)
const bounds = mesh => new Box3().setFromObject(mesh, true)

test('shirt cuts keep the same dressed body and fit the neck and forearms', () => {
  const layouts = {}
  for (const shape of [{ figure: 0, age: 90, height: 1.45, weight: 1, muscle: -1, stand: 'step' },
    { figure: 1, height: 2.1, weight: -1, muscle: 1, stand: 'ramp' }, { figure: .5 }]) {
    const original = human(shape).root
    assert.ok(!part(original, 'Tailoring') && !part(original, 'Sleeves'))
    assert.equal(part(original, 'Shirt').material.map, null)
    for (const top of ['polo', 'button-up']) {
      const root = human({ ...shape, top, pattern: 'checks' }).root
      for (const name of ['Skin', 'Eyes', 'Shirt', 'Trousers', 'Shoes', 'Soles']) {
        const a = part(original, name).geometry, b = part(root, name).geometry
        if (top === 'button-up' && name === 'Skin') {
          layouts.skin ??= b.index.array
          assert.deepEqual(b.index.array, layouts.skin)
          assert.ok(b.index.count < a.index.count)
        } else assert.deepEqual(b.index.array, a.index.array)
        assert.deepEqual(b.attributes.position.array, a.attributes.position.array)
      }
      const shirt = part(root, 'Shirt'), tailoring = part(root, 'Tailoring'), sleeves = part(root, 'Sleeves')
      assert.ok(bounds(tailoring).max.y > bounds(shirt).max.y)
      assert.ok(bounds(tailoring).max.y < bounds(part(root, 'Eyes')).min.y)
      assert.equal(!!sleeves, top === 'button-up')
      for (const mesh of sleeves ? [tailoring, sleeves] : [tailoring]) {
        const { index, attributes: { position, normal, color } } = mesh.geometry
        const key = top + mesh.name
        layouts[key] ??= index.array
        assert.deepEqual(index.array, layouts[key])
        assert.ok(position.array.every(Number.isFinite))
        assert.ok(color.array.every(c => c >= 0 && c <= 1))
        for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
      }
      if (!sleeves) continue
      assert.equal(sleeves.material.map, shirt.material.map)
      // Between the shoulder seam and cuff, a ray from either side of
      // the arm must reach the same sleeve before crossing the body.
      const { min, max } = bounds(sleeves), ray = new Raycaster()
      const skin = part(root, 'Skin').geometry.attributes.position
      let inside = 0
      for (let i = 0; i < skin.count; i++) {
        const p = new Vector3().fromBufferAttribute(skin, i)
        if (p.y > max.y - .25*(max.y-min.y) || p.y < min.y+.005) continue
        for (const direction of [-1, 1]) {
          ray.set(p, new Vector3(direction, 0, 0))
          ray.far = .2
          assert.ok(ray.intersectObject(sleeves, false).length, 'arm through sleeve')
        }
        inside++
      }
      assert.ok(inside > 100)
    }
  }
})

test('fabric colours and repeats travel with a shirt in glTF attributes', () => {
  const shirt = options => part(human(options).root, 'Shirt')
  const textures = new Set()
  for (const pattern of ['checks', 'stripes', 'marl']) {
    const mesh = shirt({ pattern, shirt: 'white' })
    const { uv, position } = mesh.geometry.attributes
    assert.equal(uv.count, position.count)
    assert.ok(uv.array.every(Number.isFinite))
    const { data } = mesh.material.map.image
    assert.ok(new Set(data).size > 2)
    assert.deepEqual(data, shirt({ pattern, shirt: 'white' }).material.map.image.data)
    assert.notDeepEqual(data, shirt({ pattern, shirt: 'navy' }).material.map.image.data)
    textures.add(data.join())
  }
  assert.equal(textures.size, 3)
  for (const invalid of [{ top: 'none' }, { top: ['polo'] }, { pattern: 'toString' }]) assert.throws(() => human(invalid), RangeError)
})

test('shirt seams stay joined on a seated figure and follow animated arms', () => {
  for (const options of [{ top: 'polo', hold: 'both' }, { top: 'button-up', stand: 'seat', hold: 'left', figure: 0 }]) {
    const fixed = human(options).root, rig = human({ ...options, skeleton: 'humanoid' }).root
    rig.updateMatrixWorld(true)
    const shirt = part(rig, 'Shirt'), seams = new Map(), joins = []
    const key = (mesh, i) => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).toArray().join()
    const point = (mesh, i) => mesh.getVertexPosition(i, new Vector3())
    for (let i = 0; i < shirt.geometry.attributes.position.count; i++) seams.set(key(shirt, i), i)
    for (const name of options.top === 'polo' ? ['Tailoring'] : ['Tailoring', 'Sleeves']) {
      const mesh = part(rig, name), still = part(fixed, name), { position, skinWeight, skinIndex } = mesh.geometry.attributes
      assert.equal(mesh.skeleton, shirt.skeleton)
      assert.ok(mesh.isSkinnedMesh && !still.isSkinnedMesh)
      for (let i = 0; i < position.count; i++) {
        assert.equal(skinWeight.array.slice(4*i, 4*i+4).reduce((a, b) => a+b), 255)
        assert.ok(skinIndex.getX(i) < 52)
        assert.ok(point(mesh, i).distanceTo(point(still, i)) < 1e-5)
        const j = seams.get(key(mesh, i))
        if (j !== undefined) joins.push([mesh, i, j])
      }
    }
    const cuff = part(rig, 'Sleeves') ?? part(rig, 'Tailoring')
    const before = Array.from({ length: cuff.geometry.attributes.position.count }, (_, i) => point(cuff, i))
    part(rig, 'leftUpperArm').rotateZ(.3)
    part(rig, 'leftLowerArm').rotateX(.2)
    rig.updateMatrixWorld(true)
    assert.ok(before.some((p, i) => p.distanceTo(point(cuff, i)) > .03))
    assert.ok(joins.filter(([mesh]) => mesh === cuff).length >= 24)
    for (const [mesh, i, j] of joins) assert.ok(point(mesh, i).distanceTo(point(shirt, j)) < 1e-6)
  }
})
