import test from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { Ray, Triangle, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { crossings, triangles } from '../ci/crossings.js'
import { pixelRows } from '../ci/pixels.js'
import { figurePart } from '../src/merged-figure.js'
import { human, humanActions, humanFace } from '../src/people.js'
import { installCanvas } from '../tools/node-canvas.js'

installCanvas()
const catalog = JSON.parse(await readFile(new URL('../catalog.json', import.meta.url)))

const part = (root, name) => root.getObjectByName(name)
const build = options => human({ hair: 'none', skeleton: 'humanoid', jacket: 'blazer', ...options }).root
const placesOf = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
const used = mesh => [...new Set(mesh.geometry.index.array)]
const heights = (mesh, list = used(mesh)) => list.map(i => mesh.geometry.attributes.position.getY(i))
const under = ['Skin', 'Shirt', 'Tailoring', 'Sleeves', 'Bindings', 'Trousers', 'Seams', 'Skirt', 'Legs', 'Briefs']

/**
 * What is worn below and lies up to 15 mm outside the cloth of `outer`, in cm², from the worst of eight sides and two heights.
 * A thigh or a hand may pass in front of the hem, so `islands` counts only patches with cloth all round.
 * Collars and cuffs are meant to be seen, so the measure stays away from the neck and the wrists.
 */
function showing(root, { outer = 'Jacket', islands = false } = {}) {
  const cell = .006, n = 280, centre = part(root, 'hips').getWorldPosition(new Vector3()), own = [outer, 'Fastenings'].map(name => part(root, name)).filter(Boolean)
  root.updateMatrixWorld(true)
  const size = part(root, 'neck').getWorldPosition(new Vector3()).distanceTo(centre)/.5
  const ends = [['neck', .15], ['head', .2], ['leftHand', .21], ['rightHand', .21]].map(([name, far]) => [part(root, name).getWorldPosition(new Vector3()), far*size])
  const layers = under.filter(name => name !== outer).map(name => part(root, name)).filter(Boolean).map(mesh => {
    const points = placesOf(mesh), away = points.map(p => ends.every(([end, far]) => p.distanceTo(end) > far)), index = mesh.geometry.index.array
    return [points, index.filter((_, i) => away[index[i - i%3]])]
  })
  // The lining is darker. It lies inside, so it hides nothing.
  const cloth = own.map(mesh => { const { color } = mesh.geometry.attributes; return [placesOf(mesh), mesh.geometry.index.array, i => mesh.name === 'Jacket' && color.getX(i) < .6] })
  let worst = 0
  for (let k = 0; k < 8; k++) for (const pitch of [-.12, .4]) {
    const a = k*Math.PI/4, toward = new Vector3(Math.sin(a)*Math.cos(pitch), Math.sin(pitch), Math.cos(a)*Math.cos(pitch)), right = new Vector3(Math.cos(a), 0, -Math.sin(a)), up = toward.clone().cross(right)
    const draw = ([points, index, inner = () => false], seen) => {
      const flat = points.map(p => { const q = p.clone().sub(centre); return [q.dot(right)/cell + n/2, q.dot(up)/cell + n/2 - 25, q.dot(toward)] })
      for (let i = 0; i < index.length; i += 3) {
        const [p, q, r] = [flat[index[i]], flat[index[i+1]], flat[index[i+2]]], area = (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0])
        if (Math.abs(area) < 1e-9) continue
        for (let y = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]))); y <= Math.min(n-1, Math.max(p[1], q[1], r[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]))); x <= Math.min(n-1, Math.max(p[0], q[0], r[0])); x++) {
          const u = ((x-p[0])*(r[1]-p[1]) - (y-p[1])*(r[0]-p[0]))/area, w = ((q[0]-p[0])*(y-p[1]) - (q[1]-p[1])*(x-p[0]))/area
          if (u >= 0 && w >= 0 && u + w <= 1) seen(y*n + x, p[2] + u*(q[2]-p[2]) + w*(r[2]-p[2]), area > 0 && !inner(index[i]))
        }
      }
    }
    // The nearest cloth with its outside towards us, the nearest at all, and the nearest of what is worn below.
    const front = new Float32Array(n*n).fill(-9), any = front.slice(), low = front.slice()
    for (const mesh of cloth) draw(mesh, (i, z, out) => { any[i] = Math.max(any[i], z); if (out) front[i] = Math.max(front[i], z) })
    for (const mesh of layers) draw(mesh, (i, z) => { low[i] = Math.max(low[i], z) })
    const shown = i => low[i] > any[i] && low[i] > front[i] && low[i] < front[i] + .015, open = i => low[i] > any[i] || any[i] === -9, seen = new Uint8Array(n*n)
    let count = 0
    for (let s = 0; s < n*n; s++) if (!seen[s] && shown(s)) {
      if (!islands) { count++; continue }
      const list = [s]
      let whole = true
      seen[s] = 1
      for (let q = 0; q < list.length; q++) for (const j of [list[q]-1, list[q]+1, list[q]-n, list[q]+n]) {
        if (j < 0 || j >= n*n || any[j] === -9) { whole = false; continue }
        if (!seen[j] && open(j)) { seen[j] = 1; list.push(j) }
      }
      if (whole && list.length*cell*cell < .004) count += list.filter(shown).length
    }
    worst = Math.max(worst, count*cell*cell*1e4)
  }
  return worst
}

