import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Color, Matrix4, ShaderLib, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import catalog from '../catalog.json' with { type: 'json' }
import { CUPS, GARNISHES, TOPS, beerColour, dewed, drink, headLeft, sloshing } from '../src/drink.js'
import { absorption, glowOf, place, wallAt, wallTable } from '../src/drink-look.js'
import { GLASS_SHAPES, innerRadius, pourGlassFor, rimOf } from '../src/glass.ts'
import { cavityRadius, mug, mugCavity, mugInside } from '../src/mug.js'

const near = (a, b, tolerance = 1e-6, what = '') => assert.ok(Math.abs(a - b) < tolerance, `${what} ${a} vs ${b}`)
function points(root, name) {
  root.updateMatrixWorld(true)
  const mesh = root.getObjectByName(name), p = mesh.geometry.attributes.position
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld))
}
/** Every edge has two faces, and the faces look outward. */
function closed(mesh) {
  const { index, attributes: { position } } = mesh.geometry, at = i => new Vector3().fromBufferAttribute(position, i), edges = new Map()
  const key = i => at(i).toArray().map(n => Math.round(n * 1e7)).join()
  let volume = 0
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => index.getX(i + k)), keys = [a, b, c].map(key)
    volume += at(a).dot(at(b).cross(at(c))) / 6
    if (new Set(keys).size < 3) continue
    for (let k = 0; k < 3; k++) { const edge = [keys[k], keys[(k + 1) % 3]].sort().join('|'); edges.set(edge, (edges.get(edge) ?? 0) + 1) }
  }
  assert.ok(volume > 0, mesh.name + ' is inside out')
  assert.ok([...edges.values()].every(n => n % 2 === 0), mesh.name + ' has a hole')
}

for (const glass of [...Object.keys(GLASS_SHAPES), ...Object.keys(CUPS)]) test('the drink stands inside the ' + glass, () => {
  for (const segments of [28, 64]) for (const top of ['none', 'head', 'cream']) {
    const { root, level } = drink({ glass, top, segments, foam: TOPS[top].foam && .008 }), shape = GLASS_SHAPES[glass]
    const inside = shape ? y => innerRadius(shape, Math.min(rimOf(shape), y * 1000)) / 1000 : (cavity => y => cavityRadius(cavity, Math.max(cavity.floor, y)) + .00025)(mugCavity(CUPS[glass]))
    const body = points(root, 'Liquid'), rim = shape ? (rimOf(shape) + 1) / 1000 : mugCavity(CUPS[glass]).rim, foam = { head: 'Foam', cream: 'Cream' }[top]
    for (const p of [...body, ...foam ? points(root, foam) : []]) {
      assert.ok(Math.hypot(p.x, p.z) < inside(p.y) + 1e-6, `${top} at ${p.y} goes through the wall`)
      assert.ok(p.y < rim, 'it runs over')
    }
    near(Math.max(...body.filter(p => Math.hypot(p.x, p.z) < 1e-6).map(p => p.y)), level)
    // No gap between the drink and the wall either.
    assert.ok(body.some(p => Math.abs(Math.hypot(p.x, p.z) - inside(p.y)) < .00031 && p.y > level * .6))
    closed(root.getObjectByName('Liquid'))
  }
})

test('the glass and the cup are the ones of their own recipes', () => {
  const { root } = drink({ glass: 'cappuccino' }), own = mug(CUPS.cappuccino).root
  for (const mesh of own.children) assert.deepEqual(root.getObjectByName(mesh.name).geometry.attributes.position.count > 0, true)
  near(new Box3().setFromObject(root).max.y, .06)
  near(new Box3().setFromObject(drink({ glass: 'wine', height: .1 }).root, true).max.y, .1)
  assert.equal(drink({ vessel: 'hidden' }).root.getObjectByName('Vessel'), undefined)
  for (const y of [.005, .03, .08]) near(mugInside(y), cavityRadius(mugCavity(), y))
  assert.throws(() => mugInside(.2), RangeError)
})

test('a volume sizes the glass, with the beer and its head where they are poured to', () => {
  for (const glass of Object.keys(GLASS_SHAPES)) for (const [volume, foam] of [[330, .02], [150, .004], [750, .03]]) {
    const { level, root, inside } = drink({ glass, volume, foam, vessel: 'hidden' }), fit = pourGlassFor(glass, volume, foam * 1000), k = fit.scale / 1000
    near(level, fit.level * k, 1e-6, glass)
    near(inside.brim, Math.min(fit.level * k + foam, (rimOf(GLASS_SHAPES[glass]) + 6) * k), 1e-6, glass)
    near(inside.rim, rimOf(GLASS_SHAPES[glass]) * k)
    for (const p of points(root, 'Foam')) assert.ok(Math.hypot(p.x, p.z) < inside.radius(Math.min(p.y, inside.rim)) + 2e-6, glass)
  }
  near(drink({ glass: 'wine', volume: 200, top: 'ring' }).level, pourGlassFor('wine', 200, 0).level * pourGlassFor('wine', 200, 0).scale / 1000)
  near(new Box3().setFromObject(drink({ glass: 'default', volume: 500 }).root.getObjectByName('Glass'), true).max.y, (rimOf(GLASS_SHAPES.default) + 1) * pourGlassFor('default', 500, 16).scale / 1000)
  for (const bad of [{ volume: 20 }, { volume: '330' }, { volume: 330, height: .15 }, { volume: 200, glass: 'cappuccino' }]) assert.throws(() => drink(bad), RangeError, JSON.stringify(bad))
})

