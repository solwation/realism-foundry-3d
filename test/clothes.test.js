import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { rims } from '../src/clothes.js'
import { child, human } from '../src/people.js'

const part = (root, name) => root.getObjectByName(name)
const bounds = mesh => new Box3().setFromObject(mesh, true)

test('shirt cuts keep the same dressed body and fit the neck and forearms', () => {
  const layouts = {}
  for (const shape of [{ figure: 0, age: 90, height: 1.45, weight: 1, muscle: -1, stand: 'step' },
    { figure: 1, height: 2.1, weight: -1, muscle: 1, stand: 'ramp' }, { figure: .5 }]) {
    const original = human(shape).root
    assert.ok(!part(original, 'Tailoring') && !part(original, 'Sleeves'))
    assert.equal(part(original, 'Shirt').material.map, null)
    for (const top of ['polo', 'button-up']) {
      const root = human({ ...shape, top, pattern: 'checks' }).root
      for (const name of ['Skin', 'Eyes', 'Shirt', 'Trousers', 'Shoes', 'Soles']) {
        const a = part(original, name).geometry, b = part(root, name).geometry
        if (top === 'button-up' && name === 'Skin') {
          layouts.skin ??= b.index.array
          assert.deepEqual(b.index.array, layouts.skin)
          assert.ok(b.index.count < a.index.count)
        } else assert.deepEqual(b.index.array, a.index.array)
        assert.deepEqual(b.attributes.position.array, a.attributes.position.array)
      }
      const shirt = part(root, 'Shirt'), tailoring = part(root, 'Tailoring'), sleeves = part(root, 'Sleeves')
      assert.ok(bounds(tailoring).max.y > bounds(shirt).max.y)
      assert.ok(bounds(tailoring).max.y < bounds(part(root, 'Eyes')).min.y)
      assert.equal(!!sleeves, top === 'button-up')
      for (const mesh of sleeves ? [tailoring, sleeves] : [tailoring]) {
        const { index, attributes: { position, normal, color } } = mesh.geometry
        const key = top + mesh.name
        layouts[key] ??= index.array
        assert.deepEqual(index.array, layouts[key])
        assert.ok(position.array.every(Number.isFinite))
        assert.ok(color.array.every(c => c >= 0 && c <= 1))
        for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
      }
      if (!sleeves) continue
      assert.equal(sleeves.material.map, shirt.material.map)
      // Between the shoulder seam and cuff, a ray from either side of
      // the arm must reach the same sleeve before crossing the body.
      const { min, max } = bounds(sleeves), ray = new Raycaster()
      const skin = part(root, 'Skin').geometry.attributes.position
      let inside = 0
      for (let i = 0; i < skin.count; i++) {
        const p = new Vector3().fromBufferAttribute(skin, i)
        if (p.y > max.y - .25*(max.y-min.y) || p.y < min.y+.005) continue
        for (const direction of [-1, 1]) {
          ray.set(p, new Vector3(direction, 0, 0))
          ray.far = .2
          assert.ok(ray.intersectObject(sleeves, false).length, 'arm through sleeve')
        }
        inside++
      }
      assert.ok(inside > 100)
    }
  }
})

test('a fitted shoulder covers the upper arm and the waist has a fold at both detail levels', () => {
  for (const detail of ['high', 'low']) {
    const { root } = human({ detail }), shirt = part(root, 'Shirt'), skin = part(root, 'Skin').geometry
    const { position, normal } = skin.attributes, ray = new Raycaster()
    // Start just inside the skin to catch a sleeve that has gone through it.
    let samples = 0
    for (const i of new Set(skin.index.array)) {
      const p = new Vector3().fromBufferAttribute(position, i)
      if (Math.abs(p.x) < .12 || p.y < 1.225 || p.y > 1.47) continue
      const n = new Vector3().fromBufferAttribute(normal, i)
      ray.set(p.addScaledVector(n, -.025), n)
      ray.far = .1
      const hit = ray.intersectObject(shirt, false).find(h => h.face.normal.dot(n) > .1)
      if (!hit) continue
      assert.ok(hit.distance > .025, detail + ' shoulder at vertex ' + i)
      samples++
    }
    assert.ok(samples > 100)
    // The front turns both up and down across the bunch just above the hem.
    const { position: cut, normal: out } = shirt.geometry.attributes, slopes = []
    for (let i = 0; i < cut.count; i++) {
      if (cut.getY(i) > .99 && cut.getY(i) < 1.11 && Math.abs(cut.getX(i)) > .035 && out.getZ(i) > .6) slopes.push(out.getY(i))
    }
    assert.ok(Math.max(...slopes) - Math.min(...slopes) > .24, detail + ' waist')
  }
})