const bodies = [
  { jacket: 'blazer', figure: 0, weight: 1, muscle: 1, height: 1.5, bottom: 'skirt' }, { jacket: 'blazer', figure: 1, weight: -1, muscle: -1, height: 1.45, top: 'roll-neck' },
  { jacket: 'zip', figure: 0, weight: -1, muscle: -1, height: 2.1, bottom: 'dress' }, { jacket: 'zip', figure: 1, weight: 1, muscle: 1, height: 1.75, top: 'button-up' },
  { jacket: 'blazer', figure: 0, weight: 1, muscle: -1, height: 1.75 }]

test('no jacket stays the default and its colours rest until it is worn', () => {
  const plain = human().root, other = human({ jacketColour: 'red', jacketPattern: 'checks' }).root
  assert.deepEqual(other.children.map(m => m.name), plain.children.map(m => m.name))
  assert.ok(!part(plain, 'Jacket') && !part(plain, 'Fastenings'))
  plain.children.forEach((mesh, i) => {
    assert.deepEqual(mesh.geometry.index.array, other.children[i].geometry.index.array, mesh.name)
    for (const [name, { array }] of Object.entries(mesh.geometry.attributes)) assert.deepEqual(array, other.children[i].geometry.attributes[name].array, mesh.name + ' ' + name)
  })
})

test('unknown choices and a jacket without a top are refused', () => {
  for (const options of [{ jacket: 'cape' }, { jacket: null }, { jacketColour: 'none' }, { jacketColour: 'pink' }, { jacketPattern: 'dots' }, { top: 'halter' }])
    assert.throws(() => human(options), RangeError, JSON.stringify(options))
  for (const jacket of ['blazer', 'zip']) assert.throws(() => human({ jacket, shirt: 'none' }), /worn over a top/)
})

test('a jacket has its own colour and pattern, a lining at the hem and sound faces', () => {
  for (const jacket of ['blazer', 'zip']) for (const detail of ['high', 'low']) for (const pattern of ['plain', 'stripes', 'checks', 'marl']) {
    const root = build({ jacket, detail, jacketColour: 'red', jacketPattern: pattern, shirt: 'white' }), mesh = part(root, 'Jacket'), at = `${jacket} ${detail} ${pattern}`
    assert.notEqual(mesh.material.color.getHex(), part(root, 'Shirt').material.color.getHex())
    assert.ok(!part(root, 'Shirt').material.map, at)
    if (pattern !== 'plain') assert.ok(mesh.material.map, at)
    const { position, normal, skinWeight } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      assert.ok([0, 1, 2].every(k => Number.isFinite(position.getComponent(i, k))), at)
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3, at)
      assert.ok(Math.abs([0, 1, 2, 3].reduce((sum, k) => sum + skinWeight.getComponent(i, k), 0) - 1) < 1e-6, at)
    }
    // At the hem behind the cloth has an outside and a lining, 2–4 mm apart.
    const low = Math.min(...heights(mesh)), hem = used(mesh).filter(i => position.getY(i) < low + .03 && position.getZ(i) < -.03 && Math.abs(position.getX(i)) < .08), { color } = mesh.geometry.attributes
    const [inside, outside] = [i => color.getX(i) < .5, i => color.getX(i) > .7].map(keep => hem.filter(keep).map(i => new Vector3().fromBufferAttribute(position, i)))
    assert.ok(inside.length && outside.length, at)
    const least = Math.min(...inside.flatMap(p => outside.map(q => p.distanceTo(q))))
    assert.ok(least > .0008 && least < .0045, `${at}: ${least}`)
  }
})

test('an open jacket shows the top in front and a zipped one closes over it', () => {
  for (const detail of ['high', 'low']) for (const [jacket, open] of [['blazer', true], ['zip', false]]) {
    const cloth = part(build({ jacket, detail }), 'Jacket'), { position, normal } = cloth.geometry.attributes, front = used(cloth).filter(i => position.getZ(i) > .06 && normal.getZ(i) > .5 && position.getY(i) > 1 && position.getY(i) < 1.1)
    const near = Math.min(...front.map(i => Math.abs(position.getX(i))))
    assert.ok(open ? near > .03 : near < .012, `${jacket} ${detail}: ${near}`)
  }
})

