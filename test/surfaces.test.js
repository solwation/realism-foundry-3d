import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { material } from '../src/materials.js'
import { blockAt, floors, parquet } from '../src/parquet.js'
import { slab, surfaceFinishes, wornPolish } from '../src/slab.js'
import { cofferedCeiling, counterFront } from '../src/joinery.js'
import { fineAt, fineDetail, fineKinds } from '../src/fine-detail.js'

const near = (a, b, slack = 1e-6) => assert.ok(Math.abs(a - b) < slack, a + ' vs ' + b)
const box = root => new Box3().setFromObject(root, true)
const triangles = root => { let n = 0; root.traverse(m => { if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 }); return n }
const sheet = root => root.getObjectByName('Slab')
const mean = (map, from, to) => { const { data } = map.image; let sum = 0, n = 0; for (let i = from; i < to; i++) { sum += data[4 * i + 1]; n++ } return sum / n }

test('a point lies in the block whose rectangle holds it, and the tile repeats without a seam', () => {
  for (const [pattern, { width, length, tile }] of Object.entries(floors)) {
    for (let k = 0; k < 400; k++) {
      const a = (k * .618 % 1 - .3) * tile[0] * 2, b = (k * .414 % 1 - .3) * tile[1] * 2, block = blockAt(pattern, a, b), [a0, b0, a1, b1] = block.rect
      assert.ok(a >= a0 - 1e-9 && a <= a1 + 1e-9 && b >= b0 - 1e-9 && b <= b1 + 1e-9)
      near(Math.max(a1 - a0, b1 - b0), length)
      near(Math.min(a1 - a0, b1 - b0), width)
      const again = blockAt(pattern, a + tile[0], b + tile[1])
      near(again.s, block.s)
      near(again.t, block.t)
    }
  }
})

test('floor blocks keep their real size, cover the floor once and face up', () => {
  for (const finish of Object.keys(floors)) for (const width of [.7, 3]) {
    const { root } = slab({ finish, width, depth: 1.1, detail: 'low' }), { position, normal } = sheet(root).geometry.attributes, { index } = sheet(root).geometry, p = [0, 1, 2].map(() => new Vector3())
    let area = 0
    for (let i = 0; i < index.count; i += 3) {
      p.forEach((v, k) => v.fromBufferAttribute(position, index.getX(i + k)))
      if (p.some(v => v.y < .02 - 1e-6)) continue
      const face = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]))
      assert.ok(face.y >= 0)
      assert.ok(normal.getY(index.getX(i)) > .5)
      area += face.length() / 2
      assert.ok(Math.max(p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0])) < Math.hypot(floors[finish].width, floors[finish].length) + .002)
    }
    // Blocks overlap by half a millimetre inside their joints.
    assert.ok(area > width * 1.1 * .99 && area < width * 1.1 * 1.03, finish + ' ' + area)
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
    for (let k = 0; k < 60; k++) {
      ray.ray.origin.set((k * .618 % 1 - .5) * (width - .01), 1, (k * .414 % 1 - .5) * 1.09)
      near(ray.intersectObject(root)[0].point.y, .02)
    }
  }
})

test('every slab has its size in metres on Y=0 and the same model twice', () => {
  for (const finish of surfaceFinishes) for (const detail of ['low', 'high']) {
    const options = { finish, width: .9, depth: .5, thickness: .03, detail }, { root } = slab(options), { min, max } = box(root)
    for (const [a, b] of [[min.x, -.45], [max.x, .45], [min.y, 0], [max.y, .03], [min.z, -.25], [max.z, .25]]) near(a, b)
    const again = sheet(slab(options).root), { geometry, material } = sheet(root)
    assert.deepEqual(geometry.attributes.position.array, again.geometry.attributes.position.array)
    assert.deepEqual(material.map.image.data, again.material.map.image.data)
    assert.equal(!!material.roughnessMap, detail === 'high')
    assert.equal(material.roughnessMap, material.metalnessMap)
  }
})

