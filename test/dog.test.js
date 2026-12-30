import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { installCanvas } from '../tools/node-canvas.js'
import { animations } from '../site/playback.js'
import { inspect } from '../ci/glb.js'
import { dog, poses } from '../src/dog.js'
import { bodyOf, breeds } from '../src/dog-body.js'
import { coats } from '../src/dog-coat.js'

const light = { detail: 'light' }, kinds = Object.keys(breeds)
const near = (a, b, e = 1e-5) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`)
const boxOf = ({ root }) => { root.updateMatrixWorld(true); return new Box3().setFromObject(root, true) }
const placesOf = ({ joints }) => Object.fromEntries(Object.entries(joints).map(([name, joint]) => [name, joint.getWorldPosition(new Vector3())]))
/** Every vertex of a skinned part, where it is now. */
function skinOf({ root }, name) {
  root.updateMatrixWorld(true)
  const mesh = root.getObjectByName(name), out = []
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) out.push(mesh.getVertexPosition(i, new Vector3()))
  return out
}

test('every breed is one closed skin that is the same on both sides', () => {
  for (const breed of kinds) for (const coarse of [1.6, 2.8]) {
    const { position, index, normal } = bodyOf(breed, coarse), edges = new Set()
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) edges.add(index[i + k]*1e6 + index[i + (k + 1) % 3])
    for (const e of edges) assert.ok(edges.has(e % 1e6*1e6 + Math.floor(e/1e6)), breed + ' has a hole')
    // The skin is one piece: every corner can be reached from the first.
    const next = new Map()
    for (const e of edges) { const a = Math.floor(e/1e6); if (!next.has(a)) next.set(a, []); next.get(a).push(e % 1e6) }
    const seen = new Set([index[0]]), queue = [index[0]]
    while (queue.length) for (const b of next.get(queue.pop())) if (!seen.has(b)) { seen.add(b); queue.push(b) }
    assert.equal(seen.size, next.size, breed + ' has a loose part')
    let sum = 0
    for (let i = 0; i < position.length; i += 3) sum += position[i]
    near(sum, 0, 1e-6)
    assert.ok(normal.every(Number.isFinite))
  }
})

test('nothing goes below the ground and the body rests on it in every pose', () => {
  for (const breed of kinds) for (const pose of Object.keys(poses)) {
    const made = dog({ breed, pose, ...light }), { min, max } = boxOf(made)
    near(min.y, 0)
    // The paws, and in the low poses also the rump or the belly, are down.
    const at = placesOf(made), h = made.withers
    for (const [name, p] of Object.entries(at)) if (/Paw/.test(name)) assert.ok(p.y < .09*h, `${breed} ${pose} ${name} at ${p.y}`)
    if (pose !== 'standing') assert.ok(Math.min(...[...skinOf(made, 'Coat'), ...skinOf(made, 'Fur')].filter(p => p.z < at.Chest.z && Math.abs(p.x) < .1*h).map(p => p.y)) < .02*h, breed + ' ' + pose + ' floats')
    // The back is as high as stated. The curled tail of the spitz passes above it.
    if (pose === 'standing') near(skinOf(made, 'Coat').filter(p => Math.abs(p.z - at.Chest.z) < .1*h && Math.abs(p.x) < .1*h && p.y < 1.1*h).reduce((top, p) => Math.max(top, p.y), 0), h, .08*h)
    assert.ok(max.y < 2*h)
  }
})

test('the breeds differ in size, build, ears and tail', () => {
  const height = b => breeds[b].withers, length = b => breeds[b].trunk.at(-1)[0] - breeds[b].trunk[0][0]
  assert.ok(length('dachshund') > 1.6*height('dachshund'))
  assert.ok(length('whippet') < height('whippet'))
  assert.ok(height('labrador') > height('whippet') && height('whippet') > height('beagle') && height('beagle') > height('spitz') && height('spitz') > height('dachshund'))
  assert.equal(new Set(kinds.map(b => breeds[b].coat)).size, kinds.length)
  const at = breed => placesOf(dog({ breed, ...light }))
  assert.ok(at('spitz').EarTipLeft.y > at('spitz').EarLeft.y && at('beagle').EarTipLeft.y < at('beagle').EarLeft.y)
  assert.ok(at('spitz').Tail6.z > at('spitz').Tail3.z && at('whippet').Tail6.y < at('whippet').Tail1.y)
})

test('a walking dog keeps two feet still while the other two step', () => {
  for (const breed of kinds) {
    const made = dog({ breed, ...light }), h = made.withers, feet = ['FrontPawLeft', 'FrontPawRight', 'HindPawLeft', 'HindPawRight']
    const stepped = new Set()
    let before, changes = 0
    for (let travel = 1.2*h; travel < 2.6*h; travel += .02*h) {
      made.setPose({ travel })
      const now = placesOf(made)
      if (before) {
        const still = feet.filter(f => Math.abs(now[f].z - before[f].z + .02*h) < .004*h && Math.abs(now[f].y - before[f].y) < .002*h)
        // The pairs change places twice in a stride.
        if (still.length < 2) changes++
        else for (const f of feet) if (!still.includes(f)) stepped.add(f)
      }
      before = now
    }
    assert.ok(changes <= 3, breed + ' slides')
    assert.equal(stepped.size, 4)
  }
})

test('poses depend only on the state and meet no jump on the way up', () => {
  const made = dog(light)
  const whole = state => { made.setPose(state); return Object.values(placesOf(made)).flatMap(p => p.toArray()) }
  const state = { hips: .4, chest: .7, look: .5, wag: .3, jaw: .4, travel: .2 }, first = whole(state)
  whole({ hips: 0, chest: 0, look: 0 })
  assert.deepEqual(whole(state), first)
  let last
  for (let i = 0; i <= 300; i++) {
    const t = i/100, now = whole({ look: Math.min(1, t), chest: Math.min(1, Math.max(0, t - 1)), hips: Math.max(0, t - 2) })
    if (last) assert.ok(Math.max(...now.map((v, k) => Math.abs(v - last[k]))) < .02, 'jump at ' + t)
    last = now
  }
})

test('the jaw, lids, ears and tail move alone', () => {
  const made = dog(light), still = placesOf(made)
  const moved = state => { made.setPose(state); const now = placesOf(made); return Object.keys(now).filter(name => now[name].distanceTo(still[name]) > 1e-6) }
  const quaternion = name => made.joints[name].quaternion.toArray()
  const closed = quaternion('Jaw'), awake = quaternion('UpperLidLeft')
  assert.deepEqual(moved({ jaw: 1 }), [])
  assert.notDeepEqual(quaternion('Jaw'), closed)
  assert.deepEqual(moved({ eyes: 0 }), [])
  assert.notDeepEqual(quaternion('UpperLidLeft'), awake)
  assert.ok(moved({ wag: .5 }).every(name => /^Tail/.test(name)))
  assert.ok(moved({ ears: 1 }).every(name => /^EarTip/.test(name)))
  // Raised ears come forward, whether they hang or stand.
  for (const breed of kinds) {
    const d = dog({ breed, ...light }), z = placesOf(d).EarTipLeft.z
    d.setPose({ ears: 1 })
    assert.ok(placesOf(d).EarTipLeft.z > z, breed)
  }
  // A dog that is made with an open mouth stays that way.
  const open = dog({ mouth: 1, ...light })
  open.setPose({ wag: .2 })
  assert.notDeepEqual(open.joints.Jaw.quaternion.toArray(), closed)
})

test('the light version is much lighter and keeps the named parts', () => {
  const count = ({ root }) => { let sum = 0; root.traverse(m => { if (m.isMesh) sum += (m.geometry.index ?? m.geometry.attributes.position).count/3 }); return sum }
  const names = ({ root }) => { const list = []; root.traverse(m => { if (m.isMesh) list.push(m.name) }); return list.sort() }
  const full = dog(), small = dog(light)
  assert.ok(count(full) < 60000 && count(small) < 16000, count(full) + ' and ' + count(small))
  assert.deepEqual(names(small), names(full))
  assert.ok(!names(dog({ collar: 'none', ...light })).some(name => /Collar|Tag/.test(name)))
})

test('dogs refuse what they do not know', () => {
  for (const bad of [{ bogus: 1 }, { breed: 'cat' }, { breed: 'toString' }, { breed: null }, { coat: 'plaid' }, { size: .69 }, { size: NaN }, { size: '1' }, { pose: 'flying' }, { collar: 'gold' }, { mouth: 1.1 }, { detail: 'low' }]) {
    assert.throws(() => dog(bad), RangeError, JSON.stringify(bad))
  }
  const { setPose } = dog(light)
  for (const bad of [{ legs: 1 }, { look: NaN }]) assert.throws(() => setPose(bad), RangeError)
  for (const coat of Object.keys(coats)) dog({ coat, ...light })
  near(dog({ size: 1.3, ...light }).withers, .481)
})

test('saved dogs reload with their skeleton, pose and hair', async () => {
  for (const [file, options] of [['beagle', {}], ['sleeping-spitz', { breed: 'spitz', pose: 'sleeping', collar: 'teal' }]]) {
    const { scene, meshes, bounds } = await inspect(readFileSync(new URL(`../examples/${file}.glb`, import.meta.url)))
    near(bounds.min.y, 0)
    const at = placesOf(dog(options))
    for (const [name, p] of Object.entries(at)) assert.ok(scene.getObjectByName(name).getWorldPosition(new Vector3()).distanceTo(p) < 1e-5, name)
    const coat = meshes.find(m => m.name === 'Coat')
    assert.ok(coat.isSkinnedMesh && coat.material.map && coat.material.normalMap && coat.geometry.attributes.color)
  }
})

test('the seated Spitz keeps its curl outside the back throughout live and saved wags', async () => {
  installCanvas()
  for (const detail of ['full', 'light']) {
    const options = { breed: 'spitz', collar: 'teal', pose: 'sitting', detail }
    const made = dog(options)
    const bytes = await new GLTFExporter().parseAsync(made.root, { binary: true })
    const { scene, problems } = await inspect(new Uint8Array(bytes))
    assert.deepEqual(problems, [])
    for (const model of [made, { root: scene }]) {
      const { root } = model, mesh = root.getObjectByName('Coat')
      const { position, skinIndex } = mesh.geometry.attributes
      const wag = animations('dog', options, model).find(a => a.name === 'Wag tail')
      // A separating plane parallel to the seated back. Skip the first two
      // segments where the continuous skin blends into the rump.
      const outward = new Vector3(0, Math.cos(1), -Math.sin(1)), v = new Vector3()
      const back = [], curl = []
      for (let i = 0; i < position.count; i++) {
        const name = mesh.skeleton.bones[skinIndex.getX(i)].name
        if (/^Tail[3-6]$/.test(name)) curl.push(i)
        if (/Hips|Loin|Chest|Thigh/.test(name)) back.push(i)
      }
      assert.ok(back.length && curl.length)
      const point = name => root.getObjectByName(name).getWorldPosition(new Vector3())
      const base = point('Tail1'), tip = point('Tail6')
      const projection = i => mesh.getVertexPosition(i, v).dot(outward)
      for (let frame = 0; frame <= 24; frame++) {
        wag.sample(frame * 2 * Math.PI / (24 * 9))
        root.updateMatrixWorld(true)
        near(point('Tail1').distanceTo(base), 0)
        const gap = Math.min(...curl.map(projection)) - Math.max(...back.map(projection))
        assert.ok(gap > .005, detail + ' clearance at frame ' + frame + ': ' + gap)
        assert.ok(point('Tail6').y > point('Tail3').y)
        if (frame === 6) assert.ok(Math.abs(point('Tail3').x) + Math.abs(point('Tail6').x) > .01)
      }
      wag.sample(Math.PI / 6)
      wag.reset()
      near(point('Tail6').distanceTo(tip), 0)
    }
  }
})
