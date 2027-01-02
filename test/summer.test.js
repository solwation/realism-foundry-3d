import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, CatmullRomCurve3, DataTexture, Vector3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { summer, summerParts } from '../src/summer.js'
import catalog from '../catalog.json' with { type: 'json' }

const box = root => new Box3().setFromObject(root, true)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

function cost(root) {
  let total = 0
  root.traverse(mesh => {
    if (!mesh.isMesh) return
    const { attributes, index } = mesh.geometry
    assert.ok(mesh.material.isMeshStandardMaterial)
    for (const attr of Object.values(attributes)) assert.ok(attr.array.every(Number.isFinite))
    assert.ok(attributes.color.array.every(c => c >= 0 && c <= 1))
    const n = new Vector3()
    for (let i = 0; i < attributes.normal.count; i++) near(n.fromBufferAttribute(attributes.normal, i).length(), 1)
    total += (index ?? attributes.position).count / 3
  })
  return total
}

for (const piece of catalog.recipes.summer.parameters.piece.enum) {
  test(piece + ' rests at zero, scales uniformly and uses fewer triangles on phones', () => {
    const { root } = summer({ piece })
    const bounds = box(root)
    near(bounds.min.y, 0)
    const scaled = box(summer({ piece, size: 2 }).root)
    near(scaled.min.y, 0)
    near(bounds.max.y * 2, scaled.max.y)
    const phone = summer({ piece, detail: 'low' }).root
    near(box(phone).min.y, 0)
    const low = cost(phone)
    assert.ok(low > 0 && low < cost(root))
  })
}

test('the 42 mm egg keeps its painted bands and the flag hoist carries a full texture', () => {
  const { root } = summer({ piece: 'egg' })
  near(box(root).max.y, .042)
  const { color } = root.children[0].geometry.attributes
  assert.ok(color.getY(0) < .5 && color.array.some(c => c > .9))
  const texture = new DataTexture()
  const flag = summer({ piece: 'flag', texture }).root.getObjectByName('Flag-1')
  assert.equal(flag.material.map, texture)
  assert.equal(flag.material.vertexColors, false)
  const { position, uv } = flag.geometry.attributes
  near(flag.position.y, .5 - 3 * .0035)
  near(position.getX(0), 0)
  near(position.getY(0), 0)
  for (let i = 0; i < uv.count; i++) near(uv.getX(i), position.getX(i) / .23)
  assert.equal(Math.max(...uv.array), 1)
  assert.equal(Math.min(...uv.array), 0)
})

test('custom strings keep the supplied 3D endpoints in metres at either scale', () => {
  const points = [[-1, 1, .2], [0, .8, .4], [.5, 1.2, .5]]
  for (const piece of ['garland', 'flags']) for (const size of [.5, 2]) {
    const { root } = summer({ piece, points, size })
    const mesh = root.children.find(m => m.material?.name === 'Leaves and paper')
    const p = mesh.geometry.attributes.position
    for (const end of [points[0], points.at(-1)]) {
      let nearest = Infinity
      for (let i = 0; i < p.count; i++) {
        const world = mesh.localToWorld(new Vector3().fromBufferAttribute(p, i))
        nearest = Math.min(nearest, world.distanceTo(new Vector3(...end)))
      }
      near(nearest, size * (piece === 'flags' ? .0012 : .028 * .68))
    }
  }
})

