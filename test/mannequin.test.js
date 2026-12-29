import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, MeshStandardMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mannequin } from '../src/mannequin.js'
import { attachShape, bodyShape, shapeBody, shapeVertex } from '../src/body-shape.js'
import { footDefaults, footPlanter, solveFeet } from '../src/foot-contact.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, a + ' vs ' + b)
const bodyOf = options => mannequin(options).root.getObjectByName('Body').geometry
const boundsOf = options => new Box3().setFromObject(mannequin(options).root, true)

test('mannequin stands on Y=0 at the requested stature and repeats exactly', () => {
  for (const options of [{}, { height: 1.2 }, { height: 2.1 }, { build: -.6 }, { build: 1.2 }]) {
    const { min, max } = boundsOf(options)
    near(min.y, 0, 1e-5)
    near(max.y, options.height ?? 1.75, 1e-5)
    near(min.x, -max.x, 2e-3)
    const { position, normal } = bodyOf(options).attributes
    assert.ok(position.array.every(Number.isFinite))
    for (let i = 0; i < normal.count; i++) near(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1, 1e-5)
  }
  assert.deepEqual(bodyOf({ build: .4 }).attributes.position.array, bodyOf({ build: .4 }).attributes.position.array)
  for (const bad of [{ height: 1 }, { height: NaN }, { build: 2 }, { build: -1 }, { stand: 'stairs' }, { finish: 'skin' }]) {
    assert.throws(() => mannequin(bad), RangeError)
  }
})

test('the body is one closed surface with outward triangles', () => {
  for (const options of [{}, { build: 1.2 }, { stand: 'step' }]) {
    const { index, attributes: { position: p, normal: n } } = bodyOf(options), edges = new Map()
    let volume = 0, agree = 0
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => index.getX(i + k))
      for (const [u, v] of [[a, b], [b, c], [c, a]]) edges.set(u + '>' + v, (edges.get(u + '>' + v) ?? 0) + 1)
      const [A, B, C] = [a, b, c].map(k => [p.getX(k), p.getY(k), p.getZ(k)])
      const u = B.map((v, k) => v - A[k]), v = C.map((w, k) => w - A[k])
      const face = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
      volume += (A[0]*face[0] + A[1]*face[1] + A[2]*face[2])/6
      if (face[0]*n.getX(a) + face[1]*n.getY(a) + face[2]*n.getZ(a) > 0) agree++
    }
    for (const key of edges.keys()) assert.ok(edges.has(key.split('>').reverse().join('>')), 'open edge ' + key)
    assert.ok(volume > .045 && volume < .13, 'volume ' + volume)
    assert.ok(agree/(index.count/3) > .998, 'normals agree with ' + agree/(index.count/3))
  }
})

test('shaping widens or narrows the trunk and never moves head, hands or feet', () => {
  const { geometry, shape } = mannequin().neutral(), { position, normal, shapeWeight } = geometry.attributes
  const arrays = { position: position.array, normal: normal.array, weight: shapeWeight.array }
  const waist = p => { let w = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i+1] - 1.08) < .01 && shapeWeight.array[i] > .9) w = Math.max(w, p[i]); return w }
  const [narrow, neutral, wide] = [-.6, 0, 1.2].map(gain => shapeBody(shape, gain, arrays).position)
  assert.deepEqual(neutral, position.array)
  assert.ok(waist(narrow) < waist(neutral)*.85 && waist(wide) > waist(neutral)*1.3)
  const still = { head: 0, hand: 0, foot: 0 }
  for (let i = 0; i < position.count; i++) {
    const [x, y] = [position.getX(i), position.getY(i)]
    const part = y > 1.47 ? 'head' : y < .07 ? 'foot' : Math.abs(x) > .26 && y < .80 ? 'hand' : null
    if (!part) continue
    still[part]++
    for (const shaped of [narrow, wide]) assert.deepEqual(shaped.subarray(i*3, i*3+3), position.array.subarray(i*3, i*3+3), part)
  }
  for (const [part, count] of Object.entries(still)) assert.ok(count > 200, part + ' ' + count)
  // The two thighs must not pass through each other at the widest setting.
  for (let i = 0; i < position.count; i++) if (position.getY(i) < .7 && Math.abs(position.getX(i)) > .005) assert.ok(wide[i*3]*position.getX(i) > 0)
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

test('the saved mannequin and both raised stands keep their contacts', async () => {
  const bytes = readFileSync(new URL('../examples/mannequin.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  const body = scene.getObjectByName('Body')
  assert.deepEqual(body.geometry.attributes.position.array, bodyOf().attributes.position.array)
  assert.equal(body.material.name, 'ivory')
  for (const height of [1.2, 1.75, 2.1]) {
    const { root } = mannequin({ height, stand: 'step' })
    near(new Box3().setFromObject(root.getObjectByName('Ground'), true).max.y, .18, 1e-6)
    const p = bodyOf({ height, stand: 'step' }).attributes.position
    let left = Infinity, right = Infinity
    for (let i = 0; i < p.count; i++) if (p.getX(i) > .01) left = Math.min(left, p.getY(i)); else if (p.getX(i) < -.01) right = Math.min(right, p.getY(i))
    near(left, .18, 5e-4)
    near(right, 0, 5e-4)
  }
  // On the ramp both soles lie on the slope: nothing below it, and contact over an area.
  const p = bodyOf({ stand: 'ramp' }).attributes.position, slope = Math.tan(Math.PI/15)
  const gaps = Array.from({ length: p.count }, (_, i) => (p.getY(i) - (p.getZ(i) + .42)*slope)*Math.cos(Math.PI/15))
  assert.ok(Math.min(...gaps) > -5e-4, 'lowest ' + Math.min(...gaps))
  for (const side of [1, -1]) assert.ok(gaps.filter((gap, i) => gap < 5e-4 && p.getX(i)*side > 0).length > 40)
})
