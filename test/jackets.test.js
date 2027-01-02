import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Quaternion, Ray, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { hit } from '../src/hats.js'
import { jacketCuts } from '../src/jackets.js'
import { child, clothColours, human, humanActions } from '../src/people.js'

const part = (root, name) => root.getObjectByName(name)
const base = { top: 'button-up', shirt: 'white', hair: 'none', skeleton: 'humanoid' }
const bodies = [{}, { weight: 1, age: 85, muscle: 1 }, { weight: -1, muscle: -1, height: 2.1 }, { figure: 0, height: 1.45, weight: 1 }, { waist: -1 }]
const placed = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
const faces = mesh => { const { array } = mesh.geometry.index; return Array.from({ length: array.length/3 }, (_, t) => [...array.subarray(3*t, 3*t + 3)]) }

// The share of the lowest 9 cm of the jacket, in per cent, that lies more than 3 mm inside a leg, as for a shirt in people-detail.test.js.
function buried(root) {
  const [cloth, legs] = ['Jacket', 'Trousers'].map(name => { const mesh = part(root, name); return { rest: mesh.geometry.attributes.position, faces: faces(mesh), at: placed(mesh) } })
  let low = Infinity, inner = 0, all = 0
  for (let i = 0; i < cloth.rest.count; i++) low = Math.min(low, cloth.rest.getY(i))
  const thighs = legs.faces.map(face => face.map(i => legs.at[i])), ray = new Ray(), at = new Vector3()
  for (const face of cloth.faces) {
    if (face.every(i => cloth.rest.getY(i) > low + .09) || face.every(i => Math.abs(cloth.rest.getX(i)) < .08 && cloth.rest.getZ(i) < 0)) continue
    const [a, b, c] = face.map(i => cloth.at[i])
    ray.origin.copy(a).add(b).add(c).divideScalar(3)
    ray.direction.copy(b).sub(a).cross(at.copy(c).sub(a))
    const area = ray.direction.length()
    if (!area) continue
    ray.direction.normalize()
    all += area
    let near = .045, inside = false
    for (const [p, q, r] of thighs) if (ray.intersectTriangle(p, q, r, false, at)) {
      const far = at.distanceTo(ray.origin)
      if (far < near) { near = far; inside = p.clone().sub(q).cross(at.copy(r).sub(q)).dot(ray.direction) < 0 }
    }
    if (inside && near > .003) inner += area
  }
  return 100*inner/all
}

// How many millimetres any place of the shirt beside the opening stands out in front of the jacket.
function through(root) {
  const jacket = part(root, 'Jacket'), shirt = part(root, 'Shirt'), rest = jacket.geometry.attributes.position, worn = shirt.geometry.attributes.position
  const at = placed(jacket).map(p => p.multiplyScalar(1000)), cloth = faces(jacket).flat().flatMap(i => at[i].toArray()), drawn = new Set(shirt.geometry.index.array)
  const ahead = new Vector3(0, 0, 1).transformDirection(part(root, 'upperChest').matrixWorld), points = placed(shirt)
  const front = Array.from({ length: rest.count }, (_, i) => i).filter(i => rest.getZ(i) > .03)
  let worst = 0, low = Infinity
  for (let i = 0; i < rest.count; i++) low = Math.min(low, rest.getY(i))
  for (const i of drawn) {
    // The lowest part lies over the lap when the legs bend, and is measured against them above.
    if (worn.getZ(i) < .03 || worn.getY(i) < low + .12) continue
    const beside = Math.min(...front.filter(j => Math.abs(rest.getY(j) - worn.getY(i)) < .02 && rest.getX(j)*worn.getX(i) > 0).map(j => Math.abs(rest.getX(j))))
    if (!(Math.abs(worn.getX(i)) > beside + .008)) continue
    // From 40 mm behind it, the first cloth ahead is the jacket's.
    const p = points[i].multiplyScalar(1000).addScaledVector(ahead, -40), far = hit(cloth, p, ahead)
    // A fold of the jacket can lie behind it in a lap, with the jacket's own front still over it.
    if (far < 40 && !(hit(cloth, p.addScaledVector(ahead, 40), ahead) < 20)) worst = Math.max(worst, 40 - far)
  }
  return worst
}

