import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { installCanvas } from '../tools/node-canvas.js'
import { inspect } from '../ci/glb.js'
import { animations } from '../site/playback.js'
import { cat, catSteps, motions, poses, standing } from '../src/cat.js'
import { ages, bodyOf, breeds, partsOf } from '../src/cat-body.js'
import { coats } from '../src/cat-coat.js'
import { catSkinSteps, jointNames } from '../src/cat-skin.js'
import { bodySteps } from '../src/four-legs-body.js'
import { drain } from '../src/steps.js'

const light = { detail: 'light' }, kinds = Object.keys(breeds).flatMap(breed => Object.keys(ages).map(age => ({ breed, age })))
const near = (a, b, e = 1e-5) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`)
const boxOf = ({ root }) => { root.updateMatrixWorld(true); return new Box3().setFromObject(root, true) }
const placesOf = ({ root, joints }) => { root.updateMatrixWorld(true); return Object.fromEntries(Object.entries(joints).map(([name, joint]) => [name, joint.getWorldPosition(new Vector3())])) }
const triangles = ({ root }) => { let sum = 0; root.traverse(m => { if (m.isMesh) sum += (m.geometry.index ?? m.geometry.attributes.position).count/3 }); return sum }

test('every cat and kitten is one closed skin that is the same on both sides', () => {
  for (const kind of kinds) for (const coarse of [1.6, 2.8]) {
    const name = Object.values(kind).join(' ') + ' ' + coarse, { position, index, normal } = drain(bodySteps({ partsOf }, bodyOf(kind), coarse)), edges = new Set(), next = new Map()
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) edges.add(index[i + k]*1e6 + index[i + (k + 1) % 3])
    for (const e of edges) {
      const a = Math.floor(e/1e6)
      assert.ok(edges.has(e % 1e6*1e6 + a), name + ' has a hole')
      if (!next.has(a)) next.set(a, [])
      next.get(a).push(e % 1e6)
    }
    const seen = new Set([index[0]]), queue = [index[0]]
    while (queue.length) for (const b of next.get(queue.pop())) if (!seen.has(b)) { seen.add(b); queue.push(b) }
    assert.equal(seen.size, next.size, name + ' has a loose part')
    let sum = 0
    for (let i = 0; i < position.length; i += 3) sum += position[i]
    near(sum, 0, 1e-6)
    assert.ok(normal.every(Number.isFinite))
  }
})

test('cats rest on the ground, and a kitten is half the height of its breed', () => {
  for (const kind of kinds) {
    const made = cat({ ...kind, ...light }), name = Object.values(kind).join(' ')
    for (const [pose, state] of Object.entries(poses)) {
      made.setPose({ ...standing, ...state })
      const { min, max } = boxOf(made)
      // The tail of a long-haired cat may brush a little lower than the skin it was measured by.
      assert.ok(Math.abs(min.y) < (state.climb || state.held ? .03 : .004), `${name} ${pose} at ${min.y}`)
      // A mesh outside its box would be left out of the picture.
      made.root.traverse(m => { if (m.isSkinnedMesh) assert.ok(m.boundingBox.clone().expandByScalar(1e-6).containsBox(new Box3().setFromObject(m, true)), `${name} ${pose} leaves the box of ${m.name}`) })
      // The climbing cat holds a wall at Z = 0.
      if (state.climb) assert.ok(max.z < .004 && max.z > -.02, `${name} is ${max.z} from the wall`)
    }
    if (kind.age === 'kitten') { const grown = cat({ breed: kind.breed, ...light }).withers; assert.ok(made.withers < .5*grown && made.withers > .3*grown, name + ' ' + made.withers) }
  }
  near(cat({ size: 1.3, ...light }).withers, 1.3*cat(light).withers)
})

test('a walking and a running cat keep a standing paw where it is', () => {
  const made = cat(light), feet = ['FrontPawLeft', 'FrontPawRight', 'HindPawLeft', 'HindPawRight'], h = made.withers
  for (const run of [0, 1]) {
    const stride = made.stride(run), stood = new Set(), steps = 100
    let before
    for (let i = 0; i <= steps; i++) {
      made.setPose({ run, strides: 1 + i/steps })
      const now = placesOf(made)
      for (const f of feet) if (before && Math.hypot(now[f].z - before[f].z + stride/steps, now[f].y - before[f].y) < .012*h*(1 + 2*run)) stood.add(f)
      before = now
    }
    assert.deepEqual([...stood].sort(), feet.toSorted(), run ? 'runs' : 'walks')
  }
})

test('the cat curls into a ring, lifts a paw to its mouth, and turns each ear by itself', () => {
  const made = cat(light), h = made.withers, at = state => { made.setPose({ ...standing, ...state }); return placesOf(made) }
  const up = at({}), ring = at(poses.sleeping), wash = at(poses.grooming), ear = made.joints.EarLeft.quaternion.clone()
  assert.ok(up.Head.distanceTo(up.Hips) > h && ring.Head.distanceTo(ring.Hips) < .8*h, 'the head comes to the hips')
  assert.ok(wash.FrontPawRight.distanceTo(wash.Head) < .5*h && wash.FrontPawLeft.y < .1*h, 'one paw is at the mouth and the other stands')
  at({ earLeft: .6 })
  assert.ok(made.joints.EarLeft.quaternion.angleTo(ear) > .3)
  const right = made.joints.EarRight.quaternion.clone()
  at({})
  near(made.joints.EarRight.quaternion.angleTo(right), 0, 1e-6)
  const tail = at({ tail: 1 })
  assert.ok(tail.Tail6.y > up.Tail6.y + .5*h, 'the tail stands up')
  // No jump on the way into the ring.
  let last
  for (let i = 0; i <= 200; i++) {
    const now = Object.values(at({ hips: 0, chest: 0, curl: i/200 }))
    if (last) assert.ok(Math.max(...now.map((p, k) => p.distanceTo(last[k]))) < .1*h, 'jump at ' + i)
    last = now
  }
})

test('motions loop without a jump, play in the Studio and stay in the file', async () => {
  installCanvas()
  const { scene, animations: clips } = await inspect(readFileSync(new URL('../examples/tabby-cat.glb', import.meta.url)))
  assert.deepEqual(clips.map(clip => clip.name), Object.keys(motions))
  const made = cat(), at = placesOf(made), mixer = new AnimationMixer(scene)
  for (const [name, p] of Object.entries(at)) assert.ok(scene.getObjectByName(name).getWorldPosition(new Vector3()).distanceTo(p) < 1e-5, name)
  for (const clip of clips) {
    const [seconds, state, loop] = motions[clip.name], turns = o => Object.keys(made.joints).map(name => o.getObjectByName(name).quaternion.clone())
    near(clip.duration, seconds)
    // The file moves like the live cat, between the keys as well.
    mixer.stopAllAction()
    const action = mixer.clipAction(clip).play()
    for (const t of [0, .3, .62]) {
      mixer.setTime(t*seconds)
      made.setPose({ ...standing, ...state(t) })
      const live = turns(made.root)
      assert.ok(turns(scene).every((q, i) => q.angleTo(live[i]) < .2), clip.name + ' at ' + t)
    }
    action.stop()
    if (loop) {
      made.setPose({ ...standing, ...state(0) })
      const first = turns(made.root)
      made.setPose({ ...standing, ...state(1) })
      assert.ok(turns(made.root).every((q, i) => q.angleTo(first[i]) < 1e-5), clip.name + ' jumps as it starts again')
    }
  }
  const list = animations('cat', {}, made)
  assert.deepEqual(list.map(item => item.name), Object.keys(motions))
  made.setPose({})
  const rest = Object.values(placesOf(made))
  for (const item of list) { item.sample(.7); item.reset(); assert.ok(Object.values(placesOf(made)).every((p, i) => p.distanceTo(rest[i]) < 1e-9), item.name) }
})

test('both levels share a skeleton, and every cat suits a phone', () => {
  for (const kind of kinds) {
    const small = cat({ ...kind, ...light, meshes: 'merged' }), names = []
    assert.ok(triangles(small) < 21000, Object.values(kind).join(' ') + ' has ' + triangles(small))
    small.root.traverse(m => { if (m.isMesh) names.push(m.name) })
    assert.deepEqual(names, ['Coat', 'Parts'])
    assert.deepEqual(Object.keys(small.joints), jointNames)
  }
  for (const breed of ['shorthair', 'maine-coon']) assert.ok(triangles(cat({ breed })) < 72000)
  const bare = cat({ breed: 'sphynx', ...light })
  assert.ok(!bare.root.getObjectByName('Fur'), 'a hairless cat has no hair')
})

test('a cat made in steps or with a skin from a worker is the same cat', () => {
  const partsIn = root => { const out = []; root.traverse(m => m.geometry && out.push([m.name, Object.entries(m.geometry.attributes).map(([name, a]) => [name, a.array]), m.geometry.index?.array])); return out }
  const options = { breed: 'siamese', age: 'kitten', motions: 'all', ...light }, whole = cat(options), skin = structuredClone(drain(catSkinSteps(options)))
  assert.deepEqual(partsIn(drain(catSteps(options, () => true)).root), partsIn(whole.root))
  assert.deepEqual(partsIn(drain(catSteps(options, undefined, skin)).root), partsIn(whole.root))
  assert.throws(() => catSteps({ ...options, age: 'adult' }, undefined, skin).next(), /Expected the skin/)
  for (const file of ['cat-skin.js', 'cat-body.js']) assert.doesNotMatch(readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), /from 'three/)
})

test('cats refuse what they do not know and take every coat', () => {
  for (const bad of [{ breed: 'beagle' }, { age: 'old' }, { coat: 'plaid' }, { eyes: 'red' }, { pose: 'flying' }, { motions: 'walk' }, { size: 2 }, { bogus: 1 }]) assert.throws(() => cat(bad), RangeError, JSON.stringify(bad))
  assert.throws(() => cat(light).setPose({ fly: 1 }), RangeError)
  for (const coat of Object.keys(coats)) cat({ coat, ...light })
})
