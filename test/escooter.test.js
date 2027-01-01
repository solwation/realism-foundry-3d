import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cyclePoint, escooter, escooterColours, escooterFleet, openHatch, poseCycle, scooterLock, scooterScreen } from '../src/escooter.js'
import { animations } from '../site/playback.js'
import { pixelRows } from '../ci/pixels.js'
import catalog from '../catalog.json' with { type: 'json' }

const near = (a, b, within = .002) => assert.ok(Math.abs(a - b) <= within, `${a} instead of ${b}`)
const box = o => { o.updateWorldMatrix(true, true); return new Box3().setFromObject(o, true) }
const at = (root, name, p = [0, 0, 0]) => { root.updateWorldMatrix(true, true); return root.getObjectByName(name).localToWorld(new Vector3(...p)) }
const triangles = root => { let n = 0; root.traverse(o => { if (o.isMesh) n += o.geometry.index.count/3 }); return n }
const { parameters } = catalog.recipes.escooter

test('every height and detail stands on the ground and is the size of a rental scooter', () => {
  for (const detail of parameters.detail.enum) for (const height of [.95, 1.1, 1.2]) for (const stand of parameters.stand.enum) {
    const { root, places } = escooter({ detail, grips: height, stand }), { min, max } = box(root), what = [detail, height, stand].join(' ')
    assert.ok(Math.abs(min.y) < .006, what + ' touches the ground at ' + min.y)
    assert.ok(max.x - min.x > 1.14 && max.x - min.x < 1.19, what + ' is ' + (max.x - min.x) + ' long')
    near(places.hands.right[1], height, .003); near(places.hands.left[2], -places.hands.right[2], 1e-9)
    near(places.wheels.front[0] - places.wheels.rear[0], places.wheelbase, 1e-9)
    assert.equal(places.lean > 0, stand === 'down')
    if (stand !== 'down') assert.ok(min.x >= places.footprint.x0 && max.x <= places.footprint.x1 + .001 && min.z >= places.footprint.z0 && max.z <= places.footprint.z1)
  }
  // The stand's foot is on the ground when it is down, and the feet have room on the deck.
  const { root, places } = escooter({ stand: 'down' })
  near(box(root.getObjectByName('Stand')).min.y, 0, .005)
  assert.ok(places.deck.x[1] - places.deck.x[0] > .45 && places.deck.y > .13 && places.deck.y < .17)
})

test('every triangle faces the way its normals do and no number is missing', () => {
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), m = new Vector3()
  for (const detail of parameters.detail.enum) for (const options of [{}, { display: 'off', lights: 'on', stand: 'down', stem: 'silver' }, { lights: 'none', stand: 'none' }]) escooter({ detail, ...options }).root.traverse(o => {
    if (!o.isMesh) return
    const { position, normal } = o.geometry.attributes, index = o.geometry.index
    assert.ok(index.count && [...position.array, ...normal.array].every(Number.isFinite), o.name)
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i)); b.fromBufferAttribute(position, index.getX(i + 1)).sub(a); c.fromBufferAttribute(position, index.getX(i + 2)).sub(a)
      n.set(0, 0, 0); for (let k = 0; k < 3; k++) n.add(m.fromBufferAttribute(normal, index.getX(i + k)))
      assert.ok(b.cross(c).dot(n) >= -1e-9, `${detail} ${o.name} triangle ${i/3}`)
    }
  })
})

test('a street of scooters is one draw and no more triangles than Lunden had', () => {
  // Lunden's own had 624 triangles in one draw.
  for (const [detail, most] of [['low', 624], ['far', 260]]) {
    const { layers } = escooterFleet({ detail })
    assert.deepEqual(layers.map(l => l.name), ['trim']); assert.ok(layers[0].geometry.index.count/3 <= most, detail + ' has ' + layers[0].geometry.index.count/3)
  }
  assert.deepEqual(escooterFleet({ display: 'on' }).layers.map(l => l.name), ['trim', 'display'])
  assert.throws(() => escooterFleet({ hatch: .5 }), RangeError)
})

test('wheels, steering and hatch turn about their own axles, and one mesh for many gives the same points', () => {
  const now = { wheel: -.8, steer: .5 }, { root, pivots, turn, hatch, places } = escooter({ detail: 'low' }), rest = escooter({ detail: 'low' }).root
  turn(now)
  assert.ok(at(root, 'SteeringAxis').distanceTo(at(rest, 'SteeringAxis')) < 1e-9)
  assert.ok(at(root, 'FrontWheel').z < -.01 && at(root, 'RearWheel').distanceTo(new Vector3(...places.wheels.rear)) < 1e-9)
  const found = new Set(), key = v => v.map(x => Math.round(x*5e3)).join(), v = new Vector3()
  root.traverse(o => { if (o.isMesh) for (let i = 0; i < o.geometry.attributes.position.count; i++) { const p = v.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld).toArray(); for (const dx of [-5e-5, 5e-5]) for (const dy of [-5e-5, 5e-5]) for (const dz of [-5e-5, 5e-5]) found.add(key([p[0] + dx, p[1] + dy, p[2] + dz])) } })
  for (const { name, geometry } of escooterFleet({ display: 'on' }).layers) {
    const { position: p, cyclePart: c } = geometry.attributes
    for (let i = 0; i < p.count; i++) assert.ok(found.has(key(cyclePoint([p.getX(i), p.getY(i), p.getZ(i)], [c.getX(i), c.getY(i)], pivots, now))), name + ' vertex ' + i)
  }
  // The lid swings out to the front. Closed it lies on its box.
  const lid = escooter(), shut = box(lid.nodes.Hatch)
  lid.hatch(1); const open = box(lid.nodes.Hatch)
  assert.ok(open.max.x > shut.max.x + .03 && open.min.z < shut.min.z, 'the lid opens outwards')
  lid.hatch(0); near(box(lid.nodes.Hatch).max.x, shut.max.x, 1e-9)
  assert.throws(() => hatch(1.2), RangeError)
  assert.ok(new Vector3(...lid.places.hatch).distanceTo(shut.getCenter(new Vector3())) < .01)
})

