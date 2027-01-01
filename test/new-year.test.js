import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Matrix4, Vector3 } from 'three'
import { DecorBatch, surface } from '../src/decor.js'
import { newYear, newYearColours, newYearParts } from '../src/new-year.js'
import { haloMap, neonGlyph } from '../src/neon.js'
import { KINDS, sparkFall, sparkOut } from '../src/fireworks.js'
import { BURST_REACH, fireworkGlsl, fireworkUniforms, flare, flareGlsl, setBurst } from '../src/firework-sky.js'
import { animations } from '../site/playback.js'

test('New Year pieces stand on their still base and retain individual pivots', () => {
  for (const piece of ['cluster', 'bouquet', 'letters', 'streamers', 'confetti', 'fireworks']) {
    const triangles = []
    for (const detail of ['high', 'low']) {
      const { root } = newYear({ piece, detail })
      const box = new Box3().setFromObject(root, true)
      assert.ok(Math.abs(box.min.y) < 1e-6)
      assert.ok(Math.abs(box.min.x + box.max.x) < 1e-6)
      assert.ok(Math.abs(box.min.z + box.max.z) < 1e-6)
      let count = 0
      root.traverse(o => {
        assert.ok(o.name)
        if (!o.isMesh) return
        assert.ok(o.material.isMeshStandardMaterial)
        count += o.geometry.index.count / 3
      })
      triangles.push(count)
    }
    if (piece !== 'confetti') assert.ok(triangles[1] < triangles[0], piece)
  }
})

test('All balloon bodies, necks and knots have room in the fan and sill arrangements', () => {
  for (const piece of ['cluster', 'bouquet']) for (const seed of [0, 1, 23, 571, 65535]) {
    for (let count = 1; count <= 10; count++) {
      const { root } = newYear({ piece, count, seed, detail: 'low' })
      const { balloons } = root.userData
      assert.equal(balloons.length, count)
      const rooms = balloons.map(({ at, r, mouth }, i) => {
        assert.ok(root.getObjectByName('Balloon-' + i))
        return [[0, 1.06], [.74, .59], [1.31, .137]].map(([along, radius]) =>
          ({ centre: at.clone().addScaledVector(mouth, along * r), radius: radius * r }))
      })
      rooms.forEach((room, i) => {
        for (const other of rooms.slice(0, i)) for (const a of room) for (const b of other) {
          assert.ok(a.centre.distanceTo(b.centre) >= a.radius + b.radius)
        }
      })
    }
  }
})

test('Neon accepts Swedish marks, numbers and a second line', () => {
  const { root, setTime } = newYear({ piece: 'letters', text: 'Skål!\n2031' })
  const letters = root.children.filter(o => o.name.startsWith('Letter-'))
  assert.equal(letters.length, 9)
  assert.ok(letters[0].position.y > letters[5].position.y)
  const lamp = letters[0].children.find(o => o.material.name === 'Glass-0').material
  setTime(1)
  assert.notEqual(lamp.emissiveIntensity, 2)
  setTime(null)
  assert.equal(lamp.emissiveIntensity, 2)
})

test('App-provided seconds seek deterministically, including before a launch and back to the still', () => {
  const options = { piece: 'fireworks', count: 3, colour: 'midnight' }
  const made = newYear(options)
  const { root, setTime } = made
  const mesh = root.getObjectByName('Burst-0')
  const sample = t => {
    setTime(t)
    return mesh.geometry.attributes.position.array.slice()
  }
  const still = sample(null)
  const launch = sample(0)
  assert.equal(mesh.geometry.drawRange.count, 24)
  const top = sample(.9)
  assert.ok(top[1] > launch[1])
  const burst = sample(1.47)
  assert.notDeepEqual(burst, top)
  assert.deepEqual(sample(0), launch)
  sample(120)
  assert.deepEqual(sample(1.47), burst)
  assert.deepEqual(sample(null), still)
  assert.equal(animations('newYear', options, made, true).length, 0)
  const [demo] = animations('newYear', options, made)
  demo.sample(1.47)
  assert.deepEqual(mesh.geometry.attributes.position.array, burst)
  demo.reset()
  assert.deepEqual(mesh.geometry.attributes.position.array, still)
  for (const time of [-1, NaN, Infinity, '0']) assert.throws(() => setTime(time))
})

