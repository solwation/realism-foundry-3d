import { CylinderGeometry, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { figurePart } from './merged-figure.js'
import { cross, unit } from './patches.js'
import { sitSteps } from './skeleton.js'
import { drain, never } from './steps.js'
import { skirtHanger } from './skirt.js'

/** One round support for both a seated recipe and a standing figure sitting down. */
export function seatProp(height) {
  const shape = new CylinderGeometry(.18, .18, height, 48).translate(0, height/2, .02)
  const prop = new Mesh(shape, new MeshStandardMaterial({ name: 'ground', color: 0x8d8a83, roughness: .9 }))
  prop.name = 'Seat'
  return prop
}

// A point and a normal as the bones carry them. moves holds a matrix for each bone.
function carry(position, normal, index, weight, moves) {
  const out = { position: new Float32Array(position.length), normal: normal && new Float32Array(position.length) }
  for (let i = 0; i < position.length/3; i++) {
    const p = [0, 0, 0], n = [0, 0, 0], [x, y, z] = position.subarray(3*i, 3*i + 3)
    for (let k = 0; k < 4; k++) {
      const w = weight[4*i + k]/255, m = moves[index[4*i + k]]
      if (w) for (let r = 0; r < 3; r++) {
        p[r] += w*(m[r]*x + m[4 + r]*y + m[8 + r]*z + m[12 + r])
        if (normal) n[r] += w*(m[r]*normal[3*i] + m[4 + r]*normal[3*i + 1] + m[8 + r]*normal[3*i + 2])
      }
    }
    out.position.set(p, 3*i)
    if (normal) out.normal.set(unit(n), 3*i)
  }
  return out
}

/** Measure the actual weighted surfaces using the supplied bones, live or detached. */
export function contacts(root, skeleton) {
  const all = skeleton.bones
  const moves = () => all.map((bone, i) => new Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i]).elements)
  const posed = mesh => { const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes; return carry(position.array, normal.array, skinIndex.array, skinWeight.array, moves()) }
  const skin = figurePart(root, 'Skin').geometry.attributes, feel = {}, hand = side => {
    const own = new Map(all.flatMap(({ name }, i) => name.startsWith(side) && /Hand|Thumb|Index|Middle|Ring|Little/.test(name) ? [[i, [name, []]]] : [])), ids = []
    for (let i = 0; i < skin.position.count; i++) if (own.has(skin.skinIndex.array[4*i])) ids.push(i)
    const pick = ({ array, itemSize }) => new array.constructor(ids.flatMap(i => [...array.subarray(itemSize*i, itemSize*(i + 1))]))
    const every = [skin.position, skin.skinIndex, skin.skinWeight].map(pick), some = new Map()
    // With names, only the points on those bones.
    return names => {
      const key = names?.join() ?? ''
      if (!some.has(key)) {
        const keep = ids.flatMap((_, i) => !names || names.includes(own.get(every[1][4*i])[0]) ? [i] : [])
        some.set(key, every.map((array, k) => names ? new array.constructor(keep.flatMap(i => [...array.subarray((k ? 4 : 3)*i, (k ? 4 : 3)*(i + 1))])) : array))
      }
      const [position, index, weight] = some.get(key)
      for (const [, points] of own.values()) points.length = 0
      const { position: now } = carry(position, null, index, weight, moves())
      for (let i = 0; i < position.length/3; i++) own.get(index[4*i])[1].push(now.subarray(3*i, 3*i + 3))
      return [...own.values()].filter(([, points]) => points.length)
    }
  }
  const each = position => Array.from({ length: position.length/3 }, (_, i) => [...position.subarray(3*i, 3*i + 3)])
  // Points all over a coarse cloth, so a finger can rest between its corners.
  const spread = mesh => {
    const { position, normal } = posed(mesh), index = mesh.geometry.index.array, at = [...position], up = [...normal]
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => position.subarray(3*index[i+k], 3*index[i+k] + 3)), side = [0, 1, 2].map(k => b[k] - a[k]), down = [0, 1, 2].map(k => c[k] - a[k])
      const steps = Math.min(5, Math.floor(Math.max(Math.hypot(...side), Math.hypot(...down))/.016))
      if (steps < 2) continue
      const face = unit(cross(side, down))
      for (let u = 0; u <= steps; u++) for (let w = 0; w <= steps - u; w++) { at.push(...a.map((v, k) => v + (side[k]*u + down[k]*w)/steps)); up.push(...face) }
    }
    return { position: Float32Array.from(at), normal: Float32Array.from(up) }
  }
  // How near the middle the knees come when the thighs meet, from the bare legs at rest.
  function together() {
    const { position } = figurePart(root, 'Legs').geometry.attributes, place = name => new Vector3().setFromMatrixPosition(skeleton.boneInverses[skeleton.bones.findIndex(b => b.name === name)].clone().invert())
    const hip = place('leftUpperLeg'), knee = place('leftLowerLeg')
    let room = Infinity
    for (let i = 0; i < position.count; i++) {
      const share = (hip.y - position.getY(i))/(hip.y - knee.y)
      if (position.getX(i) > 0 && share > .3 && share < 1.2) room = Math.min(room, position.getX(i)/Math.min(1, share))
    }
    return knee.x - room
  }
  const settle = (p, seat, size, held) => drain(settleSteps(p, seat, size, held))
  function* settleSteps(p, seat, size, held, spent = never) {
    // Either trousers or the briefs and exposed thighs support the hands.
    const surfaces = (!figurePart(root, 'Trousers') ? ['Briefs', 'Legs'] : ['Trousers']).map(name => figurePart(root, name))
    const shins = new Set(all.flatMap((b, i) => /LowerLeg|Foot|Toes/.test(b.name) ? [i] : []))
    const lap = surfaces.map(({ geometry }) => {
      const { skinIndex, skinWeight } = geometry.attributes
      return Array.from({ length: skinIndex.count }, (_, i) => i).filter(i => !shins.has(skinIndex.array[4*i]) || skinWeight.array[4*i] < 100)
    })
    const points = () => surfaces.flatMap((mesh, n) => {
      const { position } = posed(mesh)
      return lap[n].map(i => [...position.subarray(3*i, 3*i + 3)])
    })
    const skirt = figurePart(root, 'Skirt'), hands = ['left', 'right'].filter(side => !held.includes(side))
    let top, cloth
    function* rested() {
      if (skirt) {
        // It lies on the lap and under the hands, once the legs have found the seat.
        if (spent()) yield
        const hanger = skirtHanger(root, skeleton)
        if (spent()) yield
        hanger.hang()
      }
      if (!hands.length) return
      if (spent()) yield
      const over = skirt && spread(skirt)
      if (spent()) yield
      cloth = skirt ? [over, posed(figurePart(root, 'Legs'))] : surfaces.map(posed)
      if (spent()) yield
      top = [...points(), ...skirt ? each(over.position) : []]
    }
    function* gaps(side) {
      feel[side] ??= hand(side)
      const found = new Map()
      for (const [name, points] of feel[side]()) {
        let least = Infinity
        for (const p of points) {
          if (spent()) yield
          const [x, y, z] = p
          let best = Infinity, at = 0, nearest
          for (const surface of cloth) {
            const { position } = surface
            for (let i = 0; i < position.length; i += 3) {
              const dx = position[i] - x, dy = position[i + 1] - y, dz = position[i + 2] - z, d = dx*dx + dy*dy + dz*dz
              if (d < best) { best = d; at = i; nearest = surface }
            }
          }
          least = Math.min(least, [0, 1, 2].reduce((sum, k) => sum + (p[k] - nearest.position[at + k])*nearest.normal[at + k], 0))
        }
        found.set(name, least)
      }
      return found
    }
    yield* sitSteps(p, seat, size, { knees: skirt ? together() : undefined, hands, rested, under: () => Math.min(...points().map(q => q[1])),
      gaps, over: (x, z) => Math.max(...top.filter(q => Math.hypot(q[0] - x, q[2] - z) < .035*size).map(q => q[1])) }, spent)
  }
  return { posed, hand, settle, settleSteps }
}
