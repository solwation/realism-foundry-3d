import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { human } from '../src/people.js'

const part = (root, name) => root.getObjectByName(name)
const bounds = (root, name) => new Box3().setFromObject(part(root, name), true)
const points = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) =>
  mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
const near = (a, b) => assert.ok(Math.abs(a-b) < 1e-5, a + ' vs ' + b)
const compact = { figure: 0, height: 1.45, weight: 1, muscle: -1, age: 90, headWidth: -1, headLength: -1, hair: 'none' }
const tall = { figure: 1, height: 2.1, weight: -1, muscle: 1, age: 25, headWidth: 1, headLength: 1, hair: 'curls' }

test('a fitted brim clears the brows, and the elastic goes under the chin', () => {
  for (const [hat, shoeStyle] of [['felt', 'leather'], ['tuft', 'plain'], ['party', 'trainers'], ['foil', 'heels']]) {
    const paper = hat === 'party' || hat === 'foil'
    const make = extra => human({ hat, shoeStyle, ...extra }).root
    const a = make({ ...compact, hatSize: .85, shoeSize: .92, heelRise: .042 })
    const b = make({ ...tall, hatSize: 1.15, shoeSize: 1.08 })
    const low = make({ ...compact, hatDetail: 'low', shoeDetail: 'low' })
    for (const root of [a, b, low]) {
      const crown = bounds(root, 'Skin').max.y, head = bounds(root, 'Hat')
      assert.ok(head.max.y > crown)
      if (paper) {
        const eye = bounds(root, 'Eyes').min.y
        assert.ok(head.min.y < eye - .055 && head.min.y > eye - .16)
        const m = part(root, 'Hat').material
        assert.ok(m.map && m.roughnessMap && m.metalnessMap)
      } else assert.ok(head.min.y > bounds(root, 'Bristles').max.y)
      near(new Box3().setFromObject(root, true).min.y, 0)
      for (const name of ['Hat', 'Shoes', 'Soles', 'Instep']) {
        const { position, normal, color } = part(root, name).geometry.attributes
        assert.ok(position.array.every(Number.isFinite), name)
        if (color) assert.ok(color.array.every(c => c >= 0 && c <= 1))
        for (let i = 0; i < normal.count; i++) near(new Vector3().fromBufferAttribute(normal, i).length(), 1)
      }
    }
    for (const name of ['Hat', 'Shoes', 'Soles']) {
      const index = root => part(root, name).geometry.index
      assert.deepEqual(index(a).array, index(b).array)
      assert.ok(index(low).count < index(a).count)
    }
  }
})

test('heels lift the ankles by the requested metres while the ball and heel stay planted', () => {
  const shape = { ...compact, shoeSize: .92, skeleton: 'humanoid', trousers: 'none' }
  const flat = human({ ...shape, shoeStyle: 'plain' }).root
  for (const heelRise of [.018, .042]) {
    const root = human({ ...shape, shoeStyle: 'heels', heelRise }).root
    near(bounds(root, 'Skin').max.y, compact.height)
    for (const [side, sign] of [['left', 1], ['right', -1]]) {
      const ankle = r => part(r, side+'Foot').getWorldPosition(new Vector3())
      near(ankle(root).y - ankle(flat).y, heelRise)
      const planted = points(part(root, 'Soles')).filter(p => sign*p.x > 0 && Math.abs(p.y) < 1e-5)
      assert.ok(planted.some(p => p.z < ankle(root).z) && planted.some(p => p.z > ankle(root).z + .06))
    }
  }
  for (const stand of ['step', 'ramp']) {
    const root = human({ ...tall, stand, shoeStyle: 'trainers' }).root
    const edge = bounds(root, 'Ground').max.z
    for (const sign of [1, -1]) {
      const gaps = points(part(root, 'Soles')).filter(p => sign*p.x > 0)
        .map(p => p.y - (stand === 'ramp' ? (p.z+edge)*Math.tan(Math.PI/15) : sign > 0 ? .18 : 0))
      near(Math.min(...gaps), 0)
      assert.ok(gaps.filter(d => d < .002).length > 20)
    }
  }
})

test('a seated figure keeps the same grip, headwear and shoes with or without bones', () => {
  const look = { hat: 'foil', partyPattern: 'stars', shoeStyle: 'heels', stand: 'seat', hold: 'right' }
  const still = human(look).root, rig = human({ ...look, skeleton: 'humanoid' }).root
  rig.updateMatrixWorld(true)
  near(bounds(rig, 'Soles').min.y, 0)
  assert.equal(part(rig, 'rightGrip').parent.name, 'rightHand')
  for (const name of ['Hat', 'Shoes', 'Soles', 'Instep']) {
    const a = points(part(still, name)), m = part(rig, name)
    assert.ok(m.isSkinnedMesh)
    points(m).forEach((p, i) => near(p.distanceTo(a[i]), 0))
  }
  for (const [bone, name] of [['head', 'Hat'], ['leftFoot', 'Shoes'], ['rightToes', 'Soles']]) {
    const mesh = part(rig, name), before = points(mesh)
    part(rig, bone).rotation.x += .25
    rig.updateMatrixWorld(true)
    assert.ok(points(mesh).some((p, i) => p.distanceTo(before[i]) > .005), name)
  }
})

