import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beardStyles, hairStyles, human, humanRanges, skinTones } from '../src/people.js'
import { exampleBody } from '../ci/example-body.js'
import { pixelRows } from '../ci/pixels.js'
import { attachShape, bodyShape, shapeBody, shapeVertex } from '../src/body-shape.js'
import { footDefaults, footPlanter, solveFeet } from '../src/foot-contact.js'

const { Box3, MeshStandardMaterial } = T
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, a + ' vs ' + b)
const partOf = (options, name) => human(options).root.getObjectByName(name)
const pointsOf = (options, name) => partOf(options, name).geometry.attributes.position
const boxOf = object => new Box3().setFromObject(object, true)

test('a human stands on Y=0 at the requested stature and repeats exactly', () => {
  for (const options of [{}, { height: 1.45 }, { height: 2.1, weight: 1 }, { figure: 0, age: 90 }, { figure: .5, weight: -1, muscle: -1 }]) {
    const { root } = human(options)
    near(boxOf(root).min.y, 0, 1e-5)
    near(boxOf(root.getObjectByName('Skin')).max.y, options.height ?? 1.75, 1e-5)
    root.traverse(({ name, geometry }) => {
      if (!geometry) return
      assert.ok(geometry.attributes.position.array.every(Number.isFinite), name)
      const n = geometry.attributes.normal
      for (let i = 0; i < n.count; i++) near(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), 1, 1e-5)
    })
  }
  assert.deepEqual(pointsOf({ weight: .4 }, 'Skin').array, pointsOf({ weight: .4 }, 'Skin').array)
  for (const bad of [{ height: 1.2 }, { height: NaN }, { age: 24 }, { age: 30.5 }, { weight: 2 }, { stand: 'stairs' }, { skin: 'green' }, { hair: 'toString' }, { finish: 'ivory' }]) {
    assert.throws(() => human(bad), RangeError)
  }
})

test('adult stature changes mostly below the chin, with the same eyes, joints and crown', () => {
  for (const figure of [0, .5, 1]) {
    const sample = (height, shoes) => {
      const { root } = human({ height, figure, shoes, hair: 'none', skeleton: 'humanoid' })
      const skin = root.getObjectByName('Skin').geometry, eyes = root.getObjectByName('Eyes').geometry.attributes.position
      // Same midline vertex under the chin in every mix, and the two pupil centres.
      const chin = skin.attributes.position.getY(1126), head = height - chin
      const ipd = eyes.getX(0) - eyes.getX(eyes.count/2)
      const pivot = root.getObjectByName('head').getWorldPosition(new T.Vector3())
      near(boxOf(root).min.y, 0)
      near(boxOf(root.getObjectByName('Skin')).max.y, height)
      assert.ok(head > .19 && head < .25 && ipd > .053 && ipd < .064)
      assert.ok(chin < pivot.y && pivot.y < eyes.getY(0))
      return { head, ipd, eyeDrop: height - eyes.getY(0), jointDrop: height - pivot.y, index: skin.index.array }
    }
    const usual = sample(1.75, 'charcoal')
    if (figure === 1) near(usual.head, .22709, .0001)
    if (figure === 0) near(usual.head, .20859, .0001)
    for (const shoes of ['none', 'charcoal']) {
      const short = sample(1.45, shoes), tall = sample(2.1, shoes)
      // A 45% increase in stature gives less than 10% more head height.
      const growth = tall.head/short.head
      assert.ok(growth > 1 && growth < 1.1)
      for (const key of ['ipd', 'eyeDrop', 'jointDrop']) near(tall[key]/short[key], growth, 1e-5)
      for (const other of [short, tall]) assert.deepEqual(other.index, usual.index)
    }
  }
})

test('vertex colours stay within glTF limits for every skin and hair colour', () => {
  for (const [skin, hairColour] of [['porcelain', 'white'], ['fair', 'blond'], ['deep', 'black']]) human({ skin, hairColour, beard: 'moustache', grey: 1 }).root.traverse(({ name, geometry }) => {
    if (geometry?.attributes.color) assert.ok(geometry.attributes.color.array.every(v => v >= 0 && v <= 1), skin + ' ' + name)
  })
})

