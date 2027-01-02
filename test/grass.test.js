import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Color, PerspectiveCamera } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { flowers, grass, grassField, grassLength, kinds, seasons } from '../src/grass.js'
import { flowerMix, flowerShape } from '../src/grass-flowers.js'
import { grassPicture, grassSettings, grassTile, levels, ownGrass } from '../src/grass-parts.js'
import { animations } from '../site/playback.js'

const box = o => new Box3().setFromObject(o, true), tris = mesh => mesh ? mesh.geometry.index.count/3 : 0
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)
const square = (half, x = 0, z = 0) => [[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]]

for (const type of Object.keys(kinds)) test(`${type} stands on the ground at its own height, in every level and season`, () => {
  for (const [detail, season] of [...Object.keys(levels).map(d => [d, 'summer']), ...Object.keys(seasons).map(s => ['light', s])]) {
    const made = grass({ type, season, detail, size: 1, flowers: 'none' }), what = `${type} ${season} ${detail}`, { min, max } = box(made.blades), { height } = made.settings
    near(min.y, 0, .001, what + ' foot')
    assert.ok(max.y > height*.75 && max.y < height*(kinds[type].mown ? 1.2 : type === 'pasture' ? 2 : 1.6), `${what} is ${max.y} for ${height}`)
    near(box(made.root).min.y, -.035, .01, what + ' soil')
    assert.ok(tris(made.blades) < { full: 30000, light: 6000, far: 900 }[detail], `${what}: ${tris(made.blades)} triangles`)
    for (const mesh of made.root.children) {
      const { position, normal, color } = mesh.geometry.attributes
      for (let i = 0; i < position.count; i++) {
        assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)), what)
        if (!(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 2e-3)) assert.fail(`${what} ${mesh.name} normal ${i}`)
        assert.ok(color.getX(i) >= 0 && color.getX(i) <= 1 && color.getY(i) <= 1 && color.getZ(i) <= 1, `${what} ${mesh.name} colour`)
      }
    }
  }
})

test('the same settings give the same grass, and another seed another', () => {
  const at = options => grass({ type: 'meadow', size: .6, detail: 'light', ...options }).blades.geometry.attributes.position.array
  assert.deepEqual(at(), at())
  assert.notDeepEqual(at({ seed: 2 }), at())
  const first = grassTile(grassSettings({ type: 'long' })), bows = first.lean.slice(0, 300).reduce((a, b) => a + b)/300, all = first.lean.reduce((a, b) => a + b)/first.count
  near(bows, all, all*.12, 'the first blades are a fair sample')
})

test('bitten grass is short and blunt, loses its flowers and grows back as it was', () => {
  const made = grass({ type: 'meadow', size: 1, bloom: 30 }), { position } = made.blades.geometry.attributes, whole = position.array.slice(), high = box(made.flowers).max.y
  const taken = made.length.cut(0, 0, 1, .05)
  assert.ok(taken > .85 && taken < 1, `took ${taken}`)
  made.refresh()
  const top = box(made.blades).max.y
  assert.ok(top < .07, `bitten to ${top}`)
  assert.ok(box(made.flowers).max.y < .12 && high > .4, 'no flower stands above bitten grass')
  // The ends of a cut blade are apart. The tip of a whole one is a point.
  let blunt = 0, count = 0
  for (let i = 0; i < position.count; i += 2) if (position.getY(i) > .012) { count++; if (Math.hypot(position.getX(i) - position.getX(i + 1), position.getZ(i) - position.getZ(i + 1)) > .0008) blunt++ }
  assert.ok(blunt > count*.95, `${blunt} of ${count} are blunt`)
  for (let n = 0; n < 300; n++) made.length.grow(1/256)
  made.refresh()
  assert.deepEqual(position.array, whole)
})

