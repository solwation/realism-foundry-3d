import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bottle, coaster, corkscrew, scoop, spoon, strainer, toolMat } from '../src/objects.js'
import { GLASS_SHAPES, innerRadius } from '../src/glass.ts'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const bounds = part => new Box3().setFromObject(part, true)
const position = part => part.getWorldPosition(new Vector3())
const triangles = root => {
  let total = 0
  root.traverse(m => {
    if (m.isMesh) total += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
  })
  return total
}

for (const detail of ['low', 'high']) {
  test('mat seats each tool at ' + detail + ' detail, with room in the glass for the spring and spoon', () => {
    const { root, top } = toolMat({ detail })
    root.updateMatrixWorld(true)
    const glass = root.getObjectByName('mixing'), shaker = root.getObjectByName('Cocktail shaker')
    near(bounds(root.getObjectByName('Ridge')).max.y, top)
    near(position(shaker).x, .07)
    near(position(glass).x, -.07)
    near(bounds(shaker).min.y, top)
    near(bounds(glass.getObjectByName('Vessel')).max.y, top + .148)
    near(bounds(glass.getObjectByName('Double jigger')).min.y, top + .014)
    near(bounds(glass.getObjectByName('Spoon')).min.y, top + .014)
    near(bounds(glass.getObjectByName('Plate')).min.y, top + .148)
    const inverse = glass.matrixWorld.clone().invert()
    for (const name of ['Spring', 'Twist']) {
      const part = glass.getObjectByName(name), p = part.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(part.matrixWorld).applyMatrix4(inverse)
        if (v.y > .151) continue
        const wall = innerRadius(GLASS_SHAPES.mixing, v.y * 1000) / 1000
        assert.ok(Math.hypot(v.x, v.z) < wall, name + ' crosses the wall')
        if (name === 'Twist' && v.y > .142) assert.ok(v.x < -.03 && Math.abs(v.z) < .003)
      }
    }
    const bare = bounds(toolMat({ layout: 'bare', detail }).root)
    near(bare.max.x, .13)
    near(bare.min.z, -.065)
    near(bare.max.y, top)
  })

  test('bar spoon, scoop and strainer touch the counter at ' + detail + ' detail', () => {
    const { root } = spoon({ style: 'bar', segments: detail === 'low' ? 16 : 48 })
    near(bounds(root).max.z, .145)
    near(bounds(root).min.z, -.145)
    near(bounds(root.getObjectByName('Spoon body')).min.y, 0)
    near(bounds(root.getObjectByName('Counterweight')).min.y, 0)
    assert.ok(bounds(root.getObjectByName('Twist')).min.y > .002)
    for (const length of [.06, .122, .18]) {
      const pan = scoop({ length, detail }).root
      near(bounds(pan.getObjectByName('Pan')).min.y, 0)
      near(bounds(pan.getObjectByName('Grip')).min.y, 0)
      near(bounds(pan).min.z, -bounds(pan).max.z)
    }
    const { root: sieve, seat } = strainer({ detail })
    near(bounds(sieve).min.y, 0)
    near(bounds(sieve.getObjectByName('Plate')).min.y, seat)
    const { index, attributes: { normal, position: vertices } } = sieve.getObjectByName('Plate').geometry
    const vertex = i => new Vector3().fromBufferAttribute(vertices, index.getX(i))
    for (let i = 0; i < index.count; i += 3) {
      const centre = vertex(i)
      assert.ok(vertex(i + 1).sub(centre).cross(vertex(i + 2).sub(centre)).lengthSq() > 0, 'flat triangle at ' + i)
    }
    for (let i = 0; i < normal.count; i++) near(new Vector3().fromBufferAttribute(normal, i).length(), 1)
  })
}