test('a jacket hangs outside the legs and the shirt on every body, standing, in the four actions and on a seat', () => {
  for (const [n, body] of bodies.entries()) for (const detail of ['high', 'low']) {
    const options = { ...base, ...body, detail, jacket: n % 2 ? 'zip' : 'blazer' }, what = JSON.stringify(options), { root } = human(options)
    const look = when => {
      root.updateMatrixWorld(true)
      const share = buried(root), out = through(root)
      assert.ok(share < 4.5, `${share.toFixed(1)} % of the hem in a leg, ${when} ${what}`)
      assert.ok(out < 4, `the shirt ${out.toFixed(1)} mm through, ${when} ${what}`)
    }
    look('standing')
    for (const action of humanActions(root)) for (const t of action.name === 'Sit' ? [1] : [.25, .75]) { action.sample(t*action.duration); look(action.name + ' ' + t) }
  }
})

test('a jacket goes with crossed legs and a hand on a table', () => {
  for (const [options, most] of [[{ jacket: 'blazer', legs: 'left-knee' }, 8], [{ jacket: 'zip', legs: 'right-ankle', detail: 'low' }, 8], [{ jacket: 'blazer', rest: 'left' }, 4.5], [{ jacket: 'zip', rest: 'both', top: 't-shirt', detail: 'low' }, 4.5]]) {
    const { root } = human({ ...base, stand: 'seat', ...options }), share = buried(root)
    assert.ok(share < most, `${share.toFixed(1)} % ${JSON.stringify(options)}`)
    assert.ok(placed(part(root, 'Jacket')).every(p => p.toArray().every(Number.isFinite)))
  }
  assert.ok(part(human({ ...base, stand: 'seat', jacket: 'blazer', legs: 'left-knee', bottom: 'skirt' }).root, 'Jacket'))
})

test('a long sleeve is one whole cloth from the shoulder to the cuff at any bend, with no arm drawn under it', () => {
  for (const options of [{ jacket: 'blazer' }, { jacket: 'zip', top: 't-shirt' }, { sleeves: 'long' }, { top: 'roll-neck' }, { top: 'long-sleeve' }, { top: 'hoodie' }]) for (const detail of ['high', 'low']) {
    const { root } = human({ ...base, ...options, detail }), what = JSON.stringify({ ...options, detail }), sleeves = part(root, options.jacket ? 'Jacket' : 'Sleeves')
    const { position, skinIndex, skinWeight } = sleeves.geometry.attributes, elbow = part(root, 'leftLowerArm').getWorldPosition(new Vector3())
    // Skin starts again inside the cuff, or at low detail at least below what bends.
    const skin = part(root, 'Skin'), high = Math.max(...[...new Set(skin.geometry.index.array)].filter(i => skin.geometry.attributes.position.getX(i) > .17 && skin.geometry.attributes.position.getY(i) < 1.4).map(i => skin.geometry.attributes.position.getY(i)))
    const cuff = Math.min(...Array.from({ length: position.count }, (_, i) => i).filter(i => position.getX(i) > .17).map(i => position.getY(i)))
    assert.ok(high > cuff + .015 && high < elbow.y - .045, `${high} ${cuff} ${what}`)
    // Bend the elbow: no edge between the two bones stretches open, since both sides share their vertices.
    const at = degrees => { part(root, 'leftLowerArm').rotation.x = -degrees*Math.PI/180; root.updateMatrixWorld(true); return placed(sleeves) }
    const straight = at(0), bent = at(150), bones = sleeves.skeleton.bones.map(b => b.name)
    assert.ok(bent.flatMap(p => p.toArray()).every(Number.isFinite))
    const shared = Array.from({ length: position.count }, (_, i) => i).filter(i => bones[skinIndex.getX(i)] === 'leftLowerArm' && skinWeight.getY(i) > 0)
    assert.ok(shared.length >= 12, `${shared.length} vertices bend with both bones ${what}`)
    for (const face of faces(sleeves)) for (let k = 0; k < 3; k++) {
      const [a, b] = [face[k], face[(k + 1)%3]], before = straight[a].distanceTo(straight[b]), after = bent[a].distanceTo(bent[b])
      assert.ok(after < before + .09, `${before} ${after} ${what}`)
    }
  }
})