test('a length map is bytes that can be sent, and every cut and growth counts', () => {
  const map = grassLength({ x0: -5, z0: 10, x1: 5, z1: 16, cell: .25 })
  assert.equal(map.bytes.length, 40*24)
  map.mow([-4, 13], [4, 13], .5, .2)
  near(map.at(0, 13), .2, .01, 'mown')
  near(map.at(0, 14.5), 1, .001, 'beside')
  near(map.at(-4.9, 13), 1, .01, 'before the line')
  const other = grassLength({ x0: -5, z0: 10, x1: 5, z1: 16, cell: .25, bytes: map.bytes })
  assert.deepEqual(other.bytes, map.bytes)
  assert.equal(map.mow([-4, 13], [4, 13], .5, .3), 0, 'nothing longer is left')
  const version = map.version
  map.grow(.0001)
  assert.equal(map.version, version, 'less than a step')
  for (let n = 0; n < 400; n++) map.grow(.0001)
  near(map.at(0, 13), .24, .006, 'small growth adds up')
  // Bites that are smaller than a cell still come through.
  for (let n = 0; n < 8; n++) map.cut(3.1, 15.1, .09, .1)
  assert.ok(map.at(3.1, 15.1) < .45, `${map.at(3.1, 15.1)} after eight bites`)
  assert.throws(() => map.load(new Uint8Array(3)), RangeError)
  assert.throws(() => map.cut(NaN, 0, 1), RangeError)
  assert.throws(() => grassLength({ x0: 0, z0: 0, x1: 0, z1: 1 }), RangeError)
})

test('every flower is whole, has leaves, and its stem and head are apart', () => {
  for (const name of Object.keys(flowers)) for (const full of [true, false]) {
    const { offset, normal, on, head, index } = flowerShape(name, full), what = `${name} ${full}`
    assert.ok(index.length/3 < (full ? 1500 : 16), `${what}: ${index.length/3}`)
    assert.ok(Math.max(...index) < on.length && on.every(v => v >= 0 && v <= 1))
    assert.ok(offset.every(Number.isFinite), what)
    for (let i = 0; i < on.length; i++) near(Math.hypot(normal[3*i], normal[3*i + 1], normal[3*i + 2]), 1, 1e-5, what + ' normal')
    assert.ok(head.some(v => v) && head.some(v => !v), what)
  }
})

test('a clover head is a ball without tiers, and petals have the colours of their photographs', () => {
  for (const name of ['whiteClover', 'redClover']) {
    const { offset, on, head } = flowerShape(name, true), R = flowers[name].size, tips = []
    for (let i = 0; i < on.length; i++) if (head[i] && Math.hypot(offset[3*i], offset[3*i + 1] - R*.9, offset[3*i + 2]) > R*.9) tips.push(offset[3*i + 1])
    tips.sort((a, b) => a - b)
    const gap = Math.max(...tips.slice(1).map((y, i) => y - tips[i]))
    assert.ok(tips.length > 40 && gap < R*.2, `${name}: ${tips.length} tips with ${gap/R} of the radius between two heights`)
    assert.ok(tips.at(-1) > R*1.8 && tips[0] < R*.2, `${name} is round: ${tips[0]/R} to ${tips.at(-1)/R}`)
  }
  // What is on the head, as the eye sees it: blue as a share of red.
  const blue = name => {
    const { colour, head } = flowerShape(name, true), sum = [0, 0, 0]
    for (let i = 0; i < head.length; i++) if (head[i] && colour[3*i] > colour[3*i + 1]) for (let k = 0; k < 3; k++) sum[k] += colour[3*i + k]
    const c = new Color(...sum.map(v => v/head.length)).convertLinearToSRGB()
    return c.b/c.r
  }
  assert.ok(blue('buttercup') < .1 && blue('dandelion') < .2, `${blue('buttercup')} ${blue('dandelion')}`)
  assert.ok(blue('redClover') > .85 && blue('redClover') < .98, `${blue('redClover')}`)
})

