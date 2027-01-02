import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { Box3, DoubleSide, FrontSide, Group } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { climber, leafLight, levels, seasons, shrub, tree, treeSteps } from '../src/tree.js'
import { savedLeaves } from '../src/leaf-light.js'
import { dressOf, treeParts } from '../src/tree-parts.js'
import { halves, twigPixels } from '../src/tree-paint.js'
import { climbers, kinds } from '../src/tree-shape.js'
import { drain } from '../src/steps.js'

const box = o => new Box3().setFromObject(o, true), tris = mesh => mesh.geometry.index.count/3
const trees = Object.keys(kinds).filter(k => !kinds[k].stems), shrubs = Object.keys(kinds).filter(k => kinds[k].stems)
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)
const dataOf = ({ wood, leaves }) => [wood, leaves].flatMap(({ geometry: g }) => [g.index, ...Object.values(g.attributes)].map(a => a.array))

for (const species of trees) test(`${species} stands on the ground, as tall as asked, at every level`, () => {
  const height = kinds[species].height, budget = { full: [30000, 16000], light: [5000, 1900], far: [700, 340], distant: [180, 110] }
  let skeleton
  for (const detail of Object.keys(levels)) {
    const made = tree({ species, height, detail }), { min, max } = box(made.root), what = `${species} ${detail}`
    near(min.y, 0, 1e-5, what + ' foot')
    near(max.y, height, 1e-5, what + ' top')
    near(Math.max(...made.skeleton.map(s => s.to[1])), height, .15*height, what + ' highest limb')
    assert.ok(box(made.leaves).min.y > .2, what + ' has leaves on the ground')
    assert.ok(tris(made.wood) < budget[detail][0], `${what} wood: ${tris(made.wood)}`)
    assert.ok(tris(made.leaves) <= 2*budget[detail][1], `${what} leaves: ${tris(made.leaves)}`)
    for (const { geometry } of [made.wood, made.leaves]) {
      const { position, normal } = geometry.attributes
      for (let i = 0; i < position.count; i++) {
        assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)), what)
        if (!(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3)) assert.fail(what + ' normal ' + i)
      }
    }
    // Every level has the same limbs, so that they can take over from each other and be climbed.
    if (skeleton) assert.deepEqual(made.skeleton, skeleton)
    // The wood is drawn round those limbs, the stout ones at every level.
    const { position } = made.wood.geometry.attributes, { to, r1 } = made.skeleton.find(s => s.trunk && s.to[1] > height*.3)
    let off = Infinity
    for (let i = 0; i < position.count; i++) off = Math.min(off, Math.hypot(position.getX(i) - to[0], position.getY(i) - to[1], position.getZ(i) - to[2]))
    if (detail === 'full' || detail === 'light') assert.ok(off < 1.5*r1 + .02, `${what}: bark ${off} from a limb of ${r1}`)
    skeleton = made.skeleton
  }
  const trunk = skeleton.filter(s => s.trunk), limbs = skeleton.filter(s => !s.trunk)
  assert.ok(trunk.length > 5 && limbs.length > 20)
  near(trunk[0].from[1], 0, 1e-6, 'trunk foot')
  for (const { r0, r1 } of skeleton) assert.ok(r0 >= r1*.98 && r1 > 0)
})

test('a tree keeps its branches through the year', () => {
  const made = Object.keys(seasons).map(season => tree({ season, detail: 'light' }))
  for (const other of made) assert.deepEqual(other.skeleton, made[0].skeleton)
  const colours = made.map(o => o.leaves.material.color.getHex())
  assert.notEqual(colours[3], colours[4])
  assert.deepEqual(made.map(o => o.leaves.name), ['Leaves', 'Flowers', 'Leaves', 'Leaves', 'Leaves', 'Twigs'])
})

