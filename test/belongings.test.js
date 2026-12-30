import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Texture, Vector3 } from 'three'
import { belongings } from '../src/belongings.js'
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
