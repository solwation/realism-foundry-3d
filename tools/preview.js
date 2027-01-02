import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import './build.js'

const port=Number(process.env.PORT ?? 4187)
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.mp3':'audio/mpeg','.glb':'model/gltf-binary','.png':'image/png','.webp':'image/webp','.txt':'text/plain'}
createServer(async(req,res)=>{
  const [pathname]=req.url.split('?')
  const path=pathname==='/'?'/index.html':pathname
  if(!/^\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(400).end()
  try {
    const data=await readFile('dist'+path)
    res.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream')
    res.end(data)
  } catch {res.writeHead(404).end()}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
