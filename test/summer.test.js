import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, DataTexture, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { summer } from '../src/summer.js'
import catalog from '../catalog.json' with { type: 'json' }

const box = root => new Box3().setFromObject(root, true)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

function cost(root) {
  let total = 0
  root.traverse(mesh => {
    if (!mesh.isMesh) return
    const { attributes, index } = mesh.geometry
    assert.ok(mesh.material.isMeshStandardMaterial)
    for (const attr of Object.values(attributes)) assert.ok(attr.array.every(Number.isFinite))
    assert.ok(attributes.color.array.every(c => c >= 0 && c <= 1))
    const n = new Vector3()
    for (let i = 0; i < attributes.normal.count; i++) near(n.fromBufferAttribute(attributes.normal, i).length(), 1)
    total += (index ?? attributes.position).count / 3
  })
  return total
}

for (const piece of catalog.recipes.summer.parameters.piece.enum) {
  test(piece + ' rests at zero, scales uniformly and uses fewer triangles on phones', () => {
    const { root } = summer({ piece })
    const bounds = box(root)
    near(bounds.min.y, 0)
    const scaled = box(summer({ piece, size: 2 }).root)
    near(scaled.min.y, 0)
    near(bounds.max.y * 2, scaled.max.y)
    const phone = summer({ piece, detail: 'low' }).root
    near(box(phone).min.y, 0)
    const low = cost(phone)
    assert.ok(low > 0 && low < cost(root))
  })
}

test('the 42 mm egg keeps its painted bands and the flag hoist carries a full texture', () => {
  const { root } = summer({ piece: 'egg' })
  near(box(root).max.y, .042)
  const { color } = root.children[0].geometry.attributes
  assert.ok(color.getY(0) < .5 && color.array.some(c => c > .9))
  const texture = new DataTexture()
  const flag = summer({ piece: 'flag', texture }).root.getObjectByName('Flag-1')
  assert.equal(flag.material.map, texture)
  assert.equal(flag.material.vertexColors, false)
  const { position, uv } = flag.geometry.attributes
  near(flag.position.y, .5 - 3 * .0035)
  near(position.getX(0), 0)
  near(position.getY(0), 0)
  for (let i = 0; i < uv.count; i++) near(uv.getX(i), position.getX(i) / .23)
  assert.equal(Math.max(...uv.array), 1)
  assert.equal(Math.min(...uv.array), 0)
})

test('custom strings keep the supplied 3D endpoints in metres at either scale', () => {
  const points = [[-1, 1, .2], [0, .8, .4], [.5, 1.2, .5]]
  for (const piece of ['garland', 'flags']) for (const size of [.5, 2]) {
    const { root } = summer({ piece, points, size })
    const mesh = root.children.find(m => m.material?.name === 'Leaves and paper')
    const p = mesh.geometry.attributes.position
    for (const end of [points[0], points.at(-1)]) {
      let nearest = Infinity
      for (let i = 0; i < p.count; i++) {
        const world = mesh.localToWorld(new Vector3().fromBufferAttribute(p, i))
        nearest = Math.min(nearest, world.distanceTo(new Vector3(...end)))
      }
      near(nearest, size * (piece === 'flags' ? .0012 : .028 * .68))
    }
  }
})

test('the saved maypole keeps both suspension pivots and the seeded flowers', async () => {
  const file = readFileSync(new URL('../examples/maypole.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, '')
  const { root } = summer()
  assert.equal(cost(scene), cost(root))
  for (const name of ['Left-ring', 'Right-ring']) {
    const ring = scene.getObjectByName(name)
    near(ring.position.y, .345 * .65)
    const a = root.getObjectByName(name).children[0].geometry.attributes.position
    const b = ring.children[0].geometry.attributes.position
    // Three.js revisions differ slightly in the last bits of transformed vertices.
    assert.equal(a.array.length, b.array.length)
    a.array.forEach((value, i) => near(value, b.array[i]))
  }
  assert.notDeepEqual(summer({ seed: 42 }).root.children[0].children[0].geometry.attributes.position.array,
    root.children[0].children[0].geometry.attributes.position.array)
})

test('invalid summer choices and unsafe point lists are rejected', () => {
  for (const bad of [{ piece: 'tree' }, { size: 0 }, { seed: .1 }, { sag: .26 }, { detail: 'tiny' },
    { colour: 'missing' }, { texture: {} }, { points: [] }]) assert.throws(() => summer(bad), RangeError)
  for (const points of [[], [[0, 0, 0], [0, 0, 0]], [[0, NaN, 0], [0, 1, 0]], [[0, 0, 0], [15, 0, 0]]]) {
    assert.throws(() => summer({ piece: 'flags', points }), RangeError)
  }
})

test('the birch stems pass through the neck of the vase', () => {
  for (const detail of ['high', 'low']) {
    const { root } = summer({ piece: 'twigs', detail })
    const { attributes, index } = root.children.find(m => m.material.name === 'Leaves and paper').geometry
    const a = new Vector3(), b = new Vector3()
    let crossings = 0
    for (let i = 0; i < index.count; i++) {
      a.fromBufferAttribute(attributes.position, index.getX(i))
      b.fromBufferAttribute(attributes.position, index.getX(i % 3 === 2 ? i - 2 : i + 1))
      if (a.y >= .132 || b.y < .132) continue
      a.lerp(b, (.132 - a.y) / (b.y - a.y))
      assert.ok(Math.hypot(a.x, a.z) < .028)
      crossings++
    }
    assert.ok(crossings > 0)
  }
})
