import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferAttribute, LatheGeometry, Mesh, MeshStandardMaterial, Object3D, Vector2, Vector3 } from 'three'
import { headFit, human, wearHead, wearHeadSteps } from '../src/people.js'

// A made-up head: an egg on a tube, with a nose so that its front shows.
function egg() {
  const geometry = new LatheGeometry([[0, .13], [.045, .115], [.07, .07], [.078, .01], [.07, -.04], [.058, -.075], [.055, -.1], [.055, -.125], [.055, -.135]].reverse().map(p => new Vector2(...p)), 40), { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) { const y = position.getY(i), z = position.getZ(i); position.setZ(i, 1.15*z + (z > 0 && Math.abs(y + .03) < .03 && Math.abs(position.getX(i)) < .02 ? .02 : 0)) }
  geometry.computeVertexNormals()
  const smile = new BufferAttribute(new Float32Array(3*position.count), 3)
  geometry.morphAttributes.position = [Object.assign(smile, { name: 'smile' })]
  geometry.morphTargetsRelative = true
  return new Mesh(geometry, new MeshStandardMaterial({ color: '#77aa88' }))
}
const figures = [{ detail: 'high' }, { detail: 'low', meshes: 'merged' }, { detail: 'low', meshes: 'merged', figure: 0, height: 1.6, expressions: 'live' }, { detail: 'low', figure: .5, weight: 1, height: 1.95 }]
const build = o => human({ skeleton: 'humanoid', shirt: 'white', top: 'button-up', hair: 'loose', glasses: 'round', ...o }).root
const placed = (mesh, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)
const skinOf = root => { const mesh = root.getObjectByName('Figure') ?? root.getObjectByName('Skin'); return { mesh, range: mesh.userData.parts?.Skin ?? [0, mesh.geometry.attributes.position.count] } }

test('nothing that hung on the head is left, and the rest is as it was', () => {
  for (const o of figures) {
    const plain = build(o), root = build(o), what = JSON.stringify(o), count = { plain: 0, root: 0 }
    wearHead(root, egg())
    for (const [name, figure] of Object.entries({ plain, root })) figure.traverse(mesh => {
      if (!mesh.isSkinnedMesh || mesh.name === 'Host head') return
      const eyes = new Vector3().setFromMatrixPosition(figure.getObjectByName('head').matrixWorld).y, { index, attributes: { position } } = mesh.geometry
      for (const i of index.array) if (position.getY(i) < eyes - .25) count[name]++
      if (figure === root) for (const i of index.array) assert.ok(position.getY(i) < eyes + .01, mesh.name + ' ' + what)
    })
    if (o.meshes) { const { Hair } = root.getObjectByName('Figure').userData.parts, index = root.getObjectByName('Figure').geometry.index.array; assert.ok(!index.some(i => i >= Hair[0] && i < Hair[0] + Hair[1])) } else assert.ok(!root.getObjectByName('Hair') && !root.getObjectByName('Eyes'))
    assert.ok(count.root > .8*count.plain && count.root <= count.plain, what)
  }
})

test('the necks leave no gap: what is open of the body ends inside the head, also as it turns and nods', () => {
  // This one has no chin over its neck, so all of the neck goes with the body.
  const fit = { hangs: [.07, .09] }
  for (const o of figures) for (const mirror of [1, -1]) {
    const root = build(o), head = egg(), { mesh: worn } = wearHead(root, head, { scale: [mirror, 1, 1], fit }), { mesh, range: [from, count] } = skinOf(root), what = JSON.stringify({ ...o, mirror })
    root.updateMatrixWorld(true)
    const { index, attributes: { position } } = mesh.geometry, bones = mesh.skeleton.bones.map(b => b.name), rest = name => new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[bones.indexOf(name)].clone().invert())
    const eyes = rest('head').y + headFit.up, axis = rest('neck').z + headFit.into.ahead, place = i => [position.getX(i), position.getY(i), position.getZ(i)].map(v => Math.round(1e5*v)).join(), edges = new Map()
    for (let t = 0; t < index.count; t += 3) for (let k = 0; k < 3; k++) {
      const a = index.getX(t + k), b = index.getX(t + (k + 1) % 3)
      if (a < from || a >= from + count) continue
      const [p, q] = [place(a), place(b)]
      if (edges.has(q + ' ' + p)) edges.delete(q + ' ' + p); else edges.set(p + ' ' + q, a)
    }
    const open = [...edges.values()].filter(i => position.getY(i) > eyes - .125 && Math.abs(position.getX(i)) < .1)
    assert.ok(open.length > 10, what)
    for (const i of open) assert.ok(position.getY(i) >= eyes - headFit.into.under - 1e-6 && Math.hypot(position.getX(i), position.getZ(i) - axis) < headFit.into.radius + 1e-6, what)
    const ends = Array.from({ length: head.geometry.attributes.position.count }, (_, i) => i).filter(i => head.geometry.attributes.position.getY(i) < -.12), drawn = [...new Set(index.array)].filter(i => i >= from && i < from + count && Math.abs(position.getX(i)) < .12 && position.getY(i) > eyes - .3)
    for (const [x, y] of [[0, 0], [.35, 0], [-.2, 0], [.1, .7], [.1, -.7]]) {
      root.getObjectByName('head').rotation.set(x, y, 0)
      root.updateMatrixWorld(true)
      const skin = drawn.map(i => placed(mesh, i))
      for (const i of ends) { const p = placed(worn, i), near = Math.min(...skin.map(q => q.distanceTo(p))); assert.ok(near < .03, `${(1000*near).toFixed()} mm apart at ${x} ${y} ${what}`) }
    }
  }
})

