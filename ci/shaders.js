// node ci/shaders.js [case]
// Renders shader modules in a headless browser and compares them with their CPU versions.
// The voice player is run here too, in the browser's own Web Audio.
// To cover another module, add a function to cases. It runs inside the page, gets the
// tools below and returns [what, measured, limit] rows. A row above its limit fails.
// Say what a case waits for with console.debug(), so that a stop can name it.
import assert from 'node:assert/strict'
import { exampleBody } from './example-body.js'
import { listen, preview } from './preview.js'

const cases = { timber, body, palm, drink, fine, fireworks, tights, rain, glass, cycle, voice, leaves, meadow, trodden }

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

// Body shaping runs in the vertex shader. Each vertex is drawn as one pixel that holds
// its position or normal, through an existing hook, and the outlines are measured too.
async function body({ T, gpu, drawn }) {
  const { attachShape, bodyShape, shapeBody } = await import('/src/body-shape.js')
  const { geometry, shape } = exampleBody(T, bodyShape), { position, normal, shapeWeight } = geometry.attributes, { count } = position
  const columns = 400, lines = 240, read = { value: 0 }, material = new T.MeshNormalMaterial(), rows = []
  if (count > columns * lines) throw Error('More vertices than pixels')
  material.onBeforeCompile = shader => {
    shader.uniforms.readNormal = read
    shader.vertexShader = 'varying vec3 vRead;\nuniform float readNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vRead = readNormal > .5 ? objectNormal : transformed;
      gl_PointSize = 1.;
      gl_Position = vec4((vec2(gl_VertexID % ${columns}, gl_VertexID / ${columns}) + .5) / vec2(${columns}, ${lines}) * 2. - 1., 0., 1.);`)
    shader.fragmentShader = 'varying vec3 vRead;\n' + shader.fragmentShader.replace(/}\s*$/, 'gl_FragColor = vec4(vRead, 1.);}')
  }
  const control = attachShape(material, shape), points = new T.Points(geometry, material)
  points.frustumCulled = false
  // Width or depth of the trunk near one height, from vertices that belong to it.
  const extent = (data, stride, axis, y) => {
    let low = Infinity, high = -Infinity
    for (let i = 0; i < count; i++) if (Math.abs(position.getY(i) - y) < .008 && shapeWeight.getX(i) > .5) {
      low = Math.min(low, data[i * stride + axis])
      high = Math.max(high, data[i * stride + axis])
    }
    return high - low
  }
  const widths = []
  for (const [name, gain] of [['narrow', -.6], ['neutral', 0], ['wide', 1.2]]) {
    control.setGain(gain)
    const cpu = shapeBody(shape, gain, { position: position.array, normal: normal.array, weight: shapeWeight.array })
    for (const [part, flag] of [['position', 0], ['normal', 1]]) {
      read.value = flag
      const data = gpu([points])
      if (!drawn(data)) throw Error('Nothing drawn')
      let most = 0
      for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(data[i * 4 + k] - cpu[part][i * 3 + k]))
      // Five hundredths of a millimetre at full size.
      rows.push([`${name} ${part}`, most, 5e-5])
      if (flag) continue
      for (const [what, axis, y] of [['waist width', 0, 1.085], ['waist depth', 2, 1.085], ['hip width', 0, .93]]) {
        const measured = extent(data, 4, axis, y), expected = extent(cpu.position, 3, axis, y)
        if (!(measured > .1)) throw Error('No ' + what)
        if (what === 'waist width') widths.push(measured)
        rows.push([`${name} ${what} ${(measured * 1000).toFixed(1)} mm`, Math.abs(measured - expected), 5e-5])
      }
    }
  }
  if (!(widths[0] < widths[1] * .9 && widths[2] > widths[1] * 1.2)) throw Error('The gain does not change the waist: ' + widths)
  return rows
}

// Each vertex of a palm drawn as one pixel that holds its position, against the CPU version.
// The brightest ring of a burst in the sky lies where the shared motion puts its sparks.
async function fireworks({ T, gpu, drawn }) {
  const { fireworkGlsl, fireworkUniforms, setBurst } = await import('/src/firework-sky.js')
  const { sparkOut, sparkFall } = await import('/src/fireworks.js'), rows = [], pixel = .004
  for (const detail of ['high', 'low']) for (const age of [.4, .9]) {
    const uniforms = fireworkUniforms(2)
    // A flat ring as wide as high: every spark at the same distance.
    setBurst(uniforms, 0, { kind: 'ring', x: 0, y: 0, radius: .4, tilt: 1, tint: [1, .5, .25], seed: 5 }, age)
    uniforms.fwLive.value = 1
    const material = new T.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vAt; ${fireworkGlsl({ slots: 2, detail, shells: detail === 'low' ? 2 : 4 })}
        void main() { vec3 sky = vec3(0.); for (int i = 0; i < 2; i++) { if (i >= fwLive) break; sky += firework(vAt, ${pixel}, i); } gl_FragColor = vec4(sky, 1.); }` })
    const data = gpu([new T.Mesh(new T.PlaneGeometry(1.5, .95), material)], pixel)
    if (!drawn(data)) throw Error('Nothing drawn')
    let sum = 0, all = 0
    for (let j = 0; j < 240; j++) for (let i = 0; i < 400; i++) {
      const light = data[4 * (j * 400 + i)]
      if (light < 1) continue
      const x = (i + .5 - 200) * pixel, y = (j + .5 - 120) * pixel + sparkFall('ring', age)
      sum += light * Math.hypot(x, y)
      all += light
    }
    if (!all) throw Error('No sparks')
    rows.push([`ring of sparks ${detail} at ${age} s (m)`, Math.abs(sum / all - .4 * sparkOut(age)), .012])
  }
  return rows
}

