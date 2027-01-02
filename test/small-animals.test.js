import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, InstancedMesh, Matrix4, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { butterfly } from '../src/butterfly.js'
import { mussel } from '../src/mussel.js'
import { pixelRows } from '../ci/pixels.js'
const bounds = (root) => new Box3().setFromObject(root, true)
const size = (root) => bounds(root).getSize(new Vector3())
// Spans in metres, each within the measured range of its kind.
const spans = { brimstone: [0.055, 0.074], peacock: [0.063, 0.075], tortoiseshell: [0.045, 0.062], redAdmiral: [0.045, 0.076], smallWhite: [0.038, 0.057], commonBlue: [0.028, 0.038] }
test('butterflies fold both wings without moving the head or changing the wing length', () => {
  for (const detail of ['light', 'full'])
    for (const [species, [least, most]] of Object.entries(spans)) {
      const { root, mesh, fold } = butterfly({ species, detail })
      const span = size(root).x
      assert.ok(span >= least && span <= most, species)
      const g = mesh.geometry, p = g.attributes.position
      assert.ok(g.index.count / 3 <= (detail === 'light' ? 380 : 3300))
      assert.equal(root.children.length, 1)
      assert.ok(!Array.isArray(mesh.material))
      const point = (i) => mesh.getVertexPosition(i, new Vector3())
      const last = () => point(p.count - 1)
      const head = last(), length = point(3).distanceTo(point(4))
      for (const amount of [0.25, 0.5, 1]) {
        fold(amount)
        assert.ok(last().equals(head))
        assert.ok(Math.abs(point(3).distanceTo(point(4)) - length) < 1e-7)
      }
      assert.ok(size(root).y > span * 0.45)
      const n = g.attributes.normal
      for (let i = 0; i < n.count; i++) assert.ok(Math.abs(new Vector3().fromBufferAttribute(n, i).length() - 1) < 1e-4)
      assert.throws(() => fold(-1))
      assert.throws(() => fold(NaN))
    }
})
test('a wing differs on its two sides, kinds share their map, and only the hens that differ get their own', () => {
  const map = (options) => butterfly({ detail: 'light', ...options }).mesh.material.map
  const mean = (t, [x, y]) => {
    const { data, width } = t.image, sum = [0, 0, 0], half = width / 2
    for (let j = half / 4; j < half * 3 / 4; j++) for (let i = half / 4; i < half * 3 / 4; i++) for (let c = 0; c < 3; c++) sum[c] += data[4 * ((j + y * half) * width + i + x * half) + c]
    return sum.map((v) => v / (half * half / 4))
  }
  const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))
  for (const species of Object.keys(spans)) {
    const t = map({ species })
    assert.equal(map({ species }), t)
    assert.ok(apart(mean(t, [1, 0]), mean(t, [1, 1])) > 12, species)
    const hen = map({ species, sex: 'female' })
    if (['brimstone', 'smallWhite', 'commonBlue'].includes(species)) assert.notDeepEqual(hen.image.data, t.image.data)
    else assert.equal(hen, t)
  }
  // The brimstone hen is paler than the male, and the common blue hen is brown.
  assert.ok(mean(map({ species: 'brimstone', sex: 'female' }), [0, 0])[2] > mean(map({ species: 'brimstone' }), [0, 0])[2] + 60)
  const [r, , b] = mean(map({ species: 'commonBlue' }), [0, 0])
  assert.ok(b > r + 60)
})
test('the exported butterfly opens halfway through the flap loop', async () => {
  const b = readFileSync(new URL('../examples/butterfly.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().register(pixelRows).parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    '',
  )
  const mixer = new AnimationMixer(scene)
  const [clip] = animations
  mixer.clipAction(clip).play()
  mixer.update(0)
  assert.ok(size(scene).x < 0.03)
  mixer.update(clip.duration / 2)
  assert.ok(size(scene).x > 0.065)
})
test('a bed of 64 mussels shares one geometry and material per pose and detail', () => {
  for (const detail of ['light', 'full'])
    for (const species of ['river', 'blue']) for (const pose of ['shut', 'ajar', 'open']) {
      const { mesh, root } = mussel({ species, pose, detail })
      const g = mesh.geometry
      const n = g.attributes.normal
      for (let i = 0; i < n.count; i++) assert.ok(Math.abs(new Vector3().fromBufferAttribute(n, i).length() - 1) < 1e-5)
      assert.equal(mesh.material.map, null)
      assert.ok((g.index ?? g.attributes.position).count / 3 <= (detail === 'light' ? 400 : 3010))
      assert.ok(Math.abs(bounds(root).min.y) < 1e-6)
      if (pose === 'shut') assert.ok(Math.abs(size(root).x - 0.075) < 1e-6)
      else assert.ok(size(root).y > (pose === 'open' ? 0.068 : 0.04))
      assert.equal(root.children.length, 1)
      assert.ok(!Array.isArray(mesh.material))
      const bed = new InstancedMesh(g, mesh.material, 64)
      for (let i = 0; i < 64; i++)
        bed.setMatrixAt(i, new Matrix4().makeTranslation((i % 8) * 0.1, 0, Math.floor(i / 8) * 0.1))
      bed.computeBoundingBox()
      assert.ok(bed.boundingBox.max.x > 0.73)
    }
})

test('blue pigment changes the shell alone and the hinge rotates by the selected angle', () => {
  for (const detail of ['full', 'light']) {
    const attrs = (options) => mussel({ detail, ...options }).mesh.geometry.attributes
    for (const pose of ['ajar', 'open']) {
      const river = attrs({ pose }), blue = attrs({ species: 'blue', pose })
      assert.deepEqual(river.color.array, attrs({ species: 'river', pose }).color.array)
      assert.deepEqual(river.position.array, blue.position.array)
      assert.notDeepEqual(river.color.array, blue.color.array)
      const p = blue.position, angle = pose === 'open' ? 0.85 : 0.38
      const y = p.getY(Array.from({ length: p.count }, (_, i) => i).find(i => p.getX(i) > 0.037499))
      // The broad tip lies exactly on the seam of both valves.
      let error = Infinity
      for (let i = 0; i < p.count; i++) error = Math.min(error,
        Math.hypot(p.getX(i) + 0.0375 - 0.075 * Math.cos(angle), p.getY(i) - y - 0.075 * Math.sin(angle)))
      assert.ok(error < 1e-6, error)
    }
  }
  for (const options of [{ pose: 'wide' }, { species: 'toString' }]) assert.throws(() => mussel(options), RangeError)
})
