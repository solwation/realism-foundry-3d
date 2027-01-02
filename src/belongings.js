import { Box3, BufferGeometry, CatmullRomCurve3, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Float32BufferAttribute,
  CylinderGeometry, Group, InstancedMesh, Mesh, Object3D, MeshPhysicalMaterial, MeshStandardMaterial, Shape, ShapeGeometry, Vector3 } from 'three'
import { chalkStrokes, chalkText, flatten } from './chalk-hand.js'
import { Form } from './patches.js'
import { laidJacketCut } from './laid-jacket.js'
import { coatCut, cutFrame, scarfCut } from './outerwear.js'
import { hideDetail, lacquerDetail, linenDetail, textile } from './finishes.ts'
import { clothPanel } from './cloth.js'

// UntappdBolaget patterns cut in mm. Smooth coincident poles within a patch
// without rounding the menu's square edges.
const tau = 2 * Math.PI, WELD = 1e-6
const UMBRELLA = { length: 640, crook: 27, end: 8, shaft: 6, neck: 34 }
class Pattern extends Form {
  grids = []
  get count() { return this.position.length / 3 }
  patch(tint, cols, rows, vertex) {
    this.grids.push([this.count, cols, rows])
    super.patch(tint, cols, rows, vertex)
  }
  tone(from, paint) {
    const colour = new Color()
    const { position: p, colours: c } = this
    for (let k = 3 * from; k < p.length; k += 3) {
      colour.setRGB(c[k], c[k + 1], c[k + 2])
      paint(p[k] * 1000, p[k + 1] * 1000, p[k + 2] * 1000, colour)
      c[k] = colour.r
      c[k + 1] = colour.g
      c[k + 2] = colour.b
    }
  }
  stroke(tint, points, radius, taper = 0, subdivisions = 3, sides = 6) {
    const path = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
    const rows = subdivisions * (points.length - 1)
    const frames = path.computeFrenetFrames(rows, false)
    const centers = path.getSpacedPoints(rows)
    this.patch(tint, sides, rows, (u, v) => {
      const i = Math.round(rows * v)
      const r = radius * (1 - taper + taper * Math.sin(Math.PI * v))
      const p = centers[i]
        .clone()
        .addScaledVector(frames.normals[i], r * Math.cos(tau * u))
        .addScaledVector(frames.binormals[i], r * Math.sin(tau * u))
      return [p.x, p.y, p.z]
    })
  }

  geometry() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.position, 3))
    // Bright fabric highlights must remain valid glTF vertex colours.
    geometry.setAttribute('color', new Float32BufferAttribute(this.colours.map(c => Math.min(1, c)), 3))
    geometry.setIndex(this.index)
    this.normals(geometry)
    return geometry
  }
  normals(geometry) {
    geometry.computeVertexNormals()
    const { position, normal } = geometry.attributes
    const p = position.array, n = normal.array
    const same = (a, b) =>
      Math.abs(p[3 * a] - p[3 * b]) + Math.abs(p[3 * a + 1] - p[3 * b + 1]) + Math.abs(p[3 * a + 2] - p[3 * b + 2]) < WELD
    const weld = (first, last, step) => {
      let x = 0, y = 0, z = 0
      for (let k = first; k <= last; k += step) { x += n[3 * k]; y += n[3 * k + 1]; z += n[3 * k + 2] }
      const length = Math.hypot(x, y, z)
      if (!length) return
      for (let k = first; k <= last; k += step) { n[3 * k] = x / length; n[3 * k + 1] = y / length; n[3 * k + 2] = z / length }
    }
    for (const [start, cols, rows] of this.grids) {
      for (let j = 0; j <= rows; j++) {
        const first = start + j * (cols + 1), last = first + cols
        let pole = true
        for (let k = first + 1; k <= last && pole; k++) pole = same(first, k)
        if (pole) weld(first, last, 1)
        else if (same(first, last)) weld(first, last, cols)
      }
    }
    normal.needsUpdate = true
  }
}
const THINGS = {
  handbag: { width: 280, height: 196, depth: 100, grip: 244 },
  phone: { length: 150, width: 72, height: 8 },
}
function lookOf(looks, count, cloth) {
  while (looks.length < count) looks.push(cloth)
}
/** A rounded rectangle's outline at `u` round it (−1…1 each way): `power` 2 is an oval, more is squarer. */
const squared = (u, power) => {
  const c = Math.cos(tau * u), s = Math.sin(tau * u)
  return [Math.sign(c) * Math.abs(c) ** (2 / power), Math.sign(s) * Math.abs(s) ** (2 / power)]
}

/** `colour`, `by` as light (its own hue). */
const shade = (colour, by) => new Color(colour).multiplyScalar(by)

/** A leather handbag (mm, its bottom's middle the origin, its front +z): a soft-cornered body, a flap with a brass
 * clasp, and a rolled handle standing up. */
