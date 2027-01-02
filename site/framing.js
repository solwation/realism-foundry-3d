import * as T from 'three'

/**
 * Compute deterministic studio camera target, position and distance for an object.
 * Shared by the interactive studio and the offline thumbnail pipeline.
 */
export function computeCameraFrame(bounds, kind, params = {}, aspect = 1) {
  const size = bounds.getSize(new T.Vector3())
  const target = bounds.getCenter(new T.Vector3())
  const sideView = (kind === 'bird' && ['perch', 'hop', 'walk'].includes(params.pose)) || ['dog', 'cat', 'duck', 'pony', 'blaster', 'earthworm'].includes(kind) || (kind === 'blasterGear' && (params.item ?? 'dart') === 'dart')
  const slim = kind === 'lightSabre' || (kind === 'blasterGear' && params.item === 'bandolier')
  // A long suspension leaves little of the shade visible at the usual distance.
  const tallPendant = kind === 'lamp' && (params.style ?? 'pendant') === 'pendant' && size.y > 4 * size.x
  const strand =
    (kind === 'oktoberfest' && ['hops', 'bunting', 'arch'].includes(params.piece)) ||
    (kind === 'winter' && ['lights', 'garland'].includes(params.piece)) ||
    (kind === 'summer' && ['flags', 'garland'].includes(params.piece))
  const distance = ['human', 'child', 'tree', 'shrub', 'climber', 'fallenLeaves'].includes(kind) || strand ? 1.95 : slim ? 1.58 : tallPendant ? 1.8 : 2.65
  const d = sideView
    ? Math.max(size.y, (size.z * .75 + size.x * .65) / aspect) * 1.95
    : kind === 'waterPlants' ? (size.y * .8 + size.x * .95 / aspect) * 1.6
    : ['grass', 'tracks', 'weeds'].includes(kind) ? Math.max(size.y, size.x / aspect) * (kind === 'tracks' ? 2 : kind === 'weeds' ? 1.9 : 2.15) : Math.max(size.y, size.x / aspect, size.z) * distance
  const lying = kind === 'spoon' || kind === 'scoop'
  const flat =
    kind === 'dugTurf' || kind === 'fallenLeaves' ||
    (kind === 'sandToys' && !['bucket', 'sieve'].includes(params.item)) ||
    (kind === 'newYear' && params.piece === 'confetti') ||
    (kind === 'belongings' && (['napkin', 'phone', 'bowl'].includes(params.item) || params.hanging === 'no')) ||
    kind === 'bean' ||
    kind === 'coaster' ||
    kind === 'strainer' ||
    kind === 'slab' ||
    (kind === 'toolMat' && params.layout === 'bare')
  const view = kind === 'waterfront' && ['quay', 'harbour'].includes(params.item)
    ? new T.Vector3(0, 0, .81)
    : kind === 'loftBed'
      ? new T.Vector3(.45, .32, 1)
      : sideView
        ? new T.Vector3(-.78, .3, .68)
        : kind === 'belongings' && !flat && ['coat', 'scarf', 'blazer'].includes(params.item)
          ? new T.Vector3(1, .19, .5)
          : lying
            ? new T.Vector3(-.67, .76, .31)
            : flat
              ? new T.Vector3(-.22, .84, .63)
              : new T.Vector3(-.32, kind === 'tracks' ? 1.05 : kind === 'grass' || (kind === 'weeds' && size.y < size.x * .3) ? .55 : kind === 'waterPlants' ? .42 : kind === 'loungeTable' || kind === 'sofa' ? .34 : .19, 1)
  if (kind === 'butterfly') view.set(...(params.pose === 'closed' ? [1, .32, .22] : [-.16, 1, .43]))
  // A ceiling is seen from the floor.
  if (kind === 'cofferedCeiling') view.set(-.31, -1, .69)
  const position = target.clone().add(view.multiplyScalar(d))
  return { target, position, distance: d }
}

/**
 * Safely dispose all Three.js geometries, materials, textures, instanced meshes
 * and skeletons owned by an object subtree without touching shared scene maps.
 */
export function disposeObject(root, { keepTextures = new Set() } = {}) {
  if (!root) return
  const geometries = new Set()
  const materials = new Set()
  const textures = new Set()
  const skeletons = new Set()
  root.traverse(node => {
    if (node.isInstancedMesh) node.dispose()
    if (node.skeleton) skeletons.add(node.skeleton)
    if (node.geometry) geometries.add(node.geometry)
    if (node.material) {
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!material) continue
        materials.add(material)
        for (const value of Object.values(material)) {
          if (value?.isTexture && !keepTextures.has(value)) textures.add(value)
        }
      }
    }
  })
  for (const skeleton of skeletons) skeleton.dispose()
  for (const texture of textures) texture.dispose()
  for (const material of materials) material.dispose()
  for (const geometry of geometries) geometry.dispose()
}
