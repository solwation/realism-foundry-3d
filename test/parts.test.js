import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Group, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { demonstration, movingParts, nearest, pathOf, pullPath, settle } from '../site/parts.js'
import { animations } from '../site/playback.js'
import { bell } from '../src/bell.js'
import { belongings } from '../src/belongings.js'
import { bicycle } from '../src/bicycle.js'
import { bottle } from '../src/bottle.js'
import { cabinet } from '../src/cabinet.js'
import { chalkboard } from '../src/chalkboard.js'
import { chest } from '../src/chest.js'
import { escooter } from '../src/escooter.js'
import { espresso } from '../src/espresso.js'
import { gramophone } from '../src/gramophone.js'
import { blaster, lightSabre } from '../src/toys.js'
import { lamp } from '../src/lamp.js'
import { lampshade } from '../src/lampshade.js'
import { loftBed } from '../src/loft-bed.js'
import { secretary } from '../src/secretary.js'
import { corkscrew, shaker } from '../src/objects.js'
import { spotlights } from '../src/spotlights.js'
import { fridge } from '../src/storage.js'
import { taps } from '../src/taps.js'
import { sandToys } from '../src/sand-toys.js'
import { wardrobe } from '../src/wardrobe.js'

const models = [
  ['chest', chest, { open: .5 }, ['Drawer1', 'Drawer2']],
  ['cabinet', cabinet, {}, ['Door1', 'Door2', 'Door3', 'Door4', 'Door5', 'Door6']],
  ['cabinet', cabinet, { width: 1.6, doors: 'wood,glass,wood', opening: 'hinge', base: 'legs' }, ['Door1', 'Door2', 'Door3']],
  ['cabinet', cabinet, {"width":1.8,"depth":0.42,"height":0.75,"plinth":0.24,"doors":"wood,wood,drawers,wood","shelves":1,"opening":"hinge","look":"shadow","base":"squareLegs","hinges":"lrlr"}, ['Door1', 'Door2', 'Drawer1', 'Drawer2', 'Door3']],
  ['fridge', fridge, {}, ['Door']], ['escooter', escooter, {}, ['Hatch', 'Steering', 'Stand']], ['escooter', escooter, { hatch: 1 }, ['Hatch', 'Steering', 'Stand']],
  ['secretary', secretary, {}, ['Flap', 'Door']], ['secretary', secretary, { flap: 1, door: 0 }, ['Flap', 'Door']],
  ['bicycle', bicycle, {}, ['Steering', 'Crank', 'Stand']], ['bicycle', bicycle, { stand: 'wheel-rack' }, ['Stand']],
  ['taps', taps, {}, ['Lever-1', 'Lever-2', 'Lever-3']], ['shaker', shaker, {}, ['Cap']],
  ...Object.entries({ beer: 'Cap', champagne: 'Foil', can: 'Tab', dash: 'Dasher', malt: 'Stopper' }).map(([shape, name]) => ['bottle', bottle, { shape }, [name]]),
  ['corkscrew', corkscrew, {}, ['Left', 'Worm']], ['corkscrew', corkscrew, { shaft: 'rack', drive: .4 }, ['Worm']],
  ['espresso', espresso, {}, ['Paddle-1', 'Paddle-2', 'Wand-1', 'Wand-2', 'Portafilter-1', 'Portafilter-2']],
  ['blaster', blaster, {}, ['Slide', 'Trigger']], ['blaster', blaster, { style: 'drum', slide: 1, trigger: 1, detail: 'light' }, ['Slide', 'Trigger', 'Drum']], ['blaster', blaster, { style: 'long', detail: 'light' }, ['Slide', 'Trigger', 'Clip']],
  ['blaster', blaster, { meshes: 'merged', detail: 'light' }, []], ['lightSabre', lightSabre, { blade: 1, detail: 'light' }, ['Button']],
  ['sandToys', sandToys, { item: 'bucket', lift: .3, detail: 'light' }, ['Handle']], ['sandToys', sandToys, { detail: 'light' }, []],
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
        // The button of a bell and a trigger go a few millimetres.
        set(once ? .22 : rest > .5 ? 0 : 1)
        run?.(1)
        assert.ok(off(pose(model), start) > (kind === 'bell' ? .0005 : name === 'Trigger' ? .003 : .01), name + ' moves ' + what)
        if (once) { set(1); assert.ok(off(pose(model), start) < 1e-5, name + ' ends where it began ' + what) }
        run?.(null)
        set(rest)
        assert.ok(off(pose(model), start) < 1e-5, name + ' comes back ' + what)
      }
    }
  }
})