test('the head is the host\'s: shared, not changed, and given back', () => {
  const root = build(figures[1]), head = egg(), before = Float32Array.from(head.geometry.attributes.position.array), look = new Object3D()
  const { mesh, frame, place, remove } = wearHead(root, head, { scale: [-1, 1.05, 1] })
  assert.deepEqual(head.geometry.attributes.position.array, before)
  assert.equal(mesh.material, head.material)
  assert.equal(mesh.geometry.attributes.uv, head.geometry.attributes.uv)
  assert.equal(mesh.morphTargetInfluences, head.morphTargetInfluences)
  // A thing in the frame follows the head like its skin.
  look.position.set(.02, .05, .08)
  frame.add(look)
  root.getObjectByName('head').rotation.set(.2, .6, 0)
  root.updateMatrixWorld(true)
  const at = mesh.applyBoneTransform.bind(mesh), i = [...Array(before.length/3).keys()].reduce((a, b) => before[3*b + 1] > before[3*a + 1] ? b : a), top = at(i, new Vector3().fromArray(before, 3*i)).applyMatrix4(mesh.matrixWorld), marker = new Object3D()
  marker.position.fromArray(before, 3*i)
  frame.add(marker)
  marker.updateWorldMatrix(true, false)
  assert.ok(marker.getWorldPosition(new Vector3()).distanceTo(top) < 1e-5)
  assert.ok(mesh.matrixWorld.determinant() < 0 && place.determinant() < 0)
  remove()
  assert.ok(!root.getObjectByName('Host head') && !root.getObjectByName('Host head frame'))
})

test('the steps give the same head, the body takes its tint, and wrong requests are refused', () => {
  const [a, b] = [build(figures[1]), build(figures[1])], whole = wearHead(a, egg(), { tint: '#ff8080' }), steps = wearHeadSteps(b, egg(), { tint: '#ff8080' }, () => true)
  let made = 0, step
  while (!(step = steps.next()).done) made++
  assert.ok(made > 4)
  assert.deepEqual(step.value.mesh.geometry.attributes.position.array, whole.mesh.geometry.attributes.position.array)
  assert.deepEqual(b.getObjectByName('Figure').geometry.index.array, a.getObjectByName('Figure').geometry.index.array)
  const plain = build(figures[1]).getObjectByName('Figure').geometry, { range: [from, count] } = skinOf(a), now = a.getObjectByName('Figure').geometry, used = [...new Set(now.index.array)].find(i => i >= from && i < from + count && now.attributes.position.getY(i) < 1)
  assert.ok(Math.abs(now.attributes.color.getX(used) - plain.attributes.color.getX(used)) < 1e-6 && now.attributes.color.getY(used) < .3*plain.attributes.color.getY(used))
  const root = build(figures[1]), bald = egg()
  bald.geometry.deleteAttribute('normal')
  for (const [head, o] of [[bald, {}], [undefined, {}], [egg(), { surface: [5, 2] }], [egg(), { scale: [1, -1, 1] }], [egg(), { scale: [0, 1, 1] }], [egg(), { fit: { chin: 1 } }], [egg(), { fit: { onto: [2, 1] } }], [egg(), { fit: { into: { wide: 1 } } }]]) assert.throws(() => wearHead(root, head, o), RangeError, JSON.stringify(o))
  assert.ok(root.getObjectByName('Figure').geometry.index.count === plain.index.count)
  assert.throws(() => wearHead(human({ hair: 'none' }).root, egg()), RangeError)
})

