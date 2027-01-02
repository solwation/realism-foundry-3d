import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, PerspectiveCamera } from 'three'
import { thickets, shrub } from '../src/tree.js'
import { scatter, weedField, weedKinds, weedMixtures, weeds, weedSeasons } from '../src/weeds.js'
import { mixtureOf, weedPicture, weedPlant } from '../src/weed-parts.js'

const box = o => new Box3().setFromObject(o, true), names = Object.keys(weedKinds), tris = mesh => mesh.geometry.index.count/3
const sound = (g, what) => {
  for (const [name, a] of Object.entries(g.attributes)) for (const v of a.array) if (!Number.isFinite(v)) assert.fail(`${what} ${name}`)
  for (const v of g.attributes.color.array) if (v < 0 || v > 1) assert.fail(`${what} colour ${v}`)
  for (const v of g.attributes.uv.array) if (v < 0 || v > 1) assert.fail(`${what} uv ${v}`)
  for (const i of g.index.array) if (i >= g.attributes.position.count) assert.fail(`${what} index ${i}`)
}

for (const species of names) test(`${species} stands on the ground in every season and level`, () => {
  const [low, high] = weedKinds[species].tall, budget = { full: 300, light: 150, far: 6 }
  for (const season of Object.keys(weedSeasons)) for (const detail of Object.keys(budget)) {
    if (detail === 'full' && !['summer', 'winter'].includes(season)) continue
    const { plants, places, root } = weeds({ species, season, detail, length: .8, width: .4 }), { min, max } = box(root), what = `${species} ${season} ${detail}`
    sound(plants.geometry, what)
    assert.ok(Math.abs(min.y) < 1e-6, `${what} foot ${min.y}`)
    assert.ok(max.y < high*1.75, `${what} top ${max.y}`)
    if (season === 'summer') assert.ok(max.y > low*.6, `${what} top ${max.y}`)
    assert.ok(tris(plants)/places.length <= budget[detail], `${what}: ${tris(plants)/places.length} triangles each`)
    assert.ok(places.every(p => p.name === species))
  }
})

test('flowers have height from every side, and mugwort holds its own along the stem', () => {
  const of = (species, season, detail, variant = 0) => { const P = weedPlant({ species, season, detail, variant }); return { P, at: cell => P.cells.flatMap((c, i) => c === cell ? [P.position.slice(3*i, 3*i + 3)] : []) } }
  const span = (list, k) => Math.max(...list.map(p => p[k])) - Math.min(...list.map(p => p[k]))
  for (const detail of ['full', 'light']) {
    // Spring has two flowers and a clock. Summer has one clock, and none of its squares lies level with an eye.
    const ball = of('dandelion', 'summer', detail).at('clock')
    for (let k = 0; k < ball.length; k += 4) { const [a, b, c] = ball.slice(k, k + 3), u = b.map((v, j) => v - a[j]), v = c.map((w, j) => w - b[j]), n = [u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]], up = Math.abs(n[1])/Math.hypot(...n); assert.ok(up > .3 && up < .8, `${detail} clock ${up}`) }
    const gold = of('dandelion', 'spring', detail).at('gold'), one = gold.slice(0, gold.length/2)
    assert.ok(span(one, 1) > .2*span(one, 0), `${detail} dandelion ${span(one, 1)} of ${span(one, 0)}`)
    const umbel = of('groundElder', 'summer', detail).at('umbel')
    assert.ok(span(umbel, 1) > .35*span(umbel, 0), `${detail} umbel ${span(umbel, 1)} of ${span(umbel, 0)}`)
    // No panicle ends further out than it ends up.
    const P = of('mugwort', 'summer', detail).at('buds'), [rows, many] = detail === 'full' ? [6, 15] : [4, 8]
    for (let k = 0; k < rows*many; k += rows) { const mid = (a, b) => a.map((v, j) => (v + b[j])/2), foot = mid(P[k], P[k + 1]), tip = mid(P[k + rows - 2], P[k + rows - 1]); assert.ok(tip[1] - foot[1] > 1.2*Math.hypot(tip[0] - foot[0], tip[2] - foot[2]), `${detail} panicle ${k/rows}`) }
  }
  // At most this many triangles more than before issues 503, 529 and 535.
  for (const [species, season, full, light] of [['dandelion', 'spring', 130, 62], ['groundElder', 'summer', 254, 74], ['mugwort', 'summer', 270, 66], ['mugwort', 'spring', 142, 34], ['dock', 'summer', 210, 48], ['plantain', 'summer', 76, 24]]) for (const [detail, was, more] of [['full', full, 60], ['light', light, 20]]) { const n = of(species, season, detail).P.index.length/3; assert.ok(n <= was + more, `${species} ${detail}: ${n}`) }
})