function handbag({ accent, trim }, simple) {
  const { width, height, depth } = THINGS.handbag
  const shape = new Pattern(), looks = []
  const leather = shade(accent, 0.8), dark = shade(accent, 0.45)
  const cols = simple ? 16 : 32
  // Bottom to top: [height, half width, half depth], shares of the bag's.
  const rings = [[0, 0, 0], [0, 0.93, 0.86], [0.03, 0.985, 0.97], [0.12, 1, 1], [0.45, 0.985, 0.94],
    [0.8, 0.94, 0.7], [0.95, 0.9, 0.52], [1, 0.86, 0.42], [1, 0, 0]]
  shape.patch(leather, cols, rings.length - 1, (u, v) => {
    const [y, w, d] = rings[Math.round(v * (rings.length - 1))]
    const [x, z] = squared(u, 5)
    // The sides sag in a little between the corners; darker toward the seat.
    const sag = 1 - 0.05 * Math.sin(Math.PI * y) * (1 - Math.abs(x))
    return [x * w * width / 2, y * height, z * d * depth / 2 * sag, 0.62 + 0.42 * Math.min(1, y * 1.6)]
  })
  // The flap over the top and down the front, rounded below; its edge stitched in a darker line.
  const front = (y) => {
    const t = y / height
    const at = rings.slice(1, -1).findIndex(([h]) => h >= t)
    const [a, b] = [rings[Math.max(1, at)], rings[at + 1]]
    return (a[2] + (b[2] - a[2]) * (b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0)) * depth / 2
  }
  const flap = (inset, off, tint, light) => shape.patch(tint, simple ? 8 : 36, simple ? 5 : 16, (u, v) => {
    const s = 2 * u - 1
    const half = (0.42 - 0.03 * v) * width - inset
    // Its lower edge hangs lowest in the middle.
    const drop = (118 - 34 * Math.abs(s) ** 3 - inset) * Math.max(0, (v - 0.25) / 0.75)
    const y = height - drop
    if (v < 0.25) return [s * half, height + off + 1.5 * Math.sin(Math.PI * v * 4) + 1, -0.4 * front(height) + v * 4 * 1.4 * front(height), light]
    return [s * half, Math.min(height + off, y + off * 0.3), front(y) + off + 0.6, light * (1 - 0.12 * v)]
  })
  flap(0, 2.4, dark, 1)
  flap(5, 3.6, leather, 1.12)
  if (!simple) {
    // Roll the flap edge and follow its curved cut with short saddle stitches.
    const edge = (s, inset) => {
      const y = height - 118 + 34 * Math.abs(s) ** 3 + inset
      return [s * (.39 * width - inset), y + 1, front(y) + 4.8]
    }
    shape.stroke(dark, Array.from({ length: 25 }, (_, i) => edge(i / 12 - 1, 0)), 1.35, 0, 1, 8)
    for (let i = 0; i < 44; i++) shape.patch(0xe4b486, 1, 1, (u, v) => {
      const [x, y, z] = edge((i + .76 * u) / 22 - 1, 8)
      return [x, y + .85 * v, z + .3]
    })
    for (const sign of [-1, 1]) {
      shape.patch(dark, 12, 1, (u, v) => {
        const [x, z] = squared(u, 4)
        return [sign * 64 + 10 * x, height - 9 + 17 * v, 4 + 8 * z]
      })
    }
  }
  lookOf(looks, shape.count, simple ? 'leather' : 'hide')
  // The clasp.
  shape.patch(0xc99a4c, simple ? 10 : 36, 3, (u, v) => {
    const [x, y] = squared(u, 4)
    const r = [1, 1, 0.8, 0][Math.round(3 * v)], z = [0, 5, 7, 7][Math.round(3 * v)]
    return [x * 15 * r, height - 104 + y * 9 * r, front(height - 104) + 3 + z * (simple ? 1 : .68), 0.85 + 0.35 * v]
  })
  if (!simple) {
    // A rotating bar stands proud of the recessed plate within its old depth.
    shape.patch(0xe6b55e, 24, 3, (u, v) => {
      const [x, y] = squared(u, 3)
      const r = [1, 1, .84, 0][Math.round(3 * v)]
      return [x * 8 * r, 92 + y * 2.4 * r, front(92) + 7.5 + 2.5 * Math.min(1, v * 1.5)]
    })
    for (const sign of [-1, 1]) shape.patch(0xd7a352, 24, 8, (u, v) => {
      const r = 9 + 2.2 * Math.cos(tau * v)
      return [sign * 64 + r * Math.cos(tau * u), height + 12 + r * Math.sin(tau * u), 4 + 2.2 * Math.sin(tau * v)]
    })
  }
  lookOf(looks, shape.count, simple ? 'satin' : 'brass')
  // Its handle, from ring to ring over the middle.
  const top = THINGS.handbag.grip + 4
  shape.stroke(trimmed(trim, dark), [[-66, height - 14, 4], [-62, height + 18, 3], [-40, top - 8, 1], [0, top, 0], [40, top - 8, 1], [62, height + 18, 3], [66, height - 14, 4]],
    5.4, 0, simple ? 2 : 3, simple ? 5 : 7)
  lookOf(looks, shape.count, simple ? 'leather' : 'hide')
  if (simple) for (const s of [-1, 1]) shape.patch(0xc99a4c, 6, 1, (u, v) => {
    const [x, z] = squared(u, 2)
    return [s * 64 + 8 * x, height - 4 + 9 * v, 4 + 8 * z]
  })
  lookOf(looks, shape.count, 'satin')
  return { shape, looks }
}
/** A pale trim would make a white handle: only a dark or strong one is the leather's. */
function trimmed(trim, otherwise) {
  const c = new Color(trim)
  return Math.max(c.r, c.g, c.b) < 0.3 ? c : otherwise
}
/** A phone lying on its face (mm, its bottom's middle the origin, x along it): its case's back and the camera's bump. */
function phone({ accent }, lenses, simple) {
  const { length, width, height } = THINGS.phone
  const cover = shade(accent, 0.85)
  const shape = new Pattern(), looks = []
  const slab = (tint, at, half, tall, cols, power) => {
    const rings = [[0, 0], [0, 0.97], [0.3, 1], [0.75, 1], [1, 0.965], [1, 0]]
    shape.patch(tint, cols, rings.length - 1, (u, v) => {
      const [y, r] = rings[Math.round(v * (rings.length - 1))]
      const [x, z] = squared(u, power)
      const inset = (1 - r) * Math.min(...half)
      return [at[0] + (r ? x * (half[0] - inset) : 0), at[1] + y * tall, at[2] + (r ? z * (half[1] - inset) : 0), y < 0.5 ? 0.6 : 1]
    })
  }
  // On the full case leave the centre of the bottom rail open. The
  // socket flares into this rectangular opening and turns inwards.
  function shell() {
    const rail = [[0, 1.4], [.25, .6], [.75, .3], [1.25, 0], [6.75, 0], [7.25, .3], [7.75, .6], [8, 1.4]]
    const outline = inset => {
      const row = [[-75 + inset, -24.8]]
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2
        for (let j = 0; j <= 10; j++) {
          const t = a + j * Math.PI / 20
          row.push([(i === 0 || i === 3 ? -64 : 64) - (11 - inset) * Math.cos(t), (i < 2 ? -25.3 : 25.3) - (10.5 - inset) * Math.sin(t)])
        }
      }
      row.push([-75 + inset, 24.8])
      return row
    }
    const rows = rail.map(([y, inset]) => outline(inset).map(([x, z]) => [x, y, z]))
    const cols = rows[0].length - 1
    for (const [from, to, tint] of [[0, 2, 0x11151c], [5, 7, cover], [2, 5, 0x858d9a]]) {
      const plate = from === 0 || to === 7, steps = to - from + (plate ? 1 : 0)
      const points = rows.slice(from, to + 1)
      if (from === 0) points.unshift([[0, 0, 0]])
      if (to === 7) points.push([[0, 8, 0]])
      // Split the bevel from the flat metal at the openings.
      const railSteps = plate ? steps : 1
      shape.patch(tint, cols, railSteps, (u, v) => {
        const row = points[Math.round(railSteps * v) + (plate ? 0 : 1)]
        return row[Math.round(cols * u)] ?? row[0]
      })
      // Bridge the bottom rail above and below the openings.
      for (let k = 0; k < steps; k++) {
        if (!plate) {
          if (k === 1) continue
          shape.patch(tint, cols, 1, (u, v) => points[k + v][Math.round(cols * u)])
        }
        shape.patch(tint, 1, 1, (u, v) => points[k + v][(1 - u) * cols] ?? points[k + v][0])
      }
      if (to === 7) lookOf(looks, shape.count, 'satin')
    }
    // Cut one oblong socket and ten round speaker holes into adjacent
    // rectangles. Two coplanar rings keep the bevel off the flat rail.
    const opening = (centre, half, radius, straight, depth, cols) => {
      shape.patch(0x858d9a, cols, 3, (u, v) => {
        const a = tau * u, c = Math.cos(a), s = Math.sin(a)
        if (!v) {
          const scale = Math.max(Math.abs(c), Math.abs(s))
          return [-75, 4 + 2.75 * s / scale, centre + half * c / scale]
        }
        const r = radius + (1 - v) * .51
        return [v === 1 ? -74.8 : -75, 4 + r * s, centre + Math.sign(c) * straight + r * c]
      })
      shape.patch(0x080a11, cols, 2, (u, v) => {
        const c = Math.cos(tau * u)
        return [v ? depth : -74.8, 4 + (v === 1 ? 0 : radius * Math.sin(tau * u)), centre + (v === 1 ? 0 : Math.sign(c) * straight + radius * c)]
      })
    }
    opening(0, 8, 1.55, 3.15, -70, 32)
    slab(0x636468, [-72, 3.75, 0], [1.9, 3.2], .5, 12, 4)
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) opening(s * (9.68 + 3.36 * i), 1.68, .64, 0, -73, 16)
  }
  const centres = lenses === 3 ? [[-6,-6], [6,0], [-6,6]] : [[-6,-5], [6,5]]
  if (simple) {
    slab(cover, [0, 0, 0], [length / 2, width / 2], height, 16, 9)
    slab(0x2a2c33, [53, 8, -15], [15, 14], 1.6, 8, 5)
    for (const [x, z] of centres) slab(0x070b14, [53 + x, 9.6, -15 + z], [4.6, 4.6], .8, 6, 2)
    lookOf(looks, shape.count, 'leather')
    return { shape, looks }
  }

  slab(shade(accent, 1.4), [53, 7.95, -15], [15, 14], 1.3, 32, 5)
  slab(0x363840, [60, 9.24, -23], [2.65, 2.65], .08, 24, 2)
  slab(0xe4cfa8, [60, 9.32, -23], [2.35, 2.35], .08, 24, 2)
  slab(0xffedc3, [60, 9.4, -23], [1.7, 1.7], .04, 20, 2)
  slab(0x11151c, [63, 9.25, -5], [.8, .8], .04, 12, 2)
  shell()
  for (const x of [12, 31]) slab(0x999ca4, [x, 3, 35.5], [7, .5], 2, 20, 4)
  slab(0x999ca4, [23, 3, -35.5], [9, .5], 2, 20, 4)
  const optics = (tint, rings) => {
    for (const [x, z] of centres) shape.patch(tint, 32, rings.length - 1, (u, v) => {
      const [r, y, light = 1] = rings[Math.round(v * (rings.length - 1))]
      return [53 + x + r * Math.cos(tau * u), y, -15 + z + r * Math.sin(tau * u), light]
    })
  }
  optics(0x85909b, [[5.15, 9.2], [5, 9.5], [5, 10.1], [4.8, 10.4], [4.45, 10.4], [4.3, 10.2], [4.3, 9.25]])
  lookOf(looks, shape.count, 'alloy')
  // Recess the objective and aperture below the clear protective window.
  optics(0x0e111c, [[4.32, 10.14], [3.2, 10.14], [3, 9.85], [2.7, 9.95], [2.55, 9.6]])
  optics(0x233d55, [[2.55, 9.6], [2.42, 9.74], [2.1, 9.96, .45], [1.35, 10.03, .17], [1.18, 9.94, .025], [0, 9.94, .01]])
  lookOf(looks, shape.count, 'lens')
  optics(0xcce3ff, [[4.42, 10.25], [4.24, 10.4], [0, 10.4]])
  lookOf(looks, shape.count, 'glass')
  return { shape, looks }
}
const CREAM = 0xf0e6d0, WINE = 0x7a1d22, INK = 0x4a3a30, GOLD = 0xb98a3e

