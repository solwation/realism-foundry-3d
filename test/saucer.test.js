import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mug } from '../src/mug.js'
import { saucer } from '../src/saucer.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const cappuccino = { height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 }
const espresso = { height: .06, radius: .032, bowl: .8, wall: .003, handle: .014, tube: .004, attachment: .036 }
const latte = { height: .07, radius: .056, bowl: 1, handle: .0185, tube: .006, attachment: .041 }

// One row of the turned profile, from the middle of the underside over the rim to the middle of the well.
function profile(root, name, segments) {
  const { position } = root.getObjectByName(name).geometry.attributes, line = []
  for (let i = 0; i < position.count; i += segments + 1) line.push({ r: Math.hypot(position.getX(i), position.getZ(i)), y: position.getY(i) })
  return line
}
function heightAt(line, r) {
  const i = line.findIndex((p, i) => i && Math.min(p.r, line[i - 1].r) <= r && Math.max(p.r, line[i - 1].r) >= r), [a, b] = [line[i - 1], line[i]]
  return a.r === b.r ? Math.max(a.y, b.y) : a.y + (b.y - a.y) * (r - a.r) / (b.r - a.r)
}

const sizes = [['default', {}], ['cappuccino', { well: .027 }], ['espresso', { radius: .058, height: .017, well: .021 }], ['coarse', { segments: 24 }],
  ['smallest', { radius: .05, height: .014, well: .018 }], ['deepest', { radius: .07, height: .03, well: .045 }], ['widest', { radius: .1, height: .03, well: .018 }]]
for (const [name, options] of sizes) {
  test(name + ' saucer is closed, even and flat in the well', () => {
    const { radius = .075, height = .02, well = .0395, segments = 96 } = options, { root, stand } = saucer(options)
    const { min, max } = new Box3().setFromObject(root, true)
    near(min.y, 0)
    near(max.y, height)
    near(max.x, radius)
    near(min.x, -radius)
    const line = profile(root, 'Plate', segments), edge = line.findIndex(p => p.r > radius - 1e-7)
    assert.ok(line[0].r === 0 && line.at(-1).r === 0 && line[0].y < line.at(-1).y, 'open middle')
    const under = line.slice(0, edge + 1), top = line.slice(edge)
    for (const p of top) p.r > well + 1e-7 ? assert.ok(p.y > stand) : near(p.y, stand)
    for (let i = 1; i < under.length; i++) assert.ok(under[i].r > under[i - 1].r - 1e-7, 'underside folds')
    for (let i = 1; i < top.length; i++) assert.ok(top[i].r < top[i - 1].r + 1e-7, 'top folds')
    // 3.6 mm thick outside the foot ring, measured across the plate.
    for (const p of top.filter(p => p.r > well + .006 && p.r < radius - .003)) {
      let gap = 1
      for (let i = 1; i < under.length; i++) {
        const a = under[i - 1], x = under[i].r - a.r, y = under[i].y - a.y
        const t = Math.max(0, Math.min(1, ((p.r - a.r) * x + (p.y - a.y) * y) / (x * x + y * y || 1)))
        gap = Math.min(gap, Math.hypot(p.r - a.r - t * x, p.y - a.y - t * y))
      }
      near(gap, .0036, .00025)
    }
  })
}

for (const [name, cup, plate] of [['mug on the default', {}, {}], ['cappuccino cup on the default', cappuccino, {}], ['cappuccino cup', cappuccino, { well: .027 }],
  ['espresso cup', espresso, { radius: .058, height: .017, well: .021 }], ['large latte cup', latte, { radius: .085, height: .022, well: .0315 }]]) {
  test(name + ' saucer stands in the well and touches nothing else', () => {
    const { root, stand } = saucer(plate), { well = .0395 } = plate, made = mug(cup).root
    const line = profile(root, 'Plate', 96), top = line.slice(line.findIndex(p => p.r === Math.max(...line.map(p => p.r))))
    const body = profile(made, 'Body', 96), foot = body[0].r
    assert.ok(foot < well - .001, 'the foot needs room')
    near(heightAt(top, foot), stand)
    for (const p of body) if (p.y > .0016 && p.r < top[0].r - .002) assert.ok(p.y + stand - heightAt(top, p.r) > .0015, 'the cup touches the plate at ' + p.r)
    const { position } = made.getObjectByName('Handle').geometry.attributes
    for (let i = 0; i < position.count; i++) assert.ok(position.getY(i) + stand > top[0].y + .0025, 'the handle rests on the rim')
  })
}

test('saucer refuses sizes that are impossible alone or together', () => {
  for (const bad of [{ radius: .049 }, { radius: NaN }, { height: .031 }, { well: '0.03' }, { segments: 40.5 }, { segments: 23 }, { glaze: 'foil' }]) {
    assert.throws(() => saucer(bad), RangeError, JSON.stringify(bad))
  }
  assert.throws(() => saucer({ radius: .06 }), /leaves too little rim/)
})

test('saved saucer reloads with its size, glaze and standing height', async () => {
  const bytes = readFileSync(new URL('../examples/saucer.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const { min, max } = new Box3().setFromObject(scene, true)
  near(max.x, .075)
  near(max.y, .02)
  near(min.y, 0)
  assert.equal(scene.getObjectByName('Plate').material.name, 'Glaze creamware')
  near(scene.getObjectByName('Saucer').userData.stand, .007)
})
