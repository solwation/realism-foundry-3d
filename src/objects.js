import { numerals, walnutFrame, turned, dial, crystal, hand, handShadow } from './clock-detail.js'
import { DataTexture, LinearFilter, MathUtils, Uint8BufferAttribute, Box3, DoubleSide, Group, Mesh, CylinderGeometry, MeshStandardMaterial, BoxGeometry } from 'three'
import { GLASS_SHAPES, glassHandle, rimOf, vesselGeometry } from './glass.ts'
import { handleGeometry } from './handle.ts'
import { handAngles } from './dial.ts'
import { material, steelUV } from './materials.js'
import { rubberMat } from './rubber-mat.js'
import { strainer } from './bar-tools.js'
import { turnedMetal } from './metalwork.js'
import { spoon } from './spoon.js'

export { strainer, scoop, corkscrew, coaster } from './bar-tools.js'
export { spoon } from './spoon.js'
export { bottle } from './bottle.js'

function range(n, low, high) {
  if (!Number.isFinite(n) || n < low || n > high) throw RangeError('Expected ' + low + ' to ' + high)
  return n
}

function part(root, name, geometry, finish, z = 0) {
  const mesh = new Mesh(geometry, finish)
  mesh.name = name
  mesh.position.z = z
  root.add(mesh)
  return mesh
}

// Back flush to the wall at z=0. Read from +Z. Hands rotate about their own origin.
export function clock({ diameter = .32, depth = .04, rim = 'brass', face = 'porcelain',
  hands = 'ink', accent = 'enamel', ticks = 60, numbers = 'arabic', glass = 'domed',
  hour = 10, minute = 10, second = 30, resolution = 0 } = {}) {
  const r = range(diameter, .08, 3) / 2
  range(depth, .005, diameter / 2)
  if (!['arabic','roman','none'].includes(numbers)) throw RangeError('Unknown numeral style')
  if (![12, 60].includes(ticks)) throw RangeError('Expected 12 or 60 ticks')
  if (!['domed', 'none'].includes(glass)) throw RangeError('Expected domed glass or none')
  const root = new Group()
  root.name = 'Wall clock'
  const metal = material(rim, { resolution }), ink = material(hands)
  const wood = rim === 'walnut', opening = r * (wood ? .83 : .91)
  const trim = wood ? material('brass') : metal
  // Where the minute marks end.
  const track = wood ? .81 : .89
  const faceZ = depth * .35, back = depth * .08
  part(root, 'Case', new CylinderGeometry(opening, opening, back, 96).rotateX(Math.PI / 2), metal, back / 2)
  if (wood) part(root, 'Walnut frame', walnutFrame(r, depth), material('walnut', { vertexColors: true }))
  else part(root, 'Bezel', turned([
    [.91, 0], [.97, 0], [.985, .045], [.985, .13], [.974, .15], [.974, .18],
    [.985, .2], [.985, .78], [1, .82], [1, .9], [.994, .95], [.98, .99],
    [.964, 1], [.945, .99], [.93, .95], [.919, .88], [.91, .85], [.91, 0]
  ], r, depth), metal)
  part(root, 'Dial', dial(opening, ticks === 60 && numbers !== 'none'), material(face, { vertexColors: true }), faceZ)
  // Keep the fine strokes distinct from the face on a wide, shallow clock.
  // Limit the relief so the hour hand can sweep over the markings.
  const markingDepth = Math.min(depth * 6, Math.max(depth, diameter * .01))
  if (numbers !== 'none') part(root, 'Numerals', numerals(numbers, opening), ink, faceZ + .004 * markingDepth)
  for (let i=0; i<ticks; i++) {
    const major = i % (ticks/12) === 0, a = i * 2*Math.PI/ticks
    if(major && numbers!=='none' && ticks===12)continue
    const l = r*(major ? (numbers==='none'?.115:.065) : .032)
    const mark = part(root, 'Index-'+i, new BoxGeometry(r*(major ? .038 : .012), l, .01*markingDepth), ink, faceZ + .005 * markingDepth)
    mark.rotation.z = -a
    mark.translateY(track*r - l/2)
  }
  const shade = new MeshStandardMaterial({
    name: 'Dial shadow', color: 0x211c16, transparent: true, opacity: .25,
    vertexColors: true, depthWrite: false
  })
  function pointer(name, width, length, tail, thickness, finish, z) {
    const needle = part(root, name, hand(r, depth, width, length, tail, thickness), finish, depth * z)
    const shadow = part(root, name + 'Shadow', handShadow(r, width, length, tail), shade, faceZ + .0115 * markingDepth)
    // Keep the light fixed as the hands turn. Clamp the offset inside the bezel.
    const offset = Math.min(r * .032, (z - .35) * depth * .65)
    shadow.position.x = offset * .5
    shadow.position.y = -offset
    return angle => { needle.rotation.z = shadow.rotation.z = -angle }
  }
  // As on real clocks the minute hand ends among the minute marks and the hour
  // hand about seven tenths of the way out. Both pass over the numerals.
  const h = pointer('Hour', .065, track * .68, .12, .044, ink, .45)
  const m = pointer('Minute', .041, track * .94, .15, .036, ink, .55)
  const s = second === null ? null : pointer('Second', .009, track * .95, .22, .025, material(accent), .65)
  const top = s ? .67 : .57
  part(root, 'Arbor', turned([
    [.055, .35], [.055, .376], [.049, .39], [.025, .39], [.02, .398], [.02, top]
  ], r, depth, 40), trim)
  part(root, 'Pivot', turned([
    [0, 0], [.042, 0], [.048, .014], [.048, .04], [.043, .055], [.03, .065],
    [.017, .068], [.013, .062], [.011, .072], [0, .074]
  ], r, depth, 40), trim, depth * top)
  if (glass === 'domed') {
    // A single blended surface leaves the hands sharp and reflects the room
    // without a transmission pass in either the host or a reloaded GLB.
    part(root, 'Glass', crystal(opening, depth), new MeshStandardMaterial({
      name: 'Clock glass', color: 0xc6deec, roughness: .045, metalness: .8,
      transparent: true, opacity: .16, depthWrite: false
    }))
  }
  function setTime(hour, minute, second = 0) {
    if (![hour, minute, second].every(Number.isInteger)) throw RangeError("Expected integer clock time")
    const a = handAngles(range(hour, 0, 23) + range(minute, 0, 59)/60, range(second, 0, 59))
    h(a.hour)
    m(a.minute)
    if (s) s(a.second)
  }
  setTime(hour, minute, second ?? 0)
  return { root, setTime }
}

