import test from 'node:test'
import assert from 'node:assert/strict'
import { SkinnedMesh, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clothMotion } from '../src/cloth.js'
import { hairMotion } from '../src/strands.js'
import { child, human, humanActions } from '../src/people.js'
import { animations } from '../site/playback.js'

const long = ['loose', 'waves', 'half-up', 'bob', 'side-bob', 'over-ears', 'high-tail', 'low-tail', 'plait']
const make = (options, maker = human) => { const { root } = maker({ skeleton: 'humanoid', detail: 'low', ...options }); root.updateMatrixWorld(true); return root }
const hairOf = root => root.getObjectByName('Hair') ?? root.children.find(m => m.geometry?.attributes._hair)
const swing = root => hairMotion(root, hairOf(root))
const air = speed => new Vector3(0, 0, -speed)
const bare = { shirt: 'none', trousers: 'none' }
/** Runs the hair alone for some seconds and calls `each` after every frame. */
function run(root, seconds, { rate = 60, wind, move = () => {}, each = () => {}, hair = swing(root) } = {}) {
  for (let i = 1; i <= Math.round(seconds*rate); i++) { move(i/rate); root.updateMatrixWorld(true); hair.advance(1/rate, undefined, wind); each(hair, i/rate) }
  return hair
}
/** The tail or the plait, or a lock at the back. */
const main = list => list[list.length < 5 ? list.length - 1 : list.length >> 1]
const drift = (a, b) => Math.max(...a.flatMap((line, g) => line.map((p, k) => p.distanceTo(b[g][k]))))

test('long hair hangs in its cut until something moves it, and then costs nothing', () => {
  for (const hair of long) for (const detail of hair === 'loose' || hair === 'plait' ? ['high', 'low'] : ['low']) {
    const root = make({ hair, detail }), mesh = hairOf(root), original = mesh.geometry, motion = swing(root)
    motion.advance(1/60)
    const first = motion.joints()
    run(root, 1, { hair: motion })
    assert.ok(drift(first, motion.joints()) < 1e-5, hair + ' stays as it was cut')
    assert.ok(motion.asleep, hair)
    assert.equal(motion.advance(1/60), false)
    assert.equal(mesh.geometry, original)
  }
  for (const hair of ['none', 'short', 'curls']) assert.equal(human({ hair, detail: 'low' }).root.userData.hair, undefined)
  assert.equal(clothMotion(make({ hair: 'loose' }), { reducedMotion: true }), null)
})

test('the roots stay on the head, the ends move most and late, and no lock changes length', () => {
  for (const hair of ['loose', 'high-tail', 'plait']) {
    const root = make({ hair }), head = root.getObjectByName('head'), motion = swing(root)
    motion.advance(1/60)
    const local = () => motion.joints().map(line => line.map(p => head.worldToLocal(p.clone()))), lengths = () => motion.joints().map(line => line.slice(1).map((p, k) => p.distanceTo(line[k])))
    const first = local(), size = lengths(), most = main(first).map(() => 0), when = main(first).map(() => 0)
    // A quick turn of the whole body.
    run(root, 2, { hair: motion, move: t => { root.rotation.y = 1.5*Math.min(1, t/.3) }, each: (_, t) => {
      const now = local()
      now.forEach((line, g) => assert.ok(line[0].distanceTo(first[g][0]) < 1e-6, 'a root left the head'))
      main(now).forEach((p, k) => { const d = p.distanceTo(main(first)[k]); if (d > most[k]) { most[k] = d; when[k] = t } })
      lengths().forEach((line, g) => line.forEach((l, k) => assert.ok(Math.abs(l/size[g][k] - 1) < .02, `${hair} stretched to ${l/size[g][k]}`)))
    } })
    assert.ok(most.at(-1) > .05 && most.at(-1) > 2*most[1], `${hair} moved ${most}`)
    assert.ok(when.at(-1) >= when[1], `${hair} ${when}`)
  }
})

test('hair settles again under a head that leans, and comes back to its cut', () => {
  for (const hair of ['loose', 'half-up', 'high-tail', 'plait']) {
    const root = make({ hair, ...bare }), head = root.getObjectByName('head'), start = head.quaternion.clone(), motion = swing(root)
    motion.advance(1/60)
    const first = motion.joints()
    run(root, 6, { hair: motion, move: t => head.quaternion.copy(start).multiply(head.quaternion.clone().set(0, 0, Math.sin(Math.min(.25, t/2)), Math.cos(Math.min(.25, t/2)))) })
    assert.ok(motion.asleep, hair + ' comes to rest')
    // The end of a tail hangs under where it is tied, whatever the head does.
    if (hair === 'high-tail') { const line = motion.joints().at(-1), a = line.at(-3), b = line.at(-1); assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < .35*(a.y - b.y), 'hangs down') }
    run(root, 6, { hair: motion, move: () => head.quaternion.copy(start) })
    assert.ok(motion.asleep)
    assert.ok(drift(first, motion.joints()) < .012, `${hair} ends ${(1000*drift(first, motion.joints())).toFixed(1)} mm from its cut`)
  }
})

