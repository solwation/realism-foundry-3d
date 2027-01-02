import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Ray, Triangle, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { installCanvas } from '../tools/node-canvas.js'
import { animations } from '../site/playback.js'
import { inspect } from '../ci/glb.js'
import { dog, dogSteps, poses } from '../src/dog.js'
import { breeds, partsOf } from '../src/dog-body.js'
import { dogSkinSteps, jointNames } from '../src/dog-skin.js'
import { bodySteps } from '../src/four-legs-body.js'
import { rigOf } from '../src/four-legs-rig.js'
import { drain } from '../src/steps.js'
import { coats } from '../src/dog-coat.js'
import { solid } from '../src/implicit.js'

const light = { detail: 'light' }, kinds = Object.keys(breeds)
const bodyOf = (breed, coarse) => drain(bodySteps({ partsOf }, breeds[breed], coarse))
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

test('each breed is told apart by its outline, and keeps the proportions in its standard', () => {
  // The dog from the side as filled squares, a 24th of its height each, with its paws in the same place.
  const outline = breed => {
    const made = dog({ breed, ...light }), { withers } = made, cells = new Set()
    for (const part of ['Coat', 'Skin']) {
      const at = skinOf(made, part).map(p => [p.z/withers*24, p.y/withers*24]), faces = made.root.getObjectByName(part).geometry.index.array
      for (let i = 0; i < faces.length; i += 3) for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4 - u; v++) {
        const [a, b, c] = [at[faces[i]], at[faces[i + 1]], at[faces[i + 2]]]
        cells.add([0, 1].map(k => Math.floor((a[k]*u + b[k]*v + c[k]*(4 - u - v))/4)).join())
      }
    }
    return cells
  }
  const all = kinds.map(outline)
  for (let i = 0; i < kinds.length; i++) for (let j = 0; j < i; j++) {
    const shared = [...all[i]].filter(c => all[j].has(c)).length, alike = shared/(all[i].size + all[j].size - shared)
    assert.ok(alike < .8, `${kinds[i]} and ${kinds[j]} share ${alike.toFixed(2)} of their outline`)
  }
  // From the stop to the nose against the back of the skull to the stop, and the tail against the height.
  const face = ({ head }) => 8.8*head.muzzle/(11*head.skull), tail = ({ tail, withers }) => tail.length/withers, thick = ({ tail, withers }) => 2*tail.r[0]/withers
  near(face(breeds.spitz), 2/3, .07); near(face(breeds.beagle), .8, .1)
  assert.ok(thick(breeds.labrador) > .14 && kinds.every(b => b === 'labrador' || thick(breeds[b]) < thick(breeds.labrador)))
  assert.ok(tail(breeds.beagle) < .6 && tail(breeds.whippet) > .7)
  const { hind: { hock }, tail: whip } = breeds.whippet
  assert.ok(whip.base[0] - whip.length < hock[1], 'the tail of a whippet reaches its hock')
  const { joints, withers } = dog({ breed: 'labrador', ...light })
  near(joints.ForearmLeft.getWorldPosition(new Vector3()).y/withers, .5, .03)
  near((breeds.spitz.trunk.at(-1)[0] - breeds.spitz.trunk[0][0])/breeds.spitz.withers, 1, .03)
})