test('fabric colours and repeats travel with a shirt in glTF attributes', () => {
  const shirt = options => part(human(options).root, 'Shirt')
  const textures = new Set()
  for (const pattern of ['checks', 'stripes', 'marl']) {
    const mesh = shirt({ pattern, shirt: 'white' })
    const { uv, position } = mesh.geometry.attributes
    assert.equal(uv.count, position.count)
    assert.ok(uv.array.every(Number.isFinite))
    const { data } = mesh.material.map.image
    assert.ok(new Set(data).size > 2)
    assert.deepEqual(data, shirt({ pattern, shirt: 'white' }).material.map.image.data)
    assert.notDeepEqual(data, shirt({ pattern, shirt: 'navy' }).material.map.image.data)
    textures.add(data.join())
  }
  assert.equal(textures.size, 3)
  for (const invalid of [{ top: 'none' }, { shirt: ['none'] }, { top: ['polo'] }, { pattern: 'toString' }]) assert.throws(() => human(invalid), RangeError)
})

test('a two-tone top has both sleeves in the second colour and the body in the first', () => {
  const people = [[human, {}, 't-shirt'], [human, { figure: 0, weight: 1, age: 80 }, 'long-sleeve'], [human, { weight: -1 }, 'polo'], [human, { stand: 'seat' }, 'button-up'], [human, { figure: 0, bottom: 'skirt' }, 'roll-neck'], [child, { age: 4 }, 'hoodie'], [child, { age: 12 }, 't-shirt']]
  for (const [make, body, top] of people) for (const detail of ['high', 'low']) {
    const options = { ...body, top, detail, hair: 'none', shirt: 'red' }, what = JSON.stringify(options)
    const plain = part(make(options).root, 'Shirt').geometry, { root } = make({ ...options, pattern: 'two-tone' }), shirt = part(root, 'Shirt'), { position, uv } = shirt.geometry.attributes
    assert.deepEqual(position.array, plain.attributes.position.array, what)
    const edges = new Map(), index = shirt.geometry.index.array, { min, max } = bounds(shirt), tall = max.y - min.y
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = index[i + k], b = index[i + (k + 1)%3], key = Math.min(a, b) + ' ' + Math.max(a, b)
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
    const rims = [...edges].filter(([, n]) => n === 1).flatMap(([key]) => key.split(' ').map(Number)), counts = { left: 0, right: 0, body: 0 }
    for (const i of rims) {
      const x = position.getX(i), y = position.getY(i), sleeve = Math.abs(x) > .25*(max.x - min.x) && y > min.y + .4*tall
      // The edge of a seated or tucked hem is part of the body, like the neck.
      assert.equal(uv.getX(i) > .5, sleeve, `${[x, y]} ${what}`)
      counts[!sleeve ? 'body' : x > 0 ? 'left' : 'right']++
    }
    assert.ok(Math.min(...Object.values(counts)) > 20, JSON.stringify(counts) + what)
    for (let i = 0; i < position.count; i++) if (Math.abs(position.getX(i)) < .2*(max.x - min.x)) assert.ok(uv.getX(i) < .5, `body at ${[position.getX(i), position.getY(i)]} ${what}`)
    const { data, width } = shirt.material.map.image, [body1, sleeve1] = [0, 4*(width - 1)].map(i => [...data.slice(i, i + 3)])
    assert.equal(shirt.material.map.name, 'two-tone')
    assert.ok(Math.hypot(...body1.map((c, k) => c - sleeve1[k])) > 80, 'the two colours differ clearly')
    if (part(root, 'Sleeves')) assert.ok(part(root, 'Sleeves').material.map === shirt.material.map && part(root, 'Sleeves').geometry.attributes.uv.array.every((u, i) => i%2 || u > .9), what)
  }
  const { root } = human({ detail: 'low', meshes: 'merged', skeleton: 'humanoid', pattern: 'two-tone' })
  root.traverse(mesh => mesh.geometry && assert.ok(mesh.geometry.attributes.uv.array.every(Number.isFinite)))
})

