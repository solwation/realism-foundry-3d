import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Quaternion, Raycaster, Vector3 } from 'three'
import { human, child } from '../src/people.js'
import { bodyDrag, previewOptions } from '../site/body-drag.js'
import { animations } from '../site/playback.js'

const box = { width: 800, height: 800, left: 0, top: 0 }
const rest = new Quaternion()
const pose = root => {
  const values = []
  root.traverse(node => { if (node.isBone) values.push(...node.position.toArray(), ...node.quaternion.toArray()) })
  return values
}

for (const [kind, make] of Object.entries({ human, child })) for (const detail of ['low', 'medium', 'high']) {
  test(kind + ' ' + detail + ': pull both hands, a foot and the head, cancel and reset', () => {
    const recipe = { detail, meshes: detail === 'low' ? 'merged' : 'parts', hold: 'right-mug' }
    const options = previewOptions(kind, recipe)
    assert.equal(recipe.skeleton, undefined)
    const model = make(options), { root } = model
    const action = animations(kind, options, model).find(entry => entry.name === 'Nod')
    const body = bodyDrag(kind, recipe, root), start = pose(root)
    const bone = name => root.getObjectByName(name), at = name => bone(name).getWorldPosition(new Vector3())
    const camera = new PerspectiveCamera(35, 1, .01, 20)
    camera.position.set(0, .86, 3.5)
    camera.updateMatrixWorld()
    const drag = (name, dx, dy, above = 0) => {
      const spot = at(name)
      spot.y += above
      spot.project(camera)
      const ray = new Raycaster()
      ray.setFromCamera(spot, camera)
      const found = body.hit(ray, camera, box, { pointerType: 'touch' })
      assert.ok(found, name)
      const x = (1 + spot.x)*400, y = (1 - spot.y)*400
      const handle = found.drag({ x, y })
      handle.move({ clientX: x + dx, clientY: y + dy })
      return handle
    }
    const foot = at('leftFoot'), other = at('rightFoot'), mug = at('rightGrip')
    const fingers = bone('rightIndexProximal').quaternion.clone(), grip = bone('rightGrip').position.clone()
    const left = at('leftHand')
    drag('leftHand', 340, -200)
    const reached = at('leftHand'), elbow = at('leftLowerArm')
    assert.ok(reached.distanceTo(left) > .3)
    assert.ok(reached.clone().sub(elbow).angleTo(elbow.sub(at('leftUpperArm'))) < .04)
    assert.ok(mug.distanceTo(at('rightGrip')) < 1e-6)
    drag('rightHand', -105, -55)
    assert.ok(mug.distanceTo(at('rightGrip')) > .1)
    assert.ok(fingers.angleTo(bone('rightIndexProximal').quaternion) < 1e-6)
    assert.ok(grip.equals(bone('rightGrip').position))
    assert.ok(reached.distanceTo(at('leftHand')) < 1e-6)
    drag('leftFoot', 70, -120)
    assert.ok(at('leftFoot').y > foot.y + .1)
    assert.ok(at('rightFoot').distanceTo(other) < 1e-6)
    drag('rightFoot', -70, -120)
    assert.ok(at('rightFoot').y > other.y + .1)
    assert.ok(at('leftFoot').distanceTo(foot) < 1e-6)
    const previous = pose(root)
    // Seen in profile, a horizontal drag still turns the head.
    camera.position.set(-3.5, .86, 0)
    camera.lookAt(0, .86, 0)
    camera.updateMatrixWorld()
    const handle = drag('head', 490, -500)
    assert.ok(Math.abs(bone('head').quaternion.y) > .05)
    const limit = bone('head').quaternion.clone()
    drag('head', 0, 0)
    assert.ok(bone('head').quaternion.angleTo(limit) < 1e-6)
    const turn = bone('head').getWorldQuaternion(new Quaternion()).angleTo(rest)
    assert.ok(turn > .3 && turn < 1.2)
    handle.cancel()
    assert.deepEqual(pose(root), previous)
    drag('head', 100, 0, .09)
    assert.ok(Math.abs(bone('head').quaternion.z) > .05)
    const moved = pose(root), restore = body.reset()
    assert.deepEqual(pose(root), start)
    restore()
    assert.deepEqual(pose(root), moved)
    // The same figure with a live face takes the pose over.
    const live = { ...options, expressions: 'live' }, awake = make(live).root, second = bodyDrag(kind, live, awake)
    assert.equal(second.targets(), undefined)
    second.pose(body.targets())
    for (const name of ['leftHand', 'rightHand', 'rightFoot', 'head']) assert.ok(awake.getObjectByName(name).getWorldPosition(new Vector3()).distanceTo(at(name)) < 1e-4, name)
    body.reset()
    action.sample(.2)
    assert.notDeepEqual(pose(root), start)
    action.reset()
    assert.deepEqual(pose(root), start)
  })
}

test('the preview leaves seat, ramp and step recipes unchanged and waits for Load on a statue', () => {
  for (const stand of ['seat', 'ramp', 'step']) {
    const recipe = { stand }
    assert.equal(previewOptions('human', recipe), recipe)
    assert.equal(bodyDrag('child', recipe, null), undefined)
  }
  assert.equal(bodyDrag('human', {}, human({ detail: 'low' }).root), undefined)
})

test('a direct hit on an ankle wins over the touch margin of the nearer shoe', () => {
  const options = { detail: 'low', skeleton: 'humanoid' }
  const { root } = child(options), body = bodyDrag('child', options, root)
  const camera = new PerspectiveCamera(36, 390/206, .01, 20)
  camera.position.set(-.83, 1.16, 2.6)
  camera.lookAt(0, .67, 0)
  camera.updateMatrixWorld()
  const at = side => root.getObjectByName(side + 'Foot').getWorldPosition(new Vector3())
  const left = at('left'), right = at('right'), spot = left.clone().project(camera), ray = new Raycaster()
  ray.setFromCamera(spot, camera)
  const found = body.hit(ray, camera, { ...box, width: 390, height: 206 }, { pointerType: 'touch' })
  const x = (1 + spot.x)*195, y = (1 - spot.y)*103
  found.drag({ x, y }).move({ clientX: x + 17, clientY: y - 33 })
  assert.ok(at('left').y > left.y + .1)
  assert.ok(at('right').distanceTo(right) < 1e-6)
})
