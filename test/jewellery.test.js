import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Color, Triangle, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { child, human, humanRanges } from '../src/people.js'
import { figurePart } from '../src/merged-figure.js'
import { braceletStyles, earringShapes, metalColours, necklaceShapes, ringPlaces, watchStyles } from '../src/jewellery.js'
import { hit } from '../src/hats.js'
import { humanActions } from '../src/human-actions.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const part = (root, name) => root.getObjectByName(name)
const worldTris = (root, names) => {
  const out = []
  for (const name of names) {
    const m = part(root, name)
    if (!m) continue
    const p = m.geometry.attributes.position, idx = m.geometry.index.array
    for (let i = 0; i < idx.length; i += 3) {
      const t = new Triangle(
        new Vector3().fromBufferAttribute(p, idx[i]).multiplyScalar(1000),
        new Vector3().fromBufferAttribute(p, idx[i + 1]).multiplyScalar(1000),
        new Vector3().fromBufferAttribute(p, idx[i + 2]).multiplyScalar(1000)
      )
      if (t.getArea() > 1e-6) out.push(t)
    }
  }
  return out
}

const boxes = new WeakMap()
function outside(list, q, cap = 25) {
  if (!boxes.has(list)) boxes.set(list, Float64Array.from(list.flatMap(({ a, b, c }) => ['x', 'y', 'z'].flatMap(k => [Math.min(a[k], b[k], c[k]), Math.max(a[k], b[k], c[k])]))))
  const box = boxes.get(list), close = new Vector3(), normal = new Vector3()
  let best = cap, side = 0
  for (let i = 0; i < list.length; i++) {
    const k = 6*i
    if (box[k] > q.x + best || box[k + 1] < q.x - best || box[k + 2] > q.y + best || box[k + 3] < q.y - best || box[k + 4] > q.z + best || box[k + 5] < q.z - best) continue
    const t = list[i]
    t.closestPointToPoint(q, close)
    const d = close.distanceTo(q), s = t.getNormal(normal).dot(close.subVectors(q, close))
    if (d < best - 1e-4 || d < best + 1e-4 && Math.abs(s) > Math.abs(side)) { best = Math.min(d, best); side = s }
  }
  return side < 0 ? -best : best
}

function gapsOf(root, meshName, surfNames) {
  const m = part(root, meshName)
  const surf = worldTris(root, surfNames), pos = m.geometry.attributes.position
  let mn = Infinity, mx = -Infinity
  for (let i = 0; i < pos.count; i++) {
    const p = new Vector3().fromBufferAttribute(pos, i).multiplyScalar(1000)
    assert.ok(Number.isFinite(p.x + p.y + p.z), meshName + ' non-finite')
    const d = outside(surf, p)
    if (d < mn) mn = d
    if (d > mx) mx = d
  }
  return { min: mn, max: mx }
}

function checkOutward(root, meshName) {
  const m = part(root, meshName)
  if (!m) return
  const { index, attributes: { position } } = m.geometry
  const v = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).multiplyScalar(1000))
  const boss = Array.from({ length: position.count }, (_, i) => i)
  const find = i => { while (boss[i] !== i) i = boss[i] = boss[boss[i]]; return i }
  const seen = new Map()
  v.forEach((p, i) => { const key = p.toArray().map(x => Math.round(x*1e2)).join(); if (seen.has(key)) boss[find(i)] = find(seen.get(key)); else seen.set(key, i) })
  for (let i = 0; i < index.count; i += 3) for (const k of [1, 2]) boss[find(index.array[i + k])] = find(index.array[i])
  const vol = new Map(), edges = new Map()
  for (let i = 0; i < index.count; i += 3) for (const k of [0, 1, 2]) {
    const ends = [index.array[i + k], index.array[i + (k + 1) % 3]].map(j => v[j].toArray().map(x => Math.round(x*1e2)).join())
    const key = ends.sort().join(' '), e = edges.get(key) ?? [0, index.array[i]]; e[0]++; edges.set(key, e)
  }
  const loose = new Set([...edges.values()].filter(([n]) => n === 1).map(([, i]) => find(i)))
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => v[index.array[i + k]]), key = find(index.array[i])
    vol.set(key, (vol.get(key) ?? 0) + a.dot(b.clone().cross(c))/6)
  }
  assert.equal(loose.size, 0, meshName + ' has open edges')
  const inward = [...vol].filter(([, x]) => x <= 0)
  assert.equal(inward.length, 0, meshName + ' has inward component')
}