/** The points of the jacket closest in round the neck, among the upper 15 mm of the collar, every 12° from 24° past the lapel on one side to the other, as [degrees, corners, shares]. */
function foldOf(root) {
  const { array } = part(root, 'Jacket').geometry.index, points = placesOf(part(root, 'Jacket')), middle = part(root, 'neck').getWorldPosition(new Vector3()), size = root.userData.height ?? 1.75, fold = []
  for (let degrees = 72; degrees <= 288; degrees += 12) {
    const a = degrees*Math.PI/180, out = new Vector3(Math.sin(a), 0, Math.cos(a)), across = new Vector3(out.z, 0, -out.x), at = i => points[i].clone().sub(middle)
    const cuts = []
    for (let i = 0; i < array.length; i += 3) for (let k = 0; k < 3; k++) {
      const [i0, i1] = [array[i+k], array[i+(k+1)%3]], [p, q] = [at(i0), at(i1)], [s, t] = [p.dot(across), q.dot(across)]
      if (s > 0 === t > 0) continue
      const u = s/(s - t), r = p.lerp(q, u), far = r.dot(out)
      if (far > 0 && far < .13*size/1.75) cuts.push([r.y, far, [i0, i1], u])
    }
    const high = Math.max(...cuts.map(([y]) => y)), [, , corners, share] = cuts.filter(([y]) => y > high - .015).reduce((a, b) => a[1] < b[1] ? a : b)
    fold.push([degrees, corners, share])
  }
  return fold
}

/** How far each of those points is from what is worn below or from the skin. Below 0 it is inside. */
function gaps(root, fold) {
  root.updateMatrixWorld(true)
  const jacket = part(root, 'Jacket'), closest = new Vector3(), triangle = new Triangle(), middle = part(root, 'neck').getWorldPosition(new Vector3())
  const layers = ['Skin', 'Shirt', 'Bindings', 'Tailoring'].map(name => part(root, name)).filter(Boolean).map(mesh => [placesOf(mesh), mesh.geometry.index.array])
  return fold.map(([degrees, [a, b], u]) => {
    const p = jacket.getVertexPosition(a, new Vector3()).lerp(jacket.getVertexPosition(b, new Vector3()), u)
    const dx = p.x - middle.x, dz = p.z - middle.z
    let best = Infinity, outside = true
    for (const [points, index] of layers) for (let i = 0; i < index.length; i += 3) {
      if (points[index[i]].distanceTo(p) > .09) continue
      const face = [0, 1, 2].map(k => points[index[i+k]]), cut = []
      best = Math.min(best, triangle.set(...face).closestPointToPoint(p, closest).distanceTo(p))
      // Something further out at the same height has the point inside it.
      face.forEach((a, k) => { const b = face[(k+1)%3]; if (a.y > p.y !== b.y > p.y) { const c = a.clone().lerp(b, (p.y - a.y)/(b.y - a.y)); cut.push([c.x - middle.x, c.z - middle.z]) } })
      if (cut.length < 2) continue
      const [[ax, az], [bx, bz]] = cut, area = dx*(bz-az) - dz*(bx-ax), far = (ax*(bz-az) - az*(bx-ax))/area, along = (ax*dz - az*dx)/area
      if (along >= 0 && along <= 1 && far > 1) outside = false
    }
    return [degrees, best*(outside ? 1000 : -1000)]
  })
}

const necks = [{}, { top: 'polo', figure: 0 }, { top: 'button-up' }, { top: 'roll-neck' }, { figure: 0, weight: -1, muscle: -1 }, { top: 'button-up', figure: 0, weight: 1, muscle: 1 }, { top: 'roll-neck', figure: 1, weight: -1, muscle: -1 }, { figure: 1, weight: 1, muscle: 1 }]

/** The dark inside of the jacket that shows round the neck, in cm², from the worst of eight sides seen from above. */
function insideShown(root) {
  const cell = .003, n = 150, middle = part(root, 'neck').getWorldPosition(new Vector3()), shade = part(root, 'Jacket').geometry.attributes.color
  let worst = 0
  for (let k = 0; k < 8; k++) {
    const a = k*Math.PI/4, toward = new Vector3(Math.sin(a)*.8, .6, Math.cos(a)*.8), right = new Vector3(Math.cos(a), 0, -Math.sin(a)), up = toward.clone().cross(right), depth = new Float32Array(n*n).fill(-9), dark = new Uint8Array(n*n)
    root.traverse(mesh => {
      if (!mesh.isMesh) return
      const points = placesOf(mesh).map(p => p.sub(middle)).map(p => [p.dot(right)/cell + n/2, p.dot(up)/cell + n/2, p.dot(toward)]), index = mesh.geometry.index.array
      for (let i = 0; i < index.length; i += 3) {
        const [p, q, r] = [points[index[i]], points[index[i+1]], points[index[i+2]]], area = (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0])
        if (Math.abs(area) < 1e-9) continue
        const inner = mesh.name === 'Jacket' && (shade.getX(index[i]) + shade.getX(index[i+1]) + shade.getX(index[i+2]))/3 < .57
        for (let y = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]))); y <= Math.min(n-1, Math.max(p[1], q[1], r[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]))); x <= Math.min(n-1, Math.max(p[0], q[0], r[0])); x++) {
          const u = ((x-p[0])*(r[1]-p[1]) - (y-p[1])*(r[0]-p[0]))/area, w = ((q[0]-p[0])*(y-p[1]) - (q[1]-p[1])*(x-p[0]))/area, z = p[2] + u*(q[2]-p[2]) + w*(r[2]-p[2])
          if (u >= 0 && w >= 0 && u + w <= 1 && z > depth[y*n + x]) { depth[y*n + x] = z; dark[y*n + x] = inner }
        }
      }
    })
    worst = Math.max(worst, dark.reduce((sum, d) => sum + d, 0)*cell*cell*1e4)
  }
  return worst
}

