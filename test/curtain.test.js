import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { curtain, laceMaterial, lacePanel, lacePattern } from '../src/curtain.js'

const near = (x, y, by = 1e-5) => assert.ok(Math.abs(x - y) < by, [x, y].join(' vs '))
const box = o => { o.updateWorldMatrix(true, true); return new Box3().setFromObject(o, true) }

test('the rod gives the width, and the cloth hangs from it to the floor', () => {
  for (const options of [{ detail: 'low' }, { width: 2.6, height: 2.8, cloth: 2, detail: 'low' }, { width: .8, height: 1, cloth: 1, sweep: .7, drawn: 0, detail: 'low' }]) {
    const { root } = curtain(options), { min, max } = box(root), { width = 1.5, height = 2.1 } = options
    near(min.x, -width/2); near(max.x, width/2); near(min.y, 0)
    near(max.y, height, .001); assert.ok(max.y < height + 1e-5)
    assert.ok(min.z > -.07 && max.z < .07)
    for (const side of ['LeftPanel', 'RightPanel']) assert.ok(root.getObjectByName(side).geometry.attributes.position.array.every(Number.isFinite))
  }
})

test('drawing moves the same cloth and covers the window', () => {
  const { root, draw } = curtain({ detail: 'low' }), right = root.getObjectByName('RightPanel'), { geometry } = right
  const inner = () => box(right).min.x
  draw(0); const open = inner()
  draw(1); const shut = inner()
  assert.ok(open > .4 && shut < .02)
  assert.equal(right.geometry, geometry)
  assert.equal(right.material, root.getObjectByName('LeftPanel').material)
  for (const bad of [-.1, 1.1, NaN]) assert.throws(() => draw(bad), RangeError)
})

test('sweep draws the cloth in towards the side that holds it', () => {
  const material = laceMaterial({ detail: 'low' })
  const spread = (mesh, y) => { const p = mesh.geometry.attributes.position, x = []; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < .05) x.push(p.getX(i)); return [Math.min(...x), Math.max(...x)] }
  for (const hold of [-1, 1]) {
    const { lay } = lacePanel(material, { hold, detail: 'low' }), mesh = lay(0, .7, .6), [a, b] = spread(mesh, .06)
    near(b - a, .28, .03)
    assert.ok(hold > 0 ? a > .33 : b < .37)
  }
})

test('the lace is open net with denser roses and a border, and repeats without a seam', () => {
  for (const detail of ['low', 'high']) {
    const { thread, width, height } = lacePattern(1.4, detail), row = y => thread.subarray(y*width, (y + 1)*width)
    const share = thread.reduce((sum, t) => sum + t, 0)/thread.length
    assert.ok(share > .35 && share < .6, 'mean ' + share)
    assert.ok(thread.some(t => t === 0) && thread.every(t => t >= 0 && t <= 1))
    // Neighbouring rows differ as much across the seam as anywhere else.
    const differ = (a, b) => row(a).reduce((sum, t, i) => sum + Math.abs(t - row(b)[i]), 0)
    const usual = Array.from({ length: 40 }, (_, i) => differ(100 + i, 101 + i))
    assert.ok(differ(height - 1, 0) < 1.3*Math.max(...usual))
    assert.equal(row(0)[0], 0)
  }
})

test('the folds begin at the rod, are few, and reach over the whole cloth', () => {
  const material = laceMaterial({ detail: 'low' })
  for (const [detail, cols] of [['low', 84], ['high', 224]]) for (const hold of [-1, 1]) {
    const p = lacePanel(material, { hold, seed: hold > 0 ? 1 : 4, detail }).lay(0, .55, .4).geometry.attributes.position
    // The rows from the pocket down, without the hem turned up behind.
    const rows = Array.from({ length: p.count/(cols + 1) - 1 }, (_, j) => Array.from({ length: cols + 1 }, (_, i) => j*(cols + 1) + i))
      .filter(r => p.getY(r[0]) < 2.039).map(r => ({ y: p.getY(r[0]), z: r.map(n => p.getZ(n)) }))
    const deep = y => {
      const k = rows.findIndex(r => r.y <= y), [a, b] = [rows[k-1], rows[k]], [da, db] = [a, b].map(r => Math.max(...r.z) - Math.min(...r.z))
      return da + (db - da)*(a.y - y)/(a.y - b.y)
    }
    assert.ok(deep(1.94) > .4*deep(1.2), [detail, deep(1.94)/deep(1.2)].join(' '))
    const { z } = rows.find(r => r.y < 1.2), tops = z.flatMap((v, i) => i > 1 && i < cols - 1 && v > z[i-1] && v >= z[i+1] && v > .004 ? [i/cols] : [])
    assert.ok(tops.length >= 4 && tops.length <= 9, tops.length + ' folds')
    assert.ok(tops[0] < .3 && tops.at(-1) > .7)
  }
})

test('figures lie over the whole cloth, out to the borders', () => {
  for (const cloth of [1, 1.4, 2]) {
    const { thread, width, height } = lacePattern(cloth), px = cloth/width, strip = Math.round(.07/px), patch = Math.round(.008/px), margin = Math.round(.03/px)
    // Somewhere in every 7 cm wide strip lies a patch of 8 mm that is woven. Net alone covers about a third.
    for (let x = margin; x + strip < width - margin; x += strip) {
      let most = 0
      for (let y = 0; y + patch <= height; y += patch >> 1) for (let u = x; u + patch <= x + strip; u += patch >> 1) {
        let sum = 0
        for (let b = 0; b < patch; b++) for (let a = 0; a < patch; a++) sum += thread[(y + b)*width + u + a]
        most = Math.max(most, sum/patch**2)
      }
      assert.ok(most > .6, [cloth, x*px, most].join(' '))
    }
  }
})

test('the saved curtain stays see-through', () => {
  const data = readFileSync(new URL('../examples/lace-curtain.glb', import.meta.url))
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
  const lace = gltf.materials.find(m => m.name === 'Lace')
  assert.equal(lace.alphaMode, 'BLEND')
  assert.equal(lace.doubleSided, true)
  assert.ok(lace.pbrMetallicRoughness.baseColorTexture)
})

test('unsupported options fail', () => {
  for (const bad of [{ width: 3 }, { cloth: NaN }, { drawn: 2 }, { colour: 'mauve' }, { rod: 'oak' }, { panels: 'three' }, { detail: 'medium' }]) assert.throws(() => curtain(bad), RangeError)
})