test('the coat narrows behind the ribs and the belly rises by breed', () => {
  for (const breed of kinds) for (const detail of ['full', 'light']) {
    const made = dog({ breed, detail }), coat = skinOf(made, 'Coat'), faces = made.root.getObjectByName('Coat').geometry.index.array
    const h = made.withers, elbow = placesOf(made).ForearmLeft
    // Cast up the centre line from the floor, avoiding the legs on either side.
    function underside(z) {
      const ray = new Ray(new Vector3(0, 0, z), new Vector3(0, 1, 0)), hit = new Vector3()
      let y = Infinity
      for (let i = 0; i < faces.length; i += 3) {
        if (ray.intersectTriangle(coat[faces[i]], coat[faces[i + 1]], coat[faces[i + 2]], false, hit)) y = Math.min(y, hit.y)
      }
      return y
    }
    const width = z => 2*Math.max(...coat.filter(p => Math.abs(p.z - z) < .035*h && p.y > .45*h && p.y < .93*h).map(p => p.x))
    const chest = underside(elbow.z), waist = underside(-.13*h), label = breed + ' ' + detail
    assert.ok(chest < elbow.y && waist < h && waist - chest > (breed === 'whippet' ? .19 : .06)*h, label)
    assert.ok(width(elbow.z) > width(-.12*h), label)
    if (breed === 'beagle') near(elbow.y/h, .5, .03)
    if (breed === 'dachshund') near(chest/h, 1/3, .025)
    if (breed === 'whippet') assert.ok(width(elbow.z) < .39*h, label)
    // The exposed slit between the lids stays narrower than the iris.
    const edge = lid => {
      const mesh = made.joints[lid + 'LidLeft'].children.find(m => m.isMesh), point = new Vector3()
      mesh.getVertexPosition(detail === 'full' ? 8 : 4, point)
      return point.applyMatrix4(mesh.matrixWorld)
    }
    assert.ok(edge('Upper').distanceTo(edge('Lower')) < .008*breeds[breed].head.eye, label)
  }
})

test('the edges of the collar follow the skin when the neck bends', () => {
  const triangle = new Triangle(), hit = new Vector3()
  for (const detail of ['full', 'light']) {
    const made = dog({ breed: 'spitz', detail }), faces = made.root.getObjectByName('Coat').geometry.index.array
    for (const state of [poses.sleeping, { hips: 0, chest: .4, look: .5 }, { turn: .75, tilt: .6 }, { travel: .13, turn: -.5 }]) {
      made.setPose(state)
      const coat = skinOf(made, 'Coat'), ring = skinOf(made, 'Collar')
      const bounds = new Box3().setFromPoints(ring).expandByScalar(.04), near = []
      for (let i = 0; i < faces.length; i += 3) if (bounds.containsPoint(coat[faces[i]])) near.push(i)
      // Across the nape the coat must stay below the middle of the strap.
      // Test both diagonals of each panel, away from ears and folded jowls.
      if (state === poses.sleeping) {
        const ray = new Ray()
        for (let k = 0; k < ring.length; k += 6) {
          if (Math.min(k, ring.length - k) > ring.length/6) continue
          const next = (k + 6) % ring.length
          for (const j of [2, 3]) {
            const a = ring[k + j], b = ring[next + 5 - j]
            ray.set(a, new Vector3().subVectors(b, a).normalize())
            const pierced = near.some(i => ray.intersectTriangle(coat[faces[i]], coat[faces[i + 1]], coat[faces[i + 2]], false, hit) && hit.distanceTo(a) < a.distanceTo(b))
            assert.ok(!pierced, detail + ' collar panel ' + k)
          }
        }
      }
      // Each cross section runs through six samples from edge to edge.
      for (const [k, p] of ring.entries()) if (k % 6 === 0 || k % 6 === 5) {
        const touches = near.some(i => {
          triangle.set(coat[faces[i]], coat[faces[i + 1]], coat[faces[i + 2]])
          return triangle.closestPointToPoint(p, hit).distanceTo(p) < .0015
        })
        assert.ok(touches, detail + ' edge ' + k + ' ' + JSON.stringify(state))
      }
    }
  }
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

test('the light version is much lighter and keeps the named parts', async () => {
  installCanvas()
  const count = ({ root }) => { let sum = 0; root.traverse(m => { if (m.isMesh) sum += (m.geometry.index ?? m.geometry.attributes.position).count/3 }); return sum }
  const names = ({ root }) => { const list = []; root.traverse(m => { if (m.isMesh) list.push(m.name) }); return list.sort() }
  const full = dog(), small = dog(light)
  assert.ok(count(full) < 60000 && count(small) < 16000, count(full) + ' and ' + count(small))
  // Standing dogs before the anatomy changes in #202, including the collar and tag.
  const costs = { beagle: [15149, 933536], labrador: [15256, 941896], dachshund: [14887, 928020], whippet: [13081, 854440], spitz: [13878, 991272] }
  for (const [breed, [triangles, bytes]] of Object.entries(costs)) {
    const made = dog({ breed, ...light })
    assert.ok(count(made) <= triangles, breed + ' ' + count(made))
    const file = await new GLTFExporter().parseAsync(made.root, { binary: true })
    assert.ok(file.byteLength <= bytes, breed + ' ' + file.byteLength)
  }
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
        if (frame === 6) {
          assert.ok(Math.abs(point('Tail3').x) + Math.abs(point('Tail6').x) > .01)
          assert.ok(Math.abs(point('Tail2').x) > .01)
        }
      }
      wag.sample(Math.PI / 6)
      wag.reset()
      near(point('Tail6').distanceTo(tip), 0)
    }
  }
})