test('every human has a face and is dressed', () => {
  for (const figure of [0, 1]) for (const age of [25, 90]) for (const weight of [-1, 1]) {
    const { root } = human({ figure, age, weight }), skin = root.getObjectByName('Skin')
    for (const name of ['Skin', 'Shirt', 'Trousers', 'Shoes', 'Soles', 'Eyes', 'Mouth', 'Bristles', 'Hair']) assert.ok(root.getObjectByName(name), name)
    // Eyes sit in the face, in front of the ears and well below the crown.
    const eyes = boxOf(root.getObjectByName('Eyes')), head = boxOf(skin)
    assert.ok(head.max.y - eyes.max.y > .08 && head.max.y - eyes.min.y < .16, 'eye height')
    // Shirt and trousers overlap, and the trousers reach the shoes.
    const [shirt, trousers, shoes] = ['Shirt', 'Trousers', 'Shoes'].map(name => boxOf(root.getObjectByName(name)))
    assert.ok(trousers.max.y - shirt.min.y > .03, 'waist')
    assert.ok(shoes.max.y - trousers.min.y > .005, 'ankle')
    // Under a sleeve the arm may meet the side of the shirt, where nobody can see it.
    assert.ok(pokes(skin, root.getObjectByName('Shirt'), .12) < .001, 'skin through the shirt')
    assert.ok(pokes(root.getObjectByName('Trousers'), root.getObjectByName('Shirt')) < .001, 'trousers through the shirt')
  }
})

test('the distant cut keeps one hair mesh and uses under 6,000 triangles for every style', () => {
  for (const hair of Object.keys(hairStyles)) {
    const mesh = partOf({ hair, hairDetail: 'low' }, 'Hair')
    if (hair === 'none') {
      assert.equal(mesh, undefined)
      continue
    }
    const { index, attributes } = mesh.geometry
    assert.ok(index.count > 0 && index.count < 6000*3, hair)
    assert.ok(attributes.position.count < 4500 && attributes.position.array.every(Number.isFinite), hair)
    assert.ok(attributes.uv.array.every(Number.isFinite) && mesh.material.alphaTest > 0, hair)
    if (hair === 'chignon') assert.ok(boxOf(mesh).max.y > 1.77)
  }
  assert.throws(() => human({ hairDetail: 'medium' }), RangeError)
})

test('hair leaves soft contact on the scalp without changing the face, beard or brows', () => {
  const make = options => human({ beard: 'full', ...options }).root
  const bald = make({ hair: 'none' }), before = bald.getObjectByName('Skin').geometry.attributes
  const eyes = boxOf(bald.getObjectByName('Eyes')).getCenter(new T.Vector3())
  for (const hairDetail of ['high', 'low']) {
    const root = make({ hairDetail }), after = root.getObjectByName('Skin').geometry.attributes
    assert.deepEqual(after.position.array, before.position.array)
    for (const key of ['color', 'position']) {
      const strands = model => model.getObjectByName('Bristles').geometry.attributes[key].array
      assert.deepEqual(strands(root), strands(bald))
    }
    const areas = new Set()
    for (let i = 0; i < before.position.count; i++) {
      const [x, y, z] = new T.Vector3().fromBufferAttribute(before.position, i).sub(eyes).multiplyScalar(1000).toArray()
      const light = after.color.getX(i)/before.color.getX(i)
      assert.ok(light > .60 && light <= 1)
      if (y < -180 || (Math.abs(x) < 40 && Math.abs(y) < 20 && z > -25)) assert.equal(light, 1)
      if (light >= .96 || light < .64) continue
      if (Math.abs(x) < 40 && y > 40 && y < 70 && z > -55) areas.add('forehead')
      if (Math.abs(x) > 60 && y > 5 && y < 30 && z > -80) areas.add('temples')
      if (y < -35 && y > -85 && z < -105) areas.add('nape')
    }
    assert.deepEqual(areas, new Set(['forehead', 'temples', 'nape']))
  }
})

test('every hairstyle and beard fits the head and leaves the face free', () => {
  const skin = boxOf(partOf({}, 'Skin')), eyes = boxOf(partOf({}, 'Eyes')), sizes = new Set()
  const looks = [...Object.keys(hairStyles).map(hair => ({ hair })), ...Object.keys(beardStyles).map(beard => ({ beard, hair: 'none' }))]
  for (const look of looks) for (const figure of look.beard ? [1] : [0, 1]) {
    const { root } = human({ ...look, figure }), name = JSON.stringify(look)
    let triangles = 0
    root.traverse(({ geometry }) => { if (geometry) triangles += geometry.index.count/3 })
    assert.ok(triangles < 75000, name + ' has ' + triangles + ' triangles')
    const mesh = root.getObjectByName(look.beard ? 'Bristles' : 'Hair')
    assert.equal(Boolean(mesh), look.hair !== 'none' || Boolean(look.beard), name)
    if (!mesh) continue
    const p = mesh.geometry.attributes.position, front = boxOf(root.getObjectByName('Eyes')), box = boxOf(mesh)
    assert.ok(p.array.every(Number.isFinite), name)
    if (look.hair === 'chignon') assert.ok(box.max.y > 1.77)
    if (look.hair) assert.ok(mesh.geometry.index.count < 33000*3, name)
    assert.ok(box.max.y < 1.75 + .13 && box.min.y > 1.1, name + ' reaches from ' + box.min.y + ' to ' + box.max.y)
    sizes.add(name + p.count + box.min.y)
    // Nothing hangs in front of the eyes.
    if (!look.beard) for (let i = 0; i < p.count; i++) assert.ok(!(p.getZ(i) > front.max.z - .012 && Math.abs(p.getX(i)) < front.max.x && p.getY(i) < front.max.y + .004 && p.getY(i) > front.min.y - .1), name + ' covers the face')
  }
  assert.ok(eyes.max.y < skin.max.y && sizes.size >= looks.length)
  for (const bad of [{ hair: 'mullet' }, { beard: 'toString' }, { grey: 2 }, { seed: -1 }, { moles: 1.5 }]) assert.throws(() => human(bad), RangeError)
})

