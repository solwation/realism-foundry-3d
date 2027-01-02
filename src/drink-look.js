import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three'

// How a drink looks: its colour, the textures of its foam, and the shader that follows
// light through it. Lengths are metres in the glass's own frame unless a name says mm.

const { PI, abs, cos, exp, floor, hypot, max, min, round, sin, sqrt } = Math
const TAU = 2 * PI
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
/** The same numbers for the same seed. */
export function chance(seed) {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** How far a colour is judged through: the width of an ordinary glass. */
export const DEPTH = .065

/** Sweden's and Europe's beer colour scale: 4 is straw, 20 amber, 80 black. Returns 0xRRGGBB for a full glass. */
export function beerColour(ebc) {
  if (!Number.isFinite(ebc) || ebc < 0 || ebc > 200) throw RangeError('Expected EBC from 0 to 200')
  const stops = [[0, 0xf6efc4], [4, 0xf0cf57], [8, 0xe7ae2c], [14, 0xd98a18], [22, 0xba600e], [32, 0x8f3a0a], [45, 0x5c1f08], [65, 0x2f0f06], [90, 0x120604], [200, 0x050202]]
  const i = max(1, stops.findIndex(([at]) => at >= ebc)), [a, from] = stops[i - 1], [b, to] = stops[i]
  return new Color(from).lerp(new Color(to), (ebc - a) / (b - a)).getHex()
}
/** What each metre of the drink takes of red, green and blue, so that a full glass has its colour. */
export function absorption(colour, cup = false) {
  const c = new Color(colour).toArray()
  // In a white cup one sees a black coffee's colour in the first millimetre, and tea's in a few.
  const depth = cup ? mix(.007, .022, smooth(light(c), .004, .12)) : DEPTH
  return c.map(c => -Math.log(clamp(c, .0012, .985)) / depth)
}
const light = ([r, g, b]) => .3 * r + .5 * g + .2 * b
/**
 * How much of the light from all round each metre of the drink turns toward the eye. A fizzy drink with some colour is
 * full of it, a still one far less, water and gin let it by and a black one keeps it.
 */
export function glowOf(colour, { fizz = 0, haze = 0 } = {}) {
  const c = new Color(colour).toArray(), body = 1 - Math.exp(-.035 * absorption(colour).reduce((a, b) => a + b))
  return 17 * body * smooth(light(c), .003, .08) * mix(.3, 1, max(haze, min(1, 3 * fizz)))
}

// ── Textures: pixels only, so they are made without a page and saved in a GLB ──

function texture(name, width, height, data, { colour = false, repeat = true } = {}) {
  return Object.assign(new DataTexture(data, width, height), { name, ...colour && { colorSpace: SRGBColorSpace }, ...repeat && { wrapS: RepeatWrapping, wrapT: RepeatWrapping },
    generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 4, needsUpdate: true })
}
/** Slopes of a height field in pixels, as a normal map. The mesh needs tangents, so that a GLB looks the same everywhere. */
function normals(name, size, height, strength, repeat = true) {
  const data = new Uint8Array(size * size * 4), at = (x, y) => repeat ? height[(y + size) % size * size + (x + size) % size] : height[clamp(y, 0, size - 1) * size + clamp(x, 0, size - 1)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y - 1) - at(x, y + 1)) * strength, k = 127 / hypot(nx, ny, 1)
    data.set([128 + nx * k, 128 + ny * k, 128 + k, 255], 4 * (y * size + x))
  }
  return texture(name, size, size, data, { repeat })
}
/** Lays round bumps on a repeating square, the largest first and each only where there is room left. `radii(i)` in pixels. */
function bubbles(size, count, radii, random, room = .8) {
  const height = new Float32Array(size * size), own = new Float32Array(size * size)
  for (let i = 0; i < count; i++) {
    const r = radii(i / count), cx = random() * size, cy = random() * size, tint = random()
    if (own[(floor(cy) % size) * size + floor(cx) % size]) continue
    let crowded = false
    for (let k = 0; k < 8 && !crowded; k++) crowded = own[((round(cy + r * room * sin(k * PI / 4)) + size) % size) * size + (round(cx + r * room * cos(k * PI / 4)) + size) % size] > 0
    if (crowded) continue
    for (let y = floor(cy - r); y <= cy + r; y++) for (let x = floor(cx - r); x <= cx + r; x++) {
      const d = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r), k = ((y + size) % size) * size + (x + size) % size
      if (d >= 1) continue
      const h = sqrt(1 - d) * r
      if (h > height[k]) { height[k] = h; own[k] = .02 + tint }
    }
  }
  return { height, own }
}

const made = new Map()
const once = (key, make) => { if (!made.has(key)) made.set(key, make()); return made.get(key) }

