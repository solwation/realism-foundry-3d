import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Texture, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { belongings, umbrellaMotion } from '../src/belongings.js'
import { clothMotion } from '../src/cloth.js'
import { coatCut } from '../src/outerwear.js'
import { installCanvas } from '../tools/node-canvas.js'
import catalog from '../catalog.json' with { type: 'json' }

function measure(options) {
  const { root, pivot } = belongings(options)
  assert.equal(root.getObjectByName('Grip'), pivot)
  const bounds = new Box3().setFromObject(root, true)
  const centre = bounds.getCenter(new Vector3())
  assert.ok(Math.hypot(centre.x, bounds.min.y, centre.z) < 1e-6)
  let count = 0
  root.traverse(part => {
    if (!part.isMesh) return
    const { normal } = part.geometry.attributes
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
    }
    count += normal.count
  })
  return { size: bounds.getSize(new Vector3()), count, grip: pivot.position }
}

for (const item of catalog.recipes.belongings.parameters.item.enum) {
  test(item + ' rests at the origin and uses fewer vertices on mobile', () => {
    const { size, count } = measure({ item })
    assert.ok(count > measure({ item, detail:'low' }).count)
    assert.ok(size.multiplyScalar(.75).distanceTo(measure({ item, size:.75 }).size) < 1e-6)
  })
}

test('attachments stay above the hanging folds and the table supports the bowl', () => {
  for (const item of ['scarf','coat','umbrella']) {
    const { size, grip } = measure({ item })
    assert.ok(grip.y > size.y * .94)
    assert.ok(measure({ item, hanging:'no' }).size.y < size.y / 2)
  }
  assert.ok(Math.abs(measure({item:'handbag'}).grip.y - .244) < 1e-6)
  assert.ok(measure({ item:'bowl' }).size.distanceTo(new Vector3(.12,.0425,.12)) < 1e-6)
})

test('the phone can show a supplied portrait texture without changing it', () => {
  const screen = new Texture()
  const { root } = belongings({ item:'phone', face:'up', lit:'yes', lenses:3 }, { screen })
  const panel = root.getObjectByName('Screen')
  assert.equal(panel.material.emissiveMap, screen)
  assert.ok(new Vector3().fromBufferAttribute(panel.geometry.attributes.normal, 0).transformDirection(panel.matrixWorld).y > .99)
  const { uv } = panel.geometry.attributes
  assert.ok(uv.array.every(v => v >= -1e-6 && v <= 1.000001))
  assert.throws(() => belongings({ size: 2 }), RangeError)
})

test('full detail retains the original prop envelopes in millimetres', () => {
  for (const [item, dimensions] of Object.entries({
    handbag: [278.768, 253.330, 97.267], umbrella: [89.643, 709.069, 52.756],
    phone: [150, 10.6, 72], napkin: [125.605, 12.599, 125.605], menu: [112, 152, 34]
  })) {
    assert.ok(measure({ item }).size.multiplyScalar(1000).distanceTo(new Vector3(...dimensions)) < .001, item)
  }
})

test('hardware and grain stay on their own patches and low detail skips the maps', () => {
  const finishes = (item, detail) => {
    const mesh = belongings({ item, detail }).root.getObjectByName(item)
    return Object.fromEntries([].concat(mesh.material).map(m => [m.name, m]))
  }
  for (const [item, name] of [['handbag', 'hide'], ['napkin', 'weave'], ['menu', 'grain']]) {
    const surface = finishes(item)[name]
    assert.ok(surface.map && surface.roughnessMap)
    assert.ok(Object.values(finishes(item, 'low')).every(m => !m.map))
  }
  assert.ok(finishes('handbag').brass.metalness > .8)
  assert.ok(finishes('phone').lens.roughness < .1)
  assert.ok(finishes('phone').alloy.metalness > .8)
})

const fits = ['original', 'adult'], garments = ['coat', 'scarf'], details = ['high', 'low']
const meshesOf = root => root.getObjectByName('Grip').children

