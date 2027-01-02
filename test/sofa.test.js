import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { sofa, sofaFabrics, sofaLegs } from '../src/sofa.js'
import { pixelRows } from '../ci/pixels.js'
import catalog from '../catalog.json' with { type: 'json' }

const box = object => new Box3().setFromObject(object, true)
const near = (a, b, within = .002) => assert.ok(Math.abs(a - b) <= within, `${a} instead of ${b}`)
const triangles = root => root.children.reduce((sum, m) => sum + m.geometry.index.count / 3, 0)

test('the sofa keeps its measurements at both details', () => {
  for (const detail of ['high', 'low']) for (const width of [2.4, 2.82, 3.6]) for (const chaise of ['left', 'right', 'none']) {
    const { min, max } = box(sofa({ width, chaise, detail }).root)
    near(min.y, 0, 1e-6); near(max.x - min.x, width); near(min.z, -.445); near(max.z, chaise === 'none' ? .463 : 1.157, .003)
  }
  assert.ok(triangles(sofa().root) < 12500)
  assert.ok(triangles(sofa({ detail: 'low' }).root) < 4500)
})

test('a chaise on the other side is the mirror image', () => {
  for (const make of [() => ({}), () => ({ width: 3.2, chaiseWidth: 1.05, seats: 3 })]) {
    const [right, left] = ['right', 'left'].map(chaise => sofa({ ...make(), chaise }).root.userData)
    const mirror = list => list.map(r => ({ ...r, x0: -r.x1, x1: -r.x0 }))
    const sorted = list => list.map(({ x0, x1, z0, z1, solid = false }) => [x0, x1, z0, z1].map(v => (v + 0).toFixed(6)).join() + solid).sort()
    assert.deepEqual(sorted(left.footprint), sorted(mirror(right.footprint)))
    assert.deepEqual(sorted(left.surfaces), sorted(mirror(right.surfaces)))
    const seats = list => list.map(s => s.seat[0].toFixed(6)).sort()
    assert.deepEqual(seats(left.seats), seats(right.seats.map(s => ({ seat: [-s.seat[0]] }))))
  }
})