/** One square of foam, `FOAM_TILE` metres wide: its shade and its relief. `coarse` 0 is a creamy head, 1 a rocky one. */
export const FOAM_TILE = .02
export const foamTextures = (size, coarse) => once(`foam ${size} ${coarse}`, () => {
  const random = chance(4352), px = size / (FOAM_TILE * 1000), largest = mix(.2, .95, coarse)
  const { height, own } = bubbles(size, round(size * size / 16 * (1.3 - .4 * coarse)), t => max(1.05, px * mix(.085, largest, (1 - t) ** (26 - 10 * coarse))), random)
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < height.length; i++) {
    // Against the glass a head is almost even. One sees a little way into the largest bubbles, so they are darker.
    const h = height[i] / px, shade = own[i] ? .97 + .03 * own[i] - .13 * smooth(h, .16, .5) : .94
    data.set([255 * shade, 255 * shade * mix(.985, 1, shade), 255 * shade * mix(.95, 1, shade), 255], 4 * i)
  }
  return { map: texture('foam', size, size, data, { colour: true }), normalMap: normals('foam relief', size, height.map(h => px * .5 * (1 - exp(-h / px / .5))), .6) }
})

/** Smooth noise 0–1 that repeats every `period` cells. */
function field(seed, period) {
  const random = chance(seed), values = Array.from({ length: period * period }, random)
  const at = (x, y) => values[((y % period + period) % period) * period + (x % period + period) % period]
  return (x, y) => {
    const i = floor(x), j = floor(y), u = smooth(x - i, 0, 1), v = smooth(y - j, 0, 1)
    return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v)
  }
}

/** Milk poured into a drawing, 0 (coffee) to 1 (milk). `x` and `y` run from -1 to 1 across the cup, the drinker at -y. */
export function milkArt(art, x, y) {
  const soft = (d, w = .022) => 1 - smooth(d, -w, w)
  // The distance to a heart with its point down, `s` half its height, a little rounder than a playing card's.
  const heart = (x, y, s) => {
    const k = 1.75 * s, X = abs(x) / k, Y = (y + s) / k + .03, m = .5 * max(X + Y, 0)
    return (X + Y > 1 ? hypot(X - .25, Y - .75) - .38355 : sqrt(min(X * X + (Y - 1) ** 2, (X - m) ** 2 + (Y - m) ** 2)) * Math.sign(X - Y) - .03) * k
  }
  // The last thin stream is drawn through it all, from the top down, and takes a little of each edge with it.
  const pulled = y + .11 * exp(-abs(x) / .05) * (1 - smooth(y, .62, .82))
  // Milk that was pushed aside lies in thin streaks round the drawing, fainter and further apart on the way out.
  const streaks = (d, most) => most * exp(-max(d, 0) / .17) * smooth(d, .015, .04) * (.5 + .5 * cos(TAU * (sqrt(max(d, 0) + .01) * 7.6 - .2))) ** 1.5
  if (art === 'heart') {
    const d = heart(x, pulled - .06, .56), flank = smooth(abs(x), .03, .2)
    // Fine lines of coffee just inside the edge, where the milk came in pulses.
    const pulse = at => soft(abs(d + at) - .004, .014)
    return max(soft(d, .032) * (1 - flank * (.5 * pulse(.07) + .32 * pulse(.14) + .16 * pulse(.22))), streaks(d, .6) * (1 - .8 * smooth(y, .2, .6)))
  }
  if (art === 'tulip') {
    // One push of milk after another, each into the one before, which bends round it.
    let milk = 0, near = 9
    for (const [cy, w, h, bend] of [[-.4, .62, .27, .75], [-.1, .47, .2, .7], [.14, .38, .17, .6]]) {
      const d = (hypot(x / w, (pulled - cy - bend * x * x) / h) - 1) * h
      milk = max(milk * smooth(d, .012, .05), soft(d, .028))
      near = min(near, d)
    }
    const d = heart(x, pulled - .5, .25)
    milk = max(milk * smooth(d, .012, .05), soft(d, .028))
    return max(milk, streaks(min(near, d), .55) * (1 - smooth(y, .1, .5)))
  }
  // A leaf: plump lobes with round tips that bend up toward the edge and come to a point at the stem, and a small heart
  // on top. Each lobe has one width, so that its tip is round.
  const rib = (pulled + .1 - .5 * abs(x) ** .9) * 6.6 + 4
  let leaf = 0
  for (const lobe of [floor(rib), floor(rib) + 1]) {
    if (lobe < 0 || lobe > 7) continue
    const up = lobe / 7, wide = .1 + .52 * (1 - up) ** .7 * (.74 + .26 * smooth(up, 0, .3)), out = abs(x) / wide, tip = abs(x) - wide, side = abs(rib - lobe)
    leaf = max(leaf, soft(tip < 0 ? max((side - .46 * out ** .38 * sqrt(1 - out ** 4)) / 6.6, tip) : hypot(side / 6.6, tip), .02))
  }
  const egg = (hypot(x / .6, (y + .16) / .6) - 1) * .58
  return max(leaf, soft(heart(x, pulled - .66, .17), .025), streaks(egg, .75) * (1 - smooth(y, 0, .5)))
}

