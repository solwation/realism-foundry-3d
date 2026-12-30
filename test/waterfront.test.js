import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { waterfront, waterfrontMotion } from '../src/waterfront.js'
import { animations } from '../site/playback.js'

function check(root) {
  const box = new Box3().setFromObject(root, true)
  const centre = box.getCenter(new Vector3())
  assert.ok(Math.hypot(centre.x, box.min.y, centre.z) < 1e-6)
  let count = 0
  root.traverse(node => {
    if (!node.isMesh) return
    const { normal, position } = node.geometry.attributes
    count += position.count
    assert.ok(position.array.every(Number.isFinite))
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5)
    }
  })
  return count
}

for (const item of ['sailboat','ferry','harbour']) {
  test(item + ' fits its base and the low setting reduces geometry', () => {
    const model = waterfront({ item })
    const small = waterfront({ item, detail:'low' })
    assert.ok(check(model.root) > check(small.root))
    const [demo] = animations('waterfront', { item }, model)
    const vessel = model.root.getObjectByName(item === 'sailboat' ? 'Sailboat' : 'Ferry')
    const home = vessel.position.clone()
    demo.sample(3)
    assert.equal(vessel.position.x, home.x)
    assert.notEqual(vessel.position.y, home.y)
    assert.notEqual(vessel.rotation.z, 0)
    demo.reset()
    assert.ok(vessel.position.equals(home))
    assert.equal(vessel.rotation.z, 0)
  })
}

test('passing uses absolute seconds and survives reloading the saved vessel', async () => {
  const { root, sample } = waterfront({ motion:'passing' })
  const ship = root.getObjectByName('Ferry')
  sample(4)
  const first = ship.position.clone()
  assert.equal(first.x, .46)
  sample(100)
  sample(4)
  assert.ok(ship.position.equals(first))
  assert.throws(() => sample(NaN), RangeError)
  const bytes = await readFile('examples/ferry.glb')
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  check(scene)
  const saved = scene.getObjectByName('Ferry')
  waterfrontMotion(scene)(4)
  const fresh = waterfront()
  fresh.sample(4)
  assert.ok(saved.position.equals(fresh.root.getObjectByName('Ferry').position))
  assert.ok(new Box3().setFromObject(saved.getObjectByName('Starboard')).min.z > 0)
  assert.ok(new Box3().setFromObject(saved.getObjectByName('Port')).max.z < 0)
})

test('the quay retains warm pools of light at dusk and reduced resolution on mobile', () => {
  const get = (light,detail) => {
    const {root} = waterfront({item:'quay',light,detail})
    check(root)
    return root.getObjectByName('Quay').material.emissiveMap.image
  }
  const night = get('evening','high'), day = get('day','high')
  assert.equal(get('day','low').width, night.width / 2)
  // Row zero is water in the unflipped texture. Bright sky belongs at the top.
  assert.ok(day.data[day.data.length-2] > day.data[2])
  let lit = 0
  for (let i=0;i<night.data.length;i+=4) {
    if (night.data[i] > 170 && night.data[i] > day.data[i]+20 && night.data[i] > night.data[i+2]+30) lit++
  }
  assert.ok(lit > 100)
  assert.equal(waterfront({light:'day'}).root.getObjectByName('Masthead').material.emissiveIntensity,0)
})
