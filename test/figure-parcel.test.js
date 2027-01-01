import assert from 'node:assert/strict'
import test from 'node:test'
import { BoxGeometry, CanvasTexture, Group, InstancedMesh, Mesh, MeshPhongMaterial, MeshStandardMaterial, PointLight, SkinnedMesh, Vector3 } from 'three'
import { contacts } from '../src/body-contact.js'
import { packFigure, unpackFigure } from '../src/figure-parcel.js'
import { humanActions } from '../src/human-actions.js'
import { figurePart, partBox } from '../src/merged-figure.js'
import { human, humanFace } from '../src/people.js'
import { skirtHanger } from '../src/skirt.js'

const low = { detail: 'low', skeleton: 'humanoid' }
const people = {
  merged: { ...low, meshes: 'merged', figure: 1, expressions: 'live', jacket: 'blazer', top: 'button-up', tie: 'long', tiePattern: 'stripes', glasses: 'round', hair: 'combed-back' },
  skirt: { ...low, meshes: 'merged', figure: 0, expressions: 'live', bottom: 'skirt', hair: 'waves', tights: 'black', tightsSheerness: .5, earrings: 'drops' },
  parts: { ...low, figure: 0, expressions: 'live', bottom: 'skirt', tights: 'black', tightsSheerness: .5, top: 'button-up', pattern: 'checks' },
}
/** As postMessage does it: the buffer is handed over, the rest copied. */
const post = parcel => structuredClone(parcel, { transfer: [parcel.buffer] })
const made = {}, twins = name => made[name] ??= (root => ({ root, twin: unpackFigure(post(packFigure(root))) }))(human(people[name]).root)
const nodes = root => { const all = []; root.traverse(node => all.push(node)); return all }

const plain = value => value?.isTexture ? pictured(value) : value?.toArray ? value.toArray() : value
const skipped = new Set(['uuid', 'version', 'source', 'id', 'onBeforeCompile', 'customProgramCacheKey'])
const settled = thing => Object.fromEntries(Object.entries(thing).filter(([key]) => !skipped.has(key)).map(([key, value]) => [key, plain(value)]))
const pictured = texture => ({ ...settled(texture), picture: texture.image, kind: texture.constructor.name })
const attribute = a => ({ name: a.name, array: a.array, itemSize: a.itemSize, normalized: a.normalized, usage: a.usage })
const shape = g => ({
  name: g.name, index: g.index && attribute(g.index), attributes: Object.fromEntries(Object.entries(g.attributes).map(([key, a]) => [key, attribute(a)])),
  morphs: Object.fromEntries(Object.entries(g.morphAttributes).map(([key, list]) => [key, list.map(attribute)])), relative: g.morphTargetsRelative, groups: g.groups,
  range: g.drawRange, box: g.boundingBox, sphere: g.boundingSphere, userData: g.userData,
})

for (const name of Object.keys(people)) test(`a person ${name === 'parts' ? 'in parts' : `in one mesh (${name})`} comes out of the parcel as they went in`, () => {
  const { root, twin } = twins(name), from = nodes(root), to = nodes(twin)
  assert.equal(to.length, from.length)
  from.forEach((a, i) => {
    const b = to[i]
    for (const key of ['type', 'name', 'visible', 'castShadow', 'receiveShadow', 'frustumCulled', 'renderOrder', 'matrixAutoUpdate']) assert.equal(b[key], a[key], a.name + ' ' + key)
    for (const key of ['position', 'quaternion', 'scale']) assert.deepEqual(b[key].toArray(), a[key].toArray(), a.name + ' ' + key)
    assert.deepEqual(b.userData, a.userData)
    assert.equal(b.parent?.name, a.parent?.name)
    if (!a.isMesh) return
    assert.deepEqual(shape(b.geometry), shape(a.geometry), a.name)
    assert.deepEqual({ ...settled(b.material) }, { ...settled(a.material) }, a.name)
    assert.equal(b.material.constructor, a.material.constructor)
    assert.equal(b.material.customProgramCacheKey(), a.material.customProgramCacheKey())
    assert.deepEqual(b.morphTargetDictionary, a.morphTargetDictionary)
    assert.deepEqual(b.morphTargetInfluences, a.morphTargetInfluences)
  })
})

