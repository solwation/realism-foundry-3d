import catalog from '../catalog.json' with {type:'json'}
import { validate } from './validate.js'
import { writeFile } from 'node:fs/promises'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { clock, glass, shaker, jigger, strainer, scoop, corkscrew, coaster, toolMat } from '../src/objects.js'
import { bottle } from '../src/bottle.js'
import { mug } from '../src/mug.js'
import { saucer } from '../src/saucer.js'
import { fridge, glassShelf } from '../src/storage.js'
import { lamp } from '../src/lamp.js'
import { taps } from '../src/taps.js'
import { bean, espresso, grinder, jug } from '../src/espresso.js'
import { spoon } from '../src/spoon.js'
import { stool, banquette, loungeTable } from '../src/furniture.js'
import { loftBed } from '../src/loft-bed.js'
import { sofa } from '../src/sofa.js'
import { curtain } from '../src/curtain.js'
import { lampshade } from '../src/lampshade.js'
import { spotlights } from '../src/spotlights.js'
import { chest } from '../src/chest.js'
import { bookcase } from '../src/bookcase.js'
import { cabinet } from '../src/cabinet.js'
import { desk } from '../src/desk.js'
import { deskChair } from '../src/desk-chair.js'
import { wardrobe } from '../src/wardrobe.js'
import { bicycle } from '../src/bicycle.js'
import { escooter } from '../src/escooter.js'
import { secretary } from '../src/secretary.js'
import { belongings } from '../src/belongings.js'
import { oktoberfest } from '../src/oktoberfest.js'
import { waterfront } from '../src/waterfront.js'
import { summer } from '../src/summer.js'
import { newYear } from '../src/new-year.js'
import { winter } from '../src/winter.js'
import { gramophone } from '../src/gramophone.js'
import { bell } from '../src/bell.js'
import { chalkboard } from '../src/chalkboard.js'
import { snacks } from '../src/snacks.js'
import { palm } from '../src/palm.js'
import { drink } from '../src/drink.js'
import { board } from '../src/timber.js'
import { slab } from '../src/slab.js'
import { counterFront, cofferedCeiling } from '../src/joinery.js'
import { child, human } from '../src/people.js'
import { installCanvas } from './node-canvas.js'
import { fish } from '../src/fish.js'
import { shark } from '../src/shark.js'
import { pony } from '../src/pony.js'
import { blaster, blasterGear, lightSabre } from '../src/toys.js'
import { mussel } from '../src/mussel.js'
import { tree } from '../src/tree.js'
import { butterfly } from '../src/butterfly.js'
import { hedgehog } from '../src/hedgehog.js'
import { sandToys } from '../src/sand-toys.js'
import { earthworm } from '../src/earthworm.js'
import { dugTurf } from '../src/dug-turf.js'
import { bird } from '../src/bird.js'
import { duck } from '../src/duck.js'
import { squirrel } from '../src/squirrel.js'
import { dog } from '../src/dog.js'
import { cat } from '../src/cat.js'

installCanvas()
const [kind, path, json = '{}'] = process.argv.slice(2)
const factory = {tree, clock, bookcase, cabinet, desk, deskChair, board, glass, human, child, shaker, jigger, bottle, mug, saucer, fridge, glassShelf, lamp, lampshade, spotlights, taps, espresso, grinder, jug, bean, spoon, strainer, scoop, corkscrew, coaster, toolMat, stool, banquette, loungeTable, sofa, secretary, wardrobe, bicycle, escooter, chest, curtain, loftBed, belongings, winter, summer, gramophone, bell, chalkboard, snacks, palm, fish, shark, pony, mussel, butterfly, hedgehog, bird, squirrel, dog, cat, blaster, blasterGear, lightSabre, sandToys, earthworm, dugTurf, duck, drink, oktoberfest, waterfront, newYear, slab, counterFront, cofferedCeiling }
if (!Object.hasOwn(factory, kind) || !path?.endsWith('.glb')) {
  throw Error('Usage: npm run make -- ' + Object.keys(factory).join('|') + ' output.glb [JSON options]')
}
const options = JSON.parse(json)
validate(catalog,kind,options)
const { root } = factory[kind](options)
const bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations: root.animations })
await writeFile(path, new Uint8Array(bytes), { flag: 'wx' })
console.log(path, bytes.byteLength, 'bytes')
