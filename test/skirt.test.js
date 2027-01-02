import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Triangle, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { pixelRows } from '../ci/pixels.js'
import { frontAt, vertices } from '../src/clothes.js'
import { figurePart } from '../src/merged-figure.js'
import { human, humanActions, humanFace } from '../src/people.js'
import { skirtHanger } from '../src/skirt.js'
import { installCanvas } from '../tools/node-canvas.js'

installCanvas()

const part = (root, name) => root.getObjectByName(name)
const build = options => human({ hair: 'none', skeleton: 'humanoid', bottom: 'skirt', ...options }).root
const placesOf = mesh => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
const sidesOf = mesh => mesh.geometry.attributes.position.count > 800 ? 96 : 24

/**
 * The bare skin and briefs that show through the cloth, in cm², from the worst of eight sides and two heights.
 * It draws the figure in a small depth buffer. The waist and the hem are closed, so that only holes count.
 */
function bare(root, deep) {
  const cell = .006, span = 1.3, n = Math.ceil(span/cell), skirt = part(root, 'Skirt'), sides = sidesOf(skirt), wide = sides + 1
  root.updateMatrixWorld(true)
  const cloth = placesOf(skirt), index = [...skirt.geometry.index.array], rows = cloth.length/wide
  for (const row of [sides > 24 ? 1 : 0, rows - 3]) {
    const middle = cloth.slice(row*wide, (row+1)*wide).reduce((sum, p) => sum.addScaledVector(p, 1/wide), new Vector3()), at = cloth.push(middle) - 1
    for (let i = 0; i < sides; i++) index.push(row*wide + i, row*wide + i + 1, at)
  }
  const skeleton = part(root, 'Skin').skeleton, height = name => skeleton.boneInverses[skeleton.bones.findIndex(b => b.name === name)].elements[13]*-1
  const hip = height('leftUpperLeg'), knee = height('leftLowerLeg'), centre = part(root, 'hips').getWorldPosition(new Vector3())
  const body = ['Briefs', 'Legs'].map(name => {
    const mesh = part(root, name), { position } = mesh.geometry.attributes, covered = i => name === 'Briefs' || (hip - position.getY(i))/(hip - knee) < deep
    const kept = [], all = mesh.geometry.index.array
    for (let i = 0; i < all.length; i += 3) if ([0, 1, 2].every(k => covered(all[i+k]))) kept.push(all[i], all[i+1], all[i+2])
    return [placesOf(mesh), kept]
  })
  const shirt = part(root, 'Shirt'), top = placesOf(shirt)
  let worst = 0
  for (let k = 0; k < 8; k++) for (const pitch of [0, .4]) {
    const a = k*Math.PI/4, toward = new Vector3(Math.sin(a)*Math.cos(pitch), Math.sin(pitch), Math.cos(a)*Math.cos(pitch)), right = new Vector3(Math.cos(a), 0, -Math.sin(a)), up = toward.clone().cross(right)
    const draw = (points, index, seen) => {
      const flat = points.map(p => { const q = p.clone().sub(centre); return [q.dot(right)/cell + n/2, q.dot(up)/cell + n/2 + 20, q.dot(toward)] })
      for (let i = 0; i < index.length; i += 3) {
        const [p, q, r] = [flat[index[i]], flat[index[i+1]], flat[index[i+2]]], area = (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0])
        if (Math.abs(area) < 1e-9) continue
        for (let y = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]))); y <= Math.min(n-1, Math.max(p[1], q[1], r[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]))); x <= Math.min(n-1, Math.max(p[0], q[0], r[0])); x++) {
          const u = ((x-p[0])*(r[1]-p[1]) - (y-p[1])*(r[0]-p[0]))/area, w = ((q[0]-p[0])*(y-p[1]) - (q[1]-p[1])*(x-p[0]))/area
          if (u >= 0 && w >= 0 && u + w <= 1) seen(y*n + x, p[2] + u*(q[2]-p[2]) + w*(r[2]-p[2]))
        }
      }
    }
    const front = new Float32Array(n*n).fill(-9), shown = new Set()
    draw(cloth, index, (i, z) => { front[i] = Math.max(front[i], z) })
    draw(top, shirt.geometry.index.array, (i, z) => { front[i] = Math.max(front[i], z) })
    for (const [points, index] of body) draw(points, index, (i, z) => { if (z > front[i]) shown.add(i) })
    worst = Math.max(worst, shown.size*cell*cell*1e4)
  }
  return worst
}