test('flowers follow the month, the type and the number asked for', () => {
  const mix = options => flowerMix({ type: 'meadow', season: 'summer', flowers: 'mixed', ...options }), sum = o => Object.values(o).reduce((a, b) => a + b, 0)
  assert.ok('cowParsley' in mix({ season: 'spring' }) && !('cowParsley' in mix({})))
  assert.deepEqual(mix({ season: 'winter' }), {})
  near(sum(mix({ bloom: 20 })), 20, 1e-9, 'as many as asked')
  assert.ok(!('cowParsley' in mix({ type: 'lawn', month: 5 })))
  assert.deepEqual(mix({ flowers: { daisy: 4, buttercup: 0 } }), { daisy: 4 })
  assert.deepEqual(flowerMix({ type: 'lawn', season: 'summer' }), {})
  for (const bad of [{ flowers: 'rose' }, { flowers: { rose: 1 } }, { bloom: 90 }, { month: 13 }, { flowers: { daisy: 90 } }]) assert.throws(() => mix(bad), RangeError, JSON.stringify(bad))
})

test('the picture from above repeats and has the colour of the blades', () => {
  const settings = grassSettings({ type: 'lawn' }), { pixels, size, mean } = grassPicture(settings, grassTile(settings), 128)
  const step = (a, b) => [0, 1, 2].reduce((s, c) => s + Math.abs(pixels[4*a + c] - pixels[4*b + c]), 0)
  let seam = 0, inside = 0
  for (let y = 0; y < size; y++) { seam += step(y*size, y*size + size - 1); inside += step(y*size + 60, y*size + 61) }
  assert.ok(seam < inside*1.35, `${seam} across the seam and ${inside} inside`)
  assert.ok(mean[1] > mean[0] && mean[0] > mean[2] && mean[1] > .05 && mean[1] < .3, mean.join())
})

test('a field draws less the further away it is, and nothing outside its outline', () => {
  const field = grassField({ type: 'meadow', outline: square(60), ground: (x, z) => .05*x - .02*z }), camera = new PerspectiveCamera(50, 1.6, .05, 300)
  camera.position.set(0, 1.65, 0)
  camera.lookAt(0, 1.2, -5)
  field.update(camera)
  const blades = field.root.children.filter(o => o.name.startsWith('Blades')), each = blades.map(o => o.geometry.index.count/3)
  each.reduce((a, b) => { assert.ok(b < a, each.join()); return b })
  const { triangles, draws } = field.cost()
  assert.ok(triangles > 2e5 && triangles < 1.2e6 && draws <= 13, `${triangles} triangles in ${draws} draws`)
  // Corners take the host's height, and metres that are behind the viewer are left out.
  const { lie, corners } = blades[0].geometry.attributes
  for (let i = 0; i < blades[0].geometry.instanceCount; i++) near(corners.getX(i), .05*lie.getX(i) - .02*lie.getY(i), 1e-5, 'ground')
  const placed = () => blades.reduce((s, o) => s + o.geometry.instanceCount, 0), here = placed()
  assert.ok(here < 2800, `${here} square metres`)
  camera.position.set(200, 1.6, 0)
  field.update(camera)
  assert.equal(field.cost().triangles, 0)
  const light = grassField({ type: 'meadow', outline: square(60), detail: 'light' })
  camera.position.set(0, 1.65, 0)
  light.update(camera)
  assert.ok(light.cost().triangles < triangles*.55)
  for (const f of [field, light]) f.dispose()
})