test('one metre of figure is one metre on any slab', () => {
  for (const finish of ['varnish', 'marble', 'stone', 'planks']) for (const width of [.6, 5]) {
    const { geometry, material } = sheet(slab({ finish, width, depth: .6 }).root), { position, uv } = geometry.attributes, size = material.map.image
    let low = 0, high = 0
    for (let i = 0; i < position.count; i++) if (position.getY(i) > .0199) {
      if (position.getX(i) < position.getX(low)) low = i
      if (position.getX(i) > position.getX(high)) high = i
    }
    const metres = (position.getX(high) - position.getX(low)) / (uv.getX(high) - uv.getX(low))
    near(metres, finish === 'planks' ? 4 : Math.min(1.68, width + .04), 1e-4)
    assert.ok(size.width >= 1000)
  }
})

test('wear leaves rings and dull edges, gloss sets the polish and a wiped patch shines', () => {
  const [new_, used, old] = [0, .5, 1].map(wear => wornPolish({ width: 1, depth: .6, wear })), { width, height } = used.image, all = width * height
  assert.ok(mean(new_, 0, all) < mean(used, 0, all) && mean(used, 0, all) < mean(old, 0, all))
  // The user's edge is at +Z, the last rows.
  assert.ok(mean(used, all - 3 * width, all) > mean(used, all - 60 * width, all - 50 * width) + 15)
  const rough = [0, .5, 1].map(gloss => mean(sheet(slab({ finish: 'marble', gloss }).root).material.roughnessMap, 0, 5000))
  assert.ok(rough[0] > rough[1] && rough[1] > rough[2])
  const wiped = wornPolish({ width: 1, depth: .6, wear: 0, wiped: { x: 0, z: 0, rx: .2, rz: .1 } }), middle = Math.floor(height / 2) * width + Math.floor(width / 2)
  assert.ok(mean(wiped, middle - 20, middle + 20) < mean(new_, middle - 20, middle + 20) - 5)
})

test('a floor is worn where people walk', () => {
  const { material } = sheet(slab({ width: 2, depth: 2, wear: 1 }, { worn: x => x > 0 ? 1 : 0 }).root), { data, width } = material.specularIntensityMap.image
  assert.equal(data[4 * 10 * width + 3], 255)
  assert.ok(data[4 * (10 * width + width - 5) + 3] < 170)
  const { data: whole } = sheet(slab({ wear: 0 }).root).material.specularIntensityMap.image
  assert.ok(whole.every(v => v === 255))
})

test('the grain runs along each block and joints are darker than wood', () => {
  const size = 1024, { map: { image: { data } } } = parquet({ size }), red = (a, b) => data[4 * (Math.floor(b / 2.25 * size) * size + Math.floor(a / 2.25 * size))]
  const steps = Array.from({ length: 150 }, (_, i) => .02 + i * .0022), row = b => steps.map(a => red(a, b)), average = list => list.reduce((sum, n) => sum + n, 0) / list.length
  assert.ok(average(row(.001)) < average(row(.03)) - 25)
  const change = (list, next) => average(list.map((n, i) => Math.abs(n - next[i])))
  // Neighbours along the block are more alike than neighbours across it.
  const across = average([.02, .03, .04, .05].map(b => change(row(b), row(b + .0066)))), along = average([.02, .03, .04, .05].map(b => change(row(b), steps.map(a => red(a + .0066, b)))))
  assert.ok(along < across, along + ' vs ' + across)
  assert.throws(() => parquet({ pattern: 'basket' }), RangeError)
})

test('a front divides into equal bays, stands on zero and closes its ends', () => {
  for (const [width, panel, bays] of [[2.2, .735, 3], [6.6, .735, 9], [.6, 1.2, 1]]) for (const detail of ['low', 'high']) {
    const { root } = counterFront({ width, panel, detail }), { min, max } = box(root)
    for (const [a, b] of [[min.x, -width / 2], [max.x, width / 2], [min.y, 0], [max.y, .92], [min.z, -.15], [max.z, .2]]) near(a, b, 1e-5)
    // One brass line in each stile between two bays.
    const lines = new Set(), { position } = counterFront({ width, panel, fittings: 'lines' }).root.getObjectByName('Fittings')?.geometry.attributes ?? { position: { count: 0 } }
    for (let i = 0; i < position.count; i++) lines.add(Math.round((position.getX(i) + width / 2) / (width / bays)))
    assert.equal(lines.size, bays - 1)
    // From the side one sees wood, not the back of the panels.
    const ray = new Raycaster(new Vector3(3 + width, .5, .125), new Vector3(-1, 0, 0))
    near(ray.intersectObject(root)[0].point.x, width / 2)
  }
  assert.equal(counterFront({ fittings: 'none' }).root.getObjectByName('Fittings'), undefined)
})