// How far the inner surface stands out through the outer one, away from its edges.
function pokes(inner, outer, reach = Infinity) {
  const { index, attributes: { position: c, normal: n } } = outer.geometry, p = inner.geometry.attributes.position, edges = new Map(), rim = new Set()
  for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
    const pair = [index.getX(i + k), index.getX(i + (k+1)%3)].sort((a, b) => a - b), key = pair.join()
    edges.set(key, edges.has(key) ? null : pair)
  }
  for (const pair of edges.values()) pair?.forEach(v => rim.add(v))
  let worst = 0
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getX(i)) > reach) continue
    let best = .0009, j = -1
    for (let k = 0; k < c.count; k++) {
      const d = (c.getX(k) - p.getX(i))**2 + (c.getY(k) - p.getY(i))**2 + (c.getZ(k) - p.getZ(i))**2
      if (d < best) { best = d; j = k }
    }
    if (j >= 0 && !rim.has(j)) worst = Math.max(worst, (p.getX(i) - c.getX(j))*n.getX(j) + (p.getY(i) - c.getY(j))*n.getY(j) + (p.getZ(i) - c.getZ(j))*n.getZ(j))
  }
  return worst
}

test('shape comes from the body options and never from skin colour', () => {
  const usual = pointsOf({}, 'Skin').array, woman = pointsOf({ figure: 0 }, 'Skin').array
  for (const skin of Object.keys(skinTones)) {
    assert.deepEqual(pointsOf({ skin }, 'Skin').array, usual, skin)
    assert.deepEqual(pointsOf({ skin, figure: 0 }, 'Skin').array, woman, skin + ' woman')
  }
  const waist = options => {
    const p = pointsOf(options, 'Shirt')
    let most = 0
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - 1.08) < .03 && Math.abs(p.getX(i)) < .24) most = Math.max(most, p.getZ(i))
    return most
  }
  assert.ok(waist({ weight: -1 }) < waist({}) && waist({}) < waist({ weight: 1 }))
  // Each slider that shapes the face moves the face of a man and of a woman, and leaves the hands alone.
  for (const [figure, usual] of [[1, pointsOf({}, 'Skin').array], [0, woman]]) for (const key of ['headWidth', 'headLength', 'jaw', 'eyeSize', 'noseSize', 'noseWidth', 'ears', 'smile', 'speech', 'blink']) {
    const p = pointsOf({ figure, [key]: humanRanges[key][1] }, 'Skin')
    let face = 0
    for (let i = 0; i < p.count; i++) {
      const move = Math.hypot(p.array[3*i] - usual[3*i], p.array[3*i+1] - usual[3*i+1], p.array[3*i+2] - usual[3*i+2])
      if (usual[3*i+1] > 1.45) face = Math.max(face, move)
      else if (Math.abs(usual[3*i]) > .15 && key !== 'headLength') assert.ok(move < 1e-6, key + ' moves an arm')
    }
    assert.ok(face > .001, key + ' ' + face + ' at figure ' + figure)
  }
})

