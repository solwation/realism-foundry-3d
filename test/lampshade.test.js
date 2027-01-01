import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { lampshade } from '../src/lampshade.js'

const near = (x, y, by = 1e-4) => assert.ok(Math.abs(x - y) < by, [x, y].join(' vs '))
const area = g => {
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()], { index, attributes: { position } } = g
  let sum = 0
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i)); b.fromBufferAttribute(position, index.getX(i + 1)).sub(a); c.fromBufferAttribute(position, index.getX(i + 2)).sub(a)
    sum += b.cross(c).length() / 2
  }
  return sum
}

test('the shade has the size asked for and hangs the drop below the ceiling', () => {
  for (const options of [{}, { detail: 'low' }, { taper: .6 }, { taper: 1, detail: 'low' }, { diameter: .8, height: .6, drop: 1.2 }, { diameter: .25, height: .2, drop: .1, detail: 'low' }]) {
    const { root, light } = lampshade(options), { diameter = .44, height = .33, drop = .5, taper = .9 } = options
    root.updateWorldMatrix(true, true)
    const shade = new Box3().setFromObject(root.getObjectByName('Cloth'), true), all = new Box3().setFromObject(root, true)
    near(shade.max.x - shade.min.x, diameter, 1e-6); near(shade.max.y, -drop); near(shade.min.y, -drop - height); near(all.max.y, 0)
    const { position } = root.getObjectByName('Cloth').geometry.attributes
    const top = Math.max(...Array.from({ length: position.count }, (_, i) => position.getY(i) > -1e-6 ? Math.hypot(position.getX(i), position.getZ(i)) : 0))
    near(top, diameter / 2 * taper, 1e-3)
    assert.ok(light.position[1] < shade.max.y && light.position[1] > shade.min.y)
  }
})

test('the pattern is cut right through, with no gaps between the repeats', () => {
  for (const options of [{}, { diameter: .6, height: .36 }]) {
    const { root } = lampshade({ ...options, taper: 1 }), { diameter = .44, height = .33 } = options
    const left = area(root.getObjectByName('Cloth').geometry) / (Math.PI * diameter * height)
    assert.ok(left > .8 && left < .95, left)
    // Along the seams between the repeats the cloth is whole.
    root.updateWorldMatrix(true, true)
    const cloth = root.getObjectByName('Cloth'), around = 2 * Math.round(Math.PI * diameter / 2 / .055)
    for (let i = 0; i < around; i++) for (let j = 1; j < 24; j++) {
      const a = 2 * Math.PI * (i + .004) / around, way = new Vector3(Math.sin(a), 0, Math.cos(a))
      const ray = new Raycaster(way.clone().setY(-.5 - height * j / 24).add(way), way.clone().negate(), 0, 2)
      assert.ok(ray.intersectObject(cloth).length, 'hole at ' + i + ', ' + j)
    }
  }
})

test('low detail has a soft picture of the pattern in both surfaces instead', () => {
  const { root } = lampshade({ detail: 'low' }), full = lampshade().root
  const count = root => { let n = 0; root.traverse(m => { if (m.isMesh) n += (m.geometry.index ?? m.geometry.attributes.position).count / 3 }); return n }
  assert.ok(count(root) < 2600 && count(full) < 26000, [count(root), count(full)].join())
  for (const name of ['Cloth', 'Lining']) {
    const { map, emissiveMap } = root.getObjectByName(name).material
    assert.ok(map.generateMipmaps && emissiveMap.generateMipmaps)
    // Five rows are dark cuts in a light surface, and the hems are whole.
    const { data, width, height } = map.image, dark = y => data.subarray(4 * y * width, 4 * (y + 1) * width).some((n, i) => i % 4 === 0 && n < 120)
    const rows = Array.from({ length: height }, (_, y) => dark(y))
    assert.equal(rows.filter((on, y) => on && !rows[y - 1]).length, 5)
    assert.ok(!rows[0] && !rows.at(-1))
  }
  assert.equal(lampshade({ detail: 'low', glow: 0 }).root.getObjectByName('Cloth').material.emissiveIntensity, 0)
})

test('the lining faces the bulb and the cloth faces out', () => {
  const { root } = lampshade({ detail: 'low' }), p = new Vector3(), n = new Vector3()
  for (const [name, sign] of [['Cloth', 1], ['Lining', -1]]) {
    const { index, attributes: { position, normal } } = root.getObjectByName(name).geometry, corner = [0, 1, 2].map(() => new Vector3())
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
    for (let i = 0; i < index.count; i += 3) {
      corner.forEach((c, k) => c.fromBufferAttribute(position, index.getX(i + k)))
      n.subVectors(corner[1], corner[0]).cross(p.subVectors(corner[2], corner[0]))
      if (n.length() > 1e-9) assert.ok(sign * (n.x * corner[0].x + n.z * corner[0].z) > 0, name)
    }
  }
})

test('wrong options are refused', () => {
  for (const bad of [{ diameter: .1 }, { height: 1 }, { taper: .5 }, { taper: 1.1 }, { drop: 0 }, { glow: 2 }, { glow: NaN }, { colour: 'red' }, { lining: 'gold' }, { cord: 'blue' }, { detail: 'mid' }])
    assert.throws(() => lampshade(bad), RangeError)
})
