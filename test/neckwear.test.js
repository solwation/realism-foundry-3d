import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { hit } from '../src/hats.js'
import { humanActions } from '../src/human-actions.js'
import { reach } from '../src/jackets.js'
import { scarfPatterns, scarfShapes, tiePatterns, tieShapes } from '../src/neckwear.js'
import { clothColours, human } from '../src/people.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'

const part = (root, name) => root.getObjectByName(name)
const placed = (root, name) => { const mesh = part(root, name); return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000)) }
const drawn = (root, ...names) => names.flatMap(name => { if (!part(root, name)) return []; const p = placed(root, name); return Array.from(part(root, name).geometry.index.array).flatMap(i => p[i].toArray()) })
/** How far any of the points lies behind the drawn front of the shirt, seen along the chest. */
function behind(root, points) {
  root.updateMatrixWorld(true)
  // A sleeve may pass in front.
  const cloth = ['Shirt', 'Tailoring'].flatMap(name => {
    const { geometry: { index, attributes: { skinIndex } }, skeleton } = part(root, name), p = placed(root, name), out = []
    for (let i = 0; i < index.count; i += 3) { const t = [0, 1, 2].map(k => index.getX(i + k)); if (!t.some(v => /Arm/.test(skeleton.bones[skinIndex.getX(v)].name))) out.push(...t.flatMap(v => p[v].toArray())) }
    return out
  }), ahead = new Vector3(0, 0, 1).transformDirection(part(root, 'upperChest').matrixWorld)
  return Math.max(0, ...points(root).map(p => hit(cloth, p, ahead)).filter(d => d < 60))
}
// Below the knot and the loop, in millimetres of the standing figure.
const lower = (options, name, drop) => {
  const p = part(human(options).root, name).geometry.attributes.position, top = Math.max(...Array.from({ length: p.count }, (_, i) => p.getY(i)))
  const kept = Array.from({ length: p.count }, (_, i) => i).filter(i => (top - p.getY(i))*1750/(options.height ?? 1.75) > drop)
  assert.ok(kept.length > 20)
  return root => { const all = placed(root, name); return kept.map(i => all[i]) }
}
const bodies = [{}, { figure: 0, weight: 1, age: 60 }, { weight: 1, age: 85, muscle: -1 }, { weight: -1, muscle: 1, height: 2.1 }, { figure: 0, height: 1.45, weight: -1 }, { figure: 0, weight: .4, muscle: 1 }]
const base = { top: 'button-up', shirt: 'white', hair: 'none', skeleton: 'humanoid' }

test('a tie and the ends of a scarf lie on the shirt on every body, standing, seated and in the four actions', () => {
  for (const body of bodies) for (const [name, worn, drop] of [['Tie', { tie: 'long' }, 85], ['Scarf', { scarf: 'loop' }, 130]]) for (const detail of ['high', 'low']) {
    const options = { ...base, ...body, ...worn, detail }, points = lower(options, name, drop), what = JSON.stringify(options), most = 2
    const { root } = human(options)
    assert.ok(behind(root, points) < most, 'standing ' + behind(root, points) + what)
    assert.ok(behind(human({ ...options, stand: 'seat', hold: 'right' }).root, points) < most, 'seated ' + what)
    if (detail === 'high') for (const action of humanActions(root)) for (const t of [.3, .8]) { action.sample(t*action.duration); assert.ok(behind(root, points) < 4, action.name + ' ' + behind(root, points) + what) }
  }
})