/** How far the hands are outside the cloth, in metres. Negative inside. */
function clearance(root) {
  root.updateMatrixWorld(true)
  const skin = part(root, 'Skin'), skirt = part(root, 'Skirt'), cloth = placesOf(skirt), index = skirt.geometry.index.array, { skinIndex } = skin.geometry.attributes
  const wide = sidesOf(skirt) + 1, last = cloth.length - 4*wide, faces = []
  const at = new Vector3(), out = new Vector3()
  for (let i = 0; i < index.length; i += 3) if (Math.max(index[i], index[i+1], index[i+2]) < last) {
    const [a, b, c] = [0, 1, 2].map(k => cloth[index[i+k]])
    faces.push({ face: new Triangle(a, b, c), middle: a.clone().add(b).add(c).divideScalar(3), hem: Math.max(index[i], index[i+1], index[i+2]) >= last - wide })
  }
  let least = Infinity
  placesOf(skin).forEach((p, i) => {
    if (!/Hand|Thumb|Index|Middle|Ring|Little/.test(skin.skeleton.bones[skinIndex.getX(i)].name)) return
    let near = [], best = .05
    for (const f of faces) {
      if (f.middle.distanceTo(p) > .11) continue
      const far = f.face.closestPointToPoint(p, at).distanceTo(p)
      if (far < best - 1e-7) { best = far; near = [f] }
      else if (near.length && far < best + 1e-7) near.push(f)
    }
    // Past the hem a finger may lie on the bare thigh. At an edge of a fold both its faces say which side is out.
    if (near.length && !near.every(f => f.hem)) {
      near[0].face.closestPointToPoint(p, at).sub(p).negate()
      const facing = near.reduce((sum, f) => sum.add(f.face.getNormal(out)), new Vector3()).normalize()
      least = Math.min(least, at.dot(facing))
    }
  })
  return least
}

const bodies = [
  { figure: 0, weight: 1, muscle: 1, height: 1.5 }, { figure: 1, weight: 1, muscle: -1, height: 2.1 },
  { figure: 0, weight: -1, muscle: -1, height: 2.1, bottom: 'dress' }, { figure: 1, weight: -1, muscle: 1, height: 1.5, bottom: 'dress' },
  { figure: 0, waist: -1 }, { figure: 0, waist: 1, weight: 1, bottom: 'dress' }]

test('trousers stay the default and the choices of a skirt rest until it is worn', () => {
  const plain = human().root, other = human({ bottom: 'trousers', skirt: 'red', skirtPattern: 'checks' }).root
  assert.deepEqual(other.children.map(m => m.name), plain.children.map(m => m.name))
  assert.ok(!part(plain, 'Skirt') && part(plain, 'Trousers'))
  plain.children.forEach((mesh, i) => {
    for (const [name, { array }] of Object.entries(mesh.geometry.attributes)) assert.deepEqual(array, other.children[i].geometry.attributes[name].array, mesh.name + ' ' + name)
  })
  const { bones } = part(human({ skeleton: 'humanoid' }).root, 'Skin').skeleton
  assert.equal(bones.length, 52)
})

test('a skirt has its own colour and pattern and a dress takes those of its top', () => {
  const colour = root => part(root, 'Skirt').material.color.getHex()
  const skirt = build({ shirt: 'white', skirt: 'red', trousers: 'green' }), dress = build({ bottom: 'dress', shirt: 'blue', skirt: 'red' })
  assert.notEqual(colour(skirt), part(skirt, 'Shirt').material.color.getHex())
  assert.equal(colour(dress), part(dress, 'Shirt').material.color.getHex())
  for (const root of [skirt, dress]) assert.ok(!part(root, 'Trousers') && !part(root, 'Seams') && part(root, 'Briefs') && part(root, 'Legs'))
  for (const pattern of ['stripes', 'checks', 'marl']) {
    const root = build({ skirtPattern: pattern, detail: 'low' }), { uv, position } = part(root, 'Skirt').geometry.attributes
    assert.ok(part(root, 'Skirt').material.map && !part(root, 'Shirt').material.map, pattern)
    // The repeat closes behind, where the first and the last column meet.
    const last = sidesOf(part(root, 'Skirt')), turns = uv.getX(last) - uv.getX(0)
    assert.ok(Math.abs(turns - Math.round(turns)) < 1e-4 && turns >= 1, pattern)
    assert.ok(Math.abs(position.getX(last) - position.getX(0)) < 1e-6)
    const whole = build({ bottom: 'dress', pattern, detail: 'low' })
    assert.ok(part(whole, 'Skirt').material.map && part(whole, 'Shirt').material.map, pattern)
  }
  // Tucked in, the shirt ends behind the waistband.
  for (const root of [skirt, dress]) {
    const shirt = part(root, 'Shirt'), waist = Math.max(...placesOf(part(root, 'Skirt')).map(p => p.y)), used = new Set(shirt.geometry.index.array)
    assert.ok(Math.min(...[...used].map(i => shirt.geometry.attributes.position.getY(i))) > waist - .02)
  }
})