test('figure shapes the face as well as the body, on the same vertices', () => {
  // Sample the jaw, lips and brows at the same scale, using the distance from the
  // eyes to the crown. The different figures now have different head sizes.
  const faceOf = options => {
    const { root } = human({ hair: 'none', ...options }), skin = root.getObjectByName('Skin').geometry, p = skin.attributes.position
    const eyes = boxOf(root.getObjectByName('Eyes')), mouth = boxOf(root.getObjectByName('Mouth')), hairs = root.getObjectByName('Bristles').geometry.attributes.position
    const eyeY = (eyes.min.y + eyes.max.y)/2, mm = (boxOf(root.getObjectByName('Skin')).max.y - eyeY)/109
    const level = (mouth.min.y + mouth.max.y)/2 - 16*mm
    let jaw = 0, cheek = 0, brow = 0, lips = 0
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > eyes.max.z - 75*mm) {
      if (Math.abs(p.getY(i) - level) < 4*mm) jaw = Math.max(jaw, Math.abs(p.getX(i)))
      if (Math.abs(p.getY(i) - eyeY + 22*mm) < 4*mm) cheek = Math.max(cheek, Math.abs(p.getX(i)))
      if (Math.abs(p.getX(i)) < 4*mm && Math.abs(p.getY(i) - mouth.max.y + 4*mm) < 12*mm) lips = Math.max(lips, p.getZ(i) - mouth.max.z)
    }
    for (let i = 0; i < hairs.count; i++) brow += hairs.getY(i)/hairs.count
    return { taper: jaw/cheek, brow: (brow - eyeY)/mm, hairs: hairs.count/5, lips: lips/mm, eyes, index: skin.index.array, count: p.count }
  }
  for (const age of [30, 70]) {
    const [woman, between, man] = [0, .5, 1].map(figure => faceOf({ figure, age }))
    // A woman's jaw tapers more, her brows are finer, higher and more arched, and her lips are fuller.
    assert.ok(woman.taper < man.taper - .04, `jaw ${woman.taper} against ${man.taper} at ${age}`)
    assert.ok(woman.brow > between.brow + 2 && between.brow > man.brow + 2, `brows at ${woman.brow}, ${between.brow} and ${man.brow} at ${age}`)
    assert.ok(woman.hairs < .8*man.hairs && between.hairs < man.hairs, `${woman.hairs} brow hairs against ${man.hairs}`)
    assert.ok(woman.lips > man.lips + .7, `lips stand out ${woman.lips} against ${man.lips} at ${age}`)
    for (const other of [woman, between]) {
      assert.equal(other.count, man.count)
      assert.deepEqual(other.index, man.index)
    }
  }
  // The sliders still work from there.
  const woman = faceOf({ figure: 0 })
  assert.ok(faceOf({ figure: 0, brows: 1 }).hairs > woman.hairs && faceOf({ figure: 0, brows: -1 }).hairs < woman.hairs)
  assert.ok(faceOf({ figure: 0, jaw: 1 }).taper > woman.taper + .02 && faceOf({ figure: 0, jaw: -1 }).taper < woman.taper - .02)
  // The eyes keep their place in the lids: none of the face around them moves with the shaping alone.
  for (const figure of [0, .5]) {
    const eyes = faceOf({ figure }).eyes, wide = faceOf({ figure, jaw: 1, noseSize: 1, brows: 1 }).eyes
    assert.deepEqual([wide.min.toArray(), wide.max.toArray()], [eyes.min.toArray(), eyes.max.toArray()])
  }
  // A bare neck still meets the shoulders exactly, vertex on vertex.
  const joined = figure => {
    const { root } = human({ figure, shirt: 'none', hair: 'none' }), skin = root.getObjectByName('Skin').geometry.attributes.position.array, edge = root.getObjectByName('Shoulders').geometry.attributes.position.array
    const places = new Set()
    for (let i = 0; i < skin.length; i += 3) places.add(skin.subarray(i, i + 3).join())
    let shared = 0
    for (let i = 0; i < edge.length; i += 3) if (places.has(edge.subarray(i, i + 3).join())) shared++
    return shared
  }
  assert.ok(joined(0) > 20 && joined(0) === joined(.5) && joined(0) === joined(.89), `${joined(0)}, ${joined(.5)} and ${joined(.89)} shared`)
})

test('shaping widens or narrows a trunk and never moves what has no weight', () => {
  const { geometry, shape } = exampleBody(T, bodyShape), { position, normal, shapeWeight } = geometry.attributes
  const arrays = { position: position.array, normal: normal.array, weight: shapeWeight.array }
  const waist = p => { let w = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i+1] - 1.08) < .01 && shapeWeight.array[i] > .9) w = Math.max(w, p[i]); return w }
  const [narrow, neutral, wide] = [-.6, 0, 1.2].map(gain => shapeBody(shape, gain, arrays).position)
  assert.deepEqual(neutral, position.array)
  assert.ok(waist(narrow) < waist(neutral)*.85 && waist(wide) > waist(neutral)*1.3)
  let still = 0
  for (let i = 0; i < position.count; i++) if (!shapeWeight.getX(i) && !shapeWeight.getY(i)) {
    still++
    for (const shaped of [narrow, wide]) assert.deepEqual(shaped.subarray(i*3, i*3+3), position.array.subarray(i*3, i*3+3))
  }
  assert.ok(still > 200)
})

test('shape normals follow the deformed surface', () => {
  const shape = bodyShape({ trunk: [{ y: 0, width: .1, depth: .4, z: .02 }, { y: .5, width: .5, depth: .1, z: -.01 }, { y: 1, width: 0, depth: 0 }],
    limbs: [{ from: [.2, 0, 0], to: [.3, 1, .1], girth: .3 }] })
  for (const weight of [[1, 0, 0], [0, 1, 0]]) for (const y of [.2, .3, .7]) {
    // Tangents by finite difference on a plane through one point.
    const n = [.6, .48, .64], t = [[.8, -.36, -.48], [0, .8, -.6]], p = [.24, y, .05], e = 1e-5
    const at = q => shapeVertex(shape, .7, q, n, weight).slice(0, 3)
    const out = shapeVertex(shape, .7, p, n, weight).slice(3)
    for (const u of t) {
      const [a, b] = [at(p.map((v, i) => v + u[i]*e)), at(p.map((v, i) => v - u[i]*e))]
      near(a.reduce((s, v, i) => s + (v - b[i])/(2*e)*out[i], 0), 0, 1e-4)
    }
  }
})