const menuText = 'Menu\nTomato soup 65\nGarden salad 85\nGrilled trout 145\nRoast chicken 125\nApple tart 55\nCoffee 30'

// Reuse the board's pen paths for crisp printed ink and the illuminated clock.
// Draw from the bottom left, as in the UVs. No system font or canvas required.
function print(width, height, paper, write) {
  const pixels = new Uint8Array(width * height * 4)
  const put = (x, y, colour) => {
    const i = 4 * (y * width + x)
    pixels[i] = colour >> 16
    pixels[i + 1] = colour >> 8
    pixels[i + 2] = colour
    pixels[i + 3] = 255
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, paper(x, y))
  const line = (x, y, end, top, radius, ink) => {
    const steps = Math.ceil(Math.hypot(end - x, top - y)) || 1
    for (let i = 0; i <= steps; i++) {
      const a = x + (end - x) * i / steps, b = y + (top - y) * i / steps
      for (let v = Math.max(0, Math.ceil(b - radius)); v <= b + radius && v < height; v++) {
        for (let u = Math.max(0, Math.ceil(a - radius)); u <= a + radius && u < width; u++) {
          if ((u - a) ** 2 + (v - b) ** 2 <= radius ** 2) put(u, v, ink)
        }
      }
    }
  }
  const label = (text, x, y, unit, room, align, ink) => {
    const { strokes, width } = chalkStrokes(chalkText(text))
    const size = Math.min(unit, room / (width || 1))
    x -= align * width * size
    for (const letter of strokes) for (const part of letter) {
      const path = flatten(part)
      for (let i = 1; i < path.length; i++) {
        const [a, b] = path[i - 1], [c, d] = path[i]
        line(x + size * a, y + size * b, x + size * c, y + size * d, Math.max(.8, size * .39), ink)
      }
    }
  }
  write(label, line)
  const map = new DataTexture(pixels, width, height)
  map.colorSpace = SRGBColorSpace
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

function card(text) {
  return print(512, 720, () => CREAM, (label, line) => {
    const [title, ...rows] = text.trim().split('\n')
    label(title, 256, 485, 8, 356, .5, WINE)
    line(74, 457, 438, 457, 1.7, GOLD)
    const pitch = Math.min(64, 360 / rows.length)
    rows.forEach((row, i) => {
      const price = row.trim().match(/\s+(\d+(?:[.,]\d+)?(?:\s*(?:kr|€))?)$/i)
      const y = 448 - (i + .75) * pitch, unit = Math.min(4.4, pitch / 11)
      label(price ? row.trim().slice(0, price.index) : row, 74, y, unit, price ? 270 : 364, 0, INK)
      if (price) label(price[1], 438, y, unit, 80, 1, WINE)
    })
  })
}

/** A table menu in its stand (mm): a card held upright in a walnut block, printed alike on both faces. */
function menu(shape, accent, simple, looks) {
  const box = (tint, w, h, d, x, y, z, lean = 0) => {
    // Six faces, each its own patch, so its edges stay sharp.
    const faces = [
      (a, b) => [a, b, 1], (a, b) => [-a, b, -1], (a, b) => [1, b, -a], (a, b) => [-1, b, a], (a, b) => [a, 1, -b], (a, b) => [a, -1, b],
    ]
    faces.forEach((face, i) => shape.patch(tint, 1, 1, (u, v) => {
      const [fx, fy, fz] = face(2 * u - 1, 2 * v - 1)
      const up = y + h / 2 + fy * h / 2
      return [x + fx * w / 2, up, z + fz * d / 2 - lean * up, [1, 1, 0.85, 0.85, simple ? 1.1 : 1, 0.5][i]]
    }))
  }
  box(accent, 112, 18, 34, 0, 0, 0)
  if (!simple) lookOf(looks, shape.count, 'grain')
  if (simple) box(CREAM, 98, 138, 2, 0, 14, 0)
  else {
    // Paper between the two bevelled jaws of a slotted block.
    for (const s of [-1, 1]) shape.patch(accent, 1, 3, (u, v) => {
      const [y, z] = [[18, 12], [20, 10], [20, 2], [18, 1]][Math.round(v * 3)]
      return [(u - .5) * 112 * s, y, z * s, .86 + .15 * v]
    })
    lookOf(looks, shape.count, 'grain')
    box(0xffffff, 98, 138, 2, 0, 14, 0)
    lookOf(looks, shape.count - 16, 'paper')
    lookOf(looks, shape.count, 'edge')
  }
  for (const s of [-1, 1]) {
    const line = (tint, w, h, x, y) => shape.patch(tint, 1, 1, (u, v) =>
      [s * (x + (u - 0.5) * w), y + (v - 0.5) * h, s * 1.5])
    // The house's frame and bow tie, a heading and lines of small print.
    for (const y of [24, 146]) line(GOLD, 84, 1.6, 0, y)
    for (const x of [-42, 42]) line(GOLD, 1.6, 122, x, 85)
    if (!simple) {
      // Gather the two wings behind a rounded knot.
      for (const t of [-1, 1]) shape.patch(WINE, 14, 5, (u, v) => {
        const a = tau * u, crease = Math.cos(3 * a) * (1 - v)
        return [s * t * (1 + 12 * v), 131 + (2 + 5 * v) * Math.sin(a), s * (3 + 1.5 * Math.cos(a) + .5 * crease), .83 + .25 * crease]
      })
      shape.patch(WINE, 12, 6, (u, v) => {
        const round = 1 - .13 * Math.abs(2 * v - 1) ** 4
        return [5 * v - 2.5, 131 + 3.2 * round * Math.sin(tau * u), s * (3.4 + 2.3 * round * Math.cos(tau * u)), 1.2]
      })
      continue
    }
    for (const t of [-1, 1]) shape.patch(WINE, 1, 1, (u, v) => [s * (t * 13 * u), 131 + (2 * v - 1) * (1.6 + 5.4 * u), s * 1.6])
    line(INK, 44, 4, 0, 114)
    for (let i = 0; i < 7; i += simple ? 2 : 1) {
      const w = [34, 41, 28, 38, 45, 31, 36][i], y = 102 - 10.5 * i
      line(INK, w, 2.2, -33 + w / 2, y)
      line(WINE, 9, 2.2, 30, y)
    }
  }
}

/** A stoneware bowl (mm), 120 across. */
function bowl(shape, tint, compact) {
  const profile = [[0, 0], [31, 0], [33, 3], [45, 11], [56, 27], [60, 40], [59, 42.5], [56.5, 42], [52, 28], [40, 14], [0, 11]]
  shape.patch(tint, compact ? 16 : 96, profile.length - 1, (u, v) => {
    const i = Math.round(v * (profile.length - 1)), [r, y] = profile[i]
    return [r * Math.cos(tau * u), y, -r * Math.sin(tau * u), i > 7 ? 0.7 : 0.75 + 0.25 * y / 42]
  })
}
/** A linen napkin folded in four, a wine stripe along its edge: the leaves lie a little open. */
function napkin(shape, accent, simple) {
  // Millimetres across, with a narrow step at each edge of the stripe: woven in, not painted over.
  const cuts = simple ? [-61, -20, 15, 37.7, 38.4, 48.7, 49.4, 55, 61] : [-61, -45, -30, -15, 0, 14, 27, 37.7, 38.4, 48.7, 49.4, 61 * 6 / 7, 61]
  const cols = cuts.length - 1
  for (let leaf = 0; leaf < 3; leaf++) {
    const from = shape.count, skew = 0.03 * (leaf - 1)
    const sheet = (u, v) => {
      const s = cuts[Math.round(u * cols)] / 61, t = 2 * v - 1
      const x = 61 * s, z = 61 * t
      // Loose at the open corner, pressed along the folds, its rim down on the leaf under it.
      const loose = Math.max(0, s + t) ** 2 * (0.6 + 0.9 * leaf), rim = Math.max(Math.abs(s), Math.abs(t)) === 1
      return [x * Math.cos(skew) - z * Math.sin(skew), rim ? 2.1 * leaf + loose * 0.6 : 2.1 * leaf + 2.2 + loose, x * Math.sin(skew) + z * Math.cos(skew), 0.84 + 0.06 * leaf]
    }
    shape.patch(accent, cols, simple ? 4 : 8, sheet)
    if (!simple) for (let side = 0; side < 4; side++) {
      shape.patch(accent, side < 2 ? cols : 36, 4, (u, v) => {
        const [x, y, z] = side < 2 ? sheet(u, side) : sheet(side - 2, u)
        const roll = 1 - .006 * Math.sin(Math.PI * v)
        return [x * roll, y + v * 1.25, z * roll, .54 + .23 * v]
      })
    }
    const stripe = new Color(WINE)
    shape.tone(from, (x, _y, z, colour) => {
      const across = x * Math.cos(skew) + z * Math.sin(skew)
      if (across > 38.05 && across < 49.05) colour.lerp(stripe, 0.8)
    })
  }
}
function umbrellaShape(outfit, simple) {
  const { length, crook, end, shaft, neck } = UMBRELLA
  const shape = new Pattern(), looks = []
  const cloth = new Color(outfit.accent)
  // Rings measured down the shaft. Turn the cloth in at each end. The
  // free selvages spiral sharply below the rib tips and flatten at the tie.
  const rings = simple ? [[0, 7], [9, 18], [68, 25], [136, 21], [165, 21], [211, 24], [464, 12], [506, 3]]
    : [[0, 6], [3, 10], [10, 14], [18, 16], [27, 18], [41, 20], [58, 22], [83, 24],
      [108, 24], [129, 22], [141, 20], [144, 20], [160, 20], [163, 20], [178, 22],
      [204, 24], [241, 23], [278, 22], [324, 21], [366, 19], [408, 17], [452, 14], [486, 10], [499, 8], [505, 7], [506, 3]]
  const folds = 6, top = -88, low = 46 - length
  const turn = d => 1.65 * (1 - Math.exp(-d / 68)) + .0018 * d
  const cols = folds * (simple ? 3 : 10)
  shape.patch(cloth, cols, rings.length - 1, (u, v) => {
    const [d, radius] = rings[Math.round(v * (rings.length - 1))]
    const a = tau * u + turn(d), i = Math.round(u * cols) % 10
    const fold = simple ? Math.cos(tau * folds * u) : [-1, -.6, 0, .35, .59, .78, .92, 1, .9, -.88][i]
    const open = Math.min(1, d / 18, Math.abs(d - 152) / 34, (506 - d) / 45)
    const r = radius * (1 + .16 * fold * open)
    return [r * Math.cos(a), top - d, r * Math.sin(a), .86 + .38 * fold * open]
  })
  // Preserve the measured width and depth at the grip for existing mounts.
  for (const [axis, half] of [[0, simple ? 27.59962 : 27.51347], [2, simple ? 26.08854 : 26.37807]]) {
    let edge = 0
    for (let i = axis; i < shape.position.length; i += 3) edge = Math.max(edge, Math.abs(shape.position[i]))
    for (let i = axis; i < shape.position.length; i += 3) shape.position[i] *= half / (1000 * edge)
  }
  if (!simple) {
    // The tongue overlaps the strap on the front, just under the stud.
    shape.patch(shade(outfit.accent, 1.55), 44, 5, (u, v) => {
      const [y, radius] = [[-9, 18], [-9, 21], [-8, 21.6], [8, 21.6], [9, 21], [9, 18]][Math.round(v * 5)]
      const a = .66 + (tau + .8) * u, r = radius + 1.1 * u
      return [r * Math.cos(a), top - 152 + y, r * Math.sin(a), .8 + .26 * u]
    })
  }
  lookOf(looks, shape.count, 'satin')
  shape.stroke(0x8f9298, [[0, top + 4, 0], [0, (top + low) / 2, 0], [0, low, 0]], shaft * .7, 0, 1, 6)
  shape.stroke(0x9a9da3, [[0, low + 4, 0], [0, 8 - length, 0], [0, -length, 0]], 4, 0, 2, 6)
  const studStart = shape.count
  if (!simple) {
    shape.patch(0xb7a990, 16, 4, (u, v) => {
      const [r, out] = [[4, 21], [4, 23], [3.5, 23.8], [2.4, 24], [0, 24.2]][Math.round(4 * v)]
      const x = r * Math.cos(tau * u)
      return [out * .4 + x * .9165, top - 152 + r * Math.sin(tau * u), out * .9165 - x * .4]
    })
    shape.patch(0x82858a, 20, 3, (u, v) => {
      const r = [4, 6, 6, 4][Math.round(3 * v)]
      return [r * Math.cos(tau * u), -length + v * 15, r * Math.sin(tau * u)]
    })
    shape.patch(0x82858a, 20, 1, (u, v) => [4 * v * Math.cos(tau * u), -length, 4 * v * Math.sin(tau * u)])
    lookOf(looks, shape.count, 'alloy')
  }
  const tipStart = shape.count
  const wood = simple ? 0x5a3218 : 0x784226
  if (!simple) for (let i = 0; i < folds; i++) {
    const a = tau * (i + .8) / folds
    shape.patch(wood, 9, 5, (u, v) => {
      const [d, r] = [[-10, 0], [-9, 2.4], [-7, 3], [0, 3], [6, 2.6], [12, 1.5]][Math.round(v * 5)]
      const x = 11 + .16 * d + r * Math.cos(tau * u), z = r * Math.sin(tau * u)
      return [x * Math.cos(a) - z * Math.sin(a), top - d, x * Math.sin(a) + z * Math.cos(a)]
    })
  }
  const bow = Array.from({ length: 7 }, (_, i) => {
    const a = Math.PI * (1 - i / 6)
    return [crook * (1 + Math.cos(a)), neck + crook * Math.sin(a), 0]
  })
  shape.stroke(wood, [[0, top - 4, 0], [0, -20, 0], [0, 10, 0], ...bow, [2 * crook, neck - end, 0]], 8.5, 0, simple ? 2 : 3, simple ? 6 : 10)
  if (!simple) {
    // Match the exact last ring of the curved path, including its rotated frame.
    const start = shape.count - 11
    shape.patch(wood, 10, 1, (u, v) => {
      const i = 3 * (start + Math.round(10 * u))
      return v ? shape.position.slice(i, i + 3).map(p => 1000 * p) : [2 * crook, neck - end, 0]
    })
  }
  lookOf(looks, shape.count, 'leather')
  return { shape, looks, rings, cols, folds, tipStart, studStart }
}

// The canopy hangs tip down. Measure along a rib from the ferrule toward the
// handle. Its arc stays 506 mm long as the runner pushes the ribs out.
function canopy(open) {
  const bend = .73 * open, angle = 1.49 * open
  return distance => {
    const half = .5 * bend * distance / 506, chord = half ? distance * Math.sin(half) / half : distance
    return [4 + chord * Math.sin(angle - half), -594 + chord * Math.cos(angle - half)]
  }
}

// The braces run from a sliding collar to fixed points on the ribs. Draw
// these only while opening. The folded prop pays for neither mesh nor buffers.
function umbrellaFrame(folds, simple, rings, cols) {
  // Follow the same polygon edges even at low detail. A smooth arc here
  // would poke through the longer straight segments of the mobile shade.
  const up = new Vector3(0, 1, 0), dir = new Vector3(), joint = new Object3D()
  const frame = new InstancedMesh(new CylinderGeometry(1, 1, 1, simple ? 3 : 5),
    new MeshStandardMaterial({ color: 0x68676a, roughness: .38, metalness: .7 }), folds * rings.length + 1)
  frame.name = 'Ribs'
  const join = rings.findIndex(([d]) => d >= 303.6)
  const from = rings[join - 1][0], along = (303.6 - from) / (rings[join][0] - from)
  let i
  function rod(a, b, radius) {
    dir.subVectors(b, a)
    joint.position.lerpVectors(a, b, .5)
    joint.scale.set(radius, dir.length(), radius)
    joint.quaternion.setFromUnitVectors(up, dir.normalize())
    joint.updateMatrix()
    frame.setMatrixAt(i++, joint.matrix)
  }
  const ends = rings.map(() => new Vector3()), collar = new Vector3(), pin = new Vector3()
  return { frame, move(p) {
    i = 0
    for (let n = 0; n < folds; n++) {
      for (const [k, end] of ends.entries()) {
        end.fromBufferAttribute(p, k * (cols + 1) + n * cols / folds)
        const inside = 1 - .0028 / Math.hypot(end.x, end.z)
        end.set(end.x * inside, end.y + .0021, end.z * inside)
        if (k) rod(ends[k - 1], end, .0014)
      }
      // Pin the brace 202.4 mm along a rib. The fixed length of the
      // brace determines where the collar slides on the shaft.
      pin.lerpVectors(ends[join - 1], ends[join], along)
      collar.set(0, pin.y + Math.sqrt(.238 ** 2 - pin.x ** 2 - pin.z ** 2), 0)
      rod(collar, pin, .0017)
    }
    pin.copy(collar)
    rod(collar.setY(collar.y - .009), pin.setY(pin.y + .009), .008)
    frame.instanceMatrix.needsUpdate = true
    frame.boundingSphere = frame.boundingBox = null
  } }
}

/** Open a generated or reloaded umbrella around its shaft, from 0 to 1. Reset before export. */
export function umbrellaMotion(root) {
  const umbrella = root.getObjectByName('umbrella')
  if (!umbrella) return null
  const meshes = []
  umbrella.traverse(node => { if (node.isMesh) meshes.push(node) })
  // GLTFLoader splits this mesh by finish. All the primitives retain the
  // same vertex order. Keep the original buffers untouched for reset.
  const satin = meshes.find(mesh => [mesh.material].flat().some(m => m.name === 'satin'))
  if (!satin) return null
  const { position, color } = satin.geometry.attributes
  const simple = !meshes.some(mesh => [mesh.material].flat().some(m => m.name === 'alloy'))
  const { shape, rings, cols, folds, tipStart, studStart } = umbrellaShape({ accent: 0 }, simple)
  if (shape.count !== position.count) return null
  const moving = shape.geometry(), p = moving.attributes.position, tint = moving.attributes.color
  const originals = meshes.map(mesh => mesh.geometry)
  const posed = originals.map(source => {
    const g = new BufferGeometry()
    g.setIndex(source.index.clone())
    for (const { start, count, materialIndex } of source.groups) g.addGroup(start, count, materialIndex)
    for (const [name, attr] of Object.entries(moving.attributes)) g.setAttribute(name, attr)
    return g
  })
  const { frame, move } = umbrellaFrame(folds, simple, rings, cols)
  const rest = new Vector3(), point = new Vector3()
  const dye = new Vector3().fromBufferAttribute(color, 0), white = new Vector3(1, 1, 1)
  const button = new Vector3(.009, -.24, .02062)
  function reset() {
    frame.removeFromParent()
    meshes.forEach((mesh, i) => { mesh.geometry = originals[i] })
  }
  function set(open) {
    if (!Number.isFinite(open) || open < 0 || open > 1) throw RangeError('Expected opening from 0 to 1')
    if (!open) return reset()
    if (!frame.parent) umbrella.add(frame)
    const rib = canopy(open), loose = Math.min(1, open * 5)
    p.copyArray(position.array)
    tint.copyArray(color.array)
    // Let out the spiral pleats before tension pulls the panels straight
    // between adjacent ribs. The middle of each hem draws in a little.
    for (const [row, [d]] of rings.entries()) {
      const [radius, y] = rib(506 - d)
      for (let j = 0; j <= cols; j++) {
        const i = row * (cols + 1) + j, panel = folds * j / cols, u = panel % 1
        const a = tau * (Math.floor(panel) + .8) / folds, b = a + tau / folds
        const slack = 4 * u * (1 - u), r = radius * (1 - .04 * slack * (1 - d / 506) ** 8)
        rest.fromBufferAttribute(position, i)
        const x = r * ((1 - u) * Math.cos(a) + u * Math.cos(b)), z = r * ((1 - u) * Math.sin(a) + u * Math.sin(b))
        const extra = (1 - open) * (3 + 9 * slack + 31 * (1 - loose)) * (1 - d / 506), angle = tau * (panel + .8) / folds
        point.set(x + extra * Math.cos(angle), y + slack * (1 - d / 506) * open * 8, z + extra * Math.sin(angle))
        point.multiplyScalar(.001).lerp(rest, 1 - loose)
        p.setXYZ(i, point.x, point.y, point.z)
        point.copy(dye).multiplyScalar(1.16 - .09 * slack).min(white).lerp(rest.fromBufferAttribute(color, i), 1 - loose)
        tint.setXYZ(i, point.x, point.y, point.z)
      }
    }
    if (!simple) {
      // The tie unbuttons and trails from one seam. The button goes with it.
      const [radius, y] = rib(354), a = tau * .8 / folds, r = radius + (1 - open) * 3 * 354 / 506
      const tie = rings.length * (cols + 1)
      for (let i = tie; i < tie + 6 * 45; i++) {
        const u = (i - tie) % 45 / 44, v = Math.floor((i - tie) / 45)
        const x = r + [0, 3, 3.6, 3.6, 3, 0][v] + 9 * Math.sin(5 * u), z = [-9, -9, -8, 8, 9, 9][v]
        point.set(x * Math.cos(a) - z * Math.sin(a), y - 113 * u, x * Math.sin(a) + z * Math.cos(a)).multiplyScalar(.001)
        point.lerp(rest.fromBufferAttribute(position, i), 1 - loose)
        p.setXYZ(i, point.x, point.y, point.z)
      }
      for (let i = studStart; i < studStart + 17 * 5; i++) {
        rest.fromBufferAttribute(position, i)
        point.set((r - 5) * Math.cos(a), y - 104, (r - 3) * Math.sin(a)).multiplyScalar(.001)
        point.sub(button).multiplyScalar(loose).add(rest)
        p.setXYZ(i, point.x, point.y, point.z)
      }
      const [edge, h] = rib(506)
      for (let n = 0; n < folds; n++) {
        const a = tau * (n + .8) / folds
        for (let i = tipStart + 60 * n; i < tipStart + 60 * (n + 1); i++) {
          rest.fromBufferAttribute(position, i)
          const out = (edge - 11 + (3 + 31 * (1 - loose)) * (1 - open)) * loose * .001
          p.setXYZ(i, rest.x + out * Math.cos(a), rest.y + (h + 88) * loose * .001, rest.z + out * Math.sin(a))
        }
      }
    }
    move(p)
    shape.normals(moving)
    p.needsUpdate = tint.needsUpdate = true
    meshes.forEach((mesh, i) => {
      mesh.geometry = posed[i]
      mesh.geometry.boundingSphere = mesh.geometry.boundingBox = null
    })
  }
  return { set, reset, dispose() {
    reset()
    for (const g of posed) g.dispose()
    frame.geometry.dispose()
    frame.material.dispose()
  } }
}

function roundRect(w, h, r) {
  const s = new Shape(), x = w / 2 - r, y = h / 2 - r;
  s.moveTo(-x, -h / 2); s.lineTo(x, -h / 2); s.absarc(x, -y, r, -Math.PI / 2, 0, false);
  s.lineTo(w / 2, y); s.absarc(x, y, r, 0, Math.PI / 2, false);
  s.lineTo(-x, h / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w / 2, -y); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// A neutral example of a lit portrait display, with a fixed time.
function lockScreen(simple) {
  const scale = simple ? 1 : 3
  return print(90 * scale, 192 * scale, (x, y) => {
    const t = y / (192 * scale), wave = Math.sin(.042 * x / scale + 4 * t)
    const light = Math.round(68 * (1 - t))
    return t < .32 + .13 * wave ? 0x182444 + light * 0x0102 : 0x23356e + light * 0x020201
  }, (label, line) => {
    label('19:42', 45 * scale, 135 * scale, 2.5 * scale, 70 * scale, .5, 0xffffff)
    line(32 * scale, 6 * scale, 58 * scale, 6 * scale, scale, 0xffffff)
  })
}

// Lunden's bezel and rounded screen in the bar's face-down phone frame.
// Portrait up is +X towards the camera island.
function display(simple, screen) {
  const w = .067, h = .145
  const g = new ShapeGeometry(roundRect(w, h, .009), simple ? 2 : 4)
  const { position, uv } = g.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + position.getX(i) / w, .5 + position.getY(i) / h)
  g.rotateZ(-Math.PI / 2).rotateX(Math.PI / 2).translate(0, -.0002, 0)
  const Panel = simple ? MeshStandardMaterial : MeshPhysicalMaterial
  const face = new Mesh(g, new Panel({
    ...!simple && { clearcoat: 1, clearcoatRoughness: .035 },
    color: 0x040507, roughness: .12, emissive: screen ? 0xffffff : 0, emissiveMap: screen
  }))
  face.name = 'Screen'
  return face
}

const palette = { wine: WINE, navy: 0x1e2c44, linen: 0xf4f1e8, sky: 0x7fb3d5, ochre: 0xf7dc6f }
const original = { umbrella: 0x15171c, handbag: 0x783c28, scarf: WINE, coat: 0x2c3e50, blazer: 0x26304a,
  phone: 0x2b2e33, menu: 0x5a3520, bowl: 0x2f4a4c, napkin: CREAM }

function pattern(item, accent, simple, lenses) {
  const outfit = { accent, trim: 0x281e19 }
  if (item === 'umbrella') return umbrellaShape(outfit, simple)
  if (item === 'handbag') return handbag(outfit, simple)
  if (item === 'phone') return phone(outfit, lenses, simple)
  const shape = new Pattern(), looks = []
  if (item === 'bowl') bowl(shape, accent, simple)
  if (item === 'menu') menu(shape, accent, simple, looks)
  if (item === 'napkin') napkin(shape, accent, simple)
  lookOf(looks, shape.count, { bowl: 'stoneware', napkin: simple ? 'linen' : 'weave', menu: 'walnut' }[item])
  return { shape, looks }
}

function surface(name, material, maps) {
  const roughness = { edge: .9, paper: .9, hide: .46, weave: .84, grain: .4, brass: .23, lens: .06, alloy: .24, leather: .46, trim: .62, wool: .91, satin: .31, stoneware: .25, linen: .84, walnut: .6 }[name]
  const relief = material === 'natural' ? maps?.roughnessMap : null
  return new MeshStandardMaterial({ name, vertexColors: true, side: DoubleSide,
    metalness: name === 'brass' || name === 'alloy' ? .9 : 0,
    roughness: material === 'matte' ? .95 : material === 'polished' ? .18 : maps ? 1 : roughness,
    map: maps?.map ?? null, roughnessMap: relief ?? null, metalnessMap: relief ?? null })
}

function finish({ shape, looks }, material, text) {
  const geometry = shape.geometry()
  const names = [...new Set(looks)]
  const detail = { hide: hideDetail, grain: lacquerDetail, weave: linenDetail }
  if (names.some(name => detail[name])) {
    const uv = []
    for (let i = 0; i < shape.count; i++) {
      const [x, y, z] = shape.position.slice(i * 3, i * 3 + 3)
      if (looks[i] === 'grain') uv.push((x + z) / .12, (y + z) / .04)
      else uv.push((x + z * .4) / .032, (y + z) / .032)
    }
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  }
  const materials = names.map(name => {
    if (name === 'glass') return new MeshPhysicalMaterial({ name, vertexColors: true, transparent: true, opacity: .115, roughness: .035, depthWrite: false, side: DoubleSide })
    if (name !== 'paper') return surface(name, material, detail[name]?.(128))
    const { uv } = geometry.attributes
    for (const [i, look] of looks.entries()) if (look === 'paper') {
      const [x, y, z] = shape.position.slice(i * 3, i * 3 + 3)
      uv.setXY(i, .5 + Math.sign(z) * x / .098, (y - .014) / .138)
    }
    return surface(name, material, { map: card(text) })
  })
  // Each patch has a single finish. Split at the original cloth changes.
  for (let start = 0, end; start < shape.index.length; start = end) {
    const name = looks[shape.index[start]]
    end = start + 3
    while (end < shape.index.length && looks[shape.index[end]] === name) end += 3
    geometry.addGroup(start, end - start, names.indexOf(name))
  }
  return new Mesh(geometry, materials.length === 1 ? materials[0] : materials)
}

/** Cloth with its nap or weave, and how large that is. */
const cloths = { coat: ['pile', 1], scarf: ['knit', .4], blazer: ['twill', 1] }

/** The coat, scarf or blazer in the grip's own frame. */
function garment(pivot, item, accent, material, { size, ...way }) {
  const dye = by => shade(accent, by)
  const { parts, ends } = item === 'coat'
    ? coatCut({ cloth: dye(.75), under: dye(.6), lining: shade(0x281e19, 1.5), button: 0x1c1613, label: shade(CREAM, .6) }, way)
    : item === 'blazer' ? laidJacketCut({ cloth: dye(1), under: dye(.82), lining: shade(0x281e19, 1.5), button: 0x1c1613 }, way)
    : scarfCut({ cloth: dye(1.05), stripe: dye(.6).lerp(new Color(CREAM), .55) }, way)
  // Only hanging cloth is free to swing, from the point that holds it.
  const swing = way.hanging && ends.map(end => clothPanel(pivot, 'ribbon', new Vector3(), { tip: new Vector3(...end).applyMatrix4(cutFrame).divideScalar(1000) }))
  for (const [look, shape] of Object.entries(parts)) {
    const { geometry, sway } = shape.skin(), mesh = new Mesh(geometry, surface(look, material))
    mesh.name = look === 'wool' ? item : 'Trim'
    if (look === 'wool' && !way.simple) {
      const { name, roughness } = mesh.material
      // The nap catches light in the cloth's own colour. Wool has no mirror
      // along its cut edges.
      mesh.material = new MeshPhysicalMaterial({ name, roughness, vertexColors: true, side: DoubleSide,
        specularIntensity: .4, sheen: .2, sheenColor: new Color(accent).lerp(new Color(0xffffff), .12), sheenRoughness: .6 })
      // Weave it from the hem on a seat, where the cloth goes round the far fold.
      const turned = !way.hanging && item !== 'blazer', [weave, scale] = cloths[item]
      if (turned) geometry.rotateZ(Math.PI)
      textile(mesh, weave, size * scale)
      if (turned) geometry.rotateZ(Math.PI)
    }
    geometry.applyMatrix4(cutFrame)
    if (swing) sway.forEach(([end, weight], i) => swing[end - 1](mesh, i, weight))
    pivot.add(mesh)
  }
}

export function belongings({
  item = 'handbag', colour = 'original', material = 'natural', size = 1, detail = 'high',
  hanging = 'yes', fit = 'original', backThickness = .13, backLean = 8, behind = 0, face = 'down', lenses = 2, text = menuText, lit = 'no'
} = {}, { screen = null } = {}) {
  if (!Object.hasOwn(original, item) || !(colour === 'original' || Object.hasOwn(palette, colour)) ||
      !['natural','matte','polished'].includes(material) || !['high','low'].includes(detail) ||
      !['original','adult'].includes(fit) ||
      typeof text !== 'string' || text.length > 200 || !['yes','no'].includes(lit) ||
      !['yes','no'].includes(hanging) || !['up','down'].includes(face) || ![2,3].includes(lenses) ||
      ![[backThickness, .03, .3], [backLean, 0, 20], [behind, 0, .2]].every(([v, least, most]) => Number.isFinite(v) && v >= least && v <= most) ||
      !Number.isFinite(size) || size < .65 || size > 1.35 || screen && !screen.isTexture) throw RangeError('Check belongings options')
  const simple = detail === 'low'
  const accent = palette[colour] ?? original[item]
  const root = new Group(), pivot = new Group()
  root.name = 'Belongings'
  pivot.name = 'Grip'
  root.add(pivot)
  pivot.scale.setScalar(size)
  const cloth = Object.hasOwn(cloths, item)
  const mesh = cloth ? null : finish(pattern(item, accent, simple, lenses), material, text)
  if (cloth) garment(pivot, item, accent, material, { size, simple, adult: fit === 'adult', hanging: hanging === 'yes' && item !== 'blazer',
    thick: 1000 * backThickness, lean: backLean, behind: 1000 * behind })
  else {
    mesh.name = item
    pivot.add(mesh)
  }
  if (item === 'phone') {
    mesh.add(display(simple, screen ?? (lit === 'yes' ? lockScreen(simple) : null)))
    if (face === 'up') {
      pivot.rotation.x = Math.PI
      pivot.rotation.z = -Math.atan2(.0024, .137)
    }
  }
  if (item === 'umbrella') {
    mesh.position.set(-.027, -.0525, 0)
    if (hanging === 'no') pivot.rotation.x = Math.PI / 2
  }
  if (item === 'handbag') mesh.position.y = -.244
  if (cloth && (hanging === 'yes' || item === 'blazer')) pivot.rotation.z = -Math.PI / 2
  const box = new Box3().setFromObject(root, true)
  box.getCenter(pivot.position).negate()
  pivot.position.y = -box.min.y
  root.updateMatrixWorld(true)
  return { root, pivot }
}
