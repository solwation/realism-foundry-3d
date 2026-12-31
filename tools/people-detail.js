// Derive one set of room-distance triangles per cut from the shared rest
// meshes. No per-guest simplifier, and no new positions, weights or textures.
// Regenerate with the locked Three version: node tools/people-detail.js
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'
import { Vector3 } from 'three'
import { GLASS_SHAPES, outerRadius } from '../src/glass.ts'
import { vessel } from '../src/grip.js'
import { human, faceSurface } from '../src/people.js'

await MeshoptSimplifier.ready
// Preserve the bearing points of fingers on walls, stems and handles.
// Pose the ordinary rig with a range of hand sizes and everyday objects,
// then keep the closest vertex of each digit in both cuts of the skin.
function contactPoints() {
  const keep = new Set()
  const props = [.015, .02, .035, .05].map(grip => ({ grip }))
  for (const shape of ['default', 'tulip', 'flute', 'wine', 'beerMug', 'irish'].map(name => GLASS_SHAPES[name])) {
    const held = {
      radius: y => outerRadius(shape, y*1000)/1000, to: shape.outer.at(-1)[1]/1000, at: shape.hold.at/1000,
      ...shape.hold.part === 'handle' && { handle: { path: shape.handle.path.map(p => p.map(v => v/1000)), tube: shape.handle.tube/1000 } }
    }
    props.push({ held })
  }
  for (const body of [{}, { height: 1.5, figure: 0 }, { height: 2.1, muscle: 1 }]) {
    const hand = (hold, options, depth) => {
      const { root } = human({ ...body, hair: 'none', hold, skeleton: 'humanoid', ...options })
      root.updateMatrixWorld(true)
      const skin = root.getObjectByName('Skin'), { skinIndex } = skin.geometry.attributes
      const grips = {}, contacts = new Map()
      for (let i = 0; i < skinIndex.count; i++) {
        const name = skin.skeleton.bones[skinIndex.getX(i)].name
        const part = name.match(/^(left|right)(Hand|Thumb|Index|Middle|Ring|Little)/)
        if (!part || !(hold === 'both' || hold.startsWith(part[1]))) continue
        const into = grips[part[1]] ??= root.getObjectByName(part[1] + 'Grip').matrixWorld.clone().invert()
        const { x, y, z } = skin.getVertexPosition(i, new Vector3()).applyMatrix4(into)
        const d = depth(x, y, z)
        if (d > (contacts.get(part[0])?.d ?? -Infinity)) contacts.set(part[0], { i, d })
      }
      for (const { i } of contacts.values()) keep.add(i)
    }
    for (const options of props) {
      const glass = options.held && vessel(options.held)
      hand('both', options, glass ? (x, y, z) => glass.depth(x, y + glass.at, z) : (x, y, z) => -Math.hypot(x, z))
    }
    for (const side of ['left', 'right']) hand(side + '-mug', {}, (x, y, z) => -Math.hypot(Math.hypot(x + .029, y) - .029, z))
  }
  return keep
}
const grip = contactPoints(), { at, seam, of, uv } = faceSurface()

// A coarse edge from the waistband to the thigh cuts through the hem of the
// shirt when the leg moves. Under a shirt, end the trousers a little above the
// hem and keep every vertex beside it, so both follow the body as one. Keep the
// hips too: a long triangle there turns inside out when the figure sits.
const LAP = .012, BAND = .035
function underShirt(trousers, shirt) {
  const hem = [], { position } = shirt.attributes, open = new Map()
  for (let i = 0; i < shirt.index.count; i += 3) for (let k = 0; k < 3; k++) {
    const edge = [shirt.index.getX(i+k), shirt.index.getX(i + (k+1)%3)], name = edge.sort((a, b) => a - b).join()
    open.set(name, open.has(name) ? null : edge)
  }
  const rim = new Set([...open.values()].filter(Boolean).flat()), lowest = Math.min(...[...rim].map(i => position.getY(i)))
  // The armholes and the neck are the other openings, far above.
  for (const i of rim) if (position.getY(i) < lowest + .1) hem.push([position.getX(i), position.getY(i), position.getZ(i)])
  const at = trousers.attributes.position, above = Array.from({ length: at.count }, (_, i) => {
    const far = p => Math.hypot(p[0] - at.getX(i), p[2] - at.getZ(i))
    return at.getY(i) - hem.reduce((a, b) => far(b) < far(a) ? b : a)[1]
  })
  const index = []
  for (let i = 0; i < trousers.index.count; i += 3) {
    const face = [0, 1, 2].map(k => trousers.index.getX(i+k))
    if (Math.min(...face.map(i => above[i])) < LAP) index.push(...face)
  }
  return { index: Uint32Array.from(index), band: above.map((y, i) => y > -BAND || Math.abs(at.getX(i)) > .1 && at.getY(i) > .7) }
}