test('the saved maypole keeps both suspension pivots and the seeded flowers', async () => {
  const file = readFileSync(new URL('../examples/maypole.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(file).buffer, '')
  const { root } = summer()
  assert.equal(cost(scene), cost(root))
  const foliage = scene.getObjectByName('Left-ring').children.find(m => m.material.name === 'Leaves and paper')
  assert.equal(foliage.material.map.channel, 1)
  const { uv, uv1 } = foliage.geometry.attributes
  assert.ok(uv1.array.some(n => n > .9))
  for (let i = 0; i < uv.count; i++) {
    if (uv.getX(i) === .25) near(uv1.getX(i) + uv1.getY(i), 0)
  }
  const petals = scene.getObjectByName('Left-ring').children.find(m => m.material.name === 'Petals and fabric')
  assert.ok(petals.material.transmission > 0)
  assert.ok(petals.geometry.attributes.uv.array.includes(.75))
  for (const name of ['Left-ring', 'Right-ring']) {
    const ring = scene.getObjectByName(name)
    near(ring.position.y, .345 * .65)
    const a = root.getObjectByName(name).children[0].geometry.attributes.position
    const b = ring.children[0].geometry.attributes.position
    // Three.js revisions differ slightly in the last bits of transformed vertices.
    assert.equal(a.array.length, b.array.length)
    a.array.forEach((value, i) => near(value, b.array[i]))
  }
  assert.notDeepEqual(summer({ seed: 42 }).root.children[0].children[0].geometry.attributes.position.array,
    root.children[0].children[0].geometry.attributes.position.array)
})

test('leaves cover the maypole from every side at both levels', () => {
  for (const detail of ['high', 'low']) {
    const { root } = summer({ detail }), sides = Array.from({ length: 8 }, () => new Set())
    const { position } = root.children.find(m => m.name === 'Leaves and paper').geometry.attributes
    for (let i = 0; i < position.count; i++) {
      // The bare pole is 3.8 mm in radius, and the bar starts beside it.
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i), r = Math.hypot(x, z)
      if (r < .006 || r > .02 || Math.abs(y - .224) < .02) continue
      sides[Math.floor((Math.atan2(x, z) / (2 * Math.PI) + 1) * 8) % 8].add(Math.floor(y / .05))
    }
    // Seven lengths of 5 cm from foot to top: some leaf in nearly every one, on each of the eight sides.
    for (const lengths of sides) assert.ok(lengths.size >= 5, detail + ' ' + lengths.size)
  }
})

test('leaves cover the wreath in front, behind, inside and outside at both levels', () => {
  for (const detail of ['high', 'low']) {
    const { root } = summer({ piece: 'wreath', detail }), sides = Array.from({ length: 4 }, () => new Set())
    const { position } = root.children.find(m => m.name === 'Leaves and paper').geometry.attributes
    const ends = [0, 1].map(k => { const all = Array.from({ length: position.count }, (_, i) => position.getComponent(i, k)); return (Math.min(...all) + Math.max(...all)) / 2 })
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) - ends[0], y = position.getY(i) - ends[1], z = position.getZ(i) - root.getObjectByName('Tail-1').position.z + .012
      const out = Math.hypot(x, y) - .15
      if (Math.hypot(out, z) < .011) continue
      sides[Math.round(Math.atan2(out, z) / (Math.PI / 2) + 4) % 4].add(Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * 12) % 12)
    }
    // Twelve lengths round the ring.
    for (const lengths of sides) assert.ok(lengths.size >= 11, detail + ' ' + lengths.size)
  }
})

test('invalid summer choices and unsafe point lists are rejected', () => {
  for (const bad of [{ piece: 'tree' }, { size: 0 }, { seed: .1 }, { sag: .26 }, { detail: 'tiny' },
    { colour: 'missing' }, { texture: {} }, { points: [] }]) assert.throws(() => summer(bad), RangeError)
  for (const points of [[], [[0, 0, 0], [0, 0, 0]], [[0, NaN, 0], [0, 1, 0]], [[0, 0, 0], [15, 0, 0]]]) {
    assert.throws(() => summer({ piece: 'flags', points }), RangeError)
  }
})

test('the birch stems pass through the neck of the vase', () => {
  for (const detail of ['high', 'low']) {
    const { root } = summer({ piece: 'twigs', detail })
    const { attributes, index } = root.children.find(m => m.material.name === 'Leaves and paper').geometry
    const a = new Vector3(), b = new Vector3()
    let crossings = 0
    for (let i = 0; i < index.count; i++) {
      a.fromBufferAttribute(attributes.position, index.getX(i))
      b.fromBufferAttribute(attributes.position, index.getX(i % 3 === 2 ? i - 2 : i + 1))
      if (a.y >= .132 || b.y < .132) continue
      a.lerp(b, (.132 - a.y) / (b.y - a.y))
      assert.ok(Math.hypot(a.x, a.z) < .028)
      crossings++
    }
    assert.ok(crossings > 0)
  }
})

test('room batches keep the specified pivots, flag direction, colours and paper spacing', () => {
  const v = (x, y, z) => new Vector3(x, y, z)
  const parts = []
  const room = {
    compact: true, random: () => .5, flagColours: [0xff0000, 0x00ff00],
    place(g, material, colour) { parts.push({ g, material, colour }) },
    stem(points) { this.path = points },
  }
  const ends = [v(4, 2, -1), v(4, 2, 1)]
  summerParts.flagString(room, ends, 5, .1, v(0, 0, -1))
  assert.deepEqual(room.path, ends)
  assert.equal(parts.length, 5)
  const { position, color } = parts[0].g.attributes
  near(position.getX(0), 4)
  near(position.getY(0), 2)
  // Three.js versions sample arc length differently. The hoist is half a flag from its mount.
  const mount = new CatmullRomCurve3(ends).getPointAt(.1)
  near(position.getZ(0), mount.z + .05)
  assert.ok(position.getZ(2) < position.getZ(0))
  assert.deepEqual([...color.array.slice(0, 3)], [1, 0, 0])
  assert.ok(color.array.some((value, i) => i % 3 === 1 && value === 1))
  parts.length = 0
  summerParts.hangingEgg(room, ends[0], .6, 2, 1)
  parts[0].g.computeBoundingBox()
  near(parts[0].g.boundingBox.max.y, 2)
  near(parts[0].g.boundingBox.min.y, 1.4)
  parts.length = 0
  summerParts.paperGarland(room, ends, .026, 3, 1.25)
  assert.deepEqual(parts.slice(0, 3).map(p => p.colour), [0x2a6fbd, 0xe8752a, 0xd8321f])
})