test('the coat and scarf keep their size and their attachment', () => {
  // The bounds of the earlier models in metres, down the cloth, through it and across.
  for (const [item, bounds] of [['coat', [.456, .1236, .3448]], ['scarf', [.355, .0503, .1734]]]) {
    for (const detail of details) for (const hanging of ['yes', 'no']) {
      const { size, grip } = measure({ item, detail, hanging })
      const [x, y, z] = hanging === 'yes' ? [size.y, size.x, size.z] : size.toArray()
      for (const [i, value] of [x, y, z].entries()) assert.ok(Math.abs(value - bounds[i]) < .01, [item, detail, hanging, value, bounds[i]].join())
      // The hook is at the top of the cloth, or 50 mm above the seat.
      if (hanging === 'yes') assert.ok(Math.abs(grip.y - size.y) < .015)
      else assert.ok(Math.abs(grip.y - .05) < .002 && size.x / 2 + grip.x < .015)
    }
  }
})

test('adult cuts fit a standing person and retain the millimetre weave', () => {
  assert.deepEqual(measure({ item: 'phone', fit: 'adult' }), measure({ item: 'phone' }))
  assert.throws(() => belongings({ item: 'coat', fit: 'unknown' }), RangeError)
  for (const item of garments) for (const detail of details) {
    const options = { item, detail, fit: 'adult' }
    const { size, grip } = measure(options)
    assert.ok(Math.abs(size.y - (item === 'coat' ? .84 : .914)) < .005)
    assert.ok(Math.abs(size.y - grip.y) < .015)
    const flat = measure({ ...options, hanging: 'no' })
    assert.ok(Math.abs(flat.grip.y - .05) < .002 && flat.size.x < .47)
    const [main, trim] = meshesOf(belongings(options).root)
    const { position, uv } = main.geometry.attributes
    if (item === 'scarf') {
      // Both legs to the fringe tips plus the semicircle over the hook.
      const depths = [0, 0]
      for (let i = 0; i < position.count; i++) {
        const leg = position.getY(i) > 0 ? 0 : 1
        depths[leg] = Math.max(depths[leg], position.getX(i))
      }
      assert.ok(Math.abs(depths[0] + depths[1] + Math.PI * .0065 - 1.66) < .01)
    }
    if (detail === 'low') continue
    const repeat = item === 'coat' ? .012 : .03
    for (let i = 0; i < position.count; i++) {
      assert.ok(Math.abs(uv.getY(i) * repeat + position.getX(i) + .88 * position.getY(i)) < 1e-6)
    }
    if (trim) {
      // The first button is the only trim on the front at this height.
      const p = trim.geometry.attributes.position, across = []
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && Math.abs(p.getX(i) - .3774) < .01) across.push(p.getZ(i))
      assert.ok(Math.abs(Math.max(...across) - Math.min(...across) - .017) < 1e-6)
    }
  }
})