/** A pixel of a picture by its name and place. */
const squares = names => {
  const drawn = weedPicture(names, 128, () => false)
  let step = drawn.next(); while (!step.done) step = drawn.next()
  const { pixels, size, place } = step.value
  return (name, u, v) => { const [x, y] = place(name, u, v), i = 4*(Math.floor(y*size)*size + Math.floor(x*size)); return pixels.slice(i, i + 4) }
}
const solid = p => p[3] > 110
/** How long each part is that a line along a square crosses, in steps of .005. */
const runsOf = (at, name, v) => { const runs = []; let long = 0; for (let u = 0; u <= 1.005; u += .005) if (u < 1 && solid(at(name, u, v))) long++; else if (long) { runs.push(long); long = 0 } return runs }
const inside = (at, name, from, to) => { const all = []; for (let u = from; u < to; u += .01) for (let v = .005; v < 1; v += .01) all.push(at(name, u, v)); return all }
const mean = (at, name, from, to) => { const list = inside(at, name, from, to).filter(solid); return [0, 1, 2].map(c => list.reduce((a, p) => a + p[c], 0)/list.length) }
const filled = (at, name, from, to) => { const all = inside(at, name, from, to); return all.filter(solid).length/all.length }

test('dock has fruit in whorls and blunt leaves, and plantain has stalks and a green ear', () => {
  const at = squares(['dock', 'docken', 'rust', 'plantain', 'ear', 'tail'])
  for (const name of ['docken', 'rust']) { const gaps = runsOf(at, name, .3).length; assert.ok(gaps > 9, `${name}: ${gaps} whorls`) }
  assert.ok(filled(at, 'dock', .85, .97) > .32, `dock tip ${filled(at, 'dock', .85, .97)}`)
  assert.ok(filled(at, 'plantain', .05, .25) < .15 && filled(at, 'plantain', .45, .85) > .8, 'a leaf on a stalk')
  assert.ok(filled(at, 'ear', .05, .4) > .3, `ear stalk ${filled(at, 'ear', .05, .4)}`)
  const [green, brown] = ['ear', 'tail'].map(name => mean(at, name, .5, .9))
  assert.ok(green[1] > green[0]*1.04 && brown[1] < brown[0]*.95, `ear ${green}, dried ${brown}`)
  // A branch leaves the stem lower than halfway up, and the last stands near its top.
  const P = weedPlant({ species: 'dock' }), foot = P.cells.flatMap((c, i) => c === 'docken' && P.uv[2*i] === 0 ? [P.position[3*i + 1]/P.tall] : [])
  assert.ok(Math.min(...foot) < .4 && Math.max(...foot) > .8, `branches from ${Math.min(...foot)} to ${Math.max(...foot)}`)
})

test('mugwort has broad lobes, a red-brown stem and yellow-green buds', () => {
  const at = squares(['mugwort', 'buds'])
  // Halfway out from the rib it crosses three broad lobes, and not five narrow ones.
  const runs = runsOf(at, 'mugwort', .35)
  assert.ok(runs.length === 3 && runs.every(n => n > 15), `lobes ${runs}`)
  const buds = mean(at, 'buds', .6, 1)
  assert.ok(buds[1] > buds[0]*1.03 && buds[0] > buds[2]*1.4, `buds ${buds}`)
  for (const [season, redder] of [['summer', 1.5], ['winter', 1]]) { const P = weedPlant({ species: 'mugwort', season }), i = P.cells.indexOf('stalk'); assert.ok(P.colour[3*i] > redder*P.colour[3*i + 1], `${season} stem`) }
})

test('the year changes the tall ones more than the low ones', () => {
  const top = (species, season) => box(weeds({ species, season, detail: 'light' }).root).max.y
  assert.ok(top('nettle', 'spring') < .6*top('nettle', 'summer'))
  assert.ok(top('mugwort', 'winter') > .6*top('mugwort', 'summer'), 'dry stalks stand through the winter')
  // Nothing green is left on a stalk in winter.
  const green = (season, species) => { const c = weeds({ species, season, detail: 'light' }).plants.geometry.attributes.color.array; let n = 0; for (let i = 0; i < c.length; i += 3) n += c[i + 1] > 1.5*c[i] && c[i + 1] > 1.5*c[i + 2]; return n/c.length*3 }
  assert.ok(green('summer', 'mugwort') > .3 && green('winter', 'mugwort') < .02)
})

