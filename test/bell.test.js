import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bell } from '../src/bell.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
function points(root, name) {
  root.updateWorldMatrix(true, true)
  const mesh = root.getObjectByName(name), { position } = mesh.geometry.attributes
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
}
const lowest = list => Math.min(...list.map(p => p.y)), highest = list => Math.max(...list.map(p => p.y))
const variants = [{}, { segments: 24 }, { detail: 'light' }, { detail: 'light', segments: 24 }]

test('bell stands on its felt at the stated size, with the point to press on top', () => {
  for (const variant of variants) for (const [diameter, travel] of [[.084, .0045], [.06, .006], [.14, .002]]) {
    const { root, point } = bell({ ...variant, diameter, travel }), { min, max } = new Box3().setFromObject(root, true)
    near(min.y, 0)
    near(min.x, -diameter / 2)
    near(max.x, diameter / 2)
    near(max.y, point[1])
    near(max.y, .0625 * diameter / .084 + travel)
    assert.deepEqual([point[0], point[2]], [0, 0])
    assert.equal(root.userData.point, point)
  }
})

test('the light foot meets the felt along its entire bottom edge', () => {
  for (const segments of [24, 96, 144, 256]) {
    const { root } = bell({ detail: 'light', segments })
    const rim = name => points(root, name).filter(p => p.y === 0 && p.length() > 0)
    const felt = rim('Felt')
    assert.ok(felt.length > 0)
    assert.deepEqual(rim('Foot'), felt)
  }
})

test('the button goes down its whole way and stops above the collar', () => {
  for (const variant of variants) for (const [diameter, travel] of [[.084, .0045], [.06, .006], [.14, .002]]) {
    const { root, button, press } = bell({ ...variant, diameter, travel }), rest = highest(points(root, 'Button'))
    press(1)
    near(rest - highest(points(root, 'Button')), travel)
    near(button.position.y, button.userData.rest - button.userData.travel)
    // The head is what is wider than the hole. The collar is the highest of the fittings.
    const head = points(root, 'Button').filter(p => Math.hypot(p.x, p.z) > .0035 * diameter / .084)
    const gap = lowest(head) - highest(points(root, 'Fittings'))
    assert.ok(gap > .0002 && gap < .002, 'the head stops ' + gap + ' above the collar')
    // The rod still reaches into the collar when the button is up.
    press(0)
    assert.ok(lowest(points(root, 'Button')) < highest(points(root, 'Fittings')) - .0005)
    near(bell({ ...variant, press: .5 }).button.position.y, bell(variant).button.position.y - .00225)
  }
})

test('the dome hangs free of the foot and is carried in the middle', () => {
  for (const variant of variants) {
    const { root, dome } = bell(variant), rim = points(root, 'Dome'), bead = points(root, 'Fittings').filter(p => Math.hypot(p.x, p.z) > .02)
    assert.ok(lowest(rim) - highest(bead) > .0015, 'the dome touches the bead')
    near(dome.position.y, .052)
    assert.ok(points(root, 'Fittings').some(p => p.y < .052 && p.y > .049 && Math.hypot(p.x, p.z) < .009), 'nothing holds the dome')
  }
})

test('surfaces face outward, hold their normals and repeat exactly within the budget', () => {
  for (const [options, most] of [[{}, 16500], [{ segments: 24 }, 2500], [{ detail: 'light' }, 600], [{ detail: 'light', segments: 48 }, 500]]) {
    const { root } = bell(options), again = bell(options).root
    let triangles = 0
    for (const { name, geometry } of root.children) {
      const { index, attributes: { position, normal } } = geometry, other = again.getObjectByName(name).geometry
      for (const key of Object.keys(geometry.attributes)) assert.deepEqual(geometry.attributes[key].array, other.attributes[key].array)
      triangles += index.count / 3
      const [a, b, c, n, m] = Array.from({ length: 5 }, () => new Vector3())
      for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1, 1e-4)
      for (let i = 0; i < index.count; i += 3) {
        const [p, q, r] = [0, 1, 2].map(k => index.getX(i + k))
        a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q).sub(a); c.fromBufferAttribute(position, r).sub(a)
        n.fromBufferAttribute(normal, p).add(m.fromBufferAttribute(normal, q)).add(m.fromBufferAttribute(normal, r))
        b.cross(c)
        assert.ok(b.length() > 1e-13, name + ' has a triangle without area')
        assert.ok(b.dot(n) > 0, name + ' is inside out')
      }
    }
    assert.ok(triangles <= most, JSON.stringify(options) + ' gives ' + triangles + ' triangles')
  }
})

test('the light version keeps every part, joint and measure of the full one', () => {
  const full = bell({ press: .3 }).root, light = bell({ press: .3, detail: 'light' }).root
  assert.deepEqual(light.children.map(m => m.name), ['Felt', 'Foot', 'Dome', 'Fittings', 'Button'])
  for (const [i, part] of light.children.entries()) {
    const whole = full.children[i]
    assert.equal(part.name, whole.name)
    assert.equal(part.material.name, whole.material.name)
    assert.deepEqual(part.position, whole.position)
    assert.deepEqual(Object.keys(part.geometry.attributes), Object.keys(whole.geometry.attributes))
    const [a, b] = [part, whole].map(mesh => new Box3().setFromObject(mesh, true))
    if (part.name !== 'Fittings') near(a.max.y, b.max.y, .002)
    for (const axis of ['x', 'z']) near(a.max[axis], b.max[axis], .0045)
  }
})

test('bell refuses invalid and unknown options', () => {
  for (const bad of [{ diameter: .05 }, { diameter: NaN }, { travel: .007 }, { travel: '0.004' }, { press: 1.1 }, { segments: 23 }, { segments: 30.5 }, { finish: 'foil' }, { foot: 'oak' }, { detail: 'low' }, { sound: true }]) {
    assert.throws(() => bell(bad), RangeError, JSON.stringify(bad))
  }
  assert.throws(() => bell().press(-.1), RangeError)
  assert.throws(() => bell().press(NaN), RangeError)
})

test('saved bell reloads with its joints, point and finishes', async () => {
  const bytes = readFileSync(new URL('../examples/bell.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  const { min, max } = new Box3().setFromObject(scene, true), button = scene.getObjectByName('Button'), { rest, travel } = button.userData
  near(min.y, 0)
  near(max.x, .042)
  near(max.y, .067)
  near(scene.getObjectByName('Bell').userData.point[1], .067)
  near(button.position.y, rest)
  near(travel, .0045)
  assert.equal(scene.getObjectByName('Dome').material.name, 'brass')
  assert.equal(scene.getObjectByName('Foot').material.name, 'lacquer')
})
