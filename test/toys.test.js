import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, ShapeUtils, Vector3 } from 'three'
import { blaster, blasterGear, lightSabre } from '../src/toys.js'

const styles = ['pistol', 'drum', 'long'], levels = ['full', 'light']
const meshes = root => { const list = []; root.traverse(n => { if (n.isMesh) list.push(n) }); return list }
const triangles = root => meshes(root).reduce((n, m) => n + m.geometry.index.count/3, 0)
const bounds = root => new Box3().setFromObject(root, true)
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} is not ${b}`)
const area = l => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0]*q[1] - q[0]*p[1] }, 0)/2
const inside = ([x, y], l) => l.reduce((odd, p, i) => { const q = l[(i + 1) % l.length]; return (p[1] > y) !== (q[1] > y) && x < (q[0] - p[0])*(y - p[1])/(q[1] - p[1]) + p[0] ? !odd : odd }, false)

test('blasters stand on the ground about their grip, and give their muzzle and outline', () => {
  const long = { pistol: [.24, .36], drum: [.34, .46], long: [.5, .62] }
  for (const style of styles) for (const detail of levels) {
    const what = style + ' ' + detail, { root, places, outline } = blaster({ style, detail }), box = bounds(root)
    near(box.min.y, 0, 1e-6, what + ' lowest')
    const size = box.getSize(new Vector3())
    assert.ok(size.z > long[style][0] && size.z < long[style][1], `${what} is ${size.z} m long`)
    near(box.min.x, -box.max.x, .002, what + ' is even on both sides')
    assert.deepEqual([places.grip[0], places.grip[2], places.muzzle[0]].map(v => +v.toFixed(9)), [0, 0, 0])
    near(places.muzzle[2], box.max.z, .003, what + ' muzzle')
    for (const [name, at] of Object.entries(places)) assert.deepEqual(root.getObjectByName(name[0].toUpperCase() + name.slice(1)).position.toArray(), at)
    const [outer, ...holes] = outline, zs = outer.map(p => p[0]), ys = outer.map(p => p[1])
    for (const [a, b] of [[Math.min(...zs), box.min.z], [Math.max(...zs), box.max.z], [Math.min(...ys), 0], [Math.max(...ys), box.max.y]]) near(a, b, .002, what + ' outline')
    assert.ok(area(outer) > .015 && outer.length < 200, what)
    assert.ok(holes.length && holes.every(l => area(l) < 0), what + ' has the hole behind its trigger')
    assert.ok(inside([places.grip[2], places.grip[1]], outer), what + ' grip lies within the outline')
    assert.ok(holes.some(l => inside([places.grip[2] + .038, places.grip[1] + .032], l)), what + ' has room for a finger')
    assert.deepEqual(root.userData.outline, outline)
  }
})

test('the moving parts go their way and a merged blaster keeps the pose in one draw', () => {
  for (const style of styles) for (const detail of levels) {
    const { root, nodes, set } = blaster({ style, detail }), at = name => nodes[name].getWorldPosition(new Vector3()).z, rest = [at('Trigger'), at('Slide')]
    set({ trigger: 1, slide: 1, turn: 60 })
    assert.ok(at('Trigger') < rest[0] - .004 && at('Slide') < rest[1] - .03, style)
    near(nodes.Trigger.position.z - rest[0], nodes.Trigger.userData.travel, 1e-9, 'travel in the file')
    assert.equal(!!nodes.Drum, style === 'drum')
    assert.equal(!!nodes.Clip, style === 'long')
    const whole = blaster({ style, detail, trigger: 1, slide: 1, turn: 60, meshes: 'merged' }), [a, b] = [bounds(root), bounds(whole.root)]
    assert.equal(meshes(whole.root).length, 1)
    assert.equal(triangles(whole.root), triangles(root))
    assert.ok(a.min.distanceTo(b.min) < 1e-6 && a.max.distanceTo(b.max) < 1e-6, style + ' merged')
    set({ trigger: 0, slide: 0, turn: 0 })
    assert.deepEqual([at('Trigger'), at('Slide')], rest)
  }
})

test('every face of a shell is covered once, also round its holes and pits', t => {
  const cut = ShapeUtils.triangulateShape
  t.after(() => { ShapeUtils.triangulateShape = cut })
  let faces = 0
  ShapeUtils.triangulateShape = (outer, holes) => {
    const all = [outer, ...holes].flat(), size = l => Math.abs(ShapeUtils.area(l)), list = cut(outer, holes)
    const want = size(outer) - holes.reduce((s, l) => s + size(l), 0), got = list.reduce((s, f) => s + size(f.map(i => all[i])), 0)
    near(got, want, .5 + want*.002, 'covered area')
    faces++
    return list
  }
  for (const detail of levels) {
    for (const style of styles) blaster({ style, detail })
    for (const item of ['bandolier', 'goggles']) blasterGear({ item, detail })
    lightSabre({ detail })
  }
  assert.ok(faces > 300)
})

test('the light level suits a phone', () => {
  for (const [make, options, most] of [[blaster, { style: 'pistol' }, 2500], [blaster, { style: 'drum' }, 4500], [blaster, { style: 'long' }, 4000], [blasterGear, {}, 120], [blasterGear, { item: 'bandolier' }, 2800], [blasterGear, { item: 'goggles' }, 1200], [lightSabre, {}, 1500]]) {
    const light = triangles(make({ ...options, detail: 'light' }).root), full = make(options).root
    assert.ok(light <= most && light < triangles(full)/3, `${make.name} ${JSON.stringify(options)} has ${light} triangles`)
    for (const { geometry, material } of [...meshes(full), ...meshes(make({ ...options, detail: 'light' }).root)]) {
      for (const map of ['normalMap', 'roughnessMap', 'metalnessMap'].map(k => material[k]).filter(Boolean)) assert.ok(geometry.attributes[map.channel ? 'uv' + map.channel : 'uv'], 'a map has its coordinates')
      assert.ok(geometry.attributes.position.array.every(Number.isFinite) && geometry.attributes.normal.array.every(Number.isFinite))
      assert.ok(material.isMeshStandardMaterial && !material.onBeforeCompile.toString().includes('shader.'))
    }
  }
})

test('gear keeps its sizes', () => {
  const dart = bounds(blasterGear().root).getSize(new Vector3())
  near(dart.z, .072, 1e-4, 'dart length')
  near(dart.x, .0127, 5e-4, 'dart width')
  for (const drop of [.3, .5, .8]) for (const detail of levels) {
    const { root, places } = blasterGear({ item: 'bandolier', drop, darts: 8, detail }), box = bounds(root)
    near(box.max.y, drop, .002, 'drop')
    near(box.min.y, 0, 1e-6, 'lowest')
    near(places.hook[1], drop, .004, 'the pin is under a belt 3 mm thick')
  }
  assert.throws(() => blasterGear({ item: 'bandolier', drop: .3, darts: 24 }), /room for \d+ darts/)
  const flat = bounds(blasterGear({ item: 'goggles' }).root).getSize(new Vector3()), worn = bounds(blasterGear({ item: 'goggles', strap: 'worn' }).root).getSize(new Vector3())
  assert.ok(flat.x > .14 && flat.x < .18 && flat.z < .09 && worn.z > .19, 'the strap lies flat on a hook and goes round a head')
  const { root } = blasterGear({ item: 'goggles' }), lens = bounds(root.getObjectByName('Lens')), frame = bounds(root.getObjectByName('Frame'))
  assert.ok(frame.containsBox(lens), 'the lens stays within its frame')
})

test('the sabre is 30 cm and its blade comes out of the mouth', () => {
  for (const detail of levels) {
    const { root, nodes, places, set } = lightSabre({ detail, blade: 0 })
    root.updateMatrixWorld(true)
    near(bounds(nodes.Hilt).max.y, .3, 1e-3, 'hilt')
    assert.equal(nodes.Blade.visible, false)
    near(places.mouth[1], .3, 1e-6, 'mouth')
    set({ blade: 1 })
    near(bounds(nodes.Blade).max.y, .29 + .75, 1e-3, 'blade')
    assert.ok(bounds(nodes.Button).max.z > bounds(nodes.Hilt).max.z, 'the button can be pressed')
  }
})

test('toys refuse what they cannot make', () => {
  for (const [make, bad] of [[blaster, { style: 'bazooka' }], [blaster, { body: 'plaid' }], [blaster, { slide: 2 }], [blaster, { muzzle: 'red' }], [blasterGear, { item: 'vest' }], [blasterGear, { darts: 2.5 }], [lightSabre, { reach: 3 }], [lightSabre, { glow: '#12' }]]) assert.throws(() => make(bad), RangeError, JSON.stringify(bad))
  assert.ok(blaster({ body: '#336699', detail: 'light' }).root)
})
