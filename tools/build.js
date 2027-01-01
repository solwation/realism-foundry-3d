import { createHash } from 'node:crypto'
import { existsSync, readdirSync, copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { dirname, relative } from 'node:path'
import catalog from '../catalog.json' with { type: 'json' }
import { thumbnailPathFor } from '../site/library.js'
import { changelog, readReleases, usersOf } from './changelog.js'

rmSync('dist',{recursive:true,force:true})
function copy(file,dest=file){
  mkdirSync(dirname('dist/'+dest),{recursive:true})
  copyFileSync(file,'dist/'+dest)
}
copy('catalog.json')
copy('icon.png')
for (const name of ['apple-touch-icon.png','192.png','512.png','maskable.png']) copy('icons/'+name)
copy('LICENSE','LICENSE.txt')
copy('node_modules/three/LICENSE','three-LICENSE.txt')
for (const name of ['studio.js','studio-light.js','framing.js','library.js','search.js','changelog.js','style.css','updates.js','app.webmanifest']) copy('site/'+name,name)
copy('site/playback.js')
copy('site/parts.js')
copy('site/body-drag.js')
copy('site/face-parts.js')
for (const entry of catalog.saved) {
  copy(entry.path)
  const thumb = thumbnailPathFor(entry)
  if (thumb && existsSync(thumb)) copy(thumb)
}
for(const name of ['three.module.js','three.core.js']) copy('node_modules/three/build/'+name,'three/'+name)
for(const name of ['geometries/RoundedBoxGeometry','controls/OrbitControls','exporters/GLTFExporter','loaders/GLTFLoader','utils/BufferGeometryUtils','utils/SkeletonUtils','libs/fflate.module']) {
  copy('node_modules/three/examples/jsm/'+name+'.js','addons/'+name+'.js')
}
copy('tools/validate.js')
writeFileSync('dist/tools/share.js', readFileSync('tools/share.js','utf8').replaceAll(".ts'",".js'"))
copy('site/photo-skin.js','photo-skin.js')
copy('site/segments.js','segments.js')
mkdirSync('dist/src',{recursive:true})
for (const file of ['clock-detail.js','bookcase.js','cabinet.js','desk.js','desk-chair.js','objects.js','timber.js','slab.js','veneer.js','parquet.js','joinery.js','fine-detail.js','body-shape.js','foot-contact.js','skeleton.js','body-contact.js','human-actions.js','human-face.js','human-arms.js','walk.js','mug-grip.js','grip.js','hair.js','clothes.js', 'cropped.js','skirt.js', 'apron.js','cloth.js','footwear.js','hats.js','headgear.js','jewellery.js','jackets.js','waistcoat.js','outfits.js','neckwear.js','steps.js','unpack.js','patches.js','human-data.js','people-detail.js','merged-figure.js','tights.js','figure-parcel.js','live-pose.js', 'live-grip.js','own-body.js','arm.js','follow-pose.js','pinch.js','people.js','body-pack.js','human-colours.js','face-detail.js','make-up.js','skin-library.js','skin-map.js','skin-photo.js','skin-picture.js','rain.js','host-head.js','bottle.js','fish.js','swim.js','shark.js','pony.js','mussel.js','butterfly.js','bird.js','squirrel.js','squirrel-coat.js','dog.js','duck.js','duck-body.js','duck-plumage.js','duck-rig.js','noise.js','dog-skin.js','dog-body.js','four-legs.js','four-legs-body.js','four-legs-skin.js','four-legs-rig.js','fur.js','cat.js','cat-skin.js','cat-body.js','cat-coat.js','dog-coat.js','implicit.js','mug.js','glaze.js','saucer.js','lamp.js','spotlights.js','lampshade.js','taps.js','tap-signs.js', 'numerals.js','espresso.js','espresso-actions.js','spoon.js','rubber-mat.js','storage.js','bar-tools.js','metalwork.js','furniture.js','cushions.js','wear.js','belongings.js','outerwear.js','loft-bed.js','sofa.js','secretary.js','wardrobe.js','bicycle.js','escooter.js','cycle-parts.js','chest.js', 'curtain.js','hangers.js','loft-parts.js','bedding.js','bedding-leaves.js','loft-desk.js','winter.js','decor.js','summer.js','winter-tree.js','gramophone.js','toys.js','moulded.js','bell.js','chalkboard.js','chalk-hand.js','snacks.js','snack-shapes.js','dill.js','surface.js','palm.js','materials.js','dial.ts','glass.ts','handle.ts','finishes.ts','drink.js','drink-look.js','drink-motion.js','oktoberfest.js','waterfront.js','quay.js','new-year.js','neon.js','fireworks.js','firework-sky.js']) {
  let text=readFileSync('src/'+file,'utf8')
  if(file.endsWith('.ts'))text=stripTypeScriptTypes(text)
  writeFileSync('dist/src/'+file.replace('.ts','.js'),text.replaceAll(".ts'",".js'"))
}

// What each release changed, from the tags. Without tags the studio says that it is a local build.
const releases = changelog(readReleases(), usersOf(catalog), catalog)
writeFileSync('dist/changelog.json', JSON.stringify(releases))

// Fingerprint what Pages will serve, independent of the package version and
// build time. The timestamp only orders deployments, including rollbacks.
const files = readdirSync('dist', { recursive:true, withFileTypes:true })
  .filter(entry=>entry.isFile())
  .map(entry=>'/' + relative('dist', entry.parentPath + '/' + entry.name).replaceAll('\\','/'))
  .sort()
// A module left out above would only be missed in the browser.
for (const file of files.filter(path => path.endsWith('.js'))) for (const [, to] of readFileSync('dist' + file, 'utf8').matchAll(/^(?:import|export)\b[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
  const path = new URL(to, 'file://' + file).pathname
  if (!files.includes(path)) throw Error(`${file} needs ${path}. Add it to the lists in tools/build.js`)
}
// A query on the entry module alone would leave relative imports cached.
// Use the same URLs for bare and relative imports of Three and its addons.
const version = path=>'.'+path+'?v={{build}}'
const imports = {three:version('/three/three.module.js')}
for(const file of files.filter(path=>path.endsWith('.js'))){
  imports['.'+file]=version(file)
  if(file.startsWith('/addons/'))imports['three'+file]=version(file)
}
const html = readFileSync('site/index.html','utf8')
  .replace('<html ', '<html data-build="{{build}}" data-built="{{built}}" ')
  .replace('{{release}}',releases.length?'v'+releases[0].version:'Local build')
  .replaceAll('./icon.png',version('/icon.png'))
  .replace('./icons/apple-touch-icon.png',version('/icons/apple-touch-icon.png'))
  .replace('./app.webmanifest',version('/app.webmanifest'))
  .replace('./catalog.json',version('/catalog.json'))
  .replace('./style.css',version('/style.css'))
  .replace('./studio.js',version('/studio.js'))
  .replace('/* imports */',JSON.stringify({imports}))
const digest = createHash('sha256').update(html)
for(const file of files)digest.update(file).update(readFileSync('dist'+file))
const id = digest.digest('hex').slice(0,24), built = Date.now()
writeFileSync('dist/build.json', JSON.stringify({id,built}))
writeFileSync('dist/index.html',html.replaceAll('{{build}}',id).replace('{{built}}',String(built)))