test('the collar of a blazer lies close round the neck, or round the collar of the shirt, also in motion', () => {
  const problems = []
  for (const options of necks) for (const detail of ['high', 'low']) {
    const root = build({ ...options, detail }), fold = foldOf(root), worn = options.top, name = JSON.stringify({ ...options, detail })
    // The fold is 3 mm thick, so a turn of the neck may press a shirt that much into it.
    const check = (when, low, high) => { for (const [degrees, gap] of gaps(root, fold)) if (gap < low || gap > high) problems.push(`${name} ${when} ${degrees}°: ${gap.toFixed(1)} mm`) }
    const dark = insideShown(root)
    assert.ok(dark < 12, `${name}: ${dark.toFixed(1)} cm² of the inside shows round the neck`)
    check('at rest', worn ? 0 : 3, worn ? 8 : 12)
    for (const [action, phase] of [['Walk', .25], ['Run', .5], ['Sit', .9999]]) {
      const own = humanActions(root).find(a => a.name === action)
      own.sample(own.duration*phase)
      check(action, worn ? -2.5 : 0, worn ? 11 : 15)
      own.reset()
    }
  }
  assert.deepEqual(problems, [])
})

const shapes = [{}, { figure: 0, weight: 1, muscle: 1 }, { weight: -1, muscle: -1 }, { figure: 0, weight: -1, muscle: -1, height: 1.45 }, { figure: 1, weight: 1, muscle: 1, height: 2.1 }, { figure: 0, weight: 1, muscle: -1 }]

test('a jacket goes clear of a tie and of a bow tie, also seated and in motion', () => {
  const cloth = root => ['Jacket', 'Fastenings'].flatMap(name => triangles(part(root, name)))
  for (const [n, shape] of shapes.entries()) for (const jacket of ['blazer', 'zip']) for (const tie of ['long', 'bow']) for (const detail of ['high', 'low']) {
    const options = { ...shape, jacket, tie, detail, top: n % 2 ? 'polo' : 'button-up' }, root = build(options), what = JSON.stringify(options), clear = (root, when) => assert.equal(crossings(triangles(part(root, 'Tie')), cloth(root)), 0, when + what)
    clear(root, 'standing ')
    // From in front, the closed part of the zip hides the blade and nothing hides the knot.
    if (jacket === 'zip') {
      const silk = placesOf(part(root, 'Tie')), top = Math.max(...silk.map(p => p.y)), size = (shape.height ?? 1.75)/1.75, front = triangles(part(root, 'Jacket')), ray = new Ray(new Vector3(), new Vector3(0, 0, 1)), hit = new Vector3()
      const hidden = p => front.some(([[a, b, c], box]) => box.max.z > p.z && box.min.x <= p.x && box.max.x >= p.x && box.min.y <= p.y && box.max.y >= p.y && (ray.origin.copy(p), ray.intersectTriangle(a, b, c, false, hit)))
      const at = drop => silk.filter(p => top - p.y > drop[0]*size && top - p.y < drop[1]*size && p.z > 0)
      assert.ok(!at([0, tie === 'bow' ? .06 : .035]).some(hidden), 'the knot is covered ' + what)
      if (tie === 'long') assert.ok(at([.17, .5]).every(hidden), 'the blade shows ' + what)
    }
    clear(build({ ...options, stand: 'seat' }), 'seated ')
    for (const [name, phase] of [['Walk', .25], ['Run', .5]]) { const own = humanActions(root).find(a => a.name === name); own.sample(own.duration*phase); clear(root, name + ' ') }
  }
})

test('the cuffs of a shirt come out below those of a zipped jacket and never through them', () => {
  for (const shape of shapes) for (const detail of ['high', 'low']) {
    const root = build({ ...shape, detail, jacket: 'zip', top: 'button-up' }), size = (shape.height ?? 1.75)/1.75, what = JSON.stringify({ ...shape, detail })
    for (const side of ['left', 'right']) {
      const wrist = part(root, side + 'Hand').getWorldPosition(new Vector3()), up = part(root, side + 'LowerArm').getWorldPosition(new Vector3()).sub(wrist).normalize(), ray = new Ray(), hit = new Vector3()
      const above = p => p.clone().sub(wrist).dot(up)/size, near = p => p.distanceTo(wrist) < .09*size
      // The hem hangs beside the wrist, so tell the sleeve by its bones.
      const jacket = part(root, 'Jacket'), { skinIndex, skinWeight } = jacket.geometry.attributes, own = new Set(used(jacket).filter(i => [0, 1, 2, 3].some(k => skinWeight.getComponent(i, k) > .4 && [side + 'LowerArm', side + 'Hand'].includes(jacket.skeleton.bones[skinIndex.getComponent(i, k)].name))))
      const sleeve = triangles(jacket, own).filter(([t]) => t.some(near)), end = Math.min(...sleeve.flatMap(([t]) => t.map(above)))
      const thirds = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [.6, .2, .2], [.2, .6, .2], [.2, .2, .6]]
      const cuff = triangles(part(root, 'Sleeves')).flatMap(([[a, b, c]]) => thirds.map(([u, v, w]) => new Vector3().addScaledVector(a, u).addScaledVector(b, v).addScaledVector(c, w))).filter(near), covered = cuff.filter(p => above(p) > end + .008 && above(p) < end + .032)
      assert.ok(Math.min(...cuff.map(above)) < end - .003, 'no cuff shows ' + what)
      assert.ok(covered.length > 5, 'nothing to look at ' + what)
      for (const p of covered) {
        const out = p.clone().sub(wrist).addScaledVector(up, -above(p)*size).normalize()
        ray.set(p, out)
        assert.ok(sleeve.some(([[a, b, c]]) => ray.intersectTriangle(a, b, c, false, hit)), side + ' cuff shows through ' + what)
      }
    }
  }
})