test('shape input is validated', () => {
  const trunk = [{ y: 0, width: .5, depth: .5 }, { y: 1, width: .5, depth: .5 }]
  for (const bad of [{ trunk: [] }, { trunk: [...trunk].reverse() }, { trunk: [trunk[0], { y: NaN, width: 0, depth: 0 }] },
    { trunk, limbs: [{ from: [0, 0, 0], to: [0, 0, 0], girth: .1 }] }]) assert.throws(() => bodyShape(bad), RangeError)
  const shape = bodyShape({ trunk }), one = Float32Array.of(1, .5, 0), n = Float32Array.of(1, 0, 0)
  assert.throws(() => shapeBody(shape, -2, { position: one, normal: n, weight: one }), /collapses/)
  assert.throws(() => shapeBody(shape, NaN, { position: one, normal: n, weight: one }), RangeError)
  assert.throws(() => shapeBody(shape, 1, { position: one, normal: n, weight: Float32Array.of(0, 1, 3) }), /limb/)
})

test('attachShape keeps an existing material hook and cache key apart', () => {
  const shape = bodyShape({ trunk: [{ y: 0, width: .5, depth: .5 }, { y: 1, width: .5, depth: .5 }] })
  const source = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>' })
  const plain = new MeshStandardMaterial(), hooked = new MeshStandardMaterial(), shader = source()
  hooked.onBeforeCompile = s => { s.uniforms.mine = { value: 1 }; s.vertexShader += '\n// mine' }
  attachShape(plain, shape)
  const control = attachShape(hooked, shape, .5)
  hooked.onBeforeCompile(shader)
  assert.equal(shader.uniforms.mine.value, 1)
  assert.match(shader.vertexShader, /\/\/ mine/)
  assert.ok(shader.vertexShader.indexOf('foundryShape(transformed') > shader.vertexShader.indexOf('<begin_vertex>'))
  control.setGain(-.5)
  assert.equal(shader.uniforms.foundryGain.value, -.5)
  assert.throws(() => control.setGain(-3), RangeError)
  assert.notEqual(plain.customProgramCacheKey(), hooked.customProgramCacheKey())
  assert.throws(() => attachShape(hooked, shape), /already/)
})

const A = footDefaults.ankle
const foot = (x, y, z, more) => ({ ankle: [x, y, z], ...more })
const worldY = (input, out, i = 0) => (input.root ?? 0) + input.feet[i].ankle[1] + out.feet[i].offset[1]

test('flat ground needs no correction, at any heading, scale and root height', () => {
  for (const heading of [0, 1, -2.5]) for (const scale of [.5, 1, 1.4]) for (const root of [-3, 0, 2]) {
    const out = solveFeet({ feet: [foot(.1, A*scale, .3, { heading }), foot(-.1, A*scale, 0)], root, scale, ground: () => root })
    for (const f of out.feet) { near(f.offset[1], 0); near(f.pitch, 0); assert.ok(f.supported) }
    near(out.hip, 0)
  }
})

test('a continuous ramp tilts the sole along the heading and keeps it on the surface', () => {
  const slope = Math.tan(.2), ground = (x, z) => slope*z
  for (const [heading, pitch] of [[0, .2], [Math.PI, -.2], [Math.PI/2, 0]]) {
    const input = { feet: [foot(0, A, .4, { heading })], ground }, out = solveFeet(input)
    near(out.feet[0].pitch, pitch)
    // Distance from the ankle to the ground plane, measured square to the sole.
    near((worldY(input, out) - ground(0, .4))*Math.cos(pitch), A)
  }
  const steep = solveFeet({ feet: [foot(0, A, 0)], ground: (x, z) => 1.2*z })
  near(steep.feet[0].pitch, 0)
})

test('an 18 cm step never tilts the sole and picks the tread that carries it', () => {
  const ground = (x, z) => z >= 0 ? .18 : 0, run = footDefaults.heel + footDefaults.toe
  let tilted = 0
  for (let z = -.4; z <= .3; z += .005) {
    const input = { feet: [foot(0, A, z)], ground }, out = solveFeet(input), sole = worldY(input, out) - A
    if (out.feet[0].pitch) tilted++
    assert.ok(Math.abs(sole) < 1e-9 || Math.abs(sole - .18) < 1e-9, 'between treads ' + sole)
    if (z - footDefaults.heel >= 0) near(sole, .18)
    if (z + footDefaults.toe < 0) near(sole, 0)
    if (z - footDefaults.heel + run*.35 >= 0) near(sole, .18)
  }
  assert.equal(tilted, 0)
  // A low kerb is gentle enough for its rise, but it is not one continuous slope.
  near(solveFeet({ feet: [foot(0, A, 0)], ground: (x, z) => z > .05 ? .03 : 0 }).feet[0].pitch, 0)
})

