import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bicycle, bicycleColours, bicycleFleet, bicycleRack, cyclePoint, fullLock, poseCycle } from '../src/bicycle.js'
import { animations } from '../site/playback.js'
import { pixelRows } from '../ci/pixels.js'
import catalog from '../catalog.json' with { type: 'json' }

const near = (a, b, within = .002) => assert.ok(Math.abs(a - b) <= within, `${a} instead of ${b}`)
const box = o => { o.updateWorldMatrix(true, true); return new Box3().setFromObject(o, true) }
const at = (root, name, p = [0, 0, 0]) => { root.updateWorldMatrix(true, true); return root.getObjectByName(name).localToWorld(new Vector3(...p)) }
const triangles = root => { let n = 0; root.traverse(o => { if (o.isMesh) n += o.geometry.index.count/3 }); return n }
const { parameters } = catalog.recipes.bicycle
const load = async name => {
  const file = readFileSync(new URL(`../examples/${name}.glb`, import.meta.url))
  return (await new GLTFLoader().register(pixelRows).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene
}

test('every frame, size and detail stands on the ground and is the size of a city bicycle', () => {
  for (const detail of parameters.detail.enum) for (const frame of parameters.frame.enum) for (const [size, post] of [[.46, .07], [.53, .13], [.6, .22]]) for (const bars of parameters.bars.enum) {
    const { root, places } = bicycle({ detail, frame, size, post, bars }), { min, max } = box(root), what = [detail, frame, size, bars].join(' ')
    assert.ok(Math.abs(min.y) < .006, what + ' touches the ground at ' + min.y)
    assert.ok(max.x - min.x > 1.7 && max.x - min.x < 1.9, what + ' is ' + (max.x - min.x) + ' long')
    assert.ok(max.z - min.z > .55 && max.z - min.z < .7, what + ' is ' + (max.z - min.z) + ' wide')
    // The saddle, the grips and the pedals are where the host is told.
    assert.ok(places.saddle[1] > .8 && places.saddle[1] < 1.13 && places.hands.left[1] > places.saddle[1] - .15, what)
    for (const [side, p] of Object.entries(places.feet)) assert.ok(at(root, side === 'left' ? 'PedalLeft' : 'PedalRight').distanceTo(new Vector3(p[0], p[1], 0)) < 1e-6)
    near(places.wheels.front[0] - places.wheels.rear[0], places.wheelbase, 1e-9)
    near(places.footprint.x1, max.x, .01); assert.ok(min.x >= places.footprint.x0 && min.z > places.footprint.z0 - .005 && max.z < places.footprint.z1 + .005)
  }
})

test('every triangle faces the way its normals do and no number is missing', () => {
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), m = new Vector3()
  for (const detail of parameters.detail.enum) for (const options of [{ basket: 'basket' }, { frame: 'step-through', stand: 'wheel-rack', lights: 'on', bars: 'flat' }, { frame: 'mixte', stand: 'down', mudguards: 'none', rack: 'none', chainguard: 'none' }]) bicycle({ detail, ...options }).root.traverse(o => {
    if (!o.isMesh) return
    const { position, normal } = o.geometry.attributes, index = o.geometry.index
    assert.ok([...position.array, ...normal.array].every(Number.isFinite), o.name)
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i)); b.fromBufferAttribute(position, index.getX(i + 1)).sub(a); c.fromBufferAttribute(position, index.getX(i + 2)).sub(a)
      n.set(0, 0, 0); for (let k = 0; k < 3; k++) n.add(m.fromBufferAttribute(normal, index.getX(i + k)))
      assert.ok(b.cross(c).dot(n) >= -1e-9, `${detail} ${o.name} triangle ${i/3}`)
    }
  })
})

