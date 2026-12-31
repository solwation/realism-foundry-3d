import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MirroredRepeatWrapping, PlaneGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { lattice, noise } from './finishes.ts'
import { blockAt, floors, parquet, pick, pixels, sheet, wave } from './parquet.js'

// Floors, worktops and wall slabs with a real scale: 1 in a texture is always a number of metres.
const mix = (a, b, t) => a + (b - a) * t
const clamp = (n, low, high) => Math.min(high, Math.max(low, n))
export const smooth = (n, a, b) => { const t = clamp((n - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export function limits(values, ranges) {
  for (const [name, [low, high]] of Object.entries(ranges)) {
    if (!Number.isFinite(values[name]) || values[name] < low || values[name] > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
}
/** Roughness of a surface that measures `base` at the default gloss of 0.7. */
export const shine = (base, gloss) => gloss < .7 ? mix(.78, base, gloss / .7) : mix(base, .35 * base, (gloss - .7) / .3)

/** A moulding round the inside of a w by d opening, mitred at its corners. profile lists
 * [in from the edge, height] from the frame to the panel. It faces down and in.
 * The same profile listed backwards faces up and out, as the edge of a slab does. */
export function moulding(w, d, profile) {
  const position = [], index = [], corners = inset => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [sx * (w / 2 - inset), sz * (d / 2 - inset)])
  for (let s = 0; s < 4; s++) {
    const start = position.length / 3
    for (const [inset, y] of profile) {
      const at = corners(inset), a = at[s], b = at[(s + 1) % 4]
      position.push(a[0], y, a[1], b[0], y, b[1])
    }
    for (let k = 0; k < profile.length - 1; k++) {
      const v = start + 2 * k
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(position, 3))
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// A table, because the grain of one worktop asks for four million sines. TURN * x is the place of x in it.
const SINES = Float64Array.from({ length: 16384 }, (_, i) => Math.sin(i * Math.PI / 8192)), TURN = 8192 / Math.PI

// Each finish makes a painter. It is told where the columns and the rows of points are, in metres, and
// that a pixel is the mean of `fine` by `fine` of them. Then it writes the colours of one row of pixels,
// 0–255, in four numbers for each.
// Straight walnut grain that ripples round the darker heartwood. It repeats after 1.68 m along X.
function walnut({ base, contrast = 1 }, seed) {
  const random = noise(4320 + seed), fibres = Float64Array.from({ length: 2048 }, random), scale = 1024 / 1.68
  // noise() again, written out below: the specks are drawn one for each point.
  let state = fibres[2047] * 4294967296 | 0
  return (xs, zs, fine) => {
    // What only the column decides.
    const turn = xs.map(x => x * scale * Math.PI / 512), wave = turn.map(Math.sin)
    return (row, out) => {
      let s = state
      for (let x = 0; x < xs.length / fine; x++) {
        let sum = 0
        for (let v = 0; v < fine; v++) for (let u = 0; u < fine; u++) {
          const t = turn[fine * x + u], y = zs[fine * row + v] * scale
          const d = y + 6 * SINES[TURN * (t + y * .026) & 16383] + 1.8 * SINES[TURN * (t * 3 - y * .037) & 16383]
          const ring = TURN * (d + 19 * SINES[TURN * (d * .032 + wave[fine * x + u]) & 16383])
          s = Math.imul(s, 1664525) + 1013904223 | 0
          sum += .95 + contrast * (.13 * SINES[.16 * ring & 16383] + .09 * SINES[.47 * ring & 16383] + .06 * SINES[2.4 * ring & 16383]
            + .28 * (fibres[Math.floor(4 * d) & 2047] - .5) + .17 * ((s >>> 0) / 4294967296 - .5))
        }
        for (let c = 0; c < 3; c++) out[4 * x + c] = base[c] * sum / fine / fine
      }
      state = s
    }
  }
}
/** A painter from a function that gives the colour of any point. */
const anywhere = at => (xs, zs, fine) => (row, out) => {
  out.fill(0)
  for (let i = 0; i < xs.length * fine; i++) {
    const x = i % xs.length
    at(xs[x], zs[fine * row + Math.floor(i / xs.length)]).forEach((n, c) => { out[4 * Math.floor(x / fine) + c] += n / fine / fine })
  }
}
// Veins follow the bed of the stone in sets of wandering lines. Each line has its own strength,
// thins out and breaks, with a sharp core and a soft halo. Distances are metres.
function marble({ base, cloud, vein, strength }, seed) {
  const s = 300 + 97 * seed, fbm = (x, z, k) => .55 * sheet(x, z, k) + .3 * sheet(2.1 * x + 7, 2.1 * z, k + 11) + .15 * sheet(4.3 * x, 4.3 * z + 3, k + 23) - .5
  // [direction, distance between lines, width, strength, share of the line that shows]
  const sets = [[.62, .34, .0042, 1, .66], [.5, .19, .0016, .62, .55], [-.35, .24, .0012, .5, .42], [1.05, .11, .0007, .4, .42], [.35, .06, .0005, .3, .4]].map(([turn, apart, ...rest], i) => [Math.cos(turn), Math.sin(turn), apart, ...rest, s + 5 * i])
  return (x, z) => {
    x += 20
    z += 20
    // One warp for all sets, from slow folds to a jagged edge.
    const dx = .3 * fbm(2.1 * x, 2.1 * z, s) + .05 * (sheet(13 * x, 13 * z, s + 1) - .5) + .009 * (sheet(70 * x, 70 * z, s + 2) - .5)
    const dz = .3 * fbm(2.1 * x, 2.1 * z, s + 40) + .05 * (sheet(13 * x, 13 * z, s + 3) - .5) + .009 * (sheet(70 * x, 70 * z, s + 4) - .5)
    let veins = 0, mist = 0
    for (const [c, n, apart, wide, strong, shown, k] of sets) {
      const u = (x + dx) * c + (z + dz) * n, v = (z + dz) * c - (x + dx) * n, line = Math.round(v / apart + .7 * (wave(1.3 * u, k) - .5)), at = v / apart + .7 * (wave(1.3 * u, k) - .5) - line
      const own = pick(line, k, 1), here = smooth(sheet(2.6 * u, 9 * line, k + 60) * .7 + .3 * own, 1 - shown - .16, 1 - shown + .2), dist = Math.abs(at) * apart
      const w = wide * (.35 + 1.6 * own * sheet(5 * u, 3 * line, k + 61))
      veins = Math.max(veins, strong * here * (.8 * Math.exp(-((dist / w) ** 1.5)) + .2 * Math.exp(-dist / (7 * w))))
      // The stain spreads further to one side.
      mist = Math.max(mist, strong * here * Math.exp(-dist / (at > 0 ? .008 + 5 * w : .02 + 13 * w)))
    }
    // Feathery grey bands lie along the bed.
    const bed = [.81 * (x + dx) + .58 * (z + dz), .81 * (z + dz) - .58 * (x + dx)], body = .65 * smooth(fbm(1.3 * bed[0], 5.5 * bed[1], s + 80), -.06, .26) + .35 * smooth(fbm(6 * bed[0], 26 * bed[1], s + 83), -.05, .3), crystal = 1 + .03 * (pick(Math.floor(x / .0022), Math.floor(z / .0022), s) - .5)
    veins *= strength
    return base.map((n, c) => 255 * mix(mix(n, cloud[c], clamp(.75 * mist + .8 * body, 0, 1)), vein[c], veins) * crystal)
  }
}
// Polished terrazzo. Each cell holds one rotated fragment inside its boundary.
// Coordinates in metres keep the same cut when a worktop is resized.
function speckled({ base, chips }, seed) {
  const layers = [.032, .014, .006].map((pitch, i) => {
    const salt = 131 * seed + 17 * i
    // Keep only the most recent row in each column during rasterisation.
    const cells = []
    function fragment(col, row) {
      const rand = k => pick(col, row, salt + k)
      if (rand(0) < .16) return { row }
      const angle = Math.PI * rand(1), c = Math.cos(angle), s = Math.sin(angle)
      return { row, c, s, dx: .18 * (rand(2) - .5), dz: .18 * (rand(3) - .5),
        stretch: 1.05 + .85 * rand(4), r: .23 + .15 * rand(5),
        mineral: chips[Math.floor(rand(6) * chips.length)], shade: .9 + .2 * rand(7) }
    }
    return (x, z) => {
      const col = Math.floor(x / pitch), row = Math.floor(z / pitch)
      if (cells[col]?.row !== row) cells[col] = fragment(col, row)
      const { mineral, shade, c, s, dx, dz, stretch, r } = cells[col]
      if (!mineral) return
      const u = x / pitch - col - .5 + dx, v = z / pitch - row - .5 + dz
      const a = u * c + v * s, b = (v * c - u * s) * stretch
      // Round the corners of a broken, asymmetric shard.
      const edge = Math.max(.83 * Math.sqrt(a * a + b * b), a + .29 * b, -.81 * a + .62 * b, -.68 * a - .78 * b, .84 * b, -.94 * b)
      const cover = smooth(r - edge, -.0009 / pitch, .0009 / pitch)
      if (cover) return { cover, mineral, shade: shade + .09 * a }
    }
  })
  return (x, z) => {
    const cloud = 1 + .09 * (sheet(9 * x, 9 * z, seed) - .5) + .045 * (sheet(130 * x, 130 * z, seed + 1) - .5)
    const rgb = [base[0] * cloud, base[1] * cloud, base[2] * cloud, 0]
    // Drift across the cut so neighbouring chips do not line up in rows.
    const u = x + .04 + .026 * (sheet(13 * x, 12 * z, seed + 2) - .5)
    const v = z + .04 + .026 * (sheet(12 * x, 13 * z, seed + 3) - .5)
    for (const layer of layers) {
      const chip = layer(u, v)
      if (!chip) continue
      for (let c = 0; c < 3; c++) rgb[c] = mix(rgb[c], chip.mineral[c] * chip.shade, chip.cover)
      rgb[3] = chip.cover
      break
    }
    return rgb
  }
}
const RED_WALNUT = 0xbb9386
/** The slab finishes: how to paint them, the polish they start from and the three tones. */
const SLABS = {
  varnish: { paint: walnut, rough: .13, metalness: .16, natural: { base: [119, 60, 33], color: RED_WALNUT }, light: { base: [186, 134, 84], contrast: .55 }, dark: { base: [119, 60, 33], color: 0x6b4a40 } },
  marble: { paint: (...own) => anywhere(marble(...own)), rough: .11,
    natural: { base: [.89, .885, .87], cloud: [.585, .605, .62], vein: [.36, .38, .4], strength: .9 },
    light: { base: [.91, .87, .8], cloud: [.76, .665, .54], vein: [.5, .37, .24], strength: .85 },
    dark: { base: [.06, .058, .062], cloud: [.15, .145, .148], vein: [.86, .83, .78], strength: .9 } },
  stone: { paint: (...own) => anywhere(speckled(...own)), rough: .16,
    natural: { base: [139, 137, 131], chips: [[68, 73, 75], [202, 195, 178], [104, 100, 92], [174, 151, 129]] },
    light: { base: [205, 200, 187], chips: [[153, 145, 127], [238, 234, 224], [174, 177, 175], [211, 176, 144]] },
    dark: { base: [42, 43, 46], chips: [[22, 23, 26], [90, 94, 97], [68, 60, 53], [119, 108, 93]] } }
}
export const surfaceFinishes = [...Object.keys(floors), ...Object.keys(SLABS)]

// The painted part of a slab is at most this long. Longer slabs repeat it, mirrored
// like book-matched veneer, except along the walnut, whose grain meets itself.
const PART = 1.68

function paint(finish, tone, seed, width, depth, size, thickness) {
  const wood = finish === 'varnish', w = Math.min(PART, width), d = wood ? depth : Math.min(PART, depth)
  const k = size / Math.max(w, Math.min(PART, d)), columns = Math.round(w * k), face = Math.min(size, Math.round(d * k))
  const cut = wood ? Math.ceil(thickness * k) : 0, rows = wood ? face + 2 + cut : face
  const fine = size < 1024 ? 2 : 1, data = new Uint8Array(columns * rows * 4)
  const coverage = finish === 'stone' && size === 1024 ? new Uint8Array(columns * rows) : null
  // A small map averages four points, or fibres finer than its pixels turn into patterns.
  const points = (count, metres) => Float64Array.from({ length: count * fine }, (_, i) => (Math.floor(i / fine) + (i % fine + .5) / fine) / count * metres)
  const row = SLABS[finish].paint(SLABS[finish][tone], seed)(points(columns, w), points(face, d), fine), line = new Float64Array(4 * columns)
  for (let y = 0, i = 0; y < face; y++) {
    row(y, line)
    for (let x = 0; x < columns; x++, i += 4) {
      for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, line[4 * x + c] + .5))
      if (coverage) coverage[i / 4] = Math.round(255 * line[4 * x + 3])
      data[i + 3] = 255
    }
  }
  if (wood) {
    // Pack the saw cut below the face with a two-row gutter. Across the
    // cut, arcs from successive staves repeat at the same scale in metres.
    const { base, contrast = 1 } = SLABS[finish][tone], staves = Math.max(1, Math.round(w / .14))
    data.copyWithin(face * columns * 4, (face - 1) * columns * 4, face * columns * 4)
    for (let y = -1; y < cut; y++) for (let x = 0; x < columns; x++) {
      const along = (x + .5) / columns * staves, stave = Math.floor(along)
      const z = (along - stave - .5) * w / staves, down = thickness * (y + .5) / cut
      const radius = Math.hypot(z, down + .016 + .04 * pick(stave, 1, seed))
      const ring = Math.cos(2 * Math.PI * (radius / .008 + .18 * Math.sin(radius * 160)))
      const shade = .91 + contrast * (.11 * ring - .16 * ring ** 4 + .25 * (pick(x, y, seed) - .5))
      const i = ((face + 2 + y) * columns + x) * 4
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(base[c] * shade)
      data[i + 3] = 255
    }
  }
  const map = pixels(data, columns, rows, true)
  if (finish !== 'varnish') map.wrapS = MirroredRepeatWrapping
  map.wrapT = MirroredRepeatWrapping
  // Sample the same mirrored tile on the separate whole-slab wear UVs.
  function mirror(t, count) {
    const i = Math.floor(t * count) % (2 * count)
    return i < count ? i : 2 * count - 1 - i
  }
  const mineral = coverage && ((x, z) => coverage[mirror(z / d, rows) * columns + mirror(x / w, columns)] / 255)
  return { map, mineral, tile: [w, d * rows / face], endBand: cut / rows }
}

/** How hands, sleeves and glasses have left the polish of a whole slab, seen from above with
 * the user's edge at +Z: roughness in green, full blue. wear 0.5 is a well-kept bar.
 * wiped is a patch { x, z, rx, rz } in metres that somebody polishes. */
export function wornPolish(options) {
  return polishMap(options)
}

function polishMap({ width, depth, rough = .13, wear = .5, seed = 1, wiped }, mineralAt) {
  const random = noise(4381 + seed), broad = lattice(9, random), fine = lattice(160, random)
  const pixel = Math.max(.0013, Math.max(width, depth) / 2560), columns = Math.max(8, Math.round(width / pixel)), rows = Math.max(8, Math.round(depth / pixel)), px = columns / width
  const field = new Float32Array(columns * rows)
  // A row runs at one height through both noises, so it only has to blend their columns.
  const [wide, narrow] = [[broad, 9, .035], [fine, 160, .02]].map(([at, cells, amount]) => {
    const blend = Float64Array.from({ length: columns }, (_, x) => (x + .5) / columns * cells), left = Int32Array.from(blend), line = new Float64Array(cells + 1)
    for (let x = 0; x < columns; x++) { const f = blend[x] - left[x]; blend[x] = f * f * (3 - 2 * f) }
    return { at, cells, amount, blend, left, line }
  })
  for (let y = 0; y < rows; y++) {
    const v = (y + .5) / rows, wz = (v - .5) * depth, field0 = y * columns
    for (const { at, cells, line } of [wide, narrow]) for (let c = 0; c <= cells; c++) line[c] = at(c / cells, v)
    // Edges go dull where elbows and cuffs rest.
    const front = Math.max(0, 1 - (1 - v) * depth / .035), rear = Math.max(0, 1 - v * depth / .02), dull = 2 * wear * (.14 * front * front + .06 * rear)
    const reach = wiped ? 1 - ((wz - wiped.z) / wiped.rz) ** 2 : 0
    for (let x = 0; x < columns; x++) {
      let r = rough
      for (const { amount, blend, left, line } of [wide, narrow]) r += amount * (line[left[x]] + (line[left[x] + 1] - line[left[x]]) * blend[x] - .5)
      if (mineralAt) r += rough * (.12 - .34 * mineralAt((x + .5) / columns * width, v * depth))
      const dx = ((x + .5) / columns - .5) * width - (wiped?.x ?? 0)
      if (reach > 0 && (dx / wiped.rx) ** 2 < reach) {
        const dz = wz - wiped.z, k = (1 - Math.hypot(dx / wiped.rx, dz / wiped.rz)) ** .7
        r = r * (1 - k) + (.58 * rough + .02 * (.5 + .5 * Math.sin(40 * Math.hypot(dx, dz) + 6 * Math.atan2(dz, dx)))) * k
      }
      field[field0 + x] = r + dull
    }
  }
  const stamp = (cx, cz, radius, apply) => {
    const x0 = Math.floor((cx + width / 2 - radius) * px), x1 = Math.ceil((cx + width / 2 + radius) * px)
    const y0 = Math.floor((cz + depth / 2 - radius) * px), y1 = Math.ceil((cz + depth / 2 + radius) * px)
    for (let y = Math.max(0, y0); y <= Math.min(rows - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(columns - 1, x1); x++) {
      const dx = x / px - (cx + width / 2), dz = y / px - (cz + depth / 2)
      field[y * columns + x] += apply(Math.hypot(dx, dz), Math.atan2(dz, dx))
    }
  }
  const area = width * depth, deep = .5 + wear
  // Rings where glasses stood: a dried edge, often broken, and a faint bloom inside.
  for (let i = Math.round(12.05 * area * wear); i > 0; i--) {
    const cx = (random() - .5) * Math.max(0, width - .3), cz = depth * (-.1 + .55 * random()), radius = .03 + .012 * random()
    const gap = 6.283 * random(), open = 1.2 * random(), strength = deep * (.2 + .16 * random())
    stamp(cx, cz, radius + .006, (dist, angle) => {
      const broken = Math.abs((angle - gap + 9.425) % 6.283 - 3.1416) < open / 2 ? .25 : 1, edge = Math.max(0, 1 - Math.abs(dist - radius) / .0034)
      return strength * broken * edge * edge + (dist < radius ? .018 : 0)
    })
  }
  // Soft smudges from hands and sleeves.
  for (let i = Math.round(16.3 * area * wear); i > 0; i--) {
    const cx = (random() - .5) * width, cz = (random() - .5) * depth, radius = .02 + .05 * random(), strength = deep * (.03 + .06 * random())
    stamp(cx, cz, radius, dist => strength * Math.max(0, 1 - dist / radius) ** 2)
  }
  const data = new Uint8Array(columns * rows * 4)
  for (let i = 0; i < field.length; i++) {
    data[4 * i + 1] = clamp(Math.round(field[i] * 255), 0, 255)
    data[4 * i + 2] = data[4 * i + 3] = 255
  }
  const map = pixels(data, columns, rows, false)
  map.wrapS = map.wrapT = ClampToEdgeWrapping
  map.channel = 1
  return map
}

// Cut a polygon in X and Z to the half-plane where axis * sign is at most limit.
function cut(points, axis, sign, limit) {
  const out = [], over = p => p[axis] * sign - limit
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], a = over(p), b = over(q)
    if (a <= 0) out.push(p)
    if (a < 0 && b > 0 || a > 0 && b < 0) out.push([0, 1].map(k => p[k] + (q[k] - p[k]) * a / (a - b)))
  })
  return out
}

// Wood turns grey and pale where its varnish has gone.
const TIRED = [1.04, 1.31, 1.2]
function floor({ finish, tone, width, depth, thickness, wear, gloss, seed, detail }, ease, worn) {
  const { width: w, length, tile, turn } = floors[finish], low = detail === 'low', light = tone === 'light', cos = Math.cos(turn), sin = Math.sin(turn)
  // Another seed is another part of the same endless floor.
  const shift = seed === 1 ? [0, 0] : [Math.floor(400 * pick(seed, 1, 3)) * tile[0] / 7, Math.floor(400 * pick(seed, 2, 3)) * tile[1] / 7]
  const along = (x, z) => [x * cos + z * sin + shift[0], z * cos - x * sin + shift[1]], back = (a, b) => [(a - shift[0]) * cos - (b - shift[1]) * sin, (a - shift[0]) * sin + (b - shift[1]) * cos]
  const across = .32 * Math.min(depth, 1.6)
  // By default people walk along the middle.
  worn ??= (x, z) => .8 * Math.exp(-((z / across) ** 2))
  const gain = light ? 1.25 : 1.7, amount = light ? .3 : 1
  const position = [], normal = [], uv = [], uv1 = [], color = [], index = []
  const wornAt = (x, z) => clamp(2 * wear * worn(x, z) * (.6 + .8 * sheet(x * 1.7 + 40, z * 1.7 + 40, 41)), 0, 1)
  function vertex(x, y, z, n, shade) {
    const [a, b] = along(x, z), used = wornAt(x, z), age = .9 + .2 * sheet(x * .8 + 90, z * .8 + 90, 42)
    position.push(x, y, z)
    normal.push(...n)
    uv.push(a / tile[0], b / tile[1])
    uv1.push(x / width + .5, z / depth + .5)
    for (let c = 0; c < 3; c++) color.push(Math.min(1, shade[c] * age * mix(1, TIRED[c], .4 * used * (light ? .4 : 1)) / gain))
  }
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => along(x * width / 2, z * depth / 2)), [low0, low1] = [0, 1].map(k => Math.min(...corners.map(c => c[k]))), [high0, high1] = [0, 1].map(k => Math.max(...corners.map(c => c[k])))
  // Blocks overlap a little inside the joint. Less, and the background glitters through from afar.
  const herringbone = finish === 'herringbone', inside = [width / 2 - ease, depth / 2 - ease], pieces = low ? 1 : Math.max(2, Math.round(length / .25)), hair = .0005
  // How far a point is outside the floor, or inside with a minus.
  const beyond = (a, b) => Math.max(Math.abs((a - shift[0]) * cos - (b - shift[1]) * sin) - inside[0], Math.abs((a - shift[0]) * sin + (b - shift[1]) * cos) - inside[1])
  function lay({ i, j, turned, rect: [a0, b0, a1, b1] }) {
    // Most blocks lie whole on the floor or whole outside it.
    const reach = Math.hypot(a1 - a0, b1 - b0) / 2 + 2 * hair, out = beyond((a0 + a1) / 2, (b0 + b1) / 2)
    if (out > reach) return
    const r0 = pick(i, j, 1) - .5, r1 = pick(i, j, 2) - .5, r2 = pick(i, j, 3) - .5, bright = 1 + amount * .6 * r0, warm = amount * .15 * r1
    const lie = [.032 * r1, 1, .032 * r2], long = Math.hypot(...lie), n = lie.map(k => k / long), shade = [bright + warm, bright, bright - warm]
    for (let k = 0; k < pieces; k++) {
      const p = k / pieces, q = (k + 1) / pieces
      const [c0, d0, c1, d1] = turned ? [a0, mix(b0, b1, p), a1, mix(b0, b1, q)] : [mix(a0, a1, p), b0, mix(a0, a1, q), b1]
      let shape = [back(c0 - hair, d0 - hair), back(c0 - hair, d1 + hair), back(c1 + hair, d1 + hair), back(c1 + hair, d0 - hair)]
      if (out > -reach) for (const axis of [0, 1]) for (const sign of [-1, 1]) shape = cut(shape, axis, sign, inside[axis])
      if (shape.length < 3) continue
      const first = position.length / 3
      for (const [x, z] of shape) vertex(x, thickness, z, n, shade)
      for (let v = 2; v < shape.length; v++) index.push(first, first + v - 1, first + v)
    }
  }
  if (herringbone) {
    // Only the squares where a block starts: every tenth for each of the two ways it can lie.
    const round = 2 * Math.round(length / w), [x0, y0, x1, y1] = [low0 - length, low1 - length, high0, high1].map(n => Math.floor(n / w))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = ((x - y) % round + round) % round
      if (k && k !== round - 1 || beyond((x + .5) * w, (y + .5) * w) > length + w) continue
      lay(blockAt(finish, (x + .5) * w, (y + .5) * w))
    }
  } else {
    const seen = new Set()
    for (let b = (Math.floor(low1 / w) + .5) * w; b < high1 + w; b += w) for (let a = low0; a < high0 + length / 2; a += length / 2) {
      const block = blockAt(finish, a, b), id = block.i + ' ' + block.j
      if (!seen.has(id)) lay(block)
      seen.add(id)
    }
  }
  // The edge and the underside.
  const rim = edge(width, depth, thickness, ease), first = position.length / 3, { position: p, normal: m } = rim.attributes
  for (let i = 0; i < p.count; i++) vertex(p.getX(i), p.getY(i), p.getZ(i), [m.getX(i), m.getY(i), m.getZ(i)], [.8, .8, .8])
  for (const i of rim.index.array) index.push(first + i)
  const geometry = new BufferGeometry()
  for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['uv1', uv1, 2], ['color', color, 3]]) if (name !== 'uv1' || !low) geometry.setAttribute(name, new Float32BufferAttribute(list, size))
  geometry.setIndex(index)
  const polish = shine(light ? .33 : .27, gloss), { map, roughnessMap } = parquet({ pattern: finish, tone: light ? 'light' : 'natural', size: low ? 512 : 1024, rough: low ? null : polish, gain })
  const options = { name: finish, map, vertexColors: true, color: tone === 'dark' ? 0xa58272 : 0xffffff, metalness: 0 }
  if (low) return { geometry, material: new MeshStandardMaterial({ ...options, roughness: Math.min(1, polish + .11) }) }
  // Worn varnish reflects less. A small map of the whole floor carries that beside the tile.
  const k = 96 / Math.max(width, depth), columns = Math.max(4, Math.round(width * k)), rows = Math.max(4, Math.round(depth * k)), data = new Uint8Array(columns * rows * 4).fill(255)
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) data[4 * (y * columns + x) + 3] = Math.round(255 * (1 - .75 * wornAt(((x + .5) / columns - .5) * width, ((y + .5) / rows - .5) * depth)))
  const specularIntensityMap = pixels(data, columns, rows, false)
  specularIntensityMap.wrapS = specularIntensityMap.wrapT = ClampToEdgeWrapping
  specularIntensityMap.channel = 1
  return { geometry, material: new MeshPhysicalMaterial({ ...options, roughness: 1, roughnessMap, metalnessMap: roughnessMap, specularIntensityMap }) }
}