test('a planted foot stays on its tread while the root rises, and swing is left alone', () => {
  const ground = (x, z) => z >= 0 ? .18 : 0
  for (let root = 0; root <= .18; root += .02) {
    const input = { root, ground, feet: [foot(.1, A, .2), foot(-.1, A, -.3), foot(0, A + .1, .1, { contact: 0 })] }
    const out = solveFeet(input)
    near(worldY(input, out, 0), .18 + A)
    near(worldY(input, out, 1), A)
    assert.deepEqual(out.feet[2].offset, [0, 0, 0])
    near(out.hip, Math.min(0, -root + footDefaults.slack))
  }
  // Both feet up: the hips follow. One foot up: they stay.
  near(solveFeet({ ground: () => .18, feet: [foot(.1, A, 0), foot(-.1, A, 0)] }).hip, .18)
  near(solveFeet({ ground, feet: [foot(.1, A, .3), foot(-.1, A, -.3)] }).hip, 0)
  near(solveFeet({ ground: () => .1, feet: [foot(0, A, 0, { contact: .5 })] }).feet[0].offset[1], .05)
})

test('lost support and disabling ease out, and a planted foot does not lag', () => {
  let floor = .1
  const planter = footPlanter({ ease: .2 }), feet = [foot(0, A, 0)], ground = () => floor
  const step = (more = {}) => planter.update({ feet, ground, dt: .05, ...more })
  near(step().feet[0].offset[1], .1)
  near(step({ root: .04 }).feet[0].offset[1], .06)
  near(step().feet[0].offset[1], .1)
  floor = null
  const fall = Array.from({ length: 5 }, () => step())
  assert.ok(fall.every(out => !out.feet[0].supported))
  const values = [.1, ...fall.map(out => out.feet[0].offset[1])]
  for (let i = 1; i < values.length; i++) assert.ok(values[i] < values[i-1] || values[i] === 0, values.join())
  near(values[4], 0)
  assert.ok(values[1] > .05)
  for (const nothing of [() => null, () => NaN, () => -Infinity, () => -9]) {
    const out = solveFeet({ feet, ground: nothing })
    assert.deepEqual(out, { feet: [{ offset: [0, 0, 0], pitch: 0, supported: false }], hip: 0 })
  }
  floor = .1
  for (let i = 0; i < 5; i++) step()
  near(step().feet[0].offset[1], .1)
  const off = Array.from({ length: 5 }, () => step({ enabled: false }).feet[0].offset[1])
  assert.ok(off[0] > .05 && off[0] < .1 && off[1] < off[0] && off[3] === 0 && off[4] === 0, off.join())
  for (let i = 0; i < 4; i++) step()
  near(step().feet[0].offset[1], .1)
  // No history: the first frame starts settled, and the gait input is never written.
  assert.deepEqual(feet, [foot(0, A, 0)])
  assert.throws(() => step({ dt: -1 }), RangeError)
})

test('foot input is validated', () => {
  const ground = () => 0, feet = [foot(0, A, 0)]
  for (const bad of [{ scale: 0 }, { scale: -1 }, { root: NaN }, { feet: [foot(0, NaN, 0)] }, { feet: [foot(0, A, 0, { contact: 2 })] },
    { feet: [foot(0, A, 0, { heading: Infinity })] }, { options: { ankel: .1 } }]) assert.throws(() => solveFeet({ feet, ground, ...bad }), RangeError)
  assert.throws(() => solveFeet({ feet }), TypeError)
})

test('both raised stands keep their contacts', () => {
  for (const height of [1.45, 1.75, 2.1]) for (const figure of [0, 1]) {
    const { root } = human({ height, figure, stand: 'step' })
    near(boxOf(root.getObjectByName('Ground')).max.y, .18, 1e-6)
    const p = root.getObjectByName('Soles').geometry.attributes.position
    let left = Infinity, right = Infinity
    for (let i = 0; i < p.count; i++) if (p.getX(i) > 0) left = Math.min(left, p.getY(i)); else right = Math.min(right, p.getY(i))
    near(left, .18, 1.5e-3)
    near(right, 0, 1.5e-3)
  }
  // On the ramp both soles lie on the slope: nothing below it, and contact over an area.
  const p = pointsOf({ stand: 'ramp' }, 'Soles'), slope = Math.tan(Math.PI/15)
  const gaps = Array.from({ length: p.count }, (_, i) => (p.getY(i) - (p.getZ(i) + .42)*slope)*Math.cos(Math.PI/15))
  assert.ok(Math.min(...gaps) > -2e-3, 'lowest ' + Math.min(...gaps))
  for (const side of [1, -1]) assert.ok(gaps.filter((gap, i) => gap < 2e-3 && p.getX(i)*side > 0).length > 20)
})

