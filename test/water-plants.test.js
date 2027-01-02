import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, PerspectiveCamera } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { waterPlantField, waterPlants, waterSeasons, waterSpecies } from '../src/water-plants.js'
import { waterShape } from '../src/water-plant-shapes.js'

const names = Object.keys(waterSpecies), finite = list => list.every(Number.isFinite)
// A river 12 m wide along X: a bank at 30 cm a metre, and a bed down to 1.6 m.
const ground = (x, z) => { const t = Math.abs(z) - 6; return t > 0 ? .3*t : Math.max(-1.6, .55*t) }
const outline = [[-20, -11], [20, -11], [20, 11], [-20, 11]], river = options => waterPlantField({ outline, ground, flow: [.2, 0], ...options })

test('every species has a shape for each distance, lighter further away', () => {
  for (const name of names) for (const form of ['green', 'dry']) {
    const count = ['full', 'light', 'far'].map(detail => {
      const s = waterShape(name, detail, form), what = `${name} ${detail} ${form}`
      assert.ok(finite(s.offset) && finite(s.normal) && finite(s.colour) && finite(s.on), what)
      assert.ok(Math.max(...s.index) < s.on.length && Math.max(...s.on) <= 1.02 && Math.min(...s.on) >= 0, what)
      return s.index.length/3
    })
    assert.ok(count[0] > 2*count[1] && count[1] > 2*count[2] && count[2] <= 60, `${name} ${form} ${count}`)
  }
})
test('a reed plume sweeps to one side in fine threads, a loosestrife spike is dense, and meadowsweet froths', () => {
  // At most a tenth more than before issue 501, at every level. The toothed leaves of meadowsweet (issue 549) got some more.
  const before = { reed: [504, 70, 11], loosestrife: [1194, 154, 46], meadowsweet: [1364, 207, 25], whiteLily: [2396, 228, 50] }
  for (const [name, counts] of Object.entries(before)) ['full', 'light', 'far'].forEach((detail, i) => { const n = waterShape(name, detail, 'green', 7).index.length/3; assert.ok(n <= 1.1*counts[i], `${name} ${detail}: ${n}`) })
  const heads = (name, detail, month) => { const s = waterShape(name, detail, 'green', month); return { s, at: [...s.head.keys()].filter(i => s.head[i]) } }
  for (const detail of ['full', 'light', 'far']) {
    const { s, at } = heads('reed', detail, 9), ahead = at.filter(i => s.offset[3*i] > .03).length, behind = at.filter(i => s.offset[3*i] < 0).length
    assert.ok(ahead > .3*at.length && behind < .1*at.length, `${detail}: ${ahead} of ${at.length} ahead, ${behind} behind`)
  }
  // Threads are far longer than wide: corners 1 to 4 of each are its two sides.
  const reed = heads('reed', 'full', 9), width = []
  for (let k = 0; k + 4 < reed.at.length; k += 5) { const [a, b] = [reed.at[k] + 2, reed.at[k] + 3], p = reed.s.offset; width.push(Math.hypot(p[3*a] - p[3*b], p[3*a + 1] - p[3*b + 1], p[3*a + 2] - p[3*b + 2])) }
  assert.ok(width.length > 80 && Math.max(...width) < .009, `${width.length} threads, ${Math.max(...width)} m wide`)
  // Every part of the spike has flowers, and its tip is green.
  const { s, at } = heads('loosestrife', 'full', 7), pink = at.filter(i => s.colour[3*i] > 1.5*s.colour[3*i + 1]), steps = Array(20).fill(0), tall = 1.05
  for (const i of pink) { const h = s.on[i] + s.offset[3*i + 1]/tall; steps[Math.min(19, Math.max(0, Math.floor((h - .65)/.25*20)))]++ }
  assert.ok(Math.min(...steps) > 12, steps.join())
  assert.ok(at.some(i => s.on[i] === 1 && s.colour[3*i + 1] > s.colour[3*i]), 'the tip is green')
  const froth = heads('meadowsweet', 'full', 7), ys = froth.at.map(i => froth.s.offset[3*i + 1]).sort((a, b) => a - b), wide = froth.at.map(i => froth.s.offset[3*i]).sort((a, b) => a - b), part = (v, t) => v[Math.floor(t*(v.length - 1))]
  assert.ok(froth.at.length > 1500 && part(ys, .95) - part(ys, .05) > 1.1*(part(wide, .95) - part(wide, .05)), 'higher than wide')
})

