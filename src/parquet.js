import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three'

// Oak floors. The grain, knots and joints are one repeating tile. What would show the
// repeat is not in it: each block's own tone and lie come from its place in the floor.
// Lengths are metres. a runs along the tile's U and b along its V.
export const floors = {
  herringbone: { width: .075, length: .375, tile: [2.25, 2.25], turn: Math.PI / 4 },
  planks: { width: .18, length: 2, tile: [4, 1.08], stagger: .37, turn: 0 },
  // Boards 0.2 m wide with three staves side by side.
  strips: { width: .2 / 3, length: 2.2 / 3, tile: [4.4, 1.2], stagger: .53, turn: 0 }
}
export const JOINT = .0012

const mod = (n, m) => (n % m + m) % m
/** 0–1 for two whole numbers. */
export function pick(i, j, salt) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(salt, 0x1b873593)
  h = Math.imul(h ^ h >>> 15, 0x85ebca6b)
  h = Math.imul(h ^ h >>> 13, 0xc2b2ae35)
  return ((h ^ h >>> 16) >>> 0) / 4294967296
}
// Looked up, because a hash for every pixel takes four times as long.
const shares = Float32Array.from({ length: 4096 }, (_, i) => pick(i, 5021, 1))
/** Smooth noise along a line, 0–1. */
export function wave(x, seed) {
  const i = Math.floor(x), f = x - i, at = i + seed * 739, from = shares[at & 4095]
  return from + (shares[at + 1 & 4095] - from) * f * f * (3 - 2 * f)
}
/** Smooth noise over a plane, 0–1. */
export function sheet(x, y, seed) {
  const j = Math.floor(y), f = y - j, from = wave(x, seed + 57 * j)
  return from + (wave(x, seed + 57 * j + 57) - from) * f * f * (3 - 2 * f)
}

/** The block at a point of the floor: whole numbers i, j that name it, its rectangle
 * [a0, b0, a1, b1], whether it lies along b, and how far along (s) and across (t) the point is. */
export function blockAt(pattern, a, b) {
  const { width, length, tile, stagger } = floors[pattern]
  if (pattern === 'herringbone') {
    const long = Math.round(length / width), x = Math.floor(a / width), y = Math.floor(b / width), k = mod(x - y, 2 * long)
    const turned = k >= long, i = turned ? x : x - k, j = turned ? y - (2 * long - 1 - k) : y, a0 = i * width, b0 = j * width
    return { i, j, turned, rect: [a0, b0, a0 + (turned ? width : length), b0 + (turned ? length : width)], s: turned ? b - b0 : a - a0, t: turned ? a - a0 : b - b0 }
  }
  const j = Math.floor(b / width), shift = mod(mod(j, Math.round(tile[1] / width)) * stagger, 1) * length
  const i = Math.floor((a + shift) / length), a0 = i * length - shift, b0 = j * width
  return { i, j, turned: false, rect: [a0, b0, a0 + length, b0 + width], s: a - a0, t: b - b0 }
}

// sRGB: between the lines of the grain, in them, and in the joints.
const OAK = {
  natural: [[.74, .55, .39], [.5, .33, .21], [.13, .085, .06]],
  // White-stained oak keeps a quiet grain and pale joints.
  light: [[.8, .73, .667], [.62, .54, .465], [.5, .43, .37]]
}

/** A pixel map for a material. Colours are sRGB. */
export function pixels(data, width, height, color) {
  const map = new DataTexture(data, width, height, RGBAFormat)
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  // A floor is seen very flat. Without this its joints melt together.
  map.anisotropy = 8
  map.colorSpace = color ? SRGBColorSpace : NoColorSpace
  map.needsUpdate = true
  return map
}