test('the arms pivot apart and the worm turns independently, also in the saved GLB', async () => {
  const bytes = readFileSync(new URL('../examples/corkscrew.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const root of [scene, corkscrew().root]) {
    near(bounds(root).min.y, 0)
    const worm = root.getObjectByName('Worm')
    near(position(worm).y, .065)
    for (const [name, side] of [['Left', -1], ['Right', 1]]) {
      const arm = root.getObjectByName(name)
      arm.rotation.z = side * 1.2
      near(position(arm).x, side * .018)
      near(position(arm).y, .059)
      assert.ok(bounds(arm).min.y > .04)
    }
    worm.rotation.y = Math.PI
    worm.position.y -= .01
    near(position(worm.getObjectByName('Spiral')).y, .055)
    near(position(root.getObjectByName('Left')).y, .059)
  }
})

for (const detail of ['low', 'high']) {
  test('the rack takes the worm through a whole cork at ' + detail + ' detail, clear of the bell and bridge', () => {
    const { root, worm, arms, travel, pose } = corkscrew({ shaft: 'rack', detail })
    const spiral = root.getObjectByName('Spiral'), rack = root.getObjectByName('Rack')
    const world = part => {
      const p = part.geometry.attributes.position
      return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i).applyMatrix4(part.matrixWorld))
    }
    root.updateMatrixWorld(true)
    assert.ok(bounds(spiral).min.y > 0, 'the bell stands on its foot')
    const height = arm => bounds(arm.getObjectByName('Lever')).getCenter(new Vector3()).y
    const wings = arms.map(height)
    for (let drive = 0; drive <= 1; drive += .125) {
      pose(drive)
      root.updateMatrixWorld(true)
      near(position(worm).y, .065 - travel * drive)
      // The bore is 6 mm and the bell 13 mm; a polygon's flat side comes nearer than its corners.
      const bore = .006 * Math.cos(Math.PI / (detail === 'low' ? 12 : 32))
      for (const part of [spiral, rack]) for (const v of world(part)) {
        if (v.y > .055 && v.y < .065) assert.ok(Math.hypot(v.x, v.z) < bore, part.name + ' meets the bridge')
        else if (v.y < .014) assert.ok(Math.hypot(v.x, v.z) < .012, part.name + ' meets the bell')
      }
      assert.ok(bounds(root.getObjectByName('Grip')).min.y >= .065, 'the grip stops above the bridge')
      assert.ok(bounds(rack).min.y < .0655 && bounds(rack).max.y > .065, 'the rack stays in the bridge')
      arms.forEach((arm, i) => {
        assert.ok(height(arm) >= wings[i] - 1e-9, 'the wings only rise')
        wings[i] = height(arm)
      })
    }
    assert.ok(bounds(spiral).min.y <= -.045)
    assert.ok(arms.every(arm => bounds(arm).max.y > .11), 'the wings end up')
  })
}

test('the worm screws along its own thread, and is drawn out without turning', () => {
  const { root, worm, pose } = corkscrew({ shaft: 'rack' })
  const p = root.getObjectByName('Spiral').geometry.attributes.position
  // Ring 20 and ring 40 of the tube: where one went through, the later one follows.
  const centre = ring => {
    root.updateMatrixWorld(true)
    const c = new Vector3()
    for (let i = 0; i < 8; i++) c.add(new Vector3().fromBufferAttribute(p, ring * 9 + i))
    return c.divideScalar(8).applyMatrix4(worm.matrixWorld)
  }
  const angle = v => Math.atan2(v.z, v.x), turn = 2 * Math.PI
  pose(0)
  const before = centre(40)
  for (const drive of [.2, .4]) {
    pose(drive)
    const after = centre(40), expected = angle(before) - (after.y - before.y) / -.013 * -turn
    // Same place on the thread: the angle depends on the height alone, so a full pitch down is a full turn on.
    const off = ((angle(after) - expected) % turn + 1.5 * turn) % turn - turn / 2
    assert.ok(Math.abs(off) < .02, 'off the thread by ' + off)
  }
  pose(1)
  const { y } = worm.rotation
  pose(.3, 1)
  near(worm.rotation.y, y)
  near(position(worm).y, .065 - .049 * .3)
})