test('the outside of the standing collar of a zipped jacket lies outside its lining', () => {
  const problems = []
  for (const options of necks) for (const detail of ['high', 'low']) {
    const root = build({ ...options, detail, jacket: 'zip' }), jacket = part(root, 'Jacket'), points = placesOf(jacket), index = jacket.geometry.index.array, tone = jacket.geometry.attributes.color, neck = part(root, 'neck').getWorldPosition(new Vector3())
    const top = Math.max(...points.map(p => p.y)), near = [], ray = new Ray(), hit = new Vector3(), bary = new Vector3()
    for (let i = 0; i < index.length; i += 3) if (Math.max(...[0, 1, 2].map(k => points[index[i+k]].y)) > top - .06) near.push([0, 1, 2].map(k => index[i+k]))
    let walls = 0
    for (let degrees = 100; degrees <= 260; degrees += 4) for (let y = top - .05; y < top; y += .003) {
      const a = degrees*Math.PI/180, out = new Vector3(Math.sin(a), 0, Math.cos(a)), hits = []
      ray.origin.copy(out).multiplyScalar(.4).add(neck).setY(y), ray.direction.copy(out).negate()
      for (const corners of near) {
        const [p, q, r] = corners.map(i => points[i])
        if (!ray.intersectTriangle(p, q, r, false, hit)) continue
        Triangle.getBarycoord(hit, p, q, r, bary)
        hits.push([ray.origin.distanceTo(hit), corners.reduce((sum, i, k) => sum + tone.getX(i)*bary.getComponent(k), 0)])
      }
      hits.sort((a, b) => a[0] - b[0])
      // Two walls close together are the collar. Its outside is the light one.
      if (hits.length !== 2 || hits[1][0] - hits[0][0] > .012) continue
      walls++
      if (hits[0][1] < hits[1][1]) problems.push(`${JSON.stringify({ ...options, detail })} ${degrees}° ${((top - y)*1000).toFixed(0)} mm down`)
    }
    assert.ok(walls > 100, `${JSON.stringify({ ...options, detail })}: only ${walls} places on the collar`)
  }
  assert.deepEqual(problems, [])
})