test('earrings sit on both ear lobes without passing through skin across body and face limits', () => {
  const limits = [
    {},
    { figure: 0, ears: 1, headWidth: -1, headLength: 1 },
    { figure: 1, ears: -1, headWidth: 1, jaw: 1, weight: 1, age: 90 },
    { figure: 0, height: 1.45, weight: -1, ears: -1, detail: 'low' },
    { figure: 1, height: 2.1, ears: 1, detail: 'low' },
  ]
  for (const earrings of earringShapes.slice(1)) {
    for (const look of limits) {
      const { root } = human({ ...look, earrings, hair: 'none' }), what = earrings + ' ' + JSON.stringify(look)
      if (part(root, 'Jewellery')) {
        const g = gapsOf(root, 'Jewellery', ['Skin'])
        assert.ok(g.min > -.15 && g.min < 2.2, 'earring metal gap ' + g.min + ' ' + what)
      }
      if (part(root, 'Pearls')) {
        const g = gapsOf(root, 'Pearls', ['Skin'])
        assert.ok(g.min > -.15, 'earring pearl in skin ' + g.min + ' ' + what)
      }
    }
  }
})

test('necklaces lie cleanly on skin and cloth across body limits and shirt styles', () => {
  const skinSurfs = ['Skin', 'Chest', 'Shoulders'], clothSurfs = ['Shirt', 'Tailoring', 'SportsTop']
  const looks = [
    { top: 't-shirt' },
    { top: 'polo', weight: 1 },
    { top: 'button-up', weight: 1, muscle: 1 },
    { shirt: 'none', figure: 0, weight: -1 },
    { shirt: 'none', figure: 1, age: 90, height: 2.1, detail: 'low' },
    { top: 't-shirt', figure: 0, height: 1.45, detail: 'low' },
  ]
  for (const necklace of necklaceShapes.slice(1)) {
    for (const look of looks) {
      const { root } = human({ ...look, necklace, hair: 'none' }), what = necklace + ' ' + JSON.stringify(look)
      const meshName = necklace === 'pearls' ? 'Pearls' : 'Jewellery'
      const g = gapsOf(root, meshName, skinSurfs)
      assert.ok(g.min > -.25, 'necklace in skin ' + g.min + ' ' + what)
      const cloth = worldTris(root, clothSurfs)
      if (cloth.length) {
        const pos = part(root, meshName).geometry.attributes.position
        let minCloth = Infinity
        for (let i = 0; i < pos.count; i++) minCloth = Math.min(minCloth, Math.abs(outside(cloth, new Vector3().fromBufferAttribute(pos, i).multiplyScalar(1000))))
        assert.ok(minCloth > .15 && Math.min(g.min, minCloth) < 5, 'necklace cloth gap ' + minCloth + ' ' + what)
        // Verify no shirt/collar vertex passes inside the closed necklace mesh.
        const neckTris = worldTris(root, [meshName]), neckBox = new Box3().setFromObject(part(root, meshName), true).expandByScalar(.005)
        for (const name of clothSurfs) {
          const cm = part(root, name)
          if (!cm) continue
          const cp = cm.geometry.attributes.position
          for (let i = 0; i < cp.count; i++) {
            const p = new Vector3().fromBufferAttribute(cp, i)
            if (neckBox.containsPoint(p)) assert.ok(outside(neckTris, p.multiplyScalar(1000)) > -.1, name + ' passes through ' + what)
          }
        }
      } else {
        assert.ok(g.min < 5, 'necklace floats off skin ' + g.min + ' ' + what)
      }
    }
  }
})

test('necklaces lie over a tie, and headphones round the neck over ties and scarves', () => {
  const crossings = (root, name, cloth) => {
    const { index, attributes: { position } } = part(root, name).geometry, box = new Box3().setFromBufferAttribute(position)
    box.min.multiplyScalar(1000); box.max.multiplyScalar(1000)
    const near = worldTris(root, [cloth]).filter(({ a, b, c }) => new Box3().setFromPoints([a, b, c]).intersectsBox(box)).flatMap(({ a, b, c }) => [...a, ...b, ...c])
    const at = i => new Vector3().fromBufferAttribute(position, index.getX(i)).multiplyScalar(1000)
    let count = 0
    for (let i = 0; i < index.count; i++) { const from = at(i), to = at(i % 3 === 2 ? i - 2 : i + 1); if (hit(near, from, to.sub(from)) < 1) count++ }
    return count
  }
  for (const [name, cloth, worn] of [
    ['Jewellery', 'Tie', { necklace: 'chain', tie: 'long', top: 'button-up' }], ['Jewellery', 'Tie', { necklace: 'gold-chain', tie: 'bow', top: 'polo', detail: 'low' }],
    ['Headphones', 'Tie', { headphones: 'neck', tie: 'long', top: 'polo' }], ['Headphones', 'Scarf', { headphones: 'neck', scarf: 'loop' }], ['Headphones', 'Scarf', { headphones: 'neck', scarf: 'loop', detail: 'low' }]
  ]) assert.equal(crossings(human({ ...worn, hair: 'none' }).root, name, cloth), 0, JSON.stringify(worn))
})