test('unknown choices and a dress without its top are refused', () => {
  for (const options of [{ bottom: 'kilt' }, { bottom: null }, { skirt: 'none' }, { skirt: 'pink' }, { skirtPattern: 'dots' }, { bottom: 'dress', shirt: 'none' }])
    assert.throws(() => human(options), RangeError, JSON.stringify(options))
  assert.ok(part(build({ shirt: 'none' }), 'Skirt'))
})

test('no body or hand shows through a skirt, standing, walking, running or sitting down', () => {
  const problems = []
  for (const body of bodies) for (const detail of ['high', 'low']) {
    const root = build({ ...body, detail }), name = JSON.stringify({ ...body, detail })
    assert.ok(bare(root, .74) < 3, name)
    assert.ok(clearance(root) > .01, name + ' hands at rest')
    for (const action of humanActions(root)) {
      if (action.name === 'Idle') continue
      for (const phase of { Walk: [.25, .8], Run: [.08, .17, .25, .75], Sit: [.42, .75, .92, .9999] }[action.name]) {
        action.sample(action.duration*phase)
        // A stride lifts the hem in front, and the thigh below it is meant to be seen.
        const area = bare(root, action.name === 'Run' ? .45 : .74), hands = clearance(root), at = `${name} ${action.name} ${phase}`
        if (area > (detail === 'low' ? 8 : 5)) problems.push(`${at}: ${area.toFixed(1)} cm² shows`)
        if (hands < (action.name === 'Sit' ? detail === 'low' ? -.016 : -.007 : 0)) problems.push(`${at}: hand ${(hands*1000).toFixed(1)} mm`)
      }
      action.reset()
    }
  }
  assert.deepEqual(problems, [])
})

test('the measure sees a skirt that stays behind when the legs move', () => {
  const root = build({ figure: 0 }), rest = placesOf(part(root, 'Skirt')), sit = humanActions(root).find(a => a.name === 'Sit')
  sit.sample(sit.duration*.75)
  assert.ok(bare(root, .74) < 5)
  skirtHanger(root, part(root, 'Skin').skeleton).reset()
  assert.ok(bare(root, .74) > 50)
  sit.reset()
  // Afterwards the cloth is back where it was cut.
  root.updateMatrixWorld(true)
  placesOf(part(root, 'Skirt')).forEach((p, i) => assert.ok(p.distanceTo(rest[i]) < 1e-6))
})

test('hanging a standing skirt leaves it close to its cut', () => {
  for (const body of bodies) {
    const root = build(body), rest = placesOf(part(root, 'Skirt'))
    skirtHanger(root, part(root, 'Skin').skeleton).hang()
    const moved = Math.max(...placesOf(part(root, 'Skirt')).map((p, i) => p.distanceTo(rest[i])))
    assert.ok(moved < .015, `${JSON.stringify(body)}: ${(moved*1000).toFixed(1)} mm`)
  }
})

test('a statue has the cloth of the rigged figure and keeps no joints', () => {
  for (const stand of ['seat', 'step', 'ramp']) {
    const options = { figure: 0, stand, bottom: 'dress' }, rigged = build(options), statue = build({ ...options, skeleton: 'none' })
    rigged.updateMatrixWorld(true)
    const places = placesOf(part(rigged, 'Skirt'))
    placesOf(part(statue, 'Skirt')).forEach((p, i) => assert.ok(p.distanceTo(places[i]) < 1e-5, stand))
    assert.ok(!part(statue, 'Skirt0_0') && !part(statue, 'Skirt').isSkinnedMesh)
    assert.ok(bare(rigged, .74) < 3, stand)
  }
})