test('all the twigs pass through the translated vase neck and taper to their tips', () => {
  const foot = new Vector3(-.5, 1.25, -1.34), p = new Vector3(), q = new Vector3()
  for (const compact of [true, false]) {
    const stems = []
    // The stems are the only tubes that start inside the vase.
    summerParts.easterTwigs({
      compact, random: () => .5, stem() { assert.fail('a twig of one thickness') },
      place(g) { if (g.type === 'TubeGeometry' && g.attributes.position.getY(0) < foot.y + .1) stems.push(g) },
    }, foot)
    assert.equal(stems.length, compact ? 11 : 14)
    for (const { attributes: { position }, parameters } of stems) {
      const n = parameters.radialSegments + 1, rings = position.count / n
      const ring = i => {
        q.set(0, 0, 0)
        for (let j = 0; j < n - 1; j++) q.add(p.fromBufferAttribute(position, i * n + j))
        return q.divideScalar(n - 1)
      }
      const radius = i => ring(i).distanceTo(p.fromBufferAttribute(position, i * n))
      assert.ok(radius(0) > .002 && radius(rings - 1) < .0013)
      for (let i = 1; i < rings; i++) {
        const a = ring(i - 1).clone(), b = ring(i), high = foot.y + .132
        if (a.y <= high && b.y > high) assert.ok(a.lerp(b, (high - a.y) / (b.y - a.y)).sub(foot).setY(0).length() < .026)
      }
    }
  }
})

test('a dyed feather is about half as wide as long, with a blunt end, and a tuft sprays to every side', () => {
  for (const compact of [true, false]) {
    let step = 0
    const plumes = [], at = new Vector3(1, 2, 3)
    summerParts.feathers({ compact, random: () => (step++ * 7 % 17) / 17, place(g) { plumes.push(g) } }, at, Math.PI / 2, 1, 0)
    const p = new Vector3(), tips = []
    for (const { attributes: { position } } of plumes) {
      const all = Array.from({ length: position.count }, (_, i) => p.fromBufferAttribute(position, i).clone())
      // Along the middle and straight across the widest row.
      const spine = compact ? [0, 2, 6] : [0, 3, 8, 13, 18, 23, 28], rows = compact ? [[4, 8]] : [[16, 20], [21, 25]]
      const long = spine.slice(1).reduce((sum, k, i) => sum + all[k].distanceTo(all[spine[i]]), 0) / (compact ? .82 : 1)
      const wide = Math.max(...rows.map(([a, b]) => all[a].distanceTo(all[b])))
      assert.ok(wide / long > .3 && wide / long < .68, `${wide / long}`)
      const end = compact ? all[9].distanceTo(all[12]) : all[26].distanceTo(all[30])
      assert.ok(end > .5 * wide, `end ${end / wide}`)
      for (const v of all) assert.ok(v.distanceTo(at) < .1)
      tips.push(all.at(compact ? -2 : -3).clone().sub(at))
    }
    assert.ok(tips.some(t => t.x < -.02) && tips.some(t => t.x > .02) && tips.some(t => t.z > .02))
  }
})

test('room eggs cost what they did and a table flag can fly along a wall', () => {
  const parts = []
  const room = {
    compact: false, eggDetail: 'room', random: () => .5,
    place(g) { parts.push(g) },
  }
  summerParts.paintedEgg(room, 0, 0, 0, 1, 0)
  assert.equal(parts[0].index.count + parts[1].index.count, 14 * 11 * 6)
  summerParts.tableFlag(room, 1, 4, 1, 2, .5, new Vector3(0, 0, 1))
  const flag = parts.at(-1)
  flag.computeBoundingBox()
  assert.ok(flag.boundingBox.max.x < 4.01)
  assert.ok(flag.boundingBox.max.z > 2.23)
})

test('both painted bands occupy full horizontal rings at every detail', () => {
  for (const [compact, eggDetail] of [[false], [true], [false, 'room'], [true, 'room']]) {
    const parts = []
    summerParts.paintedEgg({ compact, eggDetail, place: g => parts.push(g) }, 0, 0, 0, 1, 0)
    const [shell, band] = parts
    if (compact) assert.equal((shell.index.count + band.index.count) / 3, 198)
    const levels = g => new Set(Array.from(g.index.array, i => Math.round(g.attributes.position.getY(i) * 1e6)))
    const other = levels(shell)
    assert.deepEqual([...levels(band)].filter(y => other.has(y)).sort((a, b) => a - b), [12600, 17220, 22260, 26880])
  }
})