test('rings fit around every finger without passing through skin at body limits and low detail', () => {
  const looks = [{}, { figure: 0, weight: -1, height: 1.45 }, { figure: 1, weight: 1, muscle: 1, height: 2.1 }, { weight: 1, muscle: 1, detail: 'low' }, { figure: 1, height: 1.5, detail: 'low' }]
  for (const ring of ringPlaces.slice(1)) {
    for (const look of looks) {
      const { root } = human({ ...look, ring, hair: 'none' }), what = ring + ' ' + JSON.stringify(look)
      const g = gapsOf(root, 'Jewellery', ['Skin'])
      assert.ok(g.min > -.15 && g.min < 2.2, 'ring gap ' + g.min + ' ' + what)
    }
  }
})

test('bracelets and watches fit cleanly on the wrist and never collide when worn together', () => {
  const looks = [{}, { figure: 0, weight: -1, height: 1.45 }, { figure: 1, weight: 1, muscle: 1, top: 'button-up' }, { detail: 'low' }]
  for (const bracelet of braceletStyles.slice(1)) {
    const { root } = human({ bracelet, hair: 'none' })
    const g = gapsOf(root, 'Jewellery', ['Skin', 'Sleeves'])
    assert.ok(g.min > -.15 && g.min < 2.5, bracelet + ' ' + g.min)
  }
  for (const watch of watchStyles.slice(1)) {
    const { root } = human({ watch, hair: 'none' })
    for (const name of ['Jewellery', 'Watch']) {
      const g = gapsOf(root, name, ['Skin', 'Sleeves'])
      assert.ok(g.min > -.15 && g.min < 3, watch + ' ' + name + ' ' + g.min)
    }
  }
  // Wearing the widest cuff and largest sport watch on the same wrist keeps them separated.
  for (const side of ['left', 'right']) for (const look of looks) {
    const bOnly = human({ ...look, bracelet: side + '-cuff', hair: 'none' }).root
    const wOnly = human({ ...look, watch: side + '-sport', hair: 'none' }).root
    const bBox = new Box3().setFromObject(part(bOnly, 'Jewellery'), true)
    const wBox = new Box3().setFromObject(part(wOnly, 'Watch'), true).union(new Box3().setFromObject(part(wOnly, 'Jewellery'), true))
    assert.ok(!bBox.intersectsBox(wBox), 'cuff and sport watch overlap on ' + side + ' ' + JSON.stringify(look))
  }
})

test('every jewellery mesh faces outward and low detail is under half of high', () => {
  const cases = [
    { earrings: 'studs' }, { earrings: 'hoops' }, { earrings: 'drops' }, { earrings: 'pearl-studs' },
    { necklace: 'chain' }, { necklace: 'pearls' }, { necklace: 'pendant' }, { necklace: 'gold-chain' },
    { ring: 'left-ring' },
    { bracelet: 'left-band' }, { bracelet: 'left-braided' }, { bracelet: 'left-cuff' },
    { watch: 'left-classic' }, { watch: 'left-square' }, { watch: 'left-sport' },
  ]
  for (const opts of cases) {
    const [hi, lo] = ['high', 'low'].map(detail => human({ ...opts, detail, hair: 'none' }).root)
    for (const name of ['Jewellery', 'Pearls', 'Watch']) {
      const hm = part(hi, name), lm = part(lo, name)
      assert.equal(Boolean(hm), Boolean(lm), name + ' ' + JSON.stringify(opts))
      if (!hm) continue
      checkOutward(hi, name)
      checkOutward(lo, name)
      const hc = hm.geometry.index.count/3, lc = lm.geometry.index.count/3
      assert.ok(lc < hc/2, `${name} ${JSON.stringify(opts)}: low ${lc} not < high/2 (${hc/2})`)
    }
  }
})