test('a weeping tree hangs far below its branches, at every level and only there', () => {
  for (const [species, within] of [['weepingBirch', .2], ['willow', .1]]) for (const detail of Object.keys(levels)) {
    const { leaves, skeleton } = tree({ species, height: 10, detail }), low = box(leaves).min.y, limb = Math.min(...skeleton.filter(s => !s.trunk).map(s => s.to[1]))
    assert.ok(low < 10*within && low > .2, `${species} ${detail} hangs to ${low}`)
    assert.ok(low < limb - .5, `${species} ${detail}: leaves at ${low}, limbs at ${limb}`)
  }
})

for (const species of shrubs) test(`${species} spreads from the ground at every level`, () => {
  const { height, apart } = kinds[species], budget = { full: [7000, apart ? 7300 : 4000], light: [2000, apart ? 3000 : 1400], far: [320, apart ? 900 : 430], distant: [320, apart ? 480 : 180] }, wide = []
  for (const detail of Object.keys(levels)) {
    const made = shrub({ species, height, detail }), { min, max } = box(made.root), what = `${species} ${detail}`, leaves = box(made.leaves)
    near(min.y, 0, 1e-5, what + ' foot')
    near(max.y, height, 1e-5, what + ' top')
    assert.ok(tris(made.wood) > 0 && tris(made.wood) < budget[detail][0], `${what} wood: ${tris(made.wood)}`)
    assert.ok(tris(made.leaves) <= budget[detail][1], `${what} leaves: ${tris(made.leaves)}`)
    assert.ok(leaves.min.y < .2*height, what + ' is bare below')
    wide.push(leaves.max.x - leaves.min.x)
    assert.ok(made.skeleton.length > 10 && made.skeleton.filter(s => apart ? s.from[1] < .001 : Math.hypot(...s.from) < 1e-9).length >= 4, what + ' has one stem')
  }
  for (const w of wide) assert.ok(w > .8*wide[0] && w < 1.35*wide[0], `${species} widths ${wide}`)
})

test('shrubs dress by season in their own way', () => {
  const look = (species, season) => shrub({ species, season, detail: 'light' }).leaves, hex = o => o.material.color.getHex()
  assert.equal(look('rhododendron', 'bare').name, 'Leaves')
  assert.equal(hex(look('rhododendron', 'autumn')), hex(look('rhododendron', 'summer')))
  assert.equal(look('dogwood', 'bare').name, 'Twigs')
  assert.notEqual(hex(look('dogwood', 'bare')), hex(look('hazel', 'bare')))
  // One in flower keeps its leaves: there are green and pale pixels in one picture.
  const d = look('spirea', 'blossom').material.map.image.data
  let green = 0, pale = 0
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { if (d[i + 1] > d[i + 2]*1.4) green++; if (Math.min(d[i], d[i + 1], d[i + 2]) > 200) pale++ }
  assert.ok(green > 3000 && pale > 3000, `${green} green, ${pale} pale`)
  for (const bad of [{ height: .2 }, { height: 7 }, { species: 'rose' }]) assert.throws(() => shrub(bad), RangeError)
})

test('the same seed gives the same tree, also in steps', () => {
  const options = { species: 'birch', detail: 'light', seed: 7 }, whole = dataOf(tree(options))
  let pauses = 0
  const steps = treeSteps(options, () => true)
  let next = steps.next()
  while (!next.done) { pauses++; next = steps.next() }
  assert.deepEqual(dataOf(next.value), whole)
  assert.ok(pauses > 20, `${pauses} pauses`)
  assert.deepEqual(dataOf(drain(treeSteps(options))), whole)
  assert.notDeepEqual(tree({ ...options, seed: 8 }).skeleton, tree(options).skeleton)
})