// A separate cap and a wisp on the same indexed head, all in metres.
function toppedEgg() {
  const head = egg(), g = head.geometry, skin = g.attributes.position
  const cap = new LatheGeometry([[.088, .015], [.081, .074], [.053, .121], [0, .143]].map(p => new Vector2(...p)), 32).scale(1, 1, 1.15)
  const a = skin.count, b = a + cap.attributes.position.count, n = b+3
  const points = [...skin.array, ...cap.attributes.position.array, -.002,.141,.01, .002,.141,.01, 0,.158,.01]
  g.setIndex([...g.index.array, ...Array.from(cap.index.array, i => i+a), b,b+1,b+2])
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  g.deleteAttribute('normal')
  g.computeVertexNormals()
  g.setAttribute('color', new BufferAttribute(new Float32Array(3*n).fill(.8), 3))
  g.morphAttributes.position = [new BufferAttribute(new Float32Array(3*n), 3)]
  return { head, surface: [0,a], shell: [a,b], locks: [b,n] }
}

for (const [kind, detail] of [['party','low'], ['felt','high'], ['santa','low']]) test('a ' + kind + ' hat on a supplied head', () => {
  const root = build(figures[1]), { head, surface, shell, locks } = toppedEgg()
  const original = head.geometry.attributes, before = original.position.array.slice(), colors = original.color.array.slice()
  const material = kind === 'felt' ? new MeshStandardMaterial() : undefined
  const options = { hat: kind, hatDetail: detail }
  const scale = [-1.04, .98, 1.02], hat = { options, shell, locks, material, ears: [.07,-.04,.02,-.025,.025] }
  const steps = wearHeadSteps(root, head, { surface, scale, hat }, () => true)
  let yields = 0, step
  while (!(step = steps.next()).done) yields++
  const { hat: cap, frame, mesh, remove } = step.value
  assert.ok(yields > 15)
  assert.equal(cap.parent, frame)
  assert.ok(cap.geometry.attributes.position.array.every(Number.isFinite))
  const { position, color } = mesh.geometry.attributes
  assert.deepEqual(original.position.array, before)
  assert.deepEqual(original.color.array, colors)
  assert.equal(mesh.morphTargetInfluences, head.morphTargetInfluences)
  assert.ok(position.getY(locks[1]-1) < original.position.getY(locks[1]-1))
  if (kind === 'party') assert.ok(cap.geometry.attributes.uv && cap.geometry.userData.cone)
  else {
    assert.ok(color.array.some((v,i) => v < colors[i]))
    assert.notDeepEqual(position.array.slice(3*shell[0],3*shell[1]), before.slice(3*shell[0],3*shell[1]))
  }
  // With the head turned, the hat turns in the same mirrored frame.
  const at = () => { root.updateMatrixWorld(true); return cap.localToWorld(new Vector3().fromBufferAttribute(cap.geometry.attributes.position,0)) }
  const start = at()
  root.getObjectByName('head').rotation.y = .6
  assert.ok(at().distanceTo(start) > .005 && cap.matrixWorld.determinant() < 0)
  let freed = 0, freedMaterial = 0
  cap.geometry.addEventListener('dispose', () => freed++)
  cap.material.addEventListener('dispose', () => freedMaterial++)
  remove()
  assert.equal(freed,1)
  assert.equal(freedMaterial, material ? 0 : 1)
  assert.ok(!cap.parent && !frame.parent)
})

test('bad hat data fails before replacing the original head', () => {
  const root = build(figures[1]), { head, surface } = toppedEgg()
  const skin = skinOf(root).mesh, index = skin.geometry.index
  const options = { hat: 'felt' }
  for (const hat of [{ options, shell: [-1,3] }, { options, shell: [1,3] }, { options, strands: [null] },
    { options, ears: [1] }, { options: { hat: 'unknown' } }]) {
    assert.throws(() => wearHead(root, head, { surface, hat }), RangeError)
    assert.equal(skin.geometry.index, index)
  }
})