test('jackets, the roll-neck and long sleeves can be combined, and unknown choices are refused', () => {
  const worn = o => human({ hair: 'none', ...o }).root
  assert.ok(!part(worn({ shirt: 'none', jacket: 'blazer' }), 'Jacket'), 'no jacket without a shirt')
  assert.ok(!part(worn({ top: 'roll-neck', tie: 'long' }), 'Tie'), 'no tie on a roll-neck')
  const tee = worn({ top: 'long-sleeve', tie: 'long', watch: 'left-classic' })
  assert.ok(!part(tee, 'Tie') && !part(tee, 'Watch') && !part(tee, 'Tailoring'), 'a long-sleeved T-shirt has no collar or tie and covers a watch')
  assert.ok(!part(worn({ jacket: 'zip', watch: 'left-classic' }), 'Watch'), 'the sleeve covers a watch')
  for (const bottom of ['skirt', 'dress']) assert.ok(part(worn({ jacket: 'blazer', bottom }), 'Jacket') && part(worn({ jacket: 'zip', bottom }), 'Skirt'))
  const sand = part(worn({ jacket: 'blazer', jacketColour: 'sand' }), 'Jacket'), checked = part(worn({ jacket: 'blazer', jacketPattern: 'checks' }), 'Jacket')
  assert.equal(sand.material.color.getHex(), new (sand.material.color.constructor)(clothColours.sand).getHex())
  assert.equal(checked.material.map.name, 'checks')
  for (const key of ['jacket', 'jacketColour', 'jacketPattern', 'sleeves', 'top']) assert.throws(() => human({ [key]: 'toString' }), RangeError)
  const { parameters: p } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.human
  assert.deepEqual([p.jacket.enum, p.jacketColour.enum], [jacketCuts, Object.keys(clothColours)])
})

test('at low detail a jacket is light and joins the one mesh, and a GLB keeps it', async () => {
  const { root } = human({ ...base, jacket: 'blazer', jacketPattern: 'marl', detail: 'low' })
  assert.ok(part(root, 'Jacket').geometry.index.count/3 < 2200, String(part(root, 'Jacket').geometry.index.count/3))
  const merged = human({ ...base, jacket: 'blazer', detail: 'low', meshes: 'merged' }).root
  assert.ok(!part(merged, 'Jacket') && part(merged, 'Figure').userData.parts)
  installCanvas()
  const data = await new GLTFExporter().parseAsync(root, { binary: true }), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(data, '')
  assert.deepEqual(part(scene, 'Jacket').geometry.attributes.position.array, part(root, 'Jacket').geometry.attributes.position.array)
})

// The skin round the neck, in square centimetres, that stands out through the cloth.
function bared(root) {
  const skin = part(root, 'Skin'), rest = skin.geometry.attributes.position, at = placed(skin), middle = part(root, 'neck').getWorldPosition(new Vector3()).y, side = new Vector3()
  const cloth = ['Shirt', 'Tailoring', 'Bindings', 'Sleeves'].filter(name => part(root, name)).flatMap(name => { const mesh = part(root, name), p = placed(mesh); return faces(mesh).filter(f => f.some(i => p[i].y > middle - .4 && Math.abs(p[i].x) < .35)).flatMap(f => f.flatMap(i => p[i].toArray())) })
  let sum = 0
  for (const face of faces(skin)) {
    if (!face.every(i => rest.getY(i) < middle + .04 && rest.getY(i) > middle - .26 && Math.abs(rest.getX(i)) < .23)) continue
    const [a, b, c] = face.map(i => at[i]), way = b.clone().sub(a).cross(side.copy(c).sub(a)), area = way.length()/2
    if (!area) continue
    const place = a.clone().add(b).add(c).divideScalar(3)
    way.normalize()
    if (hit(cloth, place, way.clone().negate()) < .02 && !(hit(cloth, place, way) < .08)) sum += area
  }
  return sum*1e4
}

test('a raised arm lifts no skin through the cloth round the neck, and every body leaves out the same skin', () => {
  for (const top of ['t-shirt', 'long-sleeve', 'hoodie', 'button-up', 'roll-neck', 'christmas-jumper']) for (const detail of ['high', 'low']) {
    let index
    for (const body of bodies.slice(0, 3)) {
      const { root } = human({ ...base, ...body, top, detail }), what = JSON.stringify({ ...body, top, detail }), arm = part(root, 'leftUpperArm'), own = part(root, 'Skin').geometry.index.array
      index ??= own
      assert.deepEqual(own, index)
      const before = bared(root)
      for (const [ahead, out] of [[60, 0], [0, 60]]) {
        arm.rotation.set(-ahead*Math.PI/180, 0, out*Math.PI/180)
        root.updateMatrixWorld(true)
        const more = bared(root) - before
        assert.ok(more < 4, `${more.toFixed(1)} cm² of skin through the cloth, ${ahead}° ahead and ${out}° out ${what}`)
      }
    }
  }
})

