import { Color, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'
import { lattice, noise, textileTangents } from './finishes.ts'

// Signs of use for furniture that is looked after. Each function takes one
// part's geometry and material. The finish's own detail stays underneath.
// Low detail gets vertex colours alone. Patterns are fixed, so a model repeats.
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, n) => { const t = Math.min(1, Math.max(0, (n - a) / (b - a))); return t * t * (3 - 2 * t) }
const bell = x => Math.exp(-x * x)
// Out and back again, so that a pattern without a period meets itself.
const mirror = u => 1 - Math.abs(2 * (u - Math.floor(u)) - 1)

function pixels(width, height, at) {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    at(i / 4).forEach((value, c) => { data[i + c] = Math.round(255 * Math.min(1, Math.max(0, value))) })
    data[i + 3] = 255
  }
  return data
}

function texture(data, width, height) {
  return Object.assign(new DataTexture(data, width, height), {
    wrapS: RepeatWrapping, wrapT: RepeatWrapping, generateMipmaps: true, minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter, anisotropy: 4, needsUpdate: true
  })
}

// Read one channel between the pixels of a finish that repeats.
function reader(map, channel, plain) {
  if (!map) return () => plain
  const { data, width, height } = map.image
  const at = (x, y) => data[((y + height) % height * width + (x + width) % width) * 4 + channel] / 255
  return (u, v) => {
    const x = (u - Math.floor(u)) * width - .5, y = (v - Math.floor(v)) * height - .5
    const i = Math.floor(x), j = Math.floor(y)
    return mix(mix(at(i, j), at(i + 1, j), x - i), mix(at(i, j + 1), at(i + 1, j + 1), x - i), y - j)
  }
}

// Slow swells in random directions. Value noise would show its grid in a highlight.
function swell(random, longest, shortest) {
  const waves = Array.from({ length: 12 }, () => {
    const a = 2 * Math.PI * random(), k = 2 * Math.PI / mix(longest, shortest, random())
    return [k * Math.cos(a), k * Math.sin(a), 2 * Math.PI * random()]
  })
  return (x, y) => waves.reduce((sum, [kx, ky, phase]) => sum + Math.sin(kx * x + ky * y + phase), 0) / waves.length
}

// Rows of the same furniture share the painted pixels. Each still owns its textures.
const painted = new Map()

// Replace a finish's maps. place finds the finish under each pixel. pattern
// gives the change of shade and roughness there, how much a bare spot loses its
// red, and an optional relief. A lift above 1 leaves room for lighter spots
// without changing the rest.
function repaint(material, [width, height], wear, place, pattern, lift = 1) {
  const key = [pattern.name, material.name, wear].join()
  let sheets = painted.get(key)
  if (!sheets) {
    const shade = reader(material.map, 0, 1), rough = reader(material.roughnessMap, 1, 1)
    const { worn, relief } = pattern(width, height), color = new Float32Array(width * height), finish = color.slice(), pale = color.slice()
    for (let i = 0; i < color.length; i++) {
      const u = (i % width + .5) / width, v = (Math.floor(i / width) + .5) / height, at = place(u, v)
      const [s, r, bare = 0] = worn(i, u, v)
      color[i] = (shade(...at) + wear * s) / lift
      pale[i] = color[i] + wear * bare / lift
      finish[i] = material.roughness * rough(...at) + wear * r
    }
    sheets = [pixels(width, height, i => [color[i], pale[i], pale[i]]), pixels(width, height, i => [1, finish[i], 1])]
    if (relief) {
      const n = new Vector3()
      const pick = (x, y) => wear * relief[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]
      sheets.push(pixels(width, height, i => {
        const x = i % width, y = Math.floor(i / width)
        n.set(pick(x - 1, y) - pick(x + 1, y), pick(x, y - 1) - pick(x, y + 1), 1).normalize()
        return [.5 + .5 * n.x, .5 + .5 * n.y, .5 + .5 * n.z]
      }))
    }
    if (painted.size > 7) painted.delete(painted.keys().next().value)
    painted.set(key, sheets)
  }
  const [map, roughnessMap, normalMap] = sheets.map(data => texture(data, width, height))
  map.colorSpace = SRGBColorSpace
  material.color.multiplyScalar(1 / new Color().setRGB(1 / lift, 0, 0, SRGBColorSpace).r)
  Object.assign(material, { map, roughnessMap, metalnessMap: roughnessMap, roughness: 1 }, normalMap && { normalMap })
}