test('the three saved chests slide each drawer independently from the opening in the file', async () => {
  installCanvas()
  const catalog = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url)))
  for (const [file, count] of [['bedside-chest', 2], ['tv-bench', 6], ['seven-drawers', 7]]) {
    const path = 'examples/' + file + '.glb', { options } = catalog.saved.find(item => item.path === path)
    const bytes = readFileSync(new URL('../' + path, import.meta.url))
    for (const root of [chest(options).root, await saved(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))]) {
      const start = pose(root), parts = movingParts('chest', {}, root)
      assert.deepEqual(parts.map(p => p.label), Array.from({ length: count }, (_, i) => 'Drawer ' + (i + 1)))
      const demo = animations('chest', options, { root }).find(action => action.name === 'Drawers')
      assert.deepEqual(demo.parts, parts.map(p => p.name))
      for (const [i, part] of parts.entries()) {
        assert.equal(part.rest, i === 0 && file === 'bedside-chest' ? .5 : 0)
        part.set(1)
        for (const [j, { nodes: [node] }] of parts.entries()) assert.equal(node.position.z, j <= i ? node.userData.travel : 0)
      }
      parts[0].set(0)
      assert.equal(parts.at(-1).nodes[0].position.z, parts.at(-1).nodes[0].userData.travel)
      demo.reset()
      assert.deepEqual(pose(root), start)
      demo.sample(2)
      assert.ok(parts.every(p => p.nodes[0].position.z > 0))
      demo.reset()
      assert.deepEqual(pose(root), start)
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

// What goes by itself, or cannot be reached from outside. People, dogs, cats and ducks only move by themselves.
const ofItself = {
  earthworm: [/^(Wriggle|Crawl|Burrow)$/],
  hedgehog: [/^(walk|run|sniff|listen|eat|freeze|curl|ball|uncurl|rest|squirm)$/],
  pony: [/^walk$/],
  butterfly: [/^Flap$/],
  shark: [/^Swim$/, /^Bite$/],
  fish: [/^Swim$/, /^Flap$/], clock: [/^Hands/], bicycle: [/^Ride$/], escooter: [/^Ride$/], espresso: [/^Pressure gauge$/], lamp: [/^Candle flicker$/],
  waterfront: [/./], palm: [/./], houseplant: [/./], newYear: [/./], winter: [/./]
}
test('whatever can be used from outside on a saved model can be clicked', async () => {
  installCanvas()
  const { saved: models } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url)))
  let clicked = 0
  for (const { name, kind, path, options } of models) {
    if (['human', 'child', 'dog', 'cat', 'duck'].includes(kind)) continue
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

// Takes hold of a part where it is seen from a side, and pulls it all the way with a pointer on a canvas.
function* holds(root, part, views, size) {
  const camera = new PerspectiveCamera(35, size.width / size.height, .05, 50), ray = new Raycaster()
  root.updateMatrixWorld(true)
  const box = new Box3().setFromObject(root, true), middle = box.getCenter(new Vector3()), far = 1.3 * box.getSize(new Vector3()).length() / .6
  for (const [turn, rise] of views) {
    camera.position.setFromSphericalCoords(far, Math.PI / 2 - rise, turn).add(middle)
    camera.lookAt(middle)
    camera.updateMatrixWorld()
    const own = new Box3(), seen = []
    for (const node of part.nodes) own.expandByObject(node, true)
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
      const p = new Vector3(own.min.x + (own.max.x - own.min.x) * i / 8, own.min.y + (own.max.y - own.min.y) * j / 8, own.max.z).project(camera)
      ray.setFromCamera(new Vector2(p.x, p.y), camera)
      const [hit] = ray.intersectObject(root, true)
      let node = hit?.object
      while (node && !part.nodes.includes(node)) node = node.parent
      if (node) seen.push(hit)
    }
    if (seen.length) yield { camera, hit: seen[seen.length >> 1], view: [turn, rise] }
  }
}

