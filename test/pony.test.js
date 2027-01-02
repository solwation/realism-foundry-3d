import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { clothMotion } from '../src/cloth.js'
import { pony } from '../src/pony.js'

/** Every corner of a mesh in the pose it stands in, in metres. */
function posed(mesh) {
  const { count } = mesh.geometry.attributes.position,
    out = new Float32Array(3 * count),
    v = new Vector3()
  for (let i = 0; i < count; i++) mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(out, 3 * i)
  return out
}
/** How far the hide reaches out through the cloth, in metres. */
function through(hide, rug) {
  const skin = posed(hide),
    cloth = posed(rug),
    index = rug.geometry.index.array,
    cell = 0.03,
    grid = new Map()
  const at = (v) => Math.round(v / cell),
    key = (x, y, z) => (x * 512 + y) * 512 + z
  for (let i = 0; i < skin.length; i += 3) {
    const k = key(at(skin[i]), at(skin[i + 1]), at(skin[i + 2]))
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(i)
  }
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    n = new Vector3(),
    q = new Vector3()
  let worst = 0
  // The cloth comes first in the mesh. Its tape and straps follow.
  const faces = rug.geometry.index.count > 4000 ? 48 * 45 * 2 : 16 * 15 * 2
  for (let t = 0; t < faces; t++) {
    a.fromArray(cloth, 3 * index[3 * t])
    b.fromArray(cloth, 3 * index[3 * t + 1]).sub(a)
    c.fromArray(cloth, 3 * index[3 * t + 2]).sub(a)
    n.crossVectors(b, c).normalize()
    const r = Math.ceil(Math.max(b.length(), c.length()) / cell),
      bb = b.dot(b),
      bc = b.dot(c),
      cc = c.dot(c),
      area = bb * cc - bc * bc
    for (let x = -r; x <= r; x++)
      for (let y = -r; y <= r; y++)
        for (let z = -r; z <= r; z++)
          for (const i of grid.get(key(at(a.x) + x, at(a.y) + y, at(a.z) + z)) ?? []) {
            q.fromArray(skin, i).sub(a)
            const out = q.dot(n)
            if (out <= worst || out > 0.03) continue
            const u = (q.dot(b) * cc - q.dot(c) * bc) / area,
              v = (q.dot(c) * bb - q.dot(b) * bc) / area
            if (u >= 0 && v >= 0 && u + v <= 1) worst = out
          }
  }
  return worst
}

test('pony sizes and coats use one rig and the muzzle reaches grazing height', () => {
  let names
  for (const detail of ['full', 'light']) {
    for (const [size, coat, height] of [
      ['small', 'grey', 1.12],
      ['medium', 'bay', 1.32],
      ['large', 'chestnut', 1.46],
    ]) {
      const { root, body, skeleton } = pony({ detail, coat, size, pose: 'graze' })
      names ??= skeleton.bones.map((b) => b.name)
      assert.equal(names.length, 22)
      assert.deepEqual(
        skeleton.bones.map((b) => b.name),
        names,
      )
      assert.equal(root.scale.x, height / 1.32)
      assert.ok(body.geometry.index.count / 3 <= (detail === 'light' ? 3200 : 10000))
      let low = Infinity
      for (let i = 0; i < body.geometry.attributes.position.count; i++) {
        if (names[body.geometry.attributes.skinIndex.getX(i)] === 'Joint_Head')
          low = Math.min(low, body.getVertexPosition(i, new Vector3()).y)
      }
      assert.ok(low >= 0 && low < 0.02, low)
    }
  }
})

test('in-place pony loops stay near the ground and close cleanly', () => {
  for (const pose of ['look', 'walk', 'trot', 'graze', 'rest']) {
    const { root } = pony({ pose, detail: 'light' })
    const mixer = new AnimationMixer(root)
    const [clip] = root.animations
    mixer.clipAction(clip).play()
    for (const track of clip.tracks)
      for (let j = 0; j < track.getValueSize(); j++)
        assert.ok(Math.abs(track.values[j] - track.values.at(j - track.getValueSize())) < 1e-6)
    for (let i = 0; i < 24; i++) {
      mixer.setTime((clip.duration * i) / 24)
      root.updateMatrixWorld(true)
      const y = new Box3().setFromObject(root, true).min.y
      assert.ok(y >= -0.003 && y < 0.04, pose + ' ' + y)
    }
  }
})

