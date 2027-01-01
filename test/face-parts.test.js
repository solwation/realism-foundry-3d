import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { faceParts } from '../site/face-parts.js'
import { along, nearest, pullPath } from '../site/parts.js'
import { child, human, humanFace } from '../src/people.js'

installCanvas()
const live = { skeleton: 'humanoid', expressions: 'live' }, size = { width: 800, height: 700 }
const people = [
  [human, {}], [human, { figure: 0, height: 1.55, hair: 'bob', glasses: 'round' }], [human, { age: 70, beard: 'full', jaw: .6, weight: .5 }],
  [human, { hat: 'felt', beard: 'short' }], [child, { age: 4 }], [child, { age: 13, glasses: 'round' }]
]
// What lies where in the face of an adult, in millimetres from between the eyes, on the figure's own left. The chin a hair's
// breadth beside the middle: right on the line where the two halves of a face meet, a ray can slip between them in Three.js 0.170.
const spots = { Chin: [.1, -88], MouthCorner: [27, -69], Brow: [33, 22], Blink: [31, 0] }

function look(root, turn = 0, far = .62) {
  root.updateMatrixWorld(true)
  const eyes = root.getObjectByName('Eyes'), at = new Vector3(), middle = new Vector3(), count = eyes.geometry.attributes.position.count
  let wide = 0
  for (let i = 0; i < count; i++) { eyes.localToWorld(eyes.getVertexPosition(i, at)); middle.add(at); wide += Math.abs(at.x) }
  middle.divideScalar(count)
  const camera = new PerspectiveCamera(35, size.width / size.height, .05, 50), aim = middle.clone().add(new Vector3(0, -.03, 0)), ray = new Raycaster()
  camera.position.set(far * Math.sin(turn), .03, far * Math.cos(turn)).add(aim)
  camera.lookAt(aim)
  camera.updateMatrixWorld()
  return { camera, hit([x, y], side = 1) {
    // The eyes looking straight ahead measure this much on average, in the millimetres of the spots.
    const unit = wide / count / 31.4, p = middle.clone().add(new Vector3(side * x * unit, y * unit, .01)).project(camera)
    ray.setFromCamera(new Vector2(p.x, p.y), camera)
    return ray.ray.clone()
  } }
}

test('the eyes, brows, mouth and chin are found in every face, with and without live expressions', () => {
  for (const [make, options] of people) for (const more of [{}, live]) for (const turn of [0, .5, -.5]) {
    const { root } = make({ ...options, ...more }), face = faceParts(root), { camera, hit } = look(root, turn), what = JSON.stringify({ ...options, ...more, turn })
    assert.ok(face.list.every(part => !!part.asleep === !more.skeleton), what)
    for (const [name, spot] of Object.entries(spots)) for (const side of name === 'Chin' ? [1] : turn ? [Math.sign(turn)] : [1, -1]) {
      const found = face.at(hit(spot, side), camera, size.height)
      assert.equal(found?.part.name, name, what + name + side)
      assert.ok(name === 'Chin' || found.side === side)
      // The simple surface lies close to the real one. A beard, hair and glasses lie in front of it.
      if (!more.skeleton && !options.beard && !options.glasses && options.hair !== 'bob') {
        const real = new Raycaster(hit(spot, side).origin, hit(spot, side).direction).intersectObject(root, true)[0].point
        assert.ok(real.distanceTo(found.hit.point) < .012, `${what}${name}${side} ${real.distanceTo(found.hit.point)}`)
      }
    }
    // The forehead, the nose and the cheeks are left for the view.
    for (const spot of [[0, 50], [0, -30], [48, -45]]) { assert.equal(face.at(hit(spot), camera, size.height), null, what + spot) }
    // From afar nobody can tell an eye from a brow.
    const away = look(root, turn, 4)
    assert.equal(face.at(away.hit(spots.Chin), away.camera, size.height), null)
  }
})

test('a pull in the face goes the way it is pulled, and the expressions add up', async () => {
  const pull = (root, face, { camera, hit }, spot, side, x, y) => {
    const { pulls, hit: on } = face.at(hit(spot, side), camera, size.height)
    const ways = pulls.map(part => ({ part, share: part.share ?? part.rest, path: pullPath(face.way(part, on.point, side, part.share ?? part.rest), camera, size, part.share ?? part.rest, part.least) }))
    const { part, path, share } = along(ways, { x, y }), from = path[Math.round(share * 40)]
    part.share = nearest(path, { x: from.x + x, y: from.y + y }, share)
    part.set(part.share)
    return part
  }
  for (const [make, options] of [people[0], people[2], people[4]]) {
    const { root } = make({ ...options, ...live, smile: .2 }), face = faceParts(root), view = look(root), now = () => humanFace(root).get()
    const near = (name, value) => assert.ok(Math.abs(now()[name] - value) < .02, `${name} ${now()[name]} for ${value}`)
    near('smile', .2)
    assert.equal(pull(root, face, view, spots.Chin, 1, 0, 45).name, 'Chin')
    near('speech', .5)
    // Up and outward is a smile, and inward from either side a pucker.
    assert.equal(pull(root, face, view, spots.MouthCorner, 1, 3, -60).name, 'MouthCorner')
    assert.ok(now().smile > .6)
    for (const side of [1, -1]) assert.equal(pull(root, face, view, spots.MouthCorner, side, -side * 40, 0).name, 'Lips')
    assert.ok(now().pucker > .7)
    assert.equal(pull(root, face, view, spots.Brow, 1, 0, -40).name, 'Brow')
    assert.ok(now().browLift > .3)
    assert.equal(pull(root, face, view, spots.Brow, -1, 0, 300).name, 'Brow')
    near('browLift', -.4)
    assert.equal(pull(root, face, view, spots.Blink, 1, 2, 45).name, 'Eyelid')
    near('blink', .5)
    near('speech', .5)
    // The eyes look where they are pulled, whichever of them is taken.
    for (const side of [1, -1]) {
      const before = root.getObjectByName('leftEye').quaternion.y
      assert.equal(pull(root, face, view, spots.Blink, side, 30, 0).name, 'Eye')
      assert.ok(root.getObjectByName('leftEye').quaternion.y > before)
    }
    const blink = face.list.find(part => part.name === 'Blink')
    blink.set(.5)
    near('blink', 1)
    blink.set(1)
    near('blink', .5)
    for (const part of face.list) part.set(part.rest)
    assert.deepEqual(Object.values(now()).map(v => +v.toFixed(6)), [.2, 0, 0, 0, 0])
  }
})

test('a saved person has the same places as the one that takes its place', async () => {
  const { saved } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url)))
  for (const { kind, name, path, options } of saved.filter(({ kind }) => ['human', 'child'].includes(kind))) {
    const file = readFileSync(new URL('../' + path, import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
    const { root } = (kind === 'child' ? child : human)({ ...options, ...live }), faces = [scene, root].map(faceParts), views = [scene, root].map(model => look(model))
    for (const [part, spot] of Object.entries(spots)) {
      const [a, b] = faces.map((face, i) => face.at(views[i].hit(spot), views[i].camera, size.height))
      assert.deepEqual([a?.part.name, b?.part.name], [part, part], name)
      assert.ok(a.hit.point.distanceTo(b.hit.point) < .001, name + ' ' + part)
    }
  }
})