test('the collar and the lapel of a blazer are one piece with an open notch', () => {
  for (const options of necks) for (const detail of ['high', 'low']) {
    const root = build({ ...options, detail }), name = JSON.stringify({ ...options, detail }), jacket = part(root, 'Jacket'), points = placesOf(jacket), { array } = jacket.geometry.index
    // Faces with an edge at one place count as sewn together.
    const places = new Map(), spot = points.map(p => { const key = p.toArray().map(x => Math.round(x*1e5)).join(); if (!places.has(key)) places.set(key, places.size); return places.get(key) })
    const next = Array.from({ length: array.length/3 }, (_, t) => t), edges = new Map(), find = t => { while (next[t] !== t) t = next[t] = next[next[t]]; return t }
    for (let i = 0; i < array.length; i++) {
      const pair = [spot[array[i]], spot[array[i%3 === 2 ? i-2 : i+1]]], key = pair.sort((a, b) => a - b).join(), t = Math.floor(i/3)
      if (pair[0] === pair[1]) continue
      if (edges.has(key)) next[find(t)] = find(edges.get(key)); else edges.set(key, t)
    }
    const [, [back]] = foldOf(root).find(([degrees]) => degrees === 180), piece = find([...array].findIndex(i => i === back)/3 | 0), sewn = Array.from({ length: array.length/3 }, (_, t) => t).filter(t => find(t) === piece), neck = part(root, 'neck').getWorldPosition(new Vector3()).y
    const low = Math.min(...sewn.map(t => points[array[3*t]].y))
    assert.ok(low < neck - .2 && low > neck - .5, `${name}: the piece of the collar ends ${((neck - low)*1000).toFixed(0)} mm below the neck`)
    // From in front, down each millimetre across: cloth, the notch, cloth.
    for (const side of [1, -1]) {
      const wide = 200, tall = 260, seen = new Uint8Array(wide*tall)
      for (const t of sewn) {
        const [p, q, r] = [0, 1, 2].map(k => { const { x, y } = points[array[3*t+k]]; return [side*x*1000, (neck - y)*1000 + 60] }), area = (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0])
        if (Math.max(...[0, 1, 2].map(k => points[array[3*t+k]].z)) < 0 || Math.abs(area) < 1e-6) continue
        for (let y = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]))); y <= Math.min(tall-1, Math.max(p[1], q[1], r[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]))); x <= Math.min(wide-1, Math.max(p[0], q[0], r[0])); x++) {
          const u = ((x-p[0])*(r[1]-p[1]) - (y-p[1])*(r[0]-p[0]))/area, w = ((q[0]-p[0])*(y-p[1]) - (q[1]-p[1])*(x-p[0]))/area
          if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) seen[y*wide + x] = 1
        }
      }
      // The lowest cloth in each column is the lapel, up to `top`. Over it is the notch, and then the collar.
      const lapel = Array.from({ length: wide }, (_, x) => {
        let foot = tall - 1
        while (foot >= 0 && !seen[foot*wide + x]) foot--
        let top = foot, over = foot
        while (top > 0 && seen[(top - 1)*wide + x]) over = --top
        while (over > 0 && !seen[(over - 1)*wide + x]) over--
        return { foot, top, open: over ? top - over : 0 }
      })
      // It ends at its point, where at most the collar is left. From there the notch goes in to where the two meet.
      const end = lapel.findLastIndex(({ foot, open }, x) => x < wide - 1 && open > 10 && foot - lapel[x+1].foot > 14)
      assert.ok(end > 0, `${name}: the lapel has no point`)
      let notch = end
      while (notch && lapel[notch - 1].open && lapel[notch - 1].top > lapel[notch].top - 10) notch--
      const level = lapel[notch].top, widest = Math.max(...lapel.slice(notch, end + 1).map(({ open }) => open))
      let from = notch
      while (from && lapel[from - 1].foot > level && lapel[from - 1].top < level - 10) from--
      assert.ok(notch - from > 20, `${name}: the seam between them is ${notch - from} mm wide`)
      assert.ok(end - notch > 20, `${name}: the notch is ${end - notch} mm deep`)
      assert.ok(widest > 14 && widest < 42, `${name}: the notch opens ${widest} mm`)
    }
  }
})

test('the jacket ends below the shirt and the waistband, and its sleeves at the wrists', () => {
  for (const body of bodies) for (const detail of ['high', 'low']) {
    const root = build({ ...body, detail }), name = JSON.stringify({ ...body, detail }), size = body.height/1.75, low = Math.min(...heights(part(root, 'Jacket')))
    const top = build({ ...body, detail, jacket: 'none', bottom: 'trousers' }), shirt = Math.min(...heights(part(top, 'Shirt')))
    assert.ok(shirt - low > .045*size && shirt - low < .085*size, `${name}: ${((shirt - low)*1000).toFixed(0)} mm below the shirt`)
    const skeleton = part(root, 'Skin').skeleton, at = bone => new Vector3().setFromMatrixPosition(skeleton.bones.find(b => b.name === bone).matrixWorld)
    root.updateMatrixWorld(true)
    for (const side of ['left', 'right']) {
      const wrist = at(side + 'Hand'), elbow = at(side + 'LowerArm'), way = wrist.clone().sub(elbow).normalize()
      const far = Math.max(...placesOf(part(root, 'Jacket')).map(p => p.clone().sub(wrist)).filter(p => p.length() < .09*size && p.clone().addScaledVector(way, -p.dot(way)).length() < .045*size).map(p => p.dot(way)))
      assert.ok(Math.abs(far) < .022*size, `${name} ${side}: ${(far*1000).toFixed(0)} mm past the wrist`)
    }
  }
})

test('nothing shows through a jacket or a roll-neck, standing, walking, running or sitting down', () => {
  const problems = [], check = (root, name, outer, detail) => {
    const rest = showing(root, { outer })
    if (rest > 1.5) problems.push(`${name} at rest: ${rest.toFixed(1)} cm²`)
    for (const action of humanActions(root)) {
      if (action.name === 'Idle') continue
      for (const phase of { Walk: [.25, .8], Run: [.25, .5, .75], Sit: [.42, .75, .9999] }[action.name]) {
        action.sample(action.duration*phase)
        const area = showing(root, { outer, islands: true })
        // Sitting down, the thighs come up past the front of the hem. A few square centimetres show in the fold there.
        if (area > (action.name === 'Sit' ? 9 : detail === 'low' ? 5 : 1.5)) problems.push(`${name} ${action.name} ${phase}: ${area.toFixed(1)} cm²`)
      }
      action.reset()
    }
  }
  for (const body of bodies) for (const detail of ['high', 'low']) check(build({ ...body, detail }), JSON.stringify({ ...body, detail }), 'Jacket', detail)
  for (const detail of ['high', 'low']) check(build({ jacket: 'none', top: 'roll-neck', figure: 0, detail }), 'roll-neck ' + detail, 'Sleeves', detail)
  assert.deepEqual(problems, [])
})