test('a worker grows the same tree without three.js', async () => {
  const seen = new Set(), look = file => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, name] of readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').matchAll(/from '([^']+)'/g)) { assert.match(name, /^\.\//, `${file} imports ${name}`); look(name.slice(2)) }
  }
  look('tree-parts.js')
  const options = { species: 'birch', detail: 'far', season: 'autumn', seed: 7 }
  const worker = new Worker(`import { workerData as w, parentPort } from 'node:worker_threads'
    const { treeParts } = await import(w.from), { drain } = await import(new URL('steps.js', w.from))
    parentPort.postMessage([drain(treeParts(w.options)), drain(treeParts({ ...w.options, pictures: false }))])`, { eval: true, execArgv: ['--input-type=module'], workerData: { from: new URL('../src/tree-parts.js', import.meta.url).href, options } })
  const [made, bare] = await new Promise((done, failed) => worker.on('message', done).on('error', failed)), whole = tree(options)
  assert.deepEqual(made.wood.position, whole.wood.geometry.attributes.position.array)
  assert.deepEqual(made.leaves.color, whole.leaves.geometry.attributes.color.array)
  assert.deepEqual(made.twigs.pixels, whole.leaves.material.map.image.data)
  assert.deepEqual(made.skeleton, whole.skeleton)
  assert.deepEqual(bare.leaves, made.leaves)
  assert.equal(bare.twigs, undefined)
})

test('a tree grows by its settings', () => {
  const plain = tree({ detail: 'light' }), wide = tree({ detail: 'light', spread: 1.5 }), stout = tree({ detail: 'light', girth: 1.7 })
  assert.ok(wide.crown.radius > 1.2*plain.crown.radius)
  near(stout.skeleton[0].r0/plain.skeleton[0].r0, 1.7, .1, 'girth')
  for (const species of trees) {
    const { crown, leaves, root } = tree({ species, detail: 'far', pruned: 1 })
    near(crown.bottom, 4.5, 1e-9, species + ' pruned')
    assert.ok(box(leaves).min.y > 2.4, species + ' leaves hang low')
    near(box(root).max.y, 9, 1e-5, species + ' pruned height')
  }
  for (const bad of [{ species: 'pine' }, { season: 'winter' }, { detail: 'mini' }, { height: 1 }, { height: NaN }, { spread: 2 }, { girth: .1 }, { pruned: -.1 }, { seed: 1.5 }, { seed: -1 }]) assert.throws(() => tree(bad), RangeError, JSON.stringify(bad))
})

test('light through the leaves keeps a host\'s own change of the material', () => {
  const { leaves } = tree({ detail: 'far' }), calls = [], material = leaves.material.clone()
  material.onBeforeCompile = () => calls.push('host')
  material.customProgramCacheKey = () => 'host'
  leafLight(material, .3)
  const shader = { fragmentShader: '#include <normal_fragment_begin>\n#include <lights_physical_pars_fragment>\n#include <lights_fragment_begin>\n#include <alphatest_fragment>' }
  material.onBeforeCompile(shader)
  assert.deepEqual(calls, ['host'])
  assert.match(shader.fragmentShader, /leafDirect/)
  assert.match(material.customProgramCacheKey(), /^host\|leafLight0.3/)
})