/** How deep (m) a point lies inside a back whose top has its middle at 0, `t` thick, leaning by `lean` degrees. */
function inside(t, lean, x, y) {
  const half = t / 2, r = Math.min(half, .042), a = lean * Math.PI / 180, near = x - (half - r), far = half - r + x, up = y + r
  const front = near > 0 && up > 0 && Math.atan2(up, near) > a ? Math.hypot(near, up) : near * Math.cos(a) + up * Math.sin(a)
  const rear = far < 0 && up > 0 ? Math.hypot(far, up) : -far
  return Math.min(-y, r - front, r - rear)
}
test('a blazer lies on the back of a seat, thick or thin, and never in it', () => {
  for (const detail of details) for (const t of [.03, .06, .13, .264, .3]) for (const lean of [0, 8, 20]) for (const behind of [0, .1, .2]) {
    const { root, pivot } = belongings({ item: 'blazer', detail, backThickness: t, backLean: lean, behind }), name = [detail, t, lean, behind].join()
    const p = new Vector3(), corners = [new Vector3(), new Vector3(), new Vector3()]
    let deepest = -1, closest = 1, front = 0, lowest = 0, through = 0
    for (const { geometry: { attributes: { position }, index }, matrixWorld } of meshesOf(root)) {
      const at = (i, to) => to.fromBufferAttribute(position, i).applyMatrix4(matrixWorld).sub(pivot.position)
      for (let i = 0; i < position.count; i++) {
        at(i, p)
        const deep = inside(t, lean, p.x, p.y)
        deepest = Math.max(deepest, deep)
        closest = Math.min(closest, -deep)
        front = Math.max(front, Math.abs(p.z))
        lowest = Math.min(lowest, p.y)
      }
      // Nor does the cloth between them cut across an edge of the top, where it is seen.
      for (let i = 0; i < index.count; i += 3) {
        corners.forEach((c, k) => at(index.getX(i + k), c))
        const deep = corners.map(c => inside(t, lean, c.x, c.y))
        if (Math.max(...deep) > -.008) continue
        p.copy(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3)
        through = Math.max(through, inside(t, lean, p.x, p.y))
      }
    }
    assert.ok(deepest < .0002 && closest < .002 && through < .0002, name + ' ' + [deepest, closest, through])
    assert.ok(front > .26 && front < .31 && lowest < -.3, name + ' ' + [front, lowest])
  }
  for (const wrong of [{ backThickness: .02 }, { backLean: 30 }, { behind: -.1 }]) assert.throws(() => belongings({ item: 'blazer', ...wrong }), RangeError)
  for (const detail of details) {
    const parts = meshesOf(belongings({ item: 'blazer', detail }).root), triangles = parts.reduce((sum, m) => sum + m.geometry.index.count / 3, 0)
    assert.ok(parts.length === 1 && triangles < (detail === 'low' ? 1500 : 11000), detail + triangles)
  }
})

test('low detail suits a full coat rack', () => {
  const cost = options => {
    const parts = meshesOf(belongings(options).root)
    return [parts.length, parts.reduce((sum, m) => sum + m.geometry.index.count / 3, 0), parts.some(m => m.material.normalMap)]
  }
  for (const fit of fits) for (const item of garments) for (const hanging of ['yes', 'no']) {
    const [draws, triangles, woven] = cost({ fit, item, hanging }), low = cost({ fit, item, hanging, detail: 'low' })
    assert.ok(woven && draws <= 2 && triangles < (fit === 'adult' ? 14000 : 8500))
    assert.ok(!low[2] && low[0] === 1 && low[1] < triangles / 5, low.join())
  }
})

test('the coat has no gaps between its panels, also while it swings', () => {
  const ray = new Raycaster()
  for (const fit of fits) for (const detail of details) {
    const { root, pivot } = belongings({ item: 'coat', detail, fit }), cloth = clothMotion(root)
    const see = () => {
      root.updateMatrixWorld(true)
      for (let y = -.075; y > (fit === 'adult' ? -.81 : -.44); y -= .0146) for (let across = -.1; across <= .1; across += .0083) {
        ray.set(new Vector3(1, pivot.position.y + y, pivot.position.z + root.position.z - across), new Vector3(-1, 0, 0))
        assert.ok(ray.intersectObject(root).length, [detail, y, across].join())
      }
    }
    see()
    for (let i = 0; i < 3; i++) {
      root.position.x -= .04
      cloth.update(1/60)
    }
    see()
  }
})

test('the scarf is a closed knit with separate threads', () => {
  for (const fit of fits) for (const hanging of ['yes', 'no']) {
    const { index } = meshesOf(belongings({ item: 'scarf', hanging, fit }).root)[0].geometry
    const parent = [], find = i => parent[i] === i ? i : parent[i] = find(parent[i]), edges = new Map()
    for (const i of index.array) parent[i] = i
    for (let t = 0; t < index.count; t += 3) for (let k = 0; k < 3; k++) {
      const a = index.getX(t + k), b = index.getX(t + (k + 1) % 3), key = Math.min(a, b) + ',' + Math.max(a, b)
      edges.set(key, (edges.get(key) ?? 0) + 1)
      parent[find(a)] = find(b)
    }
    const sizes = new Map()
    for (const i of parent.keys()) if (parent[i] !== undefined) sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1)
    const [[knit], ...threads] = [...sizes].sort((a, b) => b[1] - a[1])
    assert.equal(threads.length, 2 * 13 * 4)
    for (const [key, count] of edges) if (find(+key.split(',')[0]) === knit) assert.equal(count, 2)
  }
})

