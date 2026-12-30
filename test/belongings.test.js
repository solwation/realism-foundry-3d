import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Texture, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { belongings } from '../src/belongings.js'
import { clothMotion } from '../src/cloth.js'
import { installCanvas } from '../tools/node-canvas.js'
import catalog from '../catalog.json' with { type: 'json' }

function measure(options) {
  const { root, pivot } = belongings(options)
  assert.equal(root.getObjectByName('Grip'), pivot)
  const bounds = new Box3().setFromObject(root, true)
  const centre = bounds.getCenter(new Vector3())
  assert.ok(Math.hypot(centre.x, bounds.min.y, centre.z) < 1e-6)
  let count = 0
  root.traverse(part => {
    if (!part.isMesh) return
    const { normal } = part.geometry.attributes
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
    }
    count += normal.count
  })
  return { size: bounds.getSize(new Vector3()), count, grip: pivot.position }
}

for (const item of catalog.recipes.belongings.parameters.item.enum) {
  test(item + ' rests at the origin and uses fewer vertices on mobile', () => {
    const { size, count } = measure({ item })
    assert.ok(count > measure({ item, detail:'low' }).count)
    assert.ok(size.multiplyScalar(.75).distanceTo(measure({ item, size:.75 }).size) < 1e-6)
  })
}

test('attachments stay above the hanging folds and the table supports the bowl', () => {
  for (const item of ['scarf','coat','umbrella']) {
    const { size, grip } = measure({ item })
    assert.ok(grip.y > size.y * .94)
    assert.ok(measure({ item, hanging:'no' }).size.y < size.y / 2)
  }
  assert.ok(Math.abs(measure({item:'handbag'}).grip.y - .244) < 1e-6)
  assert.ok(measure({ item:'bowl' }).size.distanceTo(new Vector3(.12,.0425,.12)) < 1e-6)
})

test('the phone can show a supplied portrait texture without changing it', () => {
  const screen = new Texture()
  const { root } = belongings({ item:'phone', face:'up', lenses:3 }, { screen })
  const panel = root.getObjectByName('Screen')
  assert.equal(panel.material.emissiveMap, screen)
  assert.ok(new Vector3().fromBufferAttribute(panel.geometry.attributes.normal, 0).transformDirection(panel.matrixWorld).y > .99)
  const { uv } = panel.geometry.attributes
  assert.ok(uv.array.every(v => v >= -1e-6 && v <= 1.000001))
  assert.throws(() => belongings({ size: 2 }), RangeError)
})

test('full detail retains the original prop envelopes in millimetres', () => {
  for (const [item, dimensions] of Object.entries({
    handbag: [280, 253.330, 105.511], umbrella: [89.643, 709.069, 52.756],
    phone: [150, 10.6, 72], napkin: [125.605, 12.599, 125.605], menu: [112, 152, 34]
  })) {
    assert.ok(measure({ item }).size.multiplyScalar(1000).distanceTo(new Vector3(...dimensions)) < .001, item)
  }
})

test('hardware and grain stay on their own patches and low detail skips the maps', () => {
  const finishes = (item, detail) => {
    const mesh = belongings({ item, detail }).root.getObjectByName(item)
    return Object.fromEntries([].concat(mesh.material).map(m => [m.name, m]))
  }
  for (const [item, name] of [['handbag', 'hide'], ['napkin', 'weave'], ['menu', 'grain']]) {
    const surface = finishes(item)[name]
    assert.ok(surface.map && surface.roughnessMap)
    assert.ok(Object.values(finishes(item, 'low')).every(m => !m.map))
  }
  assert.ok(finishes('handbag').brass.metalness > .8)
  assert.ok(finishes('phone').lens.roughness < .1)
  assert.ok(finishes('phone').alloy.metalness > .8)
})

const garments = ['coat', 'scarf'], details = ['high', 'low']
const meshesOf = root => root.getObjectByName('Grip').children

test('the coat and scarf keep their size and their attachment', () => {
  // The bounds of the earlier models in metres, down the cloth, through it and across.
  for (const [item, bounds] of [['coat', [.456, .1236, .3448]], ['scarf', [.355, .0503, .1734]]]) {
    for (const detail of details) for (const hanging of ['yes', 'no']) {
      const { size, grip } = measure({ item, detail, hanging })
      const [x, y, z] = hanging === 'yes' ? [size.y, size.x, size.z] : size.toArray()
      for (const [i, value] of [x, y, z].entries()) assert.ok(Math.abs(value - bounds[i]) < .01, [item, detail, hanging, value, bounds[i]].join())
      // The hook is at the top of the cloth, or 50 mm above the seat.
      if (hanging === 'yes') assert.ok(Math.abs(grip.y - size.y) < .015)
      else assert.ok(Math.abs(grip.y - .05) < .002 && size.x / 2 + grip.x < .015)
    }
  }
})

