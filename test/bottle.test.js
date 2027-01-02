import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Color, Mesh, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { pixelRows } from '../ci/pixels.js'
import { bottle, bottleClosures, bottleHeight, bottleRadius } from '../src/bottle.js'
import catalog from '../catalog.json' with { type: 'json' }

const bounds = part => new Box3().setFromObject(part, true)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const place = part => part.getWorldPosition(new Vector3())
const options = catalog.recipes.bottle.parameters

function blankLabel(root) {
  const part = root.getObjectByName('Label')
  assert.equal(part.material.map, null)
  const { position, uv } = part.geometry.attributes
  const bottom = bounds(part).min.y, top = bounds(part).max.y
  let front = 0, left = 0, right = 0
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    assert.ok(u >= 0 && u <= 1)
    near(position.getY(i) * root.scale.y, bottom + v * (top - bottom))
    if (u === .5) {
      near(position.getX(i), 0)
      assert.ok(position.getZ(i) > 0)
      front++
    }
    if (!u) left++
    if (u === 1) right++
    if (u > 0 && u < 1 && u !== .5) assert.equal(position.getX(i) > 0, u > .5)
  }
  assert.ok(front >= 2 && left === front && right === front)
}

for (const shape of options.shape.enum) test(shape + ' fits its base and has outward-facing blank paper at both detail levels', () => {
  const counts = []
  for (const detail of ['high', 'low']) {
    const { root } = bottle({ shape, detail })
    const { min, max } = bounds(root)
    near(min.y, 0)
    near(max.y, bottleHeight(shape))
    near(min.x, -max.x)
    blankLabel(root)
    let triangles = 0
    root.traverse(part => {
      if (!part.isMesh) return
      const { position, normal } = part.geometry.attributes
      triangles += (part.geometry.index?.count ?? position.count) / 3
      assert.ok(position.array.every(Number.isFinite))
      assert.ok(part.material.isMeshStandardMaterial)
      const n = new Vector3()
      for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1)
    })
    counts.push(triangles)
    const custom = bottle({ shape, detail, height: .165 }).root
    near(bounds(custom).max.y, .165)
    blankLabel(custom)
  }
  assert.ok(counts[1] < counts[0] / 2)
  assert.equal(bottle({ shape, level: 0 }).root.getObjectByName('Liquid'), undefined)
  let last = 0
  for (const level of [.001, .5, 1]) {
    const { root } = bottle({ shape, level })
    const liquid = bounds(root.getObjectByName('Liquid')), outer = bounds(root)
    assert.ok(liquid.min.y > 0 && liquid.max.y > last && liquid.max.y < outer.max.y)
    assert.ok(liquid.min.x > outer.min.x && liquid.max.x < outer.max.x)
    last = liquid.max.y
  }
})

test('the crown pivots on its centre and the stopper lifts as one piece', () => {
  const beer = bottle({ height: null }).root
  near(bounds(beer).max.y, .236)
  near(place(beer.getObjectByName('Cap')).y, .232)
  near(bounds(beer.getObjectByName('Glass')).max.y, .233)
  const stopper = bottle({ shape: 'malt' }).root.getObjectByName('Stopper')
  near(place(stopper).y, .264)
  stopper.position.y += .035
  stopper.updateMatrixWorld()
  assert.ok(bounds(stopper.getObjectByName('Cork')).min.y > .264)
  assert.ok(bounds(stopper.getObjectByName('Cap')).min.y > .299)
  for (const shape of ['champagne', 'bordeaux']) {
    const { root } = bottle({ shape })
    const cork = root.getObjectByName('Cork'), foil = root.getObjectByName('Foil')
    near(place(cork).y, bounds(root.getObjectByName('Glass')).max.y)
    near(place(foil).y, place(cork).y)
    near(bounds(foil).min.y, bounds(root.getObjectByName('Sleeve')).max.y)
  }
})

test('the tab lifts around its rivet as the score swings down', () => {
  const { root } = bottle({ shape: 'can' })
  near(bounds(root).max.y, .116)
  const tab = root.getObjectByName('Tab'), score = root.getObjectByName('Score')
  near(place(tab).z, .003)
  near(place(tab).z, place(root.getObjectByName('Rivet')).z)
  tab.rotation.x = 1.15
  score.rotation.x = -1.3
  root.updateMatrixWorld()
  assert.ok(bounds(root.getObjectByName('Ring')).max.y > .126)
  assert.ok(bounds(root.getObjectByName('Nose')).min.y < .113)
  assert.ok(bounds(score).min.y < .105)
})

