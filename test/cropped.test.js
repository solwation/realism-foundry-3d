import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { rims } from '../src/clothes.js'
import { hit } from '../src/hats.js'
import { child, human } from '../src/people.js'

const part = (root, name) => root.getObjectByName(name)
const points = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
const triangles = mesh => { const p = points(mesh); return Array.from(mesh.geometry.index.array).flatMap(i => p[i].toArray()) }
const people = [
  [human, {}], [human, { figure: 0, weight: 1, age: 80 }], [human, { figure: 0, weight: -1 }], [human, { figure: 1, weight: 1, muscle: 1 }], [human, { height: 1.45 }], [human, { stand: 'seat' }], [human, { figure: 0, stand: 'seat', weight: 1 }],
  [child, { age: 4 }], [child, { age: 9, weight: 1 }], [child, { age: 14, stand: 'seat' }]
]

/** The share of the skin's vertices that stands out through the cloth, seen along the normal of the skin. */
function through(skin, cloth, size) {
  const { normal } = skin.geometry.attributes, p = points(skin), used = [...new Set(skin.geometry.index.array)], solid = triangles(cloth), turn = new Vector3()
  let out = 0
  for (const i of used) {
    // The normals of a posed figure are those of the rest pose, so they only serve the standing ones.
    turn.fromBufferAttribute(normal, i)
    // The inside of an arm rests against the side of the shirt.
    if (skin.name === 'Arms' && turn.x*p[i].x < 0) continue
    const back = hit(solid, p[i], turn.clone().negate())
    // Cloth just inside the skin, and none outside it.
    if (back < 12*size && back > .5*size && hit(solid, p[i], turn) > 30*size) out++
  }
  return out/used.length
}

test('a tank top and shorts are cut from the whole garments with closed edges, and the skin stays inside them', () => {
  for (const [make, body] of people) for (const detail of ['high', 'low']) {
    const options = { ...body, detail, hair: 'none', skeleton: 'humanoid' }, what = JSON.stringify(options), { root } = make({ ...options, top: 'tank-top', bottom: 'shorts' }), whole = make(options).root
    root.updateMatrixWorld(true)
    for (const name of ['Arms', 'Shoulders', 'Legs']) assert.ok(part(root, name) && !part(whole, name), name + what)
    for (const name of ['Shirt', 'Trousers', 'Bindings', ...detail === 'high' ? ['Seams'] : []]) {
      const { index, attributes: { position, normal, skinIndex, skinWeight } } = part(root, name).geometry
      assert.ok(index.count > 60 && Math.max(...index.array) < position.count, name + what)
      for (let i = 0; i < position.count; i++) {
        assert.ok([position.getX(i), position.getY(i), position.getZ(i)].every(Number.isFinite), name + what)
        assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-3, `normal ${i} of ${name} ${what}`)
        assert.equal(skinWeight.array.slice(4*i, 4*i + 4).reduce((a, b) => a + b), 255, name + what)
        assert.ok(skinIndex.getX(i) < part(root, name).skeleton.bones.length)
      }
    }
    // A shirt has a neck, two armholes and a hem. Shorts have a waist and two legs.
    assert.equal(rims(part(root, 'Shirt').geometry.index.array).length, 4, 'shirt ' + what)
    assert.equal(rims(part(root, 'Trousers').geometry.index.array).length, 3, 'shorts ' + what)
    const knee = name => part(root, name).skeleton.boneInverses[part(root, name).skeleton.bones.findIndex(b => b.name === 'leftLowerLeg')].clone().invert().elements[13]
    const rest = part(root, 'Trousers').geometry.attributes.position, lowest = Math.min(...Array.from({ length: rest.count }, (_, i) => rest.getY(i)))
    assert.ok(lowest > knee('Trousers') + .02, 'the shorts end above the knee ' + what)
    if (body.stand) continue
    const size = .001*(make === human ? (body.height ?? 1.75)/1.75 : .7)
    for (const [skin, cloth] of [['Shoulders', 'Shirt'], ['Arms', 'Shirt'], ['Legs', 'Trousers']]) assert.ok(through(part(root, skin), part(root, cloth), size) < .03, `${skin} through ${cloth} ${through(part(root, skin), part(root, cloth), size)} ${what}`)
  }
})

