import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { bird, birdColours, birdPaintSteps, birds, birdShape, birdSteps, differ } from '../src/bird.js'
import { builds, jointNames } from '../src/bird-shape.js'
import { birdFace, portraits } from '../tools/bird-face.js'
import { drain } from '../src/steps.js'
import catalog from '../catalog.json' with { type: 'json' }

const { species, pose, detail, plumage } = catalog.recipes.bird.parameters, plain = { colours: 'vertices' }
const sizeOf = made => new Box3().setFromObject(made.root, true).getSize(new Vector3())

test('every bird keeps its joints and its budget in every pose', () => {
  assert.deepEqual(species.enum, Object.keys(birds))
  // Hosts turn these since the first version.
  assert.deepEqual(jointNames.slice(0, 11), ['Body', 'Head', 'Tail', 'Wing_R', 'Wrist_R', 'Leg_R', 'Foot_R', 'Wing_L', 'Wrist_L', 'Leg_L', 'Foot_L'])
  const rig = bird(plain).bones.map(b => [b.name, b.parent.isBone && b.parent.name])
  for (const kind of species.enum) for (const level of detail.enum) {
    const sizes = {}
    for (const action of pose.enum) {
      const made = bird({ species: kind, detail: level, pose: action, ...plain }), { root, mesh, bones } = made
      assert.deepEqual(bones.map(b => [b.name, b.parent.isBone && b.parent.name]), rig)
      assert.ok(mesh.geometry.index.count / 3 <= (level === 'light' ? 240 : 2800), `${kind} ${level} ${mesh.geometry.index.count/3}`)
      assert.ok(Math.abs(new Box3().setFromObject(root, true).min.y) < 1e-6)
      sizes[action] = sizeOf(made)
    }
    assert.ok(sizes.glide.x > sizes.perch.x * 2, kind)
    assert.ok(sizes.flap.y > sizes.glide.y, kind)
  }
})

test('the birds are as large as real ones', () => {
  // Length from the bill to the tail and wing span, in centimetres. A perched bird is a little shorter than a stretched one.
  const real = { gull: [[55, 67], [125, 155]], commonGull: [[40, 46], [100, 130]], crow: [[44, 51], [84, 100]], jackdaw: [[30, 34], [64, 73]], magpie: [[40, 51], [52, 62]], sparrow: [[13.5, 16], [21, 25.5]], blueTit: [[10.5, 12], [17, 20]], greatTit: [[12.5, 14.5], [22, 25.5]], robin: [[12, 14.5], [20, 22]], blackbird: [[23.5, 29], [34, 38.5]], pigeon: [[29, 35], [60, 71]], woodPigeon: [[38, 44.5], [68, 80]], bullfinch: [[13.5, 17], [22, 29]], waxwing: [[16, 21], [32, 35.5]] }
  assert.deepEqual(Object.keys(real), species.enum)
  for (const [kind, [long, span]] of Object.entries(real)) for (const [value, [low, high], what] of [[sizeOf(bird({ species: kind, pose: 'perch', ...plain })).z*100, long, 'long'], [sizeOf(bird({ species: kind, ...plain })).x*100, span, 'span']]) assert.ok(value >= low && value <= high, `${kind} ${what} ${value}`)
})

test('heads have the measures of photographed birds', () => {
  assert.deepEqual(Object.keys(portraits), Object.keys(builds))
  for (const species of Object.keys(builds)) { const face = birdFace(species); for (const k in face) assert.ok(Math.abs(face[k]/portraits[species][k] - 1) < .1, `${species} ${k} ${face[k]}`) }
})

test('the shells are whole, and left and right are alike', () => {
  for (const kind of species.enum) for (const level of detail.enum) {
    const s = birdShape({ species: kind, detail: level }), box = [Infinity, -Infinity]
    assert.ok(s.position.every(Number.isFinite) && s.uv.every(v => v >= 0 && v <= 1))
    for (let i = 0; i < s.normal.length; i += 3) assert.ok(Math.abs(Math.hypot(...s.normal.slice(i, i + 3)) - 1) < 1e-3, kind)
    for (let i = 0; i < s.weights.length; i += 4) assert.ok(Math.abs(s.weights[i] + s.weights[i + 1] + s.weights[i + 2] + s.weights[i + 3] - 1) < 1e-5)
    for (let i = 0; i < s.position.length; i += 3) { box[0] = Math.min(box[0], s.position[i]); box[1] = Math.max(box[1], s.position[i]) }
    assert.ok(Math.abs(box[0] + box[1]) < 1e-4, kind)
  }
})

test('hens and young birds look different, and the others fall back', () => {
  for (const [dress, kinds] of Object.entries(differ)) for (const kind of species.enum) {
    const { uv } = birdShape({ species: kind, detail: 'light' }), a = birdColours({ species: kind }, uv), b = birdColours({ species: kind, plumage: kinds.includes(kind) ? dress : 'usual' }, uv)
    assert.ok(a.every(v => v >= 0 && v <= 1) && b.every(v => v >= 0 && v <= 1), kind)
    assert.equal(a.some((v, i) => Math.abs(v - b[i]) > .02), kinds.includes(kind), `${kind} ${dress}`)
  }
  assert.deepEqual([...new Set(Object.values(differ).flat())].sort(), [...plumage.when.species].sort())
  const paint = options => drain(birdPaintSteps({ size: 64, ...options })).colour
  assert.deepEqual(paint({ species: 'robin' }), paint({ species: 'robin' }))
  assert.notDeepEqual(paint({ species: 'robin' }), paint({ species: 'robin', plumage: 'young' }))
})

test('a flock shares its pictures, and a host may ask for colours in the corners', () => {
  const a = bird({ species: 'robin', pose: 'perch' }), b = bird({ species: 'robin' })
  assert.equal(a.mesh.material, b.mesh.material)
  assert.equal(a.mesh.geometry, b.mesh.geometry)
  assert.ok(a.mesh.material.map && a.mesh.material.normalMap && !a.mesh.geometry.attributes.color)
  for (const made of [bird({ species: 'robin', ...plain }), bird({ species: 'robin', detail: 'light' })]) {
    assert.equal(made.mesh.material.map, null)
    assert.ok(made.mesh.geometry.attributes.color && made.mesh.material.vertexColors)
  }
  const steps = birdSteps({ species: 'waxwing' }, () => true)
  let n = 0, r
  while (!(r = steps.next()).done) n++
  assert.ok(n > 3 && r.value.mesh)
  for (const file of ['bird-shape.js', 'bird-plumage.js', 'bird-kit.js']) assert.doesNotMatch(readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), /from 'three'/)
})

test('unknown birds are refused', () => {
  for (const bad of [{ species: 'eagle' }, { plumage: 'moult' }, { pose: 'sit' }, { detail: 'low' }, { colours: 'none' }]) assert.throws(() => bird(bad), RangeError)
})

test('every bird has numbers alone in its attributes, with its colours in the vertices', () => {
  for (const s of species.enum) for (const p of plumage.enum) for (const d of detail.enum) bird({ species: s, plumage: p, detail: d, ...plain }).root.traverse(m => {
    for (const [name, { array }] of Object.entries(m.geometry?.attributes ?? {})) assert(array.every(Number.isFinite), `${s} ${p} ${d} ${name}`)
  })
})
