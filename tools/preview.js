import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const paths = ['/examples/studio.html', '/node_modules/three/build/three.module.js',
  '/node_modules/three/build/three.core.js', '/node_modules/three/examples/jsm/environments/RoomEnvironment.js',
  ...['objects.js','materials.js','finishes.ts','dial.ts','glass.ts'].map(f=>'/src/'+f)]
createServer((req,res)=>{
  const path = req.url === '/' ? paths[0] : req.url
  if (!paths.includes(path)) return res.writeHead(404).end()
  const file = readFileSync(new URL('..'+path,import.meta.url),'utf8')
  res.setHeader('Content-Type',path.endsWith('.html')?'text/html; charset=utf-8':'text/javascript')
  res.end(path.endsWith('.ts') ? stripTypeScriptTypes(file) : file)
}).listen(4187,'127.0.0.1',()=>console.log('http://127.0.0.1:4187'))