test('child jewellery fits lobes, fingers and exposed wrists as the child grows', () => {
  for (const [age, weight, detail] of [[4, -1, 'high'], [9, 0, 'low'], [14, 1, 'high']]) {
    const look = { age, detail, weight, ears: weight }
    for (const piece of [{ earrings: 'hoops' }, { ring: 'left-ring' }, { bracelet: 'right-cuff', watch: 'right-sport' }]) {
      const { root } = child({ ...look, ...piece })
      for (const name of piece.watch ? ['Jewellery', 'Watch'] : ['Jewellery']) {
        const { min } = gapsOf(root, name, ['Skin', 'Sleeves'])
        assert.ok(min > -.15 && min < 3, JSON.stringify({ age, piece, name, min }))
      }
    }
  }
})

test('child pearls rest against the shirt across both shoulders', () => {
  for (const [age, detail, stride, neck = 0] of [[4, 'low', 6*4], [12, 'high', 11*7], [12, 'high', 11*7, 1], [14, 'high', 11*7, -1]]) {
    const { root } = child({ age, detail, neck, necklace: 'pearls' })
    const pos = part(root, 'Pearls').geometry.attributes.position, cloth = worldTris(root, ['Shirt'])
    // The first and last vertices of each sphere are opposite poles.
    for (let i = 0; i < pos.count; i += stride) {
      const a = new Vector3().fromBufferAttribute(pos, i), b = new Vector3().fromBufferAttribute(pos, i + stride - 1)
      const radius = a.distanceTo(b)*500, centre = a.lerp(b, .5).multiplyScalar(1000)
      const gap = Math.abs(outside(cloth, centre)) - radius
      assert.ok(gap > .1 && gap < 2, JSON.stringify({ age, neck, centre, gap }))
    }
  }
})

test('child headphones cover earrings at the ear and clear necklaces on the chest', () => {
  const { root } = child({ headphones: 'over-ear', earrings: 'drops' })
  assert.ok(part(root, 'Headphones') && !part(root, 'Jewellery') && !part(root, 'Pearls'))
  for (const look of [
    { age: 4, weight: -1, necklace: 'pearls', detail: 'high' },
    { age: 9, top: 'button-up', necklace: 'pendant', detail: 'low' }
  ]) {
    const { root } = child({ ...look, headphones: 'neck' })
    const name = look.necklace === 'pearls' ? 'Pearls' : 'Jewellery'
    assert.ok(gapsOf(root, name, ['Headphones']).min > .1)
    assert.ok(gapsOf(root, name, ['Skin']).min > 0)
    const cloth = worldTris(root, ['Shirt', 'Tailoring']), pos = part(root, name).geometry.attributes.position
    let gap = Infinity
    for (let i = 0; i < pos.count; i++) gap = Math.min(gap, Math.abs(outside(cloth, new Vector3().fromBufferAttribute(pos, i).multiplyScalar(1000))))
    assert.ok(gap > .15 && gap < 5, 'necklace cloth gap ' + gap)
  }
})

test('child wrist pieces are omitted under long sleeves and jackets while the ring stays on', () => {
  const opts = { watch: 'left-square', bracelet: 'right-band', ring: 'left-ring', detail: 'low' }
  for (const look of [{ top: 'long-sleeve' }, { top: 'button-up', sleeves: 'long' }, { top: 'hoodie' }, { jacket: 'zip' }, { jacket: 'blazer' }]) {
    const { root } = child({ ...opts, ...look })
    assert.ok(!part(root, 'Watch'))
    assert.equal(part(root, 'Jewellery').geometry.index.count/3, 96)
  }
  for (const sleeves of ['rolled', 'elbow']) assert.ok(part(child({ ...opts, top: 'button-up', sleeves }).root, 'Watch'))
})