// Soft-edged marks on a sheet that joins up along the wrapped sides. Sizes are
// millimetres. A mark thinner than a pixel becomes fainter, not wider.
function marks(width, height, size, wrap, list) {
  const sheet = new Float32Array(width * height), [mx, my] = [size[0] / width, size[1] / height]
  for (const { x, y, angle, length, thick, depth, bow = 0 } of list) {
    const dx = Math.cos(angle), dy = Math.sin(angle), wide = Math.max(thick, (mx + my) / 2), side = 2 * wide + Math.abs(bow)
    const rx = Math.abs(dx) * length / 2 + side, ry = Math.abs(dy) * length / 2 + side
    for (let j = Math.floor((y - ry) / my); j <= (y + ry) / my; j++) for (let i = Math.floor((x - rx) / mx); i <= (x + rx) / mx; i++) {
      if (!wrap[0] && (i < 0 || i >= width) || !wrap[1] && (j < 0 || j >= height)) continue
      const px = (i + .5) * mx - x, py = (j + .5) * my - y, along = 2 * (px * dx + py * dy) / length
      if (Math.abs(along) > 1) continue
      const off = (px * dy - py * dx + bow * (1 - along * along)) / wide * 1.4
      const k = (j % height + height) % height * width + (i % width + width) % width
      sheet[k] = Math.max(sheet[k], depth * thick / wide * (1 - smooth(.3, 1, Math.abs(along))) * bell(off))
    }
  }
  return sheet
}

// The seat's cover from the middle to the lower edge, in metres.
const COVER = .28
// Sat in at the middle, a little to the back, and rubbed along the roll.
function seatAreas() {
  const random = noise(7801), blot = lattice(7, random), fine = lattice(61, random), sway = swell(random, .2, .07)
  return (u, v) => {
    const x = (u - .5) * 2 * COVER, z = (.5 - v) * 2 * COVER, d = Math.hypot(x, z) || 1e-9
    return [
      bell(Math.hypot(x / .115, (z + .008) / .1) ** 1.5) * (1 + 1.2 * sway(x, z)),
      bell((d - .188) / .022) * (.62 + .38 * z / d) * smooth(.2, .9, .65 * blot(2 * u, 2 * v) + .35 * fine(u, v) + .1),
    ]
  }
}

