import { createHash } from 'node:crypto'
import { existsSync, readdirSync, copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { dirname, relative } from 'node:path'
import catalog from '../catalog.json' with { type: 'json' }
import { voices } from '../src/voices.js'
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
for (const name of ['studio.js','studio-light.js','framing.js','library.js','search.js','swedish.js','style.css','updates.js','app.webmanifest']) copy('site/'+name,name)
copy('site/playback.js')
copy('site/sounds.js')
copy('site/effects.js')
copy('site/audio-file.js')
for (const voice of voices) for (const take of voice.takes) copy('src/' + take.file)
copy('site/settings.js')
copy('site/words.js')
copy('site/parts.js')
copy('site/body-drag.js')
copy('site/grass-play.js')
copy('site/track-play.js')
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
copy('site/segments.js')
copy('site/scale-figure.js')
copy('site/changelog.js')
mkdirSync('dist/src',{recursive:true})
// All of it, so a new module is never left out.
for (const file of readdirSync('src').filter(file => /\.[jt]s$/.test(file))) {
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
// A module missing here would only be missed in the browser.
for (const file of files.filter(path => path.endsWith('.js'))) for (const [, to] of readFileSync('dist' + file, 'utf8').matchAll(/^(?:import|export)\b[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
  const path = new URL(to, 'file://' + file).pathname
  if (!files.includes(path)) throw Error(`${file} needs ${path}. Copy it in tools/build.js`)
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
