import { BufferAttribute, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'
import { clothPanel } from './cloth.js'

// All cuts use the existing dressed surface, in metres before posing.
const turn = Math.PI*2
const byte = value => Math.min(255, Math.round(255*value))
const mean = points => points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
const vertices = mesh => {
  const p = mesh.geometry.attributes.position
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i))
}

// Lunden's second yarn, bands and flecks, baked so the GLB needs no shader hook.
// A tile repeats in metres. Mipmaps average the fibres at a distance.
function fabric(mesh, sleeves, pattern) {
  const base = mesh.material.color, light = .3*base.r + .55*base.g + .15*base.b
  const alt = light > .2 ? base.clone().multiplyScalar(.42) : base.clone().lerp(new Color(.8, .78, .7), .7)
  const marl = pattern === 'marl', size = marl ? 128 : 64, period = marl ? .08 : pattern === 'stripes' ? .038 : .06
  const data = new Uint8Array(4*size*size), colour = new Color(), grey = new Color(light, light, light)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5)/size, v = (y + .5)/size
    if (marl) {
      // Whole cycles across the tile so its opposing edges agree.
      const a = Math.sin(turn*(11*u + 8*v) + 1.3)*Math.sin(turn*9*v + .4)
      const b = Math.sin(turn*(10*u - 15*v) + 2.1)*Math.sin(turn*11*v + 1.1)
      colour.copy(base).lerp(grey, .3).multiplyScalar(1 + .45*(.6*a + .4*b))
    } else if (pattern === 'checks') {
      const row = v < .3, column = u < .3
      colour.copy(base).lerp(alt, row || column ? .62 : 0).multiplyScalar(row && column ? .72 : 1)
    } else colour.copy(v < .5 ? alt : base)
    colour.convertLinearToSRGB()
    data.set([byte(colour.r), byte(colour.g), byte(colour.b), 255], 4*(y*size+x))
  }
  for (const piece of sleeves ? [mesh, sleeves] : [mesh]) {
    const uv = vertices(piece).flatMap(p => [p.x/period, p.y/period])
    piece.geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  }
  mesh.material.color.set(0xffffff)
  mesh.material.map = Object.assign(new DataTexture(data, size, size), {
    name: pattern, colorSpace: SRGBColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
    magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true
  })
  if (sleeves) sleeves.material.map = mesh.material.map
}

// Round a closed edge or along an open patch. Each row runs left to right,
// then the next row goes down the garment. Keep the vertex order across builds.
function panel(part, rows, closed = true) {
  const n = rows[0].length
  for (const [j, row] of rows.entries()) {
    const first = part.position.length/3
    for (const [i, [p, colour, anchor = p]] of row.entries()) {
      part.position.push(...p.toArray())
      part.colours.push(...colour.toArray())
      part.anchors.push(anchor)
      if (j && (closed || i+1 < n)) {
        const a = first + i, b = first + (i+1)%n
        part.index.push(a-n, a, b, b, b-n, a-n)
      }
    }
  }
}

// Copy a seam vertex exactly. Between seams blend the six nearest points
// like the fitted clothes in tools/human-data.js, keeping four weights per vertex.
function bindTo(mesh, points) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  const tied = (a, i) => a.array.subarray(i*4, i*4+4)
  return p => {
    const near = []
    for (let i = 0; i < points.length; i++) {
      const d = p.distanceToSquared(points[i])
      if (!d) return [tied(skinIndex, i), tied(skinWeight, i)]
      if (near.length === 6 && d >= near[5][1]) continue
      near.push([i, d])
      near.sort((a, b) => a[1] - b[1])
      if (near.length > 6) near.pop()
    }
    const share = new Map()
    for (const [i, d] of near) for (let k = 4*i; k < 4*i+4; k++) {
      const b = skinIndex.array[k]
      share.set(b, (share.get(b) ?? 0) + skinWeight.array[k]/d)
    }
    const most = [...share].sort((a, b) => b[1]-a[1]).slice(0, 4)
    while (most.length < 4) most.push([0, 0])
    const total = most.reduce((s, [, w]) => s+w, 0)
    const weights = most.map(([, w]) => Math.round(w/total*255))
    weights[0] += 255 - weights.reduce((s, w) => s+w, 0)
    return [most.map(([b], i) => weights[i] ? b : 0), weights]
  }
}