test('butterbur hides the ground under cupped leaves at every height, and flowers in blunt heads', () => {
  const most = { full: 1100, light: 260, far: 40 }, tall = .6
  for (const [detail, limit] of Object.entries(most)) for (const month of [3, 7]) for (const form of ['green', 'dry']) { const n = waterShape('butterbur', detail, form, month).index.length/3; assert.ok(n <= limit, `${detail} ${form} ${month}: ${n}`) }
  for (const detail of ['full', 'light']) {
    const s = waterShape('butterbur', detail, 'green', 7), at = i => [s.offset[3*i], s.offset[3*i + 1] + s.on[i]*tall, s.offset[3*i + 2]], faces = []
    for (let k = 0; k < s.index.length; k += 3) {
      const three = [...s.index.slice(k, k + 3)], [a, b, c] = three.map(at), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1]*w[2] - u[2]*w[1], u[2]*w[0] - u[0]*w[2], u[0]*w[1] - u[1]*w[0]], big = Math.hypot(...n)/2
      // Only the blades are this large and all at one height on their stalk.
      if (big > 2e-4 && three.every(i => s.on[i] === s.on[three[0]])) faces.push({ a, b, c, on: s.on[three[0]], up: n[1]/big/2 })
    }
    // Seen from above, the blades cover most of the ground within a third of a metre.
    let hit = 0, all = 0
    for (let x = -.33; x <= .33; x += .03) for (let z = -.33; z <= .33; z += .03) if (Math.hypot(x, z) < .33) {
      const side = (p, q) => (q[0] - p[0])*(z - p[2]) - (q[2] - p[2])*(x - p[0])
      all++
      if (faces.some(({ a, b, c }) => { const d = [side(a, b), side(b, c), side(c, a)]; return d.every(v => v >= 0) || d.every(v => v <= 0) })) hit++
    }
    assert.ok(hit > .8*all, `${detail}: ${hit} of ${all}`)
    const heights = [...new Set(faces.map(f => f.on))]
    assert.ok(Math.min(...heights) < .55 && Math.max(...heights) > .85, `${detail}: leaves at ${heights.map(h => h.toFixed(2))}`)
    // Each has a slope of its own.
    const level = heights.map(h => { const mine = faces.filter(f => f.on === h); return mine.reduce((n, f) => n + f.up, 0)/mine.length })
    assert.ok(level.every(v => v > .2) && Math.max(...level) - Math.min(...level) > .2 && Math.max(...level) > .8, `${detail}: ${level.map(v => v.toFixed(2))}`)
  }
  const s = waterShape('butterbur', 'full', 'green', 3), flowers = [...s.head.keys()].filter(i => s.head[i] && s.on[i] > .62 && s.offset[3*i] < .055), across = flowers.map(i => s.offset[3*i]), high = flowers.map(i => s.on[i]*tall*.55)
  const long = Math.max(...high) - Math.min(...high), wide = (Math.max(...across) - Math.min(...across))*.55
  assert.ok(wide > .35*long && wide < .8*long, `${wide} m wide and ${long} m long`)
})