/** The root and the tip of every hair, in centimetres. */
function hairsOf({ root }) {
  const { position } = root.getObjectByName('Fur').geometry.attributes, at = i => new Vector3().fromBufferAttribute(position, i).multiplyScalar(100)
  return Array.from({ length: position.count/3 }, (_, i) => [at(3*i).lerp(at(3*i + 1), .5), at(3*i + 2)])
}

test('hair grows from the skin and stays outside the body', () => {
  for (const breed of kinds) for (const detail of ['full', 'light']) {
    const { parts } = bodyOf(breed, detail === 'full' ? 1.6 : 2.8), whole = solid(parts), list = parts.map((_, i) => i)
    const depth = p => whole(p.x, p.y, p.z, list), hairs = hairsOf(dog({ breed, detail }))
    assert.ok(hairs.length > (detail === 'full' ? 3500 : 700), breed + ' has ' + hairs.length)
    // The large triangles of the light skin cut corners, so their middle lies a little inside the body.
    const loose = hairs.filter(([root]) => Math.abs(depth(root)) > (detail === 'full' ? .25 : .6))
    assert.equal(loose.length, 0, `${breed} ${detail}: ${loose.length} hairs start away from the skin`)
    if (breed !== 'spitz') continue
    const inside = hairs.filter(([, tip]) => depth(tip) < -.15), far = hairs.filter(([root, tip]) => depth(tip) > (root.z < breeds.spitz.tail.base[1] ? 6.9 : 5.5)) // the plume is longest
    assert.equal(inside.length, 0, `${detail}: ${inside.length} hairs run through the body`)
    assert.equal(far.length, 0, `${detail}: ${far.length} hairs stand too far out`)
  }
})

test('long hair lies over the collar and never runs through it', () => {
  for (const detail of ['full', 'light']) for (const pose of Object.keys(poses)) {
    const made = dog({ breed: 'spitz', pose, detail }), hair = skinOf(made, 'Fur'), ring = skinOf(made, 'Collar'), faces = made.root.getObjectByName('Collar').geometry.index.array
    const near = new Box3().setFromPoints(ring).expandByScalar(.05), ray = new Ray(), hit = new Vector3()
    let through = 0
    for (let i = 0; i < hair.length; i += 3) {
      const [a, b, tip] = hair.slice(i, i + 3)
      if (!near.containsPoint(a)) continue
      const lines = [[a, tip], [b, tip], [a.clone().lerp(b, .5), tip]]
      if (lines.some(([p, q]) => {
        const l = p.distanceTo(q)
        ray.set(p, q.clone().sub(p).divideScalar(l))
        for (let f = 0; f < faces.length; f += 3) if (ray.intersectTriangle(ring[faces[f]], ring[faces[f + 1]], ring[faces[f + 2]], false, hit) && hit.distanceTo(p) < l) return true
      })) through++
    }
    assert.equal(through, 0, `${detail} ${pose}: ${through} hairs through the collar`)
  }
  // Seen from outside, some hair covers the edge of the band.
  const made = dog({ breed: 'spitz' }), ring = skinOf(made, 'Collar'), middle = ring.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(ring.length)
  const [p, q] = [ring[0], ring[6*16]].map(v => v.clone().sub(middle)), axis = p.cross(q).normalize(), wide = Math.max(...ring.map(v => Math.abs(v.clone().sub(middle).dot(axis)))), reach = Math.min(...ring.map(v => v.distanceTo(middle)))
  const over = skinOf(made, 'Fur').filter(v => { const d = v.clone().sub(middle), on = d.dot(axis); return Math.abs(on) < wide && d.addScaledVector(axis, -on).length() > reach })
  assert.ok(over.length > 40, over.length + ' points of hair over the band')
})