function trim(mesh, name, material, bind, draw, follow) {
  const part = { position: [], index: [], colours: [], anchors: [] }
  draw(part)
  const piece = mesh(name, part, { name: material, side: DoubleSide, roughness: .84 }, i => bind(part.anchors[i]), 1)
  follow?.(piece, part.anchors)
  return piece
}

// Paired edges cancel. What remains is the rim of each opening.
function rims(index) {
  const edges = new Map(), rings = []
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = index[i+k], b = index[i+(k+1)%3]
    if (!edges.delete(b + ',' + a)) edges.set(a + ',' + b, [a, b])
  }
  const next = new Map(edges.values())
  while (next.size) {
    const ring = []
    let i = next.keys().next().value
    while (next.has(i)) {
      ring.push(i)
      const j = next.get(i)
      next.delete(i)
      i = j
    }
    rings.push(ring)
  }
  return rings
}

function openings(index, points) {
  const rings = rims(index).map(ring => ring.map(i => points[i]))
  const [neck, a, b, hem] = rings.sort((a, b) => mean(b).y - mean(a).y)
  return { neck, sleeves: mean(a).x < mean(b).x ? [a, b] : [b, a], hem }
}

// Follow the front of the chest at each stitch of the placket.
function frontAt(index, points, width) {
  const strip = []
  for (let i = 0; i < index.length; i += 3) {
    const tri = [points[index[i]], points[index[i+1]], points[index[i+2]]]
    if (tri.some(p => p.x <= width) && tri.some(p => p.x >= -width)) strip.push(tri)
  }
  return (x, y) => {
    let z = -Infinity
    for (const [a, b, c] of strip) {
      const d = (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)
      if (!d) continue
      const u = ((x-a.x)*(c.y-a.y) - (y-a.y)*(c.x-a.x))/d
      const v = ((b.x-a.x)*(y-a.y) - (b.y-a.y)*(x-a.x))/d
      if (u >= -1e-6 && v >= -1e-6 && u+v <= 1.000001) z = Math.max(z, a.z + u*(b.z-a.z) + v*(c.z-a.z))
    }
    return z
  }
}