test('a tank top and shorts combine with patterns, jackets and other garments', () => {
  const names = (make, options) => make({ hair: 'none', detail: 'low', ...options }).root.children.map(c => c.name)
  // Under a jacket it looks like any T-shirt.
  assert.deepEqual(names(human, { top: 'tank-top', jacket: 'zip' }), names(human, { jacket: 'zip' }))
  for (const pattern of ['stripes', 'checks', 'marl', 'two-tone']) assert.equal(part(human({ top: 'tank-top', pattern }).root, 'Shirt').material.map.name, pattern)
  assert.ok(!names(human, { top: 'tank-top', tie: 'long' }).includes('Tie') && !names(human, { top: 'tank-top', braces: 'leather' }).includes('Braces'))
  assert.ok(names(human, { top: 'tank-top', watch: 'left-classic' }).includes('Watch'))
  for (const options of [{ top: 'tank-top', bottom: 'dress', figure: 0 }, { top: 'tank-top', bottom: 'skirt', figure: 0 }, { top: 'tank-top', scarf: 'loop' }, { bottom: 'shorts', shirt: 'none' }, { bottom: 'shorts', tucked: 'yes' }, { bottom: 'shorts', shoeStyle: 'classic' }, { top: 'tank-top', bottom: 'shorts', meshes: 'merged', skeleton: 'humanoid' }])
    for (const detail of ['high', 'low']) human({ ...options, detail }).root.traverse(mesh => mesh.geometry && assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite), JSON.stringify(options) + mesh.name))
  assert.ok(names(human, { bottom: 'shorts', trousers: 'none' }).includes('Briefs'))
})

test('cut hems and their bindings leave no joint in a slot that rounds to zero weight', () => {
  const { root } = child({ age: 9, bottom: 'shorts', stand: 'seat', detail: 'low', skeleton: 'humanoid', shoeStyle: 'trainers' })
  for (const name of ['Trousers', 'Bindings']) {
    const { skinIndex, skinWeight } = part(root, name).geometry.attributes
    for (let i = 0; i < skinIndex.count; i++) {
      let total = 0
      for (let k = 4*i; k < 4*i + 4; k++) {
        const weight = skinWeight.array[k]
        if (!weight) assert.equal(skinIndex.array[k], 0, name + ' component ' + k)
        total += weight
      }
      assert.equal(total, 255)
    }
  }
})

/** The edges of the bare skin that only one triangle uses, once vertices closer than a tenth of a millimetre are one. */
function openEdges(root) {
  const at = new Map(), all = [], edges = new Map(), step = 1e-4
  const id = p => {
    const c = p.toArray().map(x => Math.round(x/step))
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) { const i = at.get([c[0] + x, c[1] + y, c[2] + z].join()); if (i !== undefined && all[i].distanceTo(p) < step) return i }
    at.set(c.join(), all.length)
    return all.push(p) - 1
  }
  for (const name of ['Skin', 'Shoulders', 'Arms']) {
    const mesh = part(root, name), ids = points(mesh).map(id), { array } = mesh.geometry.index
    for (let i = 0; i < array.length; i += 3) for (let k = 0; k < 3; k++) {
      const [a, b] = [ids[array[i + k]], ids[array[i + (k + 1)%3]]].sort((a, b) => a - b), key = a + ' ' + b
      if (a !== b) edges.set(key, [(edges.get(key)?.[0] ?? 0) + 1, all[a].clone().lerp(all[b], .5)])
    }
  }
  return [...edges.values()].filter(([n]) => n === 1).map(([, middle]) => middle)
}

test('the skin is whole beside and just under a tank top, also as the arms move', () => {
  for (const [make, body] of [[human, {}], [human, { figure: 0 }], [human, { weight: 1, muscle: 1 }], [child, { age: 5 }], [child, { age: 13 }]]) for (const detail of ['high', 'medium', 'low']) {
    const { root } = make({ ...body, detail, top: 'tank-top', hair: 'none', skeleton: 'humanoid' }), what = JSON.stringify({ ...body, detail })
    root.updateMatrixWorld(true)
    const shirt = part(root, 'Shirt'), cloth = points(shirt), low = Math.min(...cloth.map(p => p.y)) + .1, rim = rims(shirt.geometry.index.array).flat().map(i => cloth[i]).filter(p => p.y > low), still = openEdges(root)
    const near = Math.min(...still.map(p => Math.min(...rim.map(r => r.distanceTo(p)))))
    assert.ok(near > (make === human ? .03 : .018), `an open edge lies ${near} m from an opening ${what}`)
    for (const side of ['left', 'right']) part(root, side + 'UpperArm').rotation.set(-.6, 0, side === 'left' ? -1.2 : 1.2)
    root.updateMatrixWorld(true)
    assert.equal(openEdges(root).length, still.length, 'the skin opens as the arms rise ' + what)
  }
})