test('nothing shows through while holding a glass or a mug, seated, on a step or on a ramp', () => {
  for (const options of [{ hold: 'right-mug' }, { jacket: 'zip', hold: 'both', stand: 'seat' }, { stand: 'step', figure: 0, bottom: 'skirt' }, { jacket: 'zip', stand: 'ramp', hold: 'left', detail: 'low' }, { stand: 'seat', detail: 'low', top: 'polo' }])
    assert.ok(showing(build(options), { islands: true }) < 2, JSON.stringify(options))
})

const faces = (root, names) => names.flatMap(name => part(root, name) ? triangles(part(root, name)) : [])
const ends = [{}, { figure: 0, weight: 1, muscle: 1 }, { figure: 0, weight: -1, muscle: -1, height: 1.45 }, { figure: 1, weight: 1, muscle: 1, height: 2.1 }]

test('headphones round the neck rest on a jacket or a roll-neck and never go through them', () => {
  const cloth = ['Jacket', 'Fastenings', 'Tailoring', 'Shirt', 'Skin'], worn = [{ jacket: 'none', top: 'roll-neck' }, { top: 'button-up' }, { top: 'roll-neck' }, { jacket: 'zip' }, { jacket: 'zip', top: 'polo' }]
  worn.forEach((clothes, n) => { for (const detail of ['high', 'low']) for (const shape of [ends[n%4], ends[(n + 2)%4]]) {
    const root = build({ ...clothes, ...shape, detail, headphones: 'neck' }), what = JSON.stringify({ ...clothes, ...shape, detail })
    assert.equal(crossings(faces(root, ['Headphones']), faces(root, cloth)), 0, what)
    // 12 mm lower they would go through.
    part(root, 'Headphones').geometry.translate(0, -.012, 0)
    assert.ok(crossings(faces(root, ['Headphones']), faces(root, cloth)) > 0, what + ' lowered')
  } })
})

test('a bracelet, a watch and a necklace lie outside a roll-neck, and a ring keeps its finger', () => {
  for (const shape of ends) for (const detail of ['high', 'low']) for (const stand of ['flat', 'seat']) {
    const root = build({ jacket: 'none', top: 'roll-neck', ...shape, detail, stand, watch: 'left-sport', bracelet: 'right-cuff', necklace: 'pendant', ring: 'left-ring' }), what = JSON.stringify({ ...shape, detail, stand })
    const own = faces(root, ['Jewellery', 'Watch']), sleeves = faces(root, ['Sleeves'])
    if (stand === 'flat') assert.equal(crossings(own, [...sleeves, ...faces(root, ['Tailoring'])]), 0, what)
    // Where a hand bends the crease may touch the band, but no corner goes in by more than a millimetre.
    let deep = 0
    const at = new Vector3(), out = new Vector3(), face = new Triangle()
    for (const [corners] of own) for (const p of corners) {
      let best = .02, inside = false
      for (const [[a, b, c], box] of sleeves) if (box.distanceToPoint(p) < best) {
        const far = face.set(a, b, c).closestPointToPoint(p, at).distanceTo(p)
        if (far < best) { best = far; inside = at.sub(p).dot(face.getNormal(out)) > 0 }
      }
      if (inside) deep = Math.max(deep, best)
    }
    assert.ok(deep < .001, what + ' ' + deep)
    // The skin under the ring and the hand is still there.
    const { x, y, z } = part(root, 'leftRingProximal').getWorldPosition(new Vector3())
    assert.ok(faces(root, ['Skin']).filter(([, box]) => box.distanceToPoint(at.set(x, y, z)) < .015).length > 8, what)
  }
})

test('a jacket leaves out what it has no room for', () => {
  const plain = build(), more = build({ necklace: 'pearls', bracelet: 'left-cuff', watch: 'right-sport' })
  assert.deepEqual(more.children.map(m => m.name), plain.children.map(m => m.name))
  for (const name of ['necklace', 'bracelet', 'watch']) assert.deepEqual(catalog.recipes.human.parameters[name].when, { jacket: ['none'] }, name)
  assert.ok(part(build({ ring: 'left-ring', earrings: 'hoops' }), 'Jewellery'))
})