test('a rolled sleeve stays whole at any bend', () => {
  for (const sleeves of ['rolled', 'elbow']) for (const body of [...bodies, { weight: -.7 }, { weight: -1 }]) for (const detail of ['high', 'low']) {
    const { root } = human({ ...base, ...body, detail, sleeves }), what = JSON.stringify({ ...body, detail, sleeves }), roll = part(root, 'Sleeves'), sides = faces(roll)
    const bend = (elbow, arm) => { part(root, 'leftLowerArm').rotation.x = -elbow*Math.PI/180; part(root, 'leftUpperArm').rotation.x = -arm*Math.PI/180; root.updateMatrixWorld(true) }
    const rest = placed(roll), { skinIndex, skinWeight } = roll.geometry.attributes, before = roll.skeleton.bones.map(bone => bone.matrixWorld.clone().invert())
    const normal = (at, [a, b, c]) => at[b].clone().sub(at[a]).cross(at[c].clone().sub(at[a]))
    // The bone that carries most of each vertex.
    const carrier = i => skinIndex.getComponent(i, [0, 1, 2, 3].reduce((a, b) => skinWeight.getComponent(i, b) > skinWeight.getComponent(i, a) ? b : a))
    for (const [elbow, arm] of [[90, 0], [135, 50], [150, 60]]) {
      bend(elbow, arm)
      const at = placed(roll), moved = roll.skeleton.bones.map((bone, i) => bone.matrixWorld.clone().multiply(before[i]))
      let turned = 0, all = 0
      for (const face of sides) {
        if (rest[face[0]].x < 0) continue
        // Where the cloth tears it turns inside out, seen from every bone that carries it.
        const now = normal(at, face), size = now.length(), old = normal(rest, face)
        all += size
        if (face.every(i => old.clone().transformDirection(moved[carrier(i)]).dot(now) < 0)) turned += size
      }
      assert.ok(turned < .055*all, `${(100*turned/all).toFixed(1)} % of the roll inside out at ${elbow} ${what}`)
    }
  }
})

test('a sleeve rolled to the elbow ends just under it, with the arm whole from there', () => {
  for (const body of bodies) for (const detail of ['high', 'low']) {
    const { root } = human({ ...base, ...body, detail, sleeves: 'elbow', watch: 'left-classic' }), what = JSON.stringify({ ...body, detail })
    const [elbow, wrist] = ['leftLowerArm', 'leftHand'].map(name => part(root, name).getWorldPosition(new Vector3()).y), left = name => { const mesh = part(root, name), at = placed(mesh); return { at, faces: faces(mesh).filter(face => face.every(i => at[i].x > .1)) } }
    const lowest = mesh => Math.min(...placed(mesh).filter(p => p.x > 0).map(p => p.y)), end = lowest(part(root, 'Sleeves'))
    const higher = end - lowest(part(human({ ...base, ...body, detail }).root, 'Sleeves'))
    assert.ok(end < elbow - .03 && higher > .035*(body.height ?? 1.75)/1.75, `it ends ${((elbow - end)*1000).toFixed()} mm under the elbow, ${(higher*1000).toFixed()} higher than rolled ${what}`)
    const skin = left('Skin'), middle = .5*(elbow + wrist), edges = new Map(), place = i => skin.at[i].toArray().map(v => Math.round(1e5*v)).join()
    for (const face of skin.faces) for (let k = 0; k < 3; k++) { const [p, q] = [place(face[k]), place(face[(k + 1)%3])]; if (edges.has(q + ' ' + p)) edges.delete(q + ' ' + p); else edges.set(p + ' ' + q, skin.at[face[k]].y) }
    // The skin is open only where the sleeve hides it.
    for (const y of edges.values()) assert.ok(y > end || y < wrist, `the skin is open ${((end - y)*1000).toFixed()} mm under the sleeve ${what}`)
    assert.ok(skin.faces.some(face => skin.at[face[0]].y < middle) && part(root, 'Watch'), what)
  }
})

