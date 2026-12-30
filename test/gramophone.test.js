import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Raycaster, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { gramophone } from '../src/gramophone.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const TOP = .1375
// Every vertex of a part in the space of the whole model.
function points(root, ...names) {
  root.updateWorldMatrix(true, true)
  return names.flatMap(name => {
    const mesh = root.getObjectByName(name), { position } = mesh.geometry.attributes
    return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
  })
}
const lowest = list => list.reduce((a, b) => b.y < a.y ? b : a), highest = list => list.reduce((a, b) => b.y > a.y ? b : a)
const away = p => Math.hypot(p.x, p.z)

for (const [segments, detail] of [[24, 'full'], [96, 'full'], [24, 'light'], [40, 'light']]) {
  test(`the needle rests in the groove and lifts clear, at ${segments} segments, ${detail}`, () => {
    const { root, pose } = gramophone({ segments, detail })
    for (const [track, radius] of [[0, .137], [.35, .11425], [1, .072]]) {
      pose(track)
      const tip = lowest(points(root, 'Needle'))
      near(tip.y, TOP, .0001)
      near(away(tip), radius, .0002)
      // The record moves away from the arm's joint, so the needle trails.
      const { x, z } = root.getObjectByName('Tone-arm').position
      assert.ok(-tip.z * (tip.x - x) + tip.x * (tip.z - z) > 0, 'the needle digs in')
      assert.ok(lowest(points(root, 'Arm', 'Diaphragm', 'Sleeve')).y > TOP + .003, 'the arm rubs on the record')
      pose(track, 1)
      near(lowest(points(root, 'Needle')).y, TOP + .033, .002)
      // Pivots carry the pose, so a saved file can be posed the same way.
      near(root.getObjectByName('Arm-lift').rotation.x, root.getObjectByName('Arm-lift').userData.raised)
    }
    const { start, end } = root.getObjectByName('Tone-arm').userData
    near(root.getObjectByName('Tone-arm').rotation.y, end)
    pose(0)
    near(root.getObjectByName('Tone-arm').rotation.y, start)
  })

  test(`moving parts turn about their joints and hit nothing, at ${segments} segments, ${detail}`, () => {
    const { root, platter, crank, horn, arm, pose } = gramophone({ segments, detail, bell: .24 })
    const record = points(root, 'Record', 'Plate', 'Felt', 'Label')
    platter.rotation.y = -1
    for (const [i, p] of points(root, 'Record', 'Plate', 'Felt', 'Label').entries()) { near(p.y, record[i].y); near(away(p), away(record[i])) }
    // The fixed parts beside the platter stay outside the record's edge.
    for (const p of points(root, 'Fittings', 'Sleeve')) if (p.y > .1186 && p.y < TOP + .002) assert.ok(away(p) > .1445, 'the record hits ' + p.toArray())
    for (let i = 0; i < 24; i++) {
      crank.rotation.x = i * Math.PI / 12
      const handle = points(root, 'Handle', 'Grip')
      assert.ok(lowest(handle).y > .003, 'the crank hits the table')
      for (const p of handle) if (p.y < .055 || p.y > .077) assert.ok(p.x > .1725, 'the crank hits the case')
    }
    pose(0, 1)
    const top = highest(points(root, 'Arm', 'Sleeve', 'Diaphragm')).y
    for (const turn of [-90, -18, 0, 45, 90]) {
      horn.rotation.y = turn * Math.PI / 180
      assert.ok(lowest(points(root, 'Bell')).y > top + .05, 'the horn hits the arm')
    }
    // The horn, the column and the arm share one axis.
    near(horn.position.x, arm.position.x)
    near(horn.position.z, arm.position.z)
  })
}

test('gramophone stands on its feet at its stated size, with the horn forward', () => {
  for (const bell of [.14, .208, .24]) for (const [segments, detail] of [[24, 'full'], [96, 'full'], [24, 'light']]) {
    const { root } = gramophone({ bell, segments, detail, turn: 0 })
    const box = new Box3().setFromObject(root, true), mouth = new Box3().setFromObject(root.getObjectByName('Bell'), true)
    near(box.min.y, 0)
    // Petals reach the full radius in the middle, so opposite ones measure the mouth.
    near((mouth.max.x - mouth.min.x) / 2, bell, bell * .05)
    assert.ok(mouth.max.z > .05 && mouth.min.z > -.25)
    for (const p of points(root, 'Case', 'Feet')) assert.ok(Math.abs(p.x) <= .17 + 1e-6 && Math.abs(p.z) <= .152 + 1e-6)
  }
})

test('surfaces face outward, hold their normals and repeat exactly', () => {
  for (const [segments, detail, most] of [[24, 'full', 15000], [40, 'full', 90000], [96, 'full', 90000], [24, 'light', 3000], [40, 'light', 5000], [96, 'light', 12000]]) {
    const { root } = gramophone({ segments, detail }), again = gramophone({ segments, detail }).root
    let triangles = 0
    root.traverse(mesh => {
      if (!mesh.isMesh) return
      const { index, attributes: { position, normal } } = mesh.geometry, other = again.getObjectByName(mesh.name).geometry
      for (const key of Object.keys(mesh.geometry.attributes)) assert.deepEqual(mesh.geometry.attributes[key].array, other.attributes[key].array)
      triangles += index.count / 3
      const [a, b, c, n, m] = Array.from({ length: 5 }, () => new Vector3())
      for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1, 1e-4)
      // The bore of the bell looks forward on purpose.
      if (mesh.name !== 'Bell') for (let i = 0; i < index.count; i += 3) {
        const [p, q, r] = [0, 1, 2].map(k => index.getX(i + k))
        a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q).sub(a); c.fromBufferAttribute(position, r).sub(a)
        n.fromBufferAttribute(normal, p).add(m.fromBufferAttribute(normal, q)).add(m.fromBufferAttribute(normal, r))
        assert.ok(b.cross(c).dot(n) > 0, mesh.name + ' is inside out')
      }
    })
    assert.ok(triangles <= most, segments + ' segments, ' + detail + ', give ' + triangles + ' triangles')
  }
})