/** The surface of a coffee seen from above, one square over the whole cup: `crema`, or milk foam plain or drawn. */
export const coffeeTextures = (size, look, colour) => once(`coffee ${size} ${look} ${colour}`, () => {
  const random = chance(77), wide = field(3, 32), fine = field(9, 64), warp = field(21, 32), tint = new Color(colour)
  const srgb = hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255]
  const base = srgb(tint.getHex()), dark = base.map((v, i) => v * [.72, .62, .55][i]), pale = base.map((v, i) => mix(v, [236, 200, 150][i], .5)), milk = [248, 234, 212]
  const data = new Uint8Array(size * size * 4), height = new Float32Array(size * size)
  const { height: froth } = bubbles(size, look === 'crema' ? 2200 : 1100, t => max(.8, size / 512 * mix(.8, look === 'crema' ? 3.4 : 2.6, (1 - t) ** 9)), random, .9)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + .5) / size * 2 - 1, y = (j + .5) / size * 2 - 1, r = hypot(x, y), k = j * size + i
    // Streams that bend one another, never so much that they fold: the drawing is pulled a little by them.
    const wx = warp(x * 2.3 + 8, y * 2.3 + 8) - .5 + .3 * (warp(x * 5 + 19, y * 5 + 7) - .5), wy = warp(x * 2.3 + 3, y * 2.3 + 12) - .5 + .3 * (warp(x * 5 + 11, y * 5 + 23) - .5)
    const u = x + .3 * wx, v = y + .3 * wy, c = .8, d = .6
    // Four sizes of the same noise, each turned so its squares do not show.
    let swirl = 0, grain = 0
    for (const [f, w, k] of [[2.6, .5, 0], [5.7, .3, 3], [12.3, .14, 7], [27, .06, 11]]) swirl += w * wide(f * (c * u - d * v) + 32 + k, f * (d * u + c * v) + 32 + 2 * k)
    for (const [f, w] of [[21, .6], [47, .4]]) grain += w * fine(f * (c * u + d * v) + 64, f * (c * v - d * u) + 64)
    // A crema is almost even, with fine specks, a few soft streams and a darker band along the wall.
    const band = smooth(r + .04 * (swirl - .5), .84, 1)
    let white = 0
    const coffee = base.map((v, c) => mix(mix(v, dark[c], clamp(.3 + .9 * (.5 - swirl) + .12 * (grain - .5) + .55 * band)), pale[c], look === 'crema' ? .25 * smooth(swirl, .5, .75) : .08 + .2 * smooth(swirl, .48, .75)))
    if (look !== 'crema') {
      const edge = smooth(r + .05 * (swirl - .5), .8, .97)
      // Milk under the crema makes it paler than an espresso's.
      white = look === 'milk' ? 1 - .93 * edge : max(milkArt(look, x + .07 * wx, y + .07 * wy), .12 * smooth(swirl, .5, .75)) * (1 - smooth(r, .86, .94))
    }
    const b = froth[k] / (size / 512), pit = b > 0 ? (.1 + .08 * smooth(b, .5, 2.6)) * (1 - .75 * white) : 0
    for (let c = 0; c < 3; c++) data[4 * k + c] = clamp(mix(coffee[c], milk[c], white) * (1 - pit) * (1 + .02 * (grain - .5)), 0, 255)
    data[4 * k + 3] = 255
    height[k] = froth[k] * .35 + .8 * white * size / 512
  }
  return { map: texture(look, size, size, data, { colour: true, repeat: false }), normalMap: normals(look + ' relief', size, height, .5, false) }
})

