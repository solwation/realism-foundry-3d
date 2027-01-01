import test from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, Raycaster, Vector3 } from 'three'
import { growHair, hairStyles, strandTexture } from '../src/hair.js'
import { child, human } from '../src/people.js'

// A head of any origin: here an egg 180 mm deep round a point 78 mm behind the eyes, on a pair of shoulders.
const at = (a, p, [x, y, z], [rx, ry, rz]) => [x + rx*Math.sin(a)*Math.sin(p), y + ry*Math.cos(p), z + rz*Math.cos(a)*Math.sin(p)]
const ball = (centre, size, n = 24) => Array.from({ length: n*n }, (_, k) => {
  const [i, j] = [k % n, Math.floor(k/n)], q = (s, t) => at((i + s)/n*2*Math.PI, (j + t)/n*Math.PI, centre, size)
  return [[q(0, 0), q(0, 1), q(1, 0)], [q(1, 0), q(0, 1), q(1, 1)]]
}).flat().filter(([p, a, b]) => Math.hypot(...p.map((v, i) => v - a[i])) > .01 && Math.hypot(...p.map((v, i) => v - b[i])) > .01)
const head = { skin: ball([0, -5, -78], [75, 115, 98]), shirt: ball([0, -330, -80], [200, 150, 110]), age: 30, figure: .5 }
const lowest = hair => Math.min(...hair.position.filter((_, i) => i % 3 === 1))

test('every style grows on a head and shoulders that are not from this library', () => {
  for (const name of Object.keys(hairStyles)) for (const detail of ['low', 'room']) {
    const hair = growHair(name, { ...head, detail })
    if (name === 'none') { assert.equal(hair, null); continue }
    assert(hair.position.every(Number.isFinite), name)
    assert(hair.index.every(i => i < hair.tones.length), name)
    assert(hair.index.length/3 < (detail === 'low' ? 5800 : 1450), `${name} ${detail} ${hair.index.length/3}`)
    assert(hair.light()(0, 108, -78) <= 1)
  }
  assert.equal(strandTexture(), strandTexture())
})

test('length cuts and lets out the hair, and 1 changes nothing', () => {
  const grow = (name, length) => growHair(name, { ...head, detail: 'low', length })
  assert.deepEqual(grow('bob', 1).position, growHair('bob', { ...head, detail: 'low' }).position)
  assert(lowest(grow('loose', .6)) > lowest(grow('loose', 1)) + 100)
  assert(lowest(grow('low-tail', 1.2)) < lowest(grow('low-tail', 1)) - 50)
  assert.equal(hairStyles.bob.fall.length, 120)
})

test('one grid gives every length the same mesh', () => {
  const grow = (length, grid) => growHair('loose', { ...head, detail: 'low', length, grid })
  const [short, usual, long] = [.6, 1, 1.3].map(length => grow(length, 1))
  for (const hair of [short, long]) {
    assert.deepEqual(hair.index, usual.index)
    assert.deepEqual(hair.uv, usual.uv)
    assert.notDeepEqual(hair.position, usual.position)
  }
  assert.ok(grow(1.3).position.length > long.position.length, 'without it longer hair gets more rows')
})

test('locks grow out of the hairline in front, or fall past it', () => {
  // The first patch is the body of the hair and its last row lies on the hairline. A wide gap to the locks shows as a smooth band.
  const widest = { short: 4.5, cropped: 4.5, 'side-parting': 3.8, loose: 3.8, waves: 3.8, 'combed-back': 3, 'half-up': 3, chignon: 3, 'high-tail': 3, 'low-tail': 3 }
  for (const [name, most] of Object.entries(widest)) for (const seed of [0, 5]) {
    const { position, scalp } = growHair(name, { ...head, seed }), at = i => position.slice(3*i, 3*i + 3)
    const body = 89*22, line = Array.from({ length: 89 }, (_, i) => at(body - 89 + i)).filter(([x, , z]) => z > -60 && Math.abs(x) < 42)
    const locks = scalp.flatMap((s, i) => i >= body && !s && position[3*i + 2] > -90 ? [at(i)] : [])
    const gap = line.reduce((sum, p) => sum + Math.min(...locks.map(q => Math.hypot(...p.map((v, k) => v - q[k])))), 0)/line.length
    assert(line.length > 8 && gap < most, `${name} ${seed} ends ${gap.toFixed(1)} mm from the hairline`)
  }
})

test('a seed gives the hairline its own shape, and 0 is the same for everyone', () => {
  const line = seed => growHair('short', { ...head, detail: 'low', seed }).position.slice(0, 49*14*3)
  assert.deepEqual(line(0), growHair('short', { ...head, detail: 'low' }).position.slice(0, 49*14*3))
  const [a, b] = [line(3), line(4)], most = Math.max(...a.map((v, i) => Math.abs(v - b[i])))
  assert(most > 1 && most < 16, 'the lines differ by ' + most)
})

test('hairLength cuts and lets out the hair of a figure, and the middle changes nothing', () => {
  const hairOf = (make, options) => make(options).root.getObjectByName('Hair').geometry.attributes.position, low = p => { let y = Infinity; for (let i = 0; i < p.count; i++) y = Math.min(y, p.getY(i)); return y }
  for (const [make, base] of [[human, { figure: 0 }], [child, { age: 6, detail: 'low' }]]) {
    for (const [hair, least] of [['loose', .06], ['plait', .06], ['bob', .01]]) {
      const [short, usual, long] = [-1, 0, 1].map(hairLength => low(hairOf(make, { ...base, hair, hairLength })))
      assert.ok(short > usual + least && usual > long + least*.5, `${hair} ${short} ${usual} ${long}`)
    }
    assert.deepEqual(hairOf(make, { ...base, hair: 'short', hairLength: 0 }).array, hairOf(make, { ...base, hair: 'short' }).array)
    assert.throws(() => make({ hairLength: -1.1 }), /hairLength/)
  }
})

test('long hair lies outside a jacket and its collar, behind and over the shoulders', () => {
  for (const [make, body] of [[human, { figure: 0 }], [human, { figure: 1, weight: 1, detail: 'low' }], [child, { age: 7 }]]) for (const jacket of ['zip', 'blazer']) for (const hairLength of [0, 1]) {
    const { root } = make({ ...body, hair: 'loose', jacket, hairLength }), what = JSON.stringify({ ...body, jacket, hairLength })
    root.updateMatrixWorld(true)
    const cloth = ['Jacket', 'Tailoring'].map(name => root.getObjectByName(name)).filter(Boolean), hair = root.getObjectByName('Hair').geometry.attributes.position
    for (const mesh of cloth) mesh.material.side = DoubleSide
    let low = Infinity
    for (let i = 0; i < hair.count; i++) low = Math.min(low, hair.getY(i))
    // Straight back from each place: no cloth may lie behind hair that hangs on the back.
    let seen = 0, under = 0
    for (let i = 0; i < hair.count; i += body.detail ? 1 : 7) {
      const p = new Vector3().fromBufferAttribute(hair, i)
      if (p.y > low + .18 || Math.abs(p.x) > .07) continue
      seen++
      if (new Raycaster(p, new Vector3(0, 0, -1), .002, .3).intersectObjects(cloth).length) under++
    }
    assert.ok(seen > 20 && under/seen < .03, `${under} of ${seen} under the jacket ${what}`)
  }
})