test('a blazer does not show through its lapels, nor either of them through a scarf (#331)', () => {
  const chest = (root, name) => {
    const { geometry: { index, attributes: { skinIndex, skinWeight } }, skeleton } = part(root, name), points = placed(root, name), kept = []
    // A sleeve may pass in front.
    for (let i = 0; i < index.count; i += 3) { const t = [0, 1, 2].map(k => index.getX(i + k)); if (!t.some(v => /Arm|Hand/.test(skeleton.bones[skinIndex.getX(v)].name) && skinWeight.getX(v) > .8)) kept.push(...t) }
    return { points, from: reach(kept, points.map(p => p.clone().divideScalar(1000)), ['x', 'y', 'z'], 0) }
  }
  for (const body of [{}, { figure: 0 }, { figure: 0, height: 1.45, weight: -1 }, { weight: 1, age: 85, muscle: -1 }]) for (const detail of ['low', 'high']) for (const arms of [0, 1.1]) for (const scarf of ['none', 'loop']) {
    const { root } = human({ ...base, ...body, detail, scarf, jacket: 'blazer', lapelColour: 'white' }), mm = (body.height ?? 1.75)/1.75, what = JSON.stringify({ ...body, detail, arms, scarf })
    for (const side of ['left', 'right']) part(root, side + 'UpperArm').rotateOnWorldAxis(new Vector3(1, 0, 0), -arms)
    root.updateMatrixWorld(true)
    const { points, from } = chest(root, scarf === 'loop' ? 'Scarf' : 'Lapels'), heights = points.map(p => p.y), top = Math.max(...heights) - (scarf === 'loop' ? 130 : 32)*mm
    const behind = (scarf === 'loop' ? ['Jacket', 'Lapels', 'Fastenings', 'Shirt', 'Tailoring'] : ['Jacket']).map(name => chest(root, name).from)
    let seen = 0
    for (let y = Math.min(...heights); y < top; y += 4) for (let x = -165; x < 165; x += 4) {
      const z = from(x/1000, y/1000)
      if (z === -Infinity) continue
      seen++
      // A raised arm lifts the cloth of the shoulder past the corner of a lapel.
      for (const other of behind) { const ahead = (other(x/1000, y/1000) - z)*1000; assert.ok(ahead < (arms ? 2 : .05) || arms && Math.abs(x) > 125*mm, [x, y, ahead] + what) }
    }
    assert.ok(seen > 400, what)
  }
})

test('the tie closes the collar and ends at the waist', () => {
  for (const body of bodies) {
    const { root } = human({ ...base, ...body, tie: 'long' }), mm = (body.height ?? 1.75)/1.75, collar = placed(root, 'Tailoring'), tie = placed(root, 'Tie')
    const top = Math.max(...tie.map(p => p.y)), long = (top - Math.min(...tie.map(p => p.y)))/mm
    assert.ok(long > 440 && long < 480, 'length ' + long)
    // The gap between the two wings, just under their upper edge.
    const edge = collar.filter(p => p.z > 0 && Math.abs(p.y - top) < 25*mm && Math.abs(p.x) < 40*mm), gap = Math.min(...edge.map(p => Math.abs(p.x))), knot = tie.filter(p => top - p.y < 20*mm)
    for (const side of [1, -1]) assert.ok(Math.max(...knot.map(p => side*p.x)) > gap, 'skin beside the knot ' + JSON.stringify(body))
  }
})

test('a scarf goes round the neck on the shoulders, and long hair lies over it', () => {
  for (const body of bodies) for (const top of ['t-shirt', 'button-up']) {
    const { root } = human({ ...base, ...body, top, scarf: 'loop' }), mm = (body.height ?? 1.75)/1.75, scarf = drawn(root, 'Scarf'), under = drawn(root, 'Shirt', 'Tailoring', 'Skin'), neck = drawn(root, 'Skin'), what = top + JSON.stringify(body)
    const points = placed(root, 'Scarf'), high = Math.max(...points.map(p => p.y)), loop = points.filter(p => high - p.y < 130*mm), z = loop.reduce((sum, p) => sum + p.z/loop.length, 0)
    for (let k = 0; k < 16; k++) {
      const way = new Vector3(Math.sin(k*Math.PI/8), 0, Math.cos(k*Math.PI/8)), here = loop.filter(p => new Vector3(p.x, 0, p.z - z).normalize().dot(way) > .985)
      assert.ok(here.length, 'an opening ' + k + what)
      // Its outside covers the neck and the lower edge is near what it rests on. The ends hang in front.
      const y = here.reduce((sum, p) => sum + p.y/here.length, 0), from = new Vector3(0, y, z).addScaledVector(way, 400), inward = way.clone().negate()
      if (![14, 15, 0, 1, 2].includes(k)) assert.ok(hit(scarf, from, inward) < hit(neck, from, inward), 'neck outside ' + k + what)
      const foot = here.reduce((a, b) => b.y < a.y ? b : a), gap = Math.min(...[0, 12].map(d => hit(under, foot.clone().setY(foot.y + 25*mm).addScaledVector(inward, d*mm), new Vector3(0, -1, 0)))) - 25*mm
      if (![14, 15, 0, 1, 2].includes(k)) assert.ok(gap < 30*mm, 'it floats ' + k + ' ' + gap + what)
    }
  }
  const options = { ...base, figure: 0, top: 't-shirt', hair: 'loose', scarf: 'loop' }, { root } = human(options), before = placed(human({ ...options, scarf: 'none' }).root, 'Hair'), after = placed(root, 'Hair')
  assert.ok(after.filter((p, i) => p.distanceTo(before[i]) > 5).length > 100, 'the hair makes room')
  assert.ok(after.every((p, i) => p.distanceTo(before[i]) < 75))
})

