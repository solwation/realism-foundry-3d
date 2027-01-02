import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { Box3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { leafLight, levels, seasons, tree, treeSteps } from '../src/tree.js'
import { kinds } from '../src/tree-shape.js'
import { drain } from '../src/steps.js'

const box = o => new Box3().setFromObject(o, true), tris = mesh => mesh.geometry.index.count/3
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)
const dataOf = ({ wood, leaves }) => [wood, leaves].flatMap(({ geometry: g }) => [g.index, ...Object.values(g.attributes)].map(a => a.array))

for (const species of Object.keys(kinds)) test(`${species} stands on the ground, as tall as asked, at every level`, () => {
  const height = kinds[species].height, budget = { full: [30000, 16000], light: [5000, 1900], far: [700, 340], distant: [180, 110] }
  let skeleton
  for (const detail of Object.keys(levels)) {
    const made = tree({ species, height, detail }), { min, max } = box(made.root), what = `${species} ${detail}`
    near(min.y, 0, 1e-5, what + ' foot')
    near(max.y, height, 1e-5, what + ' top')
    near(Math.max(...made.skeleton.map(s => s.to[1])), height, .15*height, what + ' highest limb')
    assert.ok(box(made.leaves).min.y > .2, what + ' has leaves on the ground')
    assert.ok(tris(made.wood) < budget[detail][0], `${what} wood: ${tris(made.wood)}`)
    assert.ok(tris(made.leaves) <= 2*budget[detail][1], `${what} leaves: ${tris(made.leaves)}`)
    for (const { geometry } of [made.wood, made.leaves]) {
      const { position, normal } = geometry.attributes
      for (let i = 0; i < position.count; i++) {
        assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)), what)
        if (!(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3)) assert.fail(what + ' normal ' + i)
      }
    }
    // Every level has the same limbs, so that they can take over from each other and be climbed.
    if (skeleton) assert.deepEqual(made.skeleton, skeleton)
    // The wood is drawn round those limbs, the stout ones at every level.
    const { position } = made.wood.geometry.attributes, { to, r1 } = made.skeleton.find(s => s.trunk && s.to[1] > height*.3)
    let off = Infinity
    for (let i = 0; i < position.count; i++) off = Math.min(off, Math.hypot(position.getX(i) - to[0], position.getY(i) - to[1], position.getZ(i) - to[2]))
    if (detail === 'full' || detail === 'light') assert.ok(off < 1.5*r1 + .02, `${what}: bark ${off} from a limb of ${r1}`)
    skeleton = made.skeleton
  }
  const trunk = skeleton.filter(s => s.trunk), limbs = skeleton.filter(s => !s.trunk)
  assert.ok(trunk.length > 5 && limbs.length > 20)
  near(trunk[0].from[1], 0, 1e-6, 'trunk foot')
  for (const { r0, r1 } of skeleton) assert.ok(r0 >= r1*.98 && r1 > 0)
})

test('a tree keeps its branches through the year', () => {
  const made = Object.keys(seasons).map(season => tree({ season, detail: 'light' }))
  for (const other of made) assert.deepEqual(other.skeleton, made[0].skeleton)
  const colours = made.map(o => o.leaves.material.color.getHex())
  assert.notEqual(colours[3], colours[4])
  assert.deepEqual(made.map(o => o.leaves.name), ['Leaves', 'Flowers', 'Leaves', 'Leaves', 'Leaves', 'Twigs'])
})

test('a weeping tree hangs far below its branches, at every level and only there', () => {
  for (const [species, within] of [['weepingBirch', .2], ['willow', .1]]) for (const detail of Object.keys(levels)) {
    const { leaves, skeleton } = tree({ species, height: 10, detail }), low = box(leaves).min.y, limb = Math.min(...skeleton.filter(s => !s.trunk).map(s => s.to[1]))
    assert.ok(low < 10*within && low > .2, `${species} ${detail} hangs to ${low}`)
    assert.ok(low < limb - .5, `${species} ${detail}: leaves at ${low}, limbs at ${limb}`)
  }
})