// One texel per lathe row. At the side of a thick base a ray crosses a chord,
// at the underside it crosses the floor. Above the floor it crosses two walls.
// From the top of a foot it goes down to the table.
// Heights in a stemmed shape include the whole stem, so cap by local diameter.
function glassDepth(geometry, profile, scale) {
  const { points } = geometry.parameters, rows = points.length
  const { normal, uv } = geometry.attributes, rim = rimOf(profile), wall = profile.wall ?? 2
  const plates = []
  const paths = points.map(({ x, y }, i) => {
    const radius = x / scale, height = y / scale, up = normal.getY(i), upright = Math.abs(up)
    const across = Math.max(2 * radius, wall), foot = up > 0 && height < profile.floor - .5
    const solid = across + (Math.min(foot ? height : profile.floor, 12) - across) * upright
    plates[i] = foot ? MathUtils.smoothstep(up, .85, .97) : 0
    const base = 1 - MathUtils.smoothstep(height, profile.floor - .5, profile.floor + wall)
    const roll = MathUtils.smoothstep(height, rim, rim + .8)
    return MathUtils.lerp(2 * wall + .4 * radius * roll, solid, base)
  })
  const depth = Math.max(...paths)
  const data = new Uint8Array(4 * rows).fill(255)
  for (let i = 0; i < rows; i++) {
    // Red is 0 on a flat foot, for the shader. glTF reads the thickness from green alone.
    data[4*i] = Math.round(255 * (1 - plates[i]))
    data[4*i + 1] = Math.round(255 * paths[i] / depth)
  }
  // Sample the centre of each texel, including both ends of the profile.
  for (let i = 0; i < uv.count; i++) uv.setY(i, (i % rows + .5) / rows)
  const map = new DataTexture(data, 1, rows)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return { thicknessMap: map, thickness: depth * scale }
}