test('the collar of a shirt stays inside a zip jacket', () => {
  for (const body of bodies) for (const top of ['button-up', 'polo']) for (const pose of [{}, { stand: 'seat', rest: 'left', surface: .72 }]) for (const detail of ['high', 'low']) {
    const options = { ...base, ...body, ...pose, top, jacket: 'zip', detail }
    let root
    try { root = human(options).root } catch (error) { if (error instanceof RangeError && pose.rest) continue; throw error }
    const collar = part(root, 'Tailoring'), at = placed(collar), jacket = part(root, 'Jacket'), p = placed(jacket), cloth = faces(jacket).flatMap(f => f.flatMap(i => p[i].toArray()))
    // Going in from the collar to the middle of the neck, no jacket comes first. At the back its own stand may.
    const neck = part(root, 'neck').getWorldPosition(new Vector3())
    const out = [...new Set(collar.geometry.index.array)].filter(i => at[i].z > neck.z && hit(cloth, at[i], neck.clone().setY(at[i].y).sub(at[i]).normalize()) < .03)
    assert.ok(out.length < 3, `${out.length} corners of the collar outside the jacket ${JSON.stringify(options)}`)
  }
})

test("a blazer's collar lies against the neck behind, with the shirt's inside it", () => {
  for (const [make, body] of [...bodies.map(body => [human, body]), [child, {}]]) for (const dressed of [{}, { tie: 'long' }, { top: 'polo' }]) for (const detail of ['high', 'low']) {
    if (make === child && Object.keys(dressed).length) continue
    const options = { ...base, ...body, ...dressed, jacket: 'blazer', detail }, { root } = make(options)
    const [jacket, collar, skin] = ['Jacket', 'Tailoring', 'Skin'].map(name => { const mesh = part(root, name), at = placed(mesh); return faces(mesh).flatMap(face => face.flatMap(i => at[i].toArray())) })
    const neck = part(root, 'neck').getWorldPosition(new Vector3()), size = (options.height ?? (make === child ? 1.3 : 1.75))/1.75
    for (let turn = -60; turn <= 60; turn += 15) {
      const way = new Vector3(Math.sin(turn*Math.PI/180), 0, -Math.cos(turn*Math.PI/180)), back = way.clone().negate(), from = y => neck.clone().addScaledVector(way, .3).setY(y)
      let top, gap
      for (let y = neck.y - .03*size; y < neck.y + .1*size; y += .003*size) {
        const cloth = hit(jacket, from(y), back)
        if (cloth > .3) continue
        assert.ok(hit(collar, from(y), back) > cloth - .0005, `the shirt's collar outside at ${turn}° ${JSON.stringify(options)}`)
        top = y; gap = hit(skin, from(y), back) - cloth
      }
      assert.ok(top && gap < .034*size, `${(1000*gap/size).toFixed(1)} mm from the neck at ${turn}° ${JSON.stringify(options)}`)
    }
  }
})

test('a long sleeve narrows over the upper arm, and nothing but the sleeve moves', () => {
  for (const detail of ['high', 'low']) for (const [make, body] of [...bodies.map(b => [human, b]), ...[{ age: 4 }, { age: 14, weight: 1 }].map(b => [child, b])]) {
    const shirt = top => part(make({ ...body, detail, top, skeleton: 'humanoid', hair: 'none' }).root, 'Shirt'), cloth = shirt('long-sleeve'), what = JSON.stringify({ ...body, detail })
    const short = shirt('button-up').geometry.attributes, long = cloth.geometry.attributes, names = cloth.skeleton.bones.map(b => b.name), moved = [0, 0], own = (a, i) => new Vector3().fromBufferAttribute(a.position, i)
    // Every long sleeve starts on the same cut.
    for (const more of make === human ? [{ top: 'roll-neck' }, { top: 'christmas-jumper' }, { top: 'button-up', sleeves: 'long' }] : [{ top: 'button-up', sleeves: 'long' }]) {
      const other = part(make({ ...body, detail, ...more, skeleton: 'humanoid', hair: 'none' }).root, 'Shirt').geometry.attributes
      for (let i = 0; i < long.position.count; i += 7) assert.ok(own(other, i).distanceTo(own(long, i)) < 1e-6, what + JSON.stringify(more))
    }
    assert.equal(short.position.count, long.position.count)
    for (let i = 0; i < long.position.count; i++) {
      const drawn = own(short, i).distanceTo(own(long, i))
      if (drawn < 1e-6) continue
      assert.ok(drawn < .035, `${drawn} ${what}`)
      const weights = [0, 1, 2, 3].filter(k => /^(left|right)(Upper|Lower)Arm/.test(names[long.skinIndex.getComponent(i, k)])).reduce((sum, k) => sum + long.skinWeight.getComponent(i, k), 0)
      assert.ok(weights > .3, `a vertex of the body moves, ${weights} of it goes with the arm ${what}`)
      moved[Number(long.position.getX(i) > 0)]++
    }
    assert.ok(moved.every(n => n > 20) && Math.abs(moved[0] - moved[1]) < 20, `${moved} ${what}`)
  }
})