test('the same seed gives the same tree, also in steps', () => {
  const options = { species: 'birch', detail: 'light', seed: 7 }, whole = dataOf(tree(options))
  let pauses = 0
  const steps = treeSteps(options, () => true)
  let next = steps.next()
  while (!next.done) { pauses++; next = steps.next() }
  assert.deepEqual(dataOf(next.value), whole)
  assert.ok(pauses > 20, `${pauses} pauses`)
  assert.deepEqual(dataOf(drain(treeSteps(options))), whole)
  assert.notDeepEqual(tree({ ...options, seed: 8 }).skeleton, tree(options).skeleton)
})

test('a worker grows the same tree without three.js', async () => {
  const seen = new Set(), look = file => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, name] of readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').matchAll(/from '([^']+)'/g)) { assert.match(name, /^\.\//, `${file} imports ${name}`); look(name.slice(2)) }
  }
  look('tree-parts.js')
  const options = { species: 'birch', detail: 'far', season: 'autumn', seed: 7 }
  const worker = new Worker(`import { workerData as w, parentPort } from 'node:worker_threads'
    const { treeParts } = await import(w.from), { drain } = await import(new URL('steps.js', w.from))
    parentPort.postMessage([drain(treeParts(w.options)), drain(treeParts({ ...w.options, pictures: false }))])`, { eval: true, execArgv: ['--input-type=module'], workerData: { from: new URL('../src/tree-parts.js', import.meta.url).href, options } })
  const [made, bare] = await new Promise((done, failed) => worker.on('message', done).on('error', failed)), whole = tree(options)
  assert.deepEqual(made.wood.position, whole.wood.geometry.attributes.position.array)
  assert.deepEqual(made.leaves.color, whole.leaves.geometry.attributes.color.array)
  assert.deepEqual(made.twigs.pixels, whole.leaves.material.map.image.data)
  assert.deepEqual(made.skeleton, whole.skeleton)
  assert.deepEqual(bare.leaves, made.leaves)
  assert.equal(bare.twigs, undefined)
})

test('a tree grows by its settings', () => {
  const plain = tree({ detail: 'light' }), wide = tree({ detail: 'light', spread: 1.5 }), stout = tree({ detail: 'light', girth: 1.7 })
  assert.ok(wide.crown.radius > 1.2*plain.crown.radius)
  near(stout.skeleton[0].r0/plain.skeleton[0].r0, 1.7, .1, 'girth')
  for (const species of Object.keys(kinds)) {
    const { crown, leaves, root } = tree({ species, detail: 'far', pruned: 1 })
    near(crown.bottom, 4.5, 1e-9, species + ' pruned')
    assert.ok(box(leaves).min.y > 2.4, species + ' leaves hang low')
    near(box(root).max.y, 9, 1e-5, species + ' pruned height')
  }
  for (const bad of [{ species: 'pine' }, { season: 'winter' }, { detail: 'mini' }, { height: 1 }, { height: NaN }, { spread: 2 }, { girth: .1 }, { pruned: -.1 }, { seed: 1.5 }, { seed: -1 }]) assert.throws(() => tree(bad), RangeError, JSON.stringify(bad))
})

test('light through the leaves keeps a host\'s own change of the material', () => {
  const { leaves } = tree({ detail: 'far' }), calls = [], material = leaves.material.clone()
  material.onBeforeCompile = () => calls.push('host')
  material.customProgramCacheKey = () => 'host'
  leafLight(material, .3)
  const shader = { fragmentShader: '#include <normal_fragment_begin>\n#include <lights_physical_pars_fragment>\n#include <lights_fragment_begin>\n#include <alphatest_fragment>' }
  material.onBeforeCompile(shader)
  assert.deepEqual(calls, ['host'])
  assert.match(shader.fragmentShader, /leafDirect/)
  assert.match(material.customProgramCacheKey(), /^host\|leafLight0.3/)
})

test('the saved trees reload with their bark and leaves', async () => {
  for (const name of ['maple', 'linden', 'oak', 'birch', 'cherry', 'weeping-birch', 'willow', 'bare']) {
    const b = readFileSync(new URL(`../examples/tree-${name}.glb`, import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')
    const meshes = []
    scene.traverse(o => o.isMesh && meshes.push(o))
    assert.equal(meshes.length, 2, name)
    near(box(scene).min.y, 0, 1e-4, name)
  }
})