// UntappdBolaget's standing collar, turnover and cuff bands, sized on the
// openings of this particular shirt. Dimensions in mm at 1.75 m.
function tailoring(part, index, points, { neck, sleeves, hem }, dye, mm, buttoned, room) {
  const ink = factor => dye.clone().multiplyScalar(factor)
  if (!buttoned) for (const sleeve of sleeves) {
    const centre = mean(sleeve)
    panel(part, [[18, -2, .5], [18, 5, .76], [3, 5, .72], [2, 5, 1], [0, 5, .68], [0, 0, .4]].filter((_, i) => !room || i === 1 || i === 5).map(([up, off, tone]) =>
      sleeve.map(p => {
        const q = p.clone().addScaledVector(p.clone().sub(centre).normalize(), mm*off)
        q.y += up*mm
        q.x -= Math.sign(centre.x)*up*mm*.2
        return [q, ink(tone), p]
      })))
  }
  const centre = mean(neck), front = neck.filter(p => p.z > centre.z).reduce((a, b) => Math.abs(b.x) < Math.abs(a.x) ? b : a)
  const z = frontAt(index, points, 125*mm)
  const start = neck.indexOf(front)
  const around = [...neck.slice(start), ...neck.slice(0, start+1)]
  panel(part, [[0, 0, .58], [26, -5, .67], [27, -2, 1], [24, 2, .9], [0, 19, .78], [-2, 18, .46]].map(([up, off, tone], row) =>
    around.map((p, i) => {
      const along = Math.min(i, neck.length-i)
      const point = Math.max(0, 1 - Math.abs(along-1)/5)
      const edge = i === 0 || i === neck.length
      const fold = row >= 4 ? point : 0
      const q = p.clone().addScaledVector(new Vector3(p.x-centre.x, 0, p.z-centre.z).normalize(), mm*(off+fold*13))
      if (edge) q.x += (i ? 1 : -1)*mm*(row >= 4 ? 9 : row ? 12 : 0)
      else q.x += Math.sign(p.x)*mm*fold*25
      q.y += mm*(up - fold*(edge ? 5 : buttoned ? 48 : 35))
      if (row >= 4 && p.z > centre.z) q.z = Math.max(q.z, z(q.x, q.y) + (row === 4 ? 7 : 5)*mm)
      return [q, ink(tone), p]
    })), false)

  const top = Math.min(...neck.map(p => p.y)) - 4*mm
  const bottom = buttoned ? Math.max(...hem.filter(p => p.z > centre.z && Math.abs(p.x) < 40*mm).map(p => p.y)) + 2*mm : top - 120*mm
  const rows = room ? (buttoned ? 20 : 6) : buttoned ? 100 : 24
  const stitch = (x, y, lift) => new Vector3(x, y, z(x, y) + mm*lift)
  panel(part, Array.from({ length: rows+1 }, (_, i) =>
    (room ? [-12, 0, 12] : [-14, -12, 0, 12, 14]).map(x => [stitch(x*mm, top+(bottom-top)*i/rows, Math.abs(x) === 14 ? 1 : 3), ink(Math.abs(x) === 14 ? .4 : .84)])), false)
  const drops = buttoned ? Array.from({ length: 7 }, (_, i) => 25 + i*((top-bottom)/mm - 85)/6) : [23, 60, 97]
  for (const drop of drops) {
    const length = room ? 6 : 16
    const row = (radius, lift, colour) => Array.from({ length }, (_, i) => {
      const a = i*turn/length
      return [stitch(mm*radius*Math.sin(a), top-mm*(drop-radius*Math.cos(a)), lift), new Color(colour)]
    })
    panel(part, room ? [row(6, 2, 0x645b51), row(6, 6, 0xf3ebda), row(1, 6, 0xe7d5b1)] : [row(6, 2, 0x645b51), row(6, 5, 0xcac1aa), row(5, 6, 0xf3ebda), row(1, 6, 0xe7d5b1), row(.8, 3, 0x514b44)])
  }
}

// Take the elbow and forearm radii from the skin below each sleeve. The
// upper row is the shirt's actual cut, including its slope. The last rows
// turn back over the cloth in the bar's double roll (8 mm over 29 mm).
function roll(part, sleeve, skin, dye, mm) {
  const centre = mean(sleeve), side = Math.sign(centre.x)
  const arm = skin.filter(p => Math.sign(p.x) === side && Math.abs(p.y-centre.y) < 230*mm)
  const angles = sleeve.map(p => Math.atan2(p.x-centre.x, p.z-centre.z))
  const rows = [sleeve.map(p => [p, dye])]
  for (const [drop, extra, tone] of [[35, 10, .94], [66, 12, 1], [92, 9, .92], [118, 11, 1], [140, 10, .8],
    [140, 18, .72], [145, 19, .98], [154, 19, .92], [155, 17, .7], [157, 19, 1], [169, 19, .9], [171, 10, .52]]) {
    const y = centre.y-drop*mm, slab = arm.filter(p => Math.abs(p.y-y) < 28*mm)
    const range = key => {
      const values = slab.map(p => p[key]), low = Math.min(...values), high = Math.max(...values)
      return [(low+high)/2, (high-low)/2 + extra*mm]
    }
    const [x, width] = range('x'), [z, depth] = range('z')
    rows.push(angles.map(a => [new Vector3(x+width*Math.sin(a), y, z+depth*Math.cos(a)), dye.clone().multiplyScalar(tone)]))
  }
  panel(part, rows)
}

