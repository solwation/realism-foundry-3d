import * as T from 'three'

// Bake the studio once. Model materials see a bank of cool windows, a warm
// strip behind them and a large overhead diffuser, separated by dark flags.
function reflections(renderer) {
  const room = new T.Scene()
  const shell = new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 ray;
      float panel(vec2 p, vec2 extent, float edge) {
        vec2 d = abs(p) - extent;
        return 1. - smoothstep(-edge, edge, max(d.x, d.y));
      }
      void main() {
        vec3 n = normalize(ray);
        float sky = smoothstep(-.19, .45, n.y);
        vec3 room = mix(vec3(.115, .10, .088), vec3(.38, .41, .46), sky);
        room *= .32 + .68 * smoothstep(.015, .18, abs(n.y + .08));
        if (n.x < 0.) {
          vec2 uv = n.zy / -n.x - vec2(.38, .57);
          float windowLight = panel(uv, vec2(.78, .92), .045);
          float bars = smoothstep(.024, .053, abs(abs(uv.x) - .26)) *
                       smoothstep(.025, .049, abs(uv.y - .27));
          room += vec3(5.2, 5.85, 6.7) * windowLight * bars * (.88 + .25 * uv.y);
        }
        if (n.x > 0.) {
          vec2 uv = n.zy / n.x;
          room += vec3(6., 5.2, 4.4) * panel(uv - vec2(-.76, .35), vec2(.17, 1.1), .07);
          room += vec3(1.1) * panel(uv - vec2(.45, .35), vec2(.23, .79), .12);
        }
        if (n.y > 0.) room += vec3(2.7, 2.6, 2.5) * panel(n.xz / n.y, vec2(.83, .51), .23);
        if (n.z > 0.) room *= 1. - .82 * panel(n.xy / n.z, vec2(.18, .72), .065);
        gl_FragColor = vec4(room, 1.);
      }`
  }))
  room.add(shell)
  const generator = new T.PMREMGenerator(renderer)
  const texture = generator.fromScene(room).texture
  generator.dispose()
  shell.geometry.dispose()
  shell.material.dispose()
  return texture
}

// The transmission pass samples the rendered scene. Give it a sweep behind
// the glass, with an off-centre light and horizontal detail to bend at the rim.
function sweep() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')
  const wall = ctx.createLinearGradient(0, 0, 0, 512)
  for (const [at, colour] of [[0,'#1c303c'],[.36,'#455c68'],[.42,'#798f96'],[.47,'#5d747d'],[.85,'#37474b'],[1,'#243338']]) {
    wall.addColorStop(at, colour)
  }
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, 512, 512)
  const light = ctx.createRadialGradient(120, 146, 8, 120, 146, 239)
  light.addColorStop(0, 'rgba(255,244,210,.48)')
  light.addColorStop(1, 'rgba(255,244,210,0)')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 512, 512)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  return map
}

// An upward orthographic depth pass finds the nearest surface above each
// point on the floor, including the individual feet of an open stool.
// Keep the map across orbits and reuse the same target for every new model.
function contact(renderer, scene) {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .001, 1)
  camera.up.set(0, 0, 1)
  const target = new T.WebGLRenderTarget(128, 128, {
    generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter
  })
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide })
  const floor = new T.Mesh(new T.PlaneGeometry(), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { mask: { value: target.texture }, lift: { value: 0 } },
    vertexShader: `
      varying vec2 at;
      void main() {
        at = vec2(uv.x, 1. - uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D mask;
      uniform float lift;
      varying vec2 at;
      float shade(float level) {
        vec2 delta = vec2(.5, .5) * exp2(level) / 128.;
        return .25 * (textureLod(mask, at + delta, level).r + textureLod(mask, at - delta, level).r
          + textureLod(mask, at + vec2(delta.x, -delta.y), level).r
          + textureLod(mask, at - vec2(delta.x, -delta.y), level).r);
      }
      void main() {
        float shadow = mix(.32, 0., lift) * shade(1.2) + .18 * shade(3.3);
        gl_FragColor = vec4(.13, .11, .09, shadow);
      }`
  }))
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)
  function place(box, hanging, hidden) {
    floor.visible = false
    if (hidden) return
    const size = box.getSize(new T.Vector3())
    const span = 1.55 * Math.max(size.x, size.z, size.y * .38)
    if (!span) return
    box.getCenter(floor.position)
    floor.position.y = box.min.y - span * (hanging ? .085 : .0005)
    floor.scale.setScalar(span)
    floor.material.uniforms.lift.value = hanging ? 1 : 0
    camera.position.copy(floor.position)
    camera.lookAt(floor.position.x, floor.position.y + 1, floor.position.z)
    camera.zoom = 2 / span
    camera.near = .0001 * span
    camera.far = (hanging ? .38 : .11) * span
    camera.updateProjectionMatrix()
    floor.visible = true
    update()
  }
  function update() {
    if (!floor.visible) return
    floor.visible = false
    const background = scene.background
    scene.background = null
    scene.overrideMaterial = depth
    renderer.setRenderTarget(target)
    try {
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(null)
      scene.overrideMaterial = null
      scene.background = background
      floor.visible = true
    }
  }
  return { place, update }
}

export function studioLight(renderer, scene) {
  scene.environment = reflections(renderer)
  // Refract the soft sweep at CSS resolution. Keep full device resolution
  // for silhouettes, surface detail and reflections.
  renderer.transmissionResolutionScale = 1 / Math.max(1, renderer.getPixelRatio())
  const key = new T.DirectionalLight(0xfff5e1, 1.7)
  key.position.set(-1, 2, 3)
  scene.add(key)
  const backdrop = sweep()
  const shadow = contact(renderer, scene)
  function mount(root, bounds, kind, params) {
    const night = kind === 'newYear' && ['letters','fireworks'].includes(params.piece)
    const hanging = kind === 'lamp' && (params.style ?? 'pendant') === 'pendant' ||
      params.hanging === 'yes' && ['umbrella', 'coat', 'scarf'].includes(params.item) ||
      ['lights', 'garland', 'bunting', 'flags', 'hangingEgg', 'hops'].includes(params.piece)
    let clear = night || kind === 'winter' && params.piece === 'lights'
    root.traverse(m => {
      if (m.material?.transmission || ['Shelf glass','Thin glass'].includes(m.material?.name)) clear = true
    })
    renderer.toneMappingExposure = { human: .62, child: .62, dog: .75, cat: .75, duck: .75, butterfly: .72, bird: .8, blaster: .8, blasterGear: .8, tree: .6, shrub: .6, climber: .7, grass: .7, weeds: .6, fallenLeaves: .6, waterPlants: .7 }[kind] ?? 1
    // White snow shows what has pressed it when the sun is low and the sky is dim.
    const snow = kind === 'tracks' && params.surface === 'snow'
    key.position.set(...snow ? [-2.4, 1, .5] : [-1, 2, 3])
    key.intensity = snow ? 2.6 : 1.7
    scene.environmentIntensity = snow ? .42 : 1
    if (kind === 'tracks') renderer.toneMappingExposure = snow ? .74 : .7
    scene.background = night ? new T.Color(0x0c1020) : clear ? backdrop : null
    shadow.place(bounds, hanging, night || kind === 'cofferedCeiling')
    return clear
  }
  return { mount, update: shadow.update }
}