test('New Year limits are enforced by the module', () => {
  for (const options of [{ piece: 'bad' }, { count: 0 }, { count: 11 }, { seed: -1 }, { size: 2.1 },
    { detail: 'medium' }, { colour: 'bad' }, { scatter: 241 }, { piece: 'letters', text: ' ' }]) {
    assert.throws(() => newYear(options), RangeError)
  }
})

test('a small handful covers less table with the same foil size', () => {
  const width = scatter => {
    const { root } = newYear({ piece: 'confetti', scatter })
    const { min, max } = new Box3().setFromObject(root, true)
    return max.x - min.x
  }
  assert.ok(width(12) < .17)
  assert.ok(width(96) > .4)
  assert.ok(width(240) < .46)
})

// A host with its own batch and materials, as a room that mounts the parts has.
function room(seed = 571) {
  const batch = new DecorBatch(seed, true)
  return Object.assign(batch, { tinsel: surface('T', .1, 1), latex: surface('L', .2), mirror: surface('M', .1, 1), cloth: surface('C', .5),
    foil: newYearColours.foil, colors: newYearColours.balloons })
}
const count = batch => [...batch.parts.values()].flat().length

test('A host hangs clusters, bouquets, streamers and confetti in its own batch', () => {
  const { confetti, streamer, balloonCluster, balloonBouquet } = newYearParts
  const near = room(), at = new Vector3(2, 1, -3)
  balloonCluster(near, at, new Vector3(0, .75, .55), .6, 5, 0)
  assert.equal(near.root.userData.balloons.length, 5)
  for (const b of near.root.userData.balloons) assert.ok(b.at.distanceTo(at) < .5)
  assert.deepEqual(new Set(near.parts.keys()), new Set([near.latex, near.mirror, near.cloth]))
  const strip = room()
  streamer(strip, at, .5, 0xffffff, 0, .02)
  confetti(strip, 1, 2, 3, 4, 5, 12)
  assert.equal(count(strip), 13)
  const flakes = strip.parts.get(strip.tinsel).map(g => new Box3().setFromBufferAttribute(g.attributes.position))
  assert.ok(flakes.every(({ min, max }) => min.x > .98 && max.x < 2.02 && min.y > 2.99 && max.y < 3.02 && min.z > 3.98 && max.z < 5.02))
  const names = [], told = Object.assign(room(), { piece: (...args) => names.push(args.slice(0, 2).join('-')) })
  balloonCluster(told, at, new Vector3(0, .75, .55), .6, 2, 0)
  assert.deepEqual(names, ['Balloon-0', 'Balloon-1', 'Streamer-0', 'Streamer-2'])
})

test('A bouquet follows its post without changing shape', () => {
  const frame = new Matrix4().makeRotationY(-Math.PI / 2).setPosition(4.4, 1.16, -2)
  const own = room(), moved = room()
  newYearParts.balloonBouquet(own, 7, 1)
  newYearParts.balloonBouquet(moved, 7, 1, frame)
  // A balloon may turn about its own axis. Everything else moves with the post.
  const points = batch => batch.parts.get(batch.cloth).flatMap(g => Array.from({ length: g.attributes.position.count }, (_, i) => new Vector3().fromBufferAttribute(g.attributes.position, i)))
  const there = points(moved)
  points(own).forEach((p, i) => assert.ok(p.applyMatrix4(frame).distanceTo(there[i]) < 1e-5))
  own.root.userData.balloons.forEach(({ at, r, mouth }, i) => {
    const b = moved.root.userData.balloons[i]
    assert.ok(at.applyMatrix4(frame).distanceTo(b.at) < 1e-9 && mouth.transformDirection(frame).distanceTo(b.mouth) < 1e-9 && r === b.r)
  })
  // Out from the wall at +X into the room.
  for (const { at } of moved.root.userData.balloons) assert.ok(at.x <= 4.4 - .159 && at.x >= 4.4 - .231)
})

test('A host gets each neon letter in parts, with the paths of its glow', () => {
  for (const char of 'HAPYNEWR') {
    const { width, plate, tubes } = neonGlyph(char)
    const box = new Box3().setFromBufferAttribute(plate.attributes.position)
    assert.ok(Math.abs(box.min.x) < .005 && Math.abs(box.max.x - width) < .08 && box.max.y <= 1.001, char)
    assert.ok(tubes.every(({ glass, path, channel }) => !channel && glass.attributes.normal && path.length > 1))
  }
  assert.ok(neonGlyph('H').tubes.some(({ holders }) => holders.length))
  assert.ok(neonGlyph('H', true).tubes.every(({ holders }) => !holders.length))
  const other = neonGlyph('å', true)
  assert.ok(!other.plate && other.tubes.every(({ channel }) => channel))
  assert.ok(Math.max(...other.tubes.flatMap(({ path }) => path.map(([, y]) => y))) > 1)
  assert.deepEqual(neonGlyph(' ').tubes, [])
  const map = haloMap(16, other.tubes.map(({ path }) => path), other.width)
  assert.ok(map.image.data.some(n => n > 60))
  for (const bad of ['', 'AB', String.fromCodePoint(0x1f600), 7, undefined]) assert.throws(() => neonGlyph(bad), RangeError)
})

