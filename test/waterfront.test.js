import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { boatElevationGlsl, FERRY, STORM, swell, waterfront, waterfrontMotion } from '../src/waterfront.js'
import { CODE, PAINTING, PROMENADE_LIMIT, STROLLERS, WATERLINE, WINDOW_SPAN, litThreshold, paintWaterfront } from '../src/quay.js'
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

test('each projected navigation light covers its physical lantern at either detail', () => {
  const projection = boatElevationGlsl()
  const lights = projection.slice(projection.indexOf('void ferry')).split('shine += ').slice(-2).join('')
  const footprints = [...lights.matchAll(/block\(q, vec2\(([-.\d]+), ([-.\d]+)\), vec2\(([-.\d]+), ([-.\d]+)\), w\)/g)]
    .map(match => match.slice(1).map(Number))
  assert.equal(footprints.length, 3)
  for (const detail of ['high','low']) {
    const {root, sample} = waterfront({detail, motion:'passing'})
    const ship = root.getObjectByName('Ferry')
    for (const name of ['Masthead','SternLight','Starboard','Port']) {
      const lamp = ship.getObjectByName(name)
      const {x,y} = new Box3().setFromBufferAttribute(lamp.geometry.attributes.position).getCenter(new Vector3())
      assert.ok(footprints.some(([a,b,c,d]) => x >= a && x <= c && y >= b && y <= d), name)
    }
    sample(7,1)
    assert.equal(ship.position.y, FERRY.heave * swell(7,1.1,0) * (1 + STORM))
    assert.equal(ship.rotation.z, -FERRY.roll * swell(7,.9,2) * (1 + STORM))
    sample(null)
    assert.equal(ship.position.y, 0)
  }
})

test('the painter exposes upright lamp anchors and ranks for the host clock', () => {
  const {data, lamps, skyline} = paintWaterfront()
  assert.equal(skyline.length, PAINTING.width)
  assert.ok(lamps.length > 10)
  for (const {x,h} of lamps) {
    const column = Math.floor(x * PAINTING.width / WINDOW_SPAN.width)
    const row = Math.floor((WATERLINE + h / WINDOW_SPAN.height) * PAINTING.height)
    assert.equal(data[4 * (row * PAINTING.width + column) + 3], 255 * CODE.lamp)
  }
  const dusk = litThreshold({daylight:0,late:0}), late = litThreshold({daylight:0,late:1})
  assert.ok(CODE.windows[0] < dusk && dusk < late && late < CODE.windows[1])
  assert.ok(litThreshold({daylight:1,late:0}) > CODE.lamp)
  assert.equal(STROLLERS.length, PROMENADE_LIMIT.high)
  for (const limit of Object.values(PROMENADE_LIMIT)) {
    assert.equal(STROLLERS.slice(0,limit).filter(w => w.side === 1).length, limit/2)
  }
})
