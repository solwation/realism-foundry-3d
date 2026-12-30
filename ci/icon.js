// node ci/icon.js
// Renders icon.png and .github/social-preview.png from the shared human: one half finished, one half as its own mesh.
// Run it again when the human looks better. Issueflow shows icons of at most 64 KB.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { listen, preview, root } from './preview.js'

const person = { height: 1.75, figure: .2, age: 35, skin: 'bronze', hair: 'none', shirt: 'white', smile: .25 }

/** Runs in the page. Returns the square icon as PNG data URLs, one for each size. */
async function draw(person, sizes) {
  const T = await import('three'), { human } = await import('/src/people.js')
  const turn = .16, across = new T.Vector3(Math.cos(turn), 0, -Math.sin(turn))
  const finished = [new T.Plane(across.clone().negate(), 0)], mesh = [new T.Plane(across, 0)]
  const { root } = human(person), scene = new T.Scene(), parts = []
  root.rotation.y = turn
  root.traverse(part => part.isMesh && parts.push(part))
  scene.add(root)
  for (const part of parts) {
    part.castShadow = part.receiveShadow = true
    part.material.clippingPlanes = finished
    part.material.side = T.DoubleSide
    if (part.name === 'Skin') part.material.roughness = .5
    // Hides the far side of the mesh.
    root.add(new T.Mesh(part.geometry, new T.MeshBasicMaterial({ color: 0x1d332b, clippingPlanes: mesh, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })))
    if (['Eyes', 'Lashes', 'Mouth', 'Bristles'].includes(part.name)) continue
    root.add(new T.LineSegments(new T.WireframeGeometry(part.geometry), new T.LineBasicMaterial({ color: 0xf5efe0, clippingPlanes: mesh })))
  }

  // Lines are one pixel wide, so this size decides how strong the mesh looks.
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(512, 512)
  renderer.localClippingEnabled = renderer.shadowMap.enabled = true
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = .95
  const room = new T.Scene()
  room.background = new T.Color(0x18231f)
  for (const [colour, strength, place, size] of [[0xffe2c0, 9, [-4, 2.5, 3], [3, 4]], [0xbfe0ff, 2.2, [5, 1, 1], [2, 5]], [0xffffff, 1.5, [0, 5, 0], [5, 5]], [0xff9a50, 5, [-3, 1, -4], [2, 5]]]) {
    const panel = new T.Mesh(new T.PlaneGeometry(...size), new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(strength), side: T.DoubleSide }))
    panel.position.set(...place)
    panel.lookAt(0, 0, 0)
    room.add(panel)
  }
  scene.environment = new T.PMREMGenerator(renderer).fromScene(room, .02).texture
  scene.environmentIntensity = .55
  const key = new T.DirectionalLight(0xffe6cc, 3.1), rim = new T.DirectionalLight(0xffa766, 2.2)
  key.position.set(-1.1, 2.35, 1.3)
  rim.position.set(-1.6, 1.9, -1.3)
  key.target.position.set(0, 1.6, 0)
  rim.target = key.target
  key.castShadow = true
  key.shadow.mapSize.set(4096, 4096)
  Object.assign(key.shadow.camera, { left: -.35, right: .35, top: .35, bottom: -.35, near: .2, far: 4 })
  key.shadow.normalBias = .0015
  key.shadow.radius = 6
  scene.add(key, key.target, rim)
  const camera = new T.PerspectiveCamera(12, 1, .05, 10)
  camera.position.set(.01, 1.612, 1.5)
  camera.lookAt(.01, 1.612, 0)
  renderer.render(scene, camera)

  const canvas = size => Object.assign(document.createElement('canvas'), { width: size, height: size })
  const tile = canvas(1024), context = tile.getContext('2d'), ground = context.createLinearGradient(0, 0, 0, 1024)
  ground.addColorStop(0, '#35594c')
  ground.addColorStop(1, '#14241e')
  context.beginPath()
  context.roundRect(0, 0, 1024, 1024, 224)
  context.clip()
  context.fillStyle = ground
  context.fillRect(0, 0, 1024, 1024)
  context.imageSmoothingQuality = 'high'
  context.drawImage(renderer.domElement, 0, 0, 1024, 1024)
  return sizes.map(size => {
    const small = canvas(size), to = small.getContext('2d')
    to.imageSmoothingQuality = 'high'
    to.drawImage(tile, 0, 0, size, size)
    return small.toDataURL()
  })
}

await preview(['icon'], async (browser, base) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 } }), problems = []
  listen(page, text => problems.push(text))
  await page.route('**/icon', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"./three/three.module.js","three/addons/":"./addons/"}}</script>' }))
  await page.goto(base + '/icon')
  const [icon, large] = await page.evaluate(`(${draw})(${JSON.stringify(person)}, [224, 512])`)
  const bytes = Buffer.from(icon.split(',')[1], 'base64')
  assert.ok(bytes.length <= 64*1024, 'icon.png is too big for Issueflow: ' + bytes.length)
  await page.setContent(`<body style="margin:0;width:1280px;height:640px;box-sizing:border-box;padding:0 100px;display:flex;align-items:center;gap:76px;background:radial-gradient(ellipse at 28% 40%,#fbf9f1,#dbdad1);color:#242b28;font-family:Inter,'Liberation Sans',sans-serif">
    <img src="${large}" width="420" height="420"><div><div style="font-size:76px;font-weight:700;letter-spacing:-3px;line-height:1.05">Realism<br>Foundry 3D</div>
    <div style="font-size:31px;line-height:1.4;margin-top:26px;color:#894320">Realistic humans, objects<br>and materials for 3D scenes</div></div>`)
  await page.screenshot({ path: join(root, '.github/social-preview.png') })
  assert.deepEqual(problems, [])
  writeFileSync(join(root, 'icon.png'), bytes)
  console.log('icon.png', bytes.length, 'bytes')
})