test('painted eggs are round at both ends at the light tiers', () => {
  for (const [compact, eggDetail] of [[true], [false, 'room'], [true, 'room']]) {
    const rows = new Map()
    summerParts.paintedEgg({ compact, eggDetail, place({ attributes: { position } }) {
      for (let i = 0; i < position.count; i++) rows.set(position.getY(i), Math.max(rows.get(position.getY(i)) ?? 0, Math.hypot(position.getX(i), position.getZ(i))))
    } }, 0, 0, 0, 1, 0)
    const half = [...rows].sort((a, b) => a[0] - b[0]).map(([y, r]) => [r, y])
    near(half.at(-1)[1], .042)
    // Across either pole to the other side, so a pointed end counts as a turn.
    const line = [[-half[1][0], half[1][1]], ...half, [-half.at(-2)[0], half.at(-2)[1]]]
    const way = line.slice(1).map(([r, y], i) => Math.atan2(y - line[i][1], r - line[i][0]))
    for (let i = 1; i < way.length; i++) {
      const turn = Math.abs(Math.atan2(Math.sin(way[i] - way[i - 1]), Math.cos(way[i] - way[i - 1]))) * 180 / Math.PI
      assert.ok(turn < 20, `${line[i][1]}: ${turn}`)
    }
  }
})

test('the wreath binds overlapping leaves of several lengths around the same ribbon mounts', () => {
  const lengths = [], anchors = []
  let step = 0
  summerParts.flowerRing({
    compact: false, random: () => (step++ % 17) / 17,
    place(g) {
      if (!g.userData.blade) return
      const { position } = g.attributes
      const tip = new Vector3().fromBufferAttribute(position, position.count / 2 - 1)
      lengths.push(tip.distanceTo(new Vector3().fromBufferAttribute(position, 0)))
    },
    suspend(name, at) { anchors.push([name, at]) },
  }, 0, 0, 0, 0, .15, 0)
  assert.ok(lengths.length > 100 && Math.max(...lengths) > 1.5 * Math.min(...lengths))
  assert.deepEqual(anchors.map(([name]) => name), ['Tail-1', 'Tail-2'])
  for (const [, at] of anchors) near(at.distanceTo(new Vector3(0, -.15, .012)), 0)
})

test('feathers fray along the edge and at the foot, end blunt, and the quill stays continuous', () => {
  const { root } = summer({ piece: 'twigs' })
  const { material } = root.children.find(m => m.material.name === 'Petals and fabric')
  const { width, height, data } = material.map.image
  const visible = (x, y) => data[(y * width + x) * 4 + 3] >= material.alphaTest * 255
  const filled = (x0, x1, y0, y1) => {
    let on = 0
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) on += visible(x, y)
    return on / (x1 - x0) / (y1 - y0)
  }
  let splits = 0
  for (let y = 1; y < height; y++) if (visible(6, y) !== visible(6, y - 1)) splits++
  assert.ok(splits > 12, `${splits} splits`)
  for (let y = 0; y < .85 * height; y++) assert.ok(visible(width / 2, y))
  const down = filled(0, width / 4, 0, Math.round(.12 * height)), vane = filled(0, width, Math.round(.4 * height), Math.round(.8 * height))
  assert.ok(down < .4 && vane > .72, `${down} ${vane}`)
})

test('the outline of a painted egg turns evenly, also at its bands', () => {
  const { root } = summer({ piece: 'egg' }), rows = new Map(), p = new Vector3()
  root.updateMatrixWorld(true)
  root.traverse(mesh => {
    if (!mesh.isMesh) return
    const { position } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
      const key = Math.round(p.y * 1e6)
      rows.set(key, Math.max(rows.get(key) ?? 0, Math.hypot(p.x, p.z)))
    }
  })
  const line = [...rows].sort((a, b) => a[0] - b[0]).map(([y, r]) => [r, y / 1e6])
  // Away from the small caps the outline never turns more than 12 degrees at once.
  for (let i = 1; i < line.length - 1; i++) {
    if (line[i][1] < .004 || line[i][1] > .038) continue
    const [a, b] = [0, 1].map(k => Math.atan2(line[i + k][1] - line[i + k - 1][1], line[i + k][0] - line[i + k - 1][0]))
    assert.ok(Math.abs(b - a) < 12 * Math.PI / 180, `${line[i][1]}: ${(b - a) * 180 / Math.PI}`)
  }
})
