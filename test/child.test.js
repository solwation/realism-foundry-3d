import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { child, childHeight, childRanges, childSteps, human, humanActions, humanFace, skinTones } from '../src/people.js'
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
    near(boxOf(root).min.y, 0, 1e-5, `age ${age} floor`)
    near(boxOf(root.getObjectByName('Skin')).max.y, expected, 1e-5, `age ${age} crown`)
    root.traverse(({ name, geometry }) => {
      if (!geometry) return
      assert.ok(geometry.attributes.position.array.every(Number.isFinite), name)
      const n = geometry.attributes.normal
      for (let i = 0; i < n.count; i++) near(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), 1, 1e-5, name)
    })
  }
  // Explicit height override within 1.00..1.60 m works
  for (const [age, height] of [[4, 1.0], [9, 1.4], [14, 1.6]]) {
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
    { shoeStyle: 'heels' }, { shoeEU: 38 }, { heelRise: 0.03 },
    { tie: 'long' }, { scarf: 'loop' }, { earrings: 'studs' }, { headphones: 'over-ear' },
    { age: 3 }, { age: 15 }, { age: 8.5 }, { height: 0.95 }, { height: 1.65 }, { height: NaN },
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

test('human remains unaffected by child additions', () => {
  const { root } = human({ height: 1.75, figure: 1, age: 30 })
  assert.equal(root.name, 'Human')
  near(boxOf(root).min.y, 0, 1e-5)
  near(boxOf(root.getObjectByName('Skin')).max.y, 1.75, 1e-5)
  assert.ok(childRanges.age[0] === 4 && childRanges.age[1] === 14)
})
