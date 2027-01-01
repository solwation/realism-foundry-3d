import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { demonstration, movingParts } from '../site/parts.js'
import { animations } from '../site/playback.js'
import { bell } from '../src/bell.js'
import { belongings } from '../src/belongings.js'
import { bicycle } from '../src/bicycle.js'
import { bottle } from '../src/bottle.js'
import { chalkboard } from '../src/chalkboard.js'
import { escooter } from '../src/escooter.js'
import { espresso } from '../src/espresso.js'
import { gramophone } from '../src/gramophone.js'
import { lamp } from '../src/lamp.js'
import { lampshade } from '../src/lampshade.js'
import { loftBed } from '../src/loft-bed.js'
import { secretary } from '../src/secretary.js'
import { corkscrew, shaker } from '../src/objects.js'
import { spotlights } from '../src/spotlights.js'
import { fridge } from '../src/storage.js'
import { taps } from '../src/taps.js'
import { wardrobe } from '../src/wardrobe.js'

const models = [
  ['fridge', fridge, {}, ['Door']], ['escooter', escooter, {}, ['Hatch', 'Steering']], ['escooter', escooter, { hatch: 1 }, ['Hatch', 'Steering']],
  ['secretary', secretary, {}, ['Flap', 'Door']], ['secretary', secretary, { flap: 1, door: 0 }, ['Flap', 'Door']],
  ['bicycle', bicycle, {}, ['Steering', 'Crank']], ['bicycle', bicycle, { stand: 'wheel-rack' }, []],
  ['taps', taps, {}, ['Lever-1', 'Lever-2', 'Lever-3']], ['shaker', shaker, {}, ['Cap']],
  ...Object.entries({ beer: 'Cap', champagne: 'Foil', can: 'Tab', dash: 'Dasher', malt: 'Stopper' }).map(([shape, name]) => ['bottle', bottle, { shape }, [name]]),
  ['corkscrew', corkscrew, {}, ['Left', 'Worm']], ['corkscrew', corkscrew, { shaft: 'rack', drive: .4 }, ['Worm']],
  ['espresso', espresso, {}, ['Paddle-1', 'Paddle-2', 'Wand-1', 'Wand-2', 'Portafilter-1', 'Portafilter-2']],
  ['gramophone', gramophone, { track: .8, lift: .5 }, ['Platter', 'Crank', 'Horn']], ['bell', bell, { press: .4 }, ['Button']],
  ['chalkboard', chalkboard, { stand: 'easel' }, ['Strut']], ['chalkboard', chalkboard, { stand: 'hook' }, ['Board']],
  ['belongings', belongings, { item: 'umbrella' }, ['umbrella']], ['belongings', belongings, {}, []],
  ['lamp', lamp, {}, ['Light']], ['lamp', lamp, { style: 'votive' }, ['Light']], ['lamp', lamp, { glow: 0 }, []], ['lampshade', lampshade, {}, ['Light']],
  ['spotlights', spotlights, { spots: 2 }, ['Head1', 'Head2', 'Light']],
  ['wardrobe', wardrobe, { left: 0, right: 1 }, ['LeftDoor', 'RightDoor']], ['loftBed', loftBed, {}, ['Duvet']]
]
/** Everything that can change: where each node is, its morphs, its shape and its light. */
function pose(root) {
  root.updateMatrixWorld(true)
  const out = []
  root.traverse(node => {
    out.push(...new Vector3(.3, .2, .1).applyMatrix4(node.matrixWorld), +node.visible, node.geometry?.id ?? 0, ...node.morphTargetInfluences ?? [])
    for (const m of [node.material ?? []].flat()) out.push(m.emissiveIntensity ?? 0)
  })
  return out
}
const off = (a, b) => a.length === b.length ? Math.max(...a.map((v, i) => Math.abs(v - b[i]))) : Infinity
async function saved(bytes) {
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
  return scene
}

