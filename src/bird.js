import { Bone, Box3, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, Skeleton, SkinnedMesh, SRGBColorSpace } from 'three'
import { birdColours, birdPaintSteps, differ, plumages, plumagesOf } from './bird-plumage.js'
import { birdShape, builds, details, jointNames, parentOf } from './bird-shape.js'
import { drain, never } from './steps.js'

export { birdColours, birdPaintSteps, birdShape, builds as birds, differ, plumagesOf }
/** What the joints do in each pose. Angles in radians, step is the swing of the legs and fan the width of the tail. */
export const poses = {
  perch: { sit: 1, fan: .62 },
  hop: { sit: 1, fan: .55, lean: -.12, step: -.5 },
  walk: { sit: 1, fan: .5, lean: .12, step: .42 },
  flap: { roll: .78, wrist: -.45 },
  glide: { roll: .09, wrist: -.08 },
  land: { roll: .48, wrist: .36, lean: -.5, fan: 1.5, legs: 1 }
}
const shapes = new Map(), coats = new Map(), known = (name, value, list) => { if (!list.includes(value)) throw RangeError(`Unknown ${name}: ${value}`) }

function geometryOf(species, detail) {
  const key = species + ' ' + detail
  if (!shapes.has(key)) {
    const s = birdShape({ species, detail }), g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(s.position.map(v => v/100), 3)); g.setAttribute('normal', new BufferAttribute(s.normal, 3)); g.setAttribute('uv', new BufferAttribute(s.uv, 2))
    if (s.tangent.length) g.setAttribute('tangent', new BufferAttribute(s.tangent, 4))
    g.setAttribute('skinIndex', new BufferAttribute(s.joints, 4)); g.setAttribute('skinWeight', new BufferAttribute(s.weights, 4)); g.setIndex(new BufferAttribute(s.index, 1))
    shapes.set(key, { geometry: g, rest: s.rest })
  }
  return shapes.get(key)
}
function picture(data, size, name, srgb) {
  const t = new DataTexture(data, size, size)
  t.name = name; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4
  if (srgb) t.colorSpace = SRGBColorSpace
  t.needsUpdate = true
  return t
}
/** Birds of a feather share their pictures. */
function* painted(species, plumage, size, spent) {
  const key = species + ' ' + plumage
  if (!coats.has(key)) {
    const p = yield* birdPaintSteps({ species, plumage, size }, spent), shine = picture(p.shine, size, species + ' shine'), m = new MeshStandardMaterial({ map: picture(p.colour, size, species + ' plumage', true), normalMap: picture(p.relief, size, species + ' feathers'), roughnessMap: shine, metalnessMap: shine, roughness: 1, metalness: 1 })
    m.name = 'Plumage'; coats.set(key, m)
  }
  return coats.get(key)
}

export function bird(options) { return drain(birdSteps(options)) }
/** The same bird in steps, see steps.js. */
export function* birdSteps({ species = 'gull', plumage = 'usual', pose = 'glide', detail = 'full', colours = 'pictures' } = {}, spent = never) {
  known('species', species, Object.keys(builds)); known('plumage', plumage, plumages); known('pose', pose, Object.keys(poses)); known('detail', detail, Object.keys(details)); known('colours', colours, ['pictures', 'vertices'])
  // The light bird has too few corners for pictures to matter.
  if (detail === 'light') colours = 'vertices'
  const dress = plumagesOf(species).includes(plumage) ? plumage : 'usual', b = builds[species], { geometry, rest } = geometryOf(species, detail)
  let shape = geometry, material
  if (colours === 'pictures') material = yield* painted(species, dress, details[detail].pictures, spent)
  else {
    const key = [species, detail, dress].join(' ')
    if (!shapes.has(key)) { const g = geometry.clone(); g.setAttribute('color', new BufferAttribute(birdColours({ species, plumage: dress }, geometry.attributes.uv.array), 3)); g.deleteAttribute('uv'); g.deleteAttribute('tangent'); shapes.set(key, g) }
    shape = shapes.get(key)
    if (!coats.has('vertices')) { const m = new MeshStandardMaterial({ vertexColors: true, roughness: .8, side: DoubleSide }); m.name = 'Plumage'; coats.set('vertices', m) }
    material = coats.get('vertices')
  }
  const root = new Group(), joints = {}, mesh = new SkinnedMesh(shape, material)
  root.name = species; mesh.name = 'Plumage'; mesh.castShadow = mesh.receiveShadow = true
  for (const name of jointNames) { joints[name] = new Bone(); joints[name].name = name }
  for (const name of jointNames) { const parent = parentOf(name), from = parent ? rest[parent] : [0, 0, 0]; joints[name].position.set(...rest[name].map((v, i) => (v - from[i])/100)); (parent ? joints[parent] : root).add(joints[name]) }
  root.add(mesh); root.updateMatrixWorld(true)
  const bones = jointNames.map(name => joints[name]); mesh.bind(new Skeleton(bones))
  const act = poses[pose], pitch = act.sit ? b.pitch + (act.lean ?? 0) : act.lean ?? 0, gone = .001
  joints.Body.rotation.x = pitch
  // The neck carries the head and keeps the bill level. In flight it stretches forward.
  const down = act.sit ? 0 : act.legs ? .2 : b.long > 30 ? .5 : .15; joints.Neck.rotation.x = -pitch*.45 + down; joints.Head.rotation.x = -pitch*.55 - down
  joints.Tail.rotation.x = act.sit ? -(b.lift ?? 0) + Math.max(0, -pitch - .2)*-.5 : act.fan > 1 ? .5 : 0
  joints.Tail.scale.x = act.fan ?? 1
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    if (act.sit) { joints['Wing_' + side].scale.setScalar(gone); joints['Wing_' + side].position.set(joints['Folded_' + side].position.x*.5, 0, joints['Wing_' + side].position.z) } else { joints['Folded_' + side].scale.setScalar(gone); joints['Folded_' + side].position.multiplyScalar(.5); joints['Wing_' + side].rotation.z = s*act.roll; joints['Wrist_' + side].rotation.z = s*act.wrist }
    const leg = joints['Leg_' + side], shank = joints[`Leg_${side}_Shank`], foot = joints['Foot_' + side], step = (act.step ?? 0)*(pose === 'walk' ? s : 1)
    if (act.sit) { leg.rotation.x = step - pitch; foot.rotation.x = -step } else if (act.legs) { leg.rotation.x = -pitch - .5; shank.rotation.x = .3; foot.rotation.x = -.1 } else { leg.rotation.x = .25; shank.rotation.x = 1.5; foot.rotation.x = 1 }
  }
  root.updateMatrixWorld(true); mesh.computeBoundingSphere(); mesh.computeBoundingBox()
  root.position.y = -new Box3().setFromObject(root, true).min.y; root.updateMatrixWorld(true)
  return { root, mesh, bones }
}
