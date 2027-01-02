import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Vector3 } from 'three'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fish, fishSteps } from '../src/fish.js'
import { fishMapSteps, girth, HIGH, kinds, painter, WIDE } from '../src/fish-skin.js'
import { drain } from '../src/steps.js'
import catalog from '../catalog.json' with { type: 'json' }

// First, as each kind's skin is painted once.
test('the work can be spread over frames and gives the same fish', () => {
  let steps = 0
  const work = fishSteps({ species: 'eel' }, () => true)
  for (;;) { const { done, value } = work.next(); if (done) { assert.equal(value.mesh.name, 'RiverFish'); break } steps++ }
  assert.ok(steps > 100)
  const maps = drain(fishMapSteps('eel'))
  assert.equal(maps.map.image.data.length, 4*WIDE*HIGH); assert.equal(maps, drain(fishMapSteps('eel')))
})

test('a host can drive both densities from an absolute phase without moving the mouth', () => {
  const params = catalog.recipes.fish.parameters
  for (const species of params.species.enum) for (const detail of params.detail.enum) {
    for (const pose of params.pose.enum) {
      const { mesh, root, bend, grip } = fish({ species, detail, pose })
      const g = mesh.geometry
      assert.ok(g.index.count / 3 <= (detail === 'light' ? 520 : 5600))
      assert.equal(root.animations.length, pose === 'hang' ? 0 : 1)
      const point = i => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)
      const nose = g.attributes.position.array.findIndex((v,i) => i % 3 === 2 && v === g.boundingBox.max.z && g.attributes.position.array[i-2] === 0 && g.attributes.position.array[i-1] === 0)
      const tail = g.attributes.position.array.findIndex((v,i) => i % 3 === 2 && v === g.boundingBox.min.z)
      const still = point(Math.floor(tail / 3))
      bend(2)
      assert.ok(point(Math.floor(nose / 3)).distanceTo(grip) < 1e-6)
      assert.ok(point(Math.floor(tail / 3)).distanceTo(still) > .01)
      bend(1, 0)
      assert.ok(point(Math.floor(tail / 3)).distanceTo(still) < 1e-7)
      assert.throws(() => bend(NaN))
    }
  }
})

test('the saved perch carries a working swim clip', async () => {
  const data = readFileSync(new URL('../examples/perch.glb', import.meta.url))
  // Node has no pictures, and the clip needs none.
  globalThis.self ??= globalThis
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  mixer.setTime(animations[0].duration / 4)
  const fish = scene.getObjectByName('RiverFish')
  assert.ok(Math.abs(fish.morphTargetInfluences[1] - 1) < 1e-6)
})

test('each kind keeps its length, its fins stay on the body, and the corners of a school wear the painted colours', () => {
  for (const [species, kind] of Object.entries(kinds)) for (const detail of ['full', 'light']) {
    const { mesh } = fish({ species, detail }), { position, normal, uv, color } = mesh.geometry.attributes, box = mesh.geometry.boundingBox
    assert.ok(Math.abs(box.max.z - box.min.z - kind.metres) < kind.metres*.012, `${species} is ${box.max.z - box.min.z} m`)
    for (const v of [...position.array, ...normal.array]) assert.ok(Number.isFinite(v))
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < .01)
    assert.equal(!!uv, detail === 'full'); assert.equal(!!color, detail === 'light'); assert.equal(!!mesh.material.map, detail === 'full')
    // The first corners are the body. Every ray starts inside it.
    for (const part of ['dorsal', 'second', 'fat', 'anal']) if (kind[part]) for (const s of [kind[part].from, kind[part].to]) { const g = girth(kind, s); assert.ok(g[0] > g[1] && s < kind.body) }
  }
})

test('the marks that tell the kinds apart are in the picture', () => {
  const at = (species, part, a, b) => painter(species)(part, a, b, [0, 0, 0, 0]), light = c => c[0]*.2126 + c[1]*.7152 + c[2]*.0722
  // Dark bars across a perch's side, and the dark spot at the rear of its first back fin.
  const row = Array.from({ length: 400 }, (_, i) => { let sum = 0; for (let k = 0; k < 9; k++) sum += light(at2(i/399*.72 + .27, .36 + k*.008)); return sum/9 }); let bars = 0, low = false
  const mean = row.reduce((a, b) => a + b)/row.length
  for (const v of row) { if (!low && v < mean*.72) { bars++; low = true } else if (v > mean) low = false }
  assert.ok(bars >= 5 && bars <= 9, `${bars} bars`)
  assert.ok(light(at('perch', 'dorsal', .84, .42)) < .4*light(at('perch', 'dorsal', .3, .42)))
  for (const [species, part] of [['perch', 'anal'], ['perch', 'pelvic'], ['roach', 'pelvic']]) { const c = at(species, part, .5, .5); assert.ok(c[0] > 2*c[1]) }
  assert.ok(kinds.trout.mouth[0] > kinds.trout.eye[0] + kinds.trout.eye[2] && kinds.roach.mouth[0] < kinds.roach.eye[0])
  assert.ok(kinds.perch.dorsal.rays >= 14 && kinds.trout.fat && !kinds.eel.pelvic)
  function at2(a, b) { return (at2.paint ??= painter('perch'))('body', a, b, [0, 0, 0, 0]) }
})

