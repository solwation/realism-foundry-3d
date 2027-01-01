import { DataTexture, SRGBColorSpace } from 'three'
import { drain, never } from './steps.js'

export const WINDOW_SPAN = { width: 7.82, height: 2.04 }
export const PAINTING = { width: 1024, height: 512 }

/** How high up the pane (0–1) the far quay meets the water: eye level. */
export const WATERLINE = .36

/**
 * The alpha channel. The order matters, since filtering blends neighbours:
 * between a roof and the sky only roof-like values lie, and between a wall and
 * its window none does, so no window gets a snowy edge. A window holds its
 * rank between `windows[0]` and `windows[1]`: it is lit while its rank is over
 * the hour's threshold (`litThreshold`), so the highest burn the longest. A
 * light's reflection carries the same rank and goes out with it.
 */
export const CODE = { sky: 0, roof: .12, wall: .24, windows: [.36, .92], lamp: 1 }

/** The unlit city's night, as light per albedo (linear RGB). By day the display pass
 * divides it away again and lays `DAYLIGHT` on instead. */
export const NIGHT_LIGHT = [.032, .046, .07]
/** What the daylight gives a white wall. */
export const DAYLIGHT = [.74, .76, .78]

/** The share of all windows lit in the evening and in the small hours. */
export const LIT = { evening: .46, late: .12 }

/** The rank a window must be over to be lit at `tod`: most are dark late at
 * night, and in full daylight everything is out, the street lamps too. */
export function litThreshold({ late, daylight }) {
  const [low, high] = CODE.windows
  const lit = LIT.evening + (LIT.late - LIT.evening) * late
  const threshold = high - (high - low) * lit
  const t = Math.min(1, Math.max(0, (daylight - .55) / .4))
  return threshold + (1.2 - threshold) * t * t * (3 - 2 * t)
}

const { width: W, height: H } = PAINTING
/** Texels per metre. Not square: a texel is almost twice as wide as high. */
const PX = W / WINDOW_SPAN.width
const PY = H / WINDOW_SPAN.height
/** The row (from the top) where the water begins. */
const SHORE = Math.round((1 - WATERLINE) * H)
/** The quay's height over the water, a storey, and how much a mirrored thing
 * is drawn out by the ripples. */
export const QUAY = .026
const STOREY = .045
const STRETCH = 1.3

/** Façades (linear albedo): plaster in ochres, sand and rose, brick, stone. */
const PLASTER = [
  [.58, .4, .19], [.62, .5, .32], [.55, .3, .2], [.6, .56, .48], [.36, .14, .09], [.5, .43, .34], [.63, .45, .33], [.42, .4, .38],
]
const STONE = [[.4, .4, .4], [.48, .45, .4], [.33, .35, .38]]
/** Roofs: slate, black tin, tile and old copper. */
const ROOFS = [[.1, .11, .13], [.07, .07, .08], [.24, .09, .055], [.13, .27, .22]]
/** Lamplight, bulbs, a shaded lamp, cool white, a television. */
const TONES = [[1, .56, .2], [1, .7, .38], [.95, .38, .12], [.8, .92, 1], [.3, .5, .85]]
const LAMP = [1, .68, .34]
/** What distance fades everything toward (as albedo, like the walls). */
const HAZE = [.5, .66, .82]

const mix = (a, b, t) => a + (b - a) * t
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
const dim = (c, k) => [c[0] * k, c[1] * k, c[2] * k]
const step = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** A separable Gaussian over the rows `[from, to)`, in place. Both passes run
 * along the rows, which is what keeps it cheap on a phone. */
function* blur(field, channels, sx, sy, from, to, spent) {
  /** Half of the symmetric kernel, from its middle out. */
  const kernel = (sigma) => {
    const half = Array.from({ length: Math.ceil(2.2 * sigma) + 1 }, (_, i) => Math.exp(-((i / sigma) ** 2) / 2))
    const sum = 2 * half.reduce((a, b) => a + b) - half[0]
    return half.map(v => v / sum)
  }
  const kx = kernel(sx), ky = kernel(sy), row = W * channels
  const source = field.slice(from * row, to * row)
  const line = new Float32Array(row)
  const count = to - from
  for (let y = 0; y < count; y++) {
    if (spent()) yield
    const at = y * row
    for (let i = 0; i < row; i++) line[i] = ky[0] * source[at + i]
    for (let j = 1; j < ky.length; j++) {
      const above = Math.max(0, y - j) * row, below = Math.min(count - 1, y + j) * row, k = ky[j]
      for (let i = 0; i < row; i++) line[i] += k * (source[above + i] + source[below + i])
    }
    const out = (from + y) * row
    for (let i = 0; i < row; i++) {
      let sum = kx[0] * line[i]
      for (let j = 1; j < kx.length; j++) {
        const left = i - j * channels, right = i + j * channels
        sum += kx[j] * (line[left < 0 ? i % channels : left] + line[right >= row ? row - channels + i % channels : right])
      }
      field[out + i] = sum
    }
  }
}