test('names, colours and what lies on top', () => {
  const names = options => drink(options).root.children.map(o => o.name)
  assert.deepEqual(names({}), ['Foam', 'Bubbles', 'Liquid', 'Glass'])
  assert.deepEqual(names({ glass: 'tumbler', top: 'none', fizz: 0, ice: 2, garnish: 'orangeSlice', frost: .5 }), ['Ice-1', 'Ice-2', 'Garnish', 'Liquid', 'Glass', 'Frost'])
  assert.ok(names({ age: 300 }).includes('Lacing'))
  assert.ok(names({ top: 'ring' }).includes('Bubble ring'))
  for (const [top, { foam }] of Object.entries(TOPS)) assert.equal(drink({ top }).root.children.some(o => /oam|Crema|Cream/.test(o.name)), foam > 0, top)
  // The catalog, the recipe and the studio's lists agree.
  const { parameters } = catalog.recipes.drink
  assert.deepEqual(parameters.top.enum, Object.keys(TOPS))
  assert.deepEqual(parameters.garnish.enum, GARNISHES)
  assert.deepEqual(parameters.glass.enum, [...Object.keys(GLASS_SHAPES), ...Object.keys(CUPS)])
  // A colour is what is left of white light through a full glass.
  const take = absorption(0xba600e), seen = new Color(0xba600e).toArray()
  take.forEach((k, i) => near(Math.exp(-k * .065), seen[i], 1e-3))
  // A pale beer shines more than an amber whisky, and gin and stout hardly at all. In a white cup a millimetre of coffee is dark.
  const glow = (ebc, fizz = .5) => glowOf(beerColour(ebc), { fizz })
  assert.ok(glow(12) > 3 * glow(22, 0) && glow(22, 0) > 3 * glow(90) && glow(22, 0) > 3 * glowOf(0xf4f4ee))
  assert.ok(absorption(0x150803, true).every((k, i) => k * .001 > .5 && k > 5 * absorption(0x150803)[i]))
  // A whisky of 20 EBC keeps the hue of photographed ones, in a sip and through the whole glass.
  const whisky = absorption(beerColour(20)), hue = depth => { const [x, y, z] = new Color(...whisky.map(k => Math.exp(-k * depth))).convertLinearToSRGB().toArray(); return 60 * (y - z) / (x - z) }
  for (const depth of [.01, .03, .065]) assert.ok(hue(depth) > 23 && hue(depth) < 42, depth + ': ' + hue(depth))
  const light = ebc => { const { r, g, b } = new Color(beerColour(ebc)); return r + g + b }
  for (let ebc = 4; ebc < 100; ebc += 8) assert.ok(light(ebc) > light(ebc + 8), 'darker with more EBC')
})

test('ice and garnish are whole, stand free of the glass and stay in it', () => {
  for (const [glass, ice, iceSize] of [['tumbler', 3, .025], ['tumbler', 1, .04], ['highball', 5, .022], ['wine', 2, .02], ['default', 5, .025]]) {
    const { root } = drink({ glass, ice, iceSize, top: 'none' }), shape = GLASS_SHAPES[glass], blocks = []
    for (let i = 1; i <= ice; i++) {
      const mesh = root.getObjectByName('Ice-' + i), all = points(root, 'Ice-' + i)
      closed(mesh)
      for (const p of all) assert.ok(p.y > shape.floor / 1000 && (p.y > (rimOf(shape)) / 1000 || Math.hypot(p.x, p.z) < innerRadius(shape, p.y * 1000) / 1000), `${glass} ice ${i} goes through the glass`)
      blocks.push(mesh)
    }
    // Two blocks may press on each other, not share a place.
    for (const [i, a] of blocks.entries()) for (const b of blocks.slice(i + 1)) assert.ok(a.position.distanceTo(b.position) > iceSize * .93, `${glass}: two pieces of ice in one place`)
  }
  for (const garnish of GARNISHES.slice(1)) for (const o of drink({ garnish, segments: 32 }).root.getObjectByName('Garnish').children) closed(o)
  assert.throws(() => drink({ glass: 'shot', ice: 1, iceSize: .045 }), RangeError)
  assert.throws(() => drink({ glass: 'mug', garnish: 'limeWheel' }), RangeError)
  assert.throws(() => drink({ top: 'none', garnish: 'brownSugar' }), /sinks/)
  assert.throws(() => drink({ glass: 'mug', frost: 1 }), RangeError)
})

