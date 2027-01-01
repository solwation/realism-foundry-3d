import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { onHanger } from '../src/hangers.js'
import { wardrobe, openWardrobe } from '../src/wardrobe.js'

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, [x, y].join(' vs '))
const box = root => {
  root.updateWorldMatrix(true, true)
  return new Box3().setFromObject(root, true)
}

test('the closed case fits its footprint, with only the pulls in front', () => {
  for (const [width, height, depth, detail] of [[.8, 1.81, .56, 'high'], [1.2, 2.3, .7, 'low']]) {
    const { root, open } = wardrobe({ width, height, depth, detail })
    const { min, max } = box(root)
    near(min.x, -width / 2)
    near(max.x, width / 2)
    near(min.y, 0)
    near(max.y, height)
    near(min.z, -depth / 2)
    near(max.z, depth / 2 + .026)
    const clothes = box(root.getObjectByName('Clothes'))
    assert.ok(clothes.min.y > .44 && clothes.max.y < height - .278)
    assert.ok(clothes.min.z > min.z + .006 && clothes.max.z < depth / 2 - .018)
    assert.ok(clothes.min.x > min.x + .018 && clothes.max.x < max.x - .018)
    open({ left: 1 })
    assert.ok(box(root.getObjectByName('LeftDoor')).max.z > max.z + .35)
    near(box(root.getObjectByName('RightDoor')).max.z, max.z)
  }
})

test('the saved hinges move separately and the rail stays put', async () => {
  const data = readFileSync(new URL('../examples/wardrobe.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')
  const rail = scene.getObjectByName('Wardrobe').userData.rail
  near(rail.y, 1.49)
  const before = box(scene.getObjectByName('Clothes'))
  openWardrobe(scene, { right: 0 })
  near(box(scene.getObjectByName('RightDoor')).max.z, .311)
  assert.ok(box(scene.getObjectByName('LeftDoor')).max.z > .65)
  openWardrobe(scene, { left: 0 })
  near(box(scene).max.z, .311)
  assert.ok(box(scene.getObjectByName('Clothes')).equals(before))
})

test('each cut sits on a 24 mm rail and fits between adjacent hangers', () => {
  for (const kind of ['shirt','tee','jacket','parka','coat','dress','skirt','trousers']) {
    for (const size of [.55, 1, 1.1]) for (const detail of ['low', 'high']) {
      const g = onHanger(kind, 0xbbaacc, size, detail)
      g.computeBoundingBox()
      const { min, max } = g.boundingBox
      near(max.y, .018)
      assert.ok(min.y < -.2 && min.x > -.032 && max.x < .032)
      assert.ok(min.z > -.26 && max.z < .26)
      for (const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite))
      assert.equal(g.attributes.color.count, g.attributes.position.count)
    }
  }
})

test('the hood of a parka lies down the back', () => {
  for (const size of [.68, 1]) for (const detail of ['low', 'high']) {
    const { position } = onHanger('parka', 0xe84393, size, detail).attributes
    let front = 0, back = 0
    for (let i = 0; i < position.count; ++i) if (position.getY(i) > -.06 - .15 * size && Math.abs(position.getZ(i)) < .05) {
      front = Math.max(front, position.getX(i))
      back = Math.min(back, position.getX(i))
    }
    assert.ok(back < -.026 && back + front < -.004, [back, front].join(' '))
  }
})

test('no wooden arm shows through a shoulder', () => {
  const wood = new Color(0xb48353), steel = new Color(0xa2a19d), ray = new Raycaster()
  for (const [kind, size, detail] of [['shirt', 1, 'high'], ['shirt', .55, 'low'], ['tee', .68, 'low'], ['dress', 1, 'high'],
    ['dress', .64, 'low'], ['jacket', .6, 'low'], ['jacket', 1.1, 'low'], ['coat', 1, 'low'], ['coat', 1, 'high'],
    ['parka', 1, 'high'], ['parka', .68, 'low']]) {
    const { attributes: { position, color }, index } = onHanger(kind, 0x3366cc, size, detail), cloth = [], arms = []
    const is = (i, c) => Math.abs(color.getX(i) - c.r) + Math.abs(color.getY(i) - c.g) + Math.abs(color.getZ(i) - c.b) < 1e-4
    for (let i = 0; i < index.count; i += 3) {
      const face = [0, 1, 2].map(k => index.getX(i + k))
      if (!is(face[0], steel)) (is(face[0], wood) ? arms : cloth).push(...face)
    }
    assert.equal(arms.length, 72)
    const shell = new Mesh(new BufferGeometry().setAttribute('position', position).setIndex(cloth), new MeshBasicMaterial({ side: DoubleSide }))
    // An open coat shows the middle of its hanger.
    const open = kind === 'coat' || kind === 'jacket' ? .055 : 0
    for (let i = 0; i < arms.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, arms[i + k]))
      for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6 - u; v++) {
        const at = a.clone().multiplyScalar(6 - u - v).addScaledVector(b, u).addScaledVector(c, v).divideScalar(6)
        if (Math.abs(at.z) < open) continue
        for (const way of [[1, 0, 0], [-1, 0, 0], [0, 1, 0]]) {
          ray.set(at, new Vector3(...way))
          assert.ok(ray.intersectObject(shell).length, [kind, size, detail, ...at.toArray(), way].join(' '))
        }
      }
    }
  }
})

test('the empty wardrobe retains the rail, and unsupported options fail', () => {
  const { root } = wardrobe({ contents: 'empty' })
  assert.equal(root.getObjectByName('Clothes'), undefined)
  near(root.userData.rail.radius, .012)
  for (const bad of [{ left: -1 }, { height: Infinity }, { right: '1' }, { contents: 'half' }, { width: .79 }])
    assert.throws(() => wardrobe(bad), RangeError)
  for (const bad of [['tie', 0x222222], ['coat', -1], ['tee', 1, .2]]) assert.throws(() => onHanger(...bad), RangeError)
})
