import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Matrix4, Mesh, Vector3 } from 'three'
import { readFileSync } from 'node:fs'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DecorBatch, surface } from '../src/decor.js'
import { archCloth, hopCone, hopLeaf, lozenges, oktoberfest, oktoberfestParts, strand } from '../src/oktoberfest.js'
import catalog from '../catalog.json' with { type: 'json' }

function check(root) {
  let triangles = 0
  root.traverse(m => {
    if (!m.isMesh) return
    const { position, normal, color } = m.geometry.attributes
    for (const a of [position, normal, color]) assert.ok(a.array.every(Number.isFinite))
    assert.ok(m.material && color.count === position.count)
    triangles += m.geometry.index.count / 3
  })
  assert.ok(triangles > 0)
  return triangles
}
const box = root => new Box3().setFromObject(root, true)
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, a+' vs '+b)
for (const piece of catalog.recipes.oktoberfest.parameters.piece.enum) {
  test('Oktoberfest ' + piece + ' has a grounded base and lower phone cost', () => {
    const {root} = oktoberfest({piece})
    const small = oktoberfest({piece, detail:'low'}).root
    for (const r of [root,small]) near(box(r).min.y,0)
    assert.ok(check(root) > check(small))
    const larger = oktoberfest({piece, size:1.75, colour:'wine'}).root
    near(box(larger).max.y, box(root).max.y * 1.75)
  })
}

test('the stein lid turns on a pewter hinge whose strap stays on the handle', () => {
  for (const detail of ['high', 'low']) {
    const {root} = oktoberfest({piece:'stein', detail})
    const lid = root.getObjectByName('Lid'), strap = root.getObjectByName('Strap')
    assert.equal(strap.material, lid.material)
    assert.ok(check(strap) < check(lid))
    near(box(root).max.y,.205)
    near(box(root).min.y,0)
    // The axis lies outside the rim, clear of the clay.
    near(lid.position.x,.0555)
    near(lid.position.y,.1465)
    const still = box(strap), middle = still.getCenter(new Vector3())
    assert.ok(still.containsPoint(lid.position) && Math.abs(middle.z) < 1e-4)
    // Five rings side by side, the lid's between the strap's.
    const at = new Vector3(), rings = mesh => {
      const { position } = mesh.geometry.attributes, places = new Set()
      for (let i = 0; i < position.count; i++) {
        at.fromBufferAttribute(position, i).add(mesh.position).sub(lid.position)
        if (Math.hypot(at.x, at.y) < .0015 && Math.abs(at.z) < .0088) places.add(Math.round(at.z / .0036) + 0)
      }
      return [...places].sort((a, b) => a - b)
    }
    if (detail === 'high') assert.deepEqual([rings(strap), rings(lid)], [[-2, 0, 2], [-1, 1]])
    lid.rotation.z = -1
    assert.ok(box(root).max.y > .2)
    near(box(root).min.y,0)
    near(box(strap).max.y, still.max.y)
  }
})

test('custom cloth and hop supports retain room coordinates at any scale', () => {
  const points = [[1,2,-1],[1.6,1.9,-1.2],[2,2,-1.3]]
  for (const piece of ['hops','bunting']) for (const size of [.5,2]) {
    const {root} = oktoberfest({piece,points,size})
    const start = root.getObjectByName('Support').getWorldPosition(new Vector3())
    near(start.distanceTo(new Vector3(...points[0])),0)
    check(root)
  }
  for(const path of [[],[[0,0,0],[0,0,0]],[[0,0,0],[NaN,0,0]],[[1,0,0],[14,0,0]]])
    assert.throws(()=>oktoberfest({piece:'hops',points:path}), RangeError)
  assert.throws(()=>oktoberfest({piece:'heart',points}), RangeError)
})

test('seeded hops repeat and the saved stein retains its lid', async () => {
  const positions = options => oktoberfest(options).root.children[0].children[0].geometry.attributes.position.array
  const hops = {piece:'hops',seed:123}
  assert.deepEqual(positions(hops),positions(hops))
  assert.notDeepEqual(positions(hops),positions({...hops,seed:124}))
  const bytes = readFileSync(new URL('../examples/stein.glb',import.meta.url))
  const {scene} = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer,'')
  assert.ok(scene.getObjectByName('Lid'))
  near(box(scene).getSize(new Vector3()).y,box(oktoberfest().root).getSize(new Vector3()).y)
  near(box(scene).min.y,0)
})