test('the surface leans, sinks and ages, and the drink never leaves its foam or its glass', () => {
  const { root, level, live } = drink({ glass: 'tulip', foam: .012 }), update = live(), foam = root.getObjectByName('Foam')
  const shape = GLASS_SHAPES.tulip, radius = y => innerRadius(shape, y * 1000) / 1000, floor = shape.floor / 1000, rim = rimOf(shape) / 1000
  update(0, { tilt: [.2, -.1], level: .5 })
  const now = floor + .0002 + (level - floor - .0002) * .5, part = foam.geometry.attributes.drinkPart, liquid = root.getObjectByName('Liquid').geometry.attributes.drinkPart
  for (let i = 0; i < 24; i++) {
    const way = [Math.sin(i), Math.cos(i)], state = { level: now, tilt: [.2, -.1], left: .7 }
    // The foam starts where the liquid ends, whatever the slope.
    const under = place(radius, floor, rim, [1, 1, 0], way, state), wall = place(radius, floor, rim, [.99999, 1, 0], way, state)
    under.forEach((n, k) => near(n, wall[k], 2e-6))
    near(under[1], now + .2 * under[0] - .1 * under[2], 2e-5)
    near(Math.hypot(under[0], under[2]), radius(under[1]), 1e-6)
  }
  assert.ok(part.count > 100 && liquid.count > 100)
  // An empty glass, a still clock and a steep glass do not break it.
  for (const [seconds, state] of [[1, { level: 0 }], [Infinity, {}], [2, { tilt: [9, 9] }], [2.01, { age: 600, frost: 1 }]]) update(seconds, state)
  for (const p of points(root, 'Liquid')) assert.ok(Number.isFinite(p.x + p.y + p.z))
  assert.throws(() => update(0, { level: 1.1 }), RangeError)
  for (const name of ['lace', 'surge', 'rush']) for (const n of [-.1, 1.1, NaN]) assert.throws(() => update(0, { [name]: n }), RangeError)
  assert.throws(() => drink().live({ detail: 'best' }), RangeError)
  // How bright and deep it is in the light of its room is the app's to say, and nothing changes by itself.
  const shine = options => {
    const { root, live } = drink(), shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader }
    live(options)
    root.getObjectByName('Liquid').material.onBeforeCompile(shader)
    assert.match(shader.fragmentShader, /uniform vec2 drinkShine/)
    return [...shader.uniforms.drinkShine.value.toArray(), shader.uniforms.drinkGlow.value]
  }
  const [bright, wall, glow] = shine(), [brighter, deeper, clearer] = shine({ bright: 2, deep: 1 })
  assert.deepEqual([bright, wall, glow], [1.45, .011, glowOf('#de9720', { fizz: .5 })])
  assert.ok(brighter === 2.9 && deeper > 2 * wall && clearer < .6 * glow)
  for (const bad of [{ bright: 0 }, { bright: 5 }, { bright: NaN }, { deep: -.1 }, { deep: 1.1 }, { deep: NaN }]) assert.throws(() => drink().live(bad), RangeError)
  // A glass that is being filled has no foam from a head above the drink.
  const film = root.getObjectByName('Lacing')
  for (const [state, shown] of [[{ level: .4, lace: 0 }, false], [{ level: .4 }, true]]) { update(3, state); assert.equal(film.visible, shown) }
  // It can go home in a GLB again: a fresh one has only standard materials and no shader data.
  assert.equal(drink().root.getObjectByName('Foam').geometry.attributes.drinkPart, undefined)
})

test('pieces of ice lie tumbled and clear of each other, from a full glass to an empty one', () => {
  for (const [glass, ice, iceSize] of [['highball', 4, .026], ['highball', 5, .022], ['tumbler', 3, .025], ['default', 5, .025], ['mixing', 5, .03]]) {
    const { root, live } = drink({ glass, ice, iceSize, top: 'none', segments: 24 }), update = live({ detail: 'light' })
    const blocks = Array.from({ length: ice }, (_, i) => root.getObjectByName('Ice-' + (i + 1)))
    // How far the face nearest to the sky leans.
    const lean = m => Math.acos(Math.max(...[0, 1, 2].map(i => Math.abs(new Vector3().setComponent(i, 1).applyQuaternion(m.quaternion).y)))) * 180 / Math.PI
    const high = blocks.toSorted((a, b) => b.position.y - a.position.y)
    assert.ok(lean(high[0]) < 7, `${glass}: the top piece floats nearly flat`)
    if (glass === 'highball') for (const m of high.slice(-2)) assert.ok(lean(m) > 11, `${glass}: a piece held down leans, ${lean(m)}`)
    for (const level of [1, .6, .3, 0]) {
      update(0, { tilt: [0, 0], level })
      for (const m of blocks) m.updateMatrix()
      for (const a of blocks) for (const b of blocks) if (a !== b) {
        const to = b.matrix.clone().invert().multiply(a.matrix), at = a.geometry.attributes.position, p = new Vector3()
        for (let i = 0; i < at.count; i++) {
          p.fromBufferAttribute(at, i).applyMatrix4(to)
          assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > .9 * iceSize / 2, `${glass} at ${level}: two pieces share a place`)
        }
      }
    }
  }
})