test('a part follows a pointer along its own path from every view, and stops at its ends', () => {
  const size = { width: 800, height: 600 }, views = [0, .5, -.5, 1.2, -1.2].flatMap(turn => [0, .25, .7].map(rise => [turn, rise]))
  for (const [kind, make, options] of models) {
    const { root } = make(options)
    for (const part of movingParts(kind, options, root)) {
      if (part.once || part.run || part.pull === false) continue
      let tried = 0
      for (const from of [0, 1]) {
        part.set(from)
        for (const { camera, hit, view } of holds(root, part, views, size)) {
          const what = [kind, part.name, from, view].join(' '), before = pose(root), path = pathOf(part, hit, from)
          tried++
          assert.ok(off(pose(root), before) < 1e-6, what + ' stays when it is measured')
          assert.ok(path[from * 40].distanceTo(hit.point) < 1e-3, what + ' is held where it was met')
          const points = pullPath(path, camera, size, from)
          assert.ok(points[from * 40].distanceTo(new Vector2((1 + hit.point.clone().project(camera).x) * 400, (1 - hit.point.clone().project(camera).y) * 300)) < 1, what + ' is under the pointer')
          // There is enough way to pull, also when the part comes straight at the camera.
          const way = points.reduce((sum, p, i) => sum + (i && p.distanceTo(points[i - 1])), 0)
          assert.ok(way > 139, `${what} has a way to go: ${way}`)
          let now = from
          for (let i = 0; i <= 40; i++) {
            const to = points[from ? 40 - i : i], next = nearest(points, to, now)
            // The part is under the pointer, whichever of two passes it takes.
            const k = next * 40, j = Math.min(39, Math.floor(k)), place = points[j].clone().lerp(points[j + 1], k - j)
            assert.ok(place.distanceTo(to) < 5, `${what} follows at ${i}: ${place.distanceTo(to)}`)
            now = next
          }
          assert.ok(Math.abs(settle(points, now) - (1 - from)) < .12, what + ' reaches its end: ' + now)
        }
      }
      assert.ok(tried >= 4, kind + ' ' + part.name + ' ' + tried)
      part.set(part.rest)
    }
  }
  // Beyond its end it stops, and a pull straight at the camera goes by down.
  const camera = new PerspectiveCamera(35, 4 / 3, .05, 50), drawer = Array.from({ length: 41 }, (_, i) => new Vector3(0, 0, .01 * i))
  camera.position.z = 3
  camera.updateMatrixWorld()
  const points = pullPath(drawer, camera, size)
  assert.ok(points[40].y - points[0].y > 60)
  assert.equal(nearest(points, { x: 400, y: 5000 }, .4), 1)
  assert.equal(nearest(points, { x: 400, y: -5000 }, .4), 0)
  // Seen from the side it follows the pointer itself.
  camera.position.set(2, 0, .2)
  camera.lookAt(0, 0, .2)
  const side = pullPath(drawer, camera, size), seen = drawer[40].clone().project(camera)
  assert.ok(Math.abs(side[40].x - (1 + seen.x) * 400) < .01 && Math.abs(side[40].y - 300) < .01)
})

test('only visible cycle stands get a click target and a matching action', () => {
  for (const [kind, make] of Object.entries({ bicycle, escooter })) {
    for (const detail of ['high', 'low', 'far']) for (const stand of ['folded', 'down', 'none', ...kind === 'bicycle' ? ['wheel-rack'] : []]) {
      const options = { detail, stand }, model = make(options)
      const leg = movingParts(kind, options, model.root).find(part => part.name === 'Stand')
      const demo = animations(kind, options, model).find(action => action.parts?.includes('Stand'))
      const visible = stand === 'down' || (detail !== 'far' && stand !== 'none')
      assert.equal(!!leg, visible)
      assert.equal(!!demo, visible)
      if (!visible) continue
      assert.equal(leg.nodes[0], model.nodes.Stand)
      assert.equal(leg.rest, +(stand === 'down'))
      assert.deepEqual(leg.states, ['folded', 'down'])
    }
  }
})

