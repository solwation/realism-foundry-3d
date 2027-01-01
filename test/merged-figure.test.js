import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { Box3, Color, MeshStandardMaterial, SkinnedMesh, SRGBColorSpace, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { clothMotion } from '../src/cloth.js'
import { figurePart, mergeFigure, partBox } from '../src/merged-figure.js'
import { targetNames } from '../src/human-face.js'
import { gazeRange, human, humanActions, humanFace } from '../src/people.js'
import { installCanvas } from '../tools/node-canvas.js'

const guests = [
  { skeleton: 'humanoid' },
  { skeleton: 'humanoid', figure: 0, hair: 'waves', top: 'button-up', pattern: 'checks', shirt: 'red', glasses: 'round', glassesColour: 'gold', shoeStyle: 'trainers' },
  { skeleton: 'humanoid', beard: 'full', hat: 'foil', pattern: 'stripes', weight: 1, muscle: 1 },
  { skeleton: 'humanoid', shirt: 'none', trousers: 'none', shoes: 'none', hair: 'none', headphones: 'over-ear' },
  { stand: 'seat', hold: 'left-mug', figure: 0, shirt: 'none', top: 'polo', pattern: 'marl', hair: 'bob' },
  { skeleton: 'humanoid', figure: 0, bottom: 'skirt', skirt: 'red', skirtPattern: 'checks' },
  { skeleton: 'humanoid', figure: 0, weight: 1, bottom: 'dress', shirt: 'blue', top: 'polo', pattern: 'stripes' },
  { skeleton: 'humanoid', jacket: 'blazer', jacketColour: 'navy', jacketPattern: 'checks', top: 'roll-neck', shirt: 'white' },
  { skeleton: 'humanoid', figure: 0, jacket: 'zip', bottom: 'skirt', top: 'button-up' },
  { stand: 'seat', figure: 0, bottom: 'skirt', rest: 'right', hold: 'left-mug', legs: 'left-ankle' }
]
const props = ['Seat', 'Surface', 'Ground']
const both = options => ['parts', 'merged'].map(meshes => human({ detail: 'low', ...options, meshes }).root)
const solid = root => root.children.filter(m => m.isMesh && !m.material.transparent && !props.includes(m.name))

/** Calls back with every drawn corner of each part, in its own mesh and in the merged one. */
function corners([apart, merged], step, back) {
  const figure = merged.getObjectByName('Figure'), { index } = figure.geometry
  let at = 0
  for (const mesh of solid(apart)) {
    for (let i = 0; i < mesh.geometry.index.count; i += step) back(mesh, mesh.geometry.index.getX(i), figure, index.getX(at + i))
    at += mesh.geometry.index.count
  }
  assert.equal(at, index.count)
}
function apart(pair, step = 11) {
  const p = new Vector3(), q = new Vector3()
  let most = 0
  for (const root of pair) root.updateMatrixWorld(true)
  corners(pair, step, (mesh, i, figure, j) => { most = Math.max(most, mesh.getVertexPosition(i, p).distanceTo(figure.getVertexPosition(j, q))) })
  return most
}

test('a merged person is one opaque mesh, and only a low-detail person that asks for it', () => {
  for (const bad of [true, null, 'one']) assert.throws(() => human({ detail: 'low', meshes: bad }), RangeError)
  assert.ok(human({ meshes: 'merged' }).root.getObjectByName('Shirt'))
  for (const options of guests) {
    const [parts, merged] = both(options), meshes = merged.children.filter(m => m.isMesh && !props.includes(m.name))
    assert.deepEqual(meshes.map(m => m.name), options.glasses ? ['Figure', 'Lenses'] : ['Figure'])
    assert.ok(solid(parts).length >= 9)
    const { geometry, userData } = meshes[0], { count } = geometry.attributes.position
    assert.deepEqual(Object.keys(userData.parts), solid(parts).map(m => m.name))
    for (const a of Object.values(geometry.attributes)) { assert.equal(a.count, count); assert.ok(a.array.every(Number.isFinite)) }
    assert.ok(geometry.index.array.every(i => i < count))
    // Vertices where a pattern starts again are written twice, and only those.
    assert.ok(count < 1.35*solid(parts).reduce((sum, m) => sum + m.geometry.attributes.position.count, 0))
    for (const name of props) assert.equal(Boolean(merged.getObjectByName(name)), Boolean(parts.getObjectByName(name)))
    assert.equal(Boolean(merged.getObjectByName('Handle')), Boolean(options.hold))
  }
})

// What a map says at a place, between its texels, in light for a colour map.
function sample(map, u, v, k) {
  const { data, width, height } = map.image, wrap = (n, size, mode) => mode === 1000 ? (n % size + size) % size : Math.max(0, Math.min(size - 1, n))
  const x = u*width - .5, y = v*height - .5, i = Math.floor(x), j = Math.floor(y), one = new Color()
  const at = (a, b) => { const c = data[4*(wrap(j + b, height, map.wrapT)*width + wrap(i + a, width, map.wrapS)) + k]/255; return map.colorSpace === SRGBColorSpace ? one.setRGB(c, 0, 0, SRGBColorSpace).r : c }
  return (at(0, 0)*(1 - x + i) + at(1, 0)*(x - i))*(1 - y + j) + (at(0, 1)*(1 - x + i) + at(1, 1)*(x - i))*(y - j)
}

test('every part keeps its colour, pattern, roughness and metal in the shared pictures', () => {
  for (const options of guests) {
    const pair = both(options), worst = {}
    corners(pair, 3, (mesh, i, figure, j) => {
      const { material: m, geometry: g } = mesh, uv = m.map && g.attributes['uv' + (m.map.channel || '')], to = figure.geometry.attributes, f = figure.material
      if (!m.sheen && mesh.name !== 'Bindings' && m.name !== 'stripes') {
        for (const k of [0, 1, 2]) {
          const want = m.color.toArray()[k]*(m.vertexColors ? g.attributes.color.getComponent(i, k) : 1)*(uv ? sample(m.map, uv.getX(i), uv.getY(i), k) : 1)
          const got = to.color.getComponent(j, k)*sample(f.map, to.uv.getX(j), to.uv.getY(j), k)
          worst[mesh.name] = Math.max(worst[mesh.name] ?? 0, Math.abs(want - got))
        }
      }
      // Where the finish is even over the part, or painted in areas much larger than its texels.
      if (!m.roughnessMap) {
        assert.ok(Math.abs(sample(f.roughnessMap, to.uv.getX(j), to.uv.getY(j), 1) - m.roughness) < .004, mesh.name)
        assert.ok(Math.abs(sample(f.metalnessMap, to.uv.getX(j), to.uv.getY(j), 2) - m.metalness) < .004, mesh.name)
      }
    })
    for (const [name, off] of Object.entries(worst)) assert.ok(off < .012, `${name} ${off}`)
  }
})

test('printed foil keeps its metal and cloth its weave-free finish', () => {
  const [parts, merged] = both({ hat: 'foil', hair: 'none' }), hat = parts.getObjectByName('Hat'), seen = { metal: [], rough: [] }
  corners([parts, merged], 1, (mesh, i, figure, j) => {
    if (mesh.name === 'Shirt') assert.equal(sample(figure.material.metalnessMap, figure.geometry.attributes.uv.getX(j), figure.geometry.attributes.uv.getY(j), 2), 0)
    if (mesh !== hat) return
    const { uv } = hat.geometry.attributes, to = figure.geometry.attributes.uv
    for (const [key, map, k] of [['metal', 'metalnessMap', 2], ['rough', 'roughnessMap', 1]]) seen[key].push(sample(hat.material[map], uv.getX(i), uv.getY(i), k) - sample(figure.material[map], to.getX(j), to.getY(j), k))
  })
  for (const list of Object.values(seen)) assert.ok(list.reduce((sum, v) => sum + Math.abs(v), 0)/list.length < .12, String(list.length))
})

test('a merged person moves as the separate parts do in every action, cloth included', () => {
  for (const options of guests.filter(o => o.skeleton)) {
    const pair = both(options), actions = pair.map(root => humanActions(root))
    assert.equal(apart(pair), 0)
    for (const name of ['Idle', 'Walk', 'Run', 'Sit']) for (const t of [.3, .9]) {
      for (const list of actions) list.find(action => action.name === name).sample(t)
      assert.equal(apart(pair), 0, name)
    }
  }
  for (const options of guests.slice(0, 3)) {
    const pair = both(options), cloths = pair.map(root => clothMotion(root)), a = new Vector3(), b = new Vector3()
    for (const x of [.03, .06, .03]) pair.forEach((root, n) => { root.position.x = x; root.rotation.y += x; cloths[n].update(1/60) })
    assert.ok(apart(pair) < 1e-9)
    // The pattern's seams do not show as creases.
    corners(pair, 5, (mesh, i, figure, j) => {
      if (mesh.geometry.attributes._cloth?.getX(i)) assert.ok(a.fromBufferAttribute(mesh.geometry.attributes.normal, i).distanceTo(b.fromBufferAttribute(figure.geometry.attributes.normal, j)) < 1e-6, mesh.name)
    })
  }
})

test('a part that is new to the merge goes by its material, not its name', () => {
  const { root } = human({ detail: 'low', skeleton: 'humanoid' }), trousers = root.getObjectByName('Trousers')
  for (const [name, transparent] of [['Kilt', false], ['Veil', true]]) {
    const mesh = new SkinnedMesh(trousers.geometry, new MeshStandardMaterial({ color: 0x804020, roughness: .35, transparent }))
    mesh.name = name
    root.add(mesh)
    mesh.bind(trousers.skeleton, trousers.bindMatrix)
  }
  const figure = mergeFigure(root, root.children.filter(m => m.isMesh)), { uv, color } = figurePart(root, 'Kilt').geometry.attributes
  assert.deepEqual(root.children.filter(m => m.isMesh).map(m => m.name).sort(), ['Figure', 'Veil'])
  assert.ok(Math.abs(sample(figure.material.roughnessMap, uv.getX(0), uv.getY(0), 1) - .35) < .004)
  assert.deepEqual([...color.array.subarray(0, 3)], [...Float32Array.from(new Color(0x804020).toArray())])
})

test('the space round a part follows the pose and the place of a merged person', () => {
  const pair = both(guests[1])
  for (const root of pair) { root.position.set(1, .2, -3); root.rotation.y = 1; humanActions(root)[3].sample(1.4) }
  for (const name of ['Eyes', 'Soles', 'Skin']) {
    const [box, merged] = pair.map(root => partBox(root, name))
    assert.ok(!box.isEmpty() && box.min.distanceTo(merged.min) + box.max.distanceTo(merged.max) < 1e-9, name)
    assert.ok(new Box3().setFromObject(pair[1], true).containsBox(merged))
  }
  for (const root of pair) assert.equal(partBox(root, 'Legs'), undefined)
})

test('a merged person in a GLB still finds its parts, walks and sits', async () => {
  installCanvas()
  const options = { detail: 'low', ...guests[1], meshes: 'merged', animation: 'walk' }, { root } = human(options)
  const bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations: root.animations })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  const figure = scene.getObjectByName('Figure')
  assert.equal(figure.material.alphaTest, root.getObjectByName('Figure').material.alphaTest)
  assert.equal(figure.material.roughnessMap, figure.material.metalnessMap)
  for (const name of ['Skin', 'Trousers', 'Soles']) {
    const [from, to] = [root, scene].map(r => figurePart(r, name).geometry.attributes)
    assert.deepEqual(from.position.array, to.position.array)
    assert.deepEqual(from.skinIndex.array, Uint8Array.from(to.skinIndex.array))
  }
  assert.equal(figurePart(scene, 'Legs'), undefined)
  const p = new Vector3(), q = new Vector3()
  for (const name of ['Run', 'Sit']) {
    for (const r of [root, scene]) { humanActions(r, { height: 1.75 }).find(action => action.name === name).sample(.8); r.updateMatrixWorld(true) }
    for (let i = 0; i < figure.geometry.attributes.position.count; i += 97)
      assert.ok(root.getObjectByName('Figure').getVertexPosition(i, p).distanceTo(figure.getVertexPosition(i, q)) < 1e-5, name)
  }
})

