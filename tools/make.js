import catalog from '../catalog.json' with {type:'json'}
import { validate } from './validate.js'
import { writeFile } from 'node:fs/promises'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { clock, glass, shaker, jigger } from '../src/objects.js'
import { mug } from '../src/mug.js'
import { saucer } from '../src/saucer.js'
import { board } from '../src/timber.js'
import { mannequin } from '../src/mannequin.js'

// GLTFExporter reads two binary Blobs through the browser FileReader interface.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}

const [kind, path, json = '{}'] = process.argv.slice(2)
const factory = { clock, board, glass, mannequin, shaker, jigger, mug, saucer }
if (!Object.hasOwn(factory, kind) || !path?.endsWith('.glb')) {
  throw Error('Usage: npm run make -- ' + Object.keys(factory).join('|') + ' output.glb [JSON options]')
}
const options = JSON.parse(json)
validate(catalog,kind,options)
const { root } = factory[kind](options)
const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
await writeFile(path, new Uint8Array(bytes), { flag: 'wx' })
console.log(path, bytes.byteLength, 'bytes')