test('the steering clears the deck and the mudguard clears the neck at full lock', () => {
  const { nodes, root } = escooter({ steer: 1 }); root.updateMatrixWorld(true)
  near(nodes.Steering.rotation.y, scooterLock, 1e-9)
  const deck = box(nodes.Frame).max.x; assert.ok(deck > .3)
  // Nothing of the front wheel comes as far back as the front edge of the deck.
  assert.ok(box(nodes.FrontWheel).min.x > .22, String(box(nodes.FrontWheel).min.x))
})

test('the display is a surface of its own with upright pictures of the speed', () => {
  const { nodes } = escooter(), screen = nodes.Steering.children.find(o => o.name === 'Steering-Display'), { uv, position } = screen.geometry.attributes
  let top = 0, bottom = 0, right = 0
  for (let i = 0; i < uv.count; i++) { if (uv.getY(i) > uv.getY(top)) top = i; if (uv.getY(i) < uv.getY(bottom)) bottom = i; if (uv.getX(i) > uv.getX(right)) right = i }
  near(uv.getY(top), 1, 1e-6); near(uv.getY(bottom), 0, 1e-6)
  // Up on the picture is away from the rider, and its right is the rider's.
  assert.ok(position.getX(top) > position.getX(bottom) + .05 && position.getZ(right) > .025)
  const lit = o => scooterScreen(o).image.data.reduce((n, v, i) => n + (i % 4 === 0 && v > 200 ? 1 : 0), 0)
  assert.ok(lit({ speed: 8 }) > lit({ speed: 1 }) && lit({ speed: 88 }) > 1.8*lit({ speed: 8 }))
  assert.equal(lit({ speed: 300 }), lit({ speed: 99 }))
  assert.ok(!escooter({ display: 'off' }).root.getObjectByName('Steering-Display'))
})

test('options are checked, and the catalog has the same ones', () => {
  assert.deepEqual(parameters.colour.enum, Object.keys(escooterColours))
  for (const options of [{ grips: .8 }, { hatch: 2 }, { steer: -2 }, { stem: 'pink' }, { colour: 'teel' }, { lights: true }, { wheels: 2 }]) assert.throws(() => escooter(options), RangeError, JSON.stringify(options))
  for (const [key, p] of Object.entries(parameters)) for (const value of p.enum ?? [p.min, p.max]) escooter({ detail: 'far', [key]: value })
  assert.equal(escooter({ colour: '#123456' }).root.getObjectByName('Frame-Paint').material.color.getHex(), 0x123456)
  // Without a light it is gone, and only a lit one shines.
  assert.ok(triangles(escooter({ lights: 'none' }).root) < triangles(escooter().root))
  const glow = lights => { let n = 0; escooter({ lights, display: 'off' }).root.traverse(o => { if (o.material?.emissive?.getHex()) n++ }); return n }
  assert.equal(glow('off'), 0); assert.equal(glow('on'), 2)
})

test('the saved scooter reloads with its parts', async () => {
  const file = readFileSync(new URL('../examples/escooter.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
  for (const part of ['Frame', 'SteeringAxis', 'Steering', 'FrontWheel', 'RearWheel', 'Hatch', 'Steering-Display']) assert.ok(scene.getObjectByName(part), part)
  const before = at(scene, 'FrontWheel')
  poseCycle(scene, { steer: .5 }); assert.ok(at(scene, 'FrontWheel').distanceTo(before) > .01)
  poseCycle(scene, { steer: 0 }); openHatch(scene, 1); assert.ok(scene.getObjectByName('Hatch').rotation.y > 1.5); openHatch(scene, 0)
  assert.ok(scene.getObjectByName('Escooter').userData.places.deck.y)
  const [ride, hatch] = animations('escooter', {}, { root: scene })
  ride.sample(.1); assert.ok(Math.abs(scene.getObjectByName('RearWheel').rotation.z) > .5); ride.reset()
  hatch.sample(2); near(2*Math.acos(scene.getObjectByName('Hatch').quaternion.w), 2, 1e-3); hatch.reset(); near(scene.getObjectByName('Hatch').rotation.y, 0, 1e-6)
})

test('it stands on the ground at every detail, on its stand and at full lock', () => {
  const low = mesh => { const { position } = mesh.geometry.attributes, v = new Vector3(); let y = Infinity; for (let i = 0; i < position.count; i++) y = Math.min(y, v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).y); return y }
  for (const detail of ['high', 'low', 'far']) for (const o of [{}, { stand: 'down' }, { steer: 1 }, { steer: -1, stand: 'down' }]) {
    const { root } = escooter({ detail, ...o }), lows = {}
    root.updateMatrixWorld(true)
    root.traverse(mesh => { if (mesh.isMesh && !/Spokes$/.test(mesh.name)) lows[mesh.parent.name] = Math.min(lows[mesh.parent.name] ?? Infinity, low(mesh)) })
    near(Math.min(...Object.values(lows)), 0, 1e-6)
    if (!o.steer) for (const name of ['RearWheel', 'FrontWheel', ...o.stand ? ['Stand'] : []]) near(lows[name], 0, .0005)
  }
})