test('bubbles are small and take the colour of the drink, so they go out in a stout', () => {
  const look = colour => {
    const { geometry } = drink({ glass: 'lager', colour, fizz: 1 }).root.getObjectByName('Bubbles'), c = geometry.attributes.color, sum = [0, 0, 0]
    for (let i = 0; i < c.count; i++) for (let k = 0; k < 3; k++) sum[k] += c.array[i * c.itemSize + k] / c.count
    return sum
  }
  const bright = ([r, g, b]) => .3 * r + .6 * g + .1 * b, lager = look('#e0a11b'), water = look('#eef3f2')
  assert.ok(lager[0] > 2 * lager[2], 'golden in a lager')
  assert.ok(water[2] > .7 * water[0], 'white in water')
  assert.ok(bright(look('#140703')) < .15 * bright(lager), 'dark in a stout')
  // The live shader follows the same rule.
  const source = readFileSync(new URL('../src/drink-look.js', import.meta.url), 'utf8')
  assert.match(source, /vec3 drinkGleam\(vec3 light, float rim\) \{ return light \* exp\(-drinkTake/)
})

test('a head of beer is tinted by the beer at its foot and plain above', () => {
  const cap = drink({ glass: 'lager', colour: '#e0a11b', foam: .02 }).root.getObjectByName('Foam'), { position, color } = cap.geometry.attributes
  assert.equal(color.itemSize, 3)
  let low = Infinity
  for (let i = 0; i < position.count; i++) low = Math.min(low, position.getY(i))
  for (let i = 0; i < position.count; i++) {
    const h = position.getY(i) - low
    if (h > .006) assert.deepEqual([color.getX(i), color.getY(i), color.getZ(i)], [1, 1, 1])
    if (h < .0002) assert.ok(color.getZ(i) < .8 && color.getX(i) > color.getZ(i) + .1)
  }
})

test('the still ice is clear: cloudy in the middle, and without a pale frame', () => {
  for (const colour of ['#dce6e2', '#a8500a', '#2a0f05']) {
    const { data, width } = drink({ glass: 'tumbler', colour, top: 'none', ice: 1 }).root.getObjectByName('Ice core 1').material.map.image
    const light = keep => { let sum = 0, n = 0; for (let i = 0; i < width * width; i++) { const d = Math.max(Math.abs(2 * (i % width + .5) / width - 1), Math.abs(2 * (Math.floor(i / width) + .5) / width - 1)); if (keep(d)) { sum += data[4 * i] + data[4 * i + 1] + data[4 * i + 2]; n++ } } return sum / n }
    assert.ok(light(d => d < .25) > 1.1 * light(d => d > .85), colour)
  }
})

test('ice floats with the surface and rests on the floor of an emptied glass', () => {
  const { root, level, live } = drink({ glass: 'tumbler', top: 'none', ice: 3, garnish: 'cherry' }), update = live(), ice = root.getObjectByName('Ice-1'), high = ice.position.y, cherry = root.getObjectByName('Cherry')
  update(0, { tilt: [0, 0] })
  near(ice.position.y, high)
  update(1, { tilt: [0, 0], level: 0 })
  const floor = GLASS_SHAPES.tumbler.floor / 1000
  assert.ok(ice.position.y < high && ice.position.y > floor + .012 * ice.scale.y && ice.position.y < level)
  assert.ok(cherry.position.y > floor + .008)
  update(2, { tilt: [.3, 0] })
  for (let i = 1; i < 4; i++) for (const p of points(root, 'Ice-' + i)) assert.ok(p.y > rimOf(GLASS_SHAPES.tumbler) / 1000 || Math.hypot(p.x, p.z) < innerRadius(GLASS_SHAPES.tumbler, p.y * 1000) / 1000, 'the ice slides through the glass')
})

test('the surface follows a moved glass and comes to rest', () => {
  const motion = sloshing(), at = (x, y = 0, turn = 0) => new Matrix4().makeRotationZ(turn).setPosition(x, y, 0), frame = 1 / 60
  // Held at a slant it is level in the room.
  near(motion.step(at(0, 0, .3), 0).tilt.x, -Math.tan(.3), 1e-9)
  motion.step(at(0), Infinity)
  let most = 0, t = 0
  for (let i = 0; i < 30; i++) { motion.step(at(.5 * 2 * (t += frame) ** 2), t); most = Math.max(most, Math.abs(motion.tilt.x)) }
  assert.ok(most > .08 && most <= .5, 'pushed sideways it leans: ' + most)
  const x = t * t
  for (let i = 0; i < 600; i++) motion.step(at(x), t += frame)
  near(motion.tilt.length(), 0, 1e-4)
  near(motion.ripple, 0, 1e-6)
  // Set down hard it rings, no higher than its limit.
  let ring = 0
  for (let i = 0; i < 40; i++) { motion.step(at(x, i < 5 ? -.1 * i : -.4), t += frame); ring = Math.max(ring, Math.abs(motion.ripple)) }
  assert.ok(ring > .0002 && ring <= .0012)
  near(headLeft(0), 1); near(headLeft(1e6), .4); assert.ok(headLeft(60, 1) > headLeft(60, 0))
  near(dewed(0), 0); near(dewed(1e6), 1)
})

test('the wall in the shader is the wall of the glass', () => {
  for (const [id, shape] of Object.entries(GLASS_SHAPES)) {
    const floor = (shape.floor + .2) / 1000, rim = rimOf(shape) / 1000, radius = y => innerRadius(shape, y * 1000) / 1000, table = wallTable({ floor, rim, radius })
    for (let i = 8; i <= 100; i++) { const y = floor + (rim - floor) * i / 100; near(wallAt(table, floor, rim, y), radius(y), .0006, id) }
  }
})

test('liquid absorbs more light across a wider glass and through the middle of the surface', () => {
  function sample(height) {
    const { root } = drink({ glass: 'tumbler', height, top: 'none', fizz: 0 })
    const { geometry, material } = root.getObjectByName('Liquid')
    const { color, position } = geometry.attributes
    const through = i => new Color().fromBufferAttribute(color, i).toArray()
    // Wall and free surface meet here. Read the latter, on the top disc.
    let rim = position.count - 1
    for (let i = rim - 1; i >= 0; i--) if (position.getY(i) > position.getY(rim)) rim = i
    const middle = through(color.count - 1)
    assert.ok(middle.every((c, i) => c < through(rim)[i]))
    return { middle, thickness: material.thickness }
  }
  const small = sample(.06), large = sample(.12)
  assert.ok(large.thickness > small.thickness)
  large.middle.forEach((v, i) => near(v, small.middle[i] ** 2))
  for (const options of [{ glass: 'espresso' }, { haze: 1 }]) assert.ok(!drink(options).root.getObjectByName('Liquid').material.transmission)
})

test('a drink has as many sides as the light beer mug that an app draws round it, and its dew too', () => {
  const sides = options => { const { index } = drink({ glass: 'beerMug', top: 'none', segments: 20, ...options }).root.getObjectByName('Liquid').geometry; return index.count }
  assert.equal(sides({ vessel: 'hidden' }), sides({}) / 2)
  assert.equal(sides({ vessel: 'hidden', segments: 64 }), sides({ segments: 64 }))
  for (const vessel of ['hidden', 'shown']) {
    const { root, inside } = drink({ glass: 'beerMug', segments: 20, frost: 1, vessel }), dew = points(root, 'Frost')
    assert.ok(dew.length > 40, vessel)
    for (const { x, y, z } of dew) assert.ok(Number.isFinite(y) && Math.hypot(x, z) > inside.radius(y), vessel)
  }
})

test('bubbles stay below the surface and within the wall even at the coarsest detail', () => {
  for (const options of [{ glass: 'beerMug' }, { glass: 'irish', segments: 12, bead: 2, fill: .2, foam: .001 }]) {
    const { root, level, inside } = drink(options)
    const bubbles = root.getObjectByName('Bubbles'), foam = root.getObjectByName('Foam').material.color.toArray()
    const { color } = bubbles.geometry.attributes
    assert.ok(color.count > 0)
    assert.equal(bubbles.material.emissive.getHex(), 0)
    points(root, 'Bubbles').forEach(({ x, y, z }, i) => {
      assert.ok(y > inside.floor && y < level)
      assert.ok(Math.hypot(x, z) < inside.radius(y))
      assert.ok(new Color().fromBufferAttribute(color, i).toArray().every((v, j) => v <= foam[j]))
    })
  }
})

test('the live shader takes over frost and bubbles', () => {
  const { root, live } = drink({ glass: 'tumbler', top: 'none', ice: 2 })
  const ice = root.getObjectByName('Ice-1'), frost = ice.children[0]
  assert.equal(frost.geometry, root.getObjectByName('Ice-2').children[0].geometry)
  assert.ok(frost.visible)
  const wall = root.getObjectByName('Vessel')
  const alpha = wall.material.map.image.data.filter((_, i) => i % 4 === 3)
  assert.ok(alpha[0] > 240 && alpha.at(-1) > 240 && Math.min(...alpha) < 40)
  live({ detail: 'light' })(1)
  assert.ok(!wall.material.map && !wall.material.transparent)
  assert.ok(!frost.visible && !root.getObjectByName('Bubbles').visible)
})

test('a saved glass shares the fading wall with its handle and reflects the pour near its foot', () => {
  for (const glass of ['beerMug', 'irish']) {
    const { root, live } = drink({ glass, colour: '#f4e8d0' })
    const wall = root.getObjectByName('Vessel'), handle = root.getObjectByName('Handle')
    assert.equal(wall.material, handle.material)
    const { map, emissive, emissiveMap } = wall.material
    assert.ok(emissive.toArray().every(n => n >= 0 && n <= 1))
    const { uv } = handle.geometry.attributes, alpha = []
    for (let i = 0; i < uv.count; i++) {
      const row = Math.min(map.image.height - 1, Math.floor(uv.getY(i) * map.image.height))
      alpha.push(map.image.data[4 * row + 3])
    }
    assert.ok(Math.min(...alpha) < 150 && Math.max(...alpha) === 255)
    const light = emissiveMap.image.data.filter((_, i) => i % 4 === 0)
    if (glass === 'beerMug') assert.ok(Math.max(...light) > 160 && light.at(-1) === 0)
    else assert.equal(Math.max(...light), 0)
    live()(0)
    assert.equal(handle.material, wall.material)
    assert.notEqual(handle.geometry.attributes.uv, uv)
  }
})

test('drink refuses bad options, and the saved ones reload', async () => {
  for (const bad of [{ glass: 'bucket' }, { glass: 'toString' }, { top: 'jam' }, { garnish: 'umbrella' }, { colour: 'red' }, { colour: '#12345' }, { colour: 2 ** 24 }, { foamColour: null }, { ice: 1.5 }, { ice: 6 }, { fill: 0 }, { haze: 2 }, { segments: 30.5 }, { segments: 8 }, { height: '0.1' }, { vessel: 'half' }, { straw: 1 }]) assert.throws(() => drink(bad), RangeError, JSON.stringify(bad))
  const saved = catalog.saved.filter(s => s.kind === 'drink')
  assert.ok(saved.length > 3)
  for (const { path, options } of saved) {
    const bytes = readFileSync(new URL('../' + path, import.meta.url)), { nodes, meshes } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.ok(nodes.some(n => n.name === 'Liquid'))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
    if (GLASS_SHAPES[options.glass]) {
      const liquid = scene.getObjectByName('Liquid').material
      const wall = scene.getObjectByName('Vessel').material
      assert.ok(wall.transmission > .9 && wall.map && wall.transparent)
      assert.ok(liquid.vertexColors && liquid.transmission > 0 && liquid.thickness > 0)
      near(liquid.attenuationDistance, .065)
      assert.equal(liquid.attenuationColor.getHex(), new Color(options.colour).getHex())
      for (let i = 1; i <= options.ice; i++) {
        const cube = scene.getObjectByName('Ice-' + i)
        assert.ok(cube.material.transmission > .8 && cube.material.thickness > 0)
        near(cube.material.ior, 1.31)
        const ice = cube.children[0].material
        assert.ok(ice.map && ice.metalness === 0)
        assert.ok(cube.material.transparent && cube.material.opacity < 1)
        closed(cube)
      }
    }
    // Only what a glTF viewer knows.
    for (const m of meshes) for (const p of m.primitives) assert.ok(Object.keys(p.attributes).every(name => !name.startsWith('_')))
  }
})

function livePour(options, detail) {
  const pour = drink({ ...options, segments: detail === 'light' ? 32 : 64 }), update = pour.live({ detail })
  const find = name => pour.root.getObjectByName(name)
  function look(name = 'Liquid') {
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader }
    find(name).material.onBeforeCompile(shader)
    return shader.uniforms
  }
  return { ...pour, update, find, look }
}

for (const detail of ['full', 'light']) {
  test('a highball is made one cube and one pour at a time, ' + detail, () => {
    const { inside, update, find, look, inHand } = livePour({ glass: 'highball', top: 'none', ice: 3, garnish: 'limeWheel' }, detail)
    const u = look(), end = u.drinkTint.value.clone(), cube = find('Ice-2'), rim = find('Garnish'), at = cube.position.clone()
    update(0, { level: 0, ice: 0, garnish: 0 })
    assert.equal(find('Liquid').visible, false)
    assert.equal(find('Ice-1').visible, false)
    assert.equal(u.drinkIce.value, 0)
    assert.equal(rim.visible, false)
    const hand = inHand()
    assert.ok(hand.at.equals(rim.position) && hand.root.visible && !hand.root.position.length())
    assert.equal(hand.root.children[0].geometry, rim.children[0].geometry)
    const first = { share: 1, colour: '#662200', haze: .8 }
    update(1, { level: .4, ice: 1.5, offset: .01, mix: first, garnish: 0 })
    assert.ok(cube.visible && !find('Ice-3').visible)
    assert.equal(u.drinkIce.value, 2)
    assert.ok(cube.position.y > at.y)
    assert.ok(u.drinkTint.value.distanceTo(new Vector3(...new Color(first.colour).toArray())) < 1e-10)
    assert.ok(u.drinkTake.value.distanceTo(new Vector3(...absorption(first.colour))) < 1e-10)
    const halfway = cube.position.clone()
    update(Infinity, { level: .4, ice: 1.5, mix: { ...first, share: .5 } })
    assert.ok(Math.abs(halfway.x - cube.position.x - .005) < 1e-8)
    assert.equal(u.drinkHaze.value.x, .4)
    update(Infinity)
    assert.ok(rim.visible && cube.position.equals(at) && u.drinkTint.value.equals(end))
    assert.equal(u.drinkIce.value, 3)
    assert.equal(u.drinkHaze.value.x, 0)
    for (const bad of [{ ice: 4 }, { ice: -.2 }, { offset: Infinity }, { garnish: 2 }, { milk: NaN }, { mix: { ...first, haze: -1 } }]) assert.throws(() => update(1, bad), RangeError)
    assert.ok(inside.rim > at.y)
  })

  test('cherries, berries and beans fall from the hand, ' + detail, () => {
    for (const garnish of ['cherry', 'berries', 'beans']) {
      const { inside, update, find, look, inHand } = livePour({ glass: 'tumbler', garnish, top: 'none' }, detail)
      const u = look(), group = find('Garnish'), piece = group.children[0], y = piece.position.y
      update(0, { garnish: 0 })
      const hand = inHand()
      assert.equal(u.drinkBalls.value, 0)
      assert.ok(!group.visible && hand.at.y > inside.rim && hand.root.visible)
      assert.equal(hand.root.children[0].position.y, 0)
      update(Infinity, { garnish: .5 })
      assert.ok(group.visible && piece.position.y > y && piece.position.y < hand.at.y)
      const midway = piece.position.clone()
      update(Infinity, { garnish: .5 })
      assert.ok(midway.equals(piece.position))
      update(Infinity)
      assert.equal(u.drinkBalls.value, garnish === 'beans' ? 0 : group.children.length)
      assert.equal(piece.position.y, y)
    }
  })

  test('brown sugar falls grain by grain and stays on the cream, ' + detail, () => {
    const { root, inside, update, find, inHand } = livePour({ glass: 'irish', top: 'cream', fizz: 0, garnish: 'brownSugar' }, detail)
    const sugar = find('Sugar'), drawn = () => sugar.geometry.drawRange.count, grain = i => points(root, 'Sugar').slice(24 * i, 24 * i + 24).reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(24)
    const count = sugar.geometry.attributes.position.count, laid = points(root, 'Sugar')
    // On the cream: none under it, none over the lip, none in the glass.
    for (const p of laid) assert.ok(Math.hypot(p.x, p.z) < inside.radius(inside.brim) * .9 && p.y > inside.brim - .004 && p.y < inside.brim + .0025)
    update(Infinity, { garnish: 0 })
    assert.ok(!find('Garnish').visible)
    const pinch = inHand()
    assert.ok(pinch.at.y > inside.rim && new Box3().setFromObject(pinch.root, true).getSize(new Vector3()).length() < .016)
    let before = 0
    for (const share of [.2, .4, .6]) {
      update(Infinity, { garnish: share })
      assert.ok(drawn() > before && drawn() < count)
      before = drawn()
      const last = grain(drawn() / 24 - 1)
      assert.ok(last.y > inside.rim && last.y <= pinch.at.y + .001, 'the last one has just left the hand')
    }
    assert.ok(grain(0).distanceTo(laid.slice(0, 24).reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(24)) < 1e-6, 'the first one has landed')
    update(Infinity)
    points(root, 'Sugar').forEach((p, i) => assert.ok(p.distanceTo(laid[i]) < 1e-6))
    assert.equal(drawn(), Infinity)
    // It leans with the surface, up along +X here, and keeps off the glass as the drink sinks.
    update(Infinity, { tilt: [.2, 0], level: .5 })
    const all = points(root, 'Sugar'), high = all.filter(p => p.x > .008), low = all.filter(p => p.x < -.008), mean = list => list.reduce((sum, p) => sum + p.y, 0) / list.length
    assert.ok(mean(high) > mean(low) + .002)
    for (const p of all) assert.ok(Math.hypot(p.x, p.z) < inside.radius(p.y))
  })

  test('cream arrives after coffee and milk art grows with the pour, ' + detail, () => {
    const coffee = livePour({ glass: 'irish', top: 'cream' }, detail)
    coffee.update(1, { foam: 0 })
    assert.ok(!coffee.find('Cream').visible && coffee.find('Liquid').visible)
    assert.equal(coffee.look().drinkHaze.value.y, 0)
    coffee.update(2)
    assert.ok(coffee.find('Cream').visible)
    const cup = livePour({ glass: 'latte', top: 'tulip' }, detail)
    const u = cup.look('Milk foam')
    for (const milk of [0, .4, .75, 1]) {
      cup.update(Infinity, { milk })
      assert.equal(u.drinkMilk.value, milk)
    }
    assert.equal(cup.inHand(), null)
    let freed = false
    const release = () => { freed = true }
    u.drinkCrema.value.addEventListener('dispose', release)
    cup.find('Milk foam').material.dispose()
    u.drinkCrema.value.removeEventListener('dispose', release)
    assert.ok(freed)
  })
}

test('a measured pour can rise above the usual level without changing the glass', () => {
  const ordinary = drink({ glass: 'flute', top: 'none' })
  const brim = ordinary.level + .009
  const raised = drink({ glass: 'flute', top: 'none', brim })
  assert.equal(raised.level, brim)
  assert.equal(raised.inside.rim, ordinary.inside.rim)
  assert.equal(raised.inside.radius(brim), ordinary.inside.radius(brim))
  const coffee = drink({ glass: 'irish', top: 'cream', foam: .018, brim: .128 })
  assert.equal(coffee.inside.brim, .128)
  near(coffee.level, .11)
  for (const options of [{ brim: 0 }, { brim: NaN }, { brim: 1 }, { brim, volume: 240 }, { brim, fill: .8 }]) {
    assert.throws(() => drink({ glass: 'flute', ...options }), RangeError)
  }
})

test('coffee maps can be lighter without changing the curve of the cup', () => {
  const model = coffeeSize => livePour({ glass: 'latte', top: 'heart', coffeeSize }, 'full')
  const normal = model(), small = model(128), cap = small.find('Milk foam')
  assert.equal(normal.find('Milk foam').material.map.image.width, 512)
  for (const map of [cap.material.map, cap.material.normalMap, small.look().drinkCrema.value]) assert.equal(map.image.width, 128)
  assert.deepEqual(cap.geometry.attributes.position.array, normal.find('Milk foam').geometry.attributes.position.array)
  for (const bad of [0, 100, '128', 1024]) assert.throws(() => model(bad), RangeError)
})

test('a crema is almost even, and the milk in it is warm and follows a soft edge', () => {
  // Brightness of every texel inside the cup, away from the wall.
  const read = top => {
    const { image: { data, width } } = drink({ glass: 'cappuccino', top, colour: '#2a1108', fizz: 0 }).root.getObjectByName(top === 'crema' ? 'Crema' : 'Milk foam').material.map
    const inside = []
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      if (Math.hypot(i / width - .5, j / width - .5) < .38) { const k = 4 * (j * width + i); inside.push([data[k], data[k + 1], data[k + 2], .3 * data[k] + .6 * data[k + 1] + .1 * data[k + 2]]) }
    }
    return { inside, data, width }
  }
  const { inside } = read('crema'), lights = inside.map(c => c[3]).sort((a, b) => a - b), part = t => lights[Math.floor(t * (lights.length - 1))]
  assert.ok((part(.95) - part(.05)) / part(.5) < .38, `a crema varies ${(part(.95) - part(.05)) / part(.5)}`)
  for (const top of ['heart', 'tulip', 'rosetta']) {
    const { inside, data, width } = read(top), milk = inside.filter(c => c[3] > 225)
    assert.ok(milk.length / inside.length > .2 && milk.length / inside.length < .6, `${top} has ${milk.length / inside.length} milk`)
    for (const [r, g, b] of milk) assert.ok(r > g && g > b, 'the milk is warm')
    // From one texel to the next, a fifth of a millimetre, the edge is never a hard step, but at the stem where the leaves meet.
    let step = 0
    for (let j = 128; j < 384; j++) for (let i = 128; i < 384; i++) if (Math.abs(i - 256) > 16) step = Math.max(step, Math.abs(data[4 * (j * width + i) + 2] - data[4 * (j * width + i + 1) + 2]))
    assert.ok(step < 110, `${top} steps ${step}`)
  }
})

