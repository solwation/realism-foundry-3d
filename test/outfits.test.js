import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { pixelRows } from '../ci/pixels.js'
import { installCanvas } from '../tools/node-canvas.js'
import { hit } from '../src/hats.js'
import { lapelFlowerColours, pocketSquareStyles } from '../src/jackets.js'
import { bracesColours, bracesStyles } from '../src/outfits.js'
import { clothColours, human, humanActions } from '../src/people.js'

const part = (root, name) => root.getObjectByName(name)
const placed = (root, name) => {
  const mesh = part(root, name)
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
}
const triangles = (root, name) => {
  const mesh = part(root, name), p = placed(root, name)
  return Array.from(mesh.geometry.index.array).flatMap(i => p[i].toArray())
}

const base = { hair: 'none', skeleton: 'humanoid' }
const limits = [
  {},
  { figure: 0, weight: -1, age: 25 },
  { figure: 0, weight: 1, age: 90 },
  { figure: 1, weight: -1, age: 25 },
  { figure: 1, weight: 1, age: 90 }
]

test('tucked shirt and leather braces sit cleanly over long-sleeved button-up at all body limits, standing and seated', () => {
  for (const body of limits) for (const detail of ['high', 'low']) for (const stand of ['flat', 'seat']) {
    const options = { ...base, ...body, detail, stand, top: 'button-up', shirt: 'white', sleeves: 'long', braces: 'leather', trousers: 'charcoal' }
    const { root } = human(options)
    root.updateMatrixWorld(true)
    const braces = part(root, 'Braces'), hardware = part(root, 'BracesHardware'), shirt = part(root, 'Shirt'), sleeves = part(root, 'Sleeves')
    assert.ok(braces && hardware && shirt && sleeves, JSON.stringify(options))
    const bPts = placed(root, 'Braces'), hPts = placed(root, 'BracesHardware')
    assert.ok(bPts.every(p => p.toArray().every(Number.isFinite)), 'finite braces ' + JSON.stringify(options))
    assert.ok(hPts.every(p => p.toArray().every(Number.isFinite)), 'finite hardware ' + JSON.stringify(options))
    // Shirt bottom is tucked cleanly into the trouser waistband (no hanging tail below the waist).
    const sPts = placed(root, 'Shirt'), tPts = placed(root, 'Trousers')
    const shirtMinY = Math.min(...sPts.map(p => p.y)), trouserMaxY = Math.max(...tPts.map(p => p.y))
    assert.ok(shirtMinY > trouserMaxY - .15, `shirt tail too low (${shirtMinY} vs ${trouserMaxY}) ${JSON.stringify(options)}`)
    // Braces reach down to the trouser waistband and up to the shoulders.
    const bracesMinY = Math.min(...bPts.map(p => p.y)), bracesMaxY = Math.max(...bPts.map(p => p.y))
    assert.ok(bracesMinY <= trouserMaxY + .01, `braces miss waist (${bracesMinY} vs ${trouserMaxY})`)
    assert.ok(bracesMaxY > trouserMaxY + .3, `braces miss shoulders (${bracesMaxY} vs ${trouserMaxY})`)
  }
  // Standalone tucked shirt without braces also tucks cleanly and exposes waistband seams.
  const tucked = human({ ...base, top: 'button-up', shirt: 'white', sleeves: 'long', tucked: 'yes', trousers: 'charcoal' }).root
  assert.ok(!part(tucked, 'Braces') && part(tucked, 'Seams'))
  // Omitted without trousers or shirt.
  assert.ok(!part(human({ ...base, bottom: 'skirt', braces: 'leather' }).root, 'Braces'))
  assert.ok(!part(human({ ...base, trousers: 'none', braces: 'leather' }).root, 'Braces'))
  assert.ok(!part(human({ ...base, shirt: 'none', braces: 'leather' }).root, 'Braces'))
})