test('the light levels cost no more than the bicycle Lunden had', () => {
  // Lunden's own had 2,424 triangles near and 800 far, in four draws.
  for (const [detail, most] of [['low', 2424], ['far', 800]]) for (const frame of ['diamond']) {
    const { layers } = bicycleFleet({ detail, frame }), count = layers.reduce((n, l) => n + l.geometry.index.count/3, 0)
    assert.ok(count <= most, detail + ' has ' + count); assert.deepEqual(layers.map(l => l.name), ['paint', 'trim', 'spokes'])
    near(count, triangles(bicycle({ detail, frame }).root), 0)
  }
})

test('the named parts turn about their own axles, and one mesh for many gives the same points', () => {
  const now = { wheel: -.8, crank: -1.9, steer: .5 }, options = { detail: 'low', basket: 'basket' }
  const { root, pivots, turn, places } = bicycle(options)
  turn(now)
  // Steering turns about the tilted head tube: a point on the axis stays, the front wheel's hub moves to the left.
  const rest = bicycle(options).root, hub = at(root, 'FrontWheel')
  assert.ok(at(root, 'SteeringAxis').distanceTo(at(rest, 'SteeringAxis')) < 1e-9)
  assert.ok(hub.z < -.01 && Math.abs(hub.z) < .05, 'hub at ' + hub.z)
  assert.ok(at(root, 'RearWheel').distanceTo(new Vector3(...places.wheels.rear)) < 1e-9)
  near(at(root, 'PedalRight').distanceTo(at(root, 'Crank')), places.crank.arm, 1e-9)
  // The pedals stay level while the crank goes round.
  near(at(root, 'PedalLeft', [0, 1, 0]).y - at(root, 'PedalLeft').y, 1, 1e-9)
  // Every vertex of the fleet's geometry, turned by its cyclePart, is a vertex of the nodes.
  const key = v => v.map(x => Math.round(x*5e3)).join(), found = new Set(), v = new Vector3()
  root.updateWorldMatrix(true, true)
  root.traverse(o => { if (o.isMesh) for (let i = 0; i < o.geometry.attributes.position.count; i++) { const p = v.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld).toArray(); for (const dx of [0, 1e-4]) for (const dy of [0, 1e-4]) for (const dz of [0, 1e-4]) found.add(key([p[0] + dx - 5e-5, p[1] + dy - 5e-5, p[2] + dz - 5e-5])) } })
  let count = 0
  for (const { name, geometry } of bicycleFleet(options).layers) {
    const { position: p, cyclePart: c } = geometry.attributes
    for (let i = 0; i < p.count; i++, count++) assert.ok(found.has(key(cyclePoint([p.getX(i), p.getY(i), p.getZ(i)], [c.getX(i), c.getY(i)], pivots, now))), name + ' vertex ' + i)
  }
  assert.ok(count > 2000)
})

test('nothing that turns with the bar runs into the frame, and the pedals clear the wheel', () => {
  for (const frame of parameters.frame.enum) for (const size of [.46, .6]) {
    const { places } = bicycle({ frame, size, detail: 'far' })
    // The toe may reach the mudguard at full lock, as on real ones, but the pedal itself must not.
    const guard = .374 + .005, pedal = places.crank.at[0] + Math.sqrt(places.crank.arm**2 - .06**2) + .045
    assert.ok(places.wheels.front[0] - guard > pedal - .01, frame + size + ': ' + (places.wheels.front[0] - guard - pedal))
    assert.ok(places.crank.at[1] - places.crank.arm > .1)
  }
  const { root } = bicycle({ stand: 'down' }), { min } = box(root.getObjectByName('Stand'))
  near(min.y, 0, .004)
  assert.ok(root.rotation.x < 0 && bicycle().root.rotation.x === 0)
})