test('plants stand where the depth and the distance to the edge suit them', () => {
  const field = river(), seen = {}
  for (const p of field.plants) {
    const { depth: [low, deep], bank, way } = waterSpecies[p.name], depth = -ground(p.x, p.z)
    assert.ok(depth > low - .03 && depth < deep + .03, `${p.name} in ${depth} m`)
    assert.ok(Math.abs(p.z) - 6 < bank + .8, `${p.name} ${Math.abs(p.z) - 6} m from the water`)
    if (way !== 'stand') assert.ok(p.y + p.height < .005, `${p.name} is above the surface`)
    if (way === 'float') assert.ok(p.y + p.height > -.01, 'a floating leaf is on the surface')
    seen[p.name] = (seen[p.name] ?? 0) + 1
  }
  assert.deepEqual(names.filter(n => n !== 'duckweed' && !seen[n]), [], 'every species has a place by this river')
  assert.ok(!(seen.duckweed > 2000), 'duckweed keeps to still water')
})
test('the host decides the level, the current and the mixture', () => {
  const still = river({ species: 'duckweed', flow: [0, 0] }).plants.length, fast = river({ species: 'duckweed', flow: [.5, 0] }).plants.length
  assert.ok(still > 3*fast, `duckweed in still water ${still}, in a current ${fast}`)
  const weed = flow => { const { plants } = river({ species: 'ribbonweed', flow }); return plants.reduce((s, p) => s + p.height, 0)/plants.length }
  assert.ok(weed([.4, 0]) < .7*weed([0, 0]), 'weed lies over in a current')
  const raised = river({ level: .5, species: 'whiteLily' })
  for (const p of raised.plants) assert.ok(Math.abs(p.y + p.height - .5) < .01)
  assert.deepEqual([...new Set(river({ species: { reed: 1, iris: .5 } }).plants.map(p => p.name))].sort(), ['iris', 'reed'])
  const many = density => river({ species: 'sedge', density }).plants.length
  assert.ok(many(2) > 1.8*many(1))
  const calls = river({ flow: x => x < 0 ? [0, 0] : [.5, 0], species: 'duckweed' }).plants
  assert.ok(calls.filter(p => p.x < 0).length > 3*calls.filter(p => p.x > 0).length, 'a current by place')
})
test('the surface may slope, and a place may be kept free', () => {
  const fall = x => -.01*x, sloping = river({ ground: (x, z) => ground(x, z) + fall(x), level: fall, species: { whiteLily: 1, reed: 1 } })
  const lilies = sloping.plants.filter(p => p.name === 'whiteLily'), ends = [lilies.filter(p => p.x < -10), lilies.filter(p => p.x > 10)]
  assert.ok(ends.every(l => l.length > 5))
  for (const p of lilies) assert.ok(Math.abs(p.y + p.height - fall(p.x)) < .01, 'a leaf is on the surface where it is')
  const free = river({ favour: (name, x) => Math.abs(x) < 3 ? 0 : name === 'reed' ? 2 : 1 }).plants
  assert.ok(free.length > 300 && free.every(p => Math.abs(p.x) > 2.4), 'nothing grows where it is not wanted')
  assert.throws(() => river({ favour: () => 9 }), RangeError); assert.throws(() => river({ favour: 1 }), RangeError)
})
test('a long river is laid in stretches that meet, with the same meshes', () => {
  const half = side => outline.map(([x, z]) => [side < 0 ? Math.min(x, 1.3) : Math.max(x, 1.3), z]), whole = river(), field = river({ outline: undefined }), camera = new PerspectiveCamera(50, 1.6, .05, 300)
  camera.position.set(0, 1.7, 9); camera.lookAt(0, 0, 0)
  field.update(camera); assert.deepEqual(field.cost(), { triangles: 0, draws: 0 }); assert.equal(field.depth(0, 0), undefined)
  field.prepare(); field.update(camera)
  assert.equal(new Set(field.root.children.map(m => m.material)).size, 3); assert.ok(field.root.children.every(m => !m.visible))
  field.add(half(-1)); field.update(camera)
  const first = field.cost()
  // The other half in small steps. What is there already stays in the picture meanwhile.
  let steps = 0
  for (const _ of field.addSteps(half(1), () => true)) { steps++; if (steps % 400 === 0) { field.update(camera); assert.deepEqual(field.cost(), first) } }
  field.update(camera)
  assert.ok(steps > 1000 && field.cost().triangles > 1.5*first.triangles)
  whole.update(camera)
  const all = whole.cost(), key = p => [p.name, p.form, p.x.toFixed(3), p.z.toFixed(3)].join(' '), mine = new Set(field.plants.map(key)), kinds = new Set(field.plants.map(p => p.name + p.form)).size
  assert.equal(mine.size, field.plants.length, 'no plant twice')
  assert.ok(whole.plants.filter(p => mine.has(key(p))).length > .99*whole.plants.length && Math.abs(mine.size/whole.plants.length - 1) < .01, 'the same plants as in one piece')
  assert.ok(field.root.children.length === 3*kinds && Math.abs(field.cost().draws - all.draws) < 2 && Math.abs(field.cost().triangles/all.triangles - 1) < .02)
  assert.ok(Math.abs(field.depth(-15, 0) - 1.6) < .01 && Math.abs(field.depth(15, 0) - 1.6) < .01 && field.edge(15, 0) > 5)
  assert.throws(() => field.add([[0, 0]]), RangeError)
  field.dispose()
})
test('each season has its plants: dry reed and no lilies in winter', () => {
  const winter = river({ season: 'winter' }).plants, of = (list, name) => list.filter(p => p.name === name)
  for (const name of ['yellowLily', 'whiteLily', 'duckweed']) assert.equal(of(winter, name).length, 0, name)
  assert.ok(of(winter, 'reed').length > 100 && of(winter, 'reed').every(p => p.form === 'dry' && p.height > 1))
  const spring = of(river({ season: 'spring' }).plants, 'reed').filter(p => p.form === 'green'), summer = of(river().plants, 'reed').filter(p => p.form === 'green'), mean = l => l.reduce((s, p) => s + p.height, 0)/l.length
  assert.ok(mean(spring) < .6*mean(summer))
  assert.deepEqual(Object.keys(waterSeasons), names)
})
test('the same settings give the same plants, and another seed others', () => {
  const at = seed => JSON.stringify(river({ seed }).plants.slice(0, 50))
  assert.equal(at(1), at(1)); assert.notEqual(at(1), at(2))
  const piece = options => waterPlants({ detail: 'far', ...options }).plants.geometry.attributes.position.array
  assert.deepEqual(piece(), piece()); assert.notDeepEqual(piece(), piece({ seed: 3 }))
})
test('a field draws what the camera sees, and less of it far away', () => {
  const field = river(), camera = new PerspectiveCamera(50, 1.6, .05, 300)
  camera.position.set(0, 1.7, 9); camera.lookAt(0, 0, 0); field.update(camera)
  const near = field.cost()
  camera.position.set(0, 20, 60); camera.lookAt(0, 0, 0); field.update(camera)
  const away = field.cost()
  camera.position.set(0, 1.7, 30); camera.lookAt(0, 1, 90); field.update(camera)
  assert.ok(near.triangles > 3*away.triangles && away.triangles > 1000 && away.draws < near.draws, JSON.stringify([near, away]))
  assert.deepEqual(field.cost(), { triangles: 0, draws: 0 })
  camera.position.set(0, 1.7, 9); camera.lookAt(0, 0, 0); field.update(camera, .4)
  assert.ok(field.cost().triangles < .6*near.triangles && field.cost().triangles > 1000, 'a shorter reach costs less')
  field.update(camera); assert.deepEqual(field.cost(), near); assert.throws(() => field.update(camera, 0), RangeError)
  const light = river({ detail: 'light' })
  camera.position.set(0, 1.7, 9); camera.lookAt(0, 0, 0); light.update(camera)
  assert.ok(light.cost().triangles < .6*near.triangles)
  field.dispose()
})
test('the plants carry what a host needs for wind and current', () => {
  const field = river({ push: 'return vec3(gust*height, 0., 0.);', pars: 'uniform float gust;', uniforms: { gust: { value: .2 } } }), { material, geometry } = field.root.children[0]
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>\n#include <color_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>', fragmentShader: '' }
  material.onBeforeCompile(shader)
  assert.equal(shader.uniforms.gust.value, .2)
  assert.match(shader.vertexShader, /uniform float gust;[^]*return vec3\(gust\*height/)
  for (const name of ['part', 'plant', 'habit', 'dye']) assert.ok(geometry.attributes[name], name)
})
test('a stretch is inside its measures and has no NaN, at every detail and season', () => {
  for (const season of ['spring', 'summer', 'autumn', 'winter']) for (const detail of ['full', 'light', 'far']) {
    const { root, plants } = waterPlants({ season, detail, size: 2 }), box = new Box3().setFromObject(root), what = season + ' ' + detail
    assert.ok(finite(plants.geometry.attributes.position.array) && plants.geometry.index.count > 300, what)
    assert.ok(box.min.y < -1 && box.max.y > 1 && box.max.y < 4 && box.max.x < 2 && box.min.x > -2, what)
  }
  assert.ok(!waterPlants({ water: false, detail: 'far' }).root.getObjectByName('Water'))
})
test('bad options are refused', () => {
  for (const bad of [{ species: 'moss' }, { species: { moss: 1 } }, { season: 'dry' }, { month: 13 }, { density: 5 }, { height: 3 }, { seed: 1.5 }, { size: 20 }, { flow: 2 }, { detail: 'tiny' }, { colour: 1 }]) assert.throws(() => waterPlants(bad), RangeError, JSON.stringify(bad))
  for (const bad of [{ outline: [[0, 0]] }, { ground: 0 }, { ground: () => NaN }, { level: NaN }, { level: () => NaN }, { flow: 1 }, { cell: 9 }, { far: 1 }, { detail: 'far' }]) assert.throws(() => river(bad), RangeError, JSON.stringify(bad))
})
test('a species asked for alone is there on the smallest piece, and lilies stay inside it', () => {
  for (const species of ['whiteLily', 'yellowLily', 'ribbonweed', 'pondweed', 'butterbur', 'iris']) for (const size of [1.5, 2, 3]) for (let seed = 1; seed <= 12; seed++) {
    const { count, plants } = waterPlants({ species, size, seed }), what = `${species} ${size} ${seed}`
    assert.ok(count[species] > 0, what)
    if (!/Lily|weed/.test(species)) continue
    plants.geometry.computeBoundingBox()
    const { min, max } = plants.geometry.boundingBox
    assert.ok(Math.max(max.x, -min.x, max.z) < size/2 + .06, `${what} reaches ${Math.max(max.x, -min.x, max.z)}`)
  }
  for (const species of ['whiteLily', 'yellowLily']) for (const detail of ['light', 'far']) assert.ok(waterPlants({ species, size: 1.5, detail }).count[species], detail)
  assert.equal(waterPlants({ species: 'whiteLily', season: 'winter' }).count.whiteLily, 0)
})
test('lily leaves are flat plates above each other with a narrow cleft, and flowers stand over them', () => {
  for (const name of ['whiteLily', 'yellowLily']) for (const detail of ['full', 'light']) {
    const { offset, normal, on, head, index } = waterShape(name, detail, 'green', 7), layers = new Map()
    for (let i = 0; i < on.length; i++) if (!head[i] && on[i] === 1 && normal[3*i + 1] > .9 && !index.every(v => v !== i)) { const k = Math.floor((offset[3*i + 1] - .002)/.003 + .01); layers.set(k, [...layers.get(k) ?? [], i]) }
    const plates = [...layers].filter(([, list]) => list.length > 8).sort(([a], [b]) => a - b)
    assert.equal(plates.length, detail === 'full' ? 10 : 7, `${name} ${detail}: each leaf is at its own height`)
    const height = ([, list], far) => Math[far](...list.map(i => offset[3*i + 1]))
    for (const plate of plates) assert.ok(height(plate, 'max') - height(plate, 'min') < 1e-6, 'flat, or it would cut through those of other plants')
    for (const [, list] of plates) {
      // The first is the middle, and the first and last of the outermost row are the sides of the cleft.
      const turns = detail === 'full' ? 22 : 11, at = k => [offset[3*list[k]], offset[3*list[k] + 2]], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), rim = list.length - turns - 1, wide = far(at(rim), at(list.length - 1)), across = far(at(rim + Math.round(turns/4)), at(rim + Math.round(3*turns/4)))
      assert.ok(wide < .14*across, `${name}: a cleft ${wide} m wide in a leaf of ${across}`)
      if (name === 'yellowLily') assert.ok(far(at(0), at(rim)) < .75*far(at(0), at(rim + Math.round(turns/2))), 'the stem is nearer the cleft')
    }
    const tops = [...head.keys()].filter(i => head[i] && on[i] === 1).map(i => offset[3*i + 1]), stack = height(plates.at(-1), 'max')
    assert.ok(Math.max(...tops) > stack + .03, 'a flower over the leaves')
  }
})
test('willowherb has notched flowers that face outwards on pods, and both it and meadowsweet have leaves to the top', () => {
  const most = { willowherb: [1000, 200, 32], meadowsweet: [1500, 228, 28] }
  for (const [name, limits] of Object.entries(most)) ['full', 'light', 'far'].forEach((detail, i) => { const n = waterShape(name, detail, 'green', 7).index.length/3; assert.ok(n <= limits[i], `${name} ${detail}: ${n}`) })
  for (const [name, tall] of [['willowherb', 1.25], ['meadowsweet', 1]]) {
    const s = waterShape(name, 'full', 'green', 7), wide = i => Math.hypot(s.offset[3*i], s.offset[3*i + 2]), high = i => s.on[i] + s.offset[3*i + 1]/tall, leafy = [...s.on.keys()].filter(i => !s.head[i] && wide(i) > .035)
    for (let h = .1; h < .95; h += .1) assert.ok(leafy.some(i => Math.abs(high(i) - h) < .06), `${name} has leaves at ${h.toFixed(1)}`)
  }
  // A petal is six corners in a row: its foot, its two sides, the notch and the two ends beyond it.
  const s = waterShape('willowherb', 'full', 'green', 7), at = i => [0, 1, 2].map(k => s.offset[3*i + k]), far = (a, b) => Math.hypot(...a.map((v, k) => v - b[k])), pink = i => s.head[i] && s.colour[3*i] > 2*s.colour[3*i + 1]
  let petals = 0, up = 0
  for (let i = 0; i + 5 < s.on.length; i++) if (s.head[i] && !pink(i) && [1, 2, 3, 4, 5].every(k => pink(i + k)) && far(at(i), at(i + 1)) > .01) {
    petals++; up += s.normal[3*i + 1]
    assert.ok(far(at(i), at(i + 3)) < .9*Math.min(far(at(i), at(i + 4)), far(at(i), at(i + 5))), 'a notch')
    i += 5
  }
  assert.ok(petals >= 32 && petals % 4 === 0, `${petals} petals`); assert.ok(up/petals < .75, 'flowers face outwards')
})
test('the saved stretches are whole', async () => {
  for (const name of ['summer', 'winter', 'lilies', 'reeds', 'iris']) {
    const b = readFileSync(new URL(`../examples/river-${name}.glb`, import.meta.url)), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')
    for (const part of ['Plants', 'Ground', 'Soil', 'Water']) assert.ok(scene.getObjectByName(part), name + ' ' + part)
  }
})
