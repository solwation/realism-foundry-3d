import test from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, Raycaster, Vector3 } from 'three'
import { growHair, hairStyles, strandFinish, strandTexture } from '../src/hair.js'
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
  assert.equal(hairStyles.bob.fall.length, 138)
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
  // Hair that falls from a parting runs along the line, where its points lie farther apart.
  // The first patch is the body of the hair and its last row lies on the hairline. A wide gap to the locks shows as a smooth band.
  const widest = { short: 4.5, cropped: 4.5, 'side-parting': 3.8, loose: 6.5, waves: 6.5, 'combed-back': 3, 'half-up': 3, chignon: 3, 'high-tail': 3, 'low-tail': 3 }
  for (const [name, most] of Object.entries(widest)) for (const seed of [0, 5]) {
    const { position, scalp } = growHair(name, { ...head, seed }), at = i => position.slice(3*i, 3*i + 3)
    const body = 89*22, line = Array.from({ length: 89 }, (_, i) => at(body - 89 + i)).filter(([x, , z]) => z > -60 && Math.abs(x) < 42)
    const locks = scalp.flatMap((s, i) => i >= body && !s && position[3*i + 2] > -90 ? [at(i)] : [])
    const gap = line.reduce((sum, p) => sum + Math.min(...locks.map(q => Math.hypot(...p.map((v, k) => v - q[k])))), 0)/line.length
    assert(line.length > 8 && gap < most, `${name} ${seed} ends ${gap.toFixed(1)} mm from the hairline`)
  }
})

test('hair with a parting falls beside the face, and a fringe comes down to the brows', () => {
  const places = (name, detail) => { const { position } = growHair(name, { ...head, detail }); return Array.from({ length: position.length/3 }, (_, i) => position.slice(3*i, 3*i + 3)) }
  for (const detail of ['high', 'low', 'room']) {
    for (const name of ['loose', 'waves', 'side-bob', 'bob']) for (const side of [-1, 1]) {
      // Ahead of the ears, level with the cheek and outside the face.
      const beside = places(name, detail).filter(([x, y, z]) => x*side > 40 && z > -65 && y < -25 && y > -60)
      assert(beside.length > (detail === 'room' ? 1 : 5), `${name} ${detail} leaves the cheek bare`)
    }
    const low = Math.min(...places('bob', detail).filter(([x, , z]) => Math.abs(x) < 25 && z > 0).map(p => p[1]))
    assert(low > 5 && low < 30, `the fringe ends ${low} mm above the eyes, ${detail}`)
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
    // Straight out from each place: no cloth may lie behind hair that hangs on the back, or ahead of hair that hangs before the shoulders.
    let seen = 0, under = 0, before = 0
    for (let i = 0; i < hair.count; i += body.detail ? 1 : 7) {
      const p = new Vector3().fromBufferAttribute(hair, i)
      if (p.y > low + .18 || Math.abs(p.x) > .07) continue
      const ahead = p.z > 0
      seen++; before += ahead
      if (new Raycaster(p, new Vector3(0, 0, ahead ? 1 : -1), .002, .3).intersectObjects(cloth).length) under++
    }
    assert.ok(before, `all of it is behind ${what}`)
    assert.ok(seen > 20 && under/seen < .03, `${under} of ${seen} under the jacket ${what}`)
  }
})