test('the saved trees reload with their bark and leaves', async () => {
  for (const name of ['maple', 'linden', 'oak', 'birch', 'cherry', 'weeping-birch', 'willow', 'bare']) {
    const b = readFileSync(new URL(`../examples/tree-${name}.glb`, import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')
    const meshes = []
    scene.traverse(o => o.isMesh && meshes.push(o))
    assert.equal(meshes.length, 2, name)
    near(box(scene).min.y, 0, 1e-4, name)
  }
})

test('a side twig is one line with leaves on both sides, and a birch has them apart', () => {
  const drawn = species => { const size = 256, pixels = drain(twigPixels(species, size, 1, false, () => false)), on = (x, y) => pixels[4*(y*size + x) + 3] > 90; return { size, on, dark: (x, y) => { const i = 4*(y*size + x); return on(x, y) && pixels[i + 1] < .95*pixels[i] }, leaf: (x, y) => { const i = 4*(y*size + x); return on(x, y) && pixels[i + 1] > 120 && pixels[i + 1] > pixels[i] } } }
  for (const species of ['birch', 'linden', 'hazel', 'oak', 'cherry', 'maple']) {
    const { size, dark } = drawn(species)
    // Wood takes up little of the picture, and no wedge of lines fills a spot in it.
    let wood = 0, solid = 0
    for (let y = 3; y < size - 3; y++) for (let x = 3; x < size - 3; x++) if (!(x >= size/2 && y >= size/2) && dark(x, y)) { wood++; if ([[-3, 0], [3, 0], [0, -3], [0, 3], [2, 2], [-2, 2], [2, -2], [-2, -2]].every(([a, b]) => dark(x + a, y + b))) solid++ }
    assert.ok(solid === 0, `${species}: ${solid} of ${wood} pixels of wood in a wedge`)
  }
  // A birch's leaves are as wide as they are long, less a little, and show whole: 4 cm on a twig of 22.
  for (const [species, wide] of [['birch', 14], ['youngBirch', 20]]) {
    const { size, leaf } = drawn(species), runs = []
    for (let y = 2; y < size/2 - 2; y++) for (let x = 2, run = 0; x < size/2; x++) if (x < size/2 - 1 && leaf(x, y)) run++; else if (run) { runs.push(run); run = 0 }
    const across = runs.sort((a, b) => a - b)[Math.floor(.75*runs.length)]
    assert.ok(across >= wide, `${species}: ${across} pixels across`)
  }
})

test('a twig of a tree has air between its side twigs', () => {
  for (const species of trees.filter(s => !['willow', 'weepingBirch'].includes(s))) {
    const { pixels, size } = drain(treeParts({ species, height: 8, detail: 'light' })).twigs, half = size/2, on = (x, y) => pixels[4*(y*size + x) + 3] > 90
    let filled = 0, edge = 0
    for (let y = 1; y < half; y++) for (let x = 1; x < half; x++) { filled += on(x, y); edge += (on(x, y) !== on(x - 1, y)) + (on(x, y) !== on(x, y - 1)) }
    // A twig without air reads as one large leaf from a few metres. Maple, linden and cherry then had 19 to 27, and covered a third or more.
    assert.ok(edge/Math.sqrt(filled) > 25 && filled/half**2 < .32, `${species} ${edge/Math.sqrt(filled)} ${filled/half**2}`)
  }
})

test('a saved plant has leaves with a front on both sides, and its own are left alone', () => {
  const { root, leaves, wood } = tree({ species: 'linden', height: 8, detail: 'far' }), many = leaves.geometry.index.count, copy = savedLeaves(root), saved = copy.getObjectByName('Leaves'), a = saved.geometry.index.array
  assert.equal(saved.material.side, FrontSide)
  assert.equal(saved.geometry.index.count, 2*many)
  for (let i = 0; i < many; i += 3) assert.deepEqual([a[i], a[i + 1], a[i + 2]], [a[many + i], a[many + i + 2], a[many + i + 1]])
  assert.equal(leaves.geometry.index.count, many)
  assert.equal(leaves.material.side, DoubleSide)
  assert.equal(copy.getObjectByName('Wood').geometry, wood.geometry)
  const bare = new Group()
  assert.equal(savedLeaves(bare), bare)
})

const climbing = Object.keys(climbers)
for (const species of climbing) test(`${species} climbs what it is given, at every level`, () => {
  const budget = { full: [9000, 1000], light: [2200, 600], far: [400, 500], distant: [100, 260] }
  for (const support of ['pergola', 'post', 'wall']) for (const detail of Object.keys(levels)) {
    const made = climber({ species, support, height: 2.6, width: 3, detail }), what = `${species} ${support} ${detail}`, leaves = box(made.leaves), wood = box(made.wood)
    assert.ok(wood.min.y >= 0 && wood.min.y < .01, what + ' foot')
    near(wood.max.y, support === 'wall' ? 2.5 : 2.6, .25, what + ' stem')
    assert.ok(leaves.min.y >= 0 && leaves.min.y < .9 && leaves.max.y > 2.1 && leaves.max.y < 3.3, `${what} leaves ${leaves.min.y} ${leaves.max.y}`)
    assert.ok(tris(made.wood) > 0 && tris(made.wood) < budget[detail][0]*(support === 'wall' ? 1.6 : 1), `${what} wood: ${tris(made.wood)}`)
    assert.ok(tris(made.leaves) > 10 && tris(made.leaves) < budget[detail][1], `${what} leaves: ${tris(made.leaves)}`)
    for (const mesh of [made.wood, made.leaves]) for (const a of Object.values(mesh.geometry.attributes)) assert.ok(a.array.every(Number.isFinite), what)
    if (support === 'wall') assert.ok(wood.min.z > -.03 && leaves.max.z < .8, what + ' leaves its wall')
    assert.ok(made.root.getObjectByName('Support'), what)
  }
})

test('a climber follows lines of your own, with no support, and grows along them', () => {
  const paths = [[[1, 0, 2], [1, 2.7, 2], [5, 2.7, 2]]], whole = climber({ species: 'creeper', paths, thick: .1, detail: 'light' }), young = climber({ species: 'creeper', paths, thick: .1, growth: .3, detail: 'light' })
  const a = box(whole.leaves), b = box(young.leaves)
  assert.equal(whole.root.getObjectByName('Support'), undefined)
  assert.ok(a.max.x > 4.6 && a.max.x < 5.8 && a.min.z > 1 && a.max.z < 3, 'it leaves its beam')
  assert.ok(b.max.y < 2.9 && b.max.x < 2, 'a young one is as long as an old one')
  assert.ok(whole.skeleton.length > 20 && whole.skeleton.some(s => s.trunk))
  // No leaf hangs in the way of someone who walks under it.
  const p = whole.leaves.geometry.attributes.position
  for (let i = 0; i < p.count; i++) if (p.getX(i) > 2.2) assert.ok(p.getY(i) > 1.2)
  for (const bad of [{ species: 'rose' }, { support: 'net' }, { height: .2 }, { growth: 0 }, { seed: .5 }, { paths: [] }, { paths: [[[0, 0, 0]]] }, { paths: [[[0, 0, 0], [0, 0, 0]]] }, { paths: [[[0, 0, 0], [0, NaN, 0]]] }]) assert.throws(() => climber({ detail: 'distant', ...bad }), RangeError)
})

test('climbers dress by season', () => {
  const look = (species, season) => climber({ species, season, support: 'post', detail: 'light' }).leaves, hex = o => o.material.color.getHex()
  assert.equal(look('ivy', 'bare').name, 'Leaves')
  assert.equal(look('creeper', 'bare').name, 'Twigs')
  // Its picture is red, and the material adds nothing.
  const { color, map } = look('creeper', 'autumn').material, sum = [0, 0, 0]
  for (let i = 0; i < map.image.data.length; i += 4) if (map.image.data[i + 3] > 200) for (let k = 0; k < 3; k++) sum[k] += map.image.data[i + k]
  assert.equal(color.getHex(), 0xffffff); assert.ok(sum[0] > 2*sum[1] && sum[0] > 2*sum[2], sum.join())
  assert.notEqual(hex(look('hydrangea', 'autumn')), hex(look('hydrangea', 'summer')))
  // Wisteria hangs its clusters beside the leaves.
  const d = look('wisteria', 'blossom').material.map.image.data
  let lilac = 0
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i + 2] > d[i + 1]*1.1 && d[i + 2] > 110) lilac++
  assert.ok(lilac > 1500, `${lilac} lilac`)
})