async function palm({ T, gpu, drawn }) {
  const { palm, swayAt, swaying } = await import('/src/palm.js')
  const made = palm({ detail: 'light' }), geometry = made.root.getObjectByName('Plant').geometry, { position, sway } = geometry.attributes
  const columns = 400, lines = 240, material = new T.MeshBasicMaterial(), rows = []
  if (position.count > columns * lines) throw Error('More vertices than pixels')
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vRead;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vRead = transformed;
      gl_PointSize = 1.;
      gl_Position = vec4((vec2(gl_VertexID % ${columns}, gl_VertexID / ${columns}) + .5) / vec2(${columns}, ${lines}) * 2. - 1., 0., 1.);`)
    shader.fragmentShader = 'varying vec3 vRead;\n' + shader.fragmentShader.replace(/}\s*$/, 'gl_FragColor = vec4(vRead, 1.);}')
  }
  const points = new T.Points(geometry, swaying(material, made.wind))
  points.frustumCulled = false
  let widest = 0
  for (const [time, strength] of [[0, 0], [0, 1], [7.3, 1], [61, 4]]) {
    made.sway(time, strength)
    const data = gpu([points])
    if (!drawn(data)) throw Error('Nothing drawn')
    let most = 0
    for (let i = 0; i < position.count; i++) swayAt(sway.getX(i), sway.getY(i), time, strength).forEach((d, k) => {
      widest = Math.max(widest, Math.abs(d))
      most = Math.max(most, Math.abs(data[i * 4 + k] - position.array[i * 3 + k] - d))
    })
    // Five hundredths of a millimetre.
    rows.push([`sway at ${time} s, strength ${strength}`, most, 5e-5])
  }
  if (!(widest > .02)) throw Error('The leaves do not move')
  return rows
}

// Fine wear on a lit material, seen so closely that nothing fades.
async function fine({ T, gpu, against, difference, drawn }) {
  const { fineAt, fineDetail, fineKinds } = await import('/src/fine-detail.js')
  const rows = [], pixel = .0004, slab = () => new T.Mesh(new T.BoxGeometry(.15, .09, .04))
  for (const kind of Object.keys(fineKinds)) for (const [axis, side] of [['level', 0], ['upright', 0], ['level', 1]]) {
    // An existing hook that shows the change in roughness and the relief in millimetres.
    const material = new T.MeshStandardMaterial(), mesh = side ? new T.Mesh(new T.BoxGeometry(.04, .09, .15)) : slab()
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = vec4(fineRough, fineRelief * 1000., 0., 1.);')
    }
    mesh.material = fineDetail(fineDetail(material, kind, axis), kind, axis)
    if (side) mesh.rotation.y = -Math.PI / 2
    rows.push([`${kind}, ${axis}, ${side ? 'side' : 'front'}`, against(gpu([mesh], pixel), pixel, (x, y) => {
      if (Math.abs(x) > .074 || Math.abs(y) > .044) return null
      const { roughness, relief } = side ? fineAt([.02, y, -x], [1, 0, 0], kind, axis) : fineAt([x, y, .02], [0, 0, 1], kind, axis)
      return [roughness, relief * 1000]
    }), 2e-4])
  }
  const lit = change => {
    const mesh = slab(), sun = new T.DirectionalLight(0xffffff, 3)
    mesh.material = change(new T.MeshStandardMaterial({ color: 0x704126, roughness: .4 }))
    mesh.rotation.y = .4
    sun.position.set(-1, .3, 2)
    return gpu([mesh, sun], pixel)
  }
  const plain = lit(m => m), worn = lit(m => fineDetail(m, 'wood'))
  if (!drawn(plain) || !worn.every(Number.isFinite) || difference(plain, worn) < 1e-3) throw Error('The detail does not change the light')
  return rows
}

// Every case together takes about 20 seconds in CI.
const patience = 60
const names = process.argv[2] ? [process.argv[2]] : Object.keys(cases)
if (!names.every(name => Object.hasOwn(cases, name))) throw Error('Choose ' + Object.keys(cases).join(', '))
await preview(names, async (browser, base, name) => {
  const page = await browser.newPage(), problems = []
  let last = 'the page'
  page.on('console', m => { if (m.type() === 'debug') last = m.text() })
  listen(page, text => problems.push(name + ': ' + text))
  // The page supplies the import map. The studio itself is not needed.
  await page.route(url => url.pathname.endsWith('/studio.js'), route => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto(base)
  let clock
  const late = new Promise((_, reject) => { clock = setTimeout(() => reject(Error(`${name} gave no answer in ${patience} seconds. It waited for ${last}.`)), patience * 1000) })
  const rows = await Promise.race([page.evaluate(`{ ${exampleBody}; (${tools})().then(${cases[name]}) }`), late]).finally(() => clearTimeout(clock))
  assert.ok(rows.length)
  for (const [what, measured, limit] of rows) {
    console.log(`${name}: ${what}: ${measured.toExponential(1)} (limit ${limit})`)
    if (!(measured <= limit)) problems.push(`${name}: ${what} differs by ${measured}`)
  }
  assert.deepEqual(problems, [])
})

// A drink's points and the rays through it, against the same math on the CPU.
async function drink({ T, gpu, drawn, difference }) {
  const { drink } = await import('/src/drink.js'), { place, wallAt, wallTable } = await import('/src/drink-look.js'), { GLASS_SHAPES, innerRadius, rimOf } = await import('/src/glass.js')
  const columns = 400, lines = 240, rows = []
  // A nitro surge half gone: clear at the foot and pale under the head. A rush only adds bubbles,
  // which show in a pale beer and hardly in a stout.
  for (const detail of ['full', 'light']) {
    const { root, level, live } = drink({ colour: '#1a0a05', fizz: .1 }), update = live({ detail }), box = new T.Group(), lamp = new T.AmbientLight(0xffffff, 3)
    box.position.y = -level / 2
    box.add(root)
    const seen = state => { update(1, { tilt: [0, 0], ...state }); return gpu([box, lamp], .0006) }
    const line = (data, y) => { let sum = 0; const j = Math.round((y - level / 2) / .0006 + lines / 2); for (let i = 160; i < 240; i++) for (let k = 0; k < 3; k++) sum += data[4 * (j * columns + i) + k]; return sum / 240 }
    const still = seen({}), half = seen({ surge: .5 }), faint = difference(still, seen({ rush: 1 }))
    if (!drawn(still)) throw Error('Nothing drawn')
    rows.push([`no surge ${detail}`, difference(still, seen({ surge: 0, rush: 0 })), 1e-6])
    rows.push([`foot of a surge ${detail}`, Math.abs(line(half, level * .12) - line(still, level * .12)), .02])
    rows.push([`top of a surge ${detail}, paler by`, .1 / Math.max(1e-6, line(half, level * .85) - line(still, level * .85)), 1])
    const pale = drink({ colour: '#e0a11b', fizz: .1 }), turn = pale.live({ detail })
    box.remove(root)
    box.add(pale.root)
    const bare = (turn(1, { tilt: [0, 0] }), gpu([box, lamp], .0006)), full = (turn(1, { tilt: [0, 0], rush: 1 }), gpu([box, lamp], .0006)), clear = difference(bare, full)
    rows.push([`bubbles of a rush ${detail}`, .005 / Math.max(1e-6, clear), 1])
    rows.push([`bubbles in a stout ${detail}, share of those in a pale beer`, faint / Math.max(1e-6, clear), .2])
    // With only ambient light the short side path is paler. A lamp
    // directly behind the glass must still brighten its centre.
    for (const [glass, colour] of [['beerMug', '#e4a826'], ['tumbler', '#a8500a']]) {
      const pour = drink({ glass, colour, vessel: 'hidden', top: 'none', fizz: 0 })
      pour.live({ detail })(0)
      const pixel = .0006, y = (pour.level + pour.inside.floor) * .5
      pour.root.position.y = -y
      const rear = new T.DirectionalLight(0xffffff, 3)
      rear.position.set(0, 0, -1)
      const ambient = gpu([pour.root, lamp], pixel), lit = gpu([pour.root, lamp, rear], pixel)
      const green = (data, x) => data[(lines / 2 * columns + columns / 2 + Math.floor(x / pixel)) * 4 + 1]
      const middle = green(ambient, 0), edge = green(ambient, pour.inside.radius(y) * .92)
      rows.push([`${glass} paler edge ${detail}`, middle / edge, .99])
      rows.push([`${glass} backlight ${detail}`, middle / green(lit, 0), .99])
    }
    // Count only traces on the wall. A dry pour must leave none, then the
    // traces should grow even below the material's usual alpha cutoff.
    const film = root.getObjectByName('Lacing')
    film.position.y = -level / 2
    const trace = lace => {
      update(2, { level: .5, tilt: [0, 0], lace })
      return gpu([film], .0006)
    }
    const original = trace()
    let last = 0
    for (const lace of [0, .25, .5, .75, 1]) {
      const pixels = trace(lace)
      const count = pixels.filter((n, i) => i % 4 === 3 && n > 0).length
      if (lace === 0 ? count !== 0 : count <= last) throw Error(`${detail} lace ${lace}: ${count} pixels after ${last}`)
      last = count
      if (lace === 1) rows.push([`default lacing ${detail}`, difference(original, pixels), 0])
    }
  }
  for (const [glass, tilt, amount] of [['default', [0, 0], 1], ['wine', [.2, -.12], .8], ['tulip', [-.3, .1], .6], ['beerMug', [.1, .25], 1]]) for (const detail of ['full', 'light']) {
    const { root, level, live } = drink({ glass, foam: .01, fizz: 0 }), shape = GLASS_SHAPES[glass], floor = (shape.floor + .2) / 1000, rim = rimOf(shape) / 1000
    const radius = y => Math.max(0, innerRadius(shape, Math.max(shape.floor + .2, Math.min(rimOf(shape), y * 1000))) - .1) / 1000, table = wallTable({ floor, rim, radius }), wall = y => wallAt(table, floor, rim, y)
    const still = new Map(root.children.map(mesh => [mesh.name, mesh.geometry?.attributes.position.array.slice()])), left = .55, now = floor + (level - floor) * amount
    live({ detail })(0, { tilt, level: amount })
    const at = (vertex, fragment, mesh) => {
      const { material } = mesh, hook = material.onBeforeCompile, key = material.customProgramCacheKey()
      material.onBeforeCompile = shader => {
        hook(shader)
        shader.uniforms.drinkSpan = { value: new T.Vector4(floor, rim, left, 0) }
        shader.vertexShader = 'varying vec3 vRead;\n' + shader.vertexShader.replace(/}\s*$/, vertex + '}')
        shader.fragmentShader = 'varying vec3 vRead;\n' + shader.fragmentShader.replace(/}\s*$/, fragment + '}')
      }
      material.customProgramCacheKey = () => key + vertex + fragment
      material.needsUpdate = true
    }
    // Each vertex is one pixel that holds its position.
    for (const name of ['Liquid', 'Foam']) {
      const mesh = root.getObjectByName(name), { drinkPart, position } = mesh.geometry.attributes, from = still.get(name), old = mesh.material
      mesh.material = Object.assign(old.clone(), { onBeforeCompile: old.onBeforeCompile, customProgramCacheKey: old.customProgramCacheKey })
      at(`vRead = transformed; gl_PointSize = 1.; gl_Position = vec4((vec2(gl_VertexID % ${columns}, gl_VertexID / ${columns}) + .5) / vec2(${columns}, ${lines}) * 2. - 1., 0., 1.);`, 'gl_FragColor = vec4(vRead, 1.);', mesh)
      const points = new T.Points(mesh.geometry, mesh.material)
      points.frustumCulled = false
      const data = gpu([points])
      if (!drawn(data)) throw Error('Nothing drawn')
      let most = 0
      for (const i of new Set(mesh.geometry.index.array)) {
        const x = from[3 * i], z = from[3 * i + 2], far = Math.hypot(x, z), way = far > 1e-7 ? [x / far, z / far] : [0, 1]
        place(wall, floor, rim, [drinkPart.getX(i), drinkPart.getY(i), drinkPart.getZ(i)], way, { level: now, tilt, left }).forEach((n, k) => { most = Math.max(most, Math.abs(n - data[4 * i + k])) })
      }
      rows.push([`${glass} ${name.toLowerCase()} ${detail}`, most, 2e-5])
      mesh.material = old
    }
    // How far a ray runs through the drink, and what it meets.
    const mesh = root.getObjectByName('Liquid')
    at('vRead = transformed;', 'if (vDrinkPart.x > .9999) discard; vec3 n_; int leaves_; float run_ = drinkExit(vDrinkAt, normalize(vec3(.1, -.35, -1.)), n_, leaves_); gl_FragColor = vec4(run_, float(leaves_), vDrinkAt.z, 1.);', mesh)
    const pixel = .0004, middle = (floor + now) / 2, group = new T.Group()
    group.position.y = -middle
    group.add(mesh)
    const data = gpu([group], pixel), way = new T.Vector3(.1, -.35, -1).normalize()
    let most = 0, samples = 0
    for (let j = 2; j < lines; j += 4) for (let i = 2; i < columns; i += 4) {
      const k = 4 * (j * columns + i), x = (i + .5 - columns / 2) * pixel, y = (j + .5 - lines / 2) * pixel + middle, z = data[k + 2]
      // Away from the edge, where the drawn wall has corners.
      if (!data[k + 3] || Math.hypot(x, z) < 1e-6 || Math.abs(x) > wall(y) * .8 || z < 0) continue
      let t = 0
      const outside = t => { const X = x + way.x * t, Y = y + way.y * t, Z = z + way.z * t; return Y < floor || Y > now + tilt[0] * X + tilt[1] * Z || Math.hypot(X, Z) > wall(Y) }
      t = .002
      while (!outside(t) && t < 1) t += .0002
      let low = t - .0002, high = t
      for (let n = 0; n < 20; n++) { const m = (low + high) / 2; if (outside(m)) high = m; else low = m }
      if (t <= .002) continue
      samples++
      most = Math.max(most, Math.abs(low - data[k]))
    }
    if (samples < 150) throw Error(`${glass}: only ${samples} rays`)
    // A phone takes the wall to be upright, so its rays may end a little early or late.
    rows.push([`${glass} rays ${detail}, ${samples} of them (m)`, most, detail === 'full' ? .0025 : .02])
  }
  return rows
}

// Both the leg and a plain piece of the same mesh, seen straight on and at an angle.
async function tights({ T, gpu, against }) {
  const { shadeTights } = await import('/src/people.js')
  const rows = [], dye = 0x321163, facing = 0x997755, pixel = .0005
  for (const [marked, z, attribute] of [[1, 1, 'tights'], [1, .2, 'tights'], [0, .2, 'tights'], [1, .2, '_tights'], [1, .2, '__tights']]) {
    const geometry = new T.PlaneGeometry(.14, .08), material = new T.MeshStandardMaterial({ color: facing })
    const panel = new T.Mesh(geometry, material)
    panel.userData.tightsDye = dye
    geometry.setAttribute(attribute, new T.BufferAttribute(new Float32Array(4).fill(marked), 1))
    for (let i = 0; i < 4; i++) geometry.attributes.normal.setXYZ(i, Math.sqrt(1-z*z), 0, z)
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor = diffuseColor;')
    }
    shadeTights(panel)
    const expected = new T.Color(facing).lerp(new T.Color(dye), marked*(1-z)**1.5).toArray()
    rows.push([marked ? attribute + ' facing ' + z : 'unmarked', against(gpu([panel], pixel), pixel,
      (x, y) => Math.abs(x) < .069 && Math.abs(y) < .039 ? expected : null), 1e-5])
  }
  return rows
}

// Rain on a shirt: nothing while dry, and then as dark as the height says. Flakes are white and lie on the shoulders alone.
async function rain({ T, gpu, difference, drawn }) {
  const { human, rainOn } = await import('/src/people.js'), colour = material => {
    const { onBeforeCompile: compile } = material
    material.onBeforeCompile = function (shader, renderer) { compile.call(this, shader, renderer); shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor = vec4(diffuseColor.rgb, 1.);') }
  }
  const person = () => { const { root } = human({ detail: 'low', meshes: 'merged', hair: 'bob', shirt: '#808080' }); root.position.y = -1.45; root.updateMatrixWorld(true); return root }
  const plain = person(), wet = person(), weather = rainOn(wet), pixel = .003
  for (const root of [plain, wet]) root.traverse(mesh => { if (mesh.isMesh) colour(mesh.material) })
  const before = gpu([plain], pixel), dry = gpu([wet], pixel)
  weather.set(1, 0)
  const soaked = gpu([wet], pixel)
  weather.set(0, 1)
  const snowed = gpu([wet], pixel), rows = [['dry is as before', difference(before, dry), 1e-6], ['something is drawn', Number(!drawn(before)), 0]]
  let brighter = 0, darkest = 1, flakes = 0, low = 0
  for (let i = 0; i < before.length; i += 4) if (before[i + 3] && before[i] > .01) {
    brighter = Math.max(brighter, soaked[i] - before[i])
    darkest = Math.min(darkest, soaked[i]/before[i])
    if (snowed[i] > before[i] + .2) { flakes++; if (Math.floor(i/4/400) < 120 - .3/pixel) low++ }
  }
  return [...rows, ['nothing gets lighter in rain', brighter, 1e-6], ['the wettest is .45 as bright', Math.abs(darkest - .45), .03], ['flakes', Number(flakes < 50), 0], ['flakes below the shoulders', low, 0]]
}

// A white card behind the glass and black surroundings isolate the dark edge
// from bright reflections. Compare the same physical material without the return.
// The parts of a bicycle and a scooter that turn in the shader, beside the same geometry turned on the CPU.
async function cycle({ T, gpu, difference, drawn }) {
  const { bicycleFleet, cyclePoint, cycleTurns, turnCycle } = await import('/src/bicycle.js')
  const { escooterFleet } = await import('/src/escooter.js'), rows = [], now = { wheel: -1.1, crank: -2.3, steer: .6 }, fleets = { bicycle: bicycleFleet({ basket: 'basket' }), 'e-scooter': escooterFleet() }
  for (const [vehicle, { layers, pivots }] of Object.entries(fleets)) for (const { name: layer, geometry } of layers) {
    const name = vehicle + ' ' + layer
    const make = (own, instanced) => {
      const material = new T.MeshNormalMaterial({ side: T.DoubleSide })
      if (own) return new T.Mesh(own, material)
      const mesh = instanced ? new T.InstancedMesh(geometry.clone(), material, 1) : new T.Mesh(geometry, material), uniform = turnCycle(material, pivots, { instanced })
      if (instanced) { mesh.setMatrixAt(0, new T.Matrix4()); cycleTurns([mesh]).setXYZ(0, now.wheel, now.crank, now.steer) } else uniform.value.set(now.wheel, now.crank, now.steer, 0)
      return mesh
    }
    const turned = geometry.clone(), { position: p, normal: n, cyclePart: c } = turned.attributes, zero = { ...pivots }
    for (const key of Object.keys(pivots)) zero[key] = key === 'steer' ? { at: [0, 0], axis: pivots.steer.axis } : [0, 0, 0]
    for (let i = 0; i < p.count; i++) {
      const part = [c.getX(i), c.getY(i)]
      p.setXYZ(i, ...cyclePoint([p.getX(i), p.getY(i), p.getZ(i)], part, pivots, now))
      n.setXYZ(i, ...cyclePoint([n.getX(i), n.getY(i), n.getZ(i)], part, zero, now))
    }
    // A little from the side, and low enough to hold both wheels.
    const draw = mesh => { const g = new T.Group(); g.add(mesh); g.rotation.y = .5; g.position.y = -.5; mesh.frustumCulled = false; return gpu([g], .005) }
    const expected = draw(make(turned)), still = draw(new T.Mesh(geometry, new T.MeshNormalMaterial({ side: T.DoubleSide })))
    if (!drawn(expected) || difference(expected, still) < .1) throw Error('The ' + name + ' does not turn')
    // Rounding can move an edge by a pixel, so count the pixels that differ.
    const off = data => data.filter((v, i) => Math.abs(v - expected[i]) > .02).length / expected.filter(v => v).length
    rows.push([name + ' turned by uniform', off(draw(make())), .004], [name + ' turned by instance', off(draw(make(null, true))), .004])
  }
  return rows
}

async function leaves({ T, gpu, against }) {
  const { leafLight } = await import('/src/tree.js'), rows = [], colour = [.3, .5, .2], amount = .55
  for (const [what, z] of [['behind', -1], ['in front', 1]]) {
    const sun = new T.DirectionalLight(0xffffff, 2), make = () => new T.MeshStandardMaterial({ color: new T.Color(...colour), roughness: 1, side: T.DoubleSide })
    sun.position.z = z
    const draw = m => gpu([sun, new T.Mesh(new T.PlaneGeometry(.15, .08), m)]), plain = draw(make()), lit = draw(leafLight(make(), amount))
    const through = z < 0 ? [1.05, 1.1, .6].map((k, i) => colour[i]*k*amount*2/Math.PI) : [0, 0, 0]
    rows.push(['light through a leaf with the sun ' + what, against(lit.map((v, i) => v - plain[i]), .0005, (x, y) => Math.abs(x) < .05 && Math.abs(y) < .03 ? through : null), .002])
  }
  return rows
}
// Snow and grass that somebody has crossed: the running app's shaders against the map that feet read.
async function trodden({ T, gpu, against, drawn }) {
  const { grass, grassField } = await import('/src/grass.js'), { groundTracks, snowField, trail } = await import('/src/tracks.js'), { drift, driftOf } = await import('/src/snow-look.js')
  const camera = new T.PerspectiveCamera(70, 1, .01, 10), outline = [[-.6, -.4], [.6, -.4], [.6, .4], [-.6, .4]], rows = []
  const cross = (log, x = 0, z = 0) => { for (const [by, points] of [['shoe', [[-.1, -1], [0, 0], [.1, 1]]], ['bicycle', [[.3, -1], [.25, 0], [.3, 1]]]]) for (const [, mark] of trail({ by, points: points.map(p => [p[0] + x, p[1] + z]) })) mark(log) }
  const look = y => { camera.position.set(0, y, .5); camera.lookAt(0, y - .7, 0) }
  for (const detail of ['full', 'light']) {
    const ground = groundTracks({ snow: .06, detail }), { log, near } = ground, slope = x => 1 + .1 * x, snow = snowField({ tracks: ground, outline, ground: slope }), flat = new T.Group(), build = snow.material.onBeforeCompile
    look(1.7)
    snow.material.onBeforeCompile = shader => { build(shader); shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor = vec4(snowNow, snowM.w, snowHere.y, 1.);') }
    // Seen straight from above, so that up on the picture is -Z.
    flat.rotation.x = Math.PI / 2
    const view = () => { flat.remove(snow.root); snow.update(camera); flat.add(snow.root); return gpu([new T.AmbientLight(0xffffff, 1), flat], .0025) }
    const inside = (x, y) => Math.abs(x) < .45 && Math.abs(y) < .28, deep = (x, z) => { const [h, , , worn] = near.at(x, z), d = log.deepAt(x, z); return [Math.max(0, d + Math.max(h, -d) + driftOf(d) * drift(x, z) * (1 - worn)), worn] }
    rows.push([detail + ' snow that nobody has crossed: its height', against(view(), .0025, (x, y) => inside(x, y) ? [...deep(x, -y), slope(x) + deep(x, -y)[0]] : null), 1e-3])
    cross(log)
    rows.push([detail + ' snow with tracks: how deep and how packed', against(view(), .0025, (x, y) => inside(x, y) ? deep(x, -y) : null), 5e-3])
    log.change({ melt: .1 })
    if (drawn(view())) throw Error('Snow is drawn where it has melted')
    snow.dispose(); ground.dispose()
  }
  // The square metre that the case below compares.
  camera.position.set(.5, .6, 1.6)
  camera.lookAt(.5, .2, .5)
  for (const type of ['lawn', 'long']) {
    const ground = groundTracks(), edge = .03
    cross(ground.log, .45, .5)
    const field = grassField({ type, flowers: 'none', outline: [[edge, edge], [1 - edge, edge], [1 - edge, 1 - edge], [edge, 1 - edge]], cell: .02, ...ground.grass() })
    const piece = grass({ type, flowers: 'none', size: 2, lay: (x, z) => ground.near.at(x, z).slice(1) }), plain = grass({ type, flowers: 'none', size: 2 })
    ground.update(camera); field.update(camera)
    const scale = type === 'lawn' ? .0008 : .0016, view = object => { const g = new T.Group(); g.add(object); g.rotation.x = .9; g.position.set(-.62, .37, -1); return gpu([new T.AmbientLight(0xffffff, 2), new T.DirectionalLight(0xffffff, 1), g], scale) }
    // The same square of both, as in the case above.
    const square = ({ blades }) => {
      const { index, attributes: { position } } = blades.geometry, kept = []
      let inside = false
      for (let i = 0; i < index.count; i += 6) {
        const [a, b] = [index.getX(i), index.getX(i + 1)]
        if (position.getY(a) === 0) inside = ['X', 'Z'].every(k => { const at = (position['get' + k](a) + position['get' + k](b)) / 2; return at > edge && at < 1 - edge })
        if (inside) for (let k = 0; k < 6; k++) kept.push(index.getX(i + k))
      }
      blades.geometry.setIndex(kept)
      return blades
    }
    const cells = data => { const sum = new Float32Array(50 * 30 * 4); for (let i = 0; i < data.length; i++) { const p = i >> 2; sum[((p / 400 | 0) / 8 | 0) * 200 + (p % 400 / 8 | 0) * 4 + (i & 3)] += data[i] / 64 } return sum }
    const apart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.reduce((s, v) => s + v, 0)
    const expected = cells(view(square(piece))), untouched = apart(expected, cells(view(square(plain))))
    rows.push([`trodden ${type}: the field against the piece`, apart(expected, cells(view(field.root))), .03], [`trodden ${type}: how little the tracks show`, .1 / untouched, 1])
    field.dispose(); ground.dispose()
  }
  return rows
}

async function meadow({ T, gpu, drawn }) {
  const { grass, grassField } = await import('/src/grass.js'), rows = [], edge = .03
  const camera = new T.PerspectiveCamera(70, 1, .01, 10), lights = () => [new T.AmbientLight(0xffffff, 2), new T.DirectionalLight(0xffffff, 1)]
  camera.position.set(.5, .6, 1.6)
  camera.lookAt(.5, .2, .5)
  for (const [type, cut] of [['lawn'], ['meadow'], ['long', .1], ['pasture', .5]]) {
    const field = grassField({ type, flowers: 'none', outline: [[edge, edge], [1 - edge, edge], [1 - edge, 1 - edge], [edge, 1 - edge]], cell: .02 }), piece = grass({ type, flowers: 'none', size: 2 })
    if (cut) for (const { length } of [field, piece]) length.load(length.bytes.map(() => 255 * cut))
    piece.refresh()
    field.update(camera)
    // The same square metre of both: blades of the piece that stand outside it are left out.
    const { index, attributes: { position } } = piece.blades.geometry, kept = []
    let inside = false
    for (let i = 0; i < index.count; i += 6) {
      const [a, b] = [index.getX(i), index.getX(i + 1)]
      if (position.getY(a) === 0) inside = ['X', 'Z'].every(k => { const at = (position['get' + k](a) + position['get' + k](b)) / 2; return at > edge && at < 1 - edge })
      if (inside) for (let k = 0; k < 6; k++) kept.push(index.getX(i + k))
    }
    piece.blades.geometry.setIndex(kept)
    const scale = type === 'lawn' || cut ? .0008 : .0016, view = object => { const g = new T.Group(); g.add(object); g.position.set(-.5, -95 * scale, 0); return gpu([...lights(), g], scale) }
    const expected = view(piece.blades), made = view(field.root)
    if (!drawn(expected) || !drawn(made)) throw Error(type + ' is not drawn')
    // Rounding can move a thin blade by a pixel. So compare what each square of the picture holds.
    const cells = data => { const sum = new Float32Array(50 * 30 * 4); for (let i = 0; i < data.length; i++) { const p = i >> 2; sum[((p / 400 | 0) / 8 | 0) * 200 + (p % 400 / 8 | 0) * 4 + (i & 3)] += data[i] / 64 } return sum }
    const a = cells(expected), b = cells(made)
    rows.push([`${type}${cut ? ' cut to ' + cut : ''}: the field against the piece`, a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.reduce((s, v) => s + v, 0), .04])
    field.dispose()
  }
  return rows
}
async function glass({ T, gpu, against }) {
  const { glass } = await import('/src/objects.js')
  const rows = [], pixel = .0005, { root } = glass({ shape: 'beerMug' })
  const dark = new T.DataTexture(new Uint8Array(64 * 32 * 4), 64, 32)
  dark.mapping = T.EquirectangularReflectionMapping
  dark.needsUpdate = true
  const card = new T.Mesh(new T.PlaneGeometry(.2, .12), new T.MeshBasicMaterial())
  card.position.z = -.02
  for (const [part, z] of [['Handle', 1], ['Handle', .55], ['Vessel', .55]]) {
    const { material } = root.getObjectByName(part), pane = new T.PlaneGeometry(.14, .08)
    material.envMap = dark
    material.vertexColors = false
    for (let i = 0; i < 4; i++) {
      pane.attributes.normal.setXYZ(i, Math.sqrt(1-z*z), 0, z)
      pane.attributes.uv.setY(i, .45)
    }
    const draw = m => gpu([card, new T.Mesh(pane, m)], pixel)
    const raw = draw(material.clone()), reflected = draw(material)
    const t = T.MathUtils.smoothstep(z, .18, part === 'Handle' ? .88 : .46)
    const expected = 1 - .96 * (1 - t)
    if (raw[4 * 40200] < .1) throw Error('Card not visible')
    const ratio = reflected.map((c, i) => c / Math.max(raw[i], .001))
    rows.push([part + ' facing ' + z, against(ratio, pixel,
      (x, y) => Math.abs(x) < .05 && Math.abs(y) < .03 ? [expected] : null), .002])
  }
  return rows
}

async function voice() {
  const { createVoicePlayer } = await import('/src/voice-player.js'), { shapeVoice, voiceRoom } = await import('/src/voice-shape.js')
  const rate = 24000, off = (a, b) => a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i])), 0)
  const loud = (x, from = 0, to = x.length) => { let sum = 0; for (let i = from; i < to; i++) sum += x[i] ** 2; return Math.sqrt(sum / (to - from)) }
  // Half a second of a humming voice and half of silence.
  const hum = Float32Array.from({ length: rate }, (_, i) => i < rate / 2 ? [1, .6, .35, .2].reduce((sum, a, k) => sum + a * .1 * Math.sin(2 * Math.PI * 150 * (k + 1) * i / rate), 0) : 0)
  // The same as a WAV file, for the browser to fetch and decode.
  const wav = new DataView(new ArrayBuffer(44 + hum.length * 2)), word = (at, text) => [...text].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)))
  word(0, 'RIFF'); wav.setUint32(4, 36 + hum.length * 2, true); word(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true)
  wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); word(36, 'data'); wav.setUint32(40, hum.length * 2, true)
  hum.forEach((x, i) => wav.setInt16(44 + i * 2, Math.round(x * 32767), true))
  const url = URL.createObjectURL(new Blob([wav]))
  /** What comes out of two seconds with this turn. */
  const heard = async (options, source) => {
    const context = new OfflineAudioContext(2, rate * 2, rate), player = createVoicePlayer(context), take = context.createBuffer(1, hum.length, rate)
    take.copyToChannel(hum, 0)
    const turn = player.play(source ?? take, options)
    while (turn.state === 'loading') await new Promise(resolve => setTimeout(resolve, 5))
    if (turn.state !== 'playing') throw turn.error ?? Error(turn.state)
    const out = await context.startRendering()
    if (await turn.ended !== 'ended') throw Error('Turn ' + turn.state)
    return [out.getChannelData(0), out.getChannelData(1)]
  }
  // Chrome measures direction with tables that it loads on a thread of their own. An offline
  // context that is the first to need them can wait for ever when the processor is busy (#445).
  // So a running context asks for them first, and keeps them until the end.
  console.debug('the tables for direction')
  const context = new AudioContext({ sampleRate: rate }), tables = new PannerNode(context, { panningModel: 'HRTF', positionX: 1 }), probe = new AnalyserNode(context), tone = new ConstantSourceNode(context), look = new Float32Array(probe.fftSize)
  tone.connect(tables).connect(probe)
  tone.start()
  await context.resume()
  do {
    await new Promise(resolve => setTimeout(resolve, 5))
    probe.getFloatTimeDomainData(look)
  } while (!look.some(x => x))
  tone.stop()
  console.debug('the offline renderings')
  const rows = [], [plain] = await heard({})
  rows.push(['The recording as it is', off(hum, plain), 1e-6])
  rows.push(['The same from a file', off(hum, (await heard({}, url))[0]), 1e-4])
  const settings = { pitch: 3, size: .9, pace: 1.2, warmth: .5, strength: -.5 }, made = shapeVoice(hum, rate, settings)
  rows.push(['Every setting against the numbers', off(made, (await heard(settings))[0]), 1e-6])
  const [left, right] = await heard({ position: { x: 3, y: 0, z: 0 } }), [far] = await heard({ position: { x: 0, y: 0, z: -12 } })
  // A hum bends round the head, so both ears hear it as loud. The left one hears it up to a millisecond later.
  const alike = lag => { let sum = 0; for (let i = 1000; i < 8000; i++) sum += right[i] * left[i + lag]; return sum }
  const lag = Array.from({ length: 81 }, (_, i) => i - 40).reduce((best, l) => alike(l) > alike(best) ? l : best)
  rows.push(['A voice to the right reaches the left ear later, in ms off .7', Math.abs(lag / rate * 1000 - .7), .4])
  rows.push(['A voice 12 m off, of one at hand', loud(far) / loud((await heard({ position: { x: 0, y: 0, z: -1 } }))[0]), .5])
  const [wet] = await heard({ room: .5 }), { sides: [clap], level } = voiceRoom(rate, .5), after = Math.round(rate * .6)
  let echo = 0
  for (let i = 0; i < rate / 2; i++) echo += hum[i] * (clap[after - i] ?? 0) * level
  rows.push(['The room after the last word, against the numbers', Math.abs(wet[after] - echo), 1e-4], ['Silence there without a room', loud(plain, after), 1e-9])
  // On the clock of a context that runs: the mouth, a stop, and nothing left behind.
  console.debug('a voice on the clock')
  const player = createVoicePlayer(context)
  const turn = player.play(url, { rate: 2 }), open = []
  while (turn.state === 'loading') await new Promise(resolve => setTimeout(resolve, 2))
  const from = context.currentTime
  while (turn.state === 'playing') {
    open.push([context.currentTime - from, turn.speech()])
    await new Promise(resolve => setTimeout(resolve, 4))
  }
  const level40 = Math.min(1, 6 * loud(hum, 2400, 2400 + rate / 10)), early = open.filter(([t]) => t > .02 && t < .18), late = open.filter(([t]) => t > .3)
  if (early.length < 5 || late.length < 5) throw Error(`Only ${early.length} and ${late.length} looks at the mouth`)
  rows.push(['The mouth while the voice sounds, at twice the rate', Math.max(...early.map(([, o]) => Math.abs(o - level40))), .05], ['The mouth in the pause', Math.max(...late.map(([, o]) => o)), 0])
  console.debug('a voice that is stopped')
  const long = player.play(url), began = performance.now()
  while (long.state === 'loading') await new Promise(resolve => setTimeout(resolve, 2))
  long.stop()
  if (await long.ended !== 'stopped' || long.speech() || player.size) throw Error('Still speaking')
  rows.push(['Seconds to a stop', (performance.now() - began) / 1000, 1])
  await context.close()
  return rows
}
