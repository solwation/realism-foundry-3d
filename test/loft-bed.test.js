import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, BufferAttribute, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { loftBed, loftDesk, setBedding } from '../src/loft-bed.js'
import { mug } from '../src/mug.js'
import { animations } from '../site/playback.js'
import catalog from '../catalog.json' with { type: 'json' }

const bounds = node => new Box3().setFromObject(node, true)
const close = (a, b) => assert.ok(Math.abs(a-b) < 1e-6, `${a} vs ${b}`)
const area = r => (r.x1-r.x0)*(r.z1-r.z0)
const props = { lamp: 'table', headphones: 'stand', books: 'stack' }

function checkDesk(root) {
  const { desktop, surfaces, occupied } = loftDesk(root)
  close(desktop.x1-desktop.x0, 1.94)
  close(desktop.z1-desktop.z0, .3)
  close(desktop.y, .73)
  const all = [...occupied, ...surfaces]
  close(all.reduce((a,r) => a+area(r), 0), area(desktop))
  for (const [i,r] of all.entries()) {
    assert.ok(r.x0 >= desktop.x0 && r.x1 <= desktop.x1 && r.z0 >= desktop.z0 && r.z1 <= desktop.z1)
    assert.ok(r.x1 > r.x0 && r.z1 > r.z0 && r.y < 1.4)
    for (const s of all.slice(i+1)) {
      assert.ok(s.x1 <= r.x0 || r.x1 <= s.x0 || s.z1 <= r.z0 || r.z1 <= s.z0)
    }
  }
  for (const r of surfaces) close(r.y, desktop.y)
  return surfaces
}

test('loft bed fits both thickness limits and keeps all desktop choices separate', () => {
  for (const [detail,mattress] of [['low',.1], ['high',.15]]) {
    const { root, setBedding } = loftBed({ detail, mattress })
    const sheet = bounds(root.getObjectByName('Mattress')).getSize(new Vector3())
    close(sheet.x, 2)
    close(sheet.y, mattress)
    close(sheet.z, .9)
    for (const state of ['made','unmade']) {
      setBedding(state)
      const b = bounds(root), size = b.getSize(new Vector3())
      close(b.min.y, 0)
      close(size.x, 2.275)
      close(size.y, 1.8)
      close(size.z, .95)
      const quilt = bounds(root.getObjectByName('Duvet'))
      close(quilt.min.y, 1.465 + mattress)
      assert.ok(quilt.max.x < bounds(root.getObjectByName('Pillow')).min.x)
      assert.ok(quilt.min.z > -.45 && quilt.max.z < .45)
    }
    assert.throws(() => setBedding('unknown'), RangeError)
  }
  for (const computer of ['none','desktop','laptop']) for (let mask = 0; mask < 8; mask++) {
    const options = Object.fromEntries(Object.entries(props).filter((_,i) => mask & (1<<i)))
    const { root, items, desktop } = loftBed({ detail:'low', computer, ...options })
    assert.equal(items.children.length, { none:0, desktop:4, laptop:1 }[computer]+Object.keys(options).length)
    for (const item of items.children) close(bounds(item).min.y, desktop.y)
    checkDesk(root)
  }
})

// Lunden places a held item's footprint on local surface rectangles. Use the
// actual cup, including its handle, and check contact against the top face.
function placeCup(bed) {
  const cup = mug().root, { min, max } = bounds(cup)
  const at = (x,z) => {
    const local = bed.worldToLocal(bed.localToWorld(new Vector3(x, 0, z)))
    return bed.userData.surfaces.find(r =>
      local.x+min.x >= r.x0 && local.x+max.x <= r.x1 &&
      local.z+min.z >= r.z0 && local.z+max.z <= r.z1)
  }
  assert.ok(!at(-.11,-.215)) // keyboard
  assert.ok(!at(.47,-.395)) // power strip
  assert.ok(!at(.30,-.15)) // overhanging front
  const surface = at(.30,-.24)
  assert.ok(surface)
  const aim = bed.localToWorld(new Vector3(.30, 1, -.24))
  const [hit] = new Raycaster(aim, new Vector3(0,-1,0)).intersectObject(bed)
  assert.equal(hit.object.name, 'Desktop')
  cup.position.copy(bed.worldToLocal(hit.point))
  close(cup.position.y, surface.y)
  bed.add(cup)
  return cup
}

function exercise(bed) {
  const free = checkDesk(bed), duvet = bed.getObjectByName('Duvet')
  setBedding(bed, 'made')
  for (const angle of [0,1.27]) {
    bed.position.set(1.3*angle, 0, -angle)
    bed.rotation.y = angle
    bed.updateMatrixWorld(true)
    assert.deepEqual(loftDesk(bed).surfaces, free)
    const cup = placeCup(bed)
    const made = bounds(duvet)
    const fixed = [cup, bed, ...['Pillow','Mattress','Desktop','DeskItems'].map(n => bed.getObjectByName(n))]
    const before = fixed.map(bounds)
    for (let i=0; i<5; i++) {
      setBedding(bed, 'unmade')
      assert.ok(bounds(duvet).max.y > made.max.y + .04)
      assert.deepEqual(fixed.map(bounds), before)
      assert.deepEqual(bed.userData.surfaces, free)
      setBedding(bed, 'made')
      assert.deepEqual(bounds(duvet), made)
    }
    cup.removeFromParent()
    assert.equal(cup.parent, null)
  }
  const items = bed.getObjectByName('DeskItems')
  const keys = items.getObjectByName('Keyboard')
  keys.visible = false
  const reclaimed = checkDesk(bed)
  assert.ok(reclaimed.some(r => r.x0 < -.11 && r.x1 > -.11 && r.z0 < -.217 && r.z1 > -.217))
  items.remove(keys)
  assert.deepEqual(checkDesk(bed), reclaimed)
  const empty = loftBed().root.userData.surfaces
  items.visible = false
  assert.deepEqual(checkDesk(bed), empty)
  items.removeFromParent()
  assert.deepEqual(checkDesk(bed), empty)
}