test('a GLB plays its walk without code and can be hung again', async () => {
  const root = build({ figure: 0, animation: 'walk', detail: 'low' }), bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations: root.animations })
  const { scene, animations } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  const play = (root, clip, time) => { const mixer = new AnimationMixer(root); mixer.clipAction(clip).play(); mixer.setTime(time); root.updateMatrixWorld(true); return placesOf(part(root, 'Skirt')) }
  const loaded = scene.getObjectByName('Human'), clip = animations.find(a => a.name === 'Walk')
  assert.ok(clip.tracks.some(t => t.name.startsWith('Skirt')))
  const { bones } = part(loaded, 'Skin').skeleton
  assert.equal(bones.length, 124)
  for (const phase of [0, .2, .6]) {
    const [a, b] = [[root, root.animations[0]], [loaded, clip]].map(([root, clip]) => play(root, clip, clip.duration*phase))
    a.forEach((p, i) => assert.ok(p.distanceTo(b[i]) < 1e-3, `phase ${phase}`))
    assert.ok(bare(loaded, .74) < 5)
  }
  // The loaded file keeps what the hanger needs for a pose of the host's own.
  part(loaded, 'leftUpperLeg').rotation.x = -1.2
  loaded.updateMatrixWorld(true)
  const before = bare(loaded, .5)
  skirtHanger(loaded, part(loaded, 'Skin').skeleton).hang()
  loaded.updateMatrixWorld(true)
  const after = bare(loaded, .5)
  assert.ok(before > 50 && after < 5, `${before} and then ${after} cm²`)
  assert.equal(skirtHanger(human({ skeleton: 'humanoid', detail: 'low' }).root, null), null)
})

