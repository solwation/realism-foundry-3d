// node ci/shaders.js [case]
// Renders shader modules in a headless browser and compares them with their CPU versions.
// To cover another module, add a function to cases. It runs inside the page, gets the
// tools below and returns [what, measured, limit] rows. A row above its limit fails.
import assert from 'node:assert/strict'
import { listen, preview } from './preview.js'

const cases = { timber }

// Runs in the page. gpu() draws to a float target without tone mapping, one unit of
// colour per unit in the shader, seen straight along -Z with `pixel` metres per pixel.
async function tools() {
  const T = await import('three'), { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js')
  const width = 400, height = 240, renderer = new T.WebGLRenderer()
  const target = new T.WebGLRenderTarget(width, height, { type: T.FloatType })
  renderer.setRenderTarget(target)
  renderer.setClearColor(0, 0)
  function gpu(objects, pixel = .0005) {
    const scene = new T.Scene(), data = new Float32Array(width * height * 4)
    const camera = new T.OrthographicCamera(-width / 2 * pixel, width / 2 * pixel, height / 2 * pixel, -height / 2 * pixel, .01, 10)
    camera.position.z = 3
    scene.add(...objects)
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, data)
    return data
  }
  const difference = (a, b) => a.reduce((most, n, i) => Math.max(most, Math.abs(n - b[i])), 0)
  // Largest difference from expected(x, y), which returns channels, or null outside the model.
  function against(data, pixel, expected) {
    let most = 0, samples = 0
    for (let j = 0; j < height; j += 2) for (let i = 0; i < width; i += 2) {
      const channels = expected((i + .5 - width / 2) * pixel, (j + .5 - height / 2) * pixel)
      if (!channels) continue
      samples++
      channels.forEach((n, k) => { most = Math.max(most, Math.abs(n - data[(j * width + i) * 4 + k])) })
    }
    if (samples < 500) throw Error('Only ' + samples + ' samples')
    return most
  }
  const drawn = data => data.filter((n, i) => i % 4 === 3 && n > 0).length > 500
  return { T, gpu, against, difference, drawn, mergeGeometries }
}

async function timber({ T, gpu, against, difference, drawn, mergeGeometries }) {
  const { markBoard, markPlain, timberAt, timberDefaults, weathered } = await import('/src/timber.js')
  const rows = [], color = 0x9c7049, fresh = new T.Color(color).toArray()
  const box = (length, width, thickness, seed) => markBoard(new T.BoxGeometry(length, width, thickness), { seed })
  // An existing hook that shows the roughness and the relief in millimetres instead of the colour.
  const inner = material => {
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = vec4(timberRough, timberRelief * 1000., 0., 1.);')
    }
    return material
  }
  const other = { grain: .011, fade: .3, wearWidth: .02, wear: 1, roughness: .5 }
  // The tolerance is a twentieth of one step in an 8-bit image.
  for (const [name, size, settings, pixel, end, along = 0] of [
    ['1.0 m board', [1, .1, .04, 1], timberDefaults, .0005],
    ['1.5 m board', [1.5, .2, .04, 7], other, .0004],
    ['1.5 m board from afar', [1.5, .2, .04, 7], timberDefaults, .002],
    ['knot', [1.5, .2, .04, 7], timberDefaults, .0005, false, .25],
    ['sawn end', [1, .1, .08, 3], timberDefaults, .0004, true]
  ]) {
    const [length, width, thickness] = size
    const at = (x, y) => Math.abs(y) > width / 2 - pixel || Math.abs(x + along) > (end ? thickness : length) / 2 - pixel ? null
      : timberAt(end ? [length / 2, y, -x] : [x + along, y, thickness / 2], size, settings, { fresh, end, detail: pixel })
    const draw = material => {
      const mesh = new T.Mesh(box(...size), weathered(material, settings))
      mesh.position.x = -along
      if (end) mesh.rotation.y = -Math.PI / 2
      return gpu([mesh], pixel)
    }
    rows.push([name + ', colour', against(draw(new T.MeshBasicMaterial({ color })), pixel, (x, y) => at(x, y)?.color), 2e-4])
    rows.push([name + ', roughness and relief through an existing hook', against(draw(inner(new T.MeshBasicMaterial({ color }))), pixel, (x, y) => {
      const point = at(x, y)
      return point && [point.roughness, point.relief * 1000]
    }), 2e-4])
  }

  const material = weathered(new T.MeshBasicMaterial({ color })), place = (geometry, x, y, angle) => geometry.applyMatrix4(new T.Matrix4().makeRotationZ(angle).setPosition(x, y, 0))
  const parts = () => [place(box(.15, .04, .02, 3), -.02, .03, 0), place(box(.12, .03, .03, 4), .04, -.02, 1.1), place(new T.BoxGeometry(.03, .03, .02), -.06, -.03, .3)]
  const separate = gpu(parts().map(geometry => new T.Mesh(geometry, material))), all = parts()
  markPlain(all[2])
  const merged = gpu([new T.Mesh(mergeGeometries(all), material)])
  if (!drawn(separate)) throw Error('Nothing drawn')
  rows.push(['merged against separate boards', difference(separate, merged), 1e-6])

  const steel = () => new T.MeshStandardMaterial({ color: 0xa2adb2, metalness: .6, roughness: .31 })
  const lit = material => {
    const sun = new T.DirectionalLight(0xffffff, 3)
    sun.position.set(-1, .3, .5)
    return gpu([new T.Mesh(new T.TorusKnotGeometry(.03, .01), material), sun, new T.AmbientLight(0xffffff, .5)])
  }
  const plain = lit(steel())
  if (!drawn(plain) || !plain.some((n, i) => i % 4 < 3 && n > .1)) throw Error('The metal is not lit')
  rows.push(['unmarked metal against the untouched material', difference(plain, lit(weathered(steel()))), 0])
  return rows
}

const names = process.argv[2] ? [process.argv[2]] : Object.keys(cases)
if (!names.every(name => Object.hasOwn(cases, name))) throw Error('Choose ' + Object.keys(cases).join(', '))
await preview(names, async (browser, base, name) => {
  const page = await browser.newPage(), problems = []
  listen(page, text => problems.push(name + ': ' + text))
  // The page supplies the import map. The studio itself is not needed.
  await page.route('**/studio.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto(base)
  const rows = await page.evaluate(`(${tools})().then(${cases[name]})`)
  assert.ok(rows.length)
  for (const [what, measured, limit] of rows) {
    console.log(`${name}: ${what}: ${measured.toExponential(1)} (limit ${limit})`)
    if (!(measured <= limit)) problems.push(`${name}: ${what} differs by ${measured}`)
  }
  assert.deepEqual(problems, [])
})