test('a field under a cap keeps to it in one draw, and does not change when someone looks around', () => {
  const hills = (x, z) => 1.5*Math.sin(x*.3) + .1*z
  for (const [type, height, draws] of [['lawn', undefined, 1], ['pasture', .28, 1], ['meadow', undefined, 2]]) for (const [aspect, fov] of [[390/844, 65], [844/390, 50]]) for (const ground of [() => 0, hills]) {
    const field = grassField({ type, ...height && { height }, outline: square(25), ground, detail: 'light', triangles: 50000 }), camera = new PerspectiveCamera(fov, aspect, .1, 300), what = `${type} ${aspect.toFixed(1)}`
    let most = 0
    for (const y of [.4, 1.5, 3]) {
      const near = new Set()
      for (let n = 0; n < 24; n++) {
        const x = ground === hills ? n*.7 - 8 : 0
        camera.position.set(x, ground(x, 0) + y, 0)
        camera.lookAt(x + 3*Math.sin(n*.6), ground(x, 0) + y - [0, 1.5, 6][n % 3], 3*Math.cos(n*.6))
        field.update(camera)
        const cost = field.cost()
        assert.ok(cost.triangles <= 50000 && cost.draws <= draws, `${what}: ${cost.triangles} in ${cost.draws}`)
        most = Math.max(most, cost.triangles); near.add(field.uniforms.grassFar.value.x)
      }
      if (ground !== hills) assert.ok(Math.min(...near) > .97*Math.max(...near), `${what} at ${y} m thins when the camera turns`)
    }
    assert.ok(most > 35000, `${what} uses only ${most}`)
    // A small step changes the grass a little.
    if (ground !== hills) for (let y = .7, last; y < 4; y += .05) { camera.position.set(0, y, 0); camera.lookAt(0, y, -3); field.update(camera); const { x } = field.uniforms.grassFar.value; if (last) assert.ok(Math.abs(x/last - 1) < .12, `${what} jumps at ${y}`); last = x }
    field.dispose()
  }
  for (const triangles of [100, 3e6, NaN, 50000.5]) assert.throws(() => grassField({ outline: square(3), triangles }), RangeError)
})

test('under a cap the grass is grazed and laid in the same way', () => {
  const field = grassField({ type: 'pasture', outline: square(6), triangles: 20000, lay: 'return vec3(1., 0., 0.);' }), { geometry, material } = field.root.children[0]
  field.graze(1, 1, .5, .02)
  assert.ok(field.length.at(1, 1)*field.settings.top < .04)
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>\n#include <begin_vertex>', fragmentShader: '#include <normal_fragment_begin>' }
  material.onBeforeCompile(shader)
  assert.match(shader.vertexShader, /return vec3\(1\., 0\., 0\.\);/)
  assert.equal(shader.uniforms.grassMap, field.uniforms.grassMap)
  // Each pixel trio is a blade of the tile, and what is beyond the last one never shows.
  const tile = grassTile(grassSettings({ type: 'pasture' })), { data } = shader.uniforms.grassBlades.value.image
  assert.equal(data.filter((v, i) => i % 12 === 11 && v < 1).length, tile.count)
  assert.ok(geometry.index.count/3 === 64 && data.at(-1) === 9)
})

test('a field is grazed and mown in metres, and its map starts a new one', () => {
  const field = grassField({ type: 'long', outline: square(4, 10, 10) }), { top } = field.settings
  field.mow([7, 10], [13, 10], 1, .06)
  near(field.length.at(10, 10)*top, .06, .004, 'mown')
  for (let n = 0; n < 6; n++) field.graze(12, 12, .15, .02)
  assert.ok(field.length.at(12, 12)*top < .2)
  const copy = grassField({ type: 'long', outline: square(4, 10, 10), bytes: field.length.bytes })
  assert.deepEqual(copy.length.bytes, field.length.bytes)
  assert.ok(field.uniforms.grassMap.value.image.data[1] > 0)
  assert.throws(() => grassField({ outline: [[0, 0], [1, 1]] }), RangeError)
  assert.throws(() => grassField({ outline: square(2), detail: 'tiny' }), RangeError)
  assert.throws(() => field.graze(1, 1, .1, -1), RangeError)
})