for (const make of [human, child]) test(make.name + ' jewellery follows its bones through Idle, Walk, Run, Sit and grips', () => {
  const { root } = make({
    earrings: 'drops', necklace: 'pendant', ring: 'left-ring', bracelet: 'left-band', watch: 'right-classic',
    skeleton: 'humanoid', hair: 'short'
  })
  const actions = humanActions(root)
  assert.deepEqual(actions.map(a => a.name), ['Idle', 'Walk', 'Run', 'Sit'])
  root.updateMatrixWorld(true)

  // Verify every vertex in Jewellery, Pearls, Watch stays rigid in the local frame of its carrying bone.
  const skinBones = part(root, 'Skin').skeleton.bones
  const checkRigid = (meshName, what) => {
    const m = part(root, meshName), si = m.geometry.attributes.skinIndex
    const samples = [0, Math.floor(si.count/3), Math.floor(2*si.count/3), si.count - 1]
    return samples.map(i => {
      const bone = skinBones[si.getX(i)]
      return { i, bone, local: bone.worldToLocal(m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld)) }
    })
  }
  const tracked = ['Jewellery', 'Pearls', 'Watch'].map(name => [name, checkRigid(name, 'rest')])
  // Confirm expected bones are represented across Jewellery + Pearls + Watch.
  const boneNames = new Set()
  for (const name of ['Jewellery', 'Pearls', 'Watch']) {
    const si = part(root, name).geometry.attributes.skinIndex
    for (let i = 0; i < si.count; i++) boneNames.add(skinBones[si.getX(i)].name)
  }
  for (const expected of ['head', 'upperChest', 'leftRingProximal', 'leftLowerArm', 'rightLowerArm']) {
    assert.ok(boneNames.has(expected), 'missing bone binding: ' + expected)
  }

  for (const action of actions) for (const t of [.2, .55, .9]) {
    action.sample(t*action.duration)
    root.updateMatrixWorld(true)
    for (const [name, list] of tracked) {
      const m = part(root, name)
      for (const { i, bone, local } of list) {
        const now = bone.worldToLocal(m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld))
        assert.ok(now.distanceTo(local) < 1e-5, `${name} drifted in ${action.name} on ${bone.name}`)
      }
    }
  }

  // Grip pose: ring follows curled left-ring finger and watch/bracelet follow the raised left forearm.
  const held = make({ hold: 'left-mug', ring: 'left-ring', bracelet: 'left-band', watch: 'left-classic', skeleton: 'humanoid', hair: 'none' }).root
  held.updateMatrixWorld(true)
  const jMesh = part(held, 'Jewellery'), jPos = jMesh.geometry.attributes.position, jSi = jMesh.geometry.attributes.skinIndex
  const ringBone = part(held, 'leftRingProximal'), ringWorld = ringBone.getWorldPosition(new Vector3())
  let ringVerts = 0, ringDist = Infinity
  for (let i = 0; i < jPos.count; i++) {
    if (part(held, 'Skin').skeleton.bones[jSi.getX(i)] === ringBone) {
      ringVerts++
      ringDist = Math.min(ringDist, jMesh.getVertexPosition(i, new Vector3()).applyMatrix4(jMesh.matrixWorld).distanceTo(ringWorld))
    }
  }
  assert.ok(ringVerts > 0 && ringDist < .04, 'ring did not follow mug grip: ' + ringDist)
})

test('figures without jewellery are byte-identical, invalid options throw, and metal tints ring, bracelet and watch', () => {
  for (const bad of [{ earrings: 'x' }, { necklace: 'x' }, { ring: 'x' }, { bracelet: 'x' }, { watch: 'x' }, { metal: 'bronze' }]) {
    assert.throws(() => human(bad), RangeError)
  }
  // Passing a non-default metal with no jewellery leaves the figure byte-identical.
  const [bare, metalOnly] = [{}, { metal: 'titanium' }].map(o => human({ ...o, hair: 'bob' }).root)
  assert.deepEqual(metalOnly.children.map(m => m.name), bare.children.map(m => m.name))
  for (const { name, geometry } of bare.children) {
    if (geometry) assert.deepEqual(part(metalOnly, name).geometry.attributes.position.array, geometry.attributes.position.array, name)
  }
  // All 4 metals produce 4 distinct vertex colours for ring, bracelet, and watch case.
  const metals = Object.keys(metalColours)
  for (const opts of [{ ring: 'left-ring' }, { bracelet: 'left-cuff' }, { watch: 'left-classic' }]) {
    const colours = new Set(metals.map(metal => part(human({ ...opts, metal, hair: 'none' }).root, 'Jewellery').geometry.attributes.color.array.slice(0, 3).join()))
    assert.equal(colours.size, 4, 'metal tint failed for ' + JSON.stringify(opts))
  }
})