test('a turned forearm and a bent hand bring no skin through a long sleeve, and every body leaves out the same skin', () => {
  for (const look of [{ jacket: 'blazer' }, { top: 't-shirt', jacket: 'zip' }, { top: 'roll-neck' }, { top: 'christmas-jumper' }, { top: 'long-sleeve' }, { top: 'hoodie' }, { top: 'hoodie', jacket: 'zip' }, { sleeves: 'long' }]) for (const detail of ['high', 'low']) {
    let index
    for (const body of bodies) {
      const { root } = human({ ...base, ...look, ...body, detail }), what = JSON.stringify({ ...look, ...body, detail }), skin = part(root, 'Skin')
      index ??= skin.geometry.index.array
      assert.deepEqual(skin.geometry.index.array, index)
      const arm = part(root, 'leftLowerArm'), hand = part(root, 'leftHand'), down = hand.position.clone().normalize(), still = [arm, hand].map(bone => bone.quaternion.clone())
      const wrist = hand.getWorldPosition(new Vector3()), up = arm.getWorldPosition(new Vector3()).sub(wrist).normalize(), size = (body.height ?? 1.75)/1.75
      // The skin from 16 mm above the wrist. A cuff ends 12 mm above it at most, and no skin is drawn halfway up the arm.
      const at = placed(skin), along = at.map(p => p.clone().sub(wrist).dot(up)), near = faces(skin).filter(f => f.every(i => at[i].distanceTo(wrist) < .25*size)), top = Math.max(...near.flat().map(i => along[i]))/size
      assert.ok(top > .016 && top < .08, `the skin ends ${top} above the wrist ${what}`)
      const own = near.filter(f => f.reduce((sum, i) => sum + along[i], 0)/3 > .016*size)
      for (const [turn, flex, elbow] of [[90, 40, 0], [-90, -40, 0], [0, 40, 150], [45, -40, 90]]) {
        arm.quaternion.copy(still[0]).premultiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -elbow*Math.PI/180)).multiply(new Quaternion().setFromAxisAngle(down, turn*Math.PI/180))
        hand.quaternion.copy(still[1]).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), flex*Math.PI/180)).multiply(new Quaternion().setFromAxisAngle(down, turn/2*Math.PI/180))
        root.updateMatrixWorld(true)
        const at = placed(skin), middle = hand.getWorldPosition(new Vector3()), way = arm.getWorldPosition(new Vector3()).sub(middle).normalize()
        const cloth = ['Jacket', 'Sleeves'].filter(name => part(root, name)).flatMap(name => { const mesh = part(root, name), p = placed(mesh); return faces(mesh).filter(f => f.some(i => p[i].distanceTo(middle) < .25*size)).flatMap(f => f.flatMap(i => p[i].toArray())) })
        // Straight out from the middle of the arm there is always cloth outside the skin.
        const bare = own.flatMap(face => [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [1, 1, 0], [0, 1, 1], [1, 0, 1]].filter(share => {
          const sum = share[0] + share[1] + share[2], place = face.reduce((all, i, k) => all.addScaledVector(at[i], share[k]/sum), new Vector3()).sub(middle), high = place.dot(way)
          return high > .02*size && !(hit(cloth, place.clone().add(middle), place.addScaledVector(way, -high).normalize()) < .1)
        }))
        assert.equal(bare.length, 0, `skin through the sleeve, forearm ${turn}°, hand ${flex}° and elbow ${elbow}° ${what}`)
      }
    }
  }
})