/** Linear light to an sRGB byte, by table: half a million `pow`s are not free. */
const SRGB = Uint8Array.from({ length: 4097 }, (_, i) => {
  const v = (i / 4096) ** 2
  return Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))
})

export function paintWaterfront(random) { return drain(waterfrontSteps(random)) }

/** The same picture for a host that spreads the work over several frames. It yields wherever `spent()` is true. */
export function* waterfrontSteps(random = dice(4798), spent = never) {
  return yield* drawWaterfront(random, spent)
}

function* drawWaterfront(random, spent, frontage) {
  // For a close view, keep the same outlines and window ranks before
  // rasterisation. No second town layout or additional random draws.
  let building
  /** The unlit night (linear), what glows on it, what each texel is, and the
   * rank of the light on it (0: none). */
  const dark = new Float32Array(W * H * 3)
  const glow = new Float32Array(W * H * 3)
  const code = new Float32Array(W * H)
  const isWall = Math.fround(CODE.wall)
  const rank = new Float32Array(W * H)
  const between = (a, b) => a + (b - a) * random()
  const pick = (list) => list[Math.floor(random() * list.length)]
  const row = (h) => SHORE - h * PY

  /** An outline, in metres from the left edge and above the water: covers what is behind it, lights included. */
  function shape(points, albedo, is) {
    if (building) building.walls.push({ points, albedo })
    const xs = points.map(p => p[0] * PX), ys = points.map(p => row(p[1]))
    const bottom = Math.min(SHORE, Math.ceil(Math.max(...ys)))
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < bottom; y++) {
      const cuts = []
      for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
        if (ys[i] > y + .5 !== ys[j] > y + .5) cuts.push(xs[i] + (y + .5 - ys[i]) / (ys[j] - ys[i]) * (xs[j] - xs[i]))
      }
      cuts.sort((a, b) => a - b)
      for (let c = 0; c + 1 < cuts.length; c += 2) {
        for (let x = Math.max(0, Math.round(cuts[c])); x < Math.min(W, Math.round(cuts[c + 1])); x++) {
          const i = y * W + x
          for (let k = 0; k < 3; k++) {
            dark[i * 3 + k] = albedo[k] * NIGHT_LIGHT[k]
            glow[i * 3 + k] = 0
          }
          code[i] = is
          rank[i] = 0
        }
      }
    }
  }
  const box = (x, h, w, tall, albedo, is = CODE.wall) =>
    shape([[x, h], [x + w, h], [x + w, h + tall], [x, h + tall]], albedo, is)

  /** Light on whole texels, where the wall still shows. */
  function light(x0, y0, w, tall, color, at) {
    if (building) building.panes.push({
      left: x0 / PX, bottom: (SHORE - y0 - tall) / PY, width: w / PX, height: tall / PY, color, at,
    })
    const left = Math.round(x0), top = Math.round(y0)
    for (let y = Math.max(0, top); y < Math.min(SHORE, top + tall); y++) {
      for (let x = Math.max(0, left); x < Math.min(W, left + w); x++) {
        const i = y * W + x
        if (code[i] !== isWall) continue
        rank[i] = at
        for (let k = 0; k < 3; k++) glow[i * 3 + k] = color[k]
      }
    }
  }

  /** A streak in the water, `d` metres below the shore at its brightest. */
  function streak(x, d, up, down, wide, color, at) {
    const reach = 2.2
    for (let y = Math.max(SHORE, Math.floor(SHORE + (d - reach * up) * PY)); y < Math.min(H, SHORE + (d + reach * down) * PY); y++) {
      const off = (y + .5 - SHORE) / PY - d
      const along = Math.exp(-((off / (off < 0 ? up : down)) ** 2))
      // The ripples break it, each row a little to one side.
      const broken = .62 + .38 * Math.sin(y * 1.15 + 9 * x) * Math.sin(y * .47 + 4 * x)
      const spread = wide * (1 + 1.6 * Math.max(0, off))
      const middle = x + (.0035 + .012 * Math.max(0, off)) * Math.sin(y * .9 + 40 * x)
      for (let px = Math.max(0, Math.floor((middle - 2 * spread) * PX)); px < Math.min(W, (middle + 2 * spread) * PX); px++) {
        const i = y * W + px
        const s = along * broken * Math.exp(-((((px + .5) / PX - middle) / spread) ** 2))
        if (s < .02) continue
        for (let k = 0; k < 3; k++) glow[i * 3 + k] = Math.max(glow[i * 3 + k], color[k] * s)
        rank[i] = Math.max(rank[i], at)
      }
    }
  }

  // The sky: deep overhead, paler over the city, with the stars added last.
  const zenith = [.0022, .0055, .017], low = [.042, .098, .175], over = [.1, .135, .175]
  for (let y = 0; y < SHORE; y++) {
    const up = (SHORE - y) / SHORE
    const sky = blend(blend(over, low, step(.1, .5, up)), zenith, step(.3, 1, up))
    for (let x = 0; x < W; x++) dark.set(sky, (y * W + x) * 3)
  }


  /** Rows of windows on a wall, `far` 0 on the quay to 1 in the haze. */
  function windows(x, foot, wall, floors, far, style) {
    const { across, w, tall, tones, bright, pairs, storey = STOREY, inset = .022 } = style
    const count = Math.max(1, Math.floor((wall - 2 * inset + across - w) / across))
    const start = x + (wall - (count - 1) * across - w) / 2
    for (let f = 0; f < floors; f++) {
      for (let i = 0; i < count; i++) {
        const nudge = pairs ? (i % 2 ? -.007 : .007) : 0
        const cols = Math.max(2, Math.round(w * PX)), rows = Math.max(3, Math.round(tall * PY * (f === floors - 1 && floors > 3 ? .8 : 1)))
        // Few burn bright: most rooms have one lamp on, or a drawn curtain.
        const power = 1.6 * bright * (.12 + .88 * random() ** 2.2) * (1 - .55 * far)
        const tone = blend(pick(tones), HAZE, .25 * far)
        const u = random()
        const at = mix(CODE.windows[0], CODE.windows[1], u)
        const left = (start + i * across + nudge) * PX, h = foot + f * storey + .3 * storey
        light(left, row(h) - rows, cols, rows, dim(tone, power), at)
        // Only what stands on the quay and is bright enough shows in the water.
        if (!far && power > .5 && random() < .6) {
          streak((left + cols / 2) / PX, STRETCH * (h + tall / 2), .035, .07, .011, dim(tone, .19 * power), at)
        }
      }
    }
  }

  const homes = () => ({
    across: between(.043, .06), w: between(.018, .027), tall: between(.021, .029),
    tones: random() < .5 ? [TONES[0], TONES[1], TONES[2]] : [TONES[0], TONES[1], TONES[1], TONES[3], TONES[4]],
    bright: between(.55, 1), pairs: random() < .3,
  })

  /** Two or three chimneys along a ridge. */
  const chimneys = (x, w, h, albedo) => {
    for (let i = 0, n = 1 + Math.floor(random() * 3); i < n; i++) box(x + w * between(.12, .85), h - .03, .017, between(.045, .06), albedo, CODE.roof)
  }

  /** One house from its left wall; `far` hazes it. Returns its width. */
  function house(kind, x, foot, floors, far) {
    if (frontage && !far) building = { walls: [], panes: [] }
    const hazed = (c) => blend(c, HAZE, far)
    const plaster = hazed(pick(kind === 'office' || kind === 'tower' ? STONE : PLASTER))
    const roof = hazed(pick(ROOFS))
    const eaves = foot + floors * STOREY + .012
    const trim = dim(plaster, 1.3)
    const style = homes()
    let w = between(.3, .56)
    if (kind === 'gable') {
      w = between(.2, .27)
      const peak = between(.09, .14)
      box(x, foot, w, eaves - foot, plaster)
      if (random() < .5) {
        // Stepped, each step a stair of the same wall under its own coping.
        for (let i = 0; i < 4; i++) {
          const cut = w * (.09 + .1 * i)
          box(x + cut, eaves + peak * i / 4, w - 2 * cut, peak / 4 + .001, plaster)
          box(x + cut - .004, eaves + peak * (i + 1) / 4, w - 2 * cut + .008, .007, roof, CODE.roof)
        }
      } else {
        shape([[x - .006, eaves - .004], [x + w / 2, eaves + peak + .012], [x + w + .006, eaves - .004]], roof, CODE.roof)
        shape([[x + .008, eaves - .004], [x + w / 2, eaves + peak - .006], [x + w - .008, eaves - .004]], plaster, CODE.wall)
      }
      windows(x + w * .25, eaves - .004, w * .5, 1, far, { ...style, across: .05 })
      windows(x, foot + STOREY, w, floors - 1, far, style)
    } else if (kind === 'mansard') {
      w = between(.38, .6)
      const steep = .062, flat = .03
      chimneys(x + .05, w - .1, eaves + steep + flat, dim(plaster, .6))
      box(x, foot, w, eaves - foot, plaster)
      shape([[x - .005, eaves], [x + .028, eaves + steep], [x + .09, eaves + steep + flat], [x + w - .09, eaves + steep + flat], [x + w - .028, eaves + steep], [x + w + .005, eaves]], roof, CODE.roof)
      const dormers = Math.max(2, Math.round((w - .08) / .1))
      for (let i = 0; i < dormers; i++) {
        const at = x + .05 + (w - .1) * (i + .5) / dormers
        shape([[at - .019, eaves + .006], [at - .019, eaves + .043], [at, eaves + .056], [at + .019, eaves + .043], [at + .019, eaves + .006]], plaster, CODE.wall)
        windows(at - .019, eaves - .004, .038, 1, far, { ...style, w: .016, tall: .021, across: .05, inset: .004 })
      }
      windows(x, foot + STOREY, w, floors - 1, far, style)
    } else if (kind === 'warehouse') {
      w = between(.42, .55)
      box(x, foot, w, eaves - foot, plaster)
      shape([[x - .008, eaves], [x + w / 2, eaves + .105], [x + w + .008, eaves]], roof, CODE.roof)
      shape([[x + .012, eaves], [x + w / 2, eaves + .09], [x + w - .012, eaves]], plaster, CODE.wall)
      windows(x + w * .3, eaves + .002, w * .4, 1, far, { ...style, across: .055 })
      windows(x, foot + STOREY, w, floors - 1, far, { ...style, across: .078, w: .031, tall: .02, pairs: false })
    } else if (kind === 'office') {
      w = between(.45, .7)
      box(x, foot, w, eaves - foot, plaster)
      box(x + w * between(.15, .5), eaves, w * .28, .026, dim(plaster, .7), CODE.roof)
      windows(x, foot + STOREY, w, floors - 1, far, { across: .056, w: .046, tall: .02, tones: [TONES[3], TONES[1], TONES[3]], bright: .62 })
    } else if (kind === 'tower') {
      w = between(.19, .26)
      box(x, foot, w, eaves - foot, plaster)
      box(x + w * .2, eaves, w * .6, .035, dim(plaster, .8), CODE.roof)
      windows(x, foot + STOREY, w, floors - 1, far, { across: .036, w: .02, tall: .022, tones: TONES, bright: .8, inset: .012 })
    } else {
      // Eaves to the street under a plain pitched roof.
      const pitch = between(.05, .085)
      chimneys(x + .03, w - .06, eaves + pitch, dim(plaster, .6))
      box(x, foot, w, eaves - foot, plaster)
      shape([[x - .006, eaves], [x + .045, eaves + pitch], [x + w - .045, eaves + pitch], [x + w + .006, eaves]], roof, CODE.roof)
      windows(x, foot + STOREY, w, floors - 1, far, style)
    }
    box(x, eaves - .007, w, .007, trim)
    // The street floor: shops and cafés, wider panes that stay lit longer.
    box(x, foot, w, STOREY * .94, dim(plaster, .72))
    if (!far) {
      const shops = Math.max(1, Math.round(w / .1))
      for (let i = 0; i < shops; i++) {
        if (random() < .25) continue
        const cols = Math.round(between(.024, .068) * PX), rows = Math.round(between(.02, .027) * PY)
        const at = mix(CODE.windows[0], CODE.windows[1], Math.min(1, random() * .75 + .3))
        const tone = dim(pick([TONES[0], TONES[1], TONES[1], TONES[3]]), between(.4, 1))
        const middle = x + w * (i + between(.4, .6)) / shops
        light(middle * PX - cols / 2, row(foot + .007) - rows, cols, rows, tone, at)
        streak(middle, STRETCH * (foot + .02), .03, .06, .02, dim(tone, .22), at)
      }
    }
    if (building) {
      // The painting keeps the cropped buildings that run off the ends.
      if (x >= .008 && x + w <= WINDOW_SPAN.width - .008) frontage.houses.push(building)
      building = null
    }
    return w
  }

  /** A church: a tower with a slender spire, and its nave beside it. */
  function church(x, foot, tall, w, far, albedo, spire, side) {
    const wall = blend(albedo, HAZE, far), tin = blend(spire, HAZE, far)
    const top = foot + tall * .52
    const nave = [x + (side > 0 ? w : -.42), foot, .42, top * .52]
    box(...nave, wall)
    shape([[nave[0] - .01, foot + nave[3]], [nave[0] + .05, foot + nave[3] + .11], [nave[0] + .37, foot + nave[3] + .11], [nave[0] + .43, foot + nave[3]]], tin, CODE.roof)
    box(x, foot, w, top - foot, wall)
    // Corner gables, then the needle, too steep for snow.
    shape([[x - .004, top], [x + w * .5, top + .06], [x + w + .004, top]], wall, CODE.wall)
    shape([[x + w * .02, top], [x + w * .24, top + .07], [x + w * .5, foot + tall], [x + w * .76, top + .07], [x + w * .98, top]], tin, CODE.wall)
    // The belfry's louvres and a clock.
    for (const at of [.3, .58]) light((x + w * at) * PX, row(top - .035), Math.max(2, Math.round(.016 * PX)), Math.round(.036 * PY), dim(TONES[0], .16), .7)
    light((x + w / 2) * PX - 1.5, row(top - .085), 3, 6, dim(TONES[1], .5), .95)
  }

  // Farthest: a low ridge of roofs in the haze.
  for (let x = -.1; x < WINDOW_SPAN.width;) {
    if (spent()) yield
    x += house(pick(['pitched', 'office', 'gable', 'pitched']), x, .05, 5 + Math.floor(random() * 3), .74) + between(-.02, .06)
  }
  // Then the taller town: two churches, two towers, and houses between.
  const spires = [between(1.55, 1.85), between(5.75, 6.05)]
  church(spires[0], .1, .74, .15, .5, [.36, .16, .11], [.14, .3, .25], 1)
  church(spires[1], .1, .56, .17, .46, [.5, .47, .42], [.09, .1, .12], -1)
  for (const x of [between(3.35, 3.6), between(4.1, 4.3), between(7.1, 7.3)]) house('tower', x, .05, 9 + Math.floor(random() * 3), .5)
  for (let x = -.15; x < WINDOW_SPAN.width;) {
    if (spent()) yield
    const near = spires.some(s => x > s - .75 && x < s + .55)
    x += house(pick(['mansard', 'pitched', 'office', 'gable']), x, .04, near ? 4 : 5 + Math.floor(random() * 2), .36) + between(0, .1)
  }
  // The quay's own row, no kind twice in a row and here and there a street.
  const KINDS = ['mansard', 'gable', 'pitched', 'gable', 'warehouse', 'office', 'mansard']
  for (let x = -.12, last = ''; x < WINDOW_SPAN.width;) {
    if (spent()) yield
    const kind = pick(KINDS.filter(k => k !== last || k === 'gable'))
    const floors = kind === 'warehouse' ? 3 : kind === 'office' ? 4 + Math.floor(random() * 2) : 3 + Math.floor(random() * 3)
    x += house(kind, x, QUAY, floors, 0) + (random() < .22 ? between(.03, .07) : 0)
    last = kind
  }

  // The quay wall and its lamps. The boats float in front of it (`boats.ts`).
  box(0, 0, WINDOW_SPAN.width, QUAY, [.3, .29, .28])
  box(0, QUAY - .005, WINDOW_SPAN.width, .005, [.5, .49, .46])
  const lamps = []
  for (let x = .17; x < WINDOW_SPAN.width; x += .374) lamps.push({ x: (Math.round(x * PX) + .5) / PX, h: QUAY + .074 })
  for (const { x, h } of lamps) {
    box(x - .5 / PX, QUAY, 1 / PX, h - QUAY, [.05, .05, .05])
    // Its rank reaches further than its bulb, for a small halo.
    const cx = Math.floor(x * PX), cy = Math.round(row(h))
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const far = Math.hypot(dx, dy / 2), i = (cy + dy) * W + cx + dx
        if (far > 2.3 || cx + dx < 0 || cx + dx >= W) continue
        rank[i] = CODE.lamp
        for (let k = 0; k < 3; k++) glow[i * 3 + k] = far < 1.6 ? 1.15 * LAMP[k] : .2 * LAMP[k]
      }
    }
  }

  // The water: the town upside down, drawn out and dimmed, over the sky's
  // paler mirror, and broken by ripples that widen toward the guest.
  const ripple = Float32Array.from({ length: 4096 }, () => random())
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = step(0, 1, x - xi), fy = step(0, 1, y - yi)
    const at = (i, j) => ripple[(i * 57 + j * 131) & 4095]
    return mix(mix(at(xi, yi), at(xi + 1, yi), fx), mix(at(xi, yi + 1), at(xi + 1, yi + 1), fx), fy)
  }
  for (let y = SHORE; y < H; y++) {
    if (spent()) yield
    const d = (y + .5 - SHORE) / PY
    const swell = 9 / (.5 + 4 * d)
    for (let x = 0; x < W; x++) {
      const wave = noise(x / 46 + 7, d * PY / 6 * swell / 9) - .5
      const from = Math.round(SHORE - 1 - (d + .03 * wave * (1 + 4 * d)) / STRETCH * PY)
      const source = Math.max(0, Math.min(SHORE - 1, from)) * W + Math.min(W - 1, Math.max(0, Math.round(x + 5 * wave)))
      const city = code[source] ? 1 : 0
      const i = y * W + x
      const shine = (.44 - .3 * Math.min(1, d / .5)) * (1 + .5 * wave)
      for (let k = 0; k < 3; k++) dark[i * 3 + k] = [.003, .008, .014][k] + shine * dark[source * 3 + k]
      code[i] = city * CODE.wall * (1 - .5 * step(.2, .5, d))
    }
  }
  for (const { x, h } of lamps) streak(x, STRETCH * h, .07, .19, .0135, dim(LAMP, .62), CODE.lamp)

  // Soft with distance, the same amount both ways on the glass.
  let top = 0
  while (!code.subarray(top * W, (top + 1) * W).some(Boolean)) top++
  top -= 12
  const soft = .0072
  yield* blur(dark, 3, soft * PX, soft * PY, top, H, spent)
  yield* blur(glow, 3, soft * PX, soft * PY, SHORE - Math.ceil(.62 * PY), H, spent)
  // The mirrored roofs' edge dissolves in the ripples.
  yield* blur(code, 1, .6, 1.1, top, SHORE, spent)
  yield* blur(code, 1, 3, 9, SHORE, H, spent)

  // How high the roofs reach, read off the finished picture itself.
  const skyline = new Float32Array(W)
  for (let x = 0; x < W; x++) {
    let y = top
    while (2 * code[y * W + x] < CODE.roof) y++
    skyline[x] = 1 - y / H
  }

  // A few faint stars, clear of the haze over the roofs.
  for (let i = 0; i < 170; i++) {
    const x = Math.floor(random() * W), y = Math.floor(random() ** 1.4 * 215)
    const s = .05 + .4 * random() ** 3
    // Never in front of a spire.
    if (code[(y + 1) * W + x]) continue
    for (let k = 0; k < 3; k++) for (const j of [0, 1]) dark[((y + j) * W + x) * 3 + k] += s * [.8, .9, 1][k]
  }

  const data = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++) {
    if (spent()) yield
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = ((H - 1 - y) * W + x) * 4
      for (let k = 0; k < 3; k++) {
        // No light outside its own rank, or it would linger once it is out.
        data[o + k] = SRGB[Math.round(4096 * Math.sqrt(Math.min(1, dark[i * 3 + k] + (rank[i] ? glow[i * 3 + k] : 0))))]
      }
      data[o + 3] = Math.round(255 * (rank[i] || code[i]))
    }
  }
  return { data, skyline, lamps }
}
function dice(seed) {
  let s = seed
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
export const PERSON = { height: .029, step: .0115, beyond: .06 }
export const PROMENADE_LIMIT = { high: 20, low: 14 }
/** The hardiest walkers come first. The host chooses how many are out. */
export const STROLLERS = (() => {
  const random = dice(5075)
  return Array.from({ length: PROMENADE_LIMIT.high }, (_, i) => ({
    side: i % 2 ? -1 : 1,
    from: (Math.floor(i / 2) + .2 + .6 * random()) / 10,
    speed: (.017 + .009 * random()) * (random() < .5 ? -1 : 1),
    size: 1.1 + .18 * random(),
    pair: i % 3 === 1,
    coat: random(),
  }))
})()

// Fixed dry-weather silhouettes from quay-life, on the paving in the painting.
// The app still decides whether and how to animate people in its own view.
function promenade(data, day, low, frontage) {
  const way = WINDOW_SPAN.width + 2 * PERSON.beyond
  const coats = [0x29304a, 0x9b2518, 0x272422, 0xa57e40, 0x275547, 0x29427c]
  for (const who of STROLLERS.slice(0, Math.round((low ? PROMENADE_LIMIT.low : PROMENADE_LIMIT.high) * (day ? 1 : .6)))) {
    if (who.side < 0) continue
    for (let i = 0; i <= Number(who.pair); i++) {
      const centre = Math.round((who.from * way - PERSON.beyond - i * .01) * PX)
      const height = Math.round(PERSON.height * PY * who.size / (1 + i * .07))
      const coat = coats[Math.floor(((who.coat + .45 * i) % 1) * 6)]
      if (frontage) frontage.walkers.push({ x: centre / PX, height: height / PY, coat })
      for (let y = 0; y < height; y++) {
        const c = y < height * .37 ? 0x242225 : y < height * .82 ? coat : 0x856353
        const at = ((H - SHORE + Math.round(QUAY * PY) + y) * W + centre) * 4
        for (let k = 0; k < 3; k++) data[at + k] = ((c >> (16 - k * 8)) & 255) * (day ? 1 : .42)
      }
    }
  }
}

const linear = Float32Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + .055) / 1.055) ** 2.4)