// Smooth noise over a block is a grid: its cells and fades along s and across t hold for a whole row
// or column of pixels. They are looked up once for each of those, and not once for each pixel.
function step(list, fade, k, n) {
  const i = Math.floor(n), f = n - i
  list[k] = i
  fade[k] = f * f * (3 - 2 * f)
}
const NEXT = 57 * 739
function grid(i, j, f, g) {
  const at = i + j, a = shares[at & 4095], b = shares[at + NEXT & 4095]
  const from = a + (shares[at + 1 & 4095] - a) * f
  return from + (b + (shares[at + NEXT + 1 & 4095] - b) * f - from) * g
}
const lookups = size => ({ dash: new Int32Array(size), cloud: new Int32Array(size), dashFade: new Float64Array(size), cloudFade: new Float64Array(size), off: new Float64Array(size), bend: new Float64Array(size), gap: new Float64Array(size), at: new Float64Array(size) })
/** One row of one block's pixels, x0 to x1. This is where the time goes: it stays apart, on plain
 * numbers and typed arrays, so that it is compiled once and is fast from the first floor on. */
function fibres(colour, sheen, row, x0, x1, y, turned, s, t, swell, knots, flat, tones, rough) {
  for (let x = x0, at = 4 * (row + x0); x < x1; x++, at += 4) {
    const k = turned ? y : x, l = turned ? x : y
    const wide = .5 + .5 * Math.sin(((t.off[l] + s.off[k] + swell[x]) * flat + s.bend[k]) * 2 * Math.PI / 2.2), line = wide * wide * wide
    // Pores: hair-thin dashes along the block.
    const dash = grid(s.dash[k], t.dash[l], s.dashFade[k], t.dashFade[l]), pore = dash * dash * dash
    const cloud = grid(s.cloud[k], t.cloud[l], s.cloudFade[k], t.cloudFade[l])
    const dark = Math.min(1, Math.max(0, .42 * line * (.35 + .65 * cloud) + .55 * pore + .16 * (cloud - .5) + .9 * knots[x])), gap = Math.max(t.gap[l], s.gap[k])
    // Adding a half and cutting the fraction off rounds several times faster than Math.round.
    for (let c = 0; c < 3; c++) {
      const wood = tones[c] + (tones[c + 3] - tones[c]) * dark
      colour[at + c] = Math.min(255, wood + (tones[c + 6] - wood) * gap + .5)
    }
    // The varnish has sunk into the pores.
    sheen[at + 1] = 255 * Math.min(1, rough + .2 * dark + .45 * gap) + .5
  }
}

/** One tile of a floor, `size` pixels square: its colour, and its roughness in the green
 * channel with full blue for the metalness factor. U and V count in tiles, floors[pattern].tile.
 * rough is the varnish between the pores. gain brightens the colours for darker vertex colours. */