test('shoes scuff in front of the seats and the room can shade the front', () => {
  const plain = counterFront({ wear: 0 }).root, marks = triangles(counterFront({ wear: 1 }).root) - triangles(plain)
  assert.ok(marks > 100)
  const dark = counterFront({}, { light: () => [0, 0, 0] }).root.getObjectByName('Joinery')
  assert.ok(dark.geometry.attributes.color.array.every(n => n === 0))
})

test('a ceiling has whole coffers, faces down and leaves no hole', () => {
  for (const [width, depth, coffer] of [[3.1, 3, 1.48], [.9, 5, .9], [9.5, 2, 2.4]]) for (const detail of ['low', 'high']) {
    const { root } = cofferedCeiling({ width, depth, coffer, detail }), { min, max } = box(root)
    for (const [a, b] of [[min.x, -width / 2], [max.x, width / 2], [min.y, 0], [max.y, .28], [min.z, -depth / 2], [max.z, depth / 2]]) near(a, b, 1e-5)
    const ray = new Raycaster(new Vector3(), new Vector3(0, 1, 0))
    for (let k = 0; k < 200; k++) {
      ray.ray.origin.set((k * .618 % 1 - .5) * width * .999, -1, (k * .414 % 1 - .5) * depth * .999)
      const [hit] = ray.intersectObject(root)
      assert.ok(hit && hit.point.y < .2585, 'hole at ' + ray.ray.origin.toArray())
    }
  }
})

test('low detail suits a phone', () => {
  for (const [make, most] of [[slab, 200], [counterFront, 1200], [cofferedCeiling, 900]]) {
    const low = make({ detail: 'low' }).root, high = make().root
    assert.ok(triangles(low) < triangles(high) && triangles(low) <= most, make.name + ' ' + triangles(low))
    low.traverse(m => { if (m.isMesh) assert.ok(!m.material.roughnessMap && !m.material.isMeshPhysicalMaterial && m.material.map.image.width <= 512) })
  }
})

test('fine detail keeps an existing hook, is added once and needs a lit material', () => {
  const calls = [], material = { onBeforeCompile: () => calls.push('host'), customProgramCacheKey: () => 'x' }
  assert.equal(fineDetail(fineDetail(material, 'wood'), 'wood'), material)
  const shader = { vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>' }
  material.onBeforeCompile(shader)
  assert.deepEqual(calls, ['host'])
  assert.equal(shader.fragmentShader.split('float fineHash').length, 2)
  assert.throws(() => material.onBeforeCompile({ vertexShader: '', fragmentShader: '' }), /built-in/)
  assert.throws(() => fineDetail({}, 'rubber'), RangeError)
  for (const [kind, { roughness, patchRoughness, depth }] of Object.entries(fineKinds)) for (let k = 0; k < 50; k++) {
    const { roughness: r, relief } = fineAt([k * .013, k * .007, k * .011], [0, 1, 0], kind)
    assert.ok(Math.abs(r) <= roughness + Math.abs(patchRoughness) && Math.abs(relief) <= depth)
  }
})

test('saved files keep both sets of texture coordinates and the lost shine', async () => {
  const load = async name => (await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(readFileSync(new URL(`../examples/${name}.glb`, import.meta.url))).buffer, '')).scene
  const floor = sheet(await load('herringbone'))
  assert.equal(floor.material.specularIntensityMap.channel, 1)
  assert.equal(floor.material.roughnessMap.channel, 0)
  assert.ok(floor.geometry.attributes.color && floor.geometry.attributes.uv1)
  for (const name of ['marble', 'counter-top']) assert.equal(sheet(await load(name)).material.roughnessMap.channel, 1)
  near(box(await load('counter-front')).max.y, .92, 1e-5)
  near(box(await load('ceiling')).max.y, .28, 1e-5)
})

