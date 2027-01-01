import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { chest, chestFronts } from '../src/chest.js'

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