test('the air of an easy pace lifts long hair a little and a fast one streams it back', () => {
  const lift = {}
  for (const hair of ['loose', 'high-tail', 'plait']) lift[hair] = [4, 8, 14].map(speed => {
    const root = make({ hair }), line = []
    run(root, 4, { wind: air(speed), each: (motion, t) => { if (t > 2) { const joints = motion.joints(), at = main(joints), a = at[0], b = at.at(-1); line.push(Math.atan2(a.z - b.z, a.y - b.y)*180/Math.PI) } } })
    assert.ok(Math.max(...line) - Math.min(...line) > .2, hair + ' flutters')
    return line.reduce((a, b) => a + b)/line.length
  })
  for (const [slow, quick, fast] of Object.values(lift)) assert.ok(slow < 20 && quick > slow + 3 && fast > quick + 15 && fast > 35 && fast < 80, JSON.stringify(lift))
  // A plait is heavier for its width than a loose tail.
  assert.ok(lift.plait[2] < lift['high-tail'][2])
})

test('with few frames hair still hangs in the wind, and a merged figure shows the same hair', () => {
  const back = (rate, options = {}) => { const root = make({ hair: 'high-tail', ...options }), hair = run(root, 4, { rate, wind: air(10) }), line = main(hair.joints()); return line[0].z - line.at(-1).z }
  assert.ok(Math.abs(back(3) - back(60)) < .05 && back(3) > .1, `${back(3)} ${back(60)}`)
  const [parts, merged] = ['parts', 'merged'].map(meshes => run(make({ hair: 'loose', beard: 'full', meshes }), 1, { wind: air(8) }).joints())
  assert.ok(drift(parts, merged) < 1e-6)
})

test('hair moves alike at 30 and 120 frames a second', () => {
  for (const hair of ['loose', 'high-tail', 'plait', 'bob']) {
    const [slow, fast] = [30, 120].map(rate => {
      const root = make({ hair }), lines = []
      run(root, 3, { rate, wind: air(3), move: t => { root.rotation.y = 1.2*Math.sin(2*t); root.position.z = .4*t }, each: (motion, t) => { if (Math.abs(t*10 - Math.round(t*10)) < 1e-6) lines.push(motion.joints()) } })
      return lines
    })
    assert.equal(slow.length, fast.length)
    const apart = slow.map((joints, i) => drift(joints, fast[i]))
    assert.ok(Math.max(...apart) < .03, `${hair} ${(1000*Math.max(...apart)).toFixed(1)} mm apart`)
  }
})

test('no strand goes into the face, the neck or the clothes as somebody runs, turns and rides', () => {
  for (const options of [{ hair: 'loose' }, { hair: 'plait', top: 'hoodie' }, { hair: 'waves', scarf: 'loop' }, { hair: 'high-tail', jacket: 'coat' }, { hair: 'bob', headphones: 'over-ear' }, { hair: 'loose', height: 1.25, kid: true }]) {
    const { kid, ...rest } = options, root = make(rest, kid ? child : human), motion = swing(root), action = humanActions(root).find(a => a.name === 'Run'), { head, body, size } = root.userData.hair
    const bones = [head, body].map(({ at, joint }) => { const bone = root.getObjectByName(joint); return [bone, bone.worldToLocal(new Vector3(...at).applyMatrix4(root.matrixWorld))] })
    motion.advance(1/60)
    // How near each guide comes to the middle of the head and of the chest. In the cut it lies on the outside.
    const near = () => bones.map(([bone, at]) => { const q = bone.localToWorld(at.clone()); return Math.min(...motion.joints().flatMap(line => line.slice(1).map(p => p.distanceTo(q)))) })
    const first = near()
    run(root, 5, { hair: motion, wind: air(4), move: t => { action.sample(t); root.rotation.y = 2*Math.sin(1.7*t) }, each: () => {
      const now = near()
      now.forEach((d, i) => assert.ok(d > Math.min(first[i], (i ? .09 : .075)*size) - .006, `${JSON.stringify(options)} ${i ? 'chest' : 'head'} ${d} of ${first[i]}`))
      assert.ok(motion.joints().flat().every(p => Number.isFinite(p.x + p.y + p.z)))
    } })
  }
})

test('hair under headphones stays where they press it', () => {
  const root = make({ hair: 'loose', headphones: 'over-ear' }), head = root.getObjectByName('head'), { guides } = root.userData.hair
  const held = guides.flatMap(({ hold }, g) => hold ? [[g, hold]] : [])
  assert.ok(held.length >= 4)
  const motion = swing(root), places = () => held.map(([g, hold]) => head.worldToLocal(motion.joints()[g][hold].clone()))
  motion.advance(1/60)
  const first = places()
  run(root, 2, { hair: motion, wind: air(10), each: () => places().forEach((p, i) => assert.ok(p.distanceTo(first[i]) < 1e-6)) })
})