test('tails and plaits retain their depth over a scarf and clear the collar', () => {
  // Intersect the actual triangle edges with a horizontal plane, even on the coarse mesh.
  function section(root, y) {
    const points = placed(root, 'Hair'), { index } = part(root, 'Hair').geometry, slice = []
    for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
      const a = points[index.getX(i + k)], b = points[index.getX(i + (k + 1)%3)]
      if ((a.y < y) !== (b.y < y)) slice.push(a.clone().lerp(b, (y - a.y)/(b.y - a.y)))
    }
    const z = slice.map(p => p.z)
    return { slice, depth: Math.max(...z) - Math.min(...z) }
  }
  for (const detail of ['low', 'high']) for (const hair of ['low-tail', 'plait', 'high-tail']) {
    const options = { height: 1.75, figure: 0, jacket: 'blazer', hair, detail }
    const plain = human(options).root, { root } = human({ ...options, scarf: 'loop' })
    const cloth = drawn(root, 'Scarf', 'Jacket', 'Tailoring'), inward = new Vector3(0, 0, 1)
    // Rear edge of the collar, lower loop, middle of the scarf.
    for (const y of [1475, 1480, 1520]) {
      const before = section(plain, y), after = section(root, y), what = hair + ' ' + detail + ' at ' + y
      assert.ok(before.depth > 10 && after.depth >= .8*before.depth, what + ': ' + after.depth + ' of ' + before.depth)
      const gap = Math.min(...after.slice.map(p => hit(cloth, new Vector3(p.x, y, -400), inward) - 400 - p.z))
      assert.ok(gap > 0, what + ' clearance ' + gap)
    }
  }
})

test('without them a person is the same, and with them only long hair and the collar change', () => {
  const plain = human({ ...base, hair: 'bob' }).root, colours = human({ ...base, hair: 'bob', tieColour: 'red', tiePattern: 'dots', scarfColour: 'green', scarfPattern: 'checks' }).root, worn = human({ ...base, hair: 'bob', tie: 'bow', scarf: 'loop' }).root
  assert.deepEqual(colours.children.map(m => m.name), plain.children.map(m => m.name))
  assert.deepEqual(worn.children.map(m => m.name).filter(name => !['Tie', 'Scarf'].includes(name)), plain.children.map(m => m.name))
  for (const { name, geometry } of plain.children) if (geometry && name !== 'Hair') for (const other of [colours, worn]) {
    if (name === 'Tailoring' && other === worn) assert.notDeepEqual(part(other, name).geometry.attributes.position.array, geometry.attributes.position.array)
    else assert.deepEqual(part(other, name).geometry.attributes.position.array, geometry.attributes.position.array, name)
  }
})

test('a tie without a collar and a scarf without a shirt are left out, and unknown choices refused', () => {
  for (const o of [{ tie: 'bow' }, { top: 'button-up', shirt: 'none', tie: 'long', scarf: 'loop' }]) {
    const { root } = human({ hair: 'none', ...o })
    assert.ok(!part(root, 'Tie') && !part(root, 'Scarf'))
  }
  for (const key of ['tie', 'tieColour', 'tiePattern', 'scarf', 'scarfColour', 'scarfPattern']) assert.throws(() => human({ [key]: 'toString' }), RangeError)
  const { parameters: p } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.human
  assert.deepEqual([p.tie.enum, p.tieColour.enum, p.tiePattern.enum, p.scarf.enum, p.scarfColour.enum, p.scarfPattern.enum], [tieShapes, Object.keys(clothColours), tiePatterns, scarfShapes, Object.keys(clothColours), scarfPatterns])
})