test('the scoop is one sheet from side to side, and the back stands up between them', () => {
  for (const detail of ['low', 'high']) {
    const { root } = scoop({ detail }), { position, normal } = root.getObjectByName('Pan').geometry.attributes, p = new Vector3(), n = new Vector3()
    // It lies tipped. The flat back faces along the handle, and up is square to that and to the side.
    const end = [...Array(position.count).keys()].reduce((a, b) => position.getZ(b) < position.getZ(a) ? b : a), back = new Vector3().fromBufferAttribute(normal, end), up = new Vector3(1, 0, 0).cross(back).multiplyScalar(-1)
    if (up.y < 0) up.negate()
    const all = Array.from({ length: position.count }, (_, i) => p.fromBufferAttribute(position, i) && [p.x, p.dot(up), p.dot(back), n.fromBufferAttribute(normal, i).dot(back)])
    const far = Math.max(...all.map(v => v[2])), at = all.filter(v => v[2] > far - .004), front = all.filter(v => v[2] < far - .03), rim = Math.max(...front.map(v => v[1]))
    assert.ok(Math.max(...at.map(v => v[1])) > rim + .009, 'the same sheet rises at the back, ' + detail)
    // From the middle out to the sides its top only falls: no notch. The few corners at low detail cannot tell.
    const tops = Array.from({ length: 8 }, (_, k) => Math.max(...at.filter(v => Math.abs(v[0]) >= k * .003 && Math.abs(v[0]) < (k + 2) * .003 + .002).map(v => v[1])))
    if (detail === 'high') for (let k = 1; k < tops.length; k++) assert.ok(tops[k] <= tops[k - 1] + 1e-6 && tops[k] > rim - .002, 'a notch in the back, ' + detail)
  }
})

test('the walnut handle has a grain, and the print stays sharp seen from the side', () => {
  const grip = o => corkscrew(o).root.getObjectByName('Grip'), { map } = grip({}).material, tones = new Set(map.image.data.filter((_, i) => i % 4 === 0))
  assert.ok(tones.size > 20)
  // No seam where the picture meets itself round the handle.
  const { width, height, data } = map.image, step = (x, y, to) => Math.abs(data[4 * (y * width + x)] - data[4 * (y * width + to)])
  const mean = (a, b) => Array.from({ length: height }, (_, y) => step(a, y, b)).reduce((x, y) => x + y) / height
  assert.ok(mean(width - 1, 0) < 2 * mean(60, 61) + 6)
  for (const o of [{ detail: 'low' }, { handle: 'brass' }]) assert.notEqual(grip(o).material.map?.name, 'turned wood')
  assert.ok(coaster().root.children[0].material.map.anisotropy > 1)
})

test('a plain coaster has no picture, and its sides can be chosen', () => {
  for (const detail of ['low', 'high']) {
    const [printed] = coaster({ detail }).root.children, [plain] = coaster({ detail, print: 'none' }).root.children
    for (const key of ['map', 'roughnessMap', 'normalMap', 'metalnessMap']) assert.equal(plain.material[key], null)
    assert.equal(plain.geometry.attributes.uv1, undefined)
    for (const name of ['position', 'normal', 'uv']) assert.deepEqual(plain.geometry.attributes[name].array, printed.geometry.attributes[name].array)
    near(bounds(plain).max.y, .003)
  }
  assert.equal(triangles(coaster({ print: 'none', segments: 28 }).root), 28 * 4)
  assert.equal(triangles(coaster({ print: 'none' }).root), 96 * 4)
})

test('the dash bottle has the bar wrap and an open brass insert', () => {
  const { root } = bottle({ shape: 'dash' })
  near(bounds(root).max.y, .138)
  const paper = bounds(root.getObjectByName('Label'))
  near(paper.min.y, .008)
  near(paper.max.y, .082)
  const p = root.getObjectByName('Dasher').geometry.attributes.position
  for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.getX(i), p.getZ(i)) > .00149)
})