test('the coat is repeatable and has sound normals, tangents and texture places', () => {
  for (const options of [{ breed: 'spitz' }, { breed: 'dachshund' }, { breed: 'spitz', coat: 'black', pose: 'lying' }]) {
    const [a, b] = [dog({ ...options, ...light }), dog({ ...options, ...light })]
    for (const name of ['Coat', 'Fur']) {
      const { geometry } = a.root.getObjectByName(name), again = b.root.getObjectByName(name).geometry
      for (const [key, { array }] of Object.entries(geometry.attributes)) {
        assert.ok(array.every(Number.isFinite), name + ' ' + key)
        assert.deepEqual(array, again.attributes[key].array, name + ' ' + key + ' differs')
      }
      const { normal, tangent } = geometry.attributes, n = new Vector3(), t = new Vector3()
      for (let i = 0; i < normal.count; i++) {
        near(n.fromBufferAttribute(normal, i).length(), 1, 1e-3)
        if (tangent) { near(t.fromBufferAttribute(tangent, i).length(), 1, 1e-3); assert.equal(Math.abs(tangent.getW(i)), 1) }
      }
    }
  }
})

test('a dog made in steps is the same dog, and no step is long', () => {
  for (const breed of ['beagle', 'spitz']) {
    const whole = dog({ breed, pose: 'sleeping', ...light }), steps = dogSteps({ breed, pose: 'sleeping', ...light }, () => true)
    // Another breed in between, so that both make their own skin.
    dog({ breed: 'whippet', ...light })
    let turns = 0, step
    while (!(step = steps.next()).done) turns++
    assert.ok(turns > 5000, `${breed} yields ${turns} times`)
    const parts = root => { const out = []; root.traverse(m => out.push([m.name, m.position.toArray(), m.quaternion.toArray(), m.geometry && Object.entries(m.geometry.attributes).map(([name, a]) => [name, a.array]), m.geometry?.index?.array])); return out }
    assert.deepEqual(parts(step.value.root), parts(whole.root))
    assert.equal(dogSteps({ breed, ...light }).next().done, true)
  }
  assert.throws(() => dogSteps({ breed: 'cat' }).next(), /Unknown breed/)
})

test('a dog can wear a skin that a worker made', () => {
  const partsIn = root => { const out = []; root.traverse(m => m.geometry && out.push([m.name, Object.entries(m.geometry.attributes).map(([name, a]) => [name, a.array]), m.geometry.index?.array])); return out }
  for (const [breed, detail] of [['beagle', 'light'], ['spitz', 'light'], ['whippet', 'full']]) {
    const skin = structuredClone(drain(dogSkinSteps({ breed, detail })))
    for (const [name, value] of Object.entries(skin)) assert.ok(/breed|detail/.test(name) || ArrayBuffer.isView(value), name + ' can be handed over')
    assert.deepEqual(partsIn(drain(dogSteps({ breed, detail }, undefined, skin)).root), partsIn(dog({ breed, detail }).root))
    assert.throws(() => dogSteps({ breed: 'labrador', detail }, undefined, skin).next(), /Expected the skin of a labrador/)
  }
  assert.throws(() => dogSkinSteps({ breed: 'cat' }).next(), /Unknown breed/)
  assert.throws(() => dogSkinSteps({ breed: 'beagle', detail: 'low' }).next(), /Unknown detail/)
  // The skin names its joints without the rig, so the two must agree.
  for (const breed of kinds) assert.deepEqual(rigOf(breeds[breed], partsOf(breeds[breed]).frame, 1).order, jointNames)
  for (const file of ['dog-skin.js', 'dog-body.js', 'four-legs-skin.js', 'four-legs-body.js', 'implicit.js', 'steps.js']) assert.doesNotMatch(readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), /from 'three/, file + ' works without Three.js')
})