test('shirt seams stay joined on a seated figure and follow animated arms', () => {
  for (const options of [{ top: 'polo', hold: 'both' }, { top: 'button-up', stand: 'seat', hold: 'left', figure: 0 }]) {
    const fixed = human(options).root, rig = human({ ...options, skeleton: 'humanoid' }).root
    rig.updateMatrixWorld(true)
    const shirt = part(rig, 'Shirt'), seams = new Map(), joins = []
    const key = (mesh, i) => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).toArray().join()
    const point = (mesh, i) => mesh.getVertexPosition(i, new Vector3())
    for (let i = 0; i < shirt.geometry.attributes.position.count; i++) seams.set(key(shirt, i), i)
    for (const name of options.top === 'polo' ? ['Tailoring'] : ['Tailoring', 'Sleeves']) {
      const mesh = part(rig, name), still = part(fixed, name), { position, skinWeight, skinIndex } = mesh.geometry.attributes
      assert.equal(mesh.skeleton, shirt.skeleton)
      assert.ok(mesh.isSkinnedMesh && !still.isSkinnedMesh)
      for (let i = 0; i < position.count; i++) {
        assert.equal(skinWeight.array.slice(4*i, 4*i+4).reduce((a, b) => a+b), 255)
        assert.ok(skinIndex.getX(i) < 52)
        assert.ok(point(mesh, i).distanceTo(point(still, i)) < 1e-5)
        const j = seams.get(key(mesh, i))
        if (j !== undefined) joins.push([mesh, i, j])
      }
    }
    const cuff = part(rig, 'Sleeves') ?? part(rig, 'Tailoring')
    const before = Array.from({ length: cuff.geometry.attributes.position.count }, (_, i) => point(cuff, i))
    part(rig, 'leftUpperArm').rotateZ(.3)
    part(rig, 'leftLowerArm').rotateX(.2)
    rig.updateMatrixWorld(true)
    assert.ok(before.some((p, i) => p.distanceTo(point(cuff, i)) > .03))
    assert.ok(joins.filter(([mesh]) => mesh === cuff).length >= 24)
    for (const [mesh, i, j] of joins) assert.ok(point(mesh, i).distanceTo(point(shirt, j)) < 1e-6)
  }
})

const layers = { shirt: 'none', trousers: 'none', shoes: 'none' }

test('none removes each outer garment independently and leaves opaque, closed sportswear', () => {
  for (let mask = 0; mask < 8; mask++) {
    const options = { figure: 0, top: 'button-up', pattern: 'checks', hair: 'high-tail' }
    for (const [i, key] of Object.keys(layers).entries()) if (mask & 1 << i) options[key] = 'none'
    const { root } = human(options)
    for (const name of ['Shirt', 'Tailoring', 'Sleeves']) assert.equal(!!part(root, name), !(mask & 1))
    for (const name of ['Arms', 'Midriff', 'Shoulders', 'SportsTop']) assert.equal(!!part(root, name), !!(mask & 1))
    assert.equal(!!part(root, 'Trousers'), !(mask & 2))
    assert.equal(!!part(root, 'Tuck'), (mask & 3) === 1)
    for (const name of ['Legs', 'Briefs']) assert.equal(!!part(root, name), !!(mask & 2))
    for (const name of ['Shoes', 'Soles']) assert.equal(!!part(root, name), !(mask & 4))
    assert.equal(!!part(root, 'Feet'), !!(mask & 4))
    assert.equal(!!part(root, 'Ankles'), (mask & 6) === 2)
    assert.ok(part(root, 'Hair').geometry.attributes.color.array.every(Number.isFinite))
    assert.ok(Math.abs(bounds(root).min.y) < 1e-6)
    assert.ok(Math.abs(bounds(part(root, 'Skin')).max.y - 1.75) < 1e-6)
    for (const mesh of [part(root, 'SportsTop'), part(root, 'Briefs')].filter(Boolean)) {
      assert.equal(mesh.material.transparent, false)
      assert.equal(mesh.material.opacity, 1)
      const edges = new Set(), index = mesh.geometry.index.array
      for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = index[i+k], b = index[i+(k+1)%3]
        if (!edges.delete(b + ',' + a)) edges.add(a + ',' + b)
      }
      assert.equal(edges.size, 0)
    }
  }
})