test('wind and a host\'s own shader change are kept', () => {
  const field = grassField({ outline: square(3), push: 'return vec2(gust*height, 0.);', pars: 'uniform float gust;', uniforms: { gust: { value: .2 } } }), { material } = field.root.children[0]
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>\n#include <color_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>', fragmentShader: '#include <normal_fragment_begin>' }
  material.onBeforeCompile(shader)
  assert.equal(shader.uniforms.gust.value, .2)
  assert.match(shader.vertexShader, /return vec2\(gust\*height, 0\.\);/)
  assert.doesNotMatch(shader.vertexShader, /#include <(beginnormal|begin)_vertex>/)
})

test('the studio grazes and mows a piece, and puts it back', () => {
  const made = grass({ type: 'long', size: .6, detail: 'light' }), before = made.length.bytes.slice(), least = () => Math.min(...made.length.bytes)
  const moves = animations('grass', {}, { ...made, clips: [] })
  assert.deepEqual(moves.map(m => m.name), ['Graze and grow back', 'Mow and grow back'])
  for (const move of moves) {
    move.sample(5.9)
    assert.ok(least() < 60, move.name)
    move.sample(9.99)
    assert.ok(least() > 200, `${move.name} ${least()}`)
    move.reset()
    assert.deepEqual(made.length.bytes, before)
  }
})

test('settings out of range are refused', () => {
  assert.deepEqual(ownGrass('lawn', 'spring'), { flowers: 'none', height: .04, tufts: .1, dry: .03, month: 5 })
  for (const bad of [{ type: 'moss' }, { season: 'bud' }, { height: 2 }, { height: NaN }, { density: .1 }, { width: 3 }, { lean: -1 }, { tufts: 2 }, { dry: 2 }, { seed: 1.5 }, { size: 20 }, { bitten: 2 }, { detail: 'mini' }, { kind: 'lawn' }, { size: 3.1 }]) assert.throws(() => grass(bad), RangeError, JSON.stringify(bad))
})

test('no colour is brighter than a file may hold', () => {
  for (const name of Object.keys(flowers)) for (const detail of ['full', 'light']) for (const mesh of grass({ type: 'meadow', flowers: name, bloom: 40, size: 1, detail }).root.children) assert.ok(!mesh.geometry.attributes.color || mesh.geometry.attributes.color.array.every(c => c >= 0 && c <= 1), `${name} ${detail} ${mesh.name}`)
})

test('the saved pieces reload with their blades and flowers', async () => {
  for (const [name, parts] of [['lawn', 4], ['meadow', 4], ['spring', 4], ['long', 3], ['pasture', 3]]) {
    const b = readFileSync(new URL(`../examples/grass-${name}.glb`, import.meta.url)), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''), meshes = []
    scene.traverse(o => o.isMesh && meshes.push(o))
    assert.equal(meshes.length, parts, name)
    near(box(scene).min.y, -.035, .01, name)
  }
})

test('a field without an outline goes with the camera and leaves paths bare', () => {
  // Lawns with a path every ten metres, and a slope.
  const path = x => Math.abs(x - 10*Math.round(x/10)) < 1, asked = { n: 0 }, where = (x, z) => { asked.n++; return path(x) ? 0 : x > 200 ? .5 : 1 }, ground = (x, z) => .02*x
  for (const options of [{}, { detail: 'light', triangles: 40000 }, { type: 'meadow', detail: 'light', triangles: 60000 }]) {
    const field = grassField({ where, ground, ...options }), camera = new PerspectiveCamera(60, 1.5, .1, 300), { value: map } = field.uniforms.grassMap, [n, each] = [map.image.width, 1/.25]
    const grows = (x, z) => map.image.data[2*(((Math.floor(z*each) % n + n) % n)*n + (Math.floor(x*each) % n + n) % n) + 1] > 0
    const look = x => { camera.position.set(x, ground(x) + 1.6, 3); camera.lookAt(x + 4, ground(x), 3); field.update(camera) }
    look(0)
    const first = asked.n
    for (let x = 0; x < 260; x += 1.3) {
      asked.n = 0
      look(x)
      assert.ok(asked.n < first*.3, `${asked.n} questions at ${x}`)
      const { triangles } = field.cost()
      assert.ok(triangles > 1000 && triangles <= (options.triangles ?? Infinity), `${triangles} triangles at ${x}`)
      for (let d = -field.uniforms.grassFar.value.y; d < field.uniforms.grassFar.value.y; d += .25) assert.equal(grows(x + d + .01, 3.1), !path(Math.floor((x + d + .01)*4)/4 + .125), `${x} ${d}`)
    }
    const flowers = field.root.children.filter(o => o.visible && !o.name.startsWith('Blades'))
    for (const { geometry: g } of flowers) for (let i = 0; i < g.instanceCount; i++) assert.ok(!path(g.attributes.plant.getX(i)), 'a flower on a path')
    // The same place looks the same by whichever way the camera came there.
    look(-500)
    look(259.9)
    const again = grassField({ where, ground, ...options })
    again.update(camera)
    assert.deepEqual(again.cost(), field.cost())
    assert.ok([...Array(400)].every((_, i) => grows(250 + i*.05, 3.1) === !path(Math.floor((250 + i*.05)*4)/4 + .125)))
    again.dispose()
    field.dispose()
  }
})