test('perch and pike keep the proportions measured in photographs', () => {
  const k = kinds.perch, depth = s => { const [a, b] = girth(k, s); return a - b }, all = Array.from({ length: 80 }, (_, i) => depth(i/79*k.body)), tip = f => f.tips.reduce((a, b) => Math.abs(b[1]) > Math.abs(a[1]) ? b : a)
  // Shares of the whole fish: [name, model, least, most]. Two fish seen straight from the side gave the range, with a little room.
  for (const [name, is, least, most] of [
    ['greatest depth', Math.max(...all), .245, .27], ['depth before the tail', Math.min(...all.slice(40)), .06, .08],
    ['first back fin starts', k.dorsal.from, .19, .22], ['first back fin ends', k.dorsal.to, .5, .53], ['first back fin is high', tip(k.dorsal)[1] - girth(k, tip(k.dorsal)[0])[0], .1, .13],
    ['anal fin starts', k.anal.from, .53, .61], ['anal fin reaches down', -tip(k.anal)[1], .1, .18], ['pelvic fin starts', k.pelvic.foot[0][0], .25, .31], ['pectoral fin is long', k.pectoral.tips[3][0] - k.pectoral.foot[0][0], .1, .16],
    ['eye from the nose', k.eye[0], .07, .082], ['eye above the nose', k.eye[1], .022, .036], ['gill cover ends', k.gill, .22, .25], ['mouth reaches', k.mouth[0], .07, .09]
  ]) assert.ok(is >= least && is <= most, `${name}: ${is}`)
  // A pike seen straight from the side: the back fin far back over the anal fin, the pelvic fins at the middle.
  const p = kinds.pike
  for (const [name, is, least, most] of [['gill cover ends', p.gill, .25, .29], ['eye from the nose', p.eye[0], .12, .15], ['pelvic fin starts', p.pelvic.foot[0][0], .47, .54], ['back fin starts', p.dorsal.from, .65, .71], ['anal fin starts', p.anal.from, .65, .71]])
    assert.ok(is >= least && is <= most, `pike ${name}: ${is}`)
})

test('fins are worn at the edge, take the colour of the body at the root, and hide where the body ends', () => {
  for (const [species, kind] of Object.entries(kinds)) {
    const paint = painter(species), at = (part, a, b) => paint(part, a, b, [0, 0, 0, 0, 1]), { mesh } = fish({ species }), { position, uv } = mesh.geometry.attributes, { data, width, height } = mesh.material.map.image
    assert.equal(mesh.material.alphaTest, .5); assert.equal(mesh.material.transparent, false)
    for (let a = .02; a < 1; a += .07) for (let b = .02; b < 1; b += .07) assert.equal(at('body', a, b)[4], 1)
    const edge = Array.from({ length: 200 }, (_, i) => [.94, .96, .98].map(b => at('tail', i/199, b)[4])).flat()
    assert.ok(edge.includes(0) && edge.includes(1), species)
    for (let i = 0; i < 20; i++) assert.equal(at('tail', i/19, .6)[4], 1)
    // At mid height the root of the tail is the body's own colour.
    const root = at('tail', .5, 0), body = at('body', 1 - .02/kind.body, .5)
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(root[i] - body[i]) < .02, `${species} ${root} ${body}`)
    // No corner of the body further back is wider than the fin can cover.
    let wide = 0; for (let i = 0; i < position.count; i++) if (uv.getX(i) > .998 && uv.getY(i) < .67) wide = Math.max(wide, Math.abs(position.getX(i)))
    assert.ok(wide < kind.metres*.004, `${species} ${wide}`)
    // Part of the picture is clear, and the mesh has room for every ray.
    let clear = 0; for (let i = 3; i < data.length; i += 4) clear += data[i] < 128
    assert.ok(clear > 100 && clear < width*height*.05, `${species} ${clear}`)
  }
})