// A second interface returns the surroundings through the first surface.
// A hollow bowl has a narrower band of internal reflection than a solid rod.
// A flat foot has none: light leaves it in the direction it came, and only its rim is dark.
// Use the environment that lit the front, so the second reflection follows an orbit.
function insideReflection(shader) {
  shader.uniforms.glassWall = { value: this.userData.glassWall }
  shader.fragmentShader = 'uniform float glassWall;\n' + shader.fragmentShader.replace('#include <transmission_fragment>', `#include <transmission_fragment>
    #if defined(USE_TRANSMISSION) && defined(USE_ENVMAP)
      vec3 eye = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
      float incidence = abs(dot(eye, normal));
      float solid = 1., bent = 1.;
      #ifdef USE_THICKNESSMAP
        bent = texture2D(thicknessMap, vThicknessMapUv).r;
        solid = smoothstep(2.2 * glassWall, 3.6 * glassWall, material.thickness);
      #endif
      vec3 back = normalize((2. * incidence + .16) * eye - normal);
      vec3 returned = getIBLRadiance(eye, back, .06);
      float edge = bent * (1. - smoothstep(.18, mix(.46, .88, solid), incidence));
      float band = bent * (1. - smoothstep(.015, .07, abs(incidence - mix(.43, .76, solid))));
      totalDiffuse *= (1. - .96 * edge) * (1. - .72 * band);
      totalDiffuse += returned * (.012 + .06 * edge + .016 * solid);
    #endif`)
}

/** Restore the second reflection on a GLTFLoader scene. The depth map is standard glTF. */
export function shadeGlass(root) {
  root.traverse(({ material }) => {
    if (material?.userData?.glassWall && material.onBeforeCompile !== insideReflection) {
      material.onBeforeCompile = insideReflection
      material.needsUpdate = true
    }
  })
}

export function glass({ shape = 'ipa', height, finish = 'glass', segments = 64 } = {}) {
  if (!Object.hasOwn(GLASS_SHAPES, shape)) throw RangeError('Unknown glass shape')
  if (!Number.isInteger(segments)) throw RangeError('Integer segments required')
  const profile = GLASS_SHAPES[shape]
  const mm = rimOf(profile) + 1
  const k = range(height ?? mm/1000, .04, .5) / mm
  const root = new Group()
  root.name = shape
  const surface = material(finish)
  const geometry = vesselGeometry(profile, range(segments, 12, 256), k)
  if (finish === 'glass') {
    surface.transmission = 1
    surface.roughness = .025
    surface.thickness = Math.min(profile.floor, 12) * k
    surface.clearcoat = .55
    surface.clearcoatRoughness = .04
    const close = segments > 32
    if (close) {
      Object.assign(surface, glassDepth(geometry, profile, k))
      surface.color.set(0xffffff)
      surface.clearcoat = 0
      surface.userData.glassWall = (profile.wall ?? 2) * k
    }
    const { position } = geometry.attributes, { points } = geometry.parameters
    const outerRows = close && profile.panels ? points.findIndex(p => p.y > (mm - 1) * k) : 0
    const tint = new Uint8Array(3 * position.count)
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) / k
      const solid = Math.min(1, (profile.floor + 3 - y) / 5)
      const rim = 1 - Math.abs(y - mm + 1)
      let depth = Math.max(0, solid, rim) * (close ? .34 : 1)
      // A pane is thinner midway across than at the joins of two cuts.
      if (outerRows && i % points.length < outerRows) {
        const { from, to, fade } = profile.panels
        const reach = MathUtils.smoothstep(Math.min(y - from, to - y), 0, fade)
        const radius = Math.hypot(position.getX(i), position.getZ(i)) / k
        const cut = points[i % points.length].x / k - radius
        depth += 1.1 * reach * (1 - MathUtils.smoothstep(cut, .1, .7))
      }
      tint.set([255 - 96 * depth, 255 - 48 * depth, 255 - 58 * depth], i * 3)
    }
    geometry.setAttribute('color', new Uint8BufferAttribute(tint, 3, true))
    surface.vertexColors = true
  }
  part(root, 'Vessel', geometry, surface)
  if (profile.handle) {
    const handle = surface.vertexColors ? surface.clone() : surface
    handle.vertexColors = false
    if (handle.thicknessMap) {
      handle.thicknessMap = null
      handle.thickness = 2 * profile.handle.tube * k
    }
    part(root, 'Handle', handleGeometry(glassHandle(profile, segments)).scale(k, k, k), handle)
  }
  if (surface.userData.glassWall) shadeGlass(root)
  return { root }
}

// Turned from corners of [radius, height, fillet, fewest segments] in millimetres, with each removable piece pivoting at its lower edge.
function barware(name, finish, segments, ratio, pieces) {
  if (!Number.isInteger(segments)) throw RangeError('Integer segments required')
  range(segments,12,256)
  const root=new Group()
  root.name=name
  const metal=material(finish, finish === 'steel' && segments > 24 ? { resolution: 128, polish: 'polished' } : {})
  // glTF volumes must stay single-sided. Opaque shells show their inside.
  if(!metal.transmission)metal.side=DoubleSide
  for(const [label,y,corners] of pieces){
    const mesh=part(root,label,turnedMetal(corners,segments,{scale:ratio/1000}),metal)
    if (metal.map) steelUV(mesh.geometry, 'turned')
    mesh.position.y=y*ratio/1000
  }
  return {root}
}

