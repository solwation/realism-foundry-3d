import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { snacks } from '../src/snacks.js'

const FOODS = ['crisps', 'nuts', 'pretzels', 'heart', 'buns', 'crayfish'], HEAPED = ['crisps', 'nuts', 'buns', 'crayfish']
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const box = root => new Box3().setFromObject(root, true)
const triangles = root => root.children.reduce((n, m) => n + m.geometry.index.count / 3, 0)
// What is drawn, not what is stored.
const drawn = mesh => Math.min(mesh.geometry.index.count, mesh.geometry.drawRange.count)

test('every food stands on its base at a real size, with few draws', () => {
  const sizes = { crisps: [.12, .06], nuts: [.094, .037], pretzels: [.225, .238], heart: [.2, .279], buns: [.18, .067], crayfish: [.24, .107] }
  for (const food of FOODS) for (const detail of ['full', 'light']) for (const size of [1, .5]) {
    const { root } = snacks({ food, detail, size }), { min, max } = box(root)
    near(min.y, 0)
    near(max.x - min.x, sizes[food][0] * size, .006 * size)
    near(max.y, sizes[food][1] * size, .006 * size)
    assert.ok(root.children.length <= (food === 'crayfish' ? 3 : 2))
    const piece = snacks({ food, detail, size, serving: 'piece' }), one = box(piece.root)
    near(one.min.y, 0)
    near(one.min.x, -one.max.x)
    near(one.min.z, -one.max.z)
    near(piece.point[1], one.max.y)
    assert.equal(piece.root.children.length, 1)
  }
})

test('the light version keeps the parts, pieces and places within a phone budget', () => {
  // At most 1.2 times the triangles that the bar gave a phone. Nuts, buns and crisps have more, to be round (#458, #464).
  const budget = { crisps: 1000, nuts: 1400, pretzels: 1968, heart: 1440, buns: 1600, crayfish: 7358 }
  for (const food of FOODS) {
    const full = snacks({ food }), light = snacks({ food, detail: 'light' })
    assert.deepEqual(light.root.children.map(m => [m.name, m.material.name]), full.root.children.map(m => [m.name, m.material.name]))
    assert.equal(light.count, full.count)
    assert.ok(triangles(light.root) <= budget[food], food + ' has ' + triangles(light.root))
    for (const key of ['min', 'max']) assert.ok(box(light.food)[key].distanceTo(box(full.food)[key]) < .008, food)
    assert.ok(new Vector3(...light.point).distanceTo(new Vector3(...full.point)) < .004, food)
  }
})

test('a seeded crisp pile curls in both directions and keeps its seasoning when picked up', () => {
  const full = snacks(), other = snacks({ seed: 129 }), light = snacks({ detail: 'light' })
  assert.equal(full.count, 22)
  assert.equal(triangles(full.root), 25568)
  assert.equal(full.food.material.normalScale.x, .5)
  assert.notDeepEqual(full.food.geometry.attributes.position.array, other.food.geometry.attributes.position.array)
  assert.deepEqual(full.root.getObjectByName('Bowl').geometry.attributes.position.array,
    other.root.getObjectByName('Bowl').geometry.attributes.position.array)
  const { normalMap, roughnessMap } = full.food.material
  for (const map of [normalMap, roughnessMap]) {
    assert.equal(map.image.width, 128)
    assert.equal(map.image.height, 128)
  }
  assert.ok(roughnessMap.image.data.some((v, i) => i % 4 === 1 && v < 70))
  assert.ok(roughnessMap.image.data.some((v, i) => i % 4 === 1 && v > 130))
  assert.equal(light.food.material.normalMap, null)
  assert.equal(light.food.material.roughnessMap, null)
  const bends = new Set()
  const thick = []
  while (full.left) {
    const piece = full.take(), { position, color, tangent, uv } = piece.geometry.attributes
    assert.equal(piece.material, full.food.material)
    assert.equal(uv.count, position.count)
    assert.equal(tangent.count, position.count)
    assert.ok(tangent.array.every(Number.isFinite))
    assert.ok(color.array.some((v, i) => i % 3 === 2 && v > .75), 'salt')
    // The middle of its top and of its underside, after 13 rows of 36.
    thick.push(position.getY(0) - position.getY(469))
    // Compare the centre to the mean height of opposite sides of the rim.
    const edge = (position.getY(253) + position.getY(271)) / 2
    bends.add(Math.sign(edge - position.getY(0)))
  }
  assert.deepEqual(bends, new Set([1, -1]))
  assert.ok(Math.min(...thick) > .0008 && Math.max(...thick) < .0016, 'slices are ' + thick)
})