test('the locks of wavy hair cover the layer inside all the way down the nape', () => {
  // That layer once came through the locks and made an arch at the back.
  for (const name of ['waves', 'loose']) {
    const { position, index, tones } = growHair(name, { ...head, detail: 'high' }), group = Array.from(tones.keys())
    const find = i => { while (group[i] !== i) i = group[i] = group[group[i]]; return i }
    for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) group[find(index[i+k])] = find(index[i])
    const point = i => position.slice(3*i, 3*i + 3), wide = new Map()
    for (let i = 0; i < tones.length; i++) { const [x, y] = point(i); if (y > -60) continue; const g = find(i), w = wide.get(g) ?? [x, x]; wide.set(g, [Math.min(w[0], x), Math.max(w[1], x)]) }
    const inside = [...wide].sort(([, a], [, b]) => b[1] - b[0] - a[1] + a[0])[0][0]
    let shown = 0, seen = 0
    for (let x = -36; x <= 36; x += 6) for (let y = -105; y <= -20; y += 7) {
      // What someone behind sees first here.
      let far = Infinity, first
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => index[i+k]), [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap(v => [position[3*v], position[3*v+1]])
        const area = (bx - ax)*(cy - ay) - (by - ay)*(cx - ax), v = ((x - ax)*(cy - ay) - (y - ay)*(cx - ax))/area, w = ((bx - ax)*(y - ay) - (by - ay)*(x - ax))/area
        if (!(v >= 0 && w >= 0 && v + w <= 1)) continue
        const z = (1 - v - w)*position[3*a+2] + v*position[3*b+2] + w*position[3*c+2]
        if (z < far) { far = z; first = find(a) }
      }
      if (first !== undefined) { seen++; shown += first === inside }
    }
    assert(seen > 100 && shown/seen < .12, `${name} ${shown} of ${seen}`)
  }
})

test('the layer inside long hair is darker and uses the matt rows of the strands', () => {
  const { data, width } = strandFinish().image, hair = growHair('loose', { ...head, detail: 'high' })
  assert.equal(strandFinish(), strandFinish())
  const at = (x, y) => [...data.subarray(4*(y*width + x), 4*(y*width + x) + 3)], rough = []
  for (let x = 0; x < width; x++) { assert(at(x, 3)[2] === 255 && at(x, 3)[1] > 230); assert.equal(at(x, 128)[2], 0); rough.push(at(x, 128)[1]) }
  assert(Math.max(...rough) - Math.min(...rough) > 60, 'an even shine')
  const along = Array.from({ length: 200 }, (_, j) => at(40, 30 + j)[1])
  assert(Math.max(...along) - Math.min(...along) > 30, 'an even shine along a strand')
  const inside = [], outside = []
  for (let i = 0; i < hair.tones.length; i++) if (hair.position[3*i+1] < -60) (hair.uv[2*i+1] < .045 ? inside : outside).push(hair.tones[i])
  const mean = list => list.reduce((a, b) => a + b, 0)/list.length
  assert(inside.length > 100 && mean(inside) < .6*mean(outside), mean(inside) + ' ' + mean(outside))
  assert(growHair('loose', { ...head, detail: 'low' }).uv.every((v, i) => i%2 === 0 || v > .045))
})

test('light falls softly over hair at low detail, not on each flat lock by itself', () => {
  for (const hair of ['bob', 'loose', 'waves', 'side-bob', 'over-ears', 'tousled', 'combed-back']) {
    const { index, attributes: { position, normal } } = human({ detail: 'low', hair, figure: 0 }).root.getObjectByName('Hair').geometry
    let hard = 0
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index.getX(i + k))), flat = b.sub(a).cross(c.sub(a)).normalize(), lit = new Vector3().fromBufferAttribute(normal, index.getX(i))
      if (flat.lengthSq() && Math.abs(flat.dot(lit)) > .995) hard++
    }
    const share = hard/(index.count/3)
    assert(share < .1, `${hair}: ${(100*share).toFixed()} % of the hair shades as flat boards`)
  }
})