// Follow the surface from a free edge to the fitted rows. Walking over
// triangles keeps a sleeve from picking up weights on the nearby chest.
function hang(root, piece, points, edge, kind, bone, depth, extra = 0) {
  const centre = mean(edge.map(i => points[i]))
  const joint = kind === 'hem' ? 'hips' : (centre.x < 0 ? 'right' : 'left') + bone
  const mark = clothPanel(root, kind, centre, { joint })
  const neighbours = points.map(() => []), index = piece.geometry.index.array
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = index[i+k], b = index[i+(k+1)%3]
    neighbours[a].push(b)
    neighbours[b].push(a)
  }
  const queue = [...edge], seen = new Set(queue)
  const paint = (mesh, i, p) => mark(mesh, i, 1 - (p.y-centre.y-extra)/depth, p)
  for (const i of queue) {
    const point = points[i]
    if (point.y >= centre.y+depth+extra) continue
    paint(piece, i, point)
    for (const j of neighbours[i]) if (!seen.has(j)) {
      seen.add(j)
      queue.push(j)
    }
  }
  return paint
}

// Fold back each raw opening onto the garment along its local tangent plane.
// Use a single draw for all turned edges. The duplicated last column closes
// the stitch repeat without changing the source cut or splitting its weights.
export function bindEdges(root, mesh, { top, height, detail }) {
  const size = height/1.75, thread = [], cuffs = []
  let front
  const part = { position: [], colours: [], uv: [], index: [] }, ties = []
  for (const name of ['Shirt', 'Trousers', 'SportsTop', 'Briefs']) {
    const piece = root.getObjectByName(name)
    if (!piece) continue
    const { normal, skinIndex, skinWeight } = piece.geometry.attributes
    const points = vertices(piece), dye = piece.material.color
    const rings = rims(piece.geometry.index.array)
    // Polo and button-up collars, ribbed cuffs and rolls already enclose
    // their openings. Leave only the bottom hem on these two cuts.
    const bottom = rings.slice().sort((a, b) => mean(a.map(i => points[i])).y - mean(b.map(i => points[i])).y)[0]
    const highest = Math.max(...rings.map(r => mean(r.map(i => points[i])).y))
    for (const ring of rings) {
      const centre = mean(ring.map(i => points[i]))
      let paint
      if (name === 'Shirt' && ring === bottom) {
        front = paint = hang(root, piece, points, ring, 'hem', null, .18*size)
      } else if (centre.y < highest && name === 'Shirt' && top !== 'button-up') {
        paint = hang(root, piece, points, ring, 'sleeve', 'UpperArm', .083*size)
        cuffs[Number(centre.x > 0)] = paint
      } else if (centre.y < highest && name === 'Trousers') {
        paint = hang(root, piece, points, ring, 'trouser', 'Foot', .14*size)
      }
      if (name === 'Shirt' && top !== 't-shirt' && ring !== bottom) continue
      const length = ring.length, run = [0]
      for (const [k, i] of ring.entries()) run.push(run[k] + points[i].distanceTo(points[ring[(k+1)%length]]))
      const stitches = Math.round(run[length]/.0035)
      const width = name === 'SportsTop' || name === 'Briefs' ? .006 : .011
      for (let k = 0; k <= length; k++) {
        const i = ring[k%length], p = points[i]
        const out = new Vector3().fromBufferAttribute(normal, i)
        const along = points[ring[(k+1)%length]].clone().sub(points[ring[(k+length-1)%length]])
        const inside = new Vector3().crossVectors(out, along).normalize()
        // Fraction of binding width, height above surface in mm, dye factor.
        const profile = detail === 'low' ? [[0, 0, .76], [1, 1.8, .91]] : [[0, 0, .52], [0, 1.5, .76], [.2, 2, 1], [.85, 1.8, .91], [1, -.4, .55]]
        for (const [j, [v, lift, tone]] of profile.entries()) {
          const a = ties.length, b = a - profile.length
          part.position.push(...p.clone().addScaledVector(out, lift/1000).addScaledVector(inside, v*width).toArray())
          part.colours.push(...dye.clone().multiplyScalar(tone).toArray())
          part.uv.push(run[k]*stitches/run[length], v)
          if (paint) thread.push([paint, a, p])
          ties.push([skinIndex?.array.subarray(i*4, i*4+4), skinWeight?.array.subarray(i*4, i*4+4)])
          if (k && j) part.index.push(b-1, a-1, a, b-1, a, b)
        }
      }
    }
  }
  // Twin-needle topstitch, with a dark entry point and the glint of thread.
  const pixels = new Uint8Array(8*32*4)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 8; x++) {
    const shade = y === 10 || y === 22 ? x < 2 ? 110 : 255 : y === 9 || y === 21 ? 175 : 232
    pixels.set([shade, shade, shade, 255], 4*(8*y+x))
  }
  const map = Object.assign(new DataTexture(pixels, 8, 32), {
    wrapS: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true
  })
  const binding = mesh('Bindings', part, { name: 'topstitch', side: DoubleSide, roughness: .85, map }, i => ties[i], 1)
  for (const [paint, i, point] of thread) paint(binding, i, point)
  return (piece, anchors) => anchors.forEach((point, i) => {
    // The polo's ribbing shares its sleeve anchors. Centre buttons and
    // placket follow the front panel all the way to its lower edge.
    const paint = Math.abs(point.x) > .04*size ? cuffs[Number(point.x > 0)] : front
    paint?.(piece, i, point)
  })
}