test('none overrides shoe options and retains dressed bare feet', () => {
  const look = { shoes: 'none', shirt: 'none', trousers: 'none' }
  const original = human(look).root, changed = human({ ...look, shoeStyle: 'heels', heelRise: .042, shoeSize: .92 }).root
  for (const name of ['Hat', 'Shoes', 'Soles', 'Instep']) assert.ok(!part(changed, name))
  for (const name of ['Chest', 'Briefs', 'Legs', 'Feet']) {
    const p = root => part(root, name).geometry.attributes.position.array
    assert.deepEqual(p(changed), p(original))
  }
  for (const bad of [{ hat: 'other' }, { hatSize: .84 }, { shoeStyle: 'toString' }, { heelRise: .05 }, { shoeSize: 1.09 }, { partyPattern: 'unknown' }]) {
    assert.throws(() => human(bad), RangeError)
  }
})

test('the saved alpine GLB reloads with a fitted hat, uppers and soles', async () => {
  const bytes = readFileSync(new URL('../examples/alpine.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  near(bounds(scene, 'Soles').min.y, 0)
  near(bounds(scene, 'Skin').max.y, 1.75)
  assert.equal(part(scene, 'Shoes').material.name, 'leather')
  assert.equal(part(scene, 'Hat').material.name, 'felt')
})

test('EU sizing fits each body before heel lift and keeps both soles on the ground', () => {
  for (const shoeStyle of ['leather', 'plain', 'trainers', 'heels']) {
    const lengths = [compact, tall].map(body => {
      const { root } = human({ ...body, shoeStyle, shoeEU: 42 })
      const sole = bounds(root, 'Soles')
      near(sole.min.y, 0)
      for (const sign of [-1, 1]) {
        const onSide = name => points(part(root, name)).filter(p => sign*p.x > 0)
        const base = new Box3().setFromPoints(onSide('Soles'))
        near(base.min.y, 0)
        for (const p of onSide('Instep').filter(p => p.y < .045)) {
          assert.ok(p.y >= 0 && p.z >= base.min.z && p.z <= base.max.z, shoeStyle)
        }
      }
      return sole.max.z - sole.min.z
    })
    // The projected span also depends on toe-out and arch angle.
    assert.ok(Math.abs(lengths[0] - lengths[1]) < (shoeStyle === 'heels' ? .016 : .005))
  }
  const spans = [41, 42, 43].map(shoeEU => {
    const { root } = human({ shoeStyle: 'trainers', shoeEU })
    return bounds(root, 'Soles').getSize(new Vector3()).z
  })
  for (const i of [1, 2]) assert.ok(Math.abs(spans[i]-spans[i-1] - .020/3) < .0003)
})

test('relative sizing remains available and unsupported EU choices are explicit', () => {
  const relative = { shoeStyle: 'plain', shoeSize: 1.06 }
  const sole = opts => part(human(opts).root, 'Soles').geometry.attributes.position.array
  assert.deepEqual(sole(relative), sole({ ...relative, shoeEU: 0 }))
  for (const shoeEU of [35, 42.5, 47, '42', null])
    assert.throws(() => human({ ...relative, shoeEU }), /shoeEU/)
  for (const opts of [{}, { ...relative, shoes: 'none' }])
    assert.throws(() => human({ ...opts, shoeEU: 42 }), /shoeEU requires/)
})

test('the classic shoe has a welted sole, a heel and a round toe on its original mesh', () => {
  for (const shape of [{}, compact, tall]) {
    const { root } = human(shape), size = (shape.height ?? 1.75)/1.75, name = JSON.stringify(shape)
    const upper = part(root, 'Shoes'), sole = part(root, 'Soles')
    assert.equal(upper.geometry.attributes.position.count, 960)
    assert.equal(sole.geometry.attributes.position.count, 384)
    near(bounds(root, 'Soles').min.y, 0)
    near(bounds(root, 'Skin').max.y, shape.height ?? 1.75)
    const left = mesh => points(mesh).filter(p => p.x > 0)
    const [shoe, tread] = [upper, sole].map(left), box = new Box3().setFromPoints(shoe), under = new Box3().setFromPoints(tread)
    // The welt stands out all round, and the upper ends on it.
    for (const key of ['x', 'z']) assert.ok(under.min[key] < box.min[key] - .002*size && under.max[key] > box.max[key] + .002*size, name + key)
    assert.ok(box.min.y > .006*size && box.min.y < under.max.y)
    // A heel twice the sole under the ball, with daylight under the arch.
    const long = under.max.z - under.min.z, span = (from, to) => tread.filter(p => p.z >= under.min.z + from*long && p.z <= under.min.z + to*long).map(p => p.y)
    const thick = (from, to) => Math.max(...span(from, to)) - Math.min(...span(from, to))
    assert.ok(thick(.05, .2) > 1.8*thick(.6, .8), name)
    assert.ok(Math.min(...span(.32, .48)) > .004*size && Math.min(...span(.05, .2)) < 1e-5 && Math.min(...span(.6, .8)) < 1e-5, name)
    // The toe stays wide close to its tip.
    const across = (from, to) => { const x = shoe.filter(p => p.z >= box.min.z + from*(box.max.z - box.min.z) && p.z <= box.min.z + to*(box.max.z - box.min.z)).map(p => p.x); return Math.max(...x) - Math.min(...x) }
    assert.ok(across(.9, .96) > .6*across(.6, .75), name)
  }
})
