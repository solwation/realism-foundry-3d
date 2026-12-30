import { copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { dirname } from 'node:path'
import catalog from '../catalog.json' with { type: 'json' }

rmSync('dist',{recursive:true,force:true})
function copy(file,dest=file){
  mkdirSync(dirname('dist/'+dest),{recursive:true})
  copyFileSync(file,'dist/'+dest)
}
copy('catalog.json')
copy('icon.png')
copy('LICENSE','LICENSE.txt')
copy('node_modules/three/LICENSE','three-LICENSE.txt')
for (const name of ['index.html','studio.js','style.css']) copy('site/'+name,name)
for (const {path} of catalog.saved) copy(path)
for(const name of ['three.module.js','three.core.js']) copy('node_modules/three/build/'+name,'three/'+name)
for(const name of ['geometries/RoundedBoxGeometry','controls/OrbitControls','exporters/GLTFExporter','loaders/GLTFLoader','utils/BufferGeometryUtils','utils/SkeletonUtils','libs/fflate.module']) {
  copy('node_modules/three/examples/jsm/'+name+'.js','addons/'+name+'.js')
}
copy('tools/validate.js')
writeFileSync('dist/tools/share.js', readFileSync('tools/share.js','utf8').replaceAll(".ts'",".js'"))
copy('site/photo-skin.js','photo-skin.js')
mkdirSync('dist/src',{recursive:true})
for (const file of ['clock-detail.js','objects.js','timber.js','body-shape.js','foot-contact.js','skeleton.js','hair.js','clothes.js','footwear.js','hats.js','patches.js','human-data.js','people.js','skin-library.js','skin-map.js','skin-photo.js','bottle.js','dog.js','dog-body.js','dog-rig.js','dog-coat.js','implicit.js','mug.js','saucer.js','lamp.js','taps.js','tap-signs.js','espresso.js','spoon.js','rubber-mat.js','storage.js','bar-tools.js','furniture.js','cushions.js','winter.js','winter-tree.js','gramophone.js','materials.js','dial.ts','glass.ts','handle.ts','finishes.ts']) {
  let text=readFileSync('src/'+file,'utf8')
  if(file.endsWith('.ts'))text=stripTypeScriptTypes(text)
  writeFileSync('dist/src/'+file.replace('.ts','.js'),text.replaceAll(".ts'",".js'"))
}
