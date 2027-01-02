import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, DoubleSide, Raycaster, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { installCanvas } from '../tools/node-canvas.js'
import { inspect } from '../ci/glb.js'
import { animations } from '../site/playback.js'
import { cat, catSteps, motions, poses, standing } from '../src/cat.js'
import { ages, bodyOf, breeds, partsOf } from '../src/cat-body.js'
import { coats } from '../src/cat-coat.js'
import { catSkinSteps, jointNames } from '../src/cat-skin.js'
import { dog, poses as dogPoses } from '../src/dog.js'
import { breeds as dogs } from '../src/dog-body.js'
import { bodySteps } from '../src/four-legs-body.js'
import { drain } from '../src/steps.js'
import { faceOf, kittens, portraits, profiles, sideOf } from '../tools/cat-face.js'

const light = { detail: 'light' }, kinds = Object.keys(breeds).flatMap(breed => Object.keys(ages).map(age => ({ breed, age })))
const near = (a, b, e = 1e-5) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`)
const boxOf = ({ root }) => { root.updateMatrixWorld(true); return new Box3().setFromObject(root, true) }
const placesOf = ({ root, joints }) => { root.updateMatrixWorld(true); return Object.fromEntries(Object.entries(joints).map(([name, joint]) => [name, joint.getWorldPosition(new Vector3())])) }
const triangles = ({ root }) => { let sum = 0; root.traverse(m => { if (m.isMesh) sum += (m.geometry.index ?? m.geometry.attributes.position).count/3 }); return sum }

test('every cat and kitten is one closed skin that is the same on both sides', () => {
  for (const kind of kinds) for (const coarse of [1.6, 2.8, 5]) {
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
      // The tail of a long-haired cat may brush a little lower than the skin it was measured by, which lies less than half a centimetre up.
      assert.ok(Math.abs(min.y) < (state.climb || state.held ? .03 : .005), `${name} ${pose} at ${min.y}`)
      // A mesh outside its box would be left out of the picture.
      made.root.traverse(m => { if (m.isSkinnedMesh) assert.ok(m.boundingBox.clone().expandByScalar(1e-6).containsBox(new Box3().setFromObject(m, true)), `${name} ${pose} leaves the box of ${m.name}`) })
      // The climbing cat holds a wall at Z = 0.
      if (state.climb) assert.ok(max.z < .005 && max.z > -.02, `${name} is ${max.z} from the wall`)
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
    made.setPose({ run, strides: 7.3, halt: 1 })
    const still = placesOf(made)
    made.setPose({ run })
    for (const [name, p] of Object.entries(placesOf(made))) assert.ok(p.distanceTo(still[name]) < 1e-6, 'halts in the middle of a stride')
  }
})

const paws = ['HindPawRight', 'FrontPawRight', 'HindPawLeft', 'FrontPawLeft']
/** Walks one stride over the ground, and finds when each paw lands, for how much of the stride it stays down and how far it slips. */
function footfalls(made, state, place = s => made.setPose({ ...standing, ...state, strides: 1 + s })) {
  const steps = 200, stride = made.stride(state.run), { root } = made, tracks = paws.map(() => []), bend = (state.veer ?? 0)/steps
  root.position.set(0, 0, 0); root.rotation.y = 0
  for (let i = 0; i < 2*steps; i++) {
    place(i/steps % 1)
    const now = placesOf(made)
    paws.forEach((paw, k) => tracks[k].push(now[paw]))
    root.rotation.y += bend/2
    root.position.x += Math.sin(root.rotation.y)*stride/steps
    root.position.z += Math.cos(root.rotation.y)*stride/steps
    root.rotation.y += bend/2
  }
  root.position.set(0, 0, 0); root.rotation.y = 0
  return Object.fromEntries(tracks.map((track, k) => {
    const floor = Math.min(...track.map(p => p.y)) + .00005, down = track.map(p => p.y < floor)
    let lands = down.findIndex((on, i) => i && on && !down[i - 1]), slip = 0, share = 0
    for (let i = lands; down[i]; i++) { share++; slip = Math.max(slip, Math.hypot(track[i].x - track[lands].x, track[i].z - track[lands].z)) }
    return [paws[k], { lands: lands/steps % 1, share: share/steps, slip }]
  }))
}

test('a cat walks in four beats, trots on diagonals and gallops, and a planted paw stays put', () => {
  for (const kind of [{}, { breed: 'maine-coon' }, { breed: 'persian' }, { age: 'kitten' }]) {
    const made = cat({ ...kind, detail: 'distant' }), name = JSON.stringify(kind), late = (feet, a, b) => (feet[a].lands - feet[b].lands + 1.5) % 1 - .5
    for (const [gait, state, side, ahead, fore, hind] of [
      ['walk', { run: 0 }, .5, .2, .6, .55], ['stalk', { run: 0, crouch: 1 }, .5, .25, .6, .55], ['trot', { run: .5 }, .5, .5, .42, .42], ['turn', { run: 0, veer: .8 }, .5, .2, .6, .55], ['gallop', { run: 1 }, .08, .5, .25, .25]
    ]) {
      const feet = footfalls(made, state), what = `${name} ${gait}`
      for (const paw of paws) {
        assert.ok(feet[paw].slip < .002, `${what}: ${paw} slips ${feet[paw].slip}`)
        assert.ok(Math.abs(feet[paw].share - (paw.startsWith('F') ? fore : hind)) < .07, `${what}: ${paw} bears weight for ${feet[paw].share}`)
      }
      // The other hind foot, and the front foot on the same side as the hind foot.
      assert.ok(Math.abs(Math.abs(late(feet, 'HindPawLeft', 'HindPawRight')) - side) < .03, `${what}: the hind feet land ${late(feet, 'HindPawLeft', 'HindPawRight')} apart`)
      assert.ok(Math.abs(Math.abs(late(feet, 'FrontPawRight', 'HindPawRight')) - ahead) < .04, `${what}: a front foot lands ${late(feet, 'FrontPawRight', 'HindPawRight')} after the hind foot`)
    }
    // No jump on the way from a walk to a gallop.
    let last
    for (let i = 0; i <= 200; i++) { made.setPose({ run: i/200, strides: 1.3 }); const now = Object.values(placesOf(made)); if (last) assert.ok(Math.max(...now.map((p, k) => p.distanceTo(last[k]))) < .06*made.withers, name + ' jumps at ' + i/200); last = now }
  }
  // A walkway study of 18 cats found strides of .45 to .49 m that take .76 to .84 s (doi 10.1186/1746-6148-9-129).
  const made = cat(light), [seconds] = motions.Walk
  assert.ok(made.stride() > .44 && made.stride() < .5 && seconds > .75 && seconds < .85)
  assert.ok(made.stride(.5)/motions.Trot[0] > 1 && made.stride(1)/motions.Run[0] > 2)
})

test('the whole body of a cat takes part in its walk, and the head glides', () => {
  const made = cat({ detail: 'distant' }), seen = {}, add = (key, v) => { const r = seen[key] ??= [Infinity, -Infinity]; r[0] = Math.min(r[0], v); r[1] = Math.max(r[1], v) }, blades = []
  for (let i = 0; i < 100; i++) {
    made.setPose({ strides: 1 + i/100 })
    const now = placesOf(made), ribs = made.joints.Chest.worldToLocal(now.ShoulderLeft.clone())
    for (const name of ['Hips', 'Chest', 'Head', 'Tail3', 'Tail6']) for (const axis of ['x', 'y']) add(name + axis, now[name][axis])
    add('blade', ribs.z); blades.push(ribs.y)
  }
  const span = key => seen[key][1] - seen[key][0], h = made.withers
  assert.ok(span('blade') > .1*h, 'the shoulder blade glides')
  assert.ok(span('Hipsx') > .03*h && span('Chesty') > .014*h && span('Tail6x') > 1.5*span('Tail3x'), 'the weight shifts and the tail follows: ' + ['Hipsx', 'Chesty', 'Tail3x', 'Tail6x'].map(span))
  assert.ok(span('Headx') < .01*h && span('Heady') < .015*h, `the head moves ${span('Headx')} and ${span('Heady')}`)
  // The blade is highest while its paw bears weight, and the paw is down from .7 to 1.3 strides.
  assert.ok(blades.indexOf(Math.max(...blades)) < 30 || blades.indexOf(Math.max(...blades)) > 70)
})

test('a sleeping cat rests on its side at every detail level', () => {
  for (const detail of ['full', 'light', 'distant']) {
    const { root } = cat({ detail, pose: 'sleeping' })
    root.updateMatrixWorld(true)
    const floor = { Hips: Infinity, Chest: Infinity }, point = new Vector3()
    root.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return
      const { skinIndex, skinWeight } = mesh.geometry.attributes
      for (let i = 0; i < skinIndex.count; i++) {
        let j = 0
        for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k
        const name = mesh.skeleton.bones[skinIndex.getComponent(i, j)].name
        if (Object.hasOwn(floor, name)) floor[name] = Math.min(floor[name], mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y)
      }
    })
    for (const [part, y] of Object.entries(floor)) assert.ok(Math.abs(y) < .01, detail + ' ' + part + ' at ' + y)
  }
})

test('a cat lies down and rolls up without sinking into the floor', () => {
  for (const kind of [{}, { breed: 'persian' }, { age: 'kitten' }]) {
    const made = cat({ ...kind, ...light })
    for (const name of ['Sit', 'Curl up', 'Pounce', 'Stretch']) for (let i = 0; i <= 24; i++) {
      made.setPose({ ...standing, ...motions[name][1](i/24) })
      const { y } = boxOf(made).min
      assert.ok(y > -.012, `${JSON.stringify(kind)} ${name} at ${i/24} goes to ${y}`)
    }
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

test('a cat eats from the ground, swats, pounces and looks up from where it stands', () => {
  const paws = ['FrontPawLeft', 'FrontPawRight', 'HindPawLeft', 'HindPawRight']
  for (const kind of kinds) {
    const made = cat({ ...kind, detail: 'distant' }), h = made.withers, name = Object.values(kind).join(' '), at = state => { made.setPose({ ...standing, ...state }); return { ...placesOf(made), nose: made.nose(), low: boxOf(made).min.y } }
    for (const hips of [0, 1]) {
      const rest = at({ hips }), eats = at({ hips, eat: 1 })
      assert.ok(eats.nose.y > .01*h && eats.nose.y < .2*h, `${name} holds its nose ${eats.nose.y/h} above the ground`)
      // The tail of a long-haired cat and the chin may brush the ground.
      assert.ok(eats.low > -.035*h, `${name} goes ${eats.low/h} below the ground`)
      for (const paw of paws) assert.ok(eats[paw].distanceTo(rest[paw]) < .12*h, `${name} moves its ${paw} as it eats`)
      const swats = at({ hips, swat: 1 })
      assert.ok(swats.FrontPawLeft.y > rest.FrontPawLeft.y + .15*h && swats.FrontPawLeft.z > rest.FrontPawLeft.z + .3*h, name + ' reaches out')
      for (const paw of paws.slice(1)) assert.ok(swats[paw].distanceTo(rest[paw]) < 1e-6, name + ' stands on the others')
      const up = at({ hips, nod: -.5 }), down = at({ hips, nod: .5 })
      assert.ok(up.nose.y > rest.nose.y + .1*h && down.nose.y < rest.nose.y - .1*h && up.Chest.distanceTo(rest.Chest) < 1e-6, name + ' looks up and down')
    }
    const rest = at({}), leaps = at({ pounce: 1 })
    for (const paw of paws.slice(0, 2)) assert.ok(leaps[paw].y > rest[paw].y + .2*h, name + ' lifts its front')
    for (const paw of paws.slice(2)) assert.ok(leaps[paw].distanceTo(rest[paw]) < .05*h, name + ' stands on its hind paws')
  }
})

test('a distant cat or dog is one plain draw that moves like the others', () => {
  for (const [make, kind] of [...kinds.map(kind => [cat, kind]), ...['labrador', 'spitz'].filter(breed => dogs[breed]).map(breed => [dog, { breed }])]) {
    const made = make({ ...kind, detail: 'distant' }), meshes = [], name = Object.values(kind).join(' ')
    made.root.traverse(m => { if (m.isMesh) meshes.push(m) })
    assert.equal(meshes.length, 1, name)
    assert.ok(!meshes[0].material.map && !meshes[0].geometry.attributes.uv, name + ' needs no picture')
    assert.ok(triangles(made) < 8000, `${name} has ${triangles(made)}`)
    const other = make({ ...kind, ...light }), [a, b] = [boxOf(made), boxOf(other)]
    if (make === cat) assert.ok(a.min.distanceTo(b.min) < .2*made.withers && a.max.distanceTo(b.max) < .2*made.withers, name + ' has the same size')
  }
})

test('no bone turns past what a GLB allows, in any breed, pose or step', async () => {
  const over = made => Object.entries(made.joints).filter(([, joint]) => joint.quaternion.toArray().some(x => Math.abs(x) > 1)).map(([name]) => name)
  const all = [...kinds.map(kind => [cat, kind, poses]), ...Object.keys(dogs).map(breed => [dog, { breed }, dogPoses])]
  for (const [make, kind, ways] of all) for (const pose of Object.keys(ways)) {
    const made = make({ ...kind, pose, detail: 'distant' }), name = Object.values(kind).join(' ') + ' ' + pose
    assert.deepEqual(over(made), [], name)
    if (pose === 'standing') for (let i = 1; i < 12; i++) { made.setPose(make === cat ? { run: i/12, strides: i/12 } : { travel: made.withers*i/6 }); assert.deepEqual(over(made), [], `${name} at ${i}/12`) }
    // These two went past one in the last digit, and a strict reader turned the file away.
    if (kind.breed === 'siamese' && kind.age === 'adult' && /standing|carried/.test(pose)) {
      installCanvas()
      assert.deepEqual((await inspect(new Uint8Array(await new GLTFExporter().parseAsync(made.root, { binary: true })))).problems, [], name)
    }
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
    if (clip.name === 'Curl up') for (let i = 0; i < 48; i++) {
      mixer.setTime(seconds*i/48)
      scene.updateMatrixWorld(true)
      const y = new Box3().setFromObject(scene, true).min.y
      assert.ok(y > -.012, 'exported cat at ' + i/48 + ' goes to ' + y)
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

test('each measured breed has the face that was read from photographs', () => {
  for (const [age, set] of Object.entries({ adult: portraits, kitten: kittens })) for (const [breed, portrait] of Object.entries(set)) {
    const face = faceOf({ breed, age })
    for (const [name, want] of Object.entries(portrait)) assert.ok(Math.abs(face[name]/want - 1) < .1, `${breed} ${age}: ${name} is ${face[name]}, not ${want}`)
  }
})

test('a Norwegian is shorter and higher on its legs than a Maine Coon', () => {
  const long = breed => { const { trunk, withers } = bodyOf({ breed }); return (trunk.at(-1)[0] - trunk[0][0])/withers }
  assert.ok(long('norwegian') < .85*long('maine-coon'), `${long('norwegian')} and ${long('maine-coon')}`)
})

test('the long coat of a Persian leaves its eyes free and hides its throat', () => {
  const { root, joints } = cat({ breed: 'persian', meshes: 'parts' }), ray = new Raycaster(), fur = root.getObjectByName('Fur'), coat = root.getObjectByName('Coat'), v = new Vector3()
  root.updateMatrixWorld(true)
  const eye = joints.UpperLidLeft.getWorldPosition(new Vector3())
  let over = 0
  for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { ray.set(new Vector3(eye.x + i*.0018, eye.y + j*.0015, eye.z + .3), new Vector3(0, 0, -1)); if (ray.intersectObject(fur, false).some(hit => hit.point.z > eye.z)) over++ }
  assert.ok(over < 2, `hair lies over ${over} of 35 places in the eye`)
  // Under the chin the bib stands nearly as far forward as the face, where the throat of a short coat lies deep behind it.
  const skin = Array.from({ length: coat.geometry.attributes.position.count }, (_, i) => coat.getVertexPosition(i, v).applyMatrix4(coat.matrixWorld).clone()), front = list => Math.max(...list.map(p => p.z)), y = joints.Jaw.getWorldPosition(new Vector3()).y - .04
  const behind = front(skin) - front(skin.filter(p => Math.abs(p.y - y) < .004))
  assert.ok(behind < .06, `the bib lies ${behind} behind the nose`)
})

test('a Maine Coon has a coat in layers: short on the back and long on the belly and the tail', () => {
  const lengths = breed => {
    const { root, withers } = cat({ breed, meshes: 'parts' }), { position } = root.getObjectByName('Fur').geometry.attributes, at = i => new Vector3().fromBufferAttribute(position, i), found = { back: [], belly: [], tail: [] }
    for (let i = 0; i < position.count; i += 3) {
      const a = at(i), y = a.y/withers, z = a.z/withers, place = z < -1 ? 'tail' : Math.abs(z) > .3 ? '' : y > .9 ? 'back' : y > .35 && y < .55 && Math.abs(a.x) < .2*withers ? 'belly' : ''
      if (place) found[place].push(a.distanceTo(at(i + 2))/withers)
    }
    return Object.fromEntries(Object.entries(found).map(([name, list]) => [name, list.sort((a, b) => a - b)[list.length >> 1]]))
  }
  const layered = lengths('maine-coon'), even = lengths('norwegian')
  assert.ok(layered.belly > 1.35*layered.back && layered.tail > 1.5*layered.back, JSON.stringify(layered))
  assert.ok(even.belly < 1.1*even.back, JSON.stringify(even))
})

test('each measured breed has the body that was read from photographs', () => {
  for (const [breed, profile] of Object.entries(profiles)) {
    const side = sideOf({ breed })
    for (const [name, want] of Object.entries(profile)) assert.ok(Math.abs(side[name]/want - 1) < .1, `${breed}: ${name} is ${side[name]}, not ${want}`)
  }
})

test('a Siamese is dark at the face, ears, legs and tail, and its kitten has a smaller and paler mask', () => {
  const shade = (age, pattern, when = () => true) => {
    const { skeleton, geometry } = cat({ breed: 'siamese', age, ...light }).root.getObjectByName('Coat'), { position, color, skinIndex, skinWeight } = geometry.attributes
    const at = name => skeleton.bones.findIndex(b => b.name === name), eye = new Vector3().setFromMatrixPosition(skeleton.boneInverses[at('UpperLidLeft')].clone().invert())
    let sum = 0, count = 0
    for (let i = 0; i < position.count; i++) {
      let held = 0
      for (let k = 0; k < 4; k++) if (pattern.test(skeleton.bones[skinIndex.getComponent(i, k)].name)) held += skinWeight.getComponent(i, k)
      if (held > .6 && when(position.getX(i), position.getY(i), position.getZ(i), eye)) { sum += color.getX(i); count++ }
    }
    assert.ok(count > 5, `${pattern} has ${count} points`)
    return sum/count
  }
  const cheek = (x, y, z, eye) => Math.abs(x) > eye.x*1.1 && y < eye.y - .003 && y > eye.y - .015 && z > eye.z - .012
  for (const age of ['adult', 'kitten']) {
    const body = shade(age, /^Loin$/)
    for (const dark of [/^EarTip/, /^Tail[2-5]/, /^FrontPaw/, /^HindPaw/]) assert.ok(shade(age, dark) < .4*body, `${age} ${dark}`)
  }
  assert.ok(shade('adult', /^Head$/, cheek) < .6*shade('kitten', /^Head$/, cheek))
})

test('both levels share a skeleton, and every cat suits a phone', () => {
  for (const kind of kinds) {
    const small = cat({ ...kind, ...light, meshes: 'merged' }), names = []
    assert.ok(triangles(small) < 21000, Object.values(kind).join(' ') + ' has ' + triangles(small))
    small.root.traverse(m => { if (m.isMesh) names.push(m.name) })
    assert.deepEqual(names, ['Coat', 'Parts'])
    assert.deepEqual(Object.keys(small.joints), jointNames)
  }
  for (const breed of ['shorthair', 'maine-coon']) assert.ok(triangles(cat({ breed })) < 74000)
  const bare = cat({ breed: 'sphynx', ...light })
  assert.ok(!bare.root.getObjectByName('Fur'), 'a hairless cat has no hair')
  const uv = bare.root.getObjectByName('Coat').geometry.attributes.uv.array
  assert.ok(uv.every(v => v >= 0 && v <= 1), 'every part of bare skin stays within its one map')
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

test('the distant cat covers its pupils when it blinks', () => {
  const ray = new Raycaster()
  for (const kind of kinds) {
    const made = cat({ ...kind, detail: 'distant' }), { frame } = partsOf(bodyOf(kind), 1.6), { eye, yaw, R } = frame
    for (const eyes of [0, 1]) {
      made.setPose({ eyes })
      made.root.updateMatrixWorld(true)
      // The eye and lids share one mesh. Identify the first surface by the joint it rides on.
      for (const side of [-1, 1]) for (const x of [-.3*R, 0, .3*R]) for (const y of [-.15*R, 0, .15*R]) {
        const point = z => new Vector3(...frame.on([side*(eye[0] + Math.cos(yaw)*x + Math.sin(yaw)*z), eye[1] + y, eye[2] - Math.sin(yaw)*x + Math.cos(yaw)*z])).multiplyScalar(.01)
        const from = point(2*R)
        ray.set(from, point(0).sub(from).normalize())
        const { object, face } = ray.intersectObject(made.root)[0]
        const joint = object.skeleton.bones[object.geometry.attributes.skinIndex.getX(face.a)].name
        assert.match(joint, eyes ? /^Head$/ : /Lid/, JSON.stringify({ ...kind, side, eyes, x, y, joint }))
      }
    }
  }
})

test('closed lids cover the whole eye, and open ones leave it free', () => {
  const ray = new Raycaster()
  for (const breed of Object.keys(breeds)) for (const detail of ['full', 'light']) {
    const made = cat({ breed, detail, meshes: 'parts' }), eye = made.root.getObjectByName('EyeLeft'), lids = ['UpperLidLeft', 'LowerLidLeft'].flatMap(n => made.joints[n].children.filter(m => m.isMesh))
    const seen = eyes => {
      made.setPose({ eyes }); made.root.updateMatrixWorld(true)
      const { position, normal } = eye.geometry.attributes, at = new Vector3(), out = new Vector3()
      let bare = 0
      // The pupil and the iris with its dark ring, ten of the eye's fourteen rings. The rest lies in the socket.
      for (let i = 0; i < position.count*10/14; i++) {
        at.fromBufferAttribute(position, i).applyMatrix4(eye.matrixWorld); out.fromBufferAttribute(normal, i).transformDirection(eye.matrixWorld)
        ray.set(at.clone().addScaledVector(out, .00002), out); ray.far = .01
        if (!ray.intersectObjects(lids, false).length) bare++
      }
      return bare
    }
    for (const m of lids) m.material.side = DoubleSide
    assert.equal(seen(0), 0, `${breed} ${detail} shows through its lids`)
    assert.ok(seen(1) > eye.geometry.attributes.position.count*.25, `${breed} ${detail} squints`)
  }
})

test('the lids and the skin close round the eye without a gap, in every breed', () => {
  const ray = new Raycaster(), from = new Vector3(), at = new Vector3()
  for (const kind of kinds) for (const detail of ['full', 'light']) {
    const made = cat({ ...kind, detail, meshes: 'parts' }), { frame } = partsOf(bodyOf(kind), detail === 'full' ? 1 : 1.6), { eye, R, yaw } = frame
    const meshes = ['EyeLeft', 'Coat'].map(name => made.root.getObjectByName(name)).concat(['UpperLidLeft', 'LowerLidLeft'].flatMap(name => made.joints[name].children.filter(m => m.isMesh)))
    made.root.updateMatrixWorld(true)
    for (const m of meshes) m.material.side = DoubleSide
    const world = (u, v, w, out) => out.set(...frame.on([eye[0] + Math.cos(yaw)*u + Math.sin(yaw)*w, eye[1] + v, eye[2] - Math.sin(yaw)*u + Math.cos(yaw)*w])).multiplyScalar(.01)
    for (let i = 0; i < 40; i++) for (const far of [.5, .7, .85, 1]) {
      const a = i/20*Math.PI, u = far*R*Math.cos(a), v = far*R*Math.sin(a)
      world(u, v, 2.2*R, from); world(u, v, 0, at)
      ray.set(from, at.clone().sub(from).normalize())
      const [hit] = ray.intersectObjects(meshes, false), ball = Math.sqrt(Math.max(0, 1 - far*far))
      assert.ok(hit && 2.2 - hit.distance/R*100 > ball - .3, `${Object.values(kind).join(' ')} ${detail} has a gap at ${Math.round(a*57)}°, ${far}`)
    }
  }
})

test('pupils narrow to slits or open wide, and a kitten has blue eyes until it grows up', () => {
  const dark = pupils => { const { color, position } = cat({ pupils, meshes: 'parts', ...light }).root.getObjectByName('EyeLeft').geometry.attributes, xs = Array.from({ length: position.count }, (_, i) => i).filter(i => color.getX(i) + color.getY(i) < .05 && i < position.count*4/14).map(i => position.getX(i)); return Math.max(...xs) - Math.min(...xs) }
  const [thin, usual, wide] = ['slits', 'usual', 'round'].map(dark)
  assert.ok(thin < .6*usual && usual < .4*wide, [thin, usual, wide].join())
  const tint = options => { const { color } = cat({ ...options, meshes: 'parts', ...light }).root.getObjectByName('EyeLeft').geometry.attributes, i = Math.round(color.count*6.5/14); return color.getZ(i) - color.getX(i) }
  assert.ok(tint({ age: 'kitten' }) > 0 && tint({}) < 0 && tint({ age: 'kitten', eyes: 'amber' }) < 0)
})