// The skin is a mirror image of itself, but cut whole its two sides lose different vertices and one side
// of the face droops. So cut the right half alone, along the middle vertices, and mirror what is left.
const APART = .0005
function mirror({ position }, whole) {
  const cells = new Map(), cell = at => at.map(v => Math.round(v/APART)).join(), near = [-1, 0, 1], place = i => [position.getX(i), position.getY(i), position.getZ(i)]
  // Corners of their own at the edge of the map follow after the skin's vertices.
  const plain = of.findIndex((v, i) => v !== i), rim = new Map(of.slice(plain).map((v, i) => [v, plain + i]))
  for (let i = 0; i < plain; i++) cells.set(cell(place(i)), [...cells.get(cell(place(i))) ?? [], i])
  const other = Array.from({ length: plain }, (_, i) => {
    const [x, y, z] = place(i), far = j => Math.hypot(position.getX(j) + x, position.getY(j) - y, position.getZ(j) - z)
    return near.flatMap(a => near.flatMap(b => near.flatMap(c => cells.get(cell([a*APART - x, b*APART + y, c*APART + z])) ?? []))).reduce((a, b) => far(b) < far(a) ? b : a)
  })
  if (other.some((j, i) => other[j] !== i)) throw Error('The skin is no longer a mirror image of itself')
  const side = i => other[of[i]] === of[i] ? 0 : Math.sign(position.getX(i))
  // Openings keep their edge, and so do the profile of the face and the map where it meets itself in the throat.
  const profile = i => !side(i) && position.getZ(i) > .09
  const throat = i => side(i) > 0 && position.getX(i) < .012 && uv[2*i] > .9 && uv[2*i + 1] > .02
  const edges = new Map()
  for (let t = 0; t < whole.length; t += 3) for (let k = 0; k < 3; k++) {
    const edge = [whole[t + k], whole[t + (k+1)%3]].map(i => of[i]).sort((a, b) => a - b), name = edge.join()
    edges.set(name, edges.has(name) ? null : edge)
  }
  const open = new Set([...edges.values()].filter(Boolean).flat())
  return {
    keep: (i, held) => open.has(of[i]) || profile(i) || throat(i) || held.has(i) || held.has(other[of[i]]),
    right: index => index.filter((_, n) => [0, 1, 2].some(k => side(index[n - n%3 + k]) > 0)),
    whole: index => {
      const out = []
      for (let t = 0; t < index.length; t += 3) {
        // One that lies in the middle itself would meet its own mirror image.
        if ([0, 1, 2].every(k => !side(index[t + k]))) continue
        const ids = [index[t], index[t + 2], index[t + 1]].map(i => i < plain ? other[i] : rim.get(other[of[i]]) ?? other[of[i]])
        // The map meets itself down the back of the head, where its rim is plain. Anything else that crosses it lies on the plain corners.
        const [across, up] = [0, 1].map(k => ids.map(i => uv[2*i + k])), crosses = Math.max(...across) - Math.min(...across) > .6 && Math.max(...up) > .02
        if (crosses && ids.some(i => !rim.has(i))) throw Error('A mirrored triangle spans the map')
        out.push(...index.subarray(t, t + 3), ...crosses ? ids.map(i => rim.get(i)) : ids)
      }
      return out
    }
  }
}

const triangles = {}
const budgets = {
  Skin: 3710, Shirt: 590, Trousers: 620, CoveredTrousers: 820, Shoes: 280, Soles: 160,
  Sleeves: 220, SportsTop: 290, Shoulders: 210, Arms: 170,
  Chest: 390, Midriff: 200, Briefs: 210, Legs: 580, Ankles: 220, Feet: 580,
}
for (const options of [{ top: 'polo' }, { top: 'button-up' },
  { shirt: 'none', trousers: 'none', figure: 0 },
  { shirt: 'none', trousers: 'none', shoes: 'none' }]) {
  const { root } = human({ ...options, hair: 'none' })
  const shirt = root.getObjectByName('Shirt')
  for (const [{ name, geometry }, lap] of root.children.flatMap(piece =>
    piece.name === 'Trousers' && shirt ? [[piece], [piece, underShirt(piece.geometry, shirt.geometry)]] : [[piece]])) {
    if (!budgets[name]) continue
    const { position, normal } = geometry.attributes
    let index = geometry.index.array
    // lineHems lines the inside, then joins the rims. Simplify the outer
    // surface only; sew its lining to the same rim at either detail.
    if (name === 'SportsTop' || name === 'Briefs') {
      index = index.subarray(0, index.findIndex(i => i >= position.count/2))
    }
    const cut = (lap ? 'Covered' : '') + name, key = cut + index.length
    if (lap) index = lap.index
    if (triangles[key]) continue
    const halves = name === 'Skin' && mirror(geometry.attributes, index)
    if (halves) index = halves.right(index)
    // Keep seams and openings, plus the landmarks used to measure height.
    const lock = new Uint8Array(position.count), shading = normal.array.slice()
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i)
      if (name === 'Skin') {
        const [x, h, z] = at[i] // mm relative to the eyes
        if (halves.keep(i, grip) || (Math.abs(x) < 30 && Math.abs(h - seam) < .7 && z > -40)) lock[i] = 1
        // Give changes in shading from the lids to under the chin more weight.
        if (y > 1.5 && y < 1.69 && position.getZ(i) > .04) {
          for (let k = 0; k < 3; k++) shading[3*i+k] *= 20
        }
      }
      // Keep support both under the palms and over the seat.
      if (name === 'Trousers' && y > .48 && y < .88 && (normal.getZ(i) > .3 || y > .74 && normal.getZ(i) < -.5)) lock[i] = 1
      if (y > 1.748 || (name === 'Feet' && y < .005)) lock[i] = 1
      if (lap?.band[i]) lock[i] = 1
    }
    const [out] = MeshoptSimplifier.simplifyWithAttributes(index, position.array, 3,
      shading, 3, [.006, .006, .006], lock, budgets[cut]*(halves ? 1.5 : 3), 1, halves ? [] : ['LockBorder'])
    triangles[key] = halves ? halves.whole(out) : Array.from(out)
    console.log(key, geometry.index.count/3, '→', triangles[key].length/3)
  }
}
const data = gzipSync(JSON.stringify(triangles), { level: 9 }).toString('base64')
const text = `// Generated by tools/people-detail.js. Do not edit.
export const roomTriangles = '${data}'
`
const file = new URL('../src/people-detail.js', import.meta.url)
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== text) throw Error('Run node tools/people-detail.js to update the room meshes')
} else writeFileSync(file, text)