test('what several parts share is shared again', () => {
  const { root, twin } = twins('parts'), sharing = (figure, of) => { const seen = []; return nodes(figure).filter(n => n.isMesh).map(of).filter(Boolean).map(x => seen.includes(x) ? seen.indexOf(x) : seen.push(x) - 1) }
  for (const of of [n => n.material, n => n.geometry, n => n.skeleton, n => n.material.map, n => n.material.map?.source]) assert.deepEqual(sharing(twin, of), sharing(root, of))
  for (const mesh of nodes(twin).filter(n => n.isSkinnedMesh)) for (const bone of mesh.skeleton.bones) assert.equal(twin.getObjectByProperty('uuid', bone.uuid), bone)
})

test('the one from the parcel bends, and is measured, as the one who went in', () => {
  const { root, twin } = twins('skirt'), at = new Vector3(), other = new Vector3()
  const bend = figure => {
    figure.getObjectByName('rightUpperArm').rotateZ(.7)
    figure.getObjectByName('leftLowerLeg').rotateX(.5)
    humanFace(figure).set({ smile: .6, speech: .3 })
    humanFace(figure).look(.2, .1)
    figure.updateMatrixWorld(true)
  }
  const a = root.getObjectByName('Figure'), b = twin.getObjectByName('Figure')
  bend(root); bend(twin)
  for (let i = 0; i < a.geometry.attributes.position.count; i += 37) {
    a.getVertexPosition(i, at); b.getVertexPosition(i, other)
    assert.ok(at.distanceTo(other) < 1e-9)
  }
  for (const part of ['Skirt', 'Legs']) assert.deepEqual(figurePart(twin, part).geometry.index?.array, figurePart(root, part).geometry.index?.array)
  assert.deepEqual(partBox(b, 'Hair'), partBox(a, 'Hair'))
  const felt = (figure, { skeleton }) => contacts(figure, skeleton).hand('right')()
  assert.deepEqual(felt(twin, b), felt(root, a))
  assert.ok(felt(twin, b).length > 10)
  assert.ok(skirtHanger(twin, b.skeleton))
})

test('a person from a parcel moves with the body actions', () => {
  const { twin } = twins('merged')
  assert.deepEqual(humanActions(twin).map(action => action.name), humanActions(twins('merged').root).map(action => action.name))
  assert.ok(humanActions(twin).length)
})

test('the parcel is plain data that leaves the original whole, and two parcels share nothing', () => {
  const { root } = twins('merged'), parcel = packFigure(root), { buffer, ...rest } = parcel
  assert.ok(buffer instanceof ArrayBuffer)
  assert.ok(JSON.stringify(rest).length < 200_000, 'the numbers belong in the buffer')
  assert.deepEqual(JSON.parse(JSON.stringify(rest)).nodes.length, nodes(root).length)
  const mesh = root.getObjectByName('Figure'), before = mesh.geometry.attributes.position.array.slice(0, 9)
  const first = unpackFigure(post(parcel)), second = unpackFigure(post(packFigure(root)))
  first.getObjectByName('Figure').geometry.attributes.position.array.fill(0)
  assert.deepEqual(mesh.geometry.attributes.position.array.slice(0, 9), before)
  assert.deepEqual(second.getObjectByName('Figure').geometry.attributes.position.array.slice(0, 9), before)
  assert.equal(buffer.byteLength, 0)
})

test('what cannot be carried is refused, not dropped', () => {
  const box = new BoxGeometry(), plainLook = new MeshStandardMaterial()
  const holding = child => { const group = new Group(); group.add(child); return group }
  const shaded = new MeshStandardMaterial({ name: 'silk' }); shaded.onBeforeCompile = () => {}
  const defined = new MeshStandardMaterial(); defined.defines.EXTRA = 1
  const drawn = new Mesh(box, plainLook); drawn.onBeforeRender = () => {}
  const loose = human({ ...low, figure: 1 }).root.getObjectByProperty('isSkinnedMesh', true)
  for (const [what, child, message] of [
    ['a light', new PointLight(), /PointLight/],
    ['many of one', new InstancedMesh(box, plainLook, 2), /cannot carry a /],
    ['another material', new Mesh(box, new MeshPhongMaterial()), /MeshPhongMaterial/],
    ['a shader', new Mesh(box, shaded), /silk/],
    ['own defines', new Mesh(box, defined), /defines/],
    ['own drawing', drawn, /own drawing/],
    ['several materials', new Mesh(box, [plainLook]), /several materials/],
    ['a canvas', new Mesh(box, new MeshStandardMaterial({ map: new CanvasTexture({ width: 1, height: 1 }) })), /not plain data/],
    ['bones elsewhere', Object.assign(new SkinnedMesh(box, plainLook), { skeleton: loose.skeleton }), /bone outside/],
  ]) assert.throws(() => packFigure(holding(child)), message, what)
})