test('a coat shares its hip seam and follows the lap on adult and child, live and from GLB', async () => {
  installCanvas()
  assert.ok(part(human({ jacket: 'coat' }).root, 'Coattails'))
  assert.ok(!part(human({ jacket: 'coat', shirt: 'none' }).root, 'Coattails'))
  for (const [make, clothes] of [[human, {}], [child, { age: 9, bottom: 'skirt' }]]) for (const detail of ['low', 'high']) {
    const { root } = make({ ...base, ...clothes, detail, jacket: 'coat', jacketColour: '#986044', jacketPattern: 'checks' })
    const tails = part(root, 'Coattails')
    assert.equal(tails.material.map.name, 'checks')
    assert.equal(tails.material.color.getHex(), part(root, 'Jacket').material.color.getHex())
    assert.equal(part(root, 'Fastenings').geometry.attributes.position.count, 3*(detail === 'low' ? 18 : 70))
    assert.equal(tails.skeleton.bones.filter(b => /^Skirt\d/.test(b.name)).length, 72)
    assert.equal(!!part(root, 'Skirt'), !!clothes.bottom)
    const data = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(data, '')
    for (const model of [root, scene]) {
      model.updateMatrixWorld(true)
      const cloth = part(model, 'Coattails'), world = name => part(model, name).getWorldPosition(new Vector3())
      const knee = world('leftLowerLeg'), long = world('leftUpperLeg').distanceTo(knee)
      const hem = Math.min(...placed(cloth).map(p => p.y))
      assert.ok(hem > knee.y && hem < knee.y + .22*long, 'the hem sits just above the knee')
      for (const action of humanActions(model)) {
        action.sample(action.duration*({ Walk: .8, Run: .25, Sit: 1 }[action.name] ?? 0))
        model.updateMatrixWorld(true)
        const key = p => p.toArray().map(x => Math.round(x*1e5)).join()
        const upper = new Set(placed(part(model, 'Jacket')).map(key)), lower = placed(cloth)
        assert.ok(lower.filter(p => upper.has(key(p))).length > 12, action.name + ' opens the seam')
        if (action.name === 'Sit') assert.ok(Math.max(...lower.map(p => p.z)) > world('hips').z + .65*long, 'the coat falls across the lap')
        action.reset()
      }
    }
  }
})

// #258: sample the back half of each cross-section in the frame of the hips.
// Where both layers meet a ray, the skirt must be the inner one.
function checkBlazer(root, when) {
  root.updateMatrixWorld(true)
  const hip = side => part(root, side + 'UpperLeg').getWorldPosition(new Vector3())
  const centre = hip('left').lerp(hip('right'), .5), turn = part(root, 'hips').getWorldQuaternion(new Quaternion()).invert()
  const layers = ['Jacket', 'Skirt'].map(name => {
    const mesh = part(root, name), points = placed(mesh).map(p => p.sub(centre).applyQuaternion(turn))
    return faces(mesh).map(f => f.map(i => points[i]))
  })
  const ray = new Ray(), hit = new Vector3()
  let samples = 0, least = Infinity
  for (let y = -30; y <= 80; y += 5) {
    ray.origin.set(0, y/1000, 0)
    const rings = layers.map(faces => faces.filter(f => f.some(p => p.y <= ray.origin.y) && f.some(p => p.y >= ray.origin.y)))
    for (let angle = -90; angle <= 90; angle += 3) {
      const a = angle*Math.PI/180
      ray.direction.set(Math.sin(a), 0, -Math.cos(a))
      const [jacket, skirt] = rings.map(ring => {
        let outer = 0
        for (const [a, b, c] of ring) if (ray.intersectTriangle(a, b, c, false, hit)) outer = Math.max(outer, hit.dot(ray.direction))
        return outer
      })
      if (jacket && skirt) { samples++; least = Math.min(least, jacket - skirt) }
    }
  }
  assert.ok(samples > 800, when + ' covers the hips')
  assert.ok(least > 0, when + ' clearance in mm: ' + least*1000)
}

test('the blazer covers the skirt at the back and hips when sitting and moving, live and from GLB', async () => {
  installCanvas()
  for (const detail of ['low', 'high']) {
    const { root } = child({ age: 9, hair: 'bob', shirt: 'white', trousers: 'navy', bottom: 'skirt', skirt: 'sand', shoes: 'wine',
      detail, stand: 'seat', jacketColour: 'dark-green', jacket: 'blazer', skeleton: 'humanoid' })
    checkBlazer(root, detail + ' seated')
    const data = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(data, '')
    checkBlazer(scene, detail + ' seated GLB')
    const moving = child({ age: 9, detail, jacket: 'blazer', bottom: 'skirt', skeleton: 'humanoid' }).root
    for (const action of humanActions(moving)) {
      action.sample(action.duration*.75)
      checkBlazer(moving, detail + ' ' + action.name)
      action.reset()
    }
  }
})