// The figure as its bones show it, with every bone turned back to rest when asked.
const seen = (options, rest) => {
  const { root } = human(options)
  if (rest) root.traverse(o => { if (o.isBone) { o.quaternion.identity(); if (o.name === 'hips') o.position.y = 0 } })
  root.updateMatrixWorld(true)
  return root
}
const placesOf = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld))

test('a skeleton changes nothing until a bone turns, and then everything follows', () => {
  const look = { figure: 0, hair: 'loose', beard: 'none', height: 1.6 }
  const statue = human(look).root, rigged = seen({ ...look, skeleton: 'humanoid' }), names = []
  rigged.traverse(o => { if (o.isBone) names.push(o.name) })
  assert.equal(names.length, 52)
  assert.equal(names[0], 'hips')
  for (const mesh of statue.children) {
    const own = rigged.getObjectByName(mesh.name), { skinWeight, skinIndex } = own.geometry.attributes
    assert.ok(own.isSkinnedMesh && !mesh.isSkinnedMesh, mesh.name)
    for (let i = 0; i < skinWeight.count; i++) {
      assert.equal(skinWeight.array[4*i] + skinWeight.array[4*i+1] + skinWeight.array[4*i+2] + skinWeight.array[4*i+3], 255, mesh.name)
      assert.ok(Math.max(...skinIndex.array.subarray(4*i, 4*i+4)) < 52)
    }
    const still = placesOf(mesh)
    placesOf(own).forEach((p, i) => assert.ok(p.distanceTo(still[i]) < 1e-5, mesh.name))
  }
  // The hips carry the whole figure, with eyes, hair and shoes.
  rigged.getObjectByName('hips').position.y += 1
  rigged.updateMatrixWorld(true)
  for (const mesh of statue.children) near(boxOf(rigged.getObjectByName(mesh.name)).min.y, boxOf(mesh).min.y + 1, 1e-5)
  // A pose is only how the bones are turned, and a statue has the same pose.
  const pose = { ...look, stand: 'seat', hold: 'left' }, posed = seen({ ...pose, skeleton: 'humanoid' }), fixed = human(pose).root
  for (const name of ['Skin', 'Trousers', 'Hair']) {
    const still = placesOf(fixed.getObjectByName(name))
    placesOf(posed.getObjectByName(name)).forEach((p, i) => assert.ok(p.distanceTo(still[i]) < 1e-5, name))
  }
  assert.ok(!fixed.getObjectByName('hips') && fixed.getObjectByName('leftGrip'))
  for (const bad of [{ skeleton: 'cat' }, { hold: 'toString' }, { grip: .2 }, { seat: 1 }]) assert.throws(() => human(bad), RangeError)
})

test('a seated figure rests on the seat with its soles on the floor or hanging', () => {
  for (const [options, floor] of [[{}, true], [{ detail: 'low' }, true], [{ figure: 0, height: 1.45, weight: 1 }, null], [{ height: 2.1, seat: .38 }, true], [{ height: 2.1, weight: -1 }, true], [{ height: 1.6, seat: .8 }, false]]) {
    const { root } = human({ ...options, stand: 'seat' }), seat = options.seat ?? .45, name = JSON.stringify(options)
    const lap = placesOf(root.getObjectByName('Trousers')).filter(p => p.z < .22)
    near(Math.min(...lap.map(p => p.y)), seat - .012, 4e-3)
    const soles = boxOf(root.getObjectByName('Soles')).min.y
    assert.ok(soles > -2e-3, name + ' sinks ' + soles)
    if (floor !== null) assert.equal(soles < 2e-3, floor, name + ' ' + soles)
    // Both hands lie on the thighs: each finger touches the cloth and none goes into it.
    const { position, normal } = root.getObjectByName('Trousers').geometry.attributes, names = human({ detail: options.detail, skeleton: 'humanoid', hair: 'none' }).root.getObjectByName('Skin')
    const skin = root.getObjectByName('Skin').geometry.attributes.position, { skinIndex } = names.geometry.attributes, gaps = {}
    for (let i = 0; i < skin.count; i++) {
      const part = names.skeleton.bones[skinIndex.getX(i)].name.match(/^(left|right)(Index|Middle|Ring|Little)/)?.[0]
      if (!part) continue
      let best = Infinity, j = 0
      for (let k = 0; k < position.count; k++) {
        const d = (position.getX(k) - skin.getX(i))**2 + (position.getY(k) - skin.getY(i))**2 + (position.getZ(k) - skin.getZ(i))**2
        if (d < best) { best = d; j = k }
      }
      const gap = (skin.getX(i) - position.getX(j))*normal.getX(j) + (skin.getY(i) - position.getY(j))*normal.getY(j) + (skin.getZ(i) - position.getZ(j))*normal.getZ(j)
      gaps[part] = Math.min(gaps[part] ?? 1, gap)
    }
    assert.equal(Object.keys(gaps).length, 8)
    for (const [part, gap] of Object.entries(gaps)) assert.ok(gap > -.006 && gap < .006, [name, part, gap].join(' '))
  }
})

