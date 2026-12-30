import { numerals, walnutFrame, turned, dial, crystal, hand } from './clock-detail.js'
import { Uint8BufferAttribute, Box3, DoubleSide, Group, Mesh, Vector2, LatheGeometry, CylinderGeometry, MeshStandardMaterial, BoxGeometry } from 'three'
import { GLASS_SHAPES, glassHandle, rimOf, vesselGeometry } from './glass.ts'
import { handleGeometry } from './handle.ts'
import { handAngles } from './dial.ts'
import { material, steelUV } from './materials.js'
import { rubberMat } from './rubber-mat.js'
import { strainer } from './bar-tools.js'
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
  const faceZ = depth * .35, back = depth * .08
  part(root, 'Case', new CylinderGeometry(opening, opening, back, 96).rotateX(Math.PI / 2), metal, back / 2)
  if (wood) part(root, 'Walnut frame', walnutFrame(r, depth), material('walnut', { vertexColors: true }))
  else part(root, 'Bezel', turned([
    [.91, 0], [.97, 0], [.985, .045], [.985, .13], [.974, .15], [.974, .18],
    [.985, .2], [.985, .78], [1, .82], [1, .9], [.994, .95], [.98, .99],
    [.964, 1], [.945, .99], [.93, .95], [.919, .88], [.91, .85], [.91, 0]
  ], r, depth), metal)
  part(root, 'Dial', dial(opening), material(face, { vertexColors: true }), faceZ)
  // Keep the fine strokes distinct from the face on a wide, shallow clock.
  // Limit the relief so the hour hand can sweep over the markings.
  const markingDepth = Math.min(depth * 6, Math.max(depth, diameter * .01))
  if (numbers !== 'none') part(root, 'Numerals', numerals(numbers, r, markingDepth), ink, faceZ + .004 * markingDepth)
  for (let i=0; i<ticks; i++) {
    const major = i % (ticks/12) === 0, a = i * 2*Math.PI/ticks
    if(major && numbers!=='none' && ticks===12)continue
    const l = r*(major ? (numbers==='none'?.115:.065) : .032)
    const mark = part(root, 'Index-'+i, new BoxGeometry(r*(major ? .038 : .012), l, .01*markingDepth), ink, faceZ + .005 * markingDepth)
    mark.rotation.z = -a
    mark.translateY((wood?.81:.89)*r - l/2)
  }
  const h = part(root, 'Hour', hand(r, depth, .065, .54, .1, .044), ink, depth * .45)
  const m = part(root, 'Minute', hand(r, depth, .041, .79, .12, .036), ink, depth * .55)
  const s = second === null ? null : part(root, 'Second',
    hand(r, depth, .014, wood ? .8 : .85, .19, .025), material(accent), depth * .65)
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
    h.rotation.z = -a.hour
    m.rotation.z = -a.minute
    if (s) s.rotation.z = -a.second
  }
  setTime(hour, minute, second ?? 0)
  return { root, setTime }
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
    // One effective optical path for the closed vessel. Curved normals at
    // the foot and rolled edge bend the background more than the flat wall.
    surface.transmission = 1
    surface.roughness = .025
    surface.thickness = Math.min(profile.floor, 12) * k
    surface.clearcoat = .55
    surface.clearcoatRoughness = .04
    // Approximate the longer path through solid glass with a slight
    // iron tint. Keep it in portable, normalized vertex colours.
    const { position } = geometry.attributes
    const tint = new Uint8Array(3 * position.count)
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) / k
      const solid = Math.min(1, (profile.floor + 3 - y) / 5)
      const rim = 1 - Math.abs(y - mm + 1)
      const depth = Math.max(0, solid, rim)
      tint.set([255 - 96 * depth, 255 - 48 * depth, 255 - 58 * depth], i * 3)
    }
    geometry.setAttribute('color', new Uint8BufferAttribute(tint, 3, true))
    surface.vertexColors = true
  }
  part(root, 'Vessel', geometry, surface)
  if (profile.handle) {
    const handle = surface.vertexColors ? surface.clone() : surface
    handle.vertexColors = false
    part(root, 'Handle', handleGeometry(glassHandle(profile, segments)).scale(k, k, k), handle)
  }
  return { root }
}

// Lathed in metres, with each removable piece pivoting at its lower edge.
function barware(name, finish, segments, ratio, pieces) {
  if (!Number.isInteger(segments)) throw RangeError('Integer segments required')
  const root=new Group()
  root.name=name
  const metal=material(finish, finish === 'steel' && segments > 24 ? { resolution: 128, polish: 'polished' } : {})
  // glTF volumes must stay single-sided. Opaque shells show their inside.
  if(!metal.transmission)metal.side=DoubleSide
  for(const [label,y,profile] of pieces){
    const points=profile.map(([x,h])=>new Vector2(x*ratio,h*ratio))
    const mesh=part(root,label,new LatheGeometry(points,range(segments,12,256)),metal)
    if (metal.map) steelUV(mesh.geometry, 'turned')
    mesh.position.y=y*ratio
  }
  return {root}
}

export function jigger({height=.108, finish='steel', segments=64}={}){
  const waist=.044, rim=.0205, base=.108
  return barware('Double jigger',finish,segments,range(height,.06,.18)/base,[
    ['Measure',0,[[.0172, .003], [.0186, 0], [.019, .002], [.0186, .01], [.008, waist - .004], [.0065, waist], [.0085, waist + .005],
    [.0195, base - .014], [rim, base - .002], [rim, base], [rim - .0012, base], [.018, base - .016], [.0072, waist + .009], [0, waist + .007]]]
  ])
}

export function shaker({height=.2165, finish='steel', segments=64}={}){
  const tin=.128, radius=.043, lip=.184, neck=.0205, cap=.176
  return barware('Cocktail shaker',finish,segments,range(height,.12,.36)/.2165,[
    ['Tin',0,[[0, .001], [.0285, 0], [.03, .002], [.0365, .06], [radius, tin - .004], [radius + .0008, tin], [radius - .0016, tin - .001], [.034, .06], [.028, .006], [0, .005]]],
    ['Shoulder',tin,[[radius - .003, -.012], [radius - .002, 0], [radius + .0018, .001], [radius + .0012, .006], [.036, .026], [.026, .04], [neck, lip - tin - .012], [neck, lip - tin], [neck - .0015, lip - tin], [neck - .002, lip - tin - .006], [0, lip - tin - .006]]],
    ['Cap',cap,[[neck + .0022, 0], [neck + .0026, .002], [neck + .0012, .026], [.015, .036], [.006, .04], [0, .0405]]]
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