test('handlebar and stand reset independently of order on generated and saved cycles', async () => {
  for (const [kind, make, file] of [['bicycle', bicycle, 'bicycle'], ['bicycle', bicycle, 'bicycle-basket'], ['escooter', escooter, 'escooter']]) {
    const bytes = readFileSync(new URL('../examples/' + file + '.glb', import.meta.url))
    const { root } = make({ stand: 'down', steer: 1, detail: 'low' })
    for (const model of [root, await saved(Uint8Array.from(bytes).buffer)]) {
      const start = pose(model), parts = movingParts(kind, {}, model)
      const bar = parts.find(p => p.name === 'Steering'), leg = parts.find(p => p.name === 'Stand')
      assert.equal(leg.rest, model.getObjectByName('Stand').userData.start)
      for (const order of [[bar, leg], [leg, bar]]) {
        leg.set(1 - leg.rest)
        bar.set(1)
        const moved = pose(model)
        for (const p of order) p.set(p.rest)
        assert.ok(off(pose(model), start) < 1e-6, file + ' reset')
        bar.set(1)
        leg.set(1 - leg.rest)
        assert.ok(off(pose(model), moved) < 1e-6, file + ' order')
        leg.set(.6)
        for (const p of order) p.set(p.rest)
        assert.ok(off(pose(model), start) < 1e-6, file + ' interrupted')
      }
    }
  }
})

test('both tyres stay on the ground when a cycle without a leg is steered', async () => {
  // The lowest point of a wheel, in the coordinates of the group the vehicle stands in.
  const lowest = (wheel, host) => {
    let y = Infinity
    const into = host.matrixWorld.clone().invert(), at = new Vector3()
    wheel.traverse(({ isMesh, name, geometry, matrixWorld }) => {
      if (!isMesh || /Spokes$/.test(name)) return
      const { position } = geometry.attributes
      for (let i = 0; i < position.count; i++) y = Math.min(y, at.fromBufferAttribute(position, i).applyMatrix4(matrixWorld).applyMatrix4(into).y)
    })
    return y
  }
  for (const [kind, make] of [['bicycle', bicycle], ['escooter', escooter]]) {
    for (const options of [{ detail: 'low', stand: 'none' }, { detail: 'far', stand: 'none' }, { detail: 'far', stand: 'folded' }]) for (const steer of [0, -1, 1]) {
      const { root } = make({ ...options, steer })
      for (const model of [root, await saved(await new GLTFExporter().parseAsync(root, { binary: true }))]) {
        const host = new Group(), what = JSON.stringify([kind, options, steer])
        host.position.set(3, 1.2, -2)
        host.rotation.set(.1, .8, -.15)
        host.add(model)
        const start = pose(host), bar = movingParts(kind, options, model).find(({ name }) => name === 'Steering')
        for (const v of [.3, .7, 1]) {
          bar.set(v)
          host.updateMatrixWorld(true)
          for (const wheel of ['RearWheel', 'FrontWheel']) assert.ok(Math.abs(lowest(model.getObjectByName(wheel), model.parent)) < .00005, `${wheel} ${v} ${what}`)
        }
        bar.set(0)
        assert.ok(off(pose(host), start) < 1e-9, what)
      }
    }
  }
})

test('resetting the pedals last restores tyre contact after a stand movement', () => {
  const options = { detail: 'low', stand: 'folded', steer: 1 }
  const { root } = bicycle(options), start = pose(root)
  const [bar, crank, leg] = movingParts('bicycle', options, root)
  bar.set(1)
  crank.set(.05)
  leg.set(.4)
  for (const part of [bar, leg, crank]) part.set(part.rest)
  assert.ok(off(pose(root), start) < 1e-6)
})