test('low detail suits a full coat rack', () => {
  const cost = options => {
    const parts = meshesOf(belongings(options).root)
    return [parts.length, parts.reduce((sum, m) => sum + m.geometry.index.count / 3, 0), parts.some(m => m.material.normalMap)]
  }
  for (const item of garments) for (const hanging of ['yes', 'no']) {
    const [draws, triangles, woven] = cost({ item, hanging }), low = cost({ item, hanging, detail: 'low' })
    assert.ok(woven && draws <= 2 && triangles < 8500)
    assert.ok(!low[2] && low[0] === 1 && low[1] < triangles / 5, low.join())
  }
})

test('the coat has no gaps between its panels, also while it swings', () => {
  const ray = new Raycaster()
  for (const detail of details) {
    const { root, pivot } = belongings({ item: 'coat', detail }), cloth = clothMotion(root)
    const see = () => {
      root.updateMatrixWorld(true)
      for (let y = -.075; y > -.44; y -= .0146) for (let across = -.1; across <= .1; across += .0083) {
        ray.set(new Vector3(1, pivot.position.y + y, pivot.position.z + root.position.z - across), new Vector3(-1, 0, 0))
        assert.ok(ray.intersectObject(root).length, [detail, y, across].join())
      }
    }
    see()
    for (let i = 0; i < 3; i++) {
      root.position.x -= .04
      cloth.update(1/60)
    }
    see()
  }
})

test('the scarf is a closed knit with separate threads', () => {
  for (const hanging of ['yes', 'no']) {
    const { index } = meshesOf(belongings({ item: 'scarf', hanging }).root)[0].geometry
    const parent = [], find = i => parent[i] === i ? i : parent[i] = find(parent[i]), edges = new Map()
    for (const i of index.array) parent[i] = i
    for (let t = 0; t < index.count; t += 3) for (let k = 0; k < 3; k++) {
      const a = index.getX(t + k), b = index.getX(t + (k + 1) % 3), key = Math.min(a, b) + ',' + Math.max(a, b)
      edges.set(key, (edges.get(key) ?? 0) + 1)
      parent[find(a)] = find(b)
    }
    const sizes = new Map()
    for (const i of parent.keys()) if (parent[i] !== undefined) sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1)
    const [[knit], ...threads] = [...sizes].sort((a, b) => b[1] - a[1])
    assert.equal(threads.length, 2 * 13 * 4)
    for (const [key, count] of edges) if (find(+key.split(',')[0]) === knit) assert.equal(count, 2)
  }
})

test('hanging cloth swings from its hook and comes back, live and exported', async () => {
  installCanvas()
  const point = new Vector3(), start = new Vector3()
  for (const item of garments) for (const detail of details) for (const size of [.65, 1]) {
    const live = belongings({ item, detail, size }).root
    const bytes = await new GLTFExporter().parseAsync(live, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    for (const root of [live, scene]) {
      const cloth = clothMotion(root), parts = meshesOf(root), rest = parts.map(m => m.geometry)
      const furthest = () => {
        let hem = 0
        for (const [k, { geometry }] of parts.entries()) {
          const { position, normal, _cloth: map } = geometry.attributes, from = rest[k].attributes.position
          for (let i = 0; i < position.count; i++) {
            const moved = point.fromBufferAttribute(position, i).distanceTo(start.fromBufferAttribute(from, i))
            // X runs down the cloth from the hook.
            if (start.x < .025) assert.equal(moved, 0)
            else if (map.getY(i) > 200) hem = Math.max(hem, moved)
          }
          assert.ok(normal.array.every(Number.isFinite))
        }
        return hem
      }
      for (let i = 0; i < 4; i++) {
        root.position.z += .04
        cloth.update(1/60)
      }
      assert.ok(furthest() > .02, item + ' ' + furthest())
      for (let i = 0; i < 240; i++) cloth.update(1/60)
      assert.ok(cloth.sleeping && furthest() < 1e-4, item + ' settles at ' + furthest())
      cloth.reset()
      assert.deepEqual(parts.map(m => m.geometry), rest)
    }
  }
  // Folded on a seat it lies still.
  for (const item of garments) assert.equal(clothMotion(belongings({ item, hanging: 'no' }).root), null)
})