test('options are checked, and the catalog has the same ones', () => {
  assert.deepEqual(parameters.colour.enum, Object.keys(bicycleColours))
  for (const options of [{ size: .7 }, { post: .3 }, { steer: 2 }, { crank: -1 }, { frame: 'tandem' }, { colour: 'pink' }, { colour: '#12' }, { rack: true }, { wheels: 3 }, { detail: 'medium' }]) assert.throws(() => bicycle(options), RangeError, JSON.stringify(options))
  for (const [key, p] of Object.entries(parameters)) for (const value of p.enum ?? [p.min, p.max]) bicycle({ detail: 'far', [key]: value })
  const colour = o => o.root.getObjectByName('Frame-Paint').material.color.getHex()
  assert.equal(colour(bicycle({ colour: '#123456' })), 0x123456); assert.equal(colour(bicycle({ colour: 'red' })), bicycleColours.red)
  const left = bicycle({ steer: 1 }); near(left.nodes.Steering.rotation.y, fullLock, 1e-9)
  assert.throws(() => bicycleRack({ detail: 'x' }), RangeError)
  const { min, max } = box(bicycleRack().root); near(min.y, 0, .001); assert.ok(max.y > .6 && max.y < .75 && max.x - min.x < .75)
})

test('a light shines only when it is on, and what is left out is gone', () => {
  const glow = lights => { const names = []; bicycle({ lights, detail: 'low' }).root.traverse(o => { if (o.material?.emissive?.getHex()) names.push(o.name) }); return names }
  assert.deepEqual(glow('off'), []); assert.deepEqual(glow('none'), []); assert.equal(glow('on').length, 2)
  const full = triangles(bicycle({ detail: 'low' }).root)
  for (const less of [{ mudguards: 'none' }, { rack: 'none' }, { chainguard: 'none' }, { lights: 'none' }, { stand: 'none' }]) assert.ok(triangles(bicycle({ detail: 'low', ...less }).root) < full, JSON.stringify(less))
  assert.equal(bicycle().places.basket, null)
  assert.ok(bicycle({ basket: 'basket' }).places.basket.y[0] > .7)
})

test('saved bicycles reload with their parts and pose', async () => {
  for (const name of ['bicycle', 'bicycle-basket']) {
    const scene = await load(name)
    for (const part of ['Frame', 'SteeringAxis', 'Steering', 'FrontWheel', 'RearWheel', 'Crank', 'PedalLeft', 'PedalRight']) assert.ok(scene.getObjectByName(part), part)
    const before = at(scene, 'FrontWheel')
    poseCycle(scene, { steer: .5 }); assert.ok(at(scene, 'FrontWheel').distanceTo(before) > .01)
    poseCycle(scene, { steer: 0 }); assert.ok(at(scene, 'FrontWheel').distanceTo(before) < 1e-6)
    assert.ok(scene.getObjectByName('Bicycle').userData.places.hands.left)
    const [demo] = animations('bicycle', {}, { root: scene }), crank = scene.getObjectByName('Crank')
    demo.sample(.5); assert.ok(Math.abs(crank.rotation.z) > .5)
    demo.reset(); near(crank.rotation.z, 0, 1e-6)
  }
})

test('it stands on the ground at every detail, on its stand and at full lock', () => {
  const low = mesh => { const { position } = mesh.geometry.attributes, v = new Vector3(); let y = Infinity; for (let i = 0; i < position.count; i++) y = Math.min(y, v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).y); return y }
  for (const detail of ['high', 'low', 'far']) for (const o of [{}, { stand: 'down' }, { steer: 1 }, { steer: -1, stand: 'down' }]) {
    const { root } = bicycle({ detail, ...o }), lows = {}
    root.updateMatrixWorld(true)
    root.traverse(mesh => { if (mesh.isMesh && !/Spokes$/.test(mesh.name)) lows[mesh.parent.name] = Math.min(lows[mesh.parent.name] ?? Infinity, low(mesh)) })
    near(Math.min(...Object.values(lows)), 0, 1e-6)
    if (!o.steer) for (const name of ['RearWheel', 'FrontWheel', ...o.stand ? ['Stand'] : []]) near(lows[name], 0, .0005)
  }
})