test('the waist, leg openings and ankle seams stay sewn through a change of pose', () => {
  for (const shape of [
    { figure: 0, skin: 'porcelain', muscle: 1, weight: -1 },
    { figure: .89, skin: 'bronze', muscle: -1, weight: 1, stand: 'seat', shoes: 'black' },
    { figure: .9, skin: 'brown', muscle: 1, weight: 1, stand: 'step' },
    { figure: 1, skin: 'deep', muscle: -1, weight: -1, stand: 'seat' }
  ]) {
    const { root } = human({ ...layers, skeleton: 'humanoid', ...shape })
    const legs = part(root, 'Legs'), feet = part(root, shape.shoes ? 'Ankles' : 'Feet')
    for (const mesh of [legs, feet]) {
      assert.equal(mesh.material.name, 'skin')
      assert.ok(mesh.material.color.equals(part(root, 'Midriff').material.color))
      assert.equal(mesh.material.map, null)
    }
    const rim = mesh => {
      const { index } = mesh.geometry, edges = new Map()
      for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
        const a = index.getX(i+k), b = index.getX(i+(k+1)%3)
        if (!edges.delete(b + ',' + a)) edges.set(a + ',' + b, a)
      }
      return [...edges.values()]
    }
    const { position } = legs.geometry.attributes, midriff = part(root, 'Midriff')
    const edges = rim(legs), waist = rim(midriff).filter(i => midriff.geometry.attributes.position.getY(i) < 1.05)
    const upper = edges.filter(i => position.getY(i) > .5).map(i => position.getY(i))
    assert.ok(upper.length < edges.length && Math.max(...upper) - Math.min(...upper) > .08)
    assert.ok(waist.length > 20)
    part(root, 'leftUpperLeg').rotateX(.21)
    part(root, 'rightFoot').rotateX(-.14)
    root.updateMatrixWorld(true)
    const key = (attribute, i) => new Vector3().fromBufferAttribute(attribute, i).toArray().join()
    const seams = new Map()
    for (const mesh of [part(root, 'Briefs'), feet]) {
      const p = mesh.geometry.attributes.position
      for (let i = 0; i < p.count; i++) seams.set(key(p, i), [mesh, i])
    }
    for (const [skin, points] of [[legs, edges], [midriff, waist]]) for (const i of points) {
      const [mesh, j] = seams.get(key(skin.geometry.attributes.position, i))
      if (mesh === feet) assert.equal(key(skin.geometry.attributes.normal, i), key(mesh.geometry.attributes.normal, j))
      const here = skin.getVertexPosition(i, new Vector3()), there = mesh.getVertexPosition(j, new Vector3())
      assert.ok(here.distanceTo(there) < 1e-6)
    }
  }
})

test('increasing muscle fills out the exposed thighs and calves on the same topology', () => {
  for (const figure of [0, 1]) {
    const [lean, strong] = [-1, 1].map(muscle => part(human({ ...layers, figure, muscle }).root, 'Legs').geometry)
    assert.deepEqual(strong.index.array, lean.index.array)
    const depth = ({ attributes: { position } }, y) => {
      const z = []
      for (let i = 0; i < position.count; i++) {
        if (position.getX(i) > 0 && Math.abs(position.getY(i)-y) < .045) z.push(position.getZ(i))
      }
      return Math.max(...z) - Math.min(...z)
    }
    for (const y of [.68, .38]) assert.ok(depth(strong, y) - depth(lean, y) > .01)
  }
})

test('bare feet meet both treads, the floor and the inclined plane', () => {
  for (const stand of ['flat', 'step', 'ramp']) {
    const { root } = human({ ...layers, stand, height: 2.1, weight: -1 })
    const feet = part(root, 'Feet').geometry.attributes.position
    const end = stand === 'ramp' && bounds(part(root, 'Ground')).max.z
    for (const side of [-1, 1]) {
      let gap = Infinity
      for (let i = 0; i < feet.count; i++) if (side*feet.getX(i) > 0) {
        const ground = end ? (feet.getZ(i) + end)*Math.tan(Math.PI/15) : stand === 'step' && side > 0 ? .18 : 0
        gap = Math.min(gap, feet.getY(i) - ground)
      }
      assert.ok(Math.abs(gap) < .002)
    }
  }
})