test('every part goes to its other end by itself and back to where it was made, also in a saved file', async () => {
  installCanvas()
  for (const [kind, make, options, names] of models) {
    const { root } = make(options)
    for (const model of [root, await saved(await new GLTFExporter().parseAsync(root, { binary: true }))]) {
      const start = pose(model), parts = movingParts(kind, options, model), what = kind + JSON.stringify(options)
      assert.deepEqual(parts.map(part => part.name), names, what)
      for (const { name, label, nodes, rest, states, set, once, run } of parts) {
        assert.ok(label && states.length === 2 && nodes.length, name)
        // The button of a bell goes down a few millimetres.
        set(once ? .22 : rest > .5 ? 0 : 1)
        run?.(1)
        assert.ok(off(pose(model), start) > (kind === 'bell' ? .0005 : .01), name + ' moves ' + what)
        if (once) { set(1); assert.ok(off(pose(model), start) < 1e-5, name + ' ends where it began ' + what) }
        run?.(null)
        set(rest)
        assert.ok(off(pose(model), start) < 1e-5, name + ' comes back ' + what)
      }
    }
  }
})

test('the list of animations moves the same parts as a click, from where they stand', () => {
  for (const [kind, make, options, names] of models) {
    const made = make(options), start = pose(made.root), parts = movingParts(kind, options, made.root), list = animations(kind, options, made)
    // Riding a cycle turns its handlebar and pedals in one.
    const rides = list.some(action => action.name === 'Ride') ? ['Steering', 'Crank'] : []
    assert.deepEqual(new Set(list.flatMap(action => action.parts ?? [])), new Set(names.filter(name => !rides.includes(name))), kind)
    for (const demo of list.filter(action => action.parts?.length)) {
      demo.sample(0)
      assert.ok(off(pose(made.root), start) < 1e-5, kind + ' ' + demo.name)
      const mine = parts.filter(part => demo.parts.includes(part.name) && !part.once && !part.run)
      if (mine.length === 1) {
        mine[0].set(mine[0].rest > .5 ? 0 : 1)
        // The umbrella makes its open shape anew each time.
        const other = kind === 'belongings' ? null : pose(made.root)
        mine[0].set(mine[0].rest)
        demo.sample(2)
        if (other) assert.ok(off(pose(made.root), other) < 1e-5, kind + ' ' + demo.name)
      } else demo.sample(1.1)
      assert.ok(off(pose(made.root), start) > .0005, kind + ' ' + demo.name)
      demo.reset()
      assert.ok(off(pose(made.root), start) < 1e-5, kind + ' ' + demo.name)
    }
  }
  assert.deepEqual(movingParts('glass', {}, fridge().root), [])
  const still = demonstration({ name: 'x', rest: 1, set() {} })
  assert.equal(still.part, 'x')
})

// What goes by itself, or cannot be reached from outside. People and dogs only move by themselves.
const ofItself = {
  clock: [/^Hands/], bicycle: [/^Ride$/], escooter: [/^Ride$/], espresso: [/^Pressure gauge$/], lamp: [/^Candle flicker$/],
  waterfront: [/./], palm: [/./], newYear: [/./], winter: [/./]
}
test('whatever can be used from outside on a saved model can be clicked', async () => {
  installCanvas()
  const { saved: models } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url)))
  let clicked = 0
  for (const { name, kind, path, options } of models) {
    if (['human', 'child', 'dog'].includes(kind)) continue
    const file = readFileSync(new URL('../' + path, import.meta.url)), root = await saved(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
    const reach = movingParts(kind, options, root).map(part => part.name)
    for (const action of animations(kind, options, { root, clips: [] })) {
      // The coffee machine's own actions are long ones that start with a paddle or a wand.
      if (action.source === 'Library action' || ofItself[kind]?.some(pattern => pattern.test(action.name))) continue
      assert.ok(action.parts?.length, `${name}: "${action.name}" cannot be clicked. Describe it in movingParts, or name it here if it goes by itself`)
      for (const part of action.parts) assert.ok(reach.includes(part), name + ' ' + part)
      clicked++
    }
  }
  assert.ok(clicked > 20)
})
