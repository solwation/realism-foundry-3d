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
import { child, clothColours, human, humanActions } from '../src/people.js'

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

test('a hoodie has a hood on the back, cords and a pocket outside the shirt at all body limits, and hair goes inside it', () => {
  const people = [...limits.map(body => [human, { ...base, ...body }]), ...[{ age: 4 }, { age: 9, weight: 1 }, { age: 14, weight: -1 }].map(body => [child, { ...base, ...body }])]
  for (const [make, body] of people) for (const detail of ['high', 'low']) {
    const options = { ...body, detail, top: 'hoodie' }, what = JSON.stringify(options), { root } = make(options), mm = (part(root, 'Skin').geometry.boundingBox ?? (part(root, 'Skin').geometry.computeBoundingBox(), part(root, 'Skin').geometry.boundingBox)).max.y/1750
    const trim = placed(root, 'Tailoring'), cloth = triangles(root, 'Shirt'), shirt = placed(root, 'Shirt'), rim = Math.max(...shirt.map(p => p.y)), hem = Math.min(...shirt.map(p => p.y))
    assert.ok(trim.every(p => p.toArray().every(Number.isFinite)), what)
    const { normal } = part(root, 'Tailoring').geometry.attributes
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-4, `normal ${i} ${what}`)
    // Shot from straight ahead or behind, nothing of the hood or pocket lies inside the shirt.
    const inside = (p, way) => { const d = hit(cloth, p.clone().addScaledVector(way, .5), way.clone().negate()); return d < 1 ? .5 - d : -1 }
    // What rests on a shoulder is seen from above.
    const depth = (p, way) => Math.min(inside(p, way), inside(p, new Vector3(0, 1, 0)))
    const bag = trim.filter(p => p.y < rim - 40*mm && p.y > hem + 300*mm && p.z < 0), pocket = trim.filter(p => p.z > 0 && p.y > hem + 60*mm && p.y < hem + 200*mm && Math.abs(p.x) < 60*mm)
    assert.ok(bag.length > 20 && pocket.length > 8, `${bag.length} ${pocket.length} ${what}`)
    for (const [points, way] of [[bag, new Vector3(0, 0, -1)], [pocket, new Vector3(0, 0, 1)]]) for (const p of points) assert.ok(depth(p, way) < 2e-3, `${1000*depth(p, way)} mm inside the shirt at ${p.toArray()} ${what}`)
    assert.ok(Math.min(...bag.map(p => p.z)) < Math.min(...shirt.filter(p => p.y > rim - 60*mm && Math.abs(p.x) < 40*mm).map(p => p.z)) - 30*mm, 'the hood stands out behind ' + what)
  }
  // Loose hair ends in the hood. A tail hangs outside it.
  for (const detail of ['high', 'low']) for (const hair of ['loose', 'waves', 'half-up', 'bob']) {
    const { root } = human({ figure: 0, hair, detail, top: 'hoodie' }), rim = Math.max(...placed(root, 'Shirt').map(p => p.y)), low = Math.min(...placed(root, 'Hair').map(p => p.y))
    assert.ok(low > rim - .11, `${hair} hangs ${rim - low} below the rim`)
  }
  const tail = placed(human({ figure: 0, hair: 'plait', top: 'hoodie' }).root, 'Hair'), plain = placed(human({ figure: 0, hair: 'plait', top: 'roll-neck' }).root, 'Hair')
  assert.ok(Math.min(...tail.map(p => p.z)) < Math.min(...plain.map(p => p.z)) - .02)
  // The hood leaves out a tie, a watch and a zip jacket's collar.
  const worn = o => human({ hair: 'none', top: 'hoodie', ...o }).root
  assert.ok(!part(worn({ tie: 'long' }), 'Tie') && !part(worn({ watch: 'left-classic' }), 'Watch'))
  const high = top => Math.max(...placed(human({ hair: 'none', top, jacket: 'zip' }).root, 'Jacket').map(p => p.y))
  assert.ok(high('hoodie') < high('t-shirt') - .02)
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

test('contrast lapels and the waistcoat follow the blazer, including on a merged figure', () => {
  const outfit = { ...base, jacket: 'blazer', top: 'button-up', tie: 'long', hat: 'santa', lapelColour: '#e8b944', waistcoat: 'wine' }
  for (const [i, body] of limits.entries()) for (const detail of ['high', 'low']) {
    const { root } = human({ ...outfit, ...body, detail, stand: i % 2 ? 'seat' : 'flat' })
    root.updateMatrixWorld(true)
    assert.equal(part(root, 'Lapels').material.color.getHex(), 0xe8b944)
    for (const name of ['Hat', 'Lapels', 'Waistcoat', 'Tie']) {
      assert.ok(placed(root, name).every(p => Number.isFinite(p.lengthSq())), JSON.stringify({ name, body, detail }))
    }
  }
  const { root } = human({ ...outfit, waistcoat: '#60432f', detail: 'low', meshes: 'merged' })
  assert.equal(root.children.filter(p => p.isMesh).length, 1)
  for (const name of ['Hat', 'Lapels', 'Waistcoat']) assert.ok(part(root, 'Figure').userData.parts[name])
  for (const jacket of ['zip', 'none']) {
    const { root } = human({ ...outfit, jacket, hat: 'none', detail: 'low' })
    assert.ok(!part(root, 'Lapels') && !part(root, 'Waistcoat'))
  }
  for (const key of ['lapelColour', 'waistcoat']) assert.throws(() => human({ [key]: '#abc' }), RangeError)
})

test('the same fitted cap and blazer details reach the child recipe', () => {
  for (const age of [4, 14]) {
    const { root } = child({ age, weight: age === 4 ? -1 : 1, detail: 'low', jacket: 'blazer', lapelColour: 'black', waistcoat: '#cba789', hat: 'santa' })
    for (const name of ['Hat', 'Lapels', 'Waistcoat']) assert.ok(part(root, name).geometry.attributes.position.array.every(Number.isFinite))
  }
})

test('wide trousers hang clear of the shin, off the floor and on their own side, over every shoe', () => {
  const shapes = [[human, {}], [human, { figure: 0, weight: 1, height: 1.45, shoeStyle: 'heels' }], [human, { weight: -1, height: 2.1, shoeStyle: 'leather', tucked: 'yes' }], [human, { weight: 1, shoes: 'none', detail: 'low' }],
    [child, { age: 4 }], [child, { age: 13, weight: 1, detail: 'low' }]]
  for (const [make, body] of shapes) {
    const what = JSON.stringify(body), [wide, usual] = ['wide', 'trousers'].map(bottom => make({ ...base, ...body, bottom }).root)
    for (const root of [wide, usual]) root.updateMatrixWorld(true)
    const size = (body.height ?? (make === child ? part(wide, 'head').getWorldPosition(new Vector3()).y/.9 : 1.75))/1.75
    const cloth = placed(wide, 'Trousers'), knee = part(wide, 'leftLowerLeg').getWorldPosition(new Vector3()).y, sole = part(wide, 'leftFoot').getWorldPosition(new Vector3()).y
    const shin = root => { const x = placed(root, 'Trousers').filter(p => p.x > 0 && p.y < knee - .25*(knee - sole)).map(p => p.x); return (Math.max(...x) - Math.min(...x))/size }
    assert.ok(shin(wide) > shin(usual) + .045, `${shin(wide)} ${shin(usual)} ${what}`)
    assert.ok(cloth.every(p => p.y > .002), 'the floor ' + what)
    // Both legs are the same but for their folds, and the weight of each lies on its own side.
    const { skinIndex } = part(wide, 'Trousers').geometry.attributes, { bones } = part(wide, 'Trousers').skeleton
    for (const [i, p] of cloth.entries()) { const on = bones[skinIndex.getX(i)].name; if (/LowerLeg/.test(on)) assert.ok(p.x*(on.startsWith('left') ? 1 : -1) > 0, `${p.x} ${on} ${what}`) }
    // No skin shows through, and the shirt and the waist stay as they were.
    for (const name of ['Skin', 'Shirt']) assert.deepEqual(part(wide, name).geometry.attributes.position.array, part(usual, name).geometry.attributes.position.array, name + what)
    assert.equal(!!part(wide, 'Seams'), body.detail !== 'low')
  }
})