// A measure line pressed into a wall that runs from one [radius, height] to another.
function line([r, y], [r2, y2], height, deep) {
  const at = h => r + (r2 - r) * (h - y) / (y2 - y), step = Math.sign(y2 - y) * .3
  return [[at(height - step), height - step, 0, 32], [at(height) + deep, height, 0, 32], [at(height + step), height + step, 0, 32]]
}

// Two spun cups, back to back, with rims rolled outward. The bottoms are round and the walls steep: a straight cone leans so far
// that it mirrors the dark floor of a room as one hard band from the waist to the rim.
export function jigger({height=.108, finish='steel', segments=64}={}){
  const small=[[12.1,33.5],[17.2,9]], large=[[18.6,98],[13.4,55]]
  return barware('Double jigger',finish,segments,range(height,.06,.18)/.108,[
    ['Measure',0,[[0,38.6],[9.4,38.6,3],[12.1,33.5,9],...line(...small,20,.35),[17.2,9,14,32],[17.2,0,.9],[19,0,.9],[19,1.8,.9],[18.1,1.8],
      [18.1,9.5,20,32],[12.8,34.4,12],[6.8,44,3],[14,53.6,12],[19.6,99,60,32],[19.6,106.2],[20.5,106.2,.9],[20.5,108,.9],[18.7,108,.9],
      [18.7,98,60,32],...line(...large,86,.35),...line(...large,74,.35),[13.2,54.4,11],[10,50.6,3],[0,50.6]]]
  ])
}

export function shaker({height=.2165, finish='steel', segments=64}={}){
  return barware('Cocktail shaker',finish,segments,range(height,.12,.36)/.2165,[
    ['Tin',0,[[0,1.2],[25.8,1.2,.6,32],[26.8,0,.6],[30,0,2.4],[36.5,60,400,32],[42.9,126.4,0,32],[43.8,126.4,.8],[43.8,128,.8],[42.1,128,.8],[35.6,60,400,32],[28.8,6,4],[0,6]]],
    ['Shoulder',128,[[39.8,-12],[40.6,0],[43.9,0,.6],[44.8,.9,.6],[44.8,3.4,1],[43.8,4.2,0,32],[42.6,12,40],[34,29.5,40],[23.5,41.5,16],[20.5,44.5,3],[20.5,56,.6],[19.1,56,.6],[18.6,50,.8,32],[0,50]]],
    ['Cap',176,[[21.6,1.4,0,32],[21.6,0,.6],[23.1,0,.6],[23.1,2.8,.7,32],[22.3,3.2,.3,32],[21.5,28.5,24],[17.2,37.2,13],[7.5,40.5,24],[0,40.5]]]
  ])
}

// Positions in mat space. The glass, jigger, spoon, strainer and shaker remain separable.
export function toolMat({ layout = 'set', detail = 'high' } = {}) {
  if (!['bare', 'set'].includes(layout)) throw RangeError('Check layout')
  if (!['low', 'high'].includes(detail)) throw RangeError('Check detail')
  const root = rubberMat(detail), top = .008
  if (layout === 'bare') return { root, top }
  const segments = detail === 'low' ? 24 : 64
  const mixing = glass({ shape: 'mixing', segments }).root
  mixing.position.set(-.07, top, 0)
  mixing.rotation.y = -1.2
  const tin = shaker({ segments }).root
  tin.position.set(.07, top, 0)
  root.add(mixing, tin)
  const measure = jigger({ segments }).root
  const floor = GLASS_SHAPES.mixing.floor / 1000
  measure.position.set(.016, floor, 0)
  const stir = spoon({ style: 'bar', segments: detail === 'low' ? 16 : 48 }).root
  stir.rotation.set(-Math.PI / 2, 0, .112, 'ZXY')
  stir.position.set(-.021, floor, .0048)
  stir.translateZ(.145)
  stir.position.y += floor - new Box3().setFromObject(stir, true).min.y
  const sieve = strainer({ detail })
  sieve.root.position.y = (rimOf(GLASS_SHAPES.mixing) + 1) / 1000 - sieve.seat
  mixing.add(measure, stir, sieve.root)
  return { root, top }
}