function program(mesh) {
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader }
  mesh.material.onBeforeCompile(shader)
  return shader
}

for (const detail of ['full', 'light']) {
  test('a clear live highball uses one draw for four individually moving cubes, ' + detail, () => {
    const { root, live } = drink({ glass: 'highball', vessel: 'hidden', colour: '#dce6e2', top: 'none',
      ice: 4, iceSize: .026, garnish: 'limeWheel', segments: detail === 'light' ? 32 : 64 })
    assert.throws(() => live({ batchIce: 1 }), RangeError)
    const poses = []
    for (const batchIce of [false, true, true, false]) {
      const update = live({ detail, batchIce })
      update(0)
      const meshes = []
      root.traverseVisible(node => { if (node.isMesh) meshes.push(node) })
      assert.equal(meshes.length, batchIce ? 3 : 6)
      const cubes = meshes.filter(m => m.material.name === 'Ice')
      assert.equal(cubes.length, batchIce ? 1 : 4)
      const { uniforms } = program(cubes[0])
      assert.ok(cubes.every(m => m.material.transparent && m.material.opacity < 1))
      update(.25, { mix: { colour: '#a8500a', share: 1 } })
      assert.ok(cubes.every(m => !m.material.transparent && m.material.opacity === 1))
      update(.5)
      assert.ok(cubes.every(m => m.material.transparent))
      const indices = cubes[0].geometry.index.count
      update(1, { ice: 0, level: 0, garnish: 0 })
      assert.ok(cubes.every(m => !m.visible))
      update(2, { ice: 1.5, offset: .01, level: .4, tilt: [.1, -.02] })
      if (batchIce) assert.equal(cubes[0].geometry.drawRange.count, indices / 2)
      const at = uniforms.drinkIceAt.value
      assert.equal(uniforms.drinkIce.value, 2)
      assert.ok(at[1].y > at[0].y)
      const falling = at[1].clone()
      update(3, { ice: 1.5, level: .4, tilt: [.1, -.02] })
      near(falling.x - at[1].x, .005)
      update(Infinity, { tilt: [.08, .03] })
      assert.ok(at[1].y < falling.y)
      poses.push(at.map(p => p.toArray()))
    }
    for (const pose of poses) assert.deepEqual(pose, poses[0])
  })

  test('only nearly colourless live pours let the room through, ' + detail, () => {
    const { root, live } = drink({ glass: 'beerMug', colour: '#e8eef0', top: 'none', fizz: 1 })
    const liquid = root.getObjectByName('Liquid'), wall = root.getObjectByName('Vessel')
    const update = live({ detail })
    const { uniforms, fragmentShader } = program(liquid)
    assert.match(fragmentShader, /drinkNear.x/)
    assert.equal(liquid.material.transmission, 0)
    const alpha = liquid.material.opacity
    assert.ok(alpha > 0 && alpha < .5 && liquid.material.transparent)
    assert.equal(wall.material.transmission, 0)
    update(0, { mix: { colour: '#201204', share: 1 } })
    assert.equal(liquid.material.transparent, false)
    assert.ok(wall.material.transmission > 0)
    update(1, { mix: { colour: '#201204', share: .08 } })
    assert.ok(liquid.material.opacity > alpha)
    update(2)
    near(liquid.material.opacity, alpha)
    near(uniforms.drinkGlow.value, 0)
    live({ detail })(Infinity)
    assert.equal(wall.material.transmission, 0)
    for (const opts of [{ colour: beerColour(0) }, { colour: '#221109' }, { colour: '#ffffff', haze: .5 }]) {
      const model = drink(opts)
      model.live({ detail })(1)
      const body = model.root.getObjectByName('Liquid')
      assert.equal(body.material.transparent, false)
      assert.equal(body.material.opacity, 1)
      assert.doesNotMatch(program(body).fragmentShader, /diffuseColor.a = mix/)
    }
  })
}

test('carbonation changes the number of beads in tonic without lighting the whole liquid', () => {
  for (const fizz of [0, .1, .2, .4, 1]) {
    const { root, live } = drink({ glass: 'highball', colour: '#dce6e2', top: 'none', fizz })
    live()(0)
    const { uniforms, fragmentShader } = program(root.getObjectByName('Liquid'))
    assert.equal(uniforms.drinkGlow.value, 0)
    assert.equal(uniforms.drinkHaze.value.z, fizz)
    assert.equal(fragmentShader.includes('#define DRINK_FIZZ'), fizz > 0)
  }
})
