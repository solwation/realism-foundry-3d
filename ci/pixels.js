import { inflateSync } from 'node:zlib'
import { Texture } from 'three'

// GLTFLoader needs a browser to decode images. In Node this plugin gives each texture its
// PNG rows instead, so tests can compare what is painted.
export const pixelRows = parser => ({
  name: 'pixel rows',
  async loadTexture(index) {
    const { json } = parser, { bufferView, mimeType } = json.images[json.textures[index].source]
    if (mimeType !== 'image/png') throw Error('Expected PNG textures, not ' + mimeType)
    const bytes = Buffer.from(await parser.getDependency('bufferView', bufferView)), body = []
    for (let at = 8; at + 12 <= bytes.length; at += 12 + bytes.readUInt32BE(at)) if (bytes.toString('latin1', at + 4, at + 8) === 'IDAT') body.push(bytes.subarray(at + 8, at + 8 + bytes.readUInt32BE(at)))
    const texture = new Texture()
    texture.userData = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), rows: inflateSync(Buffer.concat(body)) }
    return texture
  }
})