test('crayfish differ in colour, size and bend, and only full detail is wet and bumpy', () => {
  const dish = snacks({ food: 'crayfish' }), light = snacks({ food: 'crayfish', detail: 'light' }), { material } = dish.food, hues = [], longs = []
  assert.ok(material.isMeshPhysicalMaterial && material.clearcoat > .3 && material.normalMap && material.clearcoatRoughnessMap)
  assert.ok(!light.food.material.normalMap && !light.food.material.clearcoat)
  while (dish.left) {
    const { geometry } = dish.take(), { color, position, uv } = geometry.attributes
    assert.ok(uv.array.every(Number.isFinite))
    let red = 0, green = 0, pale = 0
    for (let i = 0; i < color.count; i++) { red += color.getX(i); green += color.getY(i); pale += color.getZ(i) > .15 }
    assert.ok(pale > .03 * color.count && pale < .5 * color.count, 'pale joints and undersides')
    hues.push((red + green) / color.count)
    // The carapace is the first body: as long as the crayfish is large.
    const ends = [0, 1 + 16 * 18].map(i => new Vector3().fromBufferAttribute(position, i))
    longs.push(ends[0].distanceTo(ends[1]))
  }
  assert.ok(Math.max(...hues) > 1.2 * Math.min(...hues), 'dark red to orange')
  assert.ok(Math.max(...longs) > 1.1 * Math.min(...longs), 'large and small')
})

test('crown dill lies on the crayfish and sinks with them', () => {
  for (const detail of ['full', 'light']) for (const size of [1, 1.5]) {
    const dish = snacks({ food: 'crayfish', detail, size }), dill = dish.root.getObjectByName('Dill'), { position } = dill.geometry.attributes, mean = () => position.array.reduce((sum, y, i) => sum + (i % 3 === 1 ? y : 0), 0) / position.count
    const heights = [mean()]
    assert.ok(box(dill).max.y < box(dish.food).max.y + .02 * size, 'the dill stands up')
    while (dish.left) {
      dish.take()
      heights.push(mean())
      assert.ok(box(dill).min.y > .003 * size, 'the dill falls through the bowl')
    }
    heights.reduce((a, b) => { assert.ok(b < a + 1e-6); return b })
    assert.ok(heights[0] > .035 * size && heights.at(-1) < .03 * size, heights.join(' '))
    dish.fill?.(0)
    const empty = snacks({ food: 'crayfish', detail, size, fill: 0 })
    assert.ok(Math.abs(box(empty.root.getObjectByName('Dill')).max.y - box(dill).max.y) < .012 * size)
  }
})

test('mixed nuts keep the proportions of photographed ones, in both details', () => {
  for (const detail of ['full', 'light']) {
    const { food, left } = snacks({ food: 'nuts', detail })
    assert.equal(left, 40)
    assert.ok(triangles(food) <= 11180)
    // Alone and unturned, the seed picks the kind. Sides in order, averaged over eight of each, as their sizes vary.
    const mean = kind => {
      const all = Array.from({ length: 8 }, (_, i) => box(snacks({ food: 'nuts', detail, serving: 'piece', seed: kind + 4 * i }).root).getSize(new Vector3()))
      return ['x', 'z'].map(k => all.reduce((sum, d) => sum + d[k], 0) / 8)
    }
    const [almond, , hazelnut, cashew] = [0, 1, 2, 3].map(mean), slack = detail === 'full' ? .1 : .16
    const close = (a, b, what) => assert.ok(Math.abs(a / b - 1) < slack, `${detail} ${what}: ${a} for ${b}`)
    close(almond[0] / almond[1], 1.91, 'almond')
    close(hazelnut[0] / hazelnut[1], 1.15, 'hazelnut')
    close(hazelnut[0] / almond[0], .62, 'hazelnut beside an almond')
    close(cashew[0] / almond[0], 1.15, 'cashew beside an almond')
  }
})

