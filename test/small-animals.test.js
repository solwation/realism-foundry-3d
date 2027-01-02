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
// In half spans from the middle of the body, as measured in photographs of animals with their wings spread flat:
// how far ahead of the wing root the tip lies, how far out the hindwing shows and how far back it goes.
const shapes = { peacock: [0.09, 0.57, -0.76], brimstone: [0.25, 0.8, -0.65], tortoiseshell: [0.05, 0.53, -0.74], redAdmiral: [-0.01, 0.53, -0.79], smallWhite: [-0.14, 0.7, -0.82], commonBlue: [0.07, 0.74, -0.65] }
test('spread wings have the measured outline of their kind and no face turned over', () => {
  for (const detail of ['light', 'full'])
    for (const [species, measured] of Object.entries(shapes)) {
      const { position: p, uv, color } = butterfly({ species, detail }).mesh.geometry.attributes, { index } = butterfly({ species, detail }).mesh.geometry
      // The wings come first and are white, and the hindwing has the right half of the map.
      let wing = 0
      while (color.getX(wing) + color.getY(wing) + color.getZ(wing) === 3) wing++
      const half = spanOf(p, wing), found = [0, 0, 0]
      let out = 0
      for (let i = 0; i < wing; i++) {
        const x = p.getX(i) / half, z = p.getZ(i) / half
        if (uv.getX(i) < 0.5) { if (x > out) { out = x; found[0] = z } }
        else { found[1] = Math.max(found[1], x); found[2] = Math.min(found[2], z) }
      }
      found.forEach((v, n) => assert.ok(Math.abs(v - measured[n]) < 0.06, `${species} ${detail} ${n}: ${v}`))
      const at = (k) => new Vector3().fromBufferAttribute(p, index.getX(k))
      for (let k = 0; k < index.count; k += 3) if (index.getX(k) < wing) {
        const a = at(k), up = at(k + 1).sub(a).cross(at(k + 2).sub(a)).y, under = uv.getY(index.getX(k)) + uv.getY(index.getX(k + 1)) + uv.getY(index.getX(k + 2)) > 1.5
        assert.ok(under ? up < 1e-12 : up > -1e-12, `${species} ${detail} face ${k / 3}`)
      }
    }
})
const spanOf = (p, count) => Array.from({ length: count }, (_, i) => p.getX(i)).reduce((a, b) => Math.max(a, b))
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
      else assert.ok(size(root).y > (pose === 'open' ? 0.036 : 0.029))
      assert.equal(root.children.length, 1)
      assert.ok(!Array.isArray(mesh.material))
      const bed = new InstancedMesh(g, mesh.material, 64)
      for (let i = 0; i < 64; i++)
        bed.setMatrixAt(i, new Matrix4().makeTranslation((i % 8) * 0.1, 0, Math.floor(i / 8) * 0.1))
      bed.computeBoundingBox()
      assert.ok(bed.boundingBox.max.x > 0.73)
    }
})

test('river and blue mussels have the proportions of their kinds, and growth lines that start at the beak', () => {
  // Height and thickness in shell lengths: Unio pictorum 0.37-0.53, its width 0.61-0.90 of its height.
  for (const detail of ['full', 'light']) {
    const river = size(mussel({ detail }).root), blue = size(mussel({ detail, species: 'blue' }).root)
    assert.ok(river.z / river.x > 0.37 && river.z / river.x < 0.47 && river.y / river.z > 0.61 && river.y / river.z < 0.9)
    assert.ok(blue.z / blue.x > 0.46 && blue.z / blue.x < 0.56)
    assert.ok(Math.abs(blue.y / blue.x - 0.326) < 0.012)
  }
  // How wide the shell is a tenth of its length from the front: blunt in the river, pointed in the sea.
  const front = (species) => {
    const p = mussel({ species }).mesh.geometry.attributes.position, z = []
    for (let i = 0; i < p.count; i++) if (p.getX(i) < -0.03) z.push(p.getZ(i))
    return (Math.max(...z) - Math.min(...z)) / 0.075
  }
  assert.ok(front('river') > 0.22 && front('blue') < 0.19, `${front('river')} ${front('blue')}`)
})

test('the lower valve stays put and the upper one turns about the ligament with the animal below', () => {
  for (const species of ['river', 'blue']) for (const detail of ['full', 'light']) {
    const points = (pose) => mussel({ species, detail, pose }).mesh.geometry.attributes.position
    const shut = points('shut'), one = shut.count / 2
    for (const [pose, angle] of [['ajar', 0.38], ['open', 0.85]]) {
      const open = points(pose), a = new Vector3(), b = new Vector3()
      // The upper valve comes first.
      const seam = bounds(mussel({ species, detail }).root).max.y / 2
      for (let i = 0; i < one; i++) {
        b.fromBufferAttribute(open, i)
        assert.ok(b.y >= seam - 1e-6, 'the upper valve goes through the lower one')
      }
      // A point on the lower edge, far from the hinge, rises by its distance times the sine of the angle.
      let far = 0
      for (let i = 0; i < one; i++) if (shut.getZ(i) > shut.getZ(far)) far = i
      a.fromBufferAttribute(shut, far); b.fromBufferAttribute(open, far)
      const rise = b.y - a.y, slide = Math.hypot(b.x - a.x, b.z - a.z)
      assert.ok(Math.abs(Math.atan2(rise, slide) - (Math.PI - angle) / 2) < 0.02, `${Math.atan2(rise, slide)}`)
      let same = 0
      const key = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e7)).join()
      const all = new Set(Array.from({ length: open.count }, (_, i) => key(open, i)))
      for (let i = one; i < shut.count; i++) same += all.has(key(shut, i))
      assert.equal(same, one)
    }
  }
  for (const options of [{ pose: 'wide' }, { species: 'toString' }]) assert.throws(() => mussel(options), RangeError)
})
