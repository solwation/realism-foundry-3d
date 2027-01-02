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
      assert.ok(Math.abs(box.max.y - 3.2*.114) < 1e-6)
      assert.ok(box.max.x > -box.min.x)
      assert.equal(root.children.length, 1)
      assert.ok(body.geometry.index.count >= 76*3)
      const foil = Array.from({ length: position.count }, (_, i) => i).findLastIndex(i => position.getY(i) > 0) + 1
      assert.ok(foil >= 30 && position.count - foil >= 8)
      for (let i=0;i<foil;i++) {
        const point = new Vector3().fromBufferAttribute(position, i).add(new Vector3(0, .083*3.2, .05*3.2))
        let nearest = Infinity
        for (let k=0;k<whole.count;k++) nearest = Math.min(nearest, point.distanceTo(new Vector3().fromBufferAttribute(whole,k)))
        assert.ok(nearest < 1e-6)
      }
      for (let i=foil;i<position.count;i++) {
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
      assert.ok(touches.some(x=>x<-.4) && touches.some(x=>x>0))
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

// Means and deviations for five sharks of the family, in parts of the whole length: Cooper and others 2020, doi.org/10.1038/s41598-020-71387-y.
test('the fins, head and tail have the proportions of a white shark', () => {
  for (const detail of ['full', 'light']) {
    const { body, lower } = shark({ detail }), { position, normal, color } = body.geometry.attributes
    const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).divideScalar(3.2))
    const most = (list, k) => Math.max(...list.map(p => p[k])), least = (list, k) => Math.min(...list.map(p => p[k])), near = (value, mean, deviation, what) => assert.ok(Math.abs(value - mean) <= 1.5 * deviation, `${detail} ${what}: ${value}`)
    const middle = points.filter(p => p.z > .05 && p.z < .2 && Math.abs(p.x) < 1e-6), back = most(middle.filter(p => p.z > .14), 'y'), tail = points.filter(p => p.z < -.42)
    near(most(tail, 'y') - least(tail, 'y'), .24, .04, 'height of the tail')
    near(most(points.filter(p => p.z > -.05 && p.z < .15), 'y') - back, .1, .02, 'height of the dorsal')
    near(.5 - most(points.filter(p => p.y > back + .012), 'z'), .37, .03, 'snout to dorsal')
    near(most(points, 'y') - least(middle, 'y'), .28, .03, 'tip of the dorsal to the belly')
    near(.5 - most(points.filter(p => p.x > .1), 'z'), .26, .03, 'snout to pectoral')
    const reach = points.filter(p => p.x > .1), tip = reach.reduce((a, p) => p.x > a.x ? p : a)
    near(Math.hypot(tip.x - .065, tip.y + .067, tip.z - .245), .19, .05, 'length of the pectoral')
    const eye = points.filter((p, i) => color.getX(i) < .004 && p.z > .43 && p.y > 0)
    near(.5 - (most(eye, 'z') + least(eye, 'z')) / 2, .05, .02, 'snout to eye')
    // The skin faces out, all along the trunk.
    for (let i = 0; i < position.count; i++) {
      assert.ok([normal.getX(i), normal.getY(i), normal.getZ(i)].every(Number.isFinite))
      if (Math.abs(points[i].x) < 1e-6 && points[i].z > .14 && points[i].z < .3 && points[i].y > .05 && points[i].y < back) assert.ok(normal.getY(i) > .5)
    }
    // Shut, the jaw keeps within the line of the head and only the chin hangs below it.
    lower.updateMatrixWorld(true)
    const jaw = lower.geometry.attributes.position, shut = Array.from({ length: jaw.count }, (_, i) => new Vector3().fromBufferAttribute(jaw, i).applyEuler(lower.rotation).add(lower.position).divideScalar(3.2))
    assert.ok(most(shut, 'z') < .46 && least(shut, 'y') > -.07 && most(shut, 'x') < .06, detail)
  }
})