/** What a sinking head leaves on the glass: a net of foam with holes, in rings. One turn across, `v` from the drink up. */
export const lacingTexture = size => once('lacing ' + size, () => {
  const data = new Uint8Array(size * size * 4), patches = field(5, 8), rough = field(12, 64), random = chance(9), cells = 30, dots = Array.from({ length: cells * cells }, () => [random(), random(), .75 + .5 * random()])
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, x = u * cells + .8 * (rough(u * 16, v * 16) - .5), y = v * cells + .8 * (rough(u * 16 + 5, v * 16 + 9) - .5)
    // Burst bubbles: what is left of them are the threads between one and the next.
    let near = 9, next = 9
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const cx = floor(x) + a, cy = floor(y) + b, [ox, oy, k] = dots[((cy % cells + cells) % cells) * cells + (cx % cells + cells) % cells], d = hypot(x - cx - ox, y - cy - oy) * k
      if (d < near) { next = near; near = d } else if (d < next) next = d
    }
    // It stays in bands, one for every time the glass was put down, and in patches along them.
    const band = .5 + .5 * cos(TAU * (3.4 * v + .5 * patches(u * 8, 2.5) + .12 * rough(u * 32, 3))), patch = patches(u * 8 + 3, v * 5) * .55 + rough(u * 16, v * 11) * .3
    const cling = .5 * band ** 1.5 + patch + .1 * v - .62 - .5 * smooth(v + .1 * rough(u * 24, 7), .97, 1.06)
    data.set([255, 255, 255, 255 * clamp(.5 + 3 * (cling * .9 - (next - near)))], 4 * (j * size + i))
  }
  return texture('lacing', size, size, data, { colour: true })
})

/** Dew on a cold glass, `DEW_TILE` metres wide: fine mist, and drops that have drunk it up round them. */
export const DEW_TILE = .036
export const dewTextures = size => once('dew ' + size, () => {
  const random = chance(611), px = size / (DEW_TILE * 1000)
  const { height } = bubbles(size, 1500, t => max(1, px * mix(.09, 1.15, (1 - t) ** 9)), random, 1.25)
  const data = new Uint8Array(size * size * 4), haze = field(8, 16), at = (x, y) => height[(y + size) % size * size + (x + size) % size]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const h = at(x, y) / px, drop = smooth(h, .015, .1), gx = at(x + 1, y) - at(x - 1, y), gy = at(x, y + 1) - at(x, y - 1), steep = clamp(hypot(gx, gy) * .7)
    // A drop shows the room upside down: light below, dark above, and clear in the middle.
    const shade = mix(235, 255 * clamp(.55 + .6 * gy), drop)
    data.set([shade, shade, shade, 255 * mix(.13 + .1 * haze(x / size * 16, y / size * 16), .05 + .42 * steep, drop)], 4 * (y * size + x))
  }
  return { map: texture('dew', size, size, data, { colour: true }), normalMap: normals('dew relief', size, height.map(h => h * .8), .8) }
})

/** Fade the glass only where it is backed by another transmissive material. */
export function wallTexture({ floor, rim, lip }, level) {
  const size = 256, data = new Uint8Array(4 * size).fill(255)
  for (let i = 0; i < size; i++) {
    const y = lip * (i + .5) / size
    const liquid = smooth(y, .68 * floor, 1.23 * floor) * (1 - smooth(y, mix(level, rim, .25), lip))
    data[4 * i + 3] = round(255 * (1 - .9 * liquid))
  }
  return texture('glass wall', 1, size, data, { colour: true, repeat: false })
}

/** A soft return from the liquid in a heavy foot, fading towards the table. */
export function baseLight({ floor, lip, radius }) {
  const size = 128, data = new Uint8Array(4 * size)
  const broad = smooth(radius(floor) / floor, .35, 1)
  for (let i = 0; i < size; i++) {
    const h = lip * (i + .5) / size / floor
    const light = broad * (.72 * exp(-((h - .87) ** 2) * 4) + .51 * exp(-((h - .17) ** 2) * 105))
    const v = round(255 * light)
    data.set([v, v, v, 255], 4 * i)
  }
  return texture('base light', 1, size, data, { repeat: false })
}

/** Static cross-section of drinkCloud, shared by all faces. Fine cracks catch light around the last water to freeze. */
export function iceTexture(tint = new Color()) {
  const through = new Color(), clear = new Color(0xf3fbff)
  const size = 64, data = new Uint8Array(4 * size * size)
  for (let i = 0; i < size * size; i++) {
    const x = 2 * (i % size + .5) / size - 1, y = 2 * (floor(i / size) + .5) / size - 1
    const d = hypot(x, y), vein = .75 + .25 * sin(x * 11 + 4 * sin(y * 5)) * cos(3 * y)
    const crack = abs(.6 * x + .35 * y + .12 * sin(x * 6) - .25)
    const cloudy = exp(-d * d * 5) * vein + .48 * (1 - smooth(crack, 0, .045)) * (1 - smooth(d, .5, 1))
    // Clear ice has the colour of the drink behind it. Only its cut edges draw a line.
    const edge = smooth(max(abs(x), abs(y)), .9, 1)
    const v = clamp(.3 + .03 * sin(x * 8 + sin(y * 6)) + .5 * cloudy - .08 * edge)
    through.copy(tint).lerp(clear, clamp(.1 + .75 * cloudy + .1 * edge)).multiplyScalar(v).convertLinearToSRGB()
    data.set([round(255 * through.r), round(255 * through.g), round(255 * through.b), 255], i * 4)
  }
  return texture('ice', size, size, data, { colour: true, repeat: false })
}