test('the exported winter rug follows the body and the walk drives the knees', async () => {
  const bytes = readFileSync(new URL('../examples/pony.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().register(pixelRows).parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  const rug = scene.getObjectByName('WinterBlanket')
  assert.equal(scene.getObjectByName('PonyMesh').parent.userData.stride, 0.84)
  assert.equal(rug.skeleton.bones.length, 34)
  const before = posed(rug)
  const knee = scene.getObjectByName('Joint_Knee_Front_L')
  const q = knee.quaternion.clone()
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  mixer.update(0.3)
  assert.ok(knee.quaternion.angleTo(q) > 0.3)
  // From the file alone, the hem swings while the cloth over the back lies still.
  scene.updateMatrixWorld(true)
  const after = posed(rug),
    moved = (i) => Math.hypot(...[0, 1, 2].map((k) => after[3 * i + k] - before[3 * i + k]))
  let most = 0
  for (let j = 10; j < 40; j++) {
    assert.ok(moved(49 * j + 24) < 0.002)
    most = Math.max(most, moved(49 * j), moved(49 * j + 48))
  }
  assert.ok(most > 0.01 && most < 0.12, most)
})

test('each build has one closed hide with no exposed boundary at shoulders or hips', () => {
  for (const build of ['gotland', 'shetland', 'riding', 'foal'])
    for (const detail of ['full', 'light']) {
      const { root, body, skeleton } = pony({ build, detail, season: 'winter', pose: 'graze' })
      const {
        index,
        attributes: { position, skinWeight, normal },
      } = body.geometry
      assert.equal(root.getObjectByName('PonyDetails').skeleton, skeleton)
      const meshes = root.children.filter((child) => child.isMesh)
      assert.equal(meshes.length, 2)
      const triangles = meshes.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0)
      assert.ok(triangles <= (detail === 'light' ? 4800 : 19000))
      const edges = new Map()
      for (let i = 0; i < index.count; i++) {
        const a = index.getX(i),
          b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
        const key = Math.min(a, b) * position.count + Math.max(a, b)
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
      assert.ok([...edges.values()].every((n) => n === 2))
      for (let i = 0; i < position.count; i++) {
        assert.ok(
          Math.abs(skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i) - 1) < 1e-6,
        )
        assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
      }
      assert.ok(new Box3().setFromObject(root, true).min.y >= -0.003)
    }
})

test('a Shetland has short legs and a deep barrel, a foal the other way round', () => {
  // The height of the belly behind the elbow, as a share of the height at the withers.
  const clear = (build) => {
    const { body } = pony({ build }), { position } = body.geometry.attributes, at = new Vector3()
    let belly = Infinity, withers = 0
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i)
      if (Math.abs(at.x) < 0.05 && Math.abs(at.z - 0.1) < 0.06) belly = Math.min(belly, at.y)
      if (Math.abs(at.x) < 0.05 && Math.abs(at.z - 0.3) < 0.06) withers = Math.max(withers, at.y)
    }
    const tall = withers * pony({ build }).root.scale.y, meant = { shetland: 1.02, gotland: 1.32, foal: 0.96 }[build]
    assert.ok(Math.abs(tall - meant) < 0.03, `${build} stands ${tall} m at the withers`)
    return belly / withers
  }
  const [shetland, gotland, foal] = ['shetland', 'gotland', 'foal'].map(clear)
  assert.ok(shetland < 0.45 && shetland > 0.39, `Shetland ${shetland}`)
  assert.ok(gotland > 0.5 && gotland < 0.56, `Gotland ${gotland}`)
  assert.ok(foal > 0.58 && foal < 0.68, `foal ${foal}`)
})

test('the mane covers the side of the neck and the tail is one bundle, without gaps', () => {
  for (const detail of ['full', 'light'])
    for (const build of ['gotland', 'shetland', 'riding']) {
      const { root } = pony({ build, detail }), { geometry } = root.getObjectByName('PonyDetails')
      const { position, skinIndex } = geometry.attributes, names = root.getObjectByName('PonyMesh').skeleton.bones.map((b) => b.name)
      // What of a side view, in cells of 1.5 cm, lies behind hair.
      const cell = 0.015, seen = new Set(), tail = new Set()
      const a = new Vector3(), b = new Vector3(), c = new Vector3(), p = new Vector3()
      for (let i = 0; i < geometry.index.count; i += 3) {
        const ids = [0, 1, 2].map((k) => geometry.index.getX(i + k)), joint = names[skinIndex.getX(ids[0])]
        ;[a, b, c].forEach((v, k) => v.fromBufferAttribute(position, ids[k]))
        const out = joint.startsWith('Joint_Tail') ? tail : ['Joint_Neck', 'Joint_Body'].includes(joint) && a.x > 0.02 ? seen : null
        if (out) for (let u = 0; u <= 12; u++) for (let v = 0; v <= 12 - u; v++) {
          p.copy(a).multiplyScalar(1 - (u + v) / 12).addScaledVector(b, u / 12).addScaledVector(c, v / 12)
          out.add(`${Math.round(p.y / cell)},${Math.round(p.z / cell)}`)
        }
      }
      // From the first to the last hair of every row or column nothing shows through.
      const holes = (cells, axis) => {
        const lines = new Map()
        for (const key of cells) { const at = key.split(',').map(Number); lines.set(at[axis], [...(lines.get(at[axis]) ?? []), at[1 - axis]]) }
        let gaps = 0, all = 0
        for (const line of lines.values()) { const own = new Set(line), low = Math.min(...line), high = Math.max(...line); all += high - low + 1; gaps += high - low + 1 - own.size }
        return gaps / all
      }
      assert.ok(holes(seen, 1) < 0.08, `${detail} ${build} mane ${holes(seen, 1)}`)
      assert.ok(holes(tail, 0) < 0.08, `${detail} ${build} tail ${holes(tail, 0)}`)
      // How much of the side of the neck lies under it, in square metres at the size of the sculpt.
      const area = seen.size * cell * cell
      assert.ok(area > { gotland: 0.16, shetland: 0.2, riding: 0.145 }[build] * (detail === 'light' ? 0.86 : 1), `${detail} ${build} mane covers ${area}`)
    }
})

