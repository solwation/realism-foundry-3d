import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const page = readFileSync('site/index.html', 'utf8'), app = JSON.parse(readFileSync('site/app.webmanifest', 'utf8'))

test('the studio has a short name and an icon of its own on a home screen', () => {
  // A phone cuts a name longer than about twelve letters.
  assert.ok(app.short_name.length <= 12)
  assert.match(page, new RegExp(`<meta name="apple-mobile-web-app-title" content="${app.short_name}">`))
  assert.match(page, /<link rel="manifest" href="\.\/app\.webmanifest">/)
  for (const { src, sizes } of [...app.icons, { src: page.match(/rel="apple-touch-icon" href="\.\/([^"]+)"/)[1], sizes: '180x180' }]) {
    const png = readFileSync(src)
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes, src)
  }
  assert.ok(app.icons.some(icon => icon.purpose === 'maskable'))
})