test('close up, joints, cables and filling add no size, and cables take no room on the desk', () => {
  for (const computer of ['desktop', 'laptop']) {
    const [high, low] = ['high', 'low'].map(detail => loftBed({ detail, computer, ...props, bedding: 'unmade' }).root)
    for (const k of ['x', 'y', 'z']) for (const end of ['min', 'max']) close(bounds(high)[end][k], bounds(low)[end][k])
    // The same places are free, to within 6 mm, and a lead lies behind the worktop.
    checkDesk(high)
    const room = loftDesk(high).occupied, before = loftDesk(low).occupied
    assert.equal(room.length, before.length)
    for (const [i, r] of room.entries()) for (const k of ['x0', 'x1', 'z0', 'z1']) assert.ok(Math.abs(r[k] - before[i][k]) < .006, `${i} ${k}`)
    const cables = []
    high.traverse(m => m.name === 'Cable' && cables.push(m))
    assert.equal(cables.length, 1)
    const { min, max } = bounds(cables[0])
    assert.ok(min.y > .7 && min.z > -.475 && max.x < .45)
    // It ends in a plug that stands on the power strip.
    const [hit] = new Raycaster(new Vector3(.42, .76, -.396), new Vector3(0, -1, 0), 0, .03).intersectObject(high.getObjectByName('Power'))
    assert.ok(hit && Math.abs(hit.point.y - .74) < .002)
    // Every normal has length one, also where the edges of a shape meet.
    // The lamp is a model of its own, whose axis has no normal in Three.js 0.170.
    high.getObjectByName('Lamp').removeFromParent()
    high.traverse(m => {
      const n = m.geometry?.attributes.normal
      for (let i = 0; n && i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-3, `${m.parent.name}/${m.name} ${i}`)
    })
  }
})

test('making the bed leaves a placed cup, computer, contacts and footprint fixed', () => {
  exercise(loftBed({ computer:'desktop', ...props }).root)
})

test('saved beds recover free surfaces, a single duvet mask and the initial demo pose', async () => {
  for (const {path,kind,options} of catalog.saved.filter(m => m.kind === 'loftBed')) {
    const { scene, animations: clips } = await new GLTFLoader().register(pixelRows)
      .parseAsync(Uint8Array.from(readFileSync(path)).buffer, '')
    const bed = scene.getObjectByName('LoftBed'), { surfaces } = bed.userData
    assert.deepEqual(checkDesk(scene), surfaces)
    const marked = []
    bed.userData.bedCareCount = 1
    bed.traverse(m => {
      if (!m.isMesh || m.userData.berth !== 0) return
      const mask = new Uint8Array(m.geometry.attributes.position.count).fill(1)
      m.geometry.setAttribute('bedCare', new BufferAttribute(mask,1))
      marked.push(m.name)
    })
    assert.deepEqual(marked, ['Duvet'])
    const duvet = bed.getObjectByName('Duvet'), start = Number(options.bedding === 'unmade')
    const live = loftBed(options).root.getObjectByName('Duvet')
    assert.deepEqual(duvet.morphTargetDictionary, { Rumple: 0 })
    for (const key of ['position','normal']) {
      const [saved, now] = [duvet, live].map(m => m.geometry.morphAttributes[key][0].array)
      assert.ok(saved.length === now.length && saved.every((v, i) => v === now[i]), 'saved ' + key)
    }
    assert.equal(duvet.morphTargetInfluences[0], start)
    const [demo] = animations(kind, options, { root: scene, clips })
    assert.equal(demo.source, 'Studio demo')
    demo.sample(1)
    close(duvet.morphTargetInfluences[0], .5)
    demo.sample(2)
    assert.equal(duvet.morphTargetInfluences[0], 1-start)
    demo.reset()
    assert.equal(duvet.morphTargetInfluences[0], start)
    if (options.computer === 'desktop') exercise(bed)
  }
})

test('desktop and shelves sample the same two metres of MDF at one scale', () => {
  for (const detail of ['low', 'high']) {
    const { root } = loftBed({ detail }), desktop = root.getObjectByName('Desktop')
    const { width, height } = desktop.material.map.image
    assert.deepEqual([width, height], detail === 'low' ? [384, 160] : [1280, 512])
    let panels = 0
    root.traverse(mesh => {
      if (mesh.material !== desktop.material) return
      const { uv } = mesh.geometry.attributes
      for (let i = 0; i < uv.count; i += 24) {
        // BoxGeometry has one quad per face. Only the two cross cuts
        // access the 30 mm margins on either side of the print.
        for (let j = 0; j < 8; j++) assert.ok(Math.abs(uv.getX(i+j) - .5) > .485)
        const span = Math.abs(uv.getX(i+8) - uv.getX(i+9))
        close(span * 2, mesh === desktop ? 1.94 : .9)
        panels++
      }
    })
    assert.equal(panels, 4)
  }
})