test('the measure sees trousers outside the jacket and a patch in the middle of it', () => {
  const root = build(), { position, normal } = part(root, 'Trousers').geometry.attributes
  assert.ok(showing(root) < 1.5)
  const before = position.array.slice()
  for (let i = 0; i < position.count; i++) position.setXYZ(i, position.getX(i) + .025*normal.getX(i), position.getY(i), position.getZ(i) + .025*normal.getZ(i))
  assert.ok(showing(root) > 20)
  position.array.set(before)
  // The shirt behind it, brought out through the front of a zipped jacket.
  const zipped = build({ jacket: 'zip', jacketColour: 'navy' }), jacket = part(zipped, 'Jacket').geometry.attributes, shirt = part(zipped, 'Shirt').geometry
  assert.ok(showing(zipped, { islands: true }) < 1.5)
  const p = new Vector3(), patch = []
  for (let i = 0; i < jacket.position.count; i++) if (Math.hypot(p.fromBufferAttribute(jacket.position, i).x - .08, p.y - 1.12) < .06 && p.z > .05 && jacket.normal.getZ(i) > .3) patch.push(i)
  const faces = [...part(zipped, 'Jacket').geometry.index.array], own = []
  for (let i = 0; i < faces.length; i += 3) if ([0, 1, 2].every(k => patch.includes(faces[i+k]))) own.push(faces[i], faces[i+1], faces[i+2])
  // Give the shirt a copy of that patch 4 mm outside the jacket.
  const spot = shirt.attributes.position, first = [...new Set(own)], place = first.map((i, k) => { spot.setXYZ(k, jacket.position.getX(i), jacket.position.getY(i), jacket.position.getZ(i) + .004); for (let b = 0; b < 4; b++) { shirt.attributes.skinIndex.setComponent(k, b, jacket.skinIndex.getComponent(i, b)); shirt.attributes.skinWeight.setComponent(k, b, jacket.skinWeight.getComponent(i, b)) } return i })
  shirt.setIndex(own.map(i => place.indexOf(i)))
  assert.ok(showing(zipped, { islands: true }) > 5)
})

test('a roll-neck stands round the neck below the jaw and has long sleeves', () => {
  for (const figure of [0, .5, 1]) for (const detail of ['high', 'low']) {
    const root = build({ jacket: 'none', top: 'roll-neck', figure, detail }), neck = part(root, 'Tailoring'), bare = build({ jacket: 'none', figure, detail })
    const rim = Math.max(...heights(neck)), low = Math.min(...heights(neck)), shirt = Math.max(...heights(part(bare, 'Shirt')))
    const inFront = mesh => used(mesh).map(i => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i)).filter(p => Math.abs(p.x) < .012 && p.z > .04 && p.y > 1.4)
    const edge = inFront(neck).reduce((a, b) => a.y > b.y ? a : b), jaw = Math.min(...inFront(part(root, 'Skin')).filter(p => p.y > edge.y - .03 && p.z > edge.z + .01).map(p => p.y))
    assert.ok(rim > shirt + .015 && rim - low > .04, `${figure} ${detail}`)
    assert.ok(edge.y < jaw - .003, `${figure} ${detail}: ${edge.y} by a jaw at ${jaw}`)
    // The skin of the arms is left out below the cloth, but not the hands.
    assert.ok(used(part(root, 'Skin')).length < used(part(bare, 'Skin')).length)
  }
})

test('a statue in a jacket has the shape of the rigged figure', () => {
  for (const options of [{ stand: 'seat', hold: 'right' }, { jacket: 'zip', stand: 'step', figure: 0, bottom: 'dress', top: 'roll-neck' }]) {
    const rigged = build(options), statue = build({ ...options, skeleton: 'none' })
    rigged.updateMatrixWorld(true)
    for (const name of ['Jacket', 'Fastenings', 'Shirt']) {
      const places = placesOf(part(rigged, name)), still = part(statue, name)
      assert.ok(!still.isSkinnedMesh)
      placesOf(still).forEach((p, i) => assert.ok(p.distanceTo(places[i]) < 1e-5, name))
    }
  }
})

test('a jacket moves alike in parts, merged and from a GLB, also with a live face', async () => {
  for (const jacket of ['blazer', 'zip']) {
    const options = { jacket, detail: 'low', jacketPattern: 'checks', top: 'roll-neck' }
    const apart = build(options), merged = build({ ...options, meshes: 'merged' }), live = build({ ...options, meshes: 'merged', expressions: 'live' })
    const bytes = await new GLTFExporter().parseAsync(live, { binary: true }), loaded = (await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')).scene
    const corners = (root, name) => {
      root.updateMatrixWorld(true)
      const { geometry } = figurePart(root, name), first = part(root, 'Figure')?.userData.parts[name][0] ?? 0, mesh = part(root, name) ?? part(root, 'Figure')
      return [...geometry.index.array].map(i => mesh.getVertexPosition(first + i, new Vector3()))
    }
    for (const root of [live, loaded]) humanFace(root).set({ smile: 1, speech: 1, blink: .5 })
    const roots = [apart, merged, live, loaded], actions = roots.map(root => humanActions(root))
    for (const action of ['Walk', 'Run', 'Sit']) for (const name of ['Jacket', 'Fastenings', 'Tailoring']) {
      const [own, ...others] = roots.map((root, i) => { actions[i].find(a => a.name === action).sample(.6); return corners(root, name) })
      others.forEach((places, i) => {
        assert.equal(places.length, own.length)
        const most = Math.max(...places.map((p, k) => p.distanceTo(own[k])))
        assert.ok(most < (i === 2 ? 1e-3 : 1e-6), `${jacket} ${action} ${name} ${['merged', 'live', 'loaded'][i]}: ${most}`)
      })
    }
  }
})