test('hoof contact follows host travel at keys and between keys', () => {
  for (const build of ['gotland', 'shetland', 'riding', 'foal'])
    for (const pose of ['walk', 'trot']) {
      const { root, stride } = pony({ build, pose, detail: 'light' })
      const [clip] = root.animations,
        mixer = new AnimationMixer(root),
        first = new Map()
      mixer.clipAction(clip).play()
      const trot = pose === 'trot'
      for (let i = 0; i < 96; i++) {
        mixer.setTime((clip.duration * i) / 96)
        root.updateMatrixWorld(true)
        for (const [n, label] of ['Front_L', 'Back_R', 'Front_R', 'Back_L'].entries()) {
          const foot = root.getObjectByName('Joint_Hoof_' + label)
          const phase = (i / 96 + (trot ? 0.75 + Math.floor(n / 2) / 2 : 0.8125 + n / 4)) % 1
          if (phase > (trot ? 0.5 : 0.625)) continue
          const world = foot.localToWorld(new Vector3(0, -foot.userData.rest.y, 0))
          const forward = world.z + phase * stride
          if (!first.has(label)) first.set(label, forward)
          assert.ok(Math.abs(forward - first.get(label)) < 0.0002)
          assert.ok(Math.abs(world.y) < 0.0006)
        }
      }
    }
})

test('the rug clears the hide in every clip, build, season and detail', () => {
  for (const build of ['gotland', 'shetland', 'riding', 'foal'])
    for (const season of ['summer', 'winter'])
      for (const pose of ['look', 'walk', 'trot', 'graze', 'rest'])
        for (const detail of ['light', 'full']) {
          // Full takes its turn with each build and season.
          if (detail === 'full' && (season === 'summer') === (build === 'foal' || build === 'riding')) continue
          const { root, body } = pony({ build, season, pose, detail, blanket: 'wine' }),
            [clip] = root.animations,
            mixer = new AnimationMixer(root)
          const rug = root.getObjectByName('WinterBlanket')
          mixer.clipAction(clip).play()
          for (const u of detail === 'full' ? [0.15, 0.65] : [0, 0.2, 0.4, 0.6, 0.8]) {
            mixer.setTime(clip.duration * u)
            root.updateMatrixWorld(true)
            const out = through(body, rug)
            assert.ok(out < 0.002, [build, season, pose, detail, u, out].join(' '))
          }
        }
})

test('wind lifts the hem, then it settles, and reduced motion keeps it still', () => {
  for (const detail of ['full', 'light']) {
    const { root } = pony({ detail, blanket: 'blue' }),
      rug = root.getObjectByName('WinterBlanket'),
      rest = rug.geometry
    root.updateMatrixWorld(true)
    const before = posed(rug),
      gap = (to) => {
        let most = 0
        for (let i = 0; i < before.length; i++) most = Math.max(most, Math.abs(to[i] - before[i]))
        return most
      }
    assert.equal(clothMotion(root, { reducedMotion: true }), null)
    const cloth = clothMotion(root)
    for (let i = 0; i < 20; i++) cloth.update(1 / 60, new Vector3(0.02, 0, 0))
    const blown = gap(posed(rug))
    assert.ok(blown > 0.01 && blown < 0.06, blown)
    assert.ok(through(root.getObjectByName('PonyMesh'), rug) < 0.003)
    for (let i = 0; i < 600; i++) cloth.update(1 / 60)
    assert.ok(gap(posed(rug)) < 0.001)
    assert.ok(cloth.sleeping)
    cloth.reset()
    assert.equal(rug.geometry, rest)
  }
})

test('the saved fall of the cloth is what its tool makes', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../tools/pony-blanket.js', import.meta.url)), '--check'])
})

test('a pony without a rug has neither its joints nor its draw', () => {
  const bare = pony(),
    dressed = pony({ blanket: 'blue' })
  assert.equal(bare.skeleton.bones.length, 22)
  assert.equal(bare.root.getObjectByName('WinterBlanket'), undefined)
  assert.ok(!bare.root.animations[0].tracks.some((t) => t.name.includes('Blanket')))
  assert.deepEqual(
    dressed.skeleton.bones.slice(0, 22).map((b) => b.name),
    bare.skeleton.bones.map((b) => b.name),
  )
})