test('weeds are the same from the same seed, and say no to what they cannot make', () => {
  const data = o => [...Object.values(weeds(o).plants.geometry.attributes)].map(a => a.array), o = { species: 'mixed', seed: 4, detail: 'light' }
  assert.deepEqual(data(o), data(o))
  assert.notDeepEqual(data(o), data({ ...o, seed: 5 }))
  for (const bad of [{ species: 'rose' }, { species: {} }, { species: { nettle: -1 } }, { season: 'bare' }, { length: 9 }, { width: .01 }, { growth: 3 }, { density: 0 }, { seed: .5 }, { detail: 'low' }, { height: 1 }]) assert.throws(() => weeds(bad), RangeError, JSON.stringify(bad))
  for (const [name, list] of Object.entries(weedMixtures)) assert.ok(Math.abs(Object.values(mixtureOf(name)).reduce((a, b) => a + b) - 1) < 1e-9 && Object.keys(list).every(n => names.includes(n)))
})

test('leaves move in the wind and roots stay', () => {
  const { attributes: { position: p, sway } } = weeds({ species: 'tall', detail: 'light' }).plants.geometry
  let most = 0
  for (let i = 0; i < p.count; i++) { most = Math.max(most, sway.getX(i)); if (p.getY(i) < .01) assert.ok(sway.getX(i) < .003) }
  assert.ok(most > .04 && most < .2, `${most} m`)
})

test('places follow a line, one side of it, and an outline', () => {
  const nettles = { per: 40, mixture: { nettle: 1 } }, wall = scatter({ lines: [[[0, 0], [10, 0]]], width: .6, side: 1, ...nettles })
  assert.ok(wall.length > 80 && wall.length < 240, `${wall.length}`)
  assert.ok(wall.every(p => p.z >= 0 && p.z <= .6 && p.x >= 0 && p.x <= 10))
  assert.ok(scatter({ lines: [[[0, 0], [10, 0]]], width: .6, side: -1, ...nettles }).every(p => p.z <= 0))
  assert.ok(wall.filter(p => p.z < .3).length > .58*wall.length, 'most of them by the wall')
  const L = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6]], yard = scatter({ outline: L, ...nettles })
  assert.ok(yard.every(p => p.x < 2.001 || p.z < 2.001))
  assert.ok(scatter({ outline: L, ...nettles, where: x => x < 1 ? 1 : 0 }).every(p => p.x < 1))
  assert.deepEqual(yard, scatter({ outline: L, ...nettles }))
  for (const bad of [{}, { outline: L, lines: [L] }, { outline: [[0, 0]] }, { lines: [[[0, 0]]] }, { lines: [[0, 0], [1, 1]] }]) assert.throws(() => scatter({ ...nettles, ...bad }), RangeError)
  assert.throws(() => scatter({ outline: L, per: 3, mixture: {} }), RangeError)
})

test('a field draws less further away', () => {
  const field = weedField({ species: 'tall', outline: [[-5, -5], [5, -5], [5, 5], [-5, 5]], ground: (x, z) => .1*x }), camera = new PerspectiveCamera(60, 1.6, .1, 200), cost = []
  for (const away of [7, 18, 30, 50]) { camera.position.set(0, 1.7, away); camera.lookAt(0, .5, 0); field.update(camera); cost.push(field.cost()) }
  for (let i = 1; i < cost.length; i++) assert.ok(cost[i].triangles < cost[i - 1].triangles, JSON.stringify(cost))
  assert.ok(cost[2].triangles < 30000 && cost[2].draws <= 5 && cost[0].draws < 40, JSON.stringify(cost))
  camera.position.set(0, 1.7, 90); camera.lookAt(0, .5, 0); field.update(camera)
  assert.equal(field.cost().triangles, 0)
  assert.ok(field.places.every(p => Math.abs(p.y - .1*p.x) < 1e-9))
  field.dispose()
  const bare = weedField({ lines: [], species: 'low' })
  bare.update(camera)
  assert.equal(bare.cost().draws, 0)
  assert.throws(() => weedField({ lines: [], near: 9, mid: 3 }), RangeError)
})

test('young growth stands by scatter and carries its wind', () => {
  const places = scatter({ outline: [[0, 0], [10, 0], [10, 10], [0, 10]], per: name => name === 'bramble' ? .3 : .6, mixture: { youngBirch: 2, sallow: 1, bramble: 1 }, patch: 4 })
  assert.ok(places.length > 15 && places.length < 90, `${places.length}`)
  for (const species of thickets) {
    const made = shrub({ species, height: 1.5, detail: 'light' })
    for (const { geometry: { attributes: { position: p, sway } } } of [made.wood, made.leaves]) for (let i = 0; i < p.count; i++) assert.ok(sway.getX(i) >= 0 && sway.getX(i) < .09 && (p.getY(i) > .05 || sway.getX(i) < .001))
    // Every stem has a foot of its own.
    const feet = made.skeleton.filter(s => s.from[1] < .001)
    assert.ok(new Set(feet.map(s => s.from.map(v => v.toFixed(3)).join())).size >= 4, species)
  }
})