test('a bun is glossy where it browned and matt in its folds, and nuts have a skin in full detail alone', () => {
  const { material, geometry: { attributes: { color, uv1 } } } = snacks({ food: 'buns' }).food
  assert.equal(material.roughnessMap.channel, 1)
  const gloss = [], matt = []
  for (let i = 0; i < color.count; i++) {
    const [r, g] = [color.getX(i), color.getY(i)]
    // Raisins are darker than any crust.
    if (r < .1) continue
    if (g / r < .25) gloss.push(uv1.getX(i))
    else if (g / r > .55) matt.push(uv1.getX(i))
  }
  const mean = list => list.reduce((a, b) => a + b) / list.length
  assert.ok(gloss.length > 500 && matt.length > 500, `${gloss.length} ${matt.length}`)
  assert.ok(mean(gloss) < .3 && mean(matt) > .6, `${mean(gloss)} ${mean(matt)}`)
  for (const food of ['nuts', 'buns']) {
    const full = snacks({ food }).food, light = snacks({ food, detail: 'light' }).food
    for (const map of ['normalMap', 'roughnessMap']) { assert.equal(full.material[map].image.width, map === 'roughnessMap' && food === 'buns' ? 16 : 128); assert.equal(light.material[map], null) }
    assert.ok(full.geometry.attributes.tangent.array.every(Number.isFinite))
    assert.deepEqual(Object.keys(light.geometry.attributes).sort(), ['color', 'normal', 'position'])
  }
})

test('a pretzel shines on its crust and is matt in its cut, with salt of every size', () => {
  const { food, root } = snacks({ food: 'pretzels' }), { material, geometry: { attributes: { color, uv1 } } } = food
  assert.equal(material.roughnessMap.channel, 1)
  const rough = i => material.roughnessMap.image.data[4 * Math.round(uv1.getX(i) * 15) + 1]
  let crust = [], crumb = []
  for (let i = 0; i < color.count; i++) {
    const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)]
    if (b > .7) continue
    if (b > .18 && g > .45) crumb.push(rough(i))
    else if (r < .25) crust.push(rough(i))
  }
  const mean = list => list.reduce((a, b) => a + b) / list.length
  assert.ok(crumb.length > 100 && crust.length > 100 && mean(crumb) > mean(crust) + 60, mean(crumb) + ' ' + mean(crust))
  const { map, roughnessMap } = root.getObjectByName('Stand').material
  assert.ok(map && roughnessMap)
  const light = snacks({ food: 'pretzels', detail: 'light' }).root
  for (const { material } of light.children) assert.ok(!material.map && !material.normalMap && !material.roughnessMap)
})

test('surfaces hold their normals, face outward and repeat exactly', () => {
  for (const food of FOODS) for (const detail of ['full', 'light']) {
    const { root } = snacks({ food, detail }), again = snacks({ food, detail }).root
    for (const { name, geometry } of root.children) {
      const { index, attributes: { position, normal, color } } = geometry, other = again.getObjectByName(name).geometry
      for (const key of ['position', 'normal', 'color']) assert.deepEqual(geometry.attributes[key].array, other.attributes[key].array)
      const [a, b, c, n, m] = Array.from({ length: 5 }, () => new Vector3())
      for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1, 1e-4)
      assert.ok(color.array.every(x => x >= 0 && x <= 1.2))
      let inside = 0
      for (let i = 0; i < index.count; i += 3) {
        const [p, q, r] = [0, 1, 2].map(k => index.getX(i + k))
        a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q).sub(a); c.fromBufferAttribute(position, r).sub(a)
        n.fromBufferAttribute(normal, p).add(m.fromBufferAttribute(normal, q)).add(m.fromBufferAttribute(normal, r)).normalize()
        if (b.cross(c).normalize().dot(n) < -.2) inside++
      }
      // Thin edges, folds inside a curl and tight corners of light icing may turn. A whole surface may not.
      assert.ok(inside <= Math.max(4, index.count / 3 * (detail === 'full' ? .02 : .06)), `${food} ${name} ${detail}: ${inside} inside out`)
    }
  }
})

test('fill serves fewer pieces and lowers the pile from its top', () => {
  for (const food of HEAPED) {
    const all = snacks({ food, detail: 'light' }), some = snacks({ food, detail: 'light', fill: .3 }), none = snacks({ food, detail: 'light', fill: 0 })
    assert.equal(some.left, Math.round(.3 * all.count))
    assert.ok(box(some.food).max.y < box(all.food).max.y)
    // The pieces that are left lie where they lay.
    assert.deepEqual(some.food.geometry.attributes.position.array, all.food.geometry.attributes.position.array.slice(0, some.food.geometry.attributes.position.array.length))
    assert.equal(none.food, null)
    assert.equal(none.point, null)
    all.fill(.3)
    assert.equal(all.left, some.left)
    assert.equal(drawn(all.food), some.food.geometry.index.count)
    assert.deepEqual(all.point, some.point)
    all.fill(0)
    assert.equal(all.food.visible, false)
    all.fill(1)
    assert.equal(all.left, all.count)
    for (const bad of [.31, 1, -.1, NaN]) if (bad !== .31 || Math.round(.31 * some.count) > some.left) assert.throws(() => some.fill(bad), RangeError)
  }
})