test('sportswear and bare feet share the seated pose, skeleton and hand placement', () => {
  const pose = { ...layers, stand: 'seat', hold: 'left', figure: 0, weight: 1, age: 90 }
  const fixed = human(pose).root, rig = human({ ...pose, skeleton: 'humanoid' }).root
  rig.updateMatrixWorld(true)
  assert.ok(part(rig, 'leftGrip') && !part(rig, 'rightGrip'))
  assert.ok(Math.abs(bounds(part(fixed, 'Briefs')).min.y - (.45 - .012)) < .004)
  for (const name of ['SportsTop', 'Shoulders', 'Arms', 'Midriff', 'Briefs', 'Legs', 'Feet', 'Skin']) {
    const mesh = part(rig, name), still = part(fixed, name)
    assert.equal(mesh.skeleton, part(rig, 'Skin').skeleton)
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      const p = mesh.getVertexPosition(i, new Vector3())
      assert.ok(p.distanceTo(still.getVertexPosition(i, new Vector3())) < 1e-5)
    }
  }
})

test('shirt None changes coverage at Figure 90% and restoring a T-shirt leaves no extra layers', () => {
  for (const figure of [0, .5, .89, .9, 1]) {
    const options = { figure, trousers: 'none', skin: figure === 1 ? 'deep' : 'porcelain' }
    const root = human({ ...options, shirt: 'none', top: 'button-up', pattern: 'stripes' }).root
    for (const name of ['Shirt', 'Sleeves', 'Tailoring']) assert.ok(!part(root, name))
    const chest = part(root, 'Chest'), top = part(root, 'SportsTop')
    assert.equal(!!chest, figure >= .9)
    assert.equal(!!top, figure < .9)
    for (const mesh of [top, part(root, 'Briefs')].filter(Boolean)) {
      assert.equal(mesh.material.opacity, 1)
      assert.ok(!mesh.material.transparent)
    }
    assert.ok(part(root, 'Briefs'))
    if (chest) {
      assert.ok(chest.material.color.equals(part(root, 'Midriff').material.color))
      const { color, position } = chest.geometry.attributes
      for (const sign of [-1, 1]) {
        const detail = []
        for (let i = 0; i < color.count; i++) if (sign*position.getX(i) > 0 && color.getX(i) < .66) detail.push(i)
        assert.ok(detail.length >= 4 && detail.length < 20)
        assert.ok(detail.every(i => position.getZ(i) > 0 && color.getX(i) > color.getY(i)))
      }
    }
    const clothed = human({ ...options, shirt: 'teal', top: 't-shirt' }).root
    assert.ok(part(clothed, 'Shirt') && part(clothed, 'Briefs'))
    for (const name of ['SportsTop', 'Shoulders', 'Chest', 'Arms', 'Midriff']) assert.ok(!part(clothed, name))
  }
})

test('the chest joins every exposed edge and keeps the join on a moving rig', () => {
  const shape = { figure: .9, age: 90, weight: 1, muscle: -1, shirt: 'none', stand: 'seat', hold: 'left' }
  const fixed = human(shape).root, rig = human({ ...shape, skeleton: 'humanoid' }).root
  rig.updateMatrixWorld(true)
  const chest = part(rig, 'Chest'), still = part(fixed, 'Chest')
  const point = (mesh, i) => mesh.getVertexPosition(i, new Vector3())
  const before = Array.from({ length: chest.geometry.attributes.position.count }, (_, i) => point(chest, i))
  before.forEach((v, i) => assert.ok(v.distanceTo(point(still, i)) < 1e-5))
  part(rig, 'upperChest').rotateY(.18)
  part(rig, 'rightUpperArm').rotateZ(.3)
  rig.updateMatrixWorld(true)
  assert.ok(before.some((v, i) => v.distanceTo(point(chest, i)) > .01))
  // Match each boundary edge against the reverse edge of the adjoining patch.
  const edges = new Map()
  for (const mesh of [chest, part(rig, 'Skin'), part(rig, 'Arms'), part(rig, 'Midriff')]) {
    const { index, attributes: { position, normal } } = mesh.geometry
    const keys = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).toArray().join())
    for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
      const a = index.getX(i+k), b = index.getX(i+(k+1)%3)
      const other = edges.get(keys[b] + '/' + keys[a])
      if (other !== undefined) {
        edges.delete(keys[b] + '/' + keys[a])
        assert.ok(point(mesh, a).distanceTo(point(chest, other)) < 1e-6)
        assert.deepEqual(new Vector3().fromBufferAttribute(normal, a), new Vector3().fromBufferAttribute(chest.geometry.attributes.normal, other))
      } else if (mesh === chest) edges.set(keys[a] + '/' + keys[b], b)
    }
  }
  assert.equal(edges.size, 0)
})