// Measured fixtures from Beer Butler's oktoberfest-decor.ts (#108). Keep
// placements in the tests so any host can use the same parts elsewhere.
function room(compact) {
  const d = new DecorBatch(4328, compact)
  d.cloth = surface('Cloth', .78)
  d.foliage = surface('Hops', .83)
  return d
}
function batch(d) {
  for (const [material, parts] of d.parts) d.root.add(new Mesh(mergeGeometries(parts), material))
  return d.root
}

test('mount a folded arch, two pleated ends and tie greenery without moving the room origin', () => {
  for (const compact of [false, true]) {
    const d = room(compact), green = oktoberfestParts(d)
    const centre = new Vector3(0, 2.02, -1.15)
    const at = green.arch(centre)
    for (const side of [-1, 1]) {
      const t = side < 0 ? 1 : 0
      const tie = at(.5, t)
      near(tie.distanceTo(archCloth(.5, t).add(centre)), 0)
      near(tie.x, side * .7)
      near(tie.y, 2.02)
      green.tail([side * .632, 2.03, -1.155])
      const end = d.parts.get(d.cloth).at(-2).attributes.position
      const bounds = new Box3().setFromBufferAttribute(end)
      near(bounds.min.y, 1.765)
      near(bounds.max.y, 2.03)
      const tips = Array.from({length: end.count}, (_, i) => i).filter(i => end.getY(i) === bounds.min.y).map(i => end.getX(i))
      near(Math.max(...tips) - Math.min(...tips), .112)
      assert.ok(Array.from(end.array).some((n, i) => i % 3 === 1 && Math.abs(n - 1.8) < 1e-6))
      for (const roll of [-2.3, -1.4, -.5, .5, 1.4, 2.3]) green.leafAt(tie, 0, roll, .085)
      green.cluster(tie, 0, 4, .056)
    }
    const arch = Array.from({ length: 25 }, (_, i) => [.8 * Math.cos(i*Math.PI/24), 2.02 + .8 * Math.sin(i*Math.PI/24), -1.13])
    green.garland(arch, 0, { clusters: [.09, .2, .32, .5, .68, .8, .91] })
    green.dispose()
    const root = batch(d)
    assert.equal(root.children.length, 2)
    assert.ok(check(root))
    near(box(root).min.y, 1.765)
    assert.ok(box(root).max.z < -1)
  }
})

test('coarse bay and lounge runs can share a desktop batch, with counts and facing chosen per run', () => {
  const d = room(false), nearView = oktoberfestParts(d), far = oktoberfestParts(d, { detail:'low' })
  nearView.leafAt([1, 2, 0], 0, 0, .062)
  const parts = d.parts.get(d.foliage)
  const span = (at, sag) => Array.from({ length: 9 }, (_, i) => at(i/8, sag * Math.sin(Math.PI * i/8)))
  const bay = start => span((t, y) => [start + .6*t, 2.07-y, -1.185], .03)
  far.garland([...bay(.9), ...bay(1.5).slice(1)], 0, { leaf:.062, every:.06, clusters:[.03, .5, .97], cones:3, cone:.042 })
  // Two shoots, 20 leaves and three pairs of leaves with three stalks, bracts and cores each.
  assert.equal(parts.length, 1 + 2 + 20 + 3*(2 + 3*3))
  assert.ok(parts[3].attributes.position.count < parts[0].attributes.position.count)
  for (const side of [-1, 1]) {
    const before = parts.length
    const wall = span((t, y) => [side*4.36, 2.88-y, 2.1 + .92*t], .16)
    far.garland(wall, -side * Math.PI/2, { leaf:.085, every:.06, clusters:[.2, .5, .8], cones:2, cone:.056 })
    assert.equal(parts.length - before, 2 + 16 + 3*(2 + 2*3))
    const core = new Box3().setFromBufferAttribute(parts.at(-1).attributes.position)
    assert.ok(side * core.getCenter(new Vector3()).x < 4.34)
  }
  nearView.dispose()
  far.dispose()
  assert.equal(batch(d).children.length, 1)
  check(d.root)
})

