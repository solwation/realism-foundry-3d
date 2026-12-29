// Compare body shaping on the GPU with the CPU in a real browser.
//   npm run preview                                    (in another terminal)
//   node tools/measure-shape.js http://127.0.0.1:4187
// Playwright is optional and not installed here. Set PLAYWRIGHT to the path of its
// index.mjs when it lives elsewhere. Fails when any width differs by over 0.05 mm.
const [base = 'http://127.0.0.1:4187'] = process.argv.slice(2)
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright')
const TOLERANCE = 5e-5
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage(), errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(base + '/')
  const rows = await page.evaluate(async () => {
    const T = await import('three')
    const { mannequin } = await import('./src/mannequin.js')
    const { attachShape, shapeBody } = await import('./src/body-shape.js')
    const { geometry, shape } = mannequin().neutral(), count = geometry.attributes.position.count
    const side = Math.ceil(Math.sqrt(count)), renderer = new T.WebGLRenderer()
    const target = new T.WebGLRenderTarget(side, side, { type: T.FloatType })
    // Write each vertex to its own pixel. This hook is set first, so it also shows
    // that attachShape keeps an existing one.
    const read = { value: 0 }, material = new T.MeshNormalMaterial()
    material.onBeforeCompile = shader => {
      shader.uniforms.readNormal = read
      shader.vertexShader = 'varying vec3 vRead;uniform float readNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vRead = readNormal > .5 ? objectNormal : transformed;
        gl_PointSize = 1.;
        gl_Position = vec4((vec2(gl_VertexID % ${side}, gl_VertexID / ${side}) + .5) / ${side}. * 2. - 1., 0., 1.);`)
      shader.fragmentShader = 'varying vec3 vRead;\n' + shader.fragmentShader.replace(/}\s*$/, 'gl_FragColor = vec4(vRead, 1.);}')
    }
    const control = attachShape(material, shape), points = new T.Points(geometry, material), scene = new T.Scene()
    points.frustumCulled = false
    scene.add(points)
    const capture = normals => {
      read.value = normals
      renderer.setRenderTarget(target)
      renderer.render(scene, new T.Camera())
      const data = new Float32Array(side*side*4)
      renderer.readRenderTargetPixels(target, 0, 0, side, side, data)
      return Float32Array.from({ length: count*3 }, (_, i) => data[(i/3|0)*4 + i%3])
    }
    // Width or depth of one body part where the surface crosses a height.
    const index = geometry.index.array, weight = geometry.attributes.shapeWeight.array
    const extent = (p, y, axis, part) => {
      let low = Infinity, high = -Infinity
      for (let i = 0; i < index.length; i += 3) for (let c = 0; c < 3; c++) {
        const a = index[i+c]*3, b = index[i + (c+1)%3]*3
        if (!part(a) || !part(b) || (p[a+1] < y) === (p[b+1] < y)) continue
        const t = (y - p[a+1])/(p[b+1] - p[a+1]), v = p[a+axis] + (p[b+axis] - p[a+axis])*t
        low = Math.min(low, v); high = Math.max(high, v)
      }
      return high - low
    }
    const trunk = i => weight[i] > .5, leg = n => i => weight[i+1] > .5 && Math.round(weight[i+2]) === n
    const places = [['waist width', 1.08, 0, trunk], ['waist depth', 1.08, 2, trunk], ['hip width', .92, 0, trunk],
      ['chest width', 1.25, 0, trunk], ['thigh width', .6, 0, leg(0)], ['calf width', .3, 0, leg(1)]]

    // Rendered outline of the GPU-shaped mesh against the exported CPU mesh, 0.5 mm per pixel.
    const flat = new T.MeshBasicMaterial(), outline = attachShape(flat, shape)
    const camera = new T.OrthographicCamera(-.45, .45, .9, -.9, .1, 9), view = new T.WebGLRenderTarget(1800, 3600)
    camera.position.set(0, .9, 4)
    const mask = object => {
      const s = new T.Scene(), data = new Uint8Array(1800*3600*4)
      s.add(object); renderer.setRenderTarget(view); renderer.render(s, camera)
      renderer.readRenderTargetPixels(view, 0, 0, 1800, 3600, data)
      return data
    }
    return [['narrow', -.6], ['neutral', 0], ['wide', 1.2]].map(([name, gain]) => {
      control.setGain(gain); outline.setGain(gain)
      const attribute = key => geometry.attributes[key].array
      const cpu = shapeBody(shape, gain, { position: attribute('position'), normal: attribute('normal'), weight })
      const gpu = capture(0), normals = capture(1), worst = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0)
      const a = mask(new T.Mesh(geometry, flat)), body = mannequin({ build: gain }).root.getObjectByName('Body')
      body.material = new T.MeshBasicMaterial()
      const b = mask(body)
      let pixels = 0, covered = 0
      for (let i = 0; i < a.length; i += 4) { if (a[i] !== b[i]) pixels++; if (b[i]) covered++ }
      return { name, gain, position: worst(gpu, cpu.position), normal: worst(normals, cpu.normal), pixels, covered,
        widths: places.map(([label, y, axis, part]) => [label, extent(cpu.position, y, axis, part), extent(gpu, y, axis, part)]) }
    })
  })
  let failed = errors.length > 0
  for (const { name, gain, position, normal, pixels, covered, widths } of rows) {
    console.log(`${name} (gain ${gain}): largest vertex difference ${(position*1000).toFixed(5)} mm, normal ${normal.toExponential(1)}, outline ${pixels} of ${covered} pixels`)
    for (const [label, cpu, gpu] of widths) {
      console.log(`  ${label}: CPU ${(cpu*1000).toFixed(3)} mm, GPU ${(gpu*1000).toFixed(3)} mm`)
      if (!(Math.abs(cpu - gpu) <= TOLERANCE)) failed = true
    }
    if (!(position <= TOLERANCE) || !(normal <= 1e-3) || !(covered > 1e5) || pixels > covered*1e-4) failed = true
  }
  const waist = rows.map(row => row.widths[0][2])
  if (!(waist[0] < waist[1] && waist[1] < waist[2])) failed = true
  if (errors.length) console.log(errors)
  console.log(failed ? 'FAILED' : `OK within ${TOLERANCE*1000} mm`)
  if (failed) process.exitCode = 1
} finally { await browser.close() }
