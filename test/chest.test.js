import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import catalog from '../catalog.json' with { type: 'json' }
import { chest, chestFronts, slideDrawer } from '../src/chest.js'

const near = (x, y, by = 1e-5) => assert.ok(Math.abs(x - y) < by, [x, y].join(' vs '))
const box = o => { o.updateWorldMatrix(true, true); return new Box3().setFromObject(o, true) }

test('the chest has exactly the size asked for and stands on the floor', () => {
  for (const options of [{}, { detail: 'low' }, { width: 1.2, depth: .6, height: 1.3, drawers: 7, step: 1 }, { width: .3, depth: .3, height: .35, drawers: 1 }]) {
    const { root, top, footprint } = chest(options), { min, max } = box(root), { width = .35, depth = .4, height = .49 } = options
    near(min.x, -width/2); near(max.x, width/2); near(min.y, 0); near(max.y, height); near(min.z, -depth/2); near(max.z, depth/2)
    near(top.y, height); near(footprint.x1, width/2); near(footprint.z0, -depth/2)
  }
})

test('the bedside chest matches the dimension drawing', () => {
  const [a, b] = chestFronts(), { drawers } = chest()
  near(a, .146, .002); near(b, .196, .002)
  for (const { space } of drawers) { near(space.x[1] - space.x[0], .30, .002); near(space.z[1] - space.z[0], .34, .012) }
  near(drawers[0].space.y[1] - drawers[0].space.y[0], .10, .012)
})

test('each drawer slides alone, clear of the carcass and the other fronts', () => {
  const { root, drawers, slide } = chest({ drawers: 3, height: .7 }), shut = drawers.map(d => box(d.node))
  slide(1, 1)
  near(box(drawers[1].node).max.z - shut[1].max.z, drawers[1].travel)
  near(box(drawers[0].node).max.z, shut[0].max.z); near(box(drawers[2].node).max.z, shut[2].max.z)
  for (let i = 1; i < 3; i++) near(shut[i - 1].min.y - shut[i].max.y, .032)
  // The box runs between the sides and under the rail above it.
  for (const d of drawers) assert.ok(d.space.x[1] < .175 - .015 && d.space.y[1] < d.front.y[1] - .004 && d.space.z[0] > -.2 + .013)
  for (const [i, t] of [[3, .5], [0, 2], [0, NaN]]) assert.throws(() => slide(i, t), RangeError)
  assert.ok(root.getObjectByName('Carcass'))
})

test('the saved chest keeps its drawers as nodes with their room inside', () => {
  const data = readFileSync(new URL('../examples/bedside-chest.glb', import.meta.url))
  const { nodes } = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
  for (const name of ['Drawer1', 'Drawer2']) assert.ok(nodes.find(n => n.name === name).extras.space.x[1] > .14)
})

test('unsupported options fail', () => {
  for (const bad of [{ width: 2 }, { depth: NaN }, { drawers: 2.5 }, { drawers: 7 }, { step: 2 }, { colour: 'pine' }, { open: -1 }, { detail: 'medium' }]) assert.throws(() => chest(bad), RangeError)
})

const preset = name => catalog.saved.find(a => a.path === 'examples/' + name + '.glb').options

for (const [name, columns, heights, travel] of [
  ['tv-bench', [3,3], [.256,.376], .2625],
  ['seven-drawers', [2,2,1,1,1], Array(5).fill(.214), .3]
]) {
  test(name + ' retains its layout, spaces and independent travel in the saved GLB', async () => {
    const options = preset(name), { width, height, depth } = options
    const data = readFileSync(new URL('../examples/' + name + '.glb', import.meta.url))
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(data).buffer, '')
    for (const detail of ['low','high']) {
      const { root, drawers, top, footprint } = chest({ ...options, detail })
      const saved = scene.getObjectByName('Chest')
      assert.deepEqual(saved.userData.top, top)
      assert.deepEqual(saved.userData.footprint, footprint)
      near(top.y, height)
      for (const model of [root, saved]) {
        const { min, max } = box(model)
        near(min.y, 0); near(max.y, height); near(max.x, width/2); near(min.x, -width/2)
        near(min.z, -depth/2); near(max.z, depth/2)
        let index = 0
        for (const [row, n] of columns.entries()) for (let col = 0; col < n; col++) {
          const { node, front, space } = drawers[index], part = model.getObjectByName(node.name)
          near(front.y[1] - front.y[0], heights[row])
          near((space.x[0] + space.x[1])/2, width*((col+.5)/n - .5))
          assert.deepEqual(part.userData.space, space)
          near(part.userData.travel, travel)
          const shut = box(part)
          near(shut.min.y, front.y[0]); near(shut.max.y, front.y[1])
          for (const other of drawers) if (other.node !== node) assert.ok(!shut.intersectsBox(box(other.node)))
          slideDrawer(model, index, 1)
          near(box(part).max.z, depth/2 + travel)
          for (const other of drawers) if (other.node !== node) near(model.getObjectByName(other.node.name).position.z, 0)
          slideDrawer(model, index++, 0)
        }
        assert.equal(index, drawers.length)
        assert.throws(() => slideDrawer(model, index, 1), RangeError)
      }
    }
  })
}

test('the six veneer cuts differ, all along X', () => {
  for (const detail of ['low','high']) {
    const { drawers } = chest({ ...preset('tv-bench'), detail })
    const cuts = new Set()
    for (const { node } of drawers) {
      const board = node.getObjectByName(node.name + '-Oak')
      const { position, uv, normal } = board.geometry.attributes
      const offsets = []
      for (let i = 0; i < position.count; i++) if (normal.getZ(i) > .99999) {
        const x = uv.getX(i) - position.getX(i)/1.68, y = uv.getY(i) - position.getY(i)/.84
        if (!offsets.length) offsets.push(x,y)
        else { near(x, offsets[0]); near(y, offsets[1]) }
      }
      assert.equal(offsets.length, 2)
      cuts.add(offsets.map(x => x.toFixed(3)).join(','))
    }
    assert.equal(cuts.size, 6)
  }
})

test('loads rest on their floors inside the drawer even at full extension', () => {
  for (const options of [preset('tv-bench'), { contents:'both', detail:'low', rows:'2,2', width:.3, depth:.3 }]) {
    const { drawers, slide } = chest(options)
    for (const [index, kind] of [[drawers.length/2, 'Games'], [drawers.length - 1, 'Throws']]) {
      const { node, space, travel } = drawers[index]
      const contents = node.getObjectByName(node.name + '-' + kind)
      for (const amount of [0,.5,1]) {
        slide(index, amount)
        const { min, max } = box(contents)
        near(min.y, space.y[0])
        for (const axis of ['x','y','z']) {
          const dz = axis === 'z' ? amount*travel : 0
          assert.ok(min[axis] >= space[axis][0] + dz - 1e-6 && max[axis] <= space[axis][1] + dz + 1e-6)
        }
      }
    }
  }
})

test('bad layouts and impossible contents fail before construction', () => {
  for (const options of [{ rows:'2,0' }, { rows:'4' }, { rows:[2,1] }, { heights:'0.3' }, { heights:'0.2,0.2' },
    { heights:'.02,.322' }, { base:'stand' }, { grip:'pull' }, { front:'pine' }, { contents:'both', drawers:1 }])
    assert.throws(() => chest(options), RangeError)
})