test('plain and printed cloth carry physical weave, independent print and rigged bindings', () => {
  for (const height of [1.45, 2.1]) {
    const { root } = human({ height, skeleton: 'humanoid', pattern: height < 2 ? 'plain' : 'checks' })
    const shirt = part(root, 'Shirt'), trousers = part(root, 'Trousers')
    for (const { material, geometry } of [shirt, trousers]) {
      const { position, uv, uv1, tangent } = geometry.attributes
      const tile = material.map ? uv1 : uv
      assert.equal(material.normalMap.channel, material.map ? 1 : 0)
      assert.equal(material.normalMap.image.width, 48)
      assert.ok(material.sheen > 0 && !material.transparent)
      assert.ok(material.roughnessMap === material.metalnessMap)
      assert.ok(new Set(material.roughnessMap.image.data.filter((_, i) => i%4 === 1)).size > 10)
      assert.ok(tangent.array.every(Number.isFinite))
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(tile.getX(i)*.012 - position.getX(i) - .42*position.getZ(i)) < 1e-6)
        assert.ok(Math.abs(new Vector3().fromBufferAttribute(tangent, i).length() - 1) < 1e-5)
      }
    }
    assert.notDeepEqual(shirt.material.normalMap.image.data, trousers.material.normalMap.image.data)
    const hems = part(root, 'Bindings')
    assert.equal(hems.skeleton, shirt.skeleton)
    assert.ok(hems.geometry.index.count / 3 < 1600)
    assert.ok(hems.material.map && !hems.material.transparent)
    const anchor = (mesh, i) => mesh.getVertexPosition(i, new Vector3()).toArray().join()
    const cut = new Set([shirt, trousers].flatMap(mesh =>
      Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => anchor(mesh, i))))
    for (let i = 0; i < hems.geometry.attributes.position.count; i += 5) assert.ok(cut.has(anchor(hems, i)))
  }
})