test('wisteria flowers in many long clusters that end in a thin tip, before its leaves are out', () => {
  for (const detail of ['full', 'light']) {
    const made = climber({ species: 'wisteria', season: 'blossom', detail }).leaves, { position: p, uv } = made.geometry.attributes, long = []
    // Four corners are a card, and the last quarter of the picture holds a cluster.
    for (let i = 0; i < p.count; i += 4) if ([0, 1, 2, 3].every(k => uv.getX(i + k) >= .5 && uv.getY(i + k) >= .5)) long.push(p.getY(i) - p.getY(i + 2))
    assert.ok(long.length/(p.count/4) > .3, `${detail}: ${long.length} of ${p.count/4} cards flower`)
    assert.ok(Math.min(...long) > .15 && Math.max(...long) > .42 && Math.max(...long) < .62, `${detail}: ${Math.min(...long)} to ${Math.max(...long)} m`)
  }
  const { data, width: n } = climber({ species: 'wisteria', season: 'blossom', support: 'post' }).leaves.material.map.image
  const wide = t => { const x = Math.round(n*(.5 + .5*t)); let rows = 0; for (let k = -6; k <= 6; k++) for (let y = n/2; y < n; y++) rows += data[4*(y*n + x + k) + 3] > 128; return rows/13/(n/2) }
  assert.ok(wide(.15) > .12 && wide(.15) > 1.3*wide(.5) && wide(.5) > 1.5*wide(.76), [.15, .5, .76].map(wide).join())
})