// A flat fan can cut across the neck or through a bent thigh. Follow the
// fabric 1 mm inside, carrying its exact skin weights, and sew the rims.
export function lineHems(mesh) {
  const g = mesh.geometry, index = [...g.index.array], n = g.attributes.position.count
  const normals = g.attributes.normal.array
  for (const [name, { array, itemSize, normalized }] of Object.entries(g.attributes)) {
    const data = new array.constructor(2*array.length)
    data.set(array)
    data.set(array, array.length)
    for (let i = 0; i < array.length; i++) {
      if (name === 'position') data[array.length + i] -= .001*normals[i]
      if (name === 'normal') data[array.length + i] *= -1
    }
    g.setAttribute(name, new BufferAttribute(data, itemSize, normalized))
  }
  for (let i = index.length - 1; i >= 0; i--) index.push(n + index[i])
  for (const ring of rims(g.index.array)) for (const [i, a] of ring.entries()) {
    const b = ring[(i+1)%ring.length]
    index.push(b, a, n+a, b, n+a, n+b)
  }
  g.setIndex(index)
}

export function dressHuman(root, { top, pattern, height, detail }, mesh, rest, follow) {
  if (top === 't-shirt' && pattern === 'plain') return
  const shirt = root.getObjectByName('Shirt'), dye = shirt.material.color.clone(), mm = height/1750
  let sleeves
  if (top !== 't-shirt') {
    const points = vertices(shirt), index = shirt.geometry.index.array, cut = openings(index, points)
    const buttoned = top === 'button-up'
    const shirtTies = bindTo(shirt, points)
    trim(mesh, 'Tailoring', buttoned ? 'poplin' : 'rib knit', shirtTies, part => tailoring(part, index, points, cut, dye, mm, buttoned, detail === 'low'), follow)
    if (buttoned) {
      const body = root.getObjectByName('Skin'), skin = vertices(body)
      // A sharp bend compresses skin and cloth differently. Omit only the
      // covered elbow faces, keeping all vertex numbers. Cut on the shared
      // rest surface in mm below the eyes, so all shapes have the same cut.
      const indices = body.geometry.index.array, covered = rest.map(([x, y]) => Math.abs(x) > 140 && y < -365 && y > -580)
      const visible = []
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i+1], c = indices[i+2]
        if (!covered[a] || !covered[b] || !covered[c]) visible.push(a, b, c)
      }
      body.geometry.setIndex(visible)
      const seam = new Set(cut.sleeves.flat()), armTies = bindTo(body, skin)
      const bind = p => seam.has(p) ? shirtTies(p) : armTies(p)
      const thread = pattern === 'plain' ? dye : new Color(0xffffff)
      sleeves = trim(mesh, 'Sleeves', 'poplin', bind, part => cut.sleeves.forEach(edge => roll(part, edge, skin, thread, mm)))
      const points = vertices(sleeves)
      for (const edge of rims(sleeves.geometry.index.array)) {
        const centre = mean(edge.map(i => points[i]))
        if (centre.y < mean(cut.sleeves[Number(centre.x > 0)]).y - 100*mm) {
          hang(root, sleeves, points, edge, 'sleeve', 'LowerArm', 95*mm, 31*mm)
        }
      }
    }
  }
  if (pattern !== 'plain') fabric(shirt, sleeves, pattern)
}