test('a hand closes round what it holds', () => {
  for (const options of [{}, { figure: 0, height: 1.5 }, { height: 2.1, muscle: 1 }]) for (const grip of [.015, .02, .035, .05]) {
    const { root } = human({ ...options, hold: 'both', grip, hair: 'none', skeleton: 'humanoid' }), skin = root.getObjectByName('Skin'), names = skin.skeleton.bones.map(b => b.name)
    root.updateMatrixWorld(true)
    const places = placesOf(skin), { skinIndex } = skin.geometry.attributes
    for (const side of ['left', 'right']) {
      const held = root.getObjectByName(side + 'Grip'), into = held.matrixWorld.clone().invert(), up = new T.Vector3(0, 1, 0).transformDirection(held.matrixWorld)
      assert.ok(up.y > .95, 'upright ' + up.y)
      // Contact alone also passes if every finger curls over the back of the hand.
      const at = part => root.getObjectByName(side + part).getWorldPosition(new T.Vector3())
      const inward = side === 'left' ? -1 : 1, knuckle = at('MiddleProximal')
      assert.ok(-inward*at('Grip').x > grip, side + ' clears the other object')
      assert.ok((at('Grip').x - knuckle.x)*inward > grip*.6, side + ' holds toward the body')
      assert.ok((at('MiddleDistal').x - knuckle.x)*inward > 0, side + ' bends inward')
      assert.ok(at('ThumbDistal').y > knuckle.y, side + ' thumb above grip')
      for (const part of ['Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little']) {
        const own = places.filter((_, i) => names[skinIndex.getX(i)].startsWith(side + part)).map(p => p.clone().applyMatrix4(into)).filter(p => Math.abs(p.y) < .075)
        const gap = Math.min(...own.map(p => Math.hypot(p.x, p.z))) - grip
        assert.ok(gap > -.0025 && gap < .0025, [JSON.stringify(options), grip, side, part, gap].join(' '))
      }
    }
  }
})

test('a seated person holds a single object toward the centre', () => {
  for (const hold of ['left', 'right']) {
    const { root } = human({ hold, stand: 'seat', hair: 'none' })
    const grip = root.getObjectByName(hold + 'Grip')
    assert.ok((hold === 'left' ? 1 : -1)*grip.position.x > 0)
    assert.ok(Math.abs(grip.position.x) < .08)
    assert.equal(root.getObjectByName(hold === 'left' ? 'rightGrip' : 'leftGrip'), undefined)
  }
})

test('the saved people have the same parts as fresh ones', async () => {
  for (const file of ['woman', 'older-man']) {
    const bytes = readFileSync(new URL(`../examples/${file}.glb`, import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
    assert.ok(scene.getObjectByName('Eyes') && scene.getObjectByName('Hair') && scene.getObjectByName('Shirt'))
  }
})

test('facial hair dyes only the chosen strands and their skin shading, even on a bald head', () => {
  function face(beard, options = {}) {
    const { root } = human({ beard, hair: 'none', hairColour: 'black', grey: .3, ...options })
    return {
      strands: root.getObjectByName('Bristles').geometry.attributes.color.array,
      skin: root.getObjectByName('Skin').material.map.image.data
    }
  }
  const base = face('full'), white = face('full', { hairColour: 'white' })
  const parts = ['eyebrowColour', 'beardColour', 'moustacheColour']
  const changes = parts.map(key => face('full', { [key]: 'white' }))
  for (const key of ['strands', 'skin']) {
    const counts = [0, 0, 0]
    for (let i = 0; i < base[key].length; i++) {
      if (base[key][i] === white[key][i]) continue
      const region = changes.findIndex(change => change[key][i] === white[key][i])
      assert.ok(region >= 0)
      counts[region]++
      for (let j = 0; j < changes.length; j++) if (j !== region) assert.equal(changes[j][key][i], base[key][i])
    }
    assert.ok(counts.every(n => n > 0), key)
  }
  assert.deepEqual(face('full', { hairColour: 'white', eyebrowColour: 'black', beardColour: 'black', moustacheColour: 'followHair' }), changes[2])
  for (const style of ['none', 'moustache']) assert.deepEqual(face(style), face(style, { beardColour: 'white' }))
  const stubble = face('stubble')
  for (const key of ['beardColour', 'moustacheColour']) {
    const dyed = face('stubble', { [key]: 'white' })
    assert.deepEqual(stubble.strands, dyed.strands)
    assert.ok(stubble.skin.some((v, i) => v !== dyed.skin[i]))
  }
  for (const key of parts) assert.throws(() => human({ [key]: 'toString' }), RangeError)
})
