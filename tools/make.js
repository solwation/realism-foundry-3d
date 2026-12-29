import { writeFile } from 'node:fs/promises'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { clock, glass } from '../src/objects.js'

// GLTFExporter reads two binary Blobs through the browser FileReader interface.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}

const [kind, path, json = '{}'] = process.argv.slice(2)
const factory = { clock, glass }
if (!Object.hasOwn(factory, kind) || !path?.endsWith('.glb')) {
  throw Error('Usage: npm run make -- clock|glass output.glb [JSON options]')
}
const options = JSON.parse(json)
if (options.resolution) throw Error('Use procedural textures in the live renderer. GLB export supports solid finishes.')
const accepted = kind === "clock" ? ["diameter","depth","rim","face","hands","accent","ticks","hour","minute","second","resolution"] : ["shape","height","finish","segments"]
for (const name of Object.keys(options)) if (!accepted.includes(name)) throw Error("Unknown option " + name)
const { root } = factory[kind](options)
const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
await writeFile(path, new Uint8Array(bytes), { flag: 'wx' })
console.log(path, bytes.byteLength, 'bytes')
