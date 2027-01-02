import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Color, Ray, Raycaster, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { hit } from '../src/hats.js'
import { jacketCuts } from '../src/jackets.js'
import { child, childHeight, childRanges, childSteps, clothColours, human, humanActions, humanFace, skinTones } from '../src/people.js'
import { animations } from '../site/playback.js'
import { installCanvas } from '../tools/node-canvas.js'
import { pixelRows } from '../ci/pixels.js'

const boxOf = o => new Box3().setFromObject(o, true)
const near = (a, b, tol = 1e-5, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} vs ${b}`)

const FORBIDDEN_MESHES = new Set(['Briefs', 'SportsTop', 'Chest', 'Shoulders', 'Midriff', 'Arms', 'Legs', 'Tuck'])

function soles(root) {
  const mesh = root.getObjectByName('Soles')
  const { position } = mesh.geometry.attributes, low = [Infinity, Infinity], v = new Vector3()
  root.updateMatrixWorld(true)
  for (let i = 0; i < position.count; i++) {
    const side = Number(position.getX(i) < 0)
    low[side] = Math.min(low[side], mesh.getVertexPosition(i, v).y)
  }
  return low
}

test('child stands on Y=0, defaults height by Snyder 1977 age medians, and repeats exactly', () => {
  const expectedHeights = { 4: 1.01, 6: 1.15, 8: 1.27, 9: 1.33, 10: 1.38, 12: 1.49, 14: 1.60 }
  for (const [ageStr, expected] of Object.entries(expectedHeights)) {
    const age = Number(ageStr)
    assert.equal(childHeight(age), expected)
    const { root } = child({ age, hair: 'none' })
    assert.equal(root.name, 'Child')
    assert.equal(root.getObjectByName('Shoes').material.name, 'trainers')
    near(boxOf(root).min.y, 0, 1e-5, `age ${age} floor`)
    near(boxOf(root.getObjectByName('Skin')).max.y, expected, 1e-5, `age ${age} crown`)
    root.traverse(({ name, geometry }) => {
      if (!geometry) return
      assert.ok(geometry.attributes.position.array.every(Number.isFinite), name)
      const n = geometry.attributes.normal
      for (let i = 0; i < n.count; i++) near(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), 1, 1e-5, name)
    })
  }
  // Explicit height override within 1.00..1.85 m works
  for (const [age, height] of [[4, 1.0], [9, 1.4], [14, 1.6], [14, 1.85]]) {
    const { root } = child({ age, height, hair: 'none' })
    near(boxOf(root).min.y, 0, 1e-5)
    near(boxOf(root.getObjectByName('Skin')).max.y, height, 1e-5)
  }
  // Deterministic repeatability
  const a = child({ age: 7, weight: .3, seed: 42 }).root.getObjectByName('Skin').geometry.attributes.position.array
  const b = child({ age: 7, weight: .3, seed: 42 }).root.getObjectByName('Skin').geometry.attributes.position.array
  assert.deepEqual(a, b)
})

test('child proportions follow Snyder 1977 head-to-stature ratios and are not a scaled-down adult', () => {
  // Snyder 1977 combined both-sexes stature in head heights
  const snyder = { 4: 5.66, 6: 6.23, 8: 6.75, 10: 7.06, 12: 7.44, 14: 7.77 }
  const ratios = {}
  for (const [ageStr, target] of Object.entries(snyder)) {
    const age = Number(ageStr)
    const { root } = child({ age, hair: 'none', skeleton: 'humanoid' })
    const skin = root.getObjectByName('Skin')
    const crown = boxOf(skin).max.y
    const chin = skin.geometry.attributes.position.getY(1126)
    const head = crown - chin
    const headsTall = crown / head
    ratios[age] = { head, headsTall, hipRatio: root.getObjectByName('leftUpperLeg').getWorldPosition(new Vector3()).y / crown }
    near(headsTall, target, 0.05, `age ${age} H/head`)
  }
  // 4-year-old has much larger head-to-height share and shorter leg ratio than 14-year-old
  assert.ok(ratios[4].headsTall < ratios[10].headsTall && ratios[10].headsTall < ratios[14].headsTall)
  assert.ok(ratios[4].hipRatio < ratios[14].hipRatio - 0.03)
  // A tall teenager's head keeps close to its own size.
  const tall = child({ age: 14, height: 1.85, hair: 'none' }).root.getObjectByName('Skin')
  near((1.85 - tall.geometry.attributes.position.getY(1126))/ratios[14].head, 1.85/1.6*(.2 + .8*1.6/1.85), .01)
  // Shape never depends on skin tone
  const base = child({ age: 8, skin: 'light' }).root.getObjectByName('Skin').geometry.attributes.position.array
  for (const skin of Object.keys(skinTones)) {
    assert.deepEqual(child({ age: 8, skin }).root.getObjectByName('Skin').geometry.attributes.position.array, base, skin)
  }
})

test('child rejects adult traits, underwear, bare garments and out-of-range inputs', () => {
  const rejected = [
    { figure: 0 }, { figure: 1 }, { muscle: 0.5 }, { beard: 'full' }, { beard: 'none' },
    { beardColour: 'brown' }, { moustacheColour: 'brown' }, { grey: 0.2 },
    { complexion: 'weathered' }, { hair: 'balding' },
    { shirt: 'none' }, { trousers: 'none' }, { shoes: 'none' }, { top: 'polo' },
    { shoeStyle: 'classic' }, { shoeStyle: 'plain' }, { shoeStyle: 'heels' }, { shoeEU: 38 }, { heelRise: 0.03 },
    { tie: 'long' }, { scarf: 'loop' }, { earrings: 'invalid' }, { headphones: 'buds' }, { headphonesColour: 'invalid' },
    { age: 3 }, { age: 15 }, { age: 8.5 }, { height: 0.95 }, { height: 1.9 }, { height: NaN },
    { seat: 0.20 }, { seat: 0.70 }, { hold: 'beer' }, { bogus: 1 }
  ]
  for (const bad of rejected) {
    assert.throws(() => child(bad), RangeError, 'Should reject ' + JSON.stringify(bad))
  }
})

test('child is always fully dressed with no underwear and no body surface under clothes', () => {
  const outfits = [
    { age: 4, top: 't-shirt', bottom: 'trousers' },
    { age: 9, top: 'button-up', pattern: 'checks', bottom: 'trousers' },
    { age: 6, top: 't-shirt', bottom: 'skirt', skirt: 'red', skirtPattern: 'stripes' },
    { age: 12, top: 'button-up', bottom: 'dress', shirt: 'blue', pattern: 'marl' },
    { age: 14, bottom: 'skirt', detail: 'low' }
  ]
  for (const options of outfits) {
    const { root } = child(options)
    const names = []
    root.traverse(o => { if (o.isMesh) names.push(o.name) })
    for (const name of names) assert.ok(!FORBIDDEN_MESHES.has(name), `Forbidden mesh ${name} in ${JSON.stringify(options)}`)
    assert.ok(names.includes('Shirt') && names.includes('Trousers') && names.includes('Shoes') && names.includes('Soles'))
    if (options.bottom !== 'trousers') assert.ok(names.includes('Skirt'))
  }
})

test('child stands on flat, ramp, step and seat, and holds mug or generic grip', () => {
  for (const age of [4, 9, 14]) {
    for (const stand of ['flat', 'ramp', 'step', 'seat']) {
      const seat = age === 4 ? 0.28 : 0.40
      const { root } = child({ age, stand, ...(stand === 'seat' ? { seat } : {}) })
      near(boxOf(root).min.y, 0, 1e-4, `age ${age} ${stand} floor`)
      if (stand === 'seat') {
        const prop = root.getObjectByName('Seat')
        assert.ok(prop)
        near(boxOf(prop).max.y, seat, 1e-4)
      }
    }
    for (const hold of ['left', 'right', 'both', 'left-mug', 'right-mug']) {
      const { root } = child({ age, hold })
      assert.ok(root.getObjectByName(hold.startsWith('left') ? 'leftGrip' : 'rightGrip'))
    }
  }
})

test('child Idle, Walk, Run and Sit actions fit shorter legs and keep foot/seat contact', () => {
  for (const [age, seat] of [[4, 0.28], [9, 0.36], [14, 0.44]]) {
    const { root } = child({ age, skeleton: 'humanoid', bottom: age === 9 ? 'skirt' : 'trousers' })
    const actions = humanActions(root, { seat })
    assert.deepEqual(actions.map(a => a.name), ['Idle', 'Walk', 'Run', 'Sit'])
    const [idle, walk, run, sit] = actions
    assert.ok(run.stride > walk.stride && walk.stride > 0)
    for (const motion of [idle, walk, run, sit]) {
      for (let i = 0; i <= 12; i++) {
        motion.sample(motion.duration * i / 12)
        const floor = Math.min(...soles(root))
        assert.ok(Number.isFinite(floor) && floor > -0.003, `age ${age} ${motion.name} frame ${i} floor=${floor}`)
      }
      if (motion === sit) {
        const prop = root.getObjectByName('Seat')
        assert.ok(prop)
        near(boxOf(prop).max.y, seat, 1e-4)
      }
      motion.reset()
    }
    assert.equal(root.getObjectByName('Seat'), undefined)
  }
})

test('child leather shoes scale with the ankle and retain their colour and contact through poses and GLB', async () => {
  installCanvas()
  for (const detail of ['high', 'low']) for (const [age, height, shoeSize, shoes, seat] of [
    [4, 1, .92, 'wine', .28], [9, 1.33, 1, '#884028', .36], [14, 1.6, 1.08, 'brown', .44], [14, 1.85, 1.08, 'navy', .5]
  ]) {
    const { root } = child({ age, height, shoeSize, detail, shoes, shoeStyle: 'leather', skeleton: 'humanoid', bottom: age === 9 ? 'skirt' : 'trousers' })
    const upper = root.getObjectByName('Shoes'), sole = boxOf(root.getObjectByName('Soles'))
    assert.equal(upper.material.name, 'leather')
    const expected = new Color(clothColours[shoes] ?? shoes), colour = upper.geometry.attributes.color
    const dye = new Color().fromBufferAttribute(colour, 0)
    // The polish shades each point of the upper without changing the dye.
    near(dye.g/dye.r, expected.g/expected.r)
    near(dye.b/dye.r, expected.b/expected.r)
    // Both trouser cuffs and knit leggings break over the lower shoe.
    const hem = boxOf(root.getObjectByName('Trousers')).min.y
    assert.ok(hem > sole.max.y && hem < .025*height)
    const length = sole.max.z - sole.min.z
    assert.ok(length > .14*height*shoeSize && length < .17*height*shoeSize)
    for (const side of ['left', 'right']) {
      const ankle = root.getObjectByName(side + 'Foot').getWorldPosition(new Vector3())
      assert.ok(Math.abs(boxOf(upper).max.y - ankle.y) < .01*height)
      // A section below the ankle must have a wall on each side of the foot.
      ankle.y = .024*height
      for (const sign of [-1, 1]) {
        const [wall] = new Raycaster(ankle, new Vector3(sign, 0, 0)).intersectObject(upper)
        assert.ok(wall && wall.distance > .005*height && wall.distance < .03*height)
      }
    }
    for (const y of soles(root)) near(y, 0)
    for (const action of humanActions(root, { seat })) {
      for (const t of [.25, .75, 1]) {
        action.sample(t * action.duration)
        const floor = Math.min(...soles(root))
        assert.ok(floor >= -.001)
        if (action.name !== 'Sit') near(floor, 0, .001)
      }
      action.reset()
    }
    if (age === 9) {
      const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
      const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
      const loaded = scene.getObjectByName('Shoes')
      assert.ok(loaded.isSkinnedMesh)
      assert.equal(loaded.material.name, 'leather')
      assert.deepEqual(loaded.geometry.attributes.color.array, colour.array)
      for (const y of soles(scene)) near(y, 0)
    }
  }
})

test('boots stay on the shin as the ankle flexes, with hems and calves inside', async () => {
  installCanvas()
  for (const [make, height, seat, options] of [
    [child, 1, .28, { age: 4, shoeSize: .92, bottom: 'skirt' }],
    [child, 1.6, .44, { age: 14, shoeSize: 1.08, bottom: 'shorts' }],
    [child, 1.85, .5, { age: 14, shoeSize: 1.08, bottom: 'shorts' }],
    [human, 1.45, .4, { weight: 1, figure: 0, bottom: 'wide', shoeEU: 42 }],
    [human, 2.1, .55, { weight: -1, bottom: 'trousers', shoeEU: 42 }]
  ]) for (const detail of ['high', 'low']) {
    const { root } = make({ ...options, height, detail, shoes: 'wine', shoeStyle: 'boots', skeleton: 'humanoid' })
    const scale = height/1.75, upper = root.getObjectByName('Shoes'), sole = boxOf(root.getObjectByName('Soles'))
    const ankle = root.getObjectByName('leftFoot').getWorldPosition(new Vector3())
    const shin = root.getObjectByName('leftLowerLeg'), knee = shin.getWorldPosition(new Vector3())
    near(boxOf(upper).max.y, ankle.y + .211*scale, .002)
    if (options.shoeEU) near(sole.max.z - sole.min.z, .267 + .016*scale + .01, .006)
    for (const y of soles(root)) near(y, 0)
    const cuff = upper.geometry.attributes.position
    let top = 0
    for (let i = 0; i < cuff.count; i++) if (cuff.getX(i) > 0 && cuff.getY(i) > cuff.getY(top)) top = i
    const inShin = () => shin.worldToLocal(upper.getVertexPosition(top, new Vector3()))
    const rim = inShin()
    for (const name of ['Trousers', 'Legs', 'Seams', 'Bindings']) {
      const mesh = root.getObjectByName(name)
      if (!mesh) continue
      const index = mesh.geometry.index.array, edge = new Vector3()
      // Coarse triangles can reach from the hem to the knee. Intersect
      // their edges with the opening, even when both ends are clear.
      const y = ankle.y + .2*scale, axis = ankle.clone().lerp(knee, (y - ankle.y)/(knee.y - ankle.y))
      const points = Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
      for (let i = 0; i < index.length; i += 3) for (let j = 0; j < 3; j++) {
        const a = points[index[i+j]], b = points[index[i+(j+1)%3]]
        if (a.x < 0 || a.y > y || b.y <= y) continue
        edge.lerpVectors(a, b, (y - a.y)/(b.y - a.y))
        assert.ok(Math.hypot(edge.x - axis.x, (edge.z - axis.z)/1.06) < .065*scale, name)
      }
    }
    for (const action of humanActions(root, { seat })) {
      for (const t of [.25, .75, 1]) {
        action.sample(t*action.duration)
        assert.ok(Math.min(...soles(root)) >= -.0015)
        near(inShin().distanceTo(rim), 0)
      }
      action.reset()
    }
    if (options.age === 4 || height === 2.1) {
      const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
      const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
      assert.equal(scene.getObjectByName('Shoes').material.name, 'boots')
      for (const y of soles(scene)) near(y, 0)
    }
  }
})

test('the child mouth stays behind both corners and covers the opening during speech', () => {
  const limits = ['headWidth', 'headLength', 'jaw', 'eyeSize', 'eyeOpening', 'noseSize', 'noseWidth', 'noseBridge', 'noseTip', 'ears', 'brows', 'weight']
  const ray = new Ray(new Vector3(), new Vector3(0, 0, -1)), hit = new Vector3()
  for (const detail of ['high', 'low']) for (const age of [4, 9, 14]) for (const limit of [0, -1, 1]) {
    const options = Object.fromEntries(limits.map(key => [key, limit]))
    const { root } = child({ age, detail, ...options, hair: 'none', skeleton: 'humanoid', expressions: 'live' })
    root.updateMatrixWorld(true)
    const face = humanFace(root), skin = root.getObjectByName('Skin'), mouth = root.getObjectByName('Mouth')
    const at = (mesh, i) => mesh.getVertexPosition(i, new Vector3())
    // Upper edge, lower ridge and the nearest retained corner on the reduced mesh.
    const [top, bottom, side] = detail === 'low' ? [90, 146, 1067] : [521, 678, 4810]
    const lip = at(skin, top)
    // Keep skin triangles near the lips, including where a full smile takes them.
    const near = []
    const { index, attributes: { position } } = skin.geometry
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i)
      if (Math.abs(position.getX(a)) < .055 && Math.abs(position.getY(a) - lip.y) < .045 && position.getZ(a) > lip.z - .05)
        near.push([a, index.getX(i + 1), index.getX(i + 2)])
    }
    for (const expression of [{}, { blink: 1 }, { smile: 1 }, { pucker: 1 }, { speech: 1 }, { smile: 1, pucker: 1, speech: 1 }]) {
      face.set({ smile: 0, pucker: 0, speech: 0, blink: 0, ...expression })
      const label = JSON.stringify({ age, detail, limit, ...expression })
      const cheek = near.map(ids => ids.map(i => at(skin, i)))
      const corner = Math.abs(at(skin, side).x)
      const dark = Array.from({ length: mouth.geometry.attributes.position.count }, (_, i) => at(mouth, i))
      // The hollow comes first, in pairs. The teeth after it are seen through the lips, but never outside their corners.
      const teeth = Array.from({ length: dark.length }, (_, i) => i).filter(i => mouth.geometry.attributes.color.getY(i) > .4*mouth.geometry.attributes.color.getX(i)), hollow = teeth[0]
      assert.ok(hollow >= 36 && hollow % 4 === 0 && teeth.length === dark.length - hollow, label)
      for (const i of teeth) if (Math.abs(dark[i].x) > corner) {
        ray.origin.set(dark[i].x, dark[i].y, 1)
        assert.ok(cheek.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) && hit.z > dark[i].z), label + ' tooth at ' + dark[i].x)
      }
      for (let i = 0; i < hollow; i += 2) {
        if (Math.abs(dark[i].x) < .9*corner) continue
        for (const t of [0, .5, 1]) {
          const p = dark[i].clone().lerp(dark[i + 1], t)
          ray.origin.set(p.x, p.y, 1)
          assert.ok(cheek.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) && hit.z > p.z), label + ' at ' + p.x)
        }
      }
      const upper = at(skin, top), lower = at(skin, bottom)
      const across = dark.slice(0, hollow).map(p => p.x)
      assert.ok(Math.min(...across) < -corner && Math.max(...across) > corner, label)
      if (expression.speech) {
        ray.origin.copy(upper).lerp(lower, .5)
        const index = mouth.geometry.index.array
        let covered = false
        for (let i = 0; i < index.length; i += 3)
          covered ||= !!ray.intersectTriangle(dark[index[i]], dark[index[i + 1]], dark[index[i + 2]], true, hit)
        assert.ok(covered, label)
      }
    }
  }
})

test('child supports live face, glasses, hats, low detail, merged mesh, steps and GLB export', async () => {
  installCanvas()
  // Steps generator yields and matches sync child()
  const gen = childSteps({ age: 10, glasses: 'round', hat: 'party', smile: 0.4 }, () => true)
  let steps = 0, next
  while (!(next = gen.next()).done) steps++
  assert.ok(steps > 20)
  assert.ok(next.value.root.getObjectByName('Glasses') && next.value.root.getObjectByName('Hat'))

  // Low detail + merged mesh
  const merged = child({ age: 8, detail: 'low', meshes: 'merged', skeleton: 'humanoid' }).root
  assert.ok(merged.getObjectByName('Figure'))
  near(boxOf(merged).min.y, 0, 1e-4)

  // Live face + studio playback + GLB round-trip
  const { root } = child({ age: 11, skeleton: 'humanoid', expressions: 'live', smile: 0.3, detail: 'low' })
  const face = humanFace(root)
  assert.ok(face)
  assert.equal(face.get().smile, 0.3)
  face.set({ smile: 0.7, blink: 0.5 })
  face.look(0.2, -0.1)
  const studioActions = animations('child', { age: 11, seat: 0.38 }, { root })
  assert.ok(studioActions.some(a => a.name === 'Walk') && studioActions.some(a => a.name === 'Expressions'))

  const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  const loadedFace = humanFace(scene)
  assert.ok(loadedFace)
  near(loadedFace.get().smile, 0.7, 1e-5)
  near(loadedFace.get().blink, 0.5, 1e-5)
  scene.traverse(o => { if (o.isMesh) assert.ok(!FORBIDDEN_MESHES.has(o.name)) })
})

test('child jackets and long sleeves fit ages 4, 9 and 14 across weights, poses, bottoms, detail and GLB', async () => {
  const placed = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
  const faces = mesh => { const { array } = mesh.geometry.index; return Array.from({ length: array.length / 3 }, (_, t) => [...array.subarray(3 * t, 3 * t + 3)]) }

  function buried(root, size) {
    const [cloth, legs] = ['Jacket', 'Trousers'].map(name => { const mesh = root.getObjectByName(name); return { rest: mesh.geometry.attributes.position, faces: faces(mesh), at: placed(mesh) } })
    let low = Infinity, inner = 0, all = 0
    for (let i = 0; i < cloth.rest.count; i++) low = Math.min(low, cloth.rest.getY(i))
    const thighs = legs.faces.map(face => face.map(i => legs.at[i])), ray = new Ray(), at = new Vector3()
    for (const face of cloth.faces) {
      if (face.every(i => cloth.rest.getY(i) > low + .09 * size) || face.every(i => Math.abs(cloth.rest.getX(i)) < .08 * size && cloth.rest.getZ(i) < 0)) continue
      const [a, b, c] = face.map(i => cloth.at[i])
      ray.origin.copy(a).add(b).add(c).divideScalar(3)
      ray.direction.copy(b).sub(a).cross(at.copy(c).sub(a))
      const area = ray.direction.length()
      if (!area) continue
      ray.direction.normalize()
      all += area
      let near = .045 * size, inside = false
      for (const [p, q, r] of thighs) if (ray.intersectTriangle(p, q, r, false, at)) {
        const far = at.distanceTo(ray.origin)
        if (far < near) { near = far; inside = p.clone().sub(q).cross(at.copy(r).sub(q)).dot(ray.direction) < 0 }
      }
      if (inside && near > .003) inner += area
    }
    return 100 * inner / all
  }

  function through(root, size) {
    const jacket = root.getObjectByName('Jacket'), shirt = root.getObjectByName('Shirt')
    const rest = jacket.geometry.attributes.position, worn = shirt.geometry.attributes.position
    const at = placed(jacket).map(p => p.multiplyScalar(1000)), cloth = faces(jacket).flat().flatMap(i => at[i].toArray()), drawn = new Set(shirt.geometry.index.array)
    const ahead = new Vector3(0, 0, 1).transformDirection(root.getObjectByName('upperChest').matrixWorld), points = placed(shirt)
    const front = Array.from({ length: rest.count }, (_, i) => i).filter(i => rest.getZ(i) > .03 * size)
    let worst = 0, low = Infinity
    for (let i = 0; i < rest.count; i++) low = Math.min(low, rest.getY(i))
    for (const i of drawn) {
      if (worn.getZ(i) < .03 * size || worn.getY(i) < low + .12 * size) continue
      const beside = Math.min(...front.filter(j => Math.abs(rest.getY(j) - worn.getY(i)) < .02 * size && rest.getX(j) * worn.getX(i) > 0).map(j => Math.abs(rest.getX(j))))
      if (!(Math.abs(worn.getX(i)) > beside + .008 * size)) continue
      const p = points[i].multiplyScalar(1000).addScaledVector(ahead, -40), far = hit(cloth, p, ahead)
      if (far < 40) worst = Math.max(worst, 40 - far)
    }
    return worst
  }

  // Ages 4, 9, 14 at weight limits, standing, walking, running, seated, high & low detail
  const cases = [
    { age: 4, weight: -1, jacket: 'zip', seat: 0.28, top: 't-shirt' },
    { age: 4, weight: 1, jacket: 'blazer', seat: 0.28, top: 'button-up', shirt: 'white' },
    { age: 9, weight: 0, jacket: 'blazer', seat: 0.36, top: 'button-up', shirt: 'white' },
    { age: 14, weight: -1, jacket: 'zip', seat: 0.44, top: 't-shirt' },
    { age: 14, weight: 1, jacket: 'blazer', seat: 0.44, top: 'button-up', shirt: 'white' },
    { age: 14, height: 1.85, jacket: 'blazer', seat: 0.5, top: 'button-up', shirt: 'white' }
  ]
  for (const { seat, ...body } of cases) for (const detail of ['high', 'low']) {
    const options = { ...body, detail, hair: 'none', skeleton: 'humanoid' }, what = JSON.stringify(options)
    const size = childHeight(body.age) / 1.75, { root } = child(options)
    const look = when => {
      root.updateMatrixWorld(true)
      const share = buried(root, size), out = through(root, size)
      assert.ok(share < 4.5, `${share.toFixed(1)} % of the hem in a leg, ${when} ${what}`)
      assert.ok(out < 4, `the shirt ${out.toFixed(1)} mm through, ${when} ${what}`)
    }
    look('standing')
    for (const action of humanActions(root, { seat })) {
      for (const t of action.name === 'Sit' ? [1] : [.25, .75]) {
        action.sample(t * action.duration)
        look(action.name + ' ' + t)
      }
      action.reset()
    }
  }

  // Sleeve arm coverage and 150° elbow bend on 4 yr, 9 yr and 14 yr children
  for (const age of [4, 9, 14]) for (const options of [{ jacket: 'blazer', top: 'button-up' }, { jacket: 'zip', top: 't-shirt' }, { top: 'button-up', sleeves: 'long' }]) {
    const size = childHeight(age) / 1.75
    const { root } = child({ age, ...options, hair: 'none', skeleton: 'humanoid' })
    const what = JSON.stringify({ age, ...options })
    const sleeves = root.getObjectByName(options.jacket ? 'Jacket' : 'Sleeves')
    const { position, skinIndex, skinWeight } = sleeves.geometry.attributes
    const elbow = root.getObjectByName('leftLowerArm').getWorldPosition(new Vector3())
    const shoulder = root.getObjectByName('leftUpperArm').getWorldPosition(new Vector3())
    const skin = root.getObjectByName('Skin')
    const armX = shoulder.x, armTop = shoulder.y
    const high = Math.max(...[...new Set(skin.geometry.index.array)].filter(i => skin.geometry.attributes.position.getX(i) > armX && skin.geometry.attributes.position.getY(i) < armTop).map(i => skin.geometry.attributes.position.getY(i)))
    const cuff = Math.min(...Array.from({ length: position.count }, (_, i) => i).filter(i => position.getX(i) > armX).map(i => position.getY(i)))
    assert.ok(high > cuff + .01 * size && high < elbow.y - .03 * size, `${high} ${cuff} ${elbow.y} ${what}`)
    const at = degrees => { root.getObjectByName('leftLowerArm').rotation.x = -degrees * Math.PI / 180; root.updateMatrixWorld(true); return placed(sleeves) }
    const straight = at(0), bent = at(150), bones = sleeves.skeleton.bones.map(b => b.name)
    assert.ok(bent.flatMap(p => p.toArray()).every(Number.isFinite))
    const shared = Array.from({ length: position.count }, (_, i) => i).filter(i => bones[skinIndex.getX(i)] === 'leftLowerArm' && skinWeight.getY(i) > 0)
    assert.ok(shared.length >= 12, `${shared.length} vertices bend with both bones ${what}`)
    for (const face of faces(sleeves)) for (let k = 0; k < 3; k++) {
      const [a, b] = [face[k], face[(k + 1) % 3]], before = straight[a].distanceTo(straight[b]), after = bent[a].distanceTo(bent[b])
      assert.ok(after < before + .09 * size, `${before} ${after} ${what}`)
    }
  }

  // Trousers, skirt, dress, colours, patterns, static (no skeleton), merged low detail, GLB round-trip
  for (const bottom of ['trousers', 'skirt', 'dress']) {
    for (const jacket of ['blazer', 'zip']) {
      const { root } = child({ age: 9, jacket, bottom, top: 'button-up', shirt: 'white', jacketColour: 'sand', jacketPattern: 'checks' })
      assert.ok(root.getObjectByName('Jacket') && root.getObjectByName('Fastenings'))
      if (bottom !== 'trousers') assert.ok(root.getObjectByName('Skirt'))
      root.traverse(o => { if (o.isMesh) assert.ok(!FORBIDDEN_MESHES.has(o.name)) })
    }
  }
  const sand = child({ age: 8, jacket: 'blazer', jacketColour: 'sand' }).root.getObjectByName('Jacket')
  assert.equal(sand.material.color.getHex(), new (sand.material.color.constructor)(clothColours.sand).getHex())
  const checked = child({ age: 8, jacket: 'zip', jacketPattern: 'checks' }).root.getObjectByName('Jacket')
  assert.equal(checked.material.map.name, 'checks')

  // Default child has no jacket
  const plain = child({ age: 9 }).root
  assert.ok(!plain.getObjectByName('Jacket') && !plain.getObjectByName('Fastenings'))

  // Low detail + merged mesh + GLB export
  const merged = child({ age: 10, jacket: 'zip', jacketPattern: 'marl', detail: 'low', meshes: 'merged', skeleton: 'humanoid' }).root
  assert.ok(!merged.getObjectByName('Jacket') && merged.getObjectByName('Figure').userData.parts)
  installCanvas()
  const { root: glbChild } = child({ age: 7, jacket: 'blazer', top: 'button-up', shirt: 'white', detail: 'low', skeleton: 'humanoid' })
  const bytes = await new GLTFExporter().parseAsync(glbChild, { binary: true })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  assert.deepEqual(scene.getObjectByName('Jacket').geometry.attributes.position.array, glbChild.getObjectByName('Jacket').geometry.attributes.position.array)

  // Validation and catalog match
  for (const key of ['jacket', 'jacketColour', 'jacketPattern', 'sleeves']) {
    assert.throws(() => child({ [key]: 'toString' }), RangeError)
  }
  const { parameters: p } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.child
  assert.deepEqual([p.jacket.enum, p.jacketColour.enum], [jacketCuts, Object.keys(clothColours)])
})

test('human remains unaffected by child additions', () => {
  const { root } = human({ height: 1.75, figure: 1, age: 30 })
  assert.equal(root.name, 'Human')
  near(boxOf(root).min.y, 0, 1e-5)
  near(boxOf(root.getObjectByName('Skin')).max.y, 1.75, 1e-5)
  assert.ok(childRanges.age[0] === 4 && childRanges.age[1] === 14)
})