test('hair combed back keeps inside the hairline over the ear, also between its points', () => {
  for (const [detail, cols, rows, fringe] of [['room', 28, 8, 26*2], ['low', 48, 13, 86*2], ['high', 88, 21, 280*4]]) {
    const { position, index, centre } = growHair('combed-back', { ...head, detail }), point = i => position.slice(3*i, 3*i + 3)
    const way = p => { const [x, y, z] = p.map((v, k) => v - centre[k]); return [Math.atan2(x, z), Math.acos(y/Math.hypot(x, y, z))] }
    // The close hair ends at the hairline, and the combed locks come after it and its short fringe.
    const line = Array.from({ length: cols + 1 }, (_, i) => way(point(rows*(cols + 1) + i))).sort((a, b) => a[0] - b[0])
    const edge = a => { const i = line.findIndex(l => l[0] > a), [p, q] = [line[i-1], line[i]]; return p[1] + (q[1] - p[1])*(a - p[0])/(q[0] - p[0]) }
    let over = 0
    for (let i = 6*(cols*rows + fringe); i < index.length; i += 3) {
      const corners = [0, 1, 2].map(k => point(index[i + k])), [a, arc] = way([0, 1, 2].map(k => (corners[0][k] + corners[1][k] + corners[2][k])/3))
      if (Math.abs(a) > 1.2 && Math.abs(a) < 2.2) over = Math.max(over, arc - edge(a))
    }
    assert(over < .01, `${detail}: ${over.toFixed(3)} below the hairline`)
  }
})

test('the hairline runs close over the ear, and the sideburn grows right in front of it', () => {
  for (const [make, o] of [[human, { figure: 1 }], [human, { figure: 0 }], [human, { figure: 1, detail: 'low' }], [child, { age: 7 }]]) {
    const { root } = make({ hair: 'short', ...o }), points = name => { const p = root.getObjectByName(name).geometry.attributes.position; return Array.from({ length: p.count }, (_, i) => [1000*p.getX(i), 1000*p.getY(i), 1000*p.getZ(i)]) }
    const hair = points('Hair'), skin = points('Skin'), crown = Math.max(...hair.map(p => p[1])), side = skin.filter(([x, y]) => x > 0 && y > crown - 190 && y < crown - 90)
    // The ear stands out the furthest. Its top is the highest point near that width.
    const wide = Math.max(...side.map(p => p[0])), ear = side.filter(p => p[0] > wide - 6), top = ear.reduce((a, b) => b[1] > a[1] ? b : a), front = Math.max(...ear.map(p => p[2]))
    const lowest = (from, to) => Math.min(...hair.filter(([x, , z]) => x > 40 && z > front + from && z < front + to).map(p => p[1])) - top[1]
    const over = Math.max(lowest(-12, -4), lowest(-4, 4)), sideburn = lowest(4, 28), temple = lowest(28, 52)
    assert(over < 11, `${JSON.stringify(o)}: bare for ${over.toFixed()} mm over the ear`)
    assert(sideburn < temple - 8, `${JSON.stringify(o)}: the sideburn ends ${sideburn.toFixed()} mm from the ear's top, and the temple's hair ${temple.toFixed()}`)
  }
})

test('a loose strand at low detail is one lock a side that thins out to its end', () => {
  for (const hair of ['top-knot', 'chignon', 'high-tail']) for (const seed of [1, 4, 9]) {
    const { root } = human({ hair, seed, detail: 'low', hairDetail: 'low' }), { guides } = root.userData.hair
    const wisps = guides.flatMap((g, i) => g.kind === 'wisp' ? [i + 1] : [])
    assert.equal(wisps.length, 2, hair)
    const { position: p, _hair: map } = root.getObjectByName('Hair').geometry.attributes
    for (const guide of wisps) {
      const points = Array.from({ length: p.count }, (_, i) => i).filter(i => map.getX(i) === guide).map(i => [p.getX(i), p.getY(i), p.getZ(i)]).sort((a, b) => b[1] - a[1])
      const wide = ([a, b]) => 1000*Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), first = wide(points.slice(0, 2)), last = wide(points.slice(-2))
      assert(first > 4 && last < .3*first, `${hair} ${seed}: ${first.toFixed(1)} mm at the root, ${last.toFixed(1)} at the end`)
    }
  }
})
