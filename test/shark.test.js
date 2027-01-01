import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shark } from '../src/shark.js'

test('the shark keeps its head at the hinge during a tail beat', () => {
  for (const detail of ['light', 'full']) {
    const { root, body, lower, bend, setJaw } = shark({ detail })
    const points = body.geometry.attributes.position
    assert.ok(Math.abs(new Box3().setFromObject(root, true).getSize(new Vector3()).x - 3.2) < 1e-5)
    assert.ok((points.count > 0) && (body.geometry.index.count + lower.geometry.index.count) / 3 <=
      (detail === 'light' ? 1600 : 9200))
    const pivot = lower.position.clone()
    setJaw(1)
    assert.ok(lower.rotation.x > .7)
    bend(1.1)
    let moved = 0
    for (let i = 0; i < points.count; i++) {
      const offset = body.getVertexPosition(i, new Vector3()).distanceTo(new Vector3().fromBufferAttribute(points, i))
      if (points.getZ(i) >= .8) assert.ok(offset < 1e-6)
      moved = Math.max(moved, offset)
    }
    assert.ok(moved > .15)
    setJaw(0)
    assert.ok(lower.rotation.x < 0 && lower.position.equals(pivot))
    assert.throws(() => setJaw(1.01))
    assert.throws(() => bend(NaN))
  }
})

test('the exported shark can bite while swimming', async () => {
  const data = readFileSync(new URL('../examples/shark.glb', import.meta.url))
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')
  const mixer = new AnimationMixer(scene)
  for (const clip of animations) mixer.clipAction(clip).play()
  mixer.setTime(.4)
  assert.ok(scene.getObjectByName('LowerJaw').rotation.x > .7)
  assert.ok(scene.getObjectByName('Shark').morphTargetInfluences[1] > .9)
  mixer.setTime(.9)
  assert.ok(scene.getObjectByName('LowerJaw').rotation.x < 0)
})

test('both detached fins fit the swimmer and only the trophy has a red underside', () => {
  for (const detail of ['full', 'light']) {
    const whole = shark({ detail }).body.geometry.attributes.position
    for (const form of ['fin', 'trophy']) {
      const { root, body } = shark({ detail, form })
      const { position, color } = body.geometry.attributes
      const box = new Box3().setFromObject(root, true)
      assert.equal(box.min.y, 0)
      assert.ok(Math.abs(box.max.y - .448) < 1e-6)
      assert.ok(box.max.x > -box.min.x)
      assert.equal(root.children.length, 1)
      assert.ok(body.geometry.index.count >= 76*3)
      for (let i=0;i<36;i++) {
        const point = new Vector3().fromBufferAttribute(position, i).add(new Vector3(0, .091*3.2, .05*3.2))
        let nearest = Infinity
        for (let k=0;k<whole.count;k++) nearest = Math.min(nearest, point.distanceTo(new Vector3().fromBufferAttribute(whole,k)))
        assert.ok(nearest < 1e-6)
      }
      for (let i=36;i<position.count;i++) {
        assert.equal(position.getY(i), 0)
        assert.equal(color.getX(i) > color.getY(i), form === 'trophy')
      }
    }
  }
})

test('the remains and the still shark lie on the ground at the swimmer’s length', () => {
  for (const detail of ['full', 'light']) for (const form of ['skeleton', 'ashore']) {
    const { root, body, lower } = shark({ detail, form })
    const bounds = new Box3().setFromObject(root, true)
    assert.ok(Math.abs(bounds.min.y) < 1e-6)
    assert.ok(Math.abs(bounds.max.x - bounds.min.x - 3.2) < 1e-5)
    assert.equal(root.animations.length, 0)
    if (form === 'skeleton') {
      assert.equal(root.children.length, 1)
      assert.ok(body.geometry.attributes.position.count/3 >= 660)
    } else {
      assert.ok(lower.rotation.x > 0 && lower.rotation.x < .3)
      const points = body.geometry.attributes.position, touches = []
      for (let i=0;i<points.count;i++) {
        const p = new Vector3().fromBufferAttribute(points,i).applyMatrix4(body.matrixWorld)
        if (p.y < .00001 && Math.abs(p.z) > .14) touches.push(p.x)
      }
      assert.ok(touches.some(x=>x<-.5) && touches.some(x=>x>0))
    }
  }
  assert.throws(() => shark({ form: 'unknown' }))
})

test('the beached shark without its dorsal has a red cut on its back instead', () => {
  for (const detail of ['full', 'light']) {
    const height = (dorsal) => new Box3().setFromObject(shark({ detail, form: 'ashore', dorsal }).root, true).getSize(new Vector3()).z
    assert.ok(height('whole') - height('cut') > .1)
    const { position, normal, color } = shark({ detail, form: 'ashore', dorsal: 'cut' }).body.geometry.attributes
    const red = Array.from({ length: color.count }, (_, i) => i).filter(i => color.getX(i) > .1 && color.getX(i) > 4 * color.getY(i) && position.getY(i) > .2)
    assert.ok(red.length > 20)
    assert.ok(red.every(i => normal.getY(i) > .5))
  }
  assert.throws(() => shark({ form: 'ashore', dorsal: 'unknown' }))
})