test('a dark short coat has a sheen across smooth hair, and it stays in the file', async () => {
  installCanvas()
  const made = dog({ breed: 'dachshund' }), coat = made.root.getObjectByName('Coat'), { position, normal, tangent } = coat.geometry.attributes
  assert.ok(coat.material.anisotropy > .5)
  // The two sides of every texture seam agree, so the highlight has no edge there.
  const places = new Map(), n = new Vector3(), t = new Vector3()
  let seams = 0
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].join(), before = places.get(key)
    near(n.fromBufferAttribute(normal, i).dot(t.fromBufferAttribute(tangent, i)), 0, 1e-3)
    if (before === undefined) { places.set(key, i); continue }
    seams++
    assert.ok(Math.abs(t.dot(n.fromBufferAttribute(tangent, before))) > .999, 'seam at ' + key)
  }
  assert.ok(seams > 100)
  const { problems, meshes } = await inspect(new Uint8Array(await new GLTFExporter().parseAsync(made.root, { binary: true })))
  assert.deepEqual(problems, [])
  near(meshes.find(m => m.name === 'Coat').material.anisotropy, coat.material.anisotropy)
  // Brown and grey coats have some of it, a pale one the least, and a long coat none.
  const sheen = options => dog({ ...options, ...light }).root.getObjectByName('Coat').material.anisotropy
  const [dark, tan, pale] = ['black', 'tricolour', 'cream'].map(coat => sheen({ breed: 'labrador', coat }))
  assert.ok(dark > tan && tan > pale && pale > 0 && tan > .4, [dark, tan, pale].join(' '))
  assert.equal(sheen({ breed: 'spitz', coat: 'black' }), 0)
})

test('a long coat is dense down to the legs and costs no more than before', async () => {
  installCanvas()
  // The numbers of the coat before issue 120, with the hair counted in triangles and vertices.
  for (const [detail, triangles, vertices, bytes] of [['full', 13137, 39411, 3106060], ['light', 2834, 8502, 1005676]]) {
    const { root } = dog({ breed: 'spitz', detail }), { geometry, material } = root.getObjectByName('Fur')
    const count = (geometry.index ?? geometry.attributes.position).count/3
    assert.ok(count <= triangles && geometry.attributes.position.count <= vertices, detail + ' ' + count)
    // Plain hairs that need no sorting and no texture.
    assert.ok(count > .9*triangles && !material.transparent && !material.map)
    const legs = hairsOf({ root }).filter(([p]) => p.y < 14 && Math.abs(p.x) > 2.5).length
    assert.ok(legs > .12*count, detail + ': ' + legs + ' hairs on the legs')
    const file = await new GLTFExporter().parseAsync(root, { binary: true })
    assert.ok(file.byteLength <= bytes, detail + ' ' + file.byteLength)
  }
})

test('a raised tail swings from its base, including the seated curl', () => {
  for (const breed of ['beagle', 'spitz']) {
    const { joints, setPose } = dog({ breed, ...light }), long = breeds[breed].tail.length/100
    for (const hips of breed === 'spitz' ? [1, 0] : [1]) {
      const point = name => joints[name].getWorldPosition(new Vector3())
      setPose({ hips })
      const base = point('Tail1')
      for (const side of [-1, 1]) {
        setPose({ hips, wag: side*.5 })
        near(point('Tail1').distanceTo(base), 0)
        assert.ok(-side*point('Tail2').x > .038*long, breed + ' at hips ' + hips)
        assert.ok(-side*point('Tail5').x > .115*long)
      }
    }
  }
})