test('everyone sits on a cushion with nothing in the way, and things lie on the seat', () => {
  for (const options of [{}, { chaise: 'left' }, { chaise: 'none' }, { chaise: 'none', width: .89 }, { chaise: 'none', width: .7 }, { width: 3.6, seats: 4, depth: 1.1 }]) {
    const { root, seats } = sofa(options)
    root.updateMatrixWorld(true)
    assert.equal(seats.filter(s => s.legsUp).length, options.chaise === 'none' ? 0 : 1)
    const down = (x, z) => new Raycaster(new Vector3(x, 2, z), new Vector3(0, -1, 0)).intersectObject(root)[0]?.point.y
    for (const { seat: [x, y, z], feet = [] } of seats) {
      near(down(x, z), y, .02)
      for (const [fx, , fz] of feet) assert.equal(down(fx, fz), undefined)
    }
    for (const s of root.userData.surfaces) for (const x of [s.x0 + .02, s.x1 - .02]) for (const z of [(s.z0 + s.z1) / 2, s.z1 - .02]) near(down(x, z), s.y, .035)
    // The back and the arms are walls, and nothing sticks out of the footprint but the cords and the seat's soft front.
    const f = root.userData.footprint, b = box(root)
    near(Math.min(...f.map(r => r.x0)), b.min.x); near(Math.max(...f.map(r => r.x1)), b.max.x); near(Math.max(...f.map(r => r.z1)), b.max.z, .023)
    for (const r of f.filter(r => r.solid)) assert.ok(down((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2) > .6)
  }
})

test('the surface is closed enough to light, and the same options give the same sofa', () => {
  for (const detail of ['high', 'low']) {
    const [a, b] = [sofa({ detail }), sofa({ detail })]
    for (const mesh of a.root.children) {
      const { position, normal } = mesh.geometry.attributes
      assert.ok(position.array.every(Number.isFinite))
      for (let i = 0; i < normal.count; i++) near(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1, 1e-3)
      assert.deepEqual(b.root.getObjectByName(mesh.name).geometry.attributes.position.array, position.array)
    }
  }
  // Seen from above, the crown has no fold: its height falls the same way towards a corner as to the sides.
  const { root } = sofa({ chaise: 'none', width: .89 }), p = root.getObjectByName('Upholstery').geometry.attributes, up = new Vector3()
  for (let i = 0; i < p.position.count; i++) {
    const [x, y, z] = [p.position.getX(i), p.position.getY(i), p.position.getZ(i)]
    if (Math.abs(x) < .2 && z > 0 && z < .3 && y > .44 && y < .46) assert.ok(up.fromBufferAttribute(p.normal, i).y > .985)
  }
})

test('a host can bring its own cloth and wood', () => {
  const cloth = new MeshStandardMaterial(), wood = new MeshStandardMaterial(), { root } = sofa({}, { cloth, wood })
  assert.equal(root.getObjectByName('Upholstery').material, cloth)
  assert.equal(root.getObjectByName('Legs').material, wood)
  assert.equal(root.getObjectByName('Upholstery').geometry.attributes.tangent, undefined)
})

test('the catalog has every colour, and impossible sofas are refused', () => {
  const { fabric, legs } = catalog.recipes.sofa.parameters
  assert.deepEqual(fabric.enum, Object.keys(sofaFabrics)); assert.deepEqual(legs.enum, Object.keys(sofaLegs))
  for (const options of [{ width: .6, chaise: 'none' }, { width: 4 }, { width: .9 }, { depth: .5 }, { seats: 0 }, { seats: 5 }, { seats: 1.5 }, { width: 2, seats: 4 }, { chaise: 'middle' }, { chaiseWidth: 2 }, { chaiseDepth: 1 }, { fabric: 'pink' }, { legs: 'glass' }, { detail: 'medium' }, { width: NaN }]) assert.throws(() => sofa(options), RangeError, JSON.stringify(options))
})

test('the saved sofa and armchair reload with their parts and places', async () => {
  for (const [name, seats, width] of [['sofa', 3, 2.82], ['armchair', 1, .89]]) {
    const file = readFileSync(new URL(`../examples/${name}.glb`, import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
    const { min, max } = box(scene)
    near(max.x - min.x, width); near(min.y, 0, 1e-5)
    assert.ok(scene.getObjectByName('Upholstery') && scene.getObjectByName('Legs'))
    assert.equal(scene.getObjectByName('Sofa').userData.seats.length, seats)
  }
})

test('the cushion rolls into the frame without shading the front like the underside', () => {
  for (const detail of ['high', 'low']) {
    const { root } = sofa({ chaise: 'none', width: .89, detail })
    const front = new Vector3(0, 0, -1)
    for (const x of [-.18, 0, .18]) for (const y of [.304, .313, .327]) {
      const hit = new Raycaster(new Vector3(x, y, 1), front).intersectObject(root)[0]
      assert.ok(hit.point.z > .44 && hit.normal.z > .82, JSON.stringify({ detail, x, y, hit: hit.normal }))
    }
  }
})

test('stitched and piped edges share the cut, seat positions and low detail budget', () => {
  assert.deepEqual(catalog.recipes.sofa.parameters.seam.enum, ['piped', 'stitched'])
  assert.throws(() => sofa({ seam: 'flat' }), RangeError)
  const piped = sofa().root
  for (const seam of ['stitched', 'piped']) {
    const high = sofa({ seam }).root, low = sofa({ seam, detail: 'low' }).root
    assert.deepEqual(high.userData, piped.userData)
    assert.deepEqual(low.userData, piped.userData)
    const cloth = high.getObjectByName('Upholstery')
    assert.ok(cloth.material.map && cloth.material.normalMap && cloth.material.normalMap.channel === 1)
    assert.ok(cloth.geometry.attributes.uv.array.some(u => u > 100))
    assert.equal(low.getObjectByName('Upholstery').material.map, null)
    assert.ok(triangles(low) <= 4360)
    if (seam === 'stitched') assert.notDeepEqual(cloth.geometry.attributes.position.array, piped.children[0].geometry.attributes.position.array)
  }
})

test('the arms run down to the legs and meet the back without notches', () => {
  for (const detail of ['high', 'low']) for (const chaise of ['none', 'right', 'left']) {
    const { root } = sofa({ chaise, detail }), from = (x, y, z, way) => new Raycaster(new Vector3(x, y, z), new Vector3(...way)).intersectObject(root)[0]
    for (let y = .18; y < .62; y += .02) {
      // The side of each arm and the rear of the sofa are flat all the way up.
      for (const s of [-1, 1]) near(from(3 * s, y, 0, [-s, 0, 0]).point.x, 1.41 * s, .001)
      for (const x of [-1.38, -1.31, -1.2, 0, 1.2, 1.31, 1.38]) near(from(x, y, -2, [0, 0, 1]).point.z, -.443, .0035)
    }
  }
})

test('tufted cushions are sewn in squares and keep every measure', () => {
  assert.deepEqual(catalog.recipes.sofa.parameters.cushion.enum, ['plain', 'tufted'])
  assert.throws(() => sofa({ cushion: 'loose' }), RangeError)
  for (const detail of ['high', 'low']) for (const options of [{}, { chaise: 'left' }, { chaise: 'none', width: .7 }, { chaise: 'none', width: .89 }, { width: 3.6, seats: 4, chaiseDepth: 1.9, depth: 1.1 }]) {
    const [plain, { root }] = ['plain', 'tufted'].map(cushion => sofa({ ...options, cushion, detail })), a = box(plain.root), b = box(root)
    assert.deepEqual(root.userData, plain.root.userData)
    for (const axis of ['x', 'y', 'z']) { near(a.min[axis], b.min[axis], .002); near(a.max[axis], b.max[axis], .006) }
    const down = (x, z) => new Raycaster(new Vector3(x, 2, z), new Vector3(0, -1, 0)).intersectObject(root)[0]?.point.y
    for (const { seat: [x, y, z] } of root.userData.seats) near(down(x, z), y, .02)
  }
  // Seen along the middle of a seat: two seams lie well below the squares between them.
  const { root } = sofa({ chaise: 'none', width: .89, cushion: 'tufted' }), down = z => new Raycaster(new Vector3(0, 2, z), new Vector3(0, -1, 0)).intersectObject(root)[0].point.y
  const line = Array.from({ length: 84 }, (_, i) => down(-.05 + i * .0055)), low = line.filter((y, i) => i > 7 && i < 76 && y === Math.min(...line.slice(i - 7, i + 8)) && y < Math.max(...line.slice(i - 7, i + 8)) - .003)
  assert.equal(low.length, 2)
  for (const y of low) assert.ok(Math.max(...line) - y > .006 && Math.max(...line) - y < .025, 'seam ' + (Math.max(...line) - y))
  assert.ok(triangles(sofa({ cushion: 'tufted' }).root) < 26000)
  assert.ok(triangles(sofa({ cushion: 'tufted', detail: 'low' }).root) < 10500)
})

test('the weave is as fine along the arms as it is across the seat', () => {
  for (const cushion of ['plain', 'tufted']) {
    const { attributes: { position, uv1 }, index: { array } } = sofa({ cushion }).root.getObjectByName('Upholstery').geometry
    const p = [0, 1, 2].map(() => new Vector3()), scale = .38 / .012
    let all = 0, drawn = 0
    for (let i = 0; i < array.length; i += 3) {
      p.forEach((v, k) => v.fromBufferAttribute(position, array[i + k]))
      const area = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).length(), [u, v] = [0, 1].map(k => [1, 2].map(n => uv1.array[2 * array[i + n] + k] - uv1.array[2 * array[i] + k]))
      all += area
      if (Math.abs(Math.abs(u[0] * v[1] - u[1] * v[0]) / area / scale ** 2 - 1) > .15) drawn += area
    }
    // What is left is the cords and the strip that turns in under each piece. Ribs on the sides made it a third.
    assert.ok(drawn < .15 * all, cushion + ' ' + drawn / all)
  }
})