test('nothing of the neck shows inside the horn', () => {
  for (const [segments, detail] of [[24, 'full'], [48, 'full'], [24, 'light'], [40, 'light']]) {
    const { horn } = gramophone({ segments, detail, turn: 0 }), ray = new Raycaster(), eye = new Vector3(-.5, .95, 2.9)
    horn.updateWorldMatrix(true, true)
    const bell = horn.getObjectByName('Bell'), neck = horn.getObjectByName('Neck')
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) {
      // The bore where it opens into the horn.
      ray.set(eye, new Vector3(.132 + i * .0013, .515 + j * .0013, -.13).sub(eye).normalize())
      assert.ok(ray.intersectObjects([bell, neck], false)[0].object === bell, 'the neck shows through the bore')
    }
  }
})

test('the light version keeps every part, joint and measure of the full one', () => {
  const parts = root => {
    const list = []
    root.updateMatrixWorld(true)
    root.traverse(part => list.push([part, part.parent?.name]))
    return list
  }
  const full = parts(gramophone().root)
  for (const segments of [24, 40]) {
    const made = gramophone({ segments, detail: 'light' }), light = parts(made.root)
    assert.deepEqual(light.map(([part, parent]) => [part.name, parent, part.type]), full.map(([part, parent]) => [part.name, parent, part.type]))
    for (const [i, [part]] of light.entries()) {
      const [whole] = full[i]
      assert.deepEqual(part.matrixWorld.elements, whole.matrixWorld.elements, part.name)
      if (!part.isMesh) continue
      assert.equal(part.material.name, whole.material.name)
      assert.deepEqual(Object.keys(part.geometry.attributes).sort(), Object.keys(whole.geometry.attributes).sort(), part.name)
      const [a, b] = [part, whole].map(mesh => new Box3().setFromObject(mesh, true))
      // Fewer sides cut a circle a little. Ends inside another part and the cap on the crank's grip are left out.
      if (!['Plate', 'Record', 'Felt', 'Handle'].includes(part.name)) assert.ok(Math.max(a.min.distanceTo(b.min), a.max.distanceTo(b.max)) < .012, part.name + ' changes size')
    }
    const picture = new Texture()
    made.setLabel(picture)
    assert.ok(made.label.material.map === picture)
  }
})

test('horn, flutes and finishes are independent, and an app can replace the label', () => {
  const { root, label, setLabel } = gramophone({ wood: 'walnut', horn: 'enamel', metal: 'steel', label: 'celadon', flutes: 8 })
  const finish = name => root.getObjectByName(name).material
  assert.equal(finish('Case').name, 'walnut')
  assert.equal(finish('Bell').name, 'enamel')
  assert.equal(finish('Neck').name, 'steel')
  assert.equal(gramophone({ wood: 'porcelain' }).root.getObjectByName('Case').geometry.attributes.color, undefined)
  const picture = new Texture()
  setLabel(picture)
  assert.ok(label.material.map === picture)
  assert.equal(label.material.vertexColors, false)
  setLabel(null)
  assert.equal(label.material.map, null)
  assert.equal(label.material.vertexColors, true)
  // Upright and unmirrored for someone in front of the case.
  const { position, uv } = label.geometry.attributes
  for (let i = 0; i < uv.count; i++) { near(uv.getX(i), .5 + position.getX(i) / .132); near(uv.getY(i), .5 - position.getZ(i) / .132) }
})

test('gramophone refuses invalid and unknown options', () => {
  for (const bad of [{ bell: .13 }, { bell: NaN }, { flutes: 9.5 }, { flutes: 15 }, { turn: 91 }, { track: -.1 }, { lift: 1.1 }, { segments: 23 }, { segments: '96' }, { wood: 'oak' }, { horn: 'foil' }, { label: 'music' }, { detail: 'low' }, { lid: true }]) {
    assert.throws(() => gramophone(bad), RangeError, JSON.stringify(bad))
  }
  const { pose } = gramophone({ segments: 24 })
  assert.throws(() => pose(1.2), RangeError)
  assert.throws(() => pose(.5, NaN), RangeError)
})

test('saved gramophone keeps its joints, pose and finishes', async () => {
  const bytes = readFileSync(new URL('../examples/gramophone.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  const made = gramophone({ segments: 64 }).root
  for (const name of ['Platter', 'Tone-arm', 'Arm-lift', 'Crank', 'Horn']) {
    const [a, b] = [scene, made].map(root => root.getObjectByName(name))
    near(a.position.distanceTo(b.position), 0)
    near(a.quaternion.angleTo(b.quaternion), 0, 1e-3)
  }
  const arm = scene.getObjectByName('Tone-arm')
  assert.deepEqual(Object.keys(arm.userData).filter(key => key !== 'name'), ['start', 'end'])
  near(lowest(points(scene, 'Needle')).y, TOP, .0001)
  near(scene.getObjectByName('Record').material.anisotropy, .8)
  assert.ok(scene.getObjectByName('Record').geometry.attributes.tangent)
})