test('sizes that do not fit and unknown choices are refused', () => {
  for (const [make, options] of [[slab, { width: .1 }], [slab, { thickness: .2 }], [slab, { finish: 'cork' }], [slab, { tone: 'pink' }], [slab, { wear: 2 }], [slab, { gloss: NaN }], [slab, { seed: 1.5 }], [slab, { detail: 'phone' }],
    [counterFront, { height: .5 }], [counterFront, { panel: .1 }], [counterFront, { metal: 'gold' }], [counterFront, { fittings: 'lamps' }], [cofferedCeiling, { coffer: .2 }], [cofferedCeiling, { paint: 'pink' }], [cofferedCeiling, { height: 1 }]]) {
    assert.throws(() => make(options), RangeError)
  }
})

test('terrazzo chips keep their polish and colour together over mirrored repeats', () => {
  const { map, roughnessMap } = sheet(slab({ finish: 'stone', width: 3.36, depth: .5, wear: 0 }).root).material
  const { width, height, data } = roughnessMap.image
  assert.ok(map.generateMipmaps && roughnessMap.generateMipmaps)
  assert.equal(map.image.width, 1024)
  for (const half of [0, 1]) {
    const groups = [[], []]
    for (let y = 50; y < height - 50; y += 3) for (let x = half * width / 2; x < (half + 1) * width / 2; x += 3) {
      const u = ((x + .5) * 3.36 / width + .02) / 1.68
      const v = ((y + .5) * .5 / height + .02) / .54
      const i = Math.floor((1 - Math.abs(1 - u)) * map.image.width)
      const j = Math.floor(v * map.image.height)
      const red = map.image.data[4 * (j * map.image.width + i)]
      const delta = Math.abs(red - 139)
      if (delta < 5 || delta > 45) groups[Number(delta > 45)].push(data[4 * (y * width + x) + 1])
    }
    const [binder, chip] = groups.map(values => values.reduce((a, b) => a + b, 0) / values.length)
    assert.ok(binder > chip + 6, [binder, chip])
  }
})

test('walnut cross cuts use their own band and leave the polish coordinates alone', () => {
  const { geometry } = sheet(slab({ finish: 'varnish', width: 1.8, depth: .6, thickness: .06 }).root)
  const { normal, position, uv, uv1 } = geometry.attributes
  const ends = [], rest = []
  for (let i = 0; i < uv.count; i++) {
    const band = Math.abs(normal.getX(i)) > .1 ? ends : rest
    band.push(uv.getY(i))
    near(uv1.getX(i), position.getX(i) / 1.8 + .5)
    near(uv1.getY(i), position.getZ(i) / .6 + .5)
  }
  assert.ok(Math.min(...ends) > Math.max(...rest))
  near(Math.max(...ends), 1)
})

test('rubber marks stay on the lower lacquer near the given stool', () => {
  for (const plinth of [.08, .33]) {
    const front = wear => counterFront({ plinth, wear }, { stools: [.6], light: () => [1, 1, 1] })
      .root.getObjectByName('Joinery').geometry.attributes
    const start = front(0).position.count, { position, color } = front(1)
    assert.ok(position.count > start)
    for (let i = start; i < position.count; i++) {
      assert.ok(Math.abs(position.getX(i) - .6) < .28)
      assert.ok(position.getY(i) > 0 && position.getY(i) <= Math.min(.2, plinth - .012))
      assert.ok(color.getX(i) < .069) // linear red of the natural plinth
    }
  }
})

test('a finish is drawn once, and no model gets the pixels of another', () => {
  const first = material('walnut', { resolution: 128 }), kept = first.map.image.data.slice()
  first.map.image.data.fill(0)
  first.roughnessMap.image.data.fill(0)
  const next = material('walnut', { resolution: 128 })
  assert.deepEqual(next.map.image.data, kept)
  assert.ok(next.roughnessMap.image.data.some(v => v > 0 && v < 255))
})