function satLeather(width, height) {
  const areas = seatAreas(), random = noise(7804), size = 2000 * COVER
  const polar = (a, r, rest) => ({ x: size / 2 + r * Math.cos(a), y: size / 2 + r * Math.sin(a), ...rest })
  const nicks = marks(width, height, [size, size], [false, false], Array.from({ length: 24 }, () =>
    polar(7 * random(), 1000 * mix(.05, .19, Math.sqrt(random())),
      { angle: 7 * random(), length: 8 + 30 * random() ** 2, thick: .6, depth: .4 + .6 * random(), bow: 3 * (random() - .5) })))
  // Short puckers where the leather is drawn over the roll to the nails, and
  // sheaves of fine wrinkles around the place where people sit.
  const puckers = marks(width, height, [size, size], [false, false], Array.from({ length: 60 }, (_, k) => {
    const a = (k + 2 * random()) / 60 * 2 * Math.PI, length = 24 + 55 * random()
    return polar(a, 225 - length / 2, { angle: a + .4 * (random() - .5), length, thick: 3 + 3 * random(), depth: .1 + .6 * random() ** 2, bow: 5 * (random() - .5) })
  }))
  const wrinkles = marks(width, height, [size, size], [false, false], Array.from({ length: 9 }, (_, k) => {
    const a = (k + random()) / 9 * 2 * Math.PI, r = 85 + 60 * random(), angle = a + Math.PI / 2 + 1.2 * (random() - .5), bow = 7 * (random() - .5)
    return Array.from({ length: 4 }, (_, n) => polar(a + .3 * (random() - .5), r + 9 * n + 6 * random(),
      { angle: angle + .5 * (random() - .5), length: 18 + 45 * random(), thick: 1.6, depth: .15 + .5 * random(), bow }))
  }).flat())
  // The stuffing has settled unevenly, which bends the highlights.
  const settled = swell(random, 210, 70)
  return {
    worn(i, u, v) {
      const [press, rub] = areas(u, v)
      return [.1 * rub + .2 * nicks[i] - .1 * press - .12 * puckers[i] - .1 * wrinkles[i],
        .2 * rub + .24 * nicks[i] + .12 * wrinkles[i] - .15 * press]
    },
    relief: puckers.map((depth, i) => 1.9 * settled(i % width * size / width, Math.floor(i / width) * size / height) - .75 * depth - .22 * wrinkles[i])
  }
}

function satVelvet() {
  const areas = seatAreas()
  // Crushed pile lies flat: lighter and smoother than the nap around it.
  return { worn(i, u, v) {
    const [press, rub] = areas(u, v)
    return [.24 * press + .2 * rub - .2, -.34 * press - .22 * rub]
  } }
}

/** A round seat, sat in and rubbed along its rolled edge. Pass the lathe with
 * its centre on the Y axis and its base on Y=0, before any textile detail. */
export function wearSeat(geometry, material, { wear, scale, low, leather }) {
  const { position, uv, color } = geometry.attributes
  const from = i => Math.hypot(position.getX(i), position.getZ(i)) / scale
  for (let i = 0; i < position.count; i++) {
    // Legs slide over the front of the roll. The rest is only brushed.
    const r = from(i), turn = Math.atan2(position.getZ(i), position.getX(i))
    const rub = bell((r - .179) / .013) * smooth(.02, .05, position.getY(i)) *
      (.75 + .25 * Math.sin(turn) + .14 * Math.sin(3 * turn + 1) * Math.sin(5 * turn))
    const shade = mix(color.getX(i), 1, wear * .8 * rub)
    color.setXYZ(i, shade, shade, shade)
  }
  if (low) return
  // Lay the cover out flat from the middle: distance over the cushion against
  // direction. This has no join and no pinched centre.
  const rows = position.count / (geometry.parameters.segments + 1), over = Array(rows).fill(0)
  for (let j = rows - 2; j; j--) over[j] = over[j + 1] + Math.hypot(from(j) - from(j + 1), position.getY(j) - position.getY(j + 1))
  over[0] = over[1]
  for (let i = 0; i < uv.count; i++) {
    const r = from(i) * scale || 1, d = over[i % rows] / COVER / 2
    uv.setXY(i, .5 + d * position.getX(i) / r, .5 - d * position.getZ(i) / r)
  }
  repaint(material, [256, 256], wear, (u, v) => [u, v], leather ? satLeather : satVelvet)
  if (leather) textileTangents(geometry, 0)
}

// Two shoes on the ring, as fractions of a turn from +X towards +Z.
const SHOES = [1 / 6, 1 / 3]
const underShoe = a => Math.max(...SHOES.map(at => bell((a - at) / .05)))
// The top of the torus tube is three quarters round, the outside a whole turn.
const trodden = v => smooth(.1, .95, Math.cos(2 * Math.PI * (v - .8)))
// Three quarters of the map cover the front half, where the shoes rest.
const ringMap = a => a < .5 ? 1.5 * a : .5 + .5 * a
const ringTurn = u => u < .75 ? u / 1.5 : 2 * u - 1

