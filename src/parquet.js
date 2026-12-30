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

/** One tile of a floor, `size` pixels square: its colour, and its roughness in the green
 * channel with full blue for the metalness factor. U and V count in tiles, floors[pattern].tile.
 * rough is the varnish between the pores. gain brightens the colours for darker vertex colours. */
export function parquet({ pattern = 'herringbone', tone = 'natural', size = 1024, rough = .27, gain = 1 } = {}) {
  if (!Object.hasOwn(floors, pattern) || !Object.hasOwn(OAK, tone)) throw RangeError('Check pattern and tone')
  const { width, length, tile } = floors[pattern], herringbone = pattern === 'herringbone', plank = length > 1
  const colour = new Uint8Array(size * size * 4), sheen = rough === null ? null : new Uint8Array(size * size * 4)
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
  for (let y = 0, at = 0; y < size; y++) for (let x = 0; x < size; x++, at += 4) {
    const block = blockAt(pattern, (x + .5) * pa, (y + .5) * pb), { s, t, turned } = block, { seed, heart, flat, lean, knot: grows, ks, kt, phase } = grown(block.i, block.j)
    // The tree's rings, cut lengthwise: lines that wander along the block, here close and there wide apart.
    let off = t - width / 2 - heart + .012 * (wave(s * 7, seed) - .5), knot = 0
    // The fibres of a long board drift slowly as well and arch over its middle.
    if (!herringbone) off += .0038 * Math.sin(7 * s / length + phase) + .0009 * Math.sin(19 * s / length + 1.7 * phase)
    if (grows) {
      const d = Math.hypot((s - ks) / 1.7, t - kt)
      knot = Math.max(0, 1 - d / .007)
      off += Math.sign(t - kt || 1) * .006 * Math.exp(-((d / .016) ** 2))
    }
    const from = herringbone ? s : s - length / 2, ring = off * flat + from * from * lean
    const wide = .5 + .5 * Math.sin(ring * 2 * Math.PI / 2.2), line = wide * wide * wide
    // Pores: hair-thin dashes along the block.
    const dash = sheet(s * 34, t / .0016, seed * 7), pore = dash * dash * dash, cloud = sheet(s * 5, t * 22, seed * 13)
    const dark = Math.min(1, Math.max(0, .42 * line * (.35 + .65 * cloud) + .55 * pore + .16 * (cloud - .5) + .9 * knot))
    // The joint's share of this pixel. Between the staves of one board it is finer.
    const [side, end] = turned ? [pa, pb] : [pb, pa], fine = pattern === 'strips' ? .6 : 1
    const seam = (edge, pixel, w) => Math.min(1, Math.max(0, .5 + (w / 2 - edge) / pixel)) * Math.min(1, w / pixel + .35)
    const inner = pattern === 'strips' && mod(block.j + (t > width / 2 ? 1 : 0), 3) !== 0 ? fine : 1
    const gap = Math.max(seam(Math.min(t, width - t), side, JOINT * inner), seam(Math.min(s, length - s), end, JOINT * fine))
    for (let c = 0; c < 3; c++) {
      const wood = oak[c] + (lines[c] - oak[c]) * dark
      colour[at + c] = Math.min(255, Math.round(wood + (joint[c] - wood) * gap))
    }
    colour[at + 3] = 255
    if (!sheen) continue
    // The varnish has sunk into the pores.
    sheen[at + 1] = Math.round(255 * Math.min(1, rough + .2 * dark + .45 * gap))
    sheen[at + 2] = sheen[at + 3] = 255
  }
  return { map: pixels(colour, size, size, true), roughnessMap: sheen && pixels(sheen, size, size, false), tile }
}