// The eased edge and the underside of a slab whose top is flat.
function edge(width, depth, thickness, ease) {
  const side = moulding(width, depth, [[ease, thickness], [.3 * ease, thickness - .3 * ease], [0, thickness - ease]]), flat = moulding(width, depth, [[0, thickness - ease], [0, 0]])
  return mergeGeometries([side, flat, new PlaneGeometry(width, depth).rotateX(Math.PI / 2)])
}

/** A slab with its base centred on Y=0 and the finish on top. Wood grain and planks run along X.
 * worn(x, z) returns 0–1 where people walk on a floor. wiped is described at wornPolish. */
export function slab({ finish = 'herringbone', tone = 'natural', width = 1.5, depth = 1, thickness = .02, wear = .5, gloss = .7, seed = 1, detail = 'high' } = {}, { worn, wiped } = {}) {
  limits({ width, depth, thickness, wear, gloss, seed }, { width: [.2, 9.5], depth: [.2, 9.5], thickness: [.008, .15], wear: [0, 1], gloss: [0, 1], seed: [0, 65535] })
  if (!surfaceFinishes.includes(finish) || !['light', 'natural', 'dark'].includes(tone) || !['low', 'high'].includes(detail) || !Number.isInteger(seed)) throw RangeError('Check finish, tone, seed and detail')
  const options = { finish, tone, width, depth, thickness, wear, gloss, seed, detail }, low = detail === 'low', ease = Math.min(.0025, thickness / 5)
  const root = new Group()
  let made
  if (Object.hasOwn(floors, finish)) made = floor(options, Math.min(.001, ease), worn)
  else {
    const geometry = mergeGeometries([new PlaneGeometry(width - 2 * ease, depth - 2 * ease).rotateX(-Math.PI / 2).translate(0, thickness, 0), edge(width, depth, thickness, ease)])
    const { map, tile, mineral, endBand } = paint(finish, tone, seed, width + 2 * thickness, depth + 2 * thickness, low ? 512 : 1024, thickness)
    const { position: p, normal: n, uv } = geometry.attributes, { rough, metalness = 0, [tone]: { color = 0xffffff } } = SLABS[finish]
    const uv1 = new Float32Array(2 * p.count)
    for (let i = 0; i < p.count; i++) {
      // The figure runs on down the edge.
      const down = thickness - p.getY(i), x = p.getX(i), z = p.getZ(i), sideways = Math.abs(n.getX(i)) > Math.abs(n.getZ(i))
      if (sideways && endBand) uv.setXY(i, (z + depth / 2) / tile[0], 1 - endBand * (1 - down / thickness))
      else uv.setXY(i, (x + width / 2 + thickness + (sideways ? Math.sign(x) * down : 0)) / tile[0], (z + depth / 2 + thickness + (sideways ? 0 : Math.sign(z) * down)) / tile[1])
      uv1.set([x / width + .5, z / depth + .5], 2 * i)
    }
    const polish = shine(rough, gloss), base = { name: finish, map, color }
    if (low) made = { geometry, material: new MeshStandardMaterial({ ...base, metalness: 0, roughness: Math.min(1, polish + .1) }) }
    else {
      geometry.setAttribute('uv1', new BufferAttribute(uv1, 2))
      const roughnessMap = polishMap({ width, depth, rough: polish, wear, seed, wiped }, mineral && ((x, z) => mineral(x + thickness, z + thickness)))
      made = { geometry, material: new MeshStandardMaterial({ ...base, metalness, roughness: 1, roughnessMap, metalnessMap: roughnessMap }) }
    }
  }
  root.name = 'Surface'
  const mesh = new Mesh(made.geometry, made.material)
  mesh.name = 'Slab'
  root.add(mesh)
  return { root }
}