test('live expressions and the gaze work in one mesh', () => {
  const pair = both({ skeleton: 'humanoid', expressions: 'live', smile: .4, beard: 'full', glasses: 'square' }), { morphTargetDictionary } = pair[1].getObjectByName('Figure')
  assert.deepEqual(Object.keys(morphTargetDictionary).sort(), [...targetNames].sort())
  assert.equal(humanFace(pair[1]).get().smile, .4)
  assert.equal(apart(pair, 1), 0)
  for (const values of [{ smile: 0, blink: 1 }, { smile: 1, speech: 1, blink: .4, pucker: .7 }]) {
    // Up, aside and down: the lids of the one mesh follow the eyes as those of the parts do.
    for (const [side, up] of [[0, gazeRange.up], [-.2, .1], [.2, -.2]]) {
      for (const root of pair) { humanFace(root).set(values); humanFace(root).look(side, up); humanActions(root)[1].sample(.4) }
      const [parts, merged] = pair.map((root, i) => { const { morphTargetDictionary: at, morphTargetInfluences: w } = root.getObjectByName(i ? 'Figure' : 'Skin'); return w[at.lids] })
      assert.equal(merged, parts)
      assert.equal(values.blink === 1, merged === 0)
      assert.equal(humanFace(pair[1]).get().blink, values.blink)
      assert.equal(apart(pair, 1), 0)
    }
  }
})