test('at low detail they cost little and join the one mesh, and a GLB keeps them', async () => {
  const count = (o, name) => part(human({ ...base, detail: 'low', ...o }).root, name).geometry.index.count/3
  assert.ok(count({ tie: 'long' }, 'Tie') <= 100 && count({ tie: 'bow' }, 'Tie') <= 400 && count({ scarf: 'loop' }, 'Scarf') <= 600)
  const merged = human({ ...base, detail: 'low', meshes: 'merged', tie: 'long', tiePattern: 'stripes', scarf: 'loop' }).root
  assert.ok(!part(merged, 'Tie') && !part(merged, 'Scarf') && part(merged, 'Figure').userData.parts)
  installCanvas()
  const { root } = human({ ...base, tie: 'long', tiePattern: 'dots', scarf: 'loop', detail: 'low' }), data = await new GLTFExporter().parseAsync(root, { binary: true }), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(data, '')
  for (const name of ['Tie', 'Scarf']) {
    assert.deepEqual(part(scene, name).geometry.attributes.position.array, part(root, name).geometry.attributes.position.array)
    assert.ok(part(scene, name).isSkinnedMesh && part(scene, name).material.map)
  }
})

test('the stripes and dots of a tie take a colour of their own, and the rest stays', () => {
  const tie = o => part(human({ ...base, tie: 'long', tieColour: '#2a2b2e', tiePattern: 'stripes', ...o }).root, 'Tie')
  const yarns = mesh => { const { data } = mesh.material.map.image, seen = []; for (let i = 0; i < data.length; i += 4) seen.push([...data.subarray(i, i + 3)]); return seen }
  const auto = tie({}), same = tie({ tieAccent: 'auto' }), gold = tie({ tieAccent: '#d3a351' }), named = tie({ tiePattern: 'dots', tieAccent: 'red' })
  assert.deepEqual(yarns(same), yarns(auto))
  const golden = ([r, g, b]) => r > 180 && g > 130 && b < 110
  assert.ok(!yarns(auto).some(golden) && yarns(gold).filter(golden).length > .2*64*64)
  assert.ok(yarns(named).some(([r, g, b]) => r > 140 && g < 80 && b < 80))
  assert.deepEqual(gold.geometry.attributes.position.array, auto.geometry.attributes.position.array)
  for (const bad of ['style', '#abc', 'gold', null]) assert.throws(() => human({ tieAccent: bad }), RangeError)
  const { tieAccent } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.human.parameters
  assert.deepEqual(tieAccent.enum, ['auto', ...Object.keys(clothColours)])
})

test('the knot of a bow tie takes a colour of its own, where it was', () => {
  for (const detail of ['high', 'low']) {
    const of = o => human({ ...base, tie: 'bow', tieColour: '#272033', detail, ...o }).root, plain = of({}), same = of({ tieKnot: 'tie' }), gold = of({ tieKnot: '#af8142' })
    const points = root => ['Tie', 'Knot'].flatMap(name => [...part(root, name)?.geometry.attributes.position.array ?? []])
    assert.ok(!part(plain, 'Knot') && !part(same, 'Knot'))
    assert.deepEqual(points(gold), points(plain))
    const { data } = part(gold, 'Knot').material.map.image
    assert.ok(data[0] > 150 && data[1] > 110 && data[2] < 80, 'it is gold')
    assert.deepEqual(part(gold, 'Tie').material.map.image.data, part(plain, 'Tie').material.map.image.data)
  }
  assert.ok(!part(human({ ...base, tie: 'long', tieKnot: 'red' }).root, 'Knot'), 'a long tie is one cloth')
  const { parts } = part(human({ ...base, detail: 'low', meshes: 'merged', tie: 'bow', tieKnot: 'red' }).root, 'Figure').userData
  assert.ok(parts.Knot[1] > 10)
  for (const bad of ['auto', '#abc', null]) assert.throws(() => human({ tieKnot: bad }), RangeError)
  const { tieKnot } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.human.parameters
  assert.deepEqual(tieKnot.enum, ['tie', ...Object.keys(clothColours)])
})

test("a scarf's ends hang straight, not spread over the chest like a bib", () => {
  for (const figure of [0, 1]) for (const detail of ['high', 'low']) {
    const { root } = human({ ...base, figure, detail, top: 'button-up', scarf: 'loop' }), p = root.getObjectByName('Scarf').geometry.attributes.position, mm = []
    for (let i = 0; i < p.count; i++) mm.push([1000*p.getX(i), 1000*p.getY(i)])
    const low = Math.min(...mm.map(([, y]) => y)), ends = mm.filter(([, y]) => y < low + 190), what = `${detail}, figure ${figure}: `
    const width = points => Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x))
    assert.ok(width(ends) < 185, what + `both ends ${width(ends).toFixed()} mm`)
    for (const side of [1, -1]) { const w = width(ends.filter(([x]) => side*x > 0)); assert.ok(w > 60 && w < 92, what + `one end ${w.toFixed()} mm`) }
  }
})