// Bake the host's window-view pass into ordinary glTF pixels. Never use
// ranks as transparency. Keep the original bottom row first for the unflipped DataTexture and its UVs.
export function quayMap(day, low, frontage) {
  const { data, lamps } = drain(drawWaterfront(dice(4798), never, frontage))
  if (frontage) frontage.lamps = lamps
  const lit = litThreshold({ daylight: Number(day), late: 0 })
  const scale = low ? 2 : 1, pixels = new Uint8Array(W * H * 4 / scale ** 2)
  const skyLow = [.62,.7,.78], skyHigh = [.42,.56,.76]
  const unlit = [.007,.012,.021], dimWater = [.009,.015,.022]
  const glass = [.11,.13,.15], reflected = [.15,.2,.21], cap = [.62,.64,.67]
  for (let y = 0; y < H; y++) {
    const water = y < H - SHORE, sky = step(.42, 1, y / H)
    for (let x = 0; x < W; x++) {
      const i = 4 * (y * W + x), rank = data[i + 3] / 255
      const pane = step(.25, .31, rank), built = step(0, CODE.roof, rank)
      const over = lit + .05 * Math.sin(x / W * 47 + y / H * 23)
      const on = step(over - .015, over + .015, rank)
      for (let k = 0; k < 3; k++) {
        const painted = linear[data[i + k]]
        let c = mix(painted, (water ? dimWater : unlit)[k], pane * (1 - on))
        if (day) {
          const heaven = mix(skyLow[k], skyHigh[k], sky)
          const wall = mix(Math.min(cap[k], painted * DAYLIGHT[k] / NIGHT_LIGHT[k]),
            (water ? reflected : glass)[k], pane * (water ? .97 : .85))
          const daylight = water ? mix(.5 * heaven, .8 * wall, .7 * step(0, CODE.wall, rank))
            : mix(heaven, mix(wall, heaven, .07), built)
          c = mix(c, daylight, .94)
        }
        data[i + k] = SRGB[Math.round(4096 * Math.sqrt(c))]
      }
    }
  }
  promenade(data, day, low, frontage)
  for (let y = 0, dest = 0; y < H; y += scale) for (let x = 0; x < W; x += scale) {
    const src = (y * W + x) * 4
    for (let k = src; k < src + 3; k++) pixels[dest++] = low
      ? (data[k] + data[k+4] + data[k+4*W] + data[k+4*W+4]) / 4 : data[k]
    pixels[dest++] = 255
  }
  const map = new DataTexture(pixels, W / scale, H / scale)
  map.colorSpace = SRGBColorSpace
  map.needsUpdate = true
  return map
}