function scratched(width, height) {
  const random = noise(7802), patch = lattice(16, random), around = 2 * Math.PI * 144.6, tube = 2 * Math.PI * 9
  const lines = marks(width, height, [around / 1.5, tube], [true, true], Array.from({ length: 260 }, (_, k) => ({
    // Most follow the sole across the tube. A few come from a turning heel.
    x: around * (k % 9 ? SHOES[k % 2] + .05 * (random() + random() + random() - 1.5) : .5 * random()),
    y: tube * (.8 + .34 * (random() - .5)),
    angle: k % 4 ? Math.PI / 2 + 1.5 * (random() - .5) : .5 * (random() - .5),
    length: 4 + 13 * random() ** 2, thick: .12 + .3 * random() ** 3, depth: .35 + .65 * random()
  })))
  return { worn(i, u, v) {
    const a = ringTurn(u), rub = trodden(v) * (.15 + .85 * underShoe(a)) * (.65 + .7 * patch(4 * a, v))
    return [.7 * lines[i] - .16 * rub, 1.3 * lines[i] + .24 * rub]
  } }
}

/** A foot ring with satin patches and fine scratches under the shoes.
 * Takes the torus and returns a material of its own. */
export function wearRing(geometry, shared, { wear, low }) {
  const material = shared.clone(), { uv } = geometry.attributes
  if (low) {
    const rgb = Array.from({ length: uv.count }, (_, i) => Array(3).fill(1 - .3 * wear * underShoe(uv.getX(i)) * trodden(uv.getY(i))))
    geometry.setAttribute('color', new Float32BufferAttribute(rgb.flat(), 3))
    material.vertexColors = true
    return material
  }
  for (let i = 0; i < uv.count; i++) uv.setX(i, ringMap(uv.getX(i)))
  repaint(material, [1024, 64], wear, (u, v) => [mirror(ringTurn(u)), v], scratched, 1.15)
  return material
}

function scuffed(width, height) {
  const random = noise(7803), patch = lattice(12, random), around = 2 * Math.PI * 13
  const scuffs = marks(width, height, [around, 650], [true, false], Array.from({ length: 30 }, (_, k) => ({
    x: around * random(), y: 32 + 190 * random() ** 1.6, angle: Math.PI / 2 + 1.5 * (random() - .5),
    length: k % 5 ? 5 + 12 * random() : 16 + 24 * random(), thick: k % 5 ? .5 + .6 * random() : 1.6 + 2 * random(), depth: .3 + .7 * random() ** 1.5
  })))
  return { worn(i, u, v) {
    const kicked = (1 - smooth(.12, .36, v)) * smooth(.3, .8, patch(u, 3 * v))
    const bare = scuffs[i] * (.5 + .5 * patch(5 * u, 20 * v))
    return [.1 * kicked + 1.6 * bare, .22 * kicked + .5 * scuffs[i], 1.3 * bare]
  } }
}

/** Turned legs with a few pale scuffs at shoe height. The first part is the
 * plate that holds them. The rest are cylinders from the floor to the plate. */
export function wearLegs([plate, ...legs], material, wear) {
  // The map runs once around a leg and up from the floor, so it has no join. Turn
  // and stretch it differently on each leg, so that no two marks line up.
  for (const [k, { attributes: { uv } }] of legs.entries()) {
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + .13 + .29 * k, (1 - uv.getY(i)) * (1 - .06 * k))
  }
  const { uv } = plate.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), .4 + .5 * mirror(uv.getX(i)))
  // The grain follows the leg: two thirds of a metre of it, and 8 cm round.
  repaint(material, [64, 512], wear, (u, v) => [.4 * v, .3 + .1 * mirror(u)], scuffed, 2.4)
}