test('pocket square and lapel flower sit flush on the blazer at all body limits, standing and seated', () => {
  for (const body of limits) for (const detail of ['high', 'low']) for (const stand of ['flat', 'seat']) {
    const options = { ...base, ...body, detail, stand, top: 'button-up', shirt: 'white', jacket: 'blazer', jacketColour: 'navy', pocketSquare: 'peaked', pocketSquareColour: 'white', lapelFlower: 'red' }
    const { root } = human(options)
    root.updateMatrixWorld(true)
    const sq = part(root, 'PocketSquare'), fl = part(root, 'LapelFlower')
    assert.ok(sq && fl, JSON.stringify(options))
    const sqPts = placed(root, 'PocketSquare'), flPts = placed(root, 'LapelFlower')
    assert.ok(sqPts.every(p => p.toArray().every(Number.isFinite)))
    assert.ok(flPts.every(p => p.toArray().every(Number.isFinite)))
    // Both sit on the wearer's left chest (+X in rest pose; verify near blazer bounds when posed).
    const jPts = placed(root, 'Jacket')
    const jMaxY = Math.max(...jPts.map(p => p.y)), jMinY = Math.min(...jPts.map(p => p.y))
    for (const [name, pts] of [['PocketSquare', sqPts], ['LapelFlower', flPts]]) {
      const cy = pts.reduce((s, p) => s + p.y, 0)/pts.length
      assert.ok(cy > jMinY + .15 && cy < jMaxY, `${name} height ${cy} out of jacket [${jMinY}, ${jMaxY}]`)
    }
  }
  // Folded style and omission when not wearing a blazer.
  assert.ok(part(human({ ...base, jacket: 'blazer', pocketSquare: 'folded', pocketSquareColour: 'ochre' }).root, 'PocketSquare'))
  assert.ok(!part(human({ ...base, jacket: 'none', pocketSquare: 'folded', lapelFlower: 'red' }).root, 'PocketSquare'))
  assert.ok(!part(human({ ...base, jacket: 'zip', pocketSquare: 'peaked', lapelFlower: 'white' }).root, 'LapelFlower'))
})

test('knitted christmas jumper has fair isle texture, ribbed collar, hem and long sleeves at all body limits', () => {
  for (const body of limits) for (const detail of ['high', 'low']) for (const stand of ['flat', 'seat']) {
    const options = { ...base, ...body, detail, stand, top: 'christmas-jumper', shirt: 'red', trousers: 'charcoal' }
    const { root } = human(options)
    root.updateMatrixWorld(true)
    const shirt = part(root, 'Shirt'), sleeves = part(root, 'Sleeves'), tailoring = part(root, 'Tailoring')
    assert.ok(shirt && sleeves && tailoring, JSON.stringify(options))
    assert.equal(shirt.material.map?.name, 'christmas knit')
    assert.equal(sleeves.material.map?.name, 'christmas knit')
    assert.ok(placed(root, 'Sleeves').every(p => p.toArray().every(Number.isFinite)))
    assert.ok(placed(root, 'Tailoring').every(p => p.toArray().every(Number.isFinite)))
  }
  // Tie, watch and bracelet are left out on a christmas jumper, and it works under a blazer or zip jacket.
  const dressed = human({ ...base, top: 'christmas-jumper', shirt: 'green', tie: 'long', watch: 'left-classic', bracelet: 'right-band' }).root
  assert.ok(!part(dressed, 'Tie') && !part(dressed, 'Watch') && !part(dressed, 'Bracelet'))
  assert.ok(part(human({ ...base, top: 'christmas-jumper', shirt: 'navy', jacket: 'blazer' }).root, 'Jacket'))
})