test('bare tap stems and separately mounted clusters leave the serving gap, pulls and sign faces clear', () => {
  for (const compact of [false, true]) for (const side of [-1, 1]) {
    const d = room(compact), green = oktoberfestParts(d)
    const frame = new Matrix4().makeRotationY(-side*.09).scale(new Vector3().setScalar(.9)).setPosition(side*.68, 1.04, .38)
    const coil = (steps, turns, at) => Array.from({ length: steps+1 }, (_, i) => at(i/steps, i/steps*2*Math.PI*turns))
    green.stem(coil(28, 3, (t, a) => [-.33+.66*t, .242+.05*Math.cos(a), .05*Math.sin(a)-.01]), frame)
    green.stem(coil(12, 2, (t, a) => [.055*Math.cos(a), .2-.165*t, .055*Math.sin(a)]), frame)
    assert.equal(d.parts.get(d.foliage).length, 2)
    for (const [i, x] of [-.335, -.107, .107, .335].entries()) {
      const inner = i === (side > 0 ? 0 : 3)
      const lx = inner ? x * .8 : x
      for (const roll of [-1.05, 0, 1.05]) if (roll || i%2) green.leafAt([lx + .012*Math.sign(roll), .2, .02], 0, roll, .07, frame)
      green.cluster([lx, .196, .03], 0, !inner && Math.abs(x) > .3 ? 3 : 2, .046, frame)
    }
    green.dispose()
    const mesh = batch(d).children[0]
    const positions = mesh.geometry.attributes.position
    const inverse = frame.clone().invert(), p = new Vector3()
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i)
      assert.ok(side * p.x > .34)
      p.applyMatrix4(inverse)
      assert.ok(p.y < .31)
      if (p.z > .069) for (const x of [-.214, 0, .214]) assert.ok(Math.hypot((p.x-x)/.099, (p.y-.247)/.0733) >= 1)
    }
  }
})

test('inspect unbatched festival geometry and reject unsafe part settings before placement', () => {
  const d = room(false), green = oktoberfestParts(d)
  const path = [new Vector3(), new Vector3(1, 0, 0)]
  const {blue,white} = lozenges(archCloth, 3, 25, new Vector3(0, 0, 1), false)
  assert.equal(blue.attributes.position.count, white.attributes.position.count)
  assert.ok(hopLeaf(false).attributes.position.count > hopLeaf(true).attributes.position.count)
  assert.ok(hopCone(false).bracts.attributes.position.count > hopCone(true).bracts.attributes.position.count)
  assert.equal(strand(path, () => .003, 5, 3).index.count, 90)
  assert.throws(() => oktoberfestParts(d, {detail:'other'}), RangeError)
  for (const options of [{every:0}, {clusters:[1.1]}, {clusters:[NaN]}, {cones:1.2}, {leaf:0}, {cone:-1}])
    assert.throws(() => green.garland(path, 0, options), RangeError)
  assert.throws(() => green.stem([path[0], path[0]]), RangeError)
  assert.throws(() => green.leafAt(path[0], 0, 0, .05, new Matrix4().makeScale(0,0,0)), RangeError)
  assert.throws(() => green.cluster(path[1], 0, Infinity, .08), RangeError)
  assert.throws(() => green.tail(path[0], {half:0}), RangeError)
  assert.equal(d.parts.size, 0)
  green.dispose()
})

