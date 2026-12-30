import { crc32, deflateSync } from 'node:zlib'

// GLTFExporter asks the browser to encode textures. This answers in Node, for textures
// that already are pixels, as every texture here is.
const chunk = (name, body) => {
  const out = Buffer.alloc(body.length + 12)
  out.writeUInt32BE(body.length); out.write(name, 4, 'latin1'); body.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8)
  return out
}
/** RGBA pixels as a PNG file. */
export function png(data, width, height) {
  const head = Buffer.alloc(13), solid = data.every((v, i) => i % 4 !== 3 || v === 255), size = solid ? 3 : 4, rows = Buffer.alloc(height*(width*size + 1))
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = solid ? 2 : 6
  for (let y = 0, at = 0; y < height; y++) {
    rows[at++] = 1
    for (let x = 0; x < width; x++) for (let c = 0; c < size; c++) { const i = 4*(y*width + x) + c; rows[at++] = data[i] - (x ? data[i - 4] : 0) }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
export function installCanvas() {
  globalThis.ImageData ??= class { constructor(data, width, height) { Object.assign(this, { data, width, height }) } }
  globalThis.OffscreenCanvas ??= class {
    getContext() { return { translate() {}, scale() {}, putImageData: image => { this.image = image }, drawImage() { throw Error('Only textures made of pixels can be saved here') } } }
    async convertToBlob() { return new Blob([png(this.image.data, this.image.width, this.image.height)], { type: 'image/png' }) }
  }
  // It reads two binary Blobs through the browser FileReader interface.
  globalThis.FileReader ??= class { async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend() } }
}