test('a merged skirt or dress moves as its own mesh does, also after a GLB round trip', async () => {
  for (const bottom of ['skirt', 'dress']) {
    const options = { figure: 0, detail: 'low', bottom, pattern: 'checks', skirtPattern: 'checks' }
    const apart = build(options), merged = build({ ...options, meshes: 'merged' })
    const bytes = await new GLTFExporter().parseAsync(merged, { binary: true })
    const loaded = (await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')).scene
    // The drawn corners in their order, as a pattern gives some vertices of the merged figure twice.
    const corners = root => {
      root.updateMatrixWorld(true)
      const { geometry } = figurePart(root, 'Skirt'), first = part(root, 'Figure')?.userData.parts.Skirt[0] ?? 0, mesh = part(root, 'Skirt') ?? part(root, 'Figure')
      return [...geometry.index.array].map(i => mesh.getVertexPosition(first + i, new Vector3()))
    }
    assert.ok(!part(merged, 'Skirt') && !part(loaded, 'Skirt'))
    const roots = [apart, merged, loaded], actions = roots.map(root => humanActions(root)), rest = corners(apart)
    for (const name of ['Idle', 'Walk', 'Run', 'Sit']) for (const time of [.4, .95]) {
      const [own, ...others] = roots.map((root, i) => { actions[i].find(action => action.name === name).sample(time); return corners(root) })
      if (name === 'Sit' && time > .9) assert.ok(Math.max(...own.map((p, i) => p.distanceTo(rest[i]))) > .1)
      others.forEach((places, i) => {
        assert.equal(places.length, own.length)
        const most = Math.max(...places.map((p, k) => p.distanceTo(own[k])))
        assert.ok(most < (i ? 1e-3 : 1e-9), `${bottom} ${name} ${time} ${i ? 'loaded' : 'merged'}: ${most}`)
      })
    }
  }
})

test('a live face leaves the skirt alone, in its parts, merged and in a GLB', async () => {
  const places = root => {
    root.updateMatrixWorld(true)
    return ['Skirt', 'Legs', 'Briefs', 'Shirt'].flatMap(name => {
      const [first, count] = part(root, 'Figure')?.userData.parts[name] ?? [0, part(root, name)?.geometry.attributes.position.count], mesh = part(root, name) ?? part(root, 'Figure')
      return Array.from({ length: count }, (_, i) => mesh.getVertexPosition(first + i, new Vector3()))
    })
  }
  const apart = (a, b) => { assert.equal(a.length, b.length); return Math.max(...a.map((p, i) => p.distanceTo(b[i]))) }
  for (const options of [{ figure: 0 }, { figure: 0, detail: 'low', bottom: 'dress', meshes: 'merged' }]) {
    const root = build({ ...options, expressions: 'live' }), still = build(options), others = humanActions(still)
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const loaded = (await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')).scene
    for (const [scene, limit] of [[root, 1e-6], [loaded, 1e-3]]) {
      const face = humanFace(scene), actions = humanActions(scene)
      assert.deepEqual(actions.map(action => action.name), ['Idle', 'Walk', 'Run', 'Sit'])
      face.set({ smile: 1, speech: 1, blink: .5, pucker: 1, browLift: 1 })
      face.look(.2, .05)
      for (const [i, action] of actions.entries()) {
        action.sample(.95)
        others[i].sample(.95)
        assert.ok(apart(places(scene), places(still)) < limit, `${JSON.stringify(options)} ${action.name}`)
      }
      assert.deepEqual(face.get(), { smile: 1, speech: 1, blink: .5, pucker: 1, browLift: 1 })
    }
  }
})

test('the pattern of a top stays level where it is tucked in', () => {
  for (const [pattern, period] of [['stripes', .038], ['checks', .06], ['marl', .08]]) for (const detail of ['high', 'low']) for (const options of [{ bottom: 'dress' }, { bottom: 'skirt', figure: 0 }]) {
    const { position, uv } = part(build({ ...options, pattern, detail }), 'Shirt').geometry.attributes
    for (let i = 0; i < position.count; i++) for (const k of [0, 1])
      assert.ok(Math.abs(uv.getComponent(i, k) - position.getComponent(i, k)/period) < 1e-3, `${JSON.stringify(options)} ${pattern} ${detail}`)
  }
})

test('the placket of a tucked button-up ends inside the waistband of a skirt or dress', () => {
  const cases = [
    { figure: 0, shirt: 'white', bottom: 'skirt' },
    { figure: 0, shirt: 'white', bottom: 'dress' },
    { figure: 0, weight: 1, muscle: 1, height: 1.45, bottom: 'skirt' },
    { figure: 1, weight: 1, muscle: -1, height: 2.1, bottom: 'skirt' },
    { figure: 0, weight: -1, muscle: -1, height: 2.1, bottom: 'dress' },
    { figure: 1, weight: -1, muscle: 1, height: 1.45, bottom: 'dress' }
  ]
  const modes = [{ detail: 'high' }, { detail: 'low' }, { detail: 'low', meshes: 'merged' }]
  const problems = []
  for (const body of cases) for (const mode of modes) {
    const options = { top: 'button-up', ...body, ...mode }, root = build(options)
    const skirt = figurePart(root, 'Skirt'), tailoring = figurePart(root, 'Tailoring')
    const skirtPoints = vertices(skirt), waist = Math.max(...skirtPoints.map(p => p.y))
    const skirtFront = frontAt(skirt.geometry.index.array, skirtPoints, .04)
    const tailPoints = vertices(tailoring), tailIndex = tailoring.geometry.index.array
    const tailFront = frontAt(tailIndex, tailPoints, .025)
    const size = (options.height ?? 1.75)/1.75, band = (options.bottom === 'dress' ? .024 : .032)*size
    const minY = Math.min(...tailPoints.map(p => p.y)), label = JSON.stringify(options)
    if (minY > waist - .002*size) problems.push(`${label}: placket stops ${((minY - waist)*1000).toFixed(1)} mm above waist`)
    if (minY < waist - band) problems.push(`${label}: placket extends ${((waist - band - minY)*1000).toFixed(1)} mm below waistband`)
    for (const p of tailPoints) {
      if (p.y > waist + 1e-6) continue
      const sz = skirtFront(p.x, Math.min(p.y, waist - 1e-4))
      if (Number.isFinite(sz) && p.z >= sz) {
        problems.push(`${label}: vertex protrudes ${((p.z - sz)*1000).toFixed(2)} mm at y=${((waist - p.y)*1000).toFixed(1)} mm below waist`)
        break
      }
    }
    // Check the interpolated placket surface across the waistband, including coarse triangles crossing the waist rim.
    for (const drop of [.0005, .002, .005, .008, .012, .02]) {
      const y = waist - drop*size
      for (const x of [-.012*size, 0, .012*size]) {
        const tz = tailFront(x, y), sz = skirtFront(x, y)
        if (Number.isFinite(tz) && Number.isFinite(sz) && tz >= sz) {
          problems.push(`${label}: surface protrudes ${((tz - sz)*1000).toFixed(2)} mm at x=${(x*1000).toFixed(1)}, ${(drop*1000).toFixed(1)} mm below waist`)
          break
        }
      }
    }
  }
  assert.deepEqual(problems, [])
})