// ── The surface, and the light that comes through ──

/** At how many heights the shader knows the wall, closer together near the floor, and how often it halves to find the edge. */
export const WALLS = 40, HALVINGS = 14, GATHER = 1.6, MOST_ICE = 5, MOST_BALLS = 3
/** The index of the drink and of its ice against air. */
export const INDEX = 1.345

/** `radius(y)` sampled as the shader reads it, from the floor to the rim. */
export function wallTable({ floor, rim, radius }) {
  return Array.from({ length: WALLS }, (_, i) => radius(floor + (rim - floor) * (i / (WALLS - 1)) ** GATHER))
}
/** The inside radius at a height, from the table. */
export function wallAt(table, floorY, rim, y) {
  const s = clamp((y - floorY) / (rim - floorY)) ** (1 / GATHER) * (WALLS - 1), i = min(floor(s), WALLS - 2)
  return mix(table[i], table[i + 1], s - i)
}
/** The height where a surface that stands at `level` on the axis and rises by `slope` toward the wall meets it. */
export function meets(radiusAt, floorY, rim, level, slope) {
  let low = floorY, high = rim
  for (let i = 0; i < HALVINGS; i++) {
    const y = (low + high) / 2
    if (y < level + slope * radiusAt(y)) low = y; else high = y
  }
  return (low + high) / 2
}
/** Where a point of the drink is. `part` is [how far up the wall, how far out on the surface, metres over the surface],
 *  `way` the direction from the axis. `place` in the shader is the same. */
export function place(radiusAt, floorY, rim, [up, out, over], way, { level, tilt = [0, 0], left = 1, ripple = 0 }) {
  const edge = meets(radiusAt, floorY, rim, level, tilt[0] * way[0] + tilt[1] * way[1])
  if (up < 1) {
    const y = mix(floorY, edge + over, up / .99999), r = out * radiusAt(y)
    return [way[0] * r, y, way[1] * r]
  }
  const h = over * left, r = out * radiusAt(edge + h)
  return [way[0] * r, mix(max(level, floorY), edge, out) + h + ripple * cos(PI * out), way[1] * r]
}