test('hanging cloth swings from its hook and comes back, live and exported', async () => {
  installCanvas()
  const point = new Vector3(), start = new Vector3()
  for (const item of garments) for (const detail of details) for (const [fit, size] of [['original', .65], ['original', 1], ['adult', 1]]) {
    const live = belongings({ item, detail, size, fit }).root
    const bytes = await new GLTFExporter().parseAsync(live, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    for (const root of [live, scene]) {
      const cloth = clothMotion(root), parts = meshesOf(root), rest = parts.map(m => m.geometry)
      const furthest = () => {
        let hem = 0
        for (const [k, { geometry }] of parts.entries()) {
          const { position, normal, _cloth: map } = geometry.attributes, from = rest[k].attributes.position
          for (let i = 0; i < position.count; i++) {
            const moved = point.fromBufferAttribute(position, i).distanceTo(start.fromBufferAttribute(from, i))
            // X runs down the cloth from the hook.
            if (start.x < .025) assert.equal(moved, 0)
            else if (map.getY(i) > 200) hem = Math.max(hem, moved)
          }
          assert.ok(normal.array.every(Number.isFinite))
        }
        return hem
      }
      for (let i = 0; i < 4; i++) {
        root.position.z += .04
        cloth.update(1/60)
      }
      assert.ok(furthest() > .02, item + ' ' + furthest())
      for (let i = 0; i < 240; i++) cloth.update(1/60)
      assert.ok(cloth.sleeping && furthest() < 1e-4, item + ' settles at ' + furthest())
      cloth.reset()
      assert.deepEqual(parts.map(m => m.geometry), rest)
    }
  }
  // Folded on a seat it lies still.
  for (const fit of fits) for (const item of garments) assert.equal(clothMotion(belongings({ item, fit, hanging: 'no' }).root), null)
})

test('the lining of a hanging coat stays inside the cloth, seen from behind, the sides and the front', () => {
  const dyes = { cloth: 0x0000ff, under: 0x0000ff, lining: 0xff0000, button: 0x00ff00, label: 0x00ff00 }, ray = new Raycaster()
  for (const adult of [false, true]) for (const simple of [false, true]) {
    const { parts } = coatCut(dyes, { hanging: true, simple, adult }), long = adult ? .836 : .452, wide = adult ? .25 : .15
    const meshes = Object.values(parts).map(part => new Mesh(part.skin().geometry, new MeshBasicMaterial({ side: DoubleSide })))
    for (const turn of [0, 40, 90, 180, 320]) {
      const a = turn * Math.PI / 180, way = new Vector3(Math.sin(a), 0, Math.cos(a))
      for (let down = .03; down < 1; down += .047) for (let across = -1; across <= 1; across += .0614) {
        const from = new Vector3(way.z, 0, -way.x).multiplyScalar(across * wide).addScaledVector(way, -1).setY(-down * long)
        ray.set(from, way)
        const [hit] = ray.intersectObjects(meshes)
        // The neck is open in front, down to the first button.
        if (!hit || way.z < -.5 && down < .45) continue
        const { color } = hit.object.geometry.attributes
        assert.ok(color.getX(hit.face.a) <= color.getZ(hit.face.a), [adult, simple, turn, down, across].join())
      }
    }
  }
})

test('the front overlap closes below the last button before a ray reaches the lining', () => {
  for (const fit of fits) for (const detail of details) {
    const { root, pivot } = belongings({ item:'coat', fit, detail })
    for (let drop = .395; drop <= .442; drop += .004) for (const offset of [-.004, 0, .004]) {
      const start = pivot.position.clone().add(new Vector3(1, -drop * (fit === 'adult' ? 1.85 : 1), offset))
      const [hit] = new Raycaster(start, new Vector3(-1, 0, 0)).intersectObject(root)
      assert.ok(hit.point.x > pivot.position.x + .02, [fit, detail, drop, offset].join())
    }
  }
})

test('camera glass stands clear of the lens and the socket recesses into the rail', () => {
  for (const lenses of [2,3]) {
    const { root, pivot } = belongings({ item:'phone', lenses })
    const start = new Vector3(.047, 1, lenses === 2 ? -.020 : -.021)
    const [glass, lens] = new Raycaster(start, new Vector3(0,-1,0)).intersectObject(root)
    const cover = glass.object.material[glass.face.materialIndex]
    assert.ok(cover.transparent && cover.opacity < .2)
    assert.equal(lens.object.material[lens.face.materialIndex].name, 'lens')
    assert.ok(glass.point.y > lens.point.y)
    const edge = z => new Raycaster(new Vector3(-1, pivot.position.y + .005, z), new Vector3(1,0,0))
      .intersectObject(root)[0].point.x
    assert.ok(Math.abs(edge(0) - edge(.006) - .005) < 1e-6)
  }
})

test('menu lettering and an optional lit screen survive GLB export', async () => {
  installCanvas()
  const menu = text => belongings({ item:'menu', text }).root
  const pixels = root => root.getObjectByName('menu').material.find(m => m.name === 'paper').map.image.data
  const printed = menu('MENY\nSoppa 85 kr')
  assert.deepEqual(pixels(menu()), pixels(menu(catalog.recipes.belongings.parameters.text.default)))
  const pixelsOther = pixels(menu('MENY\nSoppa 95 kr'))
  assert.ok(pixels(printed).some((c,i) => c !== pixelsOther[i]), 'price changes the ink')
  const phone = belongings({ item:'phone', lit:'yes', face:'up' }).root
  for (const root of [printed, phone]) {
    const bytes = await new GLTFExporter().parseAsync(root, { binary:true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    let found = false
    scene.traverse(m => {
      if (m.material?.name === 'paper' && m.material.map || m.name === 'Screen' && m.material.emissiveMap) found = true
    })
    assert.ok(found)
  }
  assert.throws(() => menu('x'.repeat(201)), RangeError)
  assert.throws(() => belongings({ item:'phone', lit:true }), RangeError)
})

test('the flap of the handbag lies on the front, in the proportions of the photographs', () => {
  for (const detail of details) {
    const { root } = belongings({ detail }), ray = new Raycaster(), hits = (from, to) => {
      ray.set(new Vector3(...from), new Vector3(...to))
      return ray.intersectObject(root, true)
    }
    // Through the flap and the front behind it: the flap is a hide thick, and there is no air between them.
    for (const x of [-.1, -.03, .06, .11]) for (const y of [.1, .13, .16]) {
      const [flap, front] = hits([x, y, 1], [0, 0, -1])
      assert.ok(front.distance - flap.distance > .001 && front.distance - flap.distance < .005, [detail, x, y].join())
    }
    // Its lower edge, as light falls past it from below: three quarters of the way down in the middle and less at the sides.
    const edge = x => { for (let y = .01; y < .19; y += .001) { const [a, b] = hits([x, y, 1], [0, 0, -1]); if (b && b.distance - a.distance < .01) return 1 - y / .199 } }
    assert.ok(Math.abs(edge(.03) - .75) < .03, edge(.03) + '')
    assert.ok(Math.abs(edge(.125) - .64) < .03, edge(.125) + '')
    // The side folds in at the top and is flat over the base.
    const side = y => .14 - hits([1, y, 0], [-1, 0, 0])[0].point.x
    assert.ok(side(.17) > .018 && side(.05) < .012, [side(.17), side(.05)].join())
  }
})

test('default mobile props stay within their original triangle budgets', () => {
  for (const [item, max] of Object.entries({ umbrella:564, menu:84, phone:378, coat:1459, handbag:620 })) {
    const { root } = belongings({ item, detail:'low' })
    let tris = 0
    root.traverse(m => { if (m.isMesh) tris += m.geometry.index.count / 3 })
    assert.ok(tris <= max, item)
  }
})

test('the six umbrella panels open around a fixed shaft, live and after export', async () => {
  installCanvas()
  assert.equal(umbrellaMotion(belongings().root), null)
  for (const detail of details) for (const [size, hanging] of [[.65, 'yes'], [1.35, 'no']]) {
    const { root } = belongings({ item: 'umbrella', detail, size, hanging, colour: 'sky' })
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    const bounds = object => new Box3().setFromObject(object, true)
    const both = [root, scene].map(model => {
      const grip = model.getObjectByName('Grip'), closed = bounds(model), start = grip.matrixWorld.clone()
      const part = model.getObjectByName('umbrella'), original = part.isMesh ? part : part.children[0]
      const geometry = original.geometry, motion = umbrellaMotion(model)
      for (const value of [-.01, 1.01, NaN, '1']) assert.throws(() => motion.set(value), RangeError)
      const widths = []
      for (const value of [.1, .5, 1, .5, 1]) {
        motion.set(value)
        const box = bounds(model), width = (box.max.x - box.min.x) / size
        widths.push(width)
        assert.ok(grip.matrixWorld.equals(start))
        const shaft = hanging === 'yes' ? 'y' : 'z'
        for (const end of ['min', 'max']) assert.ok(Math.abs(closed[end][shaft] - box[end][shaft]) < 1e-6)
        assert.ok(original.geometry.attributes.normal.array.every(Number.isFinite))
        const ribs = part.getObjectByName('Ribs')
        assert.ok(ribs.isInstancedMesh)
        // Each rib follows the polygon seams, inset just inside the cloth.
        const matrix = new Matrix4(), end = new Vector3(), cloth = new Vector3()
        const rows = (ribs.count - 1) / 6, columns = detail === 'low' ? 18 : 60
        for (let n = 0; n < 6; n++) for (let row = 0; row < rows - 1; row++) {
          ribs.getMatrixAt(n * rows + row, matrix)
          end.set(0, -.5, 0).applyMatrix4(matrix)
          cloth.fromBufferAttribute(original.geometry.attributes.position, row * (columns + 1) + n * columns / 6)
          assert.ok(end.y > cloth.y && Math.hypot(end.x, end.z) < Math.hypot(cloth.x, cloth.z))
          assert.ok(end.distanceTo(cloth) < .004)
        }
      }
      assert.ok(widths[0] < widths[1] && widths[1] < widths[2] && widths[2] > .8 && widths[2] < 1.02)
      assert.deepEqual(widths.slice(1, 3), widths.slice(3))
      motion.set(0)
      assert.equal(original.geometry, geometry)
      assert.ok(bounds(model).equals(closed))
      motion.set(.4)
      motion.dispose()
      assert.equal(original.geometry, geometry)
      assert.ok(!part.getObjectByName('Ribs'))
      return widths
    })
    assert.deepEqual(...both)
  }
})

test('the stripe on the napkin has a clean edge and follows each folded leaf', () => {
  for (const detail of ['high', 'low']) {
    const { root } = belongings({ item: 'napkin', detail }), edges = []
    root.updateMatrixWorld(true)
    root.traverse(mesh => {
      if (!mesh.isMesh) return
      const { position, color } = mesh.geometry.attributes, { index } = mesh.geometry
      const wine = i => color.getX(i) > 1.6 * color.getY(i)
      const a = new Vector3(), b = new Vector3()
      // Each side of a triangle from cloth to stripe is a step between the two colours.
      for (let i = 0; i < index.count; i += 3) for (const [j, k] of [[0, 1], [1, 2], [2, 0]]) {
        const [p, q] = [index.getX(i + j), index.getX(i + k)]
        if (wine(p) === wine(q)) continue
        a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q)
        edges.push(1000 * Math.abs(a.x - b.x))
      }
    })
    assert.ok(edges.length > 20)
    // A leaf turned by .03 radians shifts a little along a diagonal.
    assert.ok(Math.max(...edges) < 2.2, `${detail}: ${Math.max(...edges)} mm`)
  }
})