test('the wet ring leaves the underside dry and changes the print', () => {
  const print = wet => coaster({ wet, detail: 'low' }).root.children[0]
  const dry = print(0), soaked = print(1)
  const { uv, normal } = dry.geometry.attributes
  for (let i = 0; i < uv.count; i++) if (normal.getY(i) <= 0) {
    near(uv.getX(i), 0)
    near(uv.getY(i), 0)
  }
  const pixels = mesh => mesh.material.map.image.data
  assert.deepEqual(pixels(dry).slice(0, 4), pixels(soaked).slice(0, 4))
  assert.notDeepEqual(pixels(dry), pixels(soaked))
})

test('printed board has antialiased gold, two cut plies and a growing wet footprint', () => {
  for (const detail of ['low', 'high']) {
    const [dry, damp, wet] = [0, .4, .8].map(wet => coaster({ wet, detail }).root.children[0])
    const { map, normalMap, roughnessMap } = dry.material
    assert.equal(map.channel, 1)
    const { normal, uv1 } = dry.geometry.attributes
    const sample = (texture, u, v, channel = 0) => {
      const { width, height, data } = texture.image
      return data[4 * (Math.floor(v * height) * width + Math.floor(u * width)) + channel]
    }
    const edge = []
    for (let i = 0; i < uv1.count; i++) if (normal.getY(i) === 0) edge.push(uv1.getY(i))
    const lo = Math.min(...edge), hi = Math.max(...edge)
    const ply = t => sample(map, .1, lo + t * (hi - lo))
    assert.ok(ply(.25) > ply(.5) && ply(.75) > ply(.5))
    const reds = new Set()
    for (let i = 0; i < map.image.width; i++) reds.add(sample(map, i / map.image.width, .5))
    assert.ok(reds.size > 4, 'ink coverage between paper and solid gold')
    const ring = m => sample(m.material.map, .82, .5)
    assert.ok(ring(dry) > ring(damp) && ring(damp) > ring(wet))
    const gloss = m => m.material.roughnessMap.image.data.filter((v, i) => i % 4 === 1 && v < 185).length
    assert.equal(gloss(dry), 0)
    assert.ok(gloss(damp) > 0 && gloss(wet) > gloss(damp))
    assert.equal(sample(roughnessMap, .9, .5, 1), sample(wet.material.roughnessMap, .9, .5, 1))
    assert.notDeepEqual(normalMap.image.data, wet.material.normalMap.image.data)
    near(bounds(wet).min.y, 0)
    near(bounds(wet).max.y, .003)
    assert.equal(triangles(wet), (detail === 'low' ? 16 : 96) * 4)
  }
})

test('phone detail reduces triangles and invalid settings fail', () => {
  for (const make of [coaster, scoop, corkscrew, toolMat, strainer]) {
    assert.ok(triangles(make({ detail: 'low' }).root) < triangles(make().root) / 2)
    assert.throws(() => make({ detail: 'other' }), RangeError)
  }
  assert.throws(() => spoon({ style: 'long' }), RangeError)
  assert.throws(() => coaster({ wet: 1.1 }), RangeError)
  for (const segments of [7, 129, 28.5, '28']) assert.throws(() => coaster({ segments }), RangeError)
  assert.throws(() => coaster({ print: false }), RangeError)
  assert.throws(() => corkscrew({ shaft: 'long' }), RangeError)
  for (const drive of [-.1, 1.1, NaN]) assert.throws(() => corkscrew({ shaft: 'rack', drive }), RangeError)
  assert.throws(() => scoop({ length: .05 }), RangeError)
  assert.throws(() => strainer({ finish: 'glass' }), RangeError)
  assert.throws(() => toolMat({ layout: 'unknown' }), RangeError)
})