test('a wide flower head under a cap is a handful of small ones', () => {
  const field = grassField({ type: 'meadow', outline: square(6), flowers: { cowParsley: 3 }, triangles: 200000 }), camera = new PerspectiveCamera(60, 1.5, .1, 300)
  camera.position.set(0, 1.6, 8)
  camera.lookAt(0, 0, 0)
  field.update(camera)
  const dots = field.root.children.find(o => o.name === 'FlowersFar').geometry, { habit, plant } = dots.attributes
  assert.ok(dots.instanceCount > 70 && dots.instanceCount % 7 === 0)
  for (let n = 0; n < dots.instanceCount; n++) {
    assert.ok(habit.getZ(n) < .028, 'a small flower')
    const first = n - n % 7
    assert.ok(Math.hypot(plant.getX(n) - plant.getX(first), plant.getY(n) - plant.getY(first)) < .07, 'in one head')
  }
  field.dispose()
})

test('a cap is used up by the grass that is there', () => {
  // Grass in strips between paths. As many blades are drawn as where all is grass, so each strip is fuller.
  const near = [() => 1, (x, z) => Math.floor(x) % 4 ? 0 : 1].map(where => {
    const field = grassField({ type: 'rough', where, triangles: 40000 }), camera = new PerspectiveCamera(60, 1.5, .1, 300)
    let most = 0
    for (let n = 0; n < 12; n++) { camera.position.set(0, 1.6, 0); camera.lookAt(Math.cos(n*.55), 1.3, Math.sin(n*.55)); field.update(camera); most = Math.max(most, field.cost().triangles) }
    assert.ok(most > 27000 && most <= 40000, `${most} triangles`)
    const { x } = field.uniforms.grassFar.value
    // On the way to other ground it changes little by little.
    for (let n = 1, last = x; n < 40; n++) { camera.position.x += .1; field.update(camera); const now = field.uniforms.grassFar.value.x; assert.ok(Math.abs(now/last - 1) < .05, `${last} to ${now}`); last = now }
    field.dispose()
    return x
  })
  assert.ok(near[1] > 1.6*near[0], near.join(' and '))
})

test('a field asks again where something was dug, and takes the colour of the ground beside it', () => {
  let hole = false
  const field = grassField({ where: (x, z) => hole && Math.hypot(x - 3, z) < .6 ? 0 : 1, tint: 0x609548 }), camera = new PerspectiveCamera(60, 1.5, .1, 300), { value: map } = field.uniforms.grassMap
  const bare = () => { let n = 0; for (let i = 1; i < map.image.data.length; i += 2) n += !map.image.data[i]; return n/16 }
  field.refresh()
  camera.position.set(0, 1.6, 0)
  camera.lookAt(5, 0, 0)
  field.update(camera)
  assert.equal(bare(), 0)
  hole = true
  field.refresh({ x0: 2, z0: -1, x1: 4, z1: 1 })
  field.update(camera)
  near(bare(), Math.PI*.36, .2, 'bare ground')
  const settings = grassSettings({}), { side } = grassPicture(settings, grassTile(settings), 64), { color } = field.root.children[0].material, wanted = new Color(0x609548)
  for (const [c, k] of ['r', 'g', 'b'].entries()) near(color[k]*side[c], wanted[k], .01, 'colour')
  assert.ok(!field.length && !field.graze, 'the host keeps the length')
  for (const bad of [{}, { where: 1 }, { where: () => 1, outline: square(5) }, { where: () => 1, cell: .3 }]) assert.throws(() => grassField(bad), RangeError)
  field.dispose()
})