export const PLACE_GLSL = `
uniform float drinkWalls[${WALLS}];
uniform vec4 drinkSpan; // floor, rim, how much of the foam is left, ripple
uniform vec3 drinkSurface; // level, slope toward x and z
float drinkWall(float y) {
  float s = pow(clamp((y - drinkSpan.x) / (drinkSpan.y - drinkSpan.x), 0., 1.), ${(1 / GATHER).toFixed(6)}) * ${(WALLS - 1).toFixed(1)};
  int i = min(int(s), ${WALLS - 2});
  return mix(drinkWalls[i], drinkWalls[i + 1], s - float(i));
}
`
export const VERTEX_GLSL = `
attribute vec3 drinkPart;
varying vec3 vDrinkAt, vDrinkEye, vDrinkOut, vDrinkPart;
varying mat3 vDrinkView;
float drinkMeets(float slope) {
  float low = drinkSpan.x, high = drinkSpan.y;
  for (int i = 0; i < ${HALVINGS}; i++) {
    float y = .5 * (low + high);
    if (y < drinkSurface.x + slope * drinkWall(y)) low = y; else high = y;
  }
  return .5 * (low + high);
}
vec3 drinkPlace(vec3 p) {
  vec2 way = length(p.xz) > 1e-7 ? normalize(p.xz) : vec2(0., 1.);
  float edge = drinkMeets(dot(drinkSurface.yz, way));
  if (drinkPart.x < .9999) {
    float y = mix(drinkSpan.x, edge + drinkPart.z, drinkPart.x / .99999);
    return vec3(way * drinkPart.y * drinkWall(y), y).xzy;
  }
  float h = drinkPart.z * drinkSpan.z;
  return vec3(way * drinkPart.y * drinkWall(edge + h), mix(max(drinkSurface.x, drinkSpan.x), edge, drinkPart.y) + h + drinkSpan.w * cos(3.14159265 * drinkPart.y)).xzy;
}
`
/** `inside` the drink a ray runs to where it leaves it. Ice bends it, a berry stops it, the drink takes its colour from it. */
export const traceGlsl = light => `
uniform vec3 drinkTake, drinkFoam, drinkTint;
uniform vec4 drinkHaze; // haze, foam on top, fizz, how large a bubble
uniform float drinkTime, drinkGlow, drinkSurge, drinkRush;
uniform vec2 drinkShine; // how bright it is in this room, and how far the light has run in it at the wall
uniform int drinkIce, drinkBalls;
uniform vec4 drinkIceAt[${MOST_ICE}], drinkIceTurn[${MOST_ICE}], drinkBallAt[${MOST_BALLS}];
uniform vec3 drinkBallTint[${MOST_BALLS}];
varying vec3 vDrinkAt, vDrinkEye, vDrinkOut, vDrinkPart;
varying mat3 vDrinkView;
float drinkHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 drinkRoom(vec3 way, float rough) {
  vec3 seen = normalize(vDrinkView * way);
  #ifdef USE_ENVMAP
    vec3 light = getIBLRadiance(seen, seen, rough);
  #else
    vec3 light = ambientLightColor * RECIPROCAL_PI * (.6 + .4 * way.y);
  #endif
  // Lamps behind the glass shine through it.
  #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) light += directionalLights[i].color * pow(max(0., dot(seen, directionalLights[i].direction)), mix(180., 2., rough)) * mix(1.6, .25, rough);
  #endif
  #if NUM_POINT_LIGHTS > 0
    IncidentLight lamp;
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      getPointLightInfo(pointLights[i], - vViewPosition, lamp);
      light += lamp.color * pow(max(0., dot(seen, lamp.direction)), mix(180., 2., rough)) * mix(1.6, .25, rough);
    }
  #endif
  #if NUM_SPOT_LIGHTS > 0
    IncidentLight spot;
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
      getSpotLightInfo(spotLights[i], - vViewPosition, spot);
      light += spot.color * pow(max(0., dot(seen, spot.direction)), mix(180., 2., rough)) * mix(1.6, .25, rough);
    }
  #endif
  return light;
}
// How far a ray runs before it leaves the drink, through its wall (0), its surface (1) or its floor (2).
float drinkExit(vec3 p, vec3 r, out vec3 n, out int leaves) {
  float rise = r.y - dot(drinkSurface.yz, r.xz), room = drinkSurface.x + dot(drinkSurface.yz, p.xz) - p.y, far = 10.;
  leaves = 1;
  if (rise > 1e-6) far = max(0., room) / rise;
  if (r.y < -1e-6 && (drinkSpan.x - p.y) / r.y < far) { far = max(0., (drinkSpan.x - p.y) / r.y); leaves = 2; }
  n = leaves == 1 ? normalize(vec3(-drinkSurface.y, 1., -drinkSurface.z)) : vec3(0., -1., 0.);
  float across = length(r.xz);
  ${light ? `
  // A phone takes the wall to be upright, first where the ray starts and then where it seems to end.
  float R = drinkWall(p.y), b = dot(p.xz, r.xz) / max(1e-6, across * across), wall = 0.;
  for (int i = 0; i < 4; i++) {
    float c = (dot(p.xz, p.xz) - R * R) / max(1e-6, across * across), next = max(0., -b + sqrt(max(0., b * b - c)));
    wall = i == 0 ? next : .5 * (wall + next);
    R = drinkWall(p.y + r.y * min(wall, far));
  }
  if (wall < far) { leaves = 0; vec3 q = p + r * wall; float e = .002; n = normalize(vec3(q.xz / R, (drinkWall(q.y - e) - drinkWall(q.y + e)) / (2. * e)).xzy); return wall; }
  return far;` : `
  float widest = 0., last = 0.;
  for (int i = 0; i < 4; i++) widest = max(widest, drinkWall(mix(drinkSpan.x, drinkSurface.x, float(i + 1) * .25)));
  float end = min(far, 2.4 * widest / max(across, .02));
  for (int i = 1; i <= 18; i++) {
    float t = end * float(i) / 18.;
    vec3 q = p + r * t;
    float R = drinkWall(q.y);
    if (dot(q.xz, q.xz) > R * R) {
      float low = last, high = t;
      for (int k = 0; k < 9; k++) {
        float at = .5 * (low + high);
        q = p + r * at; R = drinkWall(q.y);
        if (dot(q.xz, q.xz) > R * R) high = at; else low = at;
      }
      leaves = 0;
      float e = .0012;
      n = normalize(vec3(q.xz / max(R, 1e-5), (drinkWall(q.y - e) - drinkWall(q.y + e)) / (2. * e)).xzy);
      return low;
    }
    last = t;
  }
  return far;`}
}
vec3 drinkSpin(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
// The cut and melted edges of a block of ice: its face's normal, turned over near an edge.
vec3 drinkEdge(vec3 at, vec3 face) {
  vec3 a = abs(at);
  return normalize(face + sign(at) * smoothstep(.7, 1., a) * (1. - abs(face)) * .9);
}
// Where a ray meets block i: x where it goes in, y where it comes out, from its own frame.
vec2 drinkBlock(int i, vec3 p, vec3 r, out vec3 q, out vec3 s) {
  vec4 back = vec4(-drinkIceTurn[i].xyz, drinkIceTurn[i].w);
  q = drinkSpin(back, p - drinkIceAt[i].xyz) / drinkIceAt[i].w;
  s = drinkSpin(back, r) / drinkIceAt[i].w;
  vec3 one = 1. / (abs(s) + 1e-6) , mid = -q * sign(s) * one, low = mid - one, high = mid + one;
  return vec2(max(low.x, max(low.y, low.z)), min(high.x, min(high.y, high.z)));
}
// Cloudy ice in the middle of the block, where the water froze last, and fine cracks.
float drinkCloud(int i, vec3 q, vec3 s, vec2 at) {
  vec3 a = q + s * at.x, b = q + s * at.y, m = .5 * (a + b);
  float near = length(m), run = length(b - a) * .5, seed = float(i) * 3.7;
  float vein = .75 + .25 * sin(m.x * 11. + 4. * sin(m.y * 5. + seed)) * cos(m.z * 9. + 3. * m.y), core = exp(-near * near * 5.) * run * .28 * vein;
  float crack = abs(dot(m, normalize(vec3(.6, .35 + .2 * sin(seed), -.7))) + .12 * sin(m.x * 6. + seed) - .25);
  return clamp(core + .3 * (1. - smoothstep(0., .035, crack)) * (1. - smoothstep(.3, 1., near)), 0., .8);
}
#ifdef DRINK_FIZZ
// Bubbles along the wall: how much of one is here, and how near its edge. One lane in four is a string that leaves a
// speck on the glass, the others make a loose curtain with gaps. \`drinkFine\` is the width of a pixel, which a small bubble
// is spread over, so that it does not flicker from afar.
float drinkFine = .0002;
vec2 drinkBubble(vec3 p) {
  float lanes = 64., x = (atan(p.x, p.z) / 6.28318 + .5) * lanes, lane = floor(x), own = drinkHash(vec2(lane, 3.));
  float share = step(1. - max(drinkHaze.z, drinkRush), fract(own * 7.13)), R = length(p.xz), curtain = step(.26, fract(own * 3.71));
  float gap = mix(.0036, .0085, own) , y = (p.y - (.022 + .034 * own) * drinkTime) / gap + own, seed = drinkHash(vec2(lane, floor(y)));
  float spare = fract(seed * 17.3), from = drinkSpan.x + .5 * (drinkSurface.x - drinkSpan.x) * pow(fract(own * 5.37), 2.);
  float size = drinkHaze.w * (.00012 + .00022 * seed * seed) * (.7 + .5 * clamp((p.y - drinkSpan.x) / .1, 0., 1.)), wide = max(size, .7 * drinkFine);
  vec2 off = vec2((fract(x) - .5 - mix(.1, .7, curtain) * (spare - .5)) * 6.28318 * R / lanes, (fract(y) - .5 + .6 * (seed - .5)) * gap);
  float d = length(off) / wide, soft = clamp(.5 * drinkFine / wide, .1, .6);
  share *= step(.42 * curtain, fract(seed * 9.7)) * step(from, p.y) * step(p.y, drinkSurface.x + dot(drinkSurface.yz, p.xz) - .0006);
  return vec2(share * (size * size) / (wide * wide) * (1. - smoothstep(1. - soft, 1. + soft, d)), min(d, 1.));
}
// What a bubble shows is light that came through the drink. So it is golden in a lager and goes out in a stout.
vec3 drinkGleam(vec3 light, float rim) { return light * exp(-drinkTake * .045) * (.3 + .9 * rim * rim) * (1. - .6 * drinkHaze.x); }
#endif
// An eye gets used to a dim room and to a bright one, and to the colour of its lamps, so a drink is neither dull in the
// first nor washed out in the second.
vec3 drinkAdapt(vec3 light) { float bright = dot(light, vec3(.3, .6, .1)); return mix(light, vec3(bright), .6) * drinkShine.x / (.05 + bright); }
// The light that a stretch of the drink sends to the eye. It came in through the wall, so near the wall there is more of
// it and it is paler, and through the middle it has the full colour.
vec3 drinkLit(vec3 at, float run) {
  float R = drinkWall(at.y), inside = clamp(R - length(at.xz), 0., R);
  vec3 loss = drinkTake + drinkGlow;
  return exp(-drinkTake * (drinkShine.y + .75 * inside)) * (1.5 - .75 * inside / R) * drinkGlow / loss * (1. - exp(-loss * run));
}
vec3 drinkLight(vec3 p, vec3 r, vec3 sky, out vec3 rear) {
  vec3 seen = vec3(0.), pass = vec3(1.);
  // The light that falls on the drink from all round.
  rear = drinkRoom(normalize(vec3(r.x, .1, r.z)), .6);
  vec3 glow = drinkAdapt(.45 * sky + .55 * rear);
  int skip = -1;
  for (int step_ = 0; step_ < ${light ? 3 : 7}; step_++) {
    vec3 n; int leaves;
    float t = drinkExit(p, r, n, leaves);
    for (int i = 0; i < drinkBalls; i++) {
      vec3 o = p - drinkBallAt[i].xyz;
      float b = dot(o, r), c = dot(o, o) - drinkBallAt[i].w * drinkBallAt[i].w, h = b * b - c;
      if (h > 0. && -b - sqrt(h) > 0. && -b - sqrt(h) < t) {
        t = -b - sqrt(h);
        vec3 m = normalize(o + r * t);
        return seen + pass * exp(-drinkTake * t) * (drinkBallTint[i] * (drinkRoom(m, 1.) + .1 * sky) + .05 * drinkRoom(reflect(r, m), .2));
      }
    }
    int block = -1; vec2 at = vec2(t, 0.); vec3 q, s;
    for (int i = 0; i < drinkIce; i++) {
      vec3 a, b;
      vec2 hit = drinkBlock(i, p, r, a, b);
      if (i != skip && hit.x < hit.y && hit.y > 1e-5 && hit.x < at.x) { block = i; at = vec2(max(0., hit.x), hit.y); q = a; s = b; }
    }
    if (block >= 0) {
      seen += pass * glow * drinkLit(p + r * .5 * at.x, at.x);
      pass *= exp(-(drinkTake + .8 * drinkGlow) * at.x);
      float cloud = drinkCloud(block, q, s, at);
      vec3 from = q + s * at.x, to = q + s * at.y;
      vec3 face = -sign(s) * step(max(abs(from).yzx, abs(from).zxy), abs(from)), back = sign(s) * step(max(abs(to).yzx, abs(to).zxy), abs(to));
      vec3 way = refract(normalize(s), drinkEdge(from, face), 1.11);
      if (dot(way, way) < .1) way = normalize(s);
      vec3 on = refract(way, -drinkEdge(to, back), .92);
      if (dot(on, on) > .1) way = on;
      // The light that the cloud sends on came down and in through the drink, and has its colour.
      vec3 core = p + r * .5 * (at.x + at.y);
      float under = max(0., drinkSurface.x + dot(drinkSurface.yz, core.xz) - core.y), aside = max(0., drinkWall(core.y) - length(core.xz));
      seen += pass * cloud * sky * .85 * exp(-drinkTake * (.006 + .6 * min(under, aside) + .4 * max(under, aside)));
      pass *= 1. - cloud;
      p += r * at.y;
      r = drinkSpin(drinkIceTurn[block], way);
      skip = block;
      // It came out over the surface.
      if (p.y > drinkSurface.x + dot(drinkSurface.yz, p.xz)) return seen + pass * drinkRoom(r, .02);
      continue;
    }
    skip = -1;
    p += r * t;
    seen += pass * glow * drinkLit(p - r * .5 * t, t);
    pass *= exp(-(drinkTake + .8 * drinkGlow) * t);
    if (leaves == 1 && drinkHaze.y > .5) return seen + pass * drinkFoam * sky * .8;
    #ifdef DRINK_CUP
      // A cup is not seen through: its lining sends back what came down through the drink. Beside a steep wall that light
      // went down along the wall, so its way is as long as the lining is deep under the surface.
      if (leaves != 1) return seen + pass * exp(-drinkTake * max(t, drinkSurface.x - p.y)) * sky * .6;
    #endif
    #ifdef DRINK_FIZZ
      if (leaves == 0) {
        vec2 bead = drinkBubble(p);
        seen += pass * bead.x * .7 * drinkGleam(max(sky, .8 * drinkAdapt(sky)), bead.y);
        pass *= 1. - .5 * bead.x;
      }
    #endif
    vec3 on = refract(r, -n, ${INDEX.toFixed(3)});
    // Beyond the floor lies the thick base of the glass, denser than the drink: it lets all light in. One sees the table
    // through it, and a little of the light above that the foot sends back.
    if (leaves == 2) return seen + pass * exp(-drinkTake * .012) * mix(drinkRoom(normalize(vec3(r.x, -2., r.z)), .5), drinkRoom(reflect(r, n), .5), .15);
    if (dot(on, on) > .1) {
      // Blur the join between reflected table and the view through the wall.
      float bevel = 1. - smoothstep(0., .009, p.y - drinkSpan.x);
      return seen + pass * drinkRoom(on, mix(.065, .52, bevel));
    }
    r = reflect(r, n);
    p += r * 2e-5;
  }
  return seen + pass * drinkRoom(r, .1);
}
`
