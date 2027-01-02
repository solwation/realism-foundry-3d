import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'
import { climberParts } from './climber-parts.js'
import { leafLight } from './leaf-light.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { drain, never } from './steps.js'
import { dressOf, levels, seasons, treeParts } from './tree-parts.js'

export { dressOf, leafLight, levels, seasons }

const texture = (pixels, width, height, colour, repeat) => {
  const map = new DataTexture(pixels, width, height)
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  map.anisotropy = 4
  if (colour) map.colorSpace = SRGBColorSpace
  if (repeat) map.wrapS = map.wrapT = RepeatWrapping
  return map
}

const geometryOf = ({ index, ...attributes }) => {
  const g = new BufferGeometry()
  for (const [name, array] of Object.entries(attributes)) g.setAttribute(name, new BufferAttribute(array, { uv: 2, tangent: 4 }[name] ?? 3))
  return g.setIndex(new BufferAttribute(index, 1))
}

/**
 * A broadleaf tree that stands at the origin, in metres. The same species and seed give the same tree at every level and
 * in every season. `skeleton` lists its limbs, for animals that climb and for wind.
 */
export function tree(options) { return drain(treeSteps(options)) }

/** Shrubs that come up by themselves: `scatter` in scatter.js places them over a slope or along a bank. */
export const thickets = ['youngBirch', 'youngAspen', 'sallow', 'bramble', 'raspberry']

/** A shrub: several stems from the ground, by the same rules and with the same parts as a tree. */
export function shrub(options) { return drain(shrubSteps(options)) }
export function* shrubSteps({ species = 'hazel', height = 2, ...rest } = {}, spent = never) {
  const made = yield* treeSteps({ ...rest, species, height }, spent)
  made.root.name = 'Shrub'
  return thickets.includes(species) ? swayed(made) : made
}

/**
 * Gives each vertex of a tree or shrub `sway`, for `swaying` in palm.js or a wind of your own: how many metres it moves in
 * a light wind, and its phase. Leaves and wood that touch have the same, so nothing comes loose.
 */
export function swayed(made) {
  const top = made.crown.top
  for (const { geometry: g } of [made.wood, made.leaves]) {
    const p = g.attributes.position.array, sway = new Float32Array(p.length/3*2)
    for (let i = 0, k = 0; i < p.length; i += 3) { sway[k++] = .03*top*Math.min(1.2, Math.max(0, p[i + 1]/top))**2; sway[k++] = 1.3*p[i] + .8*p[i + 2] }
    g.setAttribute('sway', new BufferAttribute(sway, 2))
  }
  return made
}

/** The same tree in steps, for a host that spreads the work over several frames: see steps.js. */
export function* treeSteps({ species = 'maple', season = 'summer', detail = 'full', ...rest } = {}, spent = never) {
  const made = yield* treeParts({ ...rest, species, season, detail }, spent)
  return { ...dressed(made, species, season, detail), skeleton: made.skeleton, crown: made.crown }
}

/**
 * A climbing plant on a post, a pergola or a wall, or along the `paths` of your own: see climber-parts.js. Only
 * without `paths` is its `support` drawn too.
 */
export function climber(options) { return drain(climberSteps(options)) }
export function* climberSteps({ species = 'ivy', season = 'summer', detail = 'full', ...rest } = {}, spent = never) {
  const made = yield* climberParts({ ...rest, species, season, detail }, spent), plant = dressed(made, species, season, detail), { support = 'pergola', height = 2.4, width = 2.4, thick = .06, paths } = rest
  plant.root.name = 'Climber'
  if (!paths) {
    const t = 2*thick*.9, wall = support === 'wall', boxes = wall ? [[width, height*1.02, .12, 0, height*.51, -.06]] : support === 'post' ? [[t, height + .1, t, 0, height/2 + .05, 0]] : [[t, height, t, -width/2, height/2, 0], [t, height, t, width/2, height/2, 0], [width + .5, t, t*.7, 0, height, 0]]
    const stand = mergeGeometries(boxes.map(([x, y, z, ...at]) => new BoxGeometry(x, y, z).translate(...at)))
    const mesh = new Mesh(stand, new MeshStandardMaterial({ name: wall ? 'Plaster' : 'Painted timber', color: wall ? 0xd9d2c4 : 0xb9b2a4, roughness: .88 }))
    mesh.name = 'Support'
    mesh.castShadow = mesh.receiveShadow = true
    plant.root.add(mesh)
  }
  return { ...plant, skeleton: made.skeleton }
}

/** The objects of a plant's parts. */
function dressed(made, species, season, detail) {
  const { bark, twigs } = made, dress = dressOf(species, season), root = new Group(), colour = new Color(dress.colour(species))
  if (dress.towards) colour.lerp(new Color(dress.towards), .5)
  root.name = 'Tree'
  const wood = new Mesh(geometryOf(made.wood), new MeshStandardMaterial({
    name: 'Bark', vertexColors: true, roughness: species === 'birch' ? .78 : .95, map: texture(bark.colour, bark.width, bark.height, true, true),
    ...(bark.width < 256 ? {} : { normalMap: texture(bark.normal, bark.width, bark.height, false, true) })
  }))
  const leaves = new Mesh(geometryOf(made.leaves), leafLight(new MeshStandardMaterial({
    name: 'Leaves', vertexColors: true, color: colour, roughness: .82, side: DoubleSide, alphaTest: dress.bare ? .36 : detail === 'full' ? .45 : .35, map: texture(twigs.pixels, twigs.size, twigs.size, true)
  }), .55, !!dress.bare))
  leaves.material.shadowSide = DoubleSide
  wood.name = 'Wood'
  leaves.name = dress.bare ? 'Twigs' : dress.flowers ? 'Flowers' : 'Leaves'
  root.add(wood, leaves)
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
  return { root, wood, leaves }
}