test('the cobalt diamonds are part of the wall and the hinge sits on the lid axis', () => {
  for (const detail of ['low', 'high']) {
    const { root } = oktoberfest({ detail })
    const lid = root.getObjectByName('Lid'), body = root.getObjectByName('Glaze'), strap = root.getObjectByName('Strap')
    const p = body.geometry.attributes.position, pin = lid.position
    let inset = 0, width = 0
    for (let i = 0; i < p.count; i++) {
      const { x, y, z } = new Vector3().fromBufferAttribute(p, i)
      if (Math.abs(y - .061) < 1e-6) {
        const radius = Math.hypot(x, z)
        if (radius < .047) inset++
        assert.ok(radius < .0473)
      }
      if (Math.abs(y - .047) < 1e-6) width++
    }
    const held = strap.geometry.attributes.position
    const ends = Array.from({ length: held.count }, (_, i) => new Vector3().fromBufferAttribute(held, i).add(strap.position).sub(pin))
      .filter(v => Math.hypot(v.x, v.y) < 1e-6 && Math.abs(v.z) > .0088)
    assert.ok(ends.length >= 2 && inset > 0 && width > inset)
    const start = lid.getWorldPosition(new Vector3())
    lid.rotation.z = -1
    near(lid.getWorldPosition(new Vector3()).distanceTo(start), 0)
    if (detail === 'low') assert.ok(check(root) <= 1100)
  }
})

test('hop lobes have no folded-back teeth and each cone hangs longer than it is wide', () => {
  for (const coarse of [true, false]) {
    const blade = hopLeaf(coarse), { position, normal } = blade.attributes
    for (let i = 0; i < blade.index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(j => new Vector3().fromBufferAttribute(position, blade.index.getX(i+j)))
      const face = b.sub(a).cross(c.sub(a))
      assert.ok(face.dot(new Vector3().fromBufferAttribute(normal, blade.index.getX(i))) > 0)
    }
    const reach = (from, to) => Math.max(...Array.from({ length: position.count }, (_, i) =>
      -position.getY(i) >= from && -position.getY(i) < to ? position.getX(i) : 0))
    assert.ok(reach(.48, .53) > 1.8*reach(.6, .7))
    assert.ok(reach(.48, .53) > 1.3*reach(.15, .25))
    assert.ok(reach(1, 2) < .1)
    const { bracts } = hopCone(coarse), bounds = new Box3().setFromBufferAttribute(bracts.attributes.position)
    const size = bounds.getSize(new Vector3())
    assert.ok(size.y > 1.25*size.x && bounds.max.y < .06)
  }
})

test('a hop leaf has broad toothed lobes with narrow cuts, and a cone blunt scales', () => {
  for (const coarse of [true, false]) {
    const { position } = hopLeaf(coarse).attributes, at = Array.from({ length: position.count }, (_, i) => [Math.abs(position.getX(i)), -position.getY(i)])
    const widest = (from, to) => Math.max(...at.filter(([, y]) => y >= from && y < to).map(([x]) => x))
    const wide = 2*widest(-1, 2), long = Math.max(...at.map(p => p[1])) - Math.min(...at.map(p => p[1]))
    assert.ok(wide > 1.15*long && wide < 1.4*long, 'the leaf is ' + wide/long + ' as wide as long')
    // The middle lobe was .38 of the leaf in the photographs, and the cut above it is narrower than the lobe.
    const lobe = 2*widest(.7, .85)/wide, cut = 2*Math.min(...at.filter(([x, y]) => x > .15 && y > .34 && y < .46).map(([x]) => x))/wide
    assert.ok(lobe > .33 && lobe < .43 && cut < lobe - .03, `lobe ${lobe}, cut ${cut}`)
    // Scales end blunt: what lies lowest on one is a good part of its width.
    const g = hopCone(coarse).bracts.attributes.position, each = coarse ? 6 : 7, angle = i => Math.atan2(g.getX(i), g.getZ(i))
    const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
    if (!coarse) for (let i = 0; i < g.count; i += each) assert.ok(turn(angle(i + 5), angle(i + 6)) > .6*turn(angle(i + 1), angle(i + 2)) && g.getY(i + 5) - g.getY(i + 4) < .05)
  }
  // Teeth stand out from the points that the far leaf joins with straight lines.
  const rim = coarse => { const { position, normal } = hopLeaf(coarse).attributes; return Array.from({ length: position.count }, (_, i) => i).filter(i => normal.getZ(i) > 0 && position.getX(i) > 0).length }
  assert.ok(rim(false) >= rim(true) + 24, `${rim(false)} points on half a near leaf and ${rim(true)} on a far one`)
})