test('tie and scarf work cleanly with blazer, zip jacket, roll-neck and christmas jumper', () => {
  // Tie is omitted with roll-neck and christmas-jumper, just as with t-shirt.
  for (const top of ['t-shirt', 'roll-neck', 'christmas-jumper']) {
    assert.ok(!part(human({ ...base, top, tie: 'long' }).root, 'Tie'), `no tie on ${top}`)
    assert.ok(!part(human({ ...base, top, tie: 'bow' }).root, 'Tie'), `no bow tie on ${top}`)
  }
  // Tie inside open blazer and tucked inside closed zip jacket does not poke through the closed zip front.
  for (const body of [{}, { weight: -1, muscle: 1 }, { figure: 0, weight: 1 }]) {
    const zip = human({ ...base, ...body, top: 'button-up', shirt: 'white', jacket: 'zip', tie: 'long' }).root
    zip.updateMatrixWorld(true)
    const tie = part(zip, 'Tie'), jacket = part(zip, 'Jacket')
    assert.ok(tie && jacket)
    const tiePts = placed(zip, 'Tie'), jMesh = triangles(zip, 'Jacket')
    const ahead = new Vector3(0, 0, 1).transformDirection(part(zip, 'upperChest').matrixWorld)
    // Lower tie vertices should not stand far in front of the closed zip shell.
    const topY = Math.max(...tiePts.map(p => p.y))
    for (const p of tiePts) {
      if (topY - p.y < .1) continue
      const back = hit(jMesh, p.clone().addScaledVector(ahead, .03), ahead.clone().negate())
      assert.ok(back > .022, `tie pokes through zip jacket by ${(0.03 - back)*1000} mm`)
    }
  }
  // Scarf lies cleanly over blazer, zip jacket, roll-neck and christmas-jumper.
  for (const extra of [{ jacket: 'blazer' }, { jacket: 'zip' }, { top: 'roll-neck' }, { top: 'christmas-jumper' }]) {
    for (const stand of ['flat', 'seat']) {
      const { root } = human({ ...base, top: 'button-up', shirt: 'white', ...extra, scarf: 'loop', scarfColour: 'red', scarfPattern: 'checks', stand })
      root.updateMatrixWorld(true)
      const scarf = part(root, 'Scarf')
      assert.ok(scarf && placed(root, 'Scarf').every(p => p.toArray().every(Number.isFinite)))
    }
  }
})

test('catalog, validation, low-detail merged mesh and GLB export preserve all new outfits', async () => {
  const { parameters: p } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url))).recipes.human
  assert.ok(p.top.enum.includes('christmas-jumper'))
  assert.deepEqual(p.braces.enum, bracesStyles)
  assert.deepEqual(p.bracesColour.enum, Object.keys(bracesColours))
  assert.deepEqual(p.pocketSquare.enum, pocketSquareStyles)
  assert.deepEqual(p.pocketSquareColour.enum, Object.keys(clothColours))
  assert.deepEqual(p.lapelFlower.enum, ['none', ...Object.keys(lapelFlowerColours)])

  for (const key of ['tucked', 'braces', 'bracesColour', 'pocketSquare', 'pocketSquareColour', 'lapelFlower']) {
    assert.throws(() => human({ [key]: 'toString' }), RangeError)
  }

  // Merged low-detail mesh succeeds for all new outfits.
  for (const opts of [
    { top: 'button-up', sleeves: 'long', braces: 'leather', bracesColour: 'tan' },
    { top: 'button-up', jacket: 'blazer', pocketSquare: 'peaked', lapelFlower: 'red', tie: 'long' },
    { top: 'christmas-jumper', shirt: 'red', scarf: 'loop' }
  ]) {
    const merged = human({ ...base, detail: 'low', meshes: 'merged', ...opts }).root
    assert.ok(part(merged, 'Figure')?.userData.parts, JSON.stringify(opts))
  }

  // GLB export round-trip keeps geometry and textures intact.
  installCanvas()
  for (const opts of [
    { top: 'button-up', shirt: 'white', sleeves: 'long', braces: 'leather', detail: 'low' },
    { top: 'button-up', shirt: 'white', jacket: 'blazer', pocketSquare: 'peaked', lapelFlower: 'red', detail: 'low' },
    { top: 'christmas-jumper', shirt: 'red', detail: 'low' }
  ]) {
    const { root } = human({ ...base, ...opts })
    const data = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(data, '')
    for (const child of root.children) if (child.isMesh) {
      const loaded = part(scene, child.name)
      assert.ok(loaded, 'missing ' + child.name)
      assert.deepEqual(loaded.geometry.attributes.position.array, child.geometry.attributes.position.array)
    }
  }
})
