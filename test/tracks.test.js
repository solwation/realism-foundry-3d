import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { grassField } from '../src/grass.js'
import { trodden } from '../src/grass-parts.js'
import { groundTracks, snowField } from '../src/track-ground.js'
import { trail } from '../src/track-gaits.js'
import { feet, footLength, fromHalf, shoeLength, sinks, toHalf, trackLog, trackWindow, treads, wheels } from '../src/track-map.js'
import { kindOf, print } from '../src/track-shapes.js'
import { passers, tracks } from '../src/tracks.js'
import { trackMoves } from '../site/track-play.js'

const close = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} instead of ${b}`)
const lay = (log, by, points, more) => { for (const [, mark] of trail({ by, points, ...more })) mark(log) }
const walked = (options, by = 'shoe') => { const log = trackLog(options), map = trackWindow(log, { cells: 512, cell: .006 }); lay(log, by, [[0, -1.4], [.1, 0], [0, 1.4]]); return { log, map } }
const most = (a, b) => { let d = 0; for (let i = 0; i < a.data.length; i++) d = Math.max(d, Math.abs(fromHalf(a.data[i]) - fromHalf(b.data[i]))); return d }

test('half floats keep what the map holds', () => {
  for (const v of [0, 1, -1, .25, -.0731, .00012, -3e-6, .3333]) close(fromHalf(toHalf(v)), v, Math.max(3e-8, Math.abs(v)/1000), 'half ' + v)
})

test('each print has the size of what made it, and lefts mirror rights', () => {
  close(shoeLength(42), .285, 1e-9)
  close(footLength(42), .265, 1e-9)
  for (const by of feet) for (const tread of by === 'shoe' ? treads : [undefined]) {
    const { edge, nu, nv, cell, length } = print(by, undefined, tread)
    let low = Infinity, high = -Infinity
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (edge[j*nu + i] > 0) { low = Math.min(low, j); high = Math.max(high, j) }
    close((high - low + 1)*cell, length, length*.13, by)
    assert.ok(low > 0 && high < nv - 1, by + ' has room round it')
    let wide = 0
    for (let i = 0; i < nu; i++) wide += Array.from({ length: nv }, (_, j) => edge[j*nu + i]).some(e => e > 0)
    // Measured prints: see Sources in RECIPES.md.
    const known = { cat: [.025, .038], hedgehog: [.026, .032], duck: [.062, .07] }[by]
    if (known) assert.ok(wide*cell > known[0] && wide*cell < known[1], `${by} is ${wide*cell} wide`)
  }
  const [right, left] = [1, -1].map(side => { const log = trackLog({ snow: .05 }), map = trackWindow(log, { cells: 128, cell: .004 }); log.stamp({ x: 0, z: 0, side }); return map })
  for (const [x, z] of [[.03, .08], [-.02, .1], [.01, -.1]]) close(right.at(-x, z)[0], left.at(x, z)[0], .012, 'mirror at ' + x)
  assert.ok(Math.abs(right.at(.042, .03)[0] - right.at(-.042, .03)[0]) > .005, 'a shoe is not the same on both sides')
})

test('snow is pressed as deep as it allows, with a soft edge pushed up', () => {
  for (const press of [.25, .55, .95]) { let last = 0; for (const deep of [.005, .01, .03, .07, .15, .3]) { const d = sinks(deep, press); assert.ok(d > last && d < deep, `${deep} under ${press}`); last = d } }
  assert.ok(sinks(.1, .95) > 1.4*sinks(.1, .3), 'a cat sinks less than a person')
  const { map } = walked({ snow: .07 })
  let low = 0, high = 0
  for (let i = 0; i < map.data.length; i += 4) { const h = fromHalf(map.data[i]); low = Math.min(low, h); high = Math.max(high, h) }
  assert.ok(low < -.04 && low > -.07, 'deepest ' + low)
  assert.ok(high > .003 && high < .02, 'rim ' + high)
  // In thin snow the lugs reach the ground, and what was between them stays.
  const log = trackLog({ snow: .008 }), thin = trackWindow(log, { cells: 128, cell: .004 })
  log.stamp({ x: 0, z: 0, tread: 'boot' })
  const left = []
  for (let x = -.03; x < .03; x += .004) for (let z = -.1; z < .1; z += .004) left.push(thin.surface(x, z))
  assert.ok(left.filter(h => h < .0015).length > left.length*.15, 'bare ground')
  assert.ok(left.filter(h => h > .003).length > left.length*.15, 'a tread that is left')
})

test('a wheel leaves one unbroken track through a bend, and the back one takes the shorter way', () => {
  for (const by of wheels) {
    const log = trackLog({ snow: .05 }), map = trackWindow(log, { cells: 1024, cell: .006 })
    const way = []
    for (let a = 0; a <= 1.4; a += .05) { way.push([1.6*Math.cos(a) - 1, 1.6*Math.sin(a) - .6]); log.roll('front', { by, x: way.at(-1)[0], z: way.at(-1)[1] }) }
    for (let a = .05; a < 1.3; a += .004) assert.ok(map.at(1.6*Math.cos(a) - 1, 1.6*Math.sin(a) - .6)[0] < -.015, by + ' breaks at ' + a)
  }
  const log = trackLog({ snow: .05 })
  lay(log, 'bicycle', [[0, 0], [0, 2], [1, 3.5], [3, 4]])
  const ends = log.marks.filter(m => m.tx !== undefined), near = (x, z) => Math.min(...ends.map(m => Math.hypot(m.tx - x, m.tz - z)))
  assert.ok(near(0, 2) < .1)
  assert.ok(new Set(ends.map(m => m.width)).size === 1)
  const rolling = trackLog({ snow: .05 })
  for (let z = 0; z < 1.2; z += .05) rolling.roll('w', { x: 0, z })
  assert.equal(rolling.marks.length, 1, 'a straight way is one mark')
  rolling.lift('w')
  rolling.roll('w', { x: 1, z: 0 })
  assert.equal(rolling.marks.length, 1, 'a wheel that was lifted starts anew')
})

test('new snow fills a print, and a thaw widens it until the ground shows', () => {
  const { log, map } = walked({ snow: .07 }), deepest = () => { let low = 0; for (let i = 0; i < map.data.length; i += 4) low = Math.min(low, fromHalf(map.data[i])); return low }
  const before = deepest()
  log.change({ snow: .02 }); map.pass()
  close(log.deepAt(0, 0), .09, 1e-9)
  close(deepest(), before*Math.exp(-.02/.022), .0015, 'filled')
  const thaw = walked({ snow: .07 }), bare = () => { let n = 0; for (let x = -.4; x < .4; x += .01) for (let z = -1; z < 1; z += .01) n += thaw.map.surface(x, z) < .002; return n }, seen = [bare()]
  for (let k = 0; k < 3; k++) { thaw.log.change({ melt: .02 }); thaw.map.pass(); seen.push(bare()) }
  assert.ok(seen[0] < seen[1] && seen[1] < seen[2] && seen[2] < seen[3], 'bare ground grows: ' + seen)
  thaw.log.change({ melt: .02 }); thaw.map.pass()
  assert.equal(thaw.log.deepAt(0, 0), 0)
  assert.ok(thaw.map.data.every(v => !fromHalf(v)), 'nothing is left when the snow is gone')
  assert.equal(thaw.log.marks.length, 0)
  const slow = trackLog({ snow: .05 })
  for (let k = 0; k < 40; k++) slow.change({ snow: .0001 })
  close(slow.deepAt(0, 0), .054, 1e-9, 'small falls add up')
})

test('grass lies the way it was walked, rises again, and is worn where many have walked', () => {
  const log = trackLog({ rise: 1800 }), map = trackWindow(log, { cells: 128, cell: .006 }), stamp = () => log.stamp({ x: 0, z: 0, heading: Math.PI/2 })
  stamp()
  const [, u, v, worn] = map.at(.05, 0)
  assert.ok(u > .8 && Math.abs(v) < .4, `along X: ${u}, ${v}`)
  assert.ok(worn < .1)
  log.tick(1800); map.pass()
  close(map.at(.05, 0)[1], u*Math.exp(-1), .06, 'a third is left')
  for (let k = 0; k < 60; k++) stamp()
  assert.ok(map.at(.05, 0)[3] > .8, 'worn')
  const wet = trackLog({ wet: 1 }), mud = trackWindow(wet, { cells: 128, cell: .006 })
  for (let k = 0; k < 5; k++) wet.stamp({ x: 0, z: 0 })
  const dry = trackLog(), dust = trackWindow(dry, { cells: 128, cell: .006 })
  for (let k = 0; k < 5; k++) dry.stamp({ x: 0, z: 0 })
  assert.ok(mud.at(0, .05)[3] > 2*dust.at(0, .05)[3], 'wet ground wears faster')
  assert.ok(mud.at(0, .05)[0] < -.005 && dust.at(0, .05)[0] === 0, 'and only wet ground takes a print')
  // Long grass stays down longer, by the place.
  const two = trackLog({ rise: x => x > 0 ? 14400 : 1800 }), both = trackWindow(two, { cells: 256, cell: .006 })
  for (const x of [-.4, .4]) two.stamp({ x, z: 0 })
  two.tick(3600); both.pass()
  assert.ok(both.at(.4, .05)[2] > 4*both.at(-.4, .05)[2])
  assert.deepEqual(trodden(() => [.5, 0, .1], 0, 0, .04), [.5, 0, .1])
  assert.ok(trodden(x => x > .1 ? [0, 1, 0] : [0, 0, 0], 0, 0, .5)[1] > .5, 'long grass is dragged along')
})

test('what is saved gives the same ground to somebody who comes later', () => {
  const { log, map } = walked({ snow: .06 })
  log.tick(600); log.change({ snow: .01 }); lay(log, 'dog', [[.6, 1.4], [.5, 0], [.7, -1.4]]); log.tick(4000.3); log.change({ melt: .004, wet: .4 })
  map.pass()
  const bytes = log.save(), other = trackLog(), same = trackWindow(other, { cells: 512, cell: .006 })
  other.load(bytes); same.pass()
  assert.equal(other.time, log.time)
  assert.deepEqual(other.save(), bytes)
  assert.equal(other.marks.length, log.marks.length)
  assert.ok(bytes.length/log.marks.length < 16, 'bytes a mark: ' + bytes.length/log.marks.length)
  assert.ok(most(map, same) < .02, 'differs by ' + most(map, same))
  // A wheel's stretches are joined where it went nearly straight, so its track may lie some millimetres aside.
  const wheel = walked({ snow: .06 }, 'bicycle'), later = trackLog(), its = trackWindow(later, { cells: 512, cell: .006 })
  later.load(wheel.log.save())
  let off = 0, pressed = 0
  for (let i = 0; i < its.data.length; i += 4) { const a = fromHalf(its.data[i]), b = fromHalf(wheel.map.data[i]); pressed += a < -.01; off += Math.abs(a - b) > .008 }
  assert.ok(off < pressed*.03, `${off} of ${pressed} cells differ`)
  for (const bad of [bytes.slice(0, -1), Uint8Array.of(9, 1), Uint8Array.of(1, 0)]) assert.throws(() => other.load(bad), RangeError)
})

test('a window that has moved away and back shows the same, and holds only what is near', () => {
  const { map } = walked({ snow: .06 }), before = map.data.slice()
  for (const [x, z] of [[.5, .3], [2, 1], [30, -4], [1, 1], [0, 0]]) map.move(x, z)
  let d = 0
  for (let i = 0; i < before.length; i++) d = Math.max(d, Math.abs(fromHalf(before[i]) - fromHalf(map.data[i])))
  assert.ok(d < .002, 'differs by ' + d)
  map.move(100, 100)
  assert.ok(map.data.every(v => !v))
  const few = trackLog({ most: 50 })
  for (let k = 0; k < 400; k++) few.stamp({ x: k, z: 0 })
  assert.ok(few.marks.length <= 50 && few.marks.at(-1).x === 399)
})

test('snow is not deeper than its cover lets it be', () => {
  const log = trackLog({ snow: .1, cover: x => x > 0 ? 1 : .1 }), map = trackWindow(log, { cells: 256, cell: .01 })
  log.stamp({ x: .5, z: 0 }); log.stamp({ x: -.5, z: 0 })
  assert.ok(map.at(.5, .05)[0] < -.05)
  assert.ok(map.at(-.5, .05)[0] > -.0101)
  close(map.surface(-.8, 0), .01, 1e-6)
})

test('the walkers step on both sides, as often as their length allows', () => {
  for (const { by, ...more } of Object.values(passers)) {
    const log = trackLog({ snow: .05 })
    lay(log, by, [[0, 0], [0, 4]], more)
    assert.ok(log.marks.length >= 3, by)
    if (!wheels.includes(by)) assert.deepEqual(new Set(log.marks.map(m => m.side)), new Set([1, -1]), by)
    for (const m of log.marks) assert.ok(Math.abs(m.x) < 1 && m.z > -3 && m.z < 4.3, by)
  }
  const log = trackLog({ snow: .05 })
  lay(log, 'shoe', [[0, 0], [0, 6]])
  // Right of somebody who walks along +Z is -X.
  assert.ok(log.marks.every(m => Math.sign(m.x) === -m.side))
  close(log.marks.length/6, 1/(.5*4.5*kindOf('shoe').length), .25, 'steps a metre')
})

test('a piece can be walked step by step, snowed on and thawed, and is put back', () => {
  for (const options of [{ detail: 'light', size: .8 }, { surface: 'lawn', detail: 'light', size: .6, by: 'bicycle' }]) {
    const piece = tracks(options), attribute = () => (piece.root.getObjectByName('Snow') ?? piece.root.getObjectByName('Blades')).geometry.attributes.position.array.slice(), before = attribute(), count = piece.log.marks.length
    assert.ok(count > 0)
    const moves = trackMoves(piece)
    moves.cross(0); assert.equal(piece.log.marks.length, 0)
    moves.cross(4); const half = piece.log.marks.length; assert.ok(half > 0 && half < count)
    assert.notDeepEqual(attribute(), before)
    moves.cross(null); assert.deepEqual(attribute(), before)
    for (const [name, move] of Object.entries(moves)) if (move && name !== 'cross') {
      for (let s = 0; s <= 8; s += .5) move(s)
      assert.notDeepEqual(attribute(), before, name)
      move(null)
      assert.deepEqual(attribute(), before, name + ' is put back')
    }
  }
})

test('only the part of a piece that was stepped on is drawn again, and it is the same as all of it', () => {
  const piece = tracks({ passes: 0, detail: 'light' }), whole = tracks({ passes: 0, detail: 'light' }), snow = p => p.root.getObjectByName('Snow'), pixels = p => snow(p).material[0].map.image.data
  const mark = { x: .2, z: -.1, tread: 'boot' }
  piece.log.stamp(mark); piece.refresh()
  whole.log.stamp(mark); whole.map.dirty.fill(1); whole.refresh()
  assert.deepEqual(pixels(piece), pixels(whole))
  assert.deepEqual(snow(piece).geometry.attributes.position.array, snow(whole).geometry.attributes.position.array)
})

test('the maps of a running app follow the camera and send only what has changed', () => {
  for (const detail of ['full', 'light']) {
    const ground = groundTracks({ snow: .06, detail }), outline = [[-20, -20], [20, -20], [20, 20], [-20, 20]], snow = snowField({ tracks: ground, outline, ground: x => 5 + x*.01 }), camera = new PerspectiveCamera(50, 1, .02, 60)
    camera.position.set(0, 6.6, 0); camera.lookAt(0, 5, -3)
    snow.update(camera)
    const texture = ground.uniforms.trackNear.value
    texture.onUpdate(texture)
    ground.log.stamp({ x: 0, z: -2 })
    snow.update(camera)
    // Older versions of three.js cannot send a part.
    if (texture.updateRanges) {
      const sent = texture.updateRanges.reduce((n, r) => n + r.count, 0)
      assert.ok(sent > 0 && sent < texture.image.data.length/20, 'sends ' + sent)
    }
    close(ground.surface(0, -1.95), .06 - sinks(.06, .9), .012, 'under the shoe')
    close(ground.surface(1, -2), .06, .001)
    assert.equal(snow.cost().draws, 1)
    assert.ok(snow.cost().triangles < (detail === 'full' ? 170000 : 40000), snow.cost().triangles)
    const field = grassField({ type: 'lawn', outline, ...ground.grass() })
    assert.equal(field.uniforms.trackNear, ground.uniforms.trackNear)
    ground.log.change({ melt: .1 })
    snow.update(camera)
    assert.equal(snow.cost().draws, 0, 'bare ground is the host\'s')
    field.dispose(); snow.dispose(); ground.dispose()
    assert.equal(ground.log.listeners.size, 0)
  }
})

test('settings out of range are refused', () => {
  for (const options of [{ by: 'whale' }, { surface: 'sand' }, { snow: 0 }, { passes: 1.5 }, { size: 9 }, { bogus: 1 }, { detail: 'far' }, { wet: NaN }]) assert.throws(() => tracks(options), RangeError, JSON.stringify(options))
  const log = trackLog({ snow: .05 })
  for (const mark of [{ by: 'whale', x: 0, z: 0 }, { x: NaN, z: 0 }, { x: 0, z: 0, length: 3 }, { x: 0, z: 0, tread: 'nails' }, { x: 0, z: 0, press: 2 }]) assert.throws(() => log.stamp(mark), RangeError)
  assert.throws(() => log.roll('a', { by: 'shoe', x: 0, z: 0 }), RangeError)
  assert.throws(() => log.change({ snow: -1 }), RangeError)
  for (const options of [{ cells: 100 }, { cell: 0 }]) assert.throws(() => trackWindow(log, options), RangeError)
  assert.throws(() => trackLog({ snow: -1 }), RangeError)
  assert.throws(() => groundTracks({ bogus: 1 }), RangeError)
  assert.throws(() => snowField({ outline: [[0, 0], [1, 0], [0, 1]] }), RangeError)
  assert.throws(() => trail({ by: 'shoe', points: [[0, 0]] }), RangeError)
})