test('GLB preserves the crown, liquid and label UVs', async () => {
  const bytes = readFileSync(new URL('../examples/bottle.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  near(bounds(scene).max.y, options.height.naturalDefault)
  near(bounds(scene.getObjectByName('Liquid')).max.y, .18)
  near(place(scene.getObjectByName('Cap')).y, .232)
  blankLabel(scene)
})

test('a blank label carries paper relief and a cut edge without occupying the print map', async () => {
  const bytes = readFileSync(new URL('../examples/bottle.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const root of [scene, bottle().root]) {
    const { material, geometry } = root.getObjectByName('Label')
    assert.ok(material.normalMap && !material.map)
    const { position, tangent, uv } = geometry.attributes
    assert.ok(tangent.array.every(Number.isFinite))
    const rows = new Map()
    for (let i = 0; i < uv.count; i++) if (uv.getX(i) === .5) rows.set(uv.getY(i), position.getZ(i))
    const radii = [...rows.values()]
    assert.ok(radii[1] > radii[0] && radii.at(-2) > radii.at(-1))
  }
})

test('no wall or drink triangles cross the middle of an opaque full wrap', () => {
  for (const shape of ['beer', 'dash', 'can']) for (const detail of ['low', 'high']) {
    const { root, points } = bottle({ shape, detail })
    const { low, high } = points.label, middle = (low + high) / 2
    for (const name of shape === 'can' ? ['Can', 'Liquid'] : ['Glass', 'Liquid']) {
      const { index, attributes: { position } } = root.getObjectByName(name).geometry
      for (let i = 0; i < index.count; i += 3) {
        const y = [0, 1, 2].map(k => position.getY(index.getX(i + k)))
        assert.ok(Math.max(...y) < middle || Math.min(...y) > middle, [name, shape, detail].join(' '))
      }
    }
  }
})

test('a meniscus behind a label has depth clearance at grazing angles', () => {
  for (const shape of ['beer', 'malt']) for (const detail of ['low', 'high']) {
    const { root, points } = bottle({ shape, detail, level: .48 })
    assert.ok(points.label.low < points.fill && points.fill < points.label.high)
    const { material } = root.getObjectByName('Liquid')
    assert.ok(material.polygonOffset && material.polygonOffsetFactor > 0 && material.polygonOffsetUnits > 0)
  }
})

test('the clear shelf wall passes the background and tinted walls keep their colour', () => {
  for (const glass of ['amber', 'green', 'clear']) {
    const wall = bottle({ detail: 'shelf', glass, level: 0 }).root.getObjectByName('Glass')
    const { color } = wall.geometry.attributes
    if (glass === 'clear') assert.ok(color.getW(0) < .15)
    else {
      const bound = glass === 'amber' ? color.getX(0) : color.getY(0)
      assert.ok(bound > .1 && bound > 3 * color.getZ(0) && color.getW(0) < .9)
    }
  }
})

test('the rolled rim sits above a recessed deck and the sleeve meets both ends', () => {
  for (const detail of ['high', 'low', 'shelf']) {
    const { root, points } = bottle({ shape: 'can', detail })
    const { position } = root.getObjectByName('Can').geometry.attributes
    const radius = y => {
      const radii = []
      for (let i = 0; i < position.count; i++) if (Math.abs(position.getY(i) - y) < 1e-6) radii.push(Math.hypot(position.getX(i), position.getZ(i)))
      return Math.max(...radii)
    }
    const label = root.getObjectByName('Label')
    assert.equal(label.material.name, 'Blank paper')
    for (const y of [points.label.low, points.label.high]) near(radius(y), bounds(label).max.x)
    assert.ok(radius(0) > .023 && radius(0) < .027)
    if (detail !== 'shelf') {
      assert.ok(radius(points.top - .0045) < radius(points.top))
      near(place(root.getObjectByName('Lid')).y, points.top - .003)
    }
  }
})

test('invalid sizes, options and colours are refused', () => {
  for (const bad of [{ shape: 'constructor' }, { glass: 'greenish' }, { liquid: 42 }, { height: .08 },
    { level: 1.1 }, { level: NaN }, { detail: 'other' }, { sides: 10 }, { closure: 'lid' }, { closure: 'dasher' }, { closure: 'constructor' }, { closure: null }, { print: true }]) assert.throws(() => bottle(bad), RangeError)
})

const meshes = root => {
  const all = []
  root.updateMatrixWorld(true)
  root.traverse(part => { if (part.isMesh) all.push(part) })
  return all
}
const triangles = part => (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3

test('the 24-side bottles and can stay within their old triangle counts', () => {
  for (const [shape, budget] of [['beer', 2232], ['malt', 1916], ['can', 1762]]) {
    const { root } = bottle({ shape, detail: 'low', ...shape === 'malt' && { level: .6, closure: 'screw' } })
    assert.ok(meshes(root).reduce((n, m) => n + triangles(m), 0) <= budget)
  }
})
const close3 = (a, b, off = .001) => assert.ok(Math.abs(a - b) < off, a + ' vs ' + b)
// The first part seen from outside, straight at the axis.
function seen(root, height, angle) {
  const way = new Vector3(Math.sin(angle), 0, Math.cos(angle))
  const [hit] = new Raycaster(way.clone().multiplyScalar(.2).setY(height), way.clone().negate()).intersectObjects(meshes(root))
  return hit
}

for (const shape of options.shape.enum) test(shape + ' on a shelf has the outline, paper and level of the close-up model', () => {
  const model = bottle({ shape, level: .6 }), close = model.root
  const low = meshes(bottle({ shape, detail: 'low' }).root).reduce((sum, part) => sum + triangles(part), 0)
  for (const sides of [8, 12]) for (const height of [null, .165]) {
    const { root, points } = bottle({ shape, level: .6, detail: 'shelf', sides, height }), all = meshes(root)
    const { min, max } = bounds(root)
    near(min.y, 0)
    near(max.y, height ?? bottleHeight(shape))
    near(points.top, max.y)
    near(min.x, -max.x)
    blankLabel(root)
    for (const part of all) {
      // Any two parts with one material merge as they are.
      assert.deepEqual(Object.keys(part.geometry.attributes), ['position', 'normal', 'uv', 'color'])
      assert.ok(part.geometry.index && part.material.vertexColors)
      const { position, normal } = part.geometry.attributes, n = new Vector3()
      assert.ok(position.array.every(Number.isFinite))
      for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1)
    }
    assert.ok(all.reduce((sum, part) => sum + triangles(part), 0) * (sides === 8 ? 6 : 4) < low)
    const paper = bounds(root.getObjectByName('Label'))
    near(paper.min.y, points.label.low)
    near(paper.max.y, points.label.high)
    // The paper lies on the glass everywhere, also between two corners.
    const { low: foot, high: head, sweep } = points.label
    for (const y of [.02, .5, .98]) for (let k = -11; k <= 11; k++) {
      assert.equal(seen(root, foot + (head - foot) * y, sweep / 2 * k / 11.3 + 1e-5).object.name, 'Label')
    }
    if (height) continue
    assert.deepEqual(points, model.points)
    const body = shape === 'can' ? 'Can' : 'Glass'
    const a = bounds(close.getObjectByName(shape === 'can' ? 'Label' : body)), b = bounds(root.getObjectByName(shape === 'can' ? 'Label' : body))
    for (const axis of ['x', 'z']) close3(b.max[axis], a.max[axis])
    close3(bounds(close).max.x, max.x)
    // The same outline from the foot to the top, seen from the front.
    for (let y = .004; y < bottleHeight(shape) - .001; y += .003) close3(seen(root, y, 0)?.point.z ?? 0, seen(close, y, 0)?.point.z ?? 0, .0022)
  }
})

test('the shelf drink ends where the close-up drink does', () => {
  for (const shape of options.shape.enum) for (const level of [.001, .3, 1]) {
    const { root, points } = bottle({ shape, level })
    near(bounds(root.getObjectByName('Liquid')).max.y, points.fill)
    if (shape === 'can') continue
    const glass = bottle({ shape, level, detail: 'shelf' }).root.getObjectByName('Glass').geometry.attributes
    // Two rings meet at the surface, one in each colour.
    const above = new Set(), below = new Set()
    for (let i = 0; i < glass.position.count; i++) {
      const y = glass.position.getY(i), colour = glass.color.getX(i)
      // Skip the surface and the middle of the punt and the lip.
      if (Math.abs(y - points.fill) < 1e-7 || Math.hypot(glass.position.getX(i), glass.position.getZ(i)) < 1e-9) continue
      ;(y > points.fill ? above : below).add(colour)
    }
    assert.ok(above.size <= 1 && below.size === 1 && !above.has([...below][0]))
  }
  assert.equal(bottle({ level: 0 }).points.fill, null)
  assert.ok(bottle({ level: 0, detail: 'shelf' }).root.getObjectByName('Glass'))
})

test('each closure sits on every bottle it fits and is refused by the others', () => {
  const kinds = options.closure.enum
  for (const [shape, fitting] of Object.entries({ beer: kinds, can: ['standard'], dash: ['standard', 'screw'], malt: ['standard', 'screw', 'stopper', 'cork', 'foil'],
    champagne: ['standard', 'crown', 'stopper', 'cork', 'wired'] })) assert.deepEqual(bottleClosures(shape).toSorted(), fitting.toSorted())
  for (const shape of options.shape.enum) for (const closure of kinds) {
    if (!bottleClosures(shape).includes(closure)) {
      assert.throws(() => bottle({ shape, closure }), { name: 'RangeError', message: /does not fit shape/ })
      assert.throws(() => bottleHeight(shape, closure), RangeError)
      continue
    }
    if (shape === 'can') continue
    const standard = bottle({ shape }).root.getObjectByName('Glass').geometry.attributes.position.array
    for (const [detail, sides] of [['high', 12], ['low', 12], ['shelf', 8], ['shelf', 12]]) {
      const { root, points } = bottle({ shape, closure, detail, sides })
      near(bounds(root).min.y, 0)
      near(bounds(root).max.y, bottleHeight(shape, closure))
      near(points.lip, bottle({ shape }).points.lip)
      // One bottle, whatever closes it.
      if (detail === 'high') assert.deepEqual(root.getObjectByName('Glass').geometry.attributes.position.array, standard)
      const outer = { crown: ['Cap', .0045], screw: ['Cap', .0165], foil: ['Foil', .013], wired: ['Foil', .013] }[closure]
      if (outer) for (let depth = .0003; depth < outer[1]; depth += .0007) for (let a = .01; a < 6.3; a += detail === 'shelf' ? .13 : 1.1) {
        assert.equal(seen(root, points.lip - depth, a).object.name, outer[0], `${shape} ${closure} ${detail} at ${depth}`)
      }
      if (closure === 'cork' || closure === 'stopper') {
        const cork = bounds(root.getObjectByName('Cork'))
        assert.ok(cork.min.y < points.lip + 1e-7 && cork.max.y > points.lip + .0029 && cork.max.x < .0103)
      }
      if (closure === 'cork') assert.equal(!!root.getObjectByName('Sleeve'), ['bordeaux', 'burgundy', 'flute', 'champagne'].includes(shape))
    }
  }
})

test('a shelf of 100 mixed packages needs four draws and a fraction of low detail', () => {
  const mixed = options.shape.enum.filter(shape => shape !== 'dash').flatMap(shape =>
    bottleClosures(shape).map((closure, i) => ({ shape, closure, level: 1 - i * .15, ...shape === 'can' && { height: .165 } })))
  function stand(detail, sides = 12) {
    return Array.from({ length: 100 }, (_, i) => {
      const { root } = bottle({ ...mixed[i % mixed.length], detail, sides })
      root.position.set(.1 * (i % 20), .35 * Math.floor(i / 20), 0)
      root.rotation.y = .1 * Math.sin(i)
      return { root, parts: meshes(root) }
    })
  }
  const total = all => all.reduce((sum, { parts }) => sum + parts.reduce((n, part) => n + triangles(part), 0), 0)
  const low = stand('low')
  for (const [sides, most] of [[8, 28000], [12, 42000]]) {
    const shelf = stand('shelf', sides), batches = new Map()
    for (const { material, geometry, matrixWorld } of shelf.flatMap(item => item.parts)) {
      batches.set(material.name, [...batches.get(material.name) ?? [], geometry.clone().applyMatrix4(matrixWorld)])
    }
    assert.equal(batches.size, 4)
    const merged = [...batches.values()].map(list => new Mesh(mergeGeometries(list)))
    assert.ok(merged.every(part => part.geometry))
    assert.equal(merged.reduce((sum, part) => sum + triangles(part), 0), total(shelf))
    assert.ok(total(shelf) < most && total(shelf) * 5 < total(low), total(shelf) + ' of ' + total(low))
    // Every package and its paper stand where the low ones do.
    for (const [i, { root }] of shelf.entries()) for (const name of [null, 'Label']) {
      const [a, b] = [root, low[i].root].map(item => bounds(name ? item.getObjectByName(name) : item))
      for (const axis of ['x', 'y', 'z']) for (const end of ['min', 'max']) {
        // Low detail rounds the width of the paper to its 24 sides.
        const room = axis === 'y' ? 1e-6 : name === 'Label' ? .008 : .0045
        assert.ok(Math.abs(a[end][axis] - b[end][axis]) < room, `${mixed[i % mixed.length].shape} ${name} ${end} ${axis}: ${a[end][axis] - b[end][axis]}`)
      }
    }
  }
  assert.ok(low.flatMap(item => item.parts).length > 400)
})

test('the shelf can keeps its ends and tab at any height', () => {
  for (const top of [.116, .165]) {
    const { root } = bottle({ shape: 'can', height: top, detail: 'shelf' })
    near(place(root.getObjectByName('Tab')).z, .003)
    near(top - place(root.getObjectByName('Tab')).y, .0017)
    const paper = bounds(root.getObjectByName('Label'))
    near(paper.max.x, .03325)
    near(top - paper.max.y, .014)
  }
})

test('clear shelf glass retains a far wall and two translucent regions in glTF', async () => {
  const saved = catalog.saved.find(e => e.kind === 'bottle' && e.options.detail === 'shelf')
  const bytes = readFileSync(new URL('../' + saved.path, import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const root of [scene, bottle(saved.options).root]) {
    const { geometry, material } = root.getObjectByName('Glass')
    assert.ok(material.transparent)
    const faces = geometry.index.array
    assert.deepEqual(faces.slice(0, faces.length / 2), faces.slice(faces.length / 2).reverse())
    const { color } = geometry.attributes
    const alpha = new Set(Array.from({ length: color.count }, (_, i) => color.getW(i)))
    assert.equal(alpha.size, 2)
    assert.ok(Math.min(...alpha) < .4 && Math.max(...alpha) < .9)
  }
})

test('radius changes the body independently of the bore, closure, wall and paper', () => {
  function paperWidth(root) {
    const { position, uv } = root.getObjectByName('Label').geometry.attributes
    let width = 0
    for (let i = 1; i < uv.count && uv.getY(i) === 0; i++) {
      width += Math.hypot(position.getX(i) - position.getX(i - 1), position.getZ(i) - position.getZ(i - 1))
    }
    return width
  }
  for (const shape of ['malt', 'triangular', 'square']) for (const detail of ['high', 'low', 'shelf']) {
    const original = bottle({ shape, detail }).root
    original.updateMatrixWorld(true)
    const { min, max } = bottleRadius(shape)
    for (const radius of [min, max]) {
      const { root, points } = bottle({ shape, radius, detail, optics: 'alpha' })
      root.updateMatrixWorld(true)
      const glass = root.getObjectByName('Glass')
      close3(bounds(glass).max.x, radius, .00001)
      assert.ok(glass.material.transparent && !glass.material.transmission)
      for (const part of ['Cap', 'Cork']) assert.deepEqual(bounds(root.getObjectByName(part)), bounds(original.getObjectByName(part)))
      close3(paperWidth(root), paperWidth(original), detail === 'shelf' ? .003 : .001)
      if (detail !== 'shelf') close3(bounds(glass).max.x - bounds(root.getObjectByName('Liquid')).max.x, .0029, .00001)
      for (let k = -10; k <= 10; k++) {
        assert.equal(seen(root, .09, points.label.sweep * k / 20.1).object.name, 'Label')
      }
    }
  }
  for (const bad of [{ radius: .05 }, { shape: 'can', radius: .04 }, { radius: NaN }, { radius: '.033' }, { optics: 'blur' }]) {
    assert.throws(() => bottle(bad), RangeError)
  }
})

// Eleven whiskies in glasses, lit by day or by lamps, in Open Images: 23 to 42 degrees of hue, 30 in the middle (issue 467).
const hueOf = ([r, g, b]) => { const [x, y, z] = new Color(r, g, b).convertLinearToSRGB().toArray(); return 60 * (y - z) / (x - z) }
test('whisky and lager are golden to amber at the foot and deep in the drink, and brown glass makes them dark', () => {
  const look = (options, part = 'Liquid') => {
    const { material, geometry } = bottle(options).root.getObjectByName(part), { color } = geometry.attributes, tone = []
    for (let i = 0; i < color.count; i++) tone.push([0, 1, 2].map(k => color.array[color.itemSize * i + k] * material.color.toArray()[k]))
    return { material, color, tone: tone.sort((a, b) => a[0] - b[0]) }
  }
  for (const liquid of ['amber', 'gold']) for (const optics of ['transmission', 'alpha']) {
    const { tone } = look({ shape: 'malt', glass: 'clear', liquid, optics, level: .8 })
    for (const c of [tone[0], tone.at(-1)]) assert.ok(hueOf(c) > 23 && hueOf(c) < 42, `${liquid} ${hueOf(c)}`)
    assert.ok(look({ glass: 'amber', liquid, optics }).tone.at(-1)[0] < .5 * tone.at(-1)[0], 'darker in brown glass')
  }
  // Gin is seen by its surface alone: a line where the glass shows solid things only, a faint body where it blends.
  const line = look({ shape: 'malt', glass: 'clear', liquid: 'clear', level: .8 }), thin = look({ shape: 'malt', glass: 'clear', liquid: 'clear', optics: 'alpha', level: .8 })
  assert.equal(line.color.itemSize, 4)
  assert.ok(line.material.alphaTest === .5 && [...line.color.array].filter((a, i) => i % 4 === 3 && a >= .5).length < line.color.count / 3)
  // The line stays thin however far below it the next ring lies.
  const { array } = line.color, most = [...array].filter((a, i) => i % 4 === 3 && a >= .5 && a < .9)
  assert.ok(most.length && most.every(a => a < .52))
  assert.ok(thin.material.transparent && thin.material.opacity < .3)
})

test('the saved whisky bottle has a rounded triangular section, inset drink and blended glass', async () => {
  const saved = catalog.saved.find(e => e.kind === 'bottle' && e.options.shape === 'triangular')
  const bytes = readFileSync(new URL('../' + saved.path, import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const glass = scene.getObjectByName('Glass'), liquid = scene.getObjectByName('Liquid')
  assert.ok(glass.material.transparent && !glass.material.transmission)
  const { min, max } = bounds(glass)
  close3(max.x - min.x, .08856, .00001)
  close3(max.z - min.z, .07544, .00001)
  near(bounds(scene).max.y, .2875)
  for (const part of [glass, liquid]) {
    const { min, max } = bounds(part)
    assert.ok(-min.z > 1.2 * max.z, 'a broad front and a corner at the back')
    const front = seen(part, .09, .01).point.z
    close3(seen(part, .09, .6).point.z, front, .0015)
  }
  blankLabel(scene)
})

test('a rectangular body keeps the round neck and stopper, with paper and grip on its facets', () => {
  for (const [detail, sides] of [['high', 12], ['low', 12], ['shelf', 12], ['shelf', 8]]) {
    const options = { shape: 'square', height: .261, radius: .038, detail, sides, level: .64 }
    const original = bottle(options).root
    const { root, points, held } = bottle({ ...options, depth: .054 })
    original.updateMatrixWorld(true)
    root.updateMatrixWorld(true)
    const glass = root.getObjectByName('Glass'), { min, max } = bounds(glass)
    near(max.x - min.x, .076)
    near(max.z - min.z, .054)
    near(bounds(root).max.y, .261)
    for (const name of ['Cork', 'Cap']) assert.deepEqual(bounds(root.getObjectByName(name)), bounds(original.getObjectByName(name)))
    for (const a of [0, .8, 1.5]) near(seen(glass, .211, a).distance, seen(original.getObjectByName('Glass'), .211, a).distance)
    blankLabel(root)
    for (let i = -30; i <= 30; i++) {
      const angle = Math.PI * i / 30, hit = seen(root, held.at, angle)
      assert.equal(hit.object.name, Math.abs(angle) < points.label.sweep / 2 ? 'Label' : 'Glass')
      close3(.2 - hit.distance, held.radiusAt(held.at, angle), .00001)
    }
    if (detail !== 'shelf') {
      const fill = bounds(root.getObjectByName('Liquid'))
      near(fill.max.y, points.fill)
      for (const axis of ['x', 'z']) near(max[axis] - fill.max[axis], .0029 * root.scale.y)
    }
  }
  for (const bad of [{}, { shape: 'can' }, { shape: 'triangular' }]) assert.throws(() => bottle({ ...bad, depth: .054 }), RangeError)
  for (const depth of [.01, .2, NaN, '.054']) assert.throws(() => bottle({ shape: 'square', depth }), RangeError)
})