test('trousers are cut with ease on the fitted mesh and sewn at high detail', () => {
  const spots = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i))
  const wide = (list, low, high) => { const x = list.filter(p => p.y > low && p.y < high).map(p => p.x); return Math.max(...x) - Math.min(...x) }
  for (const shape of [{}, { figure: 0, height: 1.45, weight: 1, shoeStyle: 'heels', heelRise: .042 }, { height: 2.1, weight: -1, muscle: 1, shoeStyle: 'leather' },
    { age: 90, weight: 1, shoes: 'none' }, { figure: 0, age: 90, weight: -1, shoeStyle: 'trainers', top: 'button-up' }]) {
    const name = JSON.stringify(shape), size = (shape.height ?? 1.75)/1.75
    const root = human(shape).root, plain = human({ ...shape, trouserDetail: 'low' }).root
    const legs = part(root, 'Trousers'), seams = part(root, 'Seams')
    // The cut costs nothing: low detail has the same cloth and no seams.
    assert.equal(part(plain, 'Seams'), undefined)
    assert.deepEqual(part(plain, 'Trousers').geometry.attributes.position.array, legs.geometry.attributes.position.array)
    assert.equal(legs.geometry.attributes.position.count, 1084)
    assert.equal(legs.geometry.index.count, 2082*3)
    assert.ok(legs.geometry.attributes.position.array.every(Number.isFinite))
    const points = spots(legs), left = points.filter(p => p.x > .002), hem = Math.min(...left.map(p => p.y))
    const crotch = Math.min(...spots(legs).filter(p => Math.abs(p.x) < .012*size).map(p => p.y)), at = t => hem + t*(crotch - hem)
    // A straight leg: neither drawn in at the knee nor to the ankle.
    const calf = wide(left, at(.42), at(.58)), knee = wide(left, at(.66), at(.8)), ankle = wide(left, at(.06), at(.18))
    assert.ok(knee > .9*calf, `${name} knee ${knee} calf ${calf}`)
    assert.ok(ankle > .7*calf && ankle < 1.05*calf, `${name} ankle ${ankle} calf ${calf}`)
    // The hem comes down over the heel and rests higher on the instep.
    const floor = Math.min(...['Soles', 'Feet'].flatMap(n => part(root, n) ? [bounds(part(root, n)).min.y] : []))
    assert.ok(hem - floor > .02*size && hem - floor < .05*size, `${name} hem ${hem - floor}`)
    // The calf can extend farther back than the cuff. Compare the edges of the same opening.
    const low = points.findIndex(p => p.x > .002 && p.y === hem)
    const rim = rims(legs.geometry.index.array).find(indices => indices.includes(low)).map(i => points[i])
    const back = rim.reduce((a, b) => b.z < a.z ? b : a), front = rim.reduce((a, b) => b.z > a.z ? b : a)
    assert.ok(front.y > back.y - .005, name)
    const heel = Math.min(...['Shoes', 'Feet'].flatMap(n => part(root, n) ? spots(part(root, n)).filter(p => p.x > 0).map(p => p.z) : []))
    assert.ok(back.z < heel, `${name} heel ${heel} behind the hem ${back.z}`)
    // Seams lie on the cloth, below the shirt, in the cloth's own colours.
    const { index, attributes: { position, color, normal } } = seams.geometry
    assert.ok(index.count/3 > 900 && index.count/3 < 1700, name + ' ' + index.count/3)
    assert.ok(position.array.every(Number.isFinite) && color.array.every(c => c >= 0 && c <= 1))
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
    assert.ok(bounds(seams).max.y < bounds(part(root, 'Shirt')).min.y + .004)
    const box = bounds(legs).expandByScalar(.006)
    assert.ok(spots(seams).every(p => box.containsPoint(p)), name)
  }
  // Jeans have ochre thread on blue cloth. Other colours are sewn tone on tone.
  const warm = options => { const c = part(human(options).root, 'Seams').geometry.attributes.color; return Array.from({ length: c.count }, (_, i) => c.getX(i) > c.getZ(i)).filter(Boolean).length }
  assert.ok(warm({}) > 100)
  assert.equal(warm({ trousers: 'navy' }), 0)
  // Without a shirt the waistband, its button and loops are sewn on too.
  const bare = human({ shirt: 'none', skeleton: 'humanoid' }).root, band = part(bare, 'Seams'), cloth = part(bare, 'Trousers')
  assert.ok(bounds(band).max.y > bounds(cloth).max.y - .012)
  assert.ok(band.geometry.index.count/3 > 1700 && band.geometry.index.count/3 < 2400)
  assert.equal(band.skeleton, cloth.skeleton)
  for (const mesh of [band, cloth]) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes, bones = mesh.skeleton.bones
    for (let i = 0; i < skinWeight.count; i++) {
      assert.equal(skinWeight.array[4*i] + skinWeight.array[4*i+1] + skinWeight.array[4*i+2] + skinWeight.array[4*i+3], 255)
      // glTF wants joint 0 wherever a weight is zero.
      for (let k = 0; k < 4; k++) if (skinWeight.array[4*i+k]) assert.match(bones[skinIndex.array[4*i+k]].name, /hips|spine|[cC]hest|Leg|Foot/)
        else assert.equal(skinIndex.array[4*i+k], 0)
    }
  }
  // The hem goes half the way with the foot. Above the ankle the shin carries the cloth.
  const { position, skinIndex, skinWeight } = cloth.geometry.attributes, low = bounds(cloth).min.y
  for (let i = 0; i < position.count; i++) for (let k = 0; k < 4; k++) {
    if (!/Foot/.test(cloth.skeleton.bones[skinIndex.array[4*i+k]].name)) continue
    assert.ok(skinWeight.array[4*i+k] <= 128)
    assert.ok(skinWeight.array[4*i+k] < 8 || position.getY(i) < low + .2)
  }
  assert.throws(() => human({ trouserDetail: 'medium' }), RangeError)
})

test('every build ties its trouser hems to the bones alike', () => {
  const ties = options => {
    const { skinIndex, skinWeight } = part(human({ skeleton: 'humanoid', ...options }).root, 'Trousers').geometry.attributes
    return [skinIndex.array, skinWeight.array]
  }
  const [bones, weights] = ties({})
  // The hem is shared between the shin and the foot.
  assert.ok(weights.filter((w, i) => i % 4 === 1 && w > 0).length > 100)
  for (const build of [{ height: 1.45, figure: 0, shoes: 'none' }, { height: 2.1, weight: 1, muscle: -1 }, { figure: .5, age: 90, shoeStyle: 'heels' }, { seat: .45 }]) {
    const [b, w] = ties(build)
    assert.deepEqual(b, bones)
    assert.deepEqual(w, weights)
  }
})