test('Sky fireworks take their motion from the same bursts', () => {
  const uniforms = fireworkUniforms(3), { fwAt, fwTint, fwHeart, fwGo, fwLean } = uniforms
  setBurst(uniforms, 1, { kind: 'willow', x: 2, y: 1, radius: .4, rise: 1.2, lean: .03, tint: [1, .5, .25], seed: 9 }, -.5)
  assert.deepEqual(fwAt.value[1].toArray(), [2, 1, -.5, .4])
  assert.deepEqual(fwTint.value[1].toArray(), [1, .5, .25, 0])
  assert.deepEqual(fwHeart.value[1].toArray(), [1, .5, .25, 9])
  assert.deepEqual(fwGo.value[1].toArray(), [1.2, KINDS.willow.life, KINDS.willow.trail, KINDS.willow.droop])
  assert.equal(fwLean.value[1], .03)
  assert.equal(sparkOut(0), 0)
  assert.ok(sparkOut(10) <= 1 && sparkFall('willow', 4) > sparkFall('peony', 4))
  assert.ok(flare(-1) === 0 && flare(.05) > .8 && flare(1) < .1 && BURST_REACH > 1)
  const shader = fireworkGlsl({ slots: 3, shells: 2, detail: 'low' })
  assert.ok(shader.includes(flareGlsl(3)) && shader.includes('uniform vec4 fwGo[3]') && !/undefined|NaN/.test(shader))
  assert.throws(() => fireworkUniforms(0), RangeError)
  for (const o of [{ shells: 1 }, { shells: 2.5 }, { detail: 'medium' }]) assert.throws(() => fireworkGlsl({ slots: 3, ...o }), RangeError)
})

test('balloons shade continuously across the split seam and streamers have rolled edges', () => {
  const { root } = newYear()
  const balloon = root.getObjectByName('Balloon-2-Latex')
  const { position, normal } = balloon.geometry.attributes
  const read = (a, i) => new Vector3().fromBufferAttribute(a, i)
  // The seam vertices belong to different triangles but share the same tangent plane.
  for (let i = 0; i <= 32; i++) {
    const first = 49 * i
    for (const attr of [position, normal]) assert.ok(read(attr, first).distanceTo(read(attr, first + 48)) < 1e-6)
  }
  const strip = newYear({ piece: 'streamers', count: 1 }).root.getObjectByName('Streamer-0-Cut foil')
  const p = strip.geometry.attributes.position
  const thickness = read(p, 2).distanceTo(read(p, 6))
  assert.ok(thickness > .0001 && thickness < .001)
  assert.ok(strip.material.metalness > .7 && strip.material.roughness < .25)
})

test('compact foil and balloon batches stay within their original triangle budgets', () => {
  for (const [piece, budget] of [['streamers', 268], ['cluster', 1192], ['bouquet', 1640]]) {
    let count = 0
    newYear({ piece, detail: 'low' }).root.traverse(m => {
      if (m.isMesh) count += m.geometry.index.count / 3
    })
    assert.ok(count <= budget, piece)
  }
})

test('the dark backing carries the ends of the luminous strokes, also on a phone', () => {
  for (const compact of [false, true]) {
    const { tubes, plate } = neonGlyph('E', compact), stroke = tubes[0]
    const path = stroke.path
    assert.ok(path.length > 7)
    for (const [x, y] of [path[0], path.at(-1)]) {
      const p = plate.attributes.position
      assert.ok(Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i))
        .some(v => Math.abs(v.y-y) < 1e-5 && Math.abs(v.z-.105) < 1e-5 && v.x > x+.03))
    }
    const { root } = newYear({ piece: 'letters', detail: compact ? 'low' : 'high' })
    let faces = 0
    root.traverse(m => { if (m.isMesh) faces += m.geometry.index.count/3 })
    if (compact) assert.ok(faces <= 3458)
  }
})