test('one controller moves the hair and the clothes, and gives both back', () => {
  for (const options of [{ hair: 'loose' }, { hair: 'high-tail', meshes: 'merged' }, { hair: 'plait', skeleton: 'none', stand: 'seat' }]) {
    const root = make(options), mesh = hairOf(root), original = mesh.geometry, { skeleton, isSkinnedMesh } = mesh, cloth = clothMotion(root)
    cloth.update(1/60)
    for (let i = 0; i < 90; i++) assert.equal(cloth.update(1/60, undefined, air(9)), true)
    assert.notEqual(mesh.geometry, original)
    assert.ok(mesh.isSkinnedMesh)
    assert.equal(cloth.sleeping, false)
    // What the graphics card draws: the ends are behind where they were and the crown is where it was.
    const map = original.attributes._hair, p = new Vector3(), q = new Vector3(), still = mesh.clone()
    let behind = 0, kept = 0
    for (let i = 0; i < map.count; i += 7) {
      mesh.getVertexPosition(i, p)
      // A statue's mesh has bones only for the graphics card.
      if (options.skeleton === 'none') SkinnedMesh.prototype.applyBoneTransform.call(mesh, i, p)
      q.fromBufferAttribute(original.attributes.position, i)
      if (options.skeleton !== 'none') { mesh.geometry = original; mesh.skeleton = skeleton; mesh.getVertexPosition(i, q); mesh.geometry = still.geometry; mesh.skeleton = still.skeleton }
      if (!map.getX(i)) kept = Math.max(kept, p.distanceTo(q))
      else if (map.getY(i) > 240) behind = Math.max(behind, q.z - p.z)
    }
    assert.ok(behind > .03, `${JSON.stringify(options)} ${behind}`)
    if (options.skeleton === 'none') assert.ok(kept < 1e-4, String(kept))
    cloth.reset()
    assert.equal(mesh.geometry, original)
    assert.equal(mesh.skeleton, skeleton)
    assert.equal(mesh.isSkinnedMesh, isSkinnedMesh)
  }
  const cloth = clothMotion(make({ hair: 'loose' }))
  assert.throws(() => cloth.update(1/60, undefined, { x: NaN, y: 0, z: 0 }), /wind/)
})

test('a saved person keeps hair that moves, and unknown data is left alone', async () => {
  const exporter = new GLTFExporter()
  globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then(result => { this.result = result; this.onloadend() }) } }
  const root = make({ hair: 'high-tail' })
  root.traverse(m => { if (m.material) { m.material = m.material.clone(); for (const key of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap', 'alphaMap', 'bumpMap']) if (m.material[key]) m.material[key] = null } })
  const file = await exporter.parseAsync(root, { binary: true }), { scene } = await new GLTFLoader().parseAsync(file, '')
  scene.updateMatrixWorld(true)
  const cloth = clothMotion(scene), mesh = hairOf(scene)
  assert.ok(mesh, 'the hair kept its paint')
  for (let i = 0; i < 90; i++) cloth.update(1/60, undefined, air(8))
  assert.ok(mesh.skeleton.bones.length > 30)
  cloth.reset()
  for (const wrong of [null, {}, { guides: [] }, { guides: [{ kind: 'rope', parts: 3 }], head: { at: [0, 0, 0] } }, { guides: [{ kind: 'tail', parts: 0 }], head: { at: [0, 0, 0] } }]) {
    const odd = make({ hair: 'high-tail', ...bare })
    odd.userData.hair = wrong
    delete odd.userData.cloth
    assert.equal(clothMotion(odd), null)
  }
})

test('the studio shows hair in a turn and in a headwind, and the air that somebody runs through', () => {
  const options = { hair: 'loose', skeleton: 'humanoid', detail: 'low' }, root = make(options), calls = []
  const cloth = { reset() {}, update(seconds, shift, wind) { calls.push(wind?.clone()) } }, list = animations('human', options, { root }, false, cloth)
  const speed = (name, at) => { const entry = list.find(e => e.name === name); calls.length = 0; entry.sample(0); entry.sample(at); const last = calls.at(-1); entry.reset(); return last }
  assert.ok(Math.abs(speed('Headwind', 1).z + 4) < 1e-6)
  assert.ok(Math.abs(speed('Headwind', 7).z + 12) < 1e-6)
  assert.ok(Math.abs(speed('Run', 1).z + 2.69) < .02)
  assert.equal(speed('Nod', 1), undefined)
  const before = root.quaternion.clone(), turn = list.find(e => e.name === 'Turn round')
  turn.sample(1.5)
  assert.ok(before.angleTo(root.quaternion) > 3)
  turn.reset()
  assert.ok(before.angleTo(root.quaternion) < 1e-6)
  const short = make({ hair: 'short' })
  assert.ok(!animations('human', { hair: 'short' }, { root: short }).some(e => e.name === 'Headwind'))
})