test('a creeper leaf has five pointed leaflets that lean towards its tip', () => {
  const half = halves.creeper.edge, far = half.map(([x, y]) => Math.hypot(x, y)), tips = half.map((_, i) => i).filter(i => far[i] > (far[i - 1] ?? 0) && far[i] > (far[i + 1] ?? 0) && far[i] > .5)
  assert.equal(tips.length, 3)
  for (const i of tips) {
    const [x, y] = half[i], [a, b] = half[i - 1], [c, d] = half[i + 1] ?? [a, -b], angle = Math.acos(((a - x)*(c - x) + (b - y)*(d - y))/Math.hypot(a - x, b - y)/Math.hypot(c - x, d - y))*180/Math.PI
    assert.ok(angle < 40, `${i}: ${angle} degrees`); assert.ok(x > 0, `${i} points back`)
  }
})

test('a creeper turns leaf by leaf, in crimson with burgundy, orange and green', () => {
  for (const [size, fine] of [[256, 1], [128, .7]]) {
    const { tones } = dressOf('creeper', 'autumn'), pixels = drain(twigPixels('creeper', size, fine, false, () => false, tones)), hues = [], dark = []
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = pixels.slice(i, i + 3), high = Math.max(r, g, b), d = high - Math.min(r, g, b)
      // The leaves, and not the grey stalks between them or the gaps.
      if (pixels[i + 3] < 255 || d < .45*high) continue
      hues.push(60*(high === r ? (g - b)/d : high === g ? 2 + (b - r)/d : 4 + (r - g)/d)); if (high < 140) dark.push(i)
    }
    hues.sort((a, b) => a - b)
    const at = t => hues[Math.floor(t*(hues.length - 1))], share = test => hues.filter(test).length/hues.length
    assert.ok(at(.5) < 0 && at(.95) - at(.05) > 20, `${size}: ${[.05, .5, .95].map(at)}`)
    assert.ok(share(h => h > 12) > .05 && share(h => h > 45) > .003 && dark.length > .05*hues.length, `${size}: ${share(h => h > 12)} orange, ${share(h => h > 45)} green, ${dark.length/hues.length} dark`)
  }
  // Only this one carries its colours in the picture.
  for (const species of [...Object.keys(climbers), ...Object.keys(kinds)]) for (const season of Object.keys(seasons)) assert.equal(!!dressOf(species, season).tones, species === 'creeper' && season === 'autumn', `${species} ${season}`)
})

test('ivy is dark with a few pale new shoots, and a climbing hydrangea has flat heads', () => {
  for (const detail of Object.keys(levels)) {
    const { material, geometry: { attributes: { color: c } } } = climber({ species: 'ivy', support: 'wall', detail }).leaves, tone = Array.from({ length: c.count }, (_, i) => c.getY(i)*material.color.g).sort((a, b) => a - b), at = t => tone[Math.floor(t*(tone.length - 1))]
    assert.ok(at(.99) > 2.5*at(.5), `${detail}: new ${at(.99)}, old ${at(.5)}`)
    const pale = tone.filter(v => v > .55*tone.at(-1)).length/tone.length
    assert.ok(pale > .02 && pale < .3, `${detail}: ${pale} pale`)
  }
  // Cream in the middle of a head, and whiter flowers around it.
  const { data } = climber({ species: 'hydrangea', season: 'blossom', support: 'post' }).leaves.material.map.image
  let cream = 0, white = 0
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i] > 165) data[i] - data[i + 2] > 30 ? cream++ : data[i + 2] > 200 && white++
  assert.ok(cream > .2*white && white > .3*cream, `${cream} cream, ${white} white`)
})