test('take gives back the top piece where it lay until the dish is empty', () => {
  for (const food of FOODS) for (const size of [1, 1.5]) {
    const dish = snacks({ food, size, detail: 'light' }), whole = box(dish.food), { count, point } = dish
    const piece = dish.take(), own = box(piece)
    assert.equal(dish.left, count - 1)
    assert.ok(own.min.distanceTo(own.min.clone().max(whole.min)) < 1e-6 && own.max.distanceTo(own.max.clone().min(whole.max)) < 1e-6, food + ' left its place')
    near(own.max.y, point[1], 1e-5)
    assert.equal(piece.material, dish.food.material)
    assert.equal(piece.geometry.index.count, dish.food.geometry.index.count - (dish.left ? drawn(dish.food) : 0))
    while (dish.left) dish.take()
    assert.equal(dish.take(), null)
    assert.equal(dish.food.visible, false)
  }
})

test('pieces lie in the bowl and on each other, not in each other', () => {
  for (const food of HEAPED) for (const seed of [1, 571, 40000]) {
    const dish = snacks({ food, seed, detail: 'light' })
    const boxes = []
    while (dish.left) boxes.unshift(box(dish.take()))
    for (const b of boxes) assert.ok(b.min.y > .003, food + ' falls through the bowl at ' + b.min.y)
    // The first ones lie at the bottom and later ones higher.
    const mean = list => list.reduce((s, b) => s + b.min.y, 0) / list.length, half = boxes.length >> 1
    assert.ok(mean(boxes.slice(half)) > mean(boxes.slice(0, half)))
  }
})

test('a pretzel hangs on its peg and clear of the post', () => {
  for (const detail of ['full', 'light']) {
    const { root } = snacks({ food: 'pretzels', detail }), food = root.getObjectByName('Pretzels').geometry.attributes.position
    // The peg goes out from the crossbar at this height and leans up a little.
    let gap = 1
    for (let i = 0; i < food.count; i++) gap = Math.min(gap, Math.hypot(food.getX(i) - .0555, food.getY(i) - .19 - food.getZ(i) * Math.tan(.12)) - .0028)
    assert.ok(gap > -.0008 && gap < .003, detail + ' leaves ' + gap)
    let back = 1
    for (let i = 0; i < food.count; i++) back = Math.min(back, food.getZ(i))
    assert.ok(back > .0118, 'a pretzel cuts into the post')
  }
})

test('the heart carries any word that can be piped', () => {
  const plain = triangles(snacks({ food: 'heart', word: '' }).root)
  for (const word of ['Prost', 'Skål vän!', 'ÅÄÖ åäö éü', 'abcdefghijkl', 'mnopqrstuvwx', 'yz 1.5 & 20%']) for (const detail of ['full', 'light']) {
    const { root } = snacks({ food: 'heart', word, detail }), { min, max } = box(root.getObjectByName('Heart'))
    if (detail === 'full') assert.ok(triangles(root) > plain, word)
    near(max.x - min.x, .2, .001)
  }
  assert.equal(triangles(snacks({ food: 'heart', word: '你好' }).root), plain)
})

test('snacks refuse invalid and unknown options', () => {
  for (const bad of [{ food: 'cake' }, { serving: 'tray' }, { size: .4 }, { size: 2.1 }, { size: '1' }, { fill: -.1 }, { fill: 1.1 }, { fill: NaN }, { seed: 1.5 }, { seed: -1 }, { finish: 'foil' }, { word: 'thirteen char' }, { word: 5 }, { ribbon: 'pink' }, { detail: 'low' }, { sound: true }]) {
    assert.throws(() => snacks({ detail: 'light', ...bad }), RangeError, JSON.stringify(bad))
  }
})

test('saved snacks reload with their parts, colours and top piece', async () => {
  for (const [file, parts] of [['crisps', ['Bowl', 'Crisps']], ['pretzels', ['Stand', 'Pretzels']], ['crayfish', ['Bowl', 'Dill', 'Crayfish']]]) {
    const bytes = readFileSync(new URL(`../examples/${file}.glb`, import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, ''), root = scene.getObjectByName('Snacks')
    assert.deepEqual(root.children.map(m => m.name), parts)
    for (const m of root.children) assert.ok(m.geometry.attributes.color && m.material.vertexColors)
    near(box(scene).min.y, 0)
    near(root.userData.point[1], box(root.getObjectByName(parts.at(-1))).max.y, .04)
  }
})