export function parquet({ pattern = 'herringbone', tone = 'natural', size = 1024, rough = .27, gain = 1 } = {}) {
  if (!Object.hasOwn(floors, pattern) || !Object.hasOwn(OAK, tone)) throw RangeError('Check pattern and tone')
  const { width, length, tile } = floors[pattern], herringbone = pattern === 'herringbone', plank = length > 1
  // Opaque from the start, and the second full blue as well.
  const colour = new Uint8Array(new Uint32Array(size * size).fill(0xff000000).buffer), sheen = new Uint8Array(new Uint32Array(size * size).fill(0xffff0000).buffer)
  const lift = gain ** (1 / 2.2), [oak, lines, joint] = OAK[tone].map(c => c.map(n => 255 * n * lift))
  const columns = Math.round(tile[0] / (herringbone ? width : length)), rows = Math.round(tile[1] / width)
  const pa = tile[0] / size, pb = tile[1] / size, known = new Map()
  // What is one block's own: its heart, how flat its rings were cut, their lean and any knot.
  function grown(i, j) {
    const seed = 1 + mod(i, columns) * (herringbone ? columns : rows) + mod(j, rows)
    let own = known.get(seed)
    if (!own) known.set(seed, own = {
      seed, heart: (pick(seed, 1, 2) - .5) * 1.6 * width, flat: 190 * (.5 + 1.6 * pick(seed, 2, 2)) * (plank ? .55 : 1), lean: 9 * (pick(seed, 6, 2) - .5),
      knot: pick(seed, 3, 2) < .09, ks: (.2 + .6 * pick(seed, 4, 2)) * length, kt: (.3 + .4 * pick(seed, 5, 2)) * width, phase: 6.283 * pick(seed, 7, 2)
    })
    return own
  }
  const along = lookups(size), across = lookups(size), swell = new Float64Array(size), knots = new Float64Array(size), tones = Float64Array.from([...oak, ...lines, ...joint])
  // One block's pixels, x0 to x1 and y0 to y1 of the tile.
  function paint({ j, turned, rect: [a0, b0] }, { seed, heart, flat, lean, knot: grows, ks, kt, phase }, x0, x1, y0, y1) {
    const [side, end] = turned ? [pa, pb] : [pb, pa], fine = pattern === 'strips' ? .6 : 1
    // The joint's share of a pixel. Between the staves of one board it is finer.
    const seam = (edge, pixel, w) => Math.min(1, Math.max(0, .5 + (w / 2 - edge) / pixel)) * Math.min(1, w / pixel + .35)
    const [s0, s1, t0, t1] = turned ? [y0, y1, x0, x1] : [x0, x1, y0, y1]
    for (let k = s0; k < s1; k++) {
      const s = along.at[k] = turned ? (k + .5) * pb - b0 : (k + .5) * pa - a0, from = herringbone ? s : s - length / 2
      // The tree's rings, cut lengthwise: lines that wander along the block, here close and there wide apart.
      along.off[k] = .012 * (wave(s * 7, seed) - .5)
      // The fibres of a long board drift slowly as well and arch over its middle.
      if (!herringbone) along.off[k] += .0038 * Math.sin(7 * s / length + phase) + .0009 * Math.sin(19 * s / length + 1.7 * phase)
      along.bend[k] = from * from * lean
      along.gap[k] = seam(Math.min(s, length - s), end, JOINT * fine)
      step(along.dash, along.dashFade, k, s * 34)
      step(along.cloud, along.cloudFade, k, s * 5)
    }
    for (let k = t0; k < t1; k++) {
      const t = across.at[k] = turned ? (k + .5) * pa - a0 : (k + .5) * pb - b0
      const inner = pattern === 'strips' && mod(j + (t > width / 2 ? 1 : 0), 3) !== 0 ? fine : 1
      across.off[k] = t - width / 2 - heart
      across.gap[k] = seam(Math.min(t, width - t), side, JOINT * inner)
      step(across.dash, across.dashFade, k, t / .0016)
      step(across.cloud, across.cloudFade, k, t * 22)
      across.dash[k] = (seed * 7 + 57 * across.dash[k]) * 739
      across.cloud[k] = (seed * 13 + 57 * across.cloud[k]) * 739
    }
    for (let y = y0; y < y1; y++) {
      // The rings part round a knot.
      if (grows) for (let x = x0; x < x1; x++) {
        const over = across.at[turned ? x : y] - kt, d = Math.hypot((along.at[turned ? y : x] - ks) / 1.7, over)
        knots[x] = Math.max(0, 1 - d / .007)
        swell[x] = Math.sign(over || 1) * .006 * Math.exp(-((d / .016) ** 2))
      }
      fibres(colour, sheen, y * size, x0, x1, y, turned, along, across, swell, knots, flat, tones, rough ?? 0)
    }
    if (grows) {
      swell.fill(0, x0, x1)
      knots.fill(0, x0, x1)
    }
  }
  // Rows of pixels in the same course cross the same blocks.
  for (let y0 = 0, y1; y0 < size; y0 = y1) {
    const course = Math.floor((y0 + .5) * pb / width)
    for (y1 = y0 + 1; y1 < size && Math.floor((y1 + .5) * pb / width) === course;) y1++
    const over = x => blockAt(pattern, (x + .5) * pa, (y0 + .5) * pb)
    for (let x0 = 0, block = over(0); x0 < size;) {
      let x1 = x0 + 1, next
      while (x1 < size && (next = over(x1)).i === block.i && next.j === block.j) x1++
      paint(block, grown(block.i, block.j), x0, x1, y0, y1)
      x0 = x1
      block = next
    }
  }
  return { map: pixels(colour, size, size, true), roughnessMap: rough === null ? null : pixels(sheen, size, size, false), tile }
}