test('the merged dog follows the same bones and fits its world bounds in every pose', () => {
  assert.throws(() => dog({ meshes: 'single' }), /meshes/)
  const triangles = m => (m.geometry.index ?? m.geometry.attributes.position).count/3
  const points = root => {
    root.updateMatrixWorld(true)
    const result = []
    root.traverse(m => {
      if (!m.isMesh || m.name === 'Coat') return
      for (let i = 0; i < m.geometry.attributes.position.count; i++) result.push(m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld))
    })
    return result
  }
  for (const breed of kinds) for (const detail of ['light', 'full']) {
    const options = { breed, detail, collar: breed === 'whippet' ? 'none' : 'blue' }
    const skin = drain(dogSkinSteps(options))
    const make = meshes => drain(dogSteps({ ...options, meshes }, () => true, skin))
    const split = make('parts'), merged = make('merged'), meshes = []
    merged.root.traverse(m => { if (m.isMesh) meshes.push(m) })
    assert.deepEqual(meshes.map(m => m.name), ['Coat', 'Parts'])
    assert.equal(meshes[0].skeleton, meshes[1].skeleton)
    let count = 0
    split.root.traverse(m => { if (m.isMesh) count += triangles(m) })
    assert.equal(triangles(meshes[0]) + triangles(meshes[1]), count)
    for (const model of [split, merged]) {
      model.root.position.set(1, -.4, 2)
      model.root.rotation.y = .7
      model.root.scale.set(.9, 1, 1.1)
    }
    const out = new Box3()
    for (const pose of Object.values(poses)) {
      for (const model of [split, merged]) {
        model.setPose({ ...pose, wag: .3, turn: .23, jaw: .4 })
        assert.equal(model.box(out), out)
        assert.ok(out.clone().expandByScalar(1e-6).containsBox(boxOf(model)), breed + ' ' + detail)
      }
      const before = points(split.root), after = points(merged.root)
      assert.equal(after.length, before.length)
      assert.ok(after.every((p, i) => p.distanceTo(before[i]) < 1e-6))
    }
  }
})

test('the two draws and their finishes survive a GLB round trip', async () => {
  installCanvas()
  const { root } = dog({ breed: 'spitz', meshes: 'merged', pose: 'sitting', ...light })
  const { meshes, problems } = await inspect(new Uint8Array(await new GLTFExporter().parseAsync(root, { binary: true })))
  assert.deepEqual(problems, [])
  assert.equal(meshes.length, 2)
  const { material } = meshes.find(m => m.name === 'Parts')
  assert.ok(material.roughnessMap && material.metalnessMap && material.specularIntensityMap)
  const { rows, width } = material.roughnessMap.userData
  const pixels = root.getObjectByName('Parts').material.roughnessMap.image.data
  assert.equal(4*width, pixels.length)
  // PNG Sub filter. Each channel stores its difference from the preceding pixel.
  assert.equal(rows[0], 1)
  for (let i = 0; i < pixels.length; i++) assert.equal(rows[i + 1], (pixels[i] - (pixels[i - 4] ?? 0)) & 255)
})

test('a spitz that lies down rests its tail over its back', () => {
  for (const detail of ['full', 'light']) for (const pose of ['sleeping', 'lying']) {
    const made = dog({ breed: 'spitz', pose, detail }), coat = made.root.getObjectByName('Coat'), { skinIndex, skinWeight } = coat.geometry.attributes, bones = coat.skeleton.bones.map(b => b.name)
    const places = skinOf(made, 'Coat'), tip = [], back = []
    places.forEach((p, v) => {
      const on = name => [0, 1, 2, 3].reduce((sum, j) => sum + (name.test(bones[skinIndex.getComponent(v, j)]) ? skinWeight.getComponent(v, j) : 0), 0)
      if (on(/^Tail6$/) > .5) tip.push(p)
      else if (on(/^Tail/) < .01) back.push(p)
    })
    const gap = Math.min(...tip.map(t => t.y - Math.max(...back.filter(b => Math.hypot(b.x - t.x, b.z - t.z) < .012).map(b => b.y))))
    assert(gap > 0 && gap < .02, `${detail} ${pose}: the tip is ${(1000*gap).toFixed()} mm over the back`)
  }
})