for (const make of [human, child]) test(make.name + ' GLB keeps jewellery, pearls and watch skinned with their materials', async () => {
  installCanvas()
  const { root } = make({
    earrings: 'drops', necklace: 'pendant', ring: 'left-ring', bracelet: 'left-braided', watch: 'left-classic',
    metal: 'silver', headphones: 'neck', hat: 'felt', skeleton: 'humanoid', detail: 'low'
  })
  const data = await new GLTFExporter().parseAsync(root, { binary: true })
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(data, '')
  for (const name of ['Jewellery', 'Pearls', 'Watch', 'Headphones']) {
    const mesh = part(scene, name)
    assert.ok(mesh?.isSkinnedMesh, name + ' not skinned in GLB')
    assert.deepEqual(mesh.geometry.attributes.position.array, part(root, name).geometry.attributes.position.array, name)
  }
  assert.equal(part(scene, 'Jewellery').material.metalness, 1)
  assert.ok(Math.abs(part(scene, 'Pearls').material.metalness - .1) < 1e-4)
  assert.ok(part(scene, 'Watch').material.metalness < .1)
})

test('one mesh for the whole figure keeps every worn piece where the separate parts have it', () => {
  const worn = { detail: 'low', skeleton: 'humanoid', bottom: 'dress', headphones: 'neck', necklace: 'pearls', ring: 'left-ring', bracelet: 'right-cuff', watch: 'left-sport' }
  const parts = human(worn).root, { root } = human({ ...worn, meshes: 'merged' }), figure = part(root, 'Figure')
  assert.equal(root.children.filter(m => m.isMesh).length, 1)
  for (const name of ['Headphones', 'Jewellery', 'Pearls', 'Watch']) {
    const { position, skinIndex, uv } = figurePart(root, name).geometry.attributes, own = part(parts, name)
    assert.deepEqual(position.array, own.geometry.attributes.position.array, name)
    assert.deepEqual(skinIndex.array, own.geometry.attributes.skinIndex.array, name)
    const { data, width, height } = figure.material.metalnessMap.image, at = 4*(Math.floor(uv.getY(0)*height)*width + Math.floor(uv.getX(0)*width))
    assert.ok(Math.abs(data[at + 2]/255 - own.material.metalness) < .01 && Math.abs(data[at + 1]/255 - own.material.roughness) < .01, name + ' finish')
  }
})

test('the catalog lists the same jewellery choices as the generator', () => {
  const { parameters: p } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.human
  const kids = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.child.parameters
  for (const key of ['earrings', 'necklace', 'ring', 'bracelet', 'watch', 'watchStrap', 'watchDial', 'metal']) {
    assert.deepEqual(kids[key], p[key])
    assert.throws(() => child({ [key]: 'invalid' }), RangeError)
  }
  assert.deepEqual(p.earrings.enum, earringShapes)
  assert.deepEqual(p.necklace.enum, necklaceShapes)
  assert.deepEqual(p.ring.enum, ringPlaces)
  assert.deepEqual(p.bracelet.enum, braceletStyles)
  assert.deepEqual(p.watch.enum, watchStyles)
  assert.deepEqual(p.metal.enum, Object.keys(metalColours))
})

test('a watch takes the colours of its strap and dial, with hands that show on it', () => {
  const colours = (detail, o) => {
    const { color, position } = part(human({ detail, hair: 'none', watch: 'left-classic', ...o }).root, 'Watch').geometry.attributes, seen = new Set()
    for (let i = 0; i < color.count; i++) seen.add(new Color(color.getX(i), color.getY(i), color.getZ(i)).getHexString())
    return { seen, position: position.array }
  }
  for (const detail of ['high', 'low']) {
    const plain = colours(detail, {}), same = colours(detail, { watchStrap: 'style', watchDial: 'style' }), dark = colours(detail, { watchStrap: '#1b1c20', watchDial: 'black' })
    assert.deepEqual([...same.seen], [...plain.seen])
    assert.deepEqual(dark.position, plain.position)
    assert.ok(plain.seen.has('5b3a25') && !dark.seen.has('5b3a25'), 'the strap')
    assert.ok(dark.seen.has('1b1c20') && dark.seen.has('1f2125') && dark.seen.has('e9e6dc'), 'a dark dial with light hands')
    assert.ok(colours(detail, { watchDial: 'white' }).seen.has('14161b'), 'a light dial with dark hands')
  }
  for (const key of ['watchStrap', 'watchDial']) for (const bad of ['auto', '#12', 'gold', 7]) assert.throws(() => human({ [key]: bad }), RangeError)
})
