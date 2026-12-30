import { AdditiveBlending, DataTexture, LinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, ExtrudeGeometry, Float32BufferAttribute, Path, Shape, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { surface } from './decor.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { chalkText, chalkStrokes, flatten } from './chalk-hand.js'

/** Each letter on a unit's height: its width, outline and holes. Bold and square-cut, to read across the room. */
const S = .25
const GLYPHS = {
  H: { width: .76, outline: [[0, 0], [S, 0], [S, .38], [.76 - S, .38], [.76 - S, 0], [.76, 0], [.76, 1], [.76 - S, 1], [.76 - S, .62], [S, .62], [S, 1], [0, 1]] },
  A: { width: .86, outline: [[0, 0], [.26, 0], [.31, .18], [.55, .18], [.6, 0], [.86, 0], [.57, 1], [.29, 1]], holes: [[[.36, .38], [.5, .38], [.43, .68]]] },
  P: { width: .7, outline: [[0, 0], [S, 0], [S, .33], ...bow(.44, .665, .335, -90, 90), [0, 1]], holes: [[[S, .54], ...bow(.42, .665, .125, -90, 90), [S, .79]]] },
  Y: { width: .84, outline: [[.295, 0], [.545, 0], [.545, .4], [.84, 1], [.57, 1], [.42, .64], [.27, 1], [0, 1], [.295, .4]] },
  N: { width: .78, outline: [[0, 0], [.24, 0], [.24, .56], [.53, 0], [.78, 0], [.78, 1], [.54, 1], [.54, .44], [.25, 1], [0, 1]] },
  E: { width: .64, outline: [[0, 0], [.64, 0], [.64, .22], [S, .22], [S, .4], [.58, .4], [.58, .61], [S, .61], [S, .78], [.64, .78], [.64, 1], [0, 1]] },
  W: { width: 1.12, outline: [[.2, 0], [.44, 0], [.56, .5], [.68, 0], [.92, 0], [1.12, 1], [.88, 1], [.79, .42], [.66, .92], [.46, .92], [.33, .42], [.24, 1], [0, 1]] },
  R: { width: .74, outline: [[0, 0], [S, 0], [S, .34], [.33, .34], [.48, 0], [.76, 0], [.57, .39], ...bow(.42, .69, .31, -55, 90), [0, 1]], holes: [[[S, .55], ...bow(.4, .675, .12, -90, 90), [S, .8]]] },
}

/** Points on a circle round (`x`, `y`), from `from` to `to` degrees. */
function bow(x, y, r, from, to) {
  return Array.from({ length: 7 }, (_, i) => {
    const a = (from + (to - from) * i / 6) * Math.PI / 180
    return [x + r * Math.cos(a), y + r * Math.sin(a)]
  })
}

/** Without the triangles that have no area, which a hole's edge in line with the outline's makes: they have no normal,
 *  so their pixels are NaN and the bloom paints them as black specks. */
function solid(g) {
  const at = g.getAttribute('position'), normal = g.getAttribute('normal')
  const whole = Array.from({ length: at.count / 3 }, (_, i) => 3 * i).filter(i => Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > .5)
  for (const [name, { array, itemSize }] of Object.entries(g.attributes)) {
    g.setAttribute(name, new Float32BufferAttribute(whole.flatMap(i => [...array.slice(i * itemSize, (i + 3) * itemSize)]), itemSize))
  }
  g.clearGroups()
  return g
}

/** the glass along each letter, on the same unit as its outline: one tube a stroke, bent in the corners. */
const TUBE = { radius: .046, z: .105, corner: .09 }
const STROKES = {
  H: [[[.125, .08], [.125, .92]], [[.635, .08], [.635, .92]], [[.2, .5], [.56, .5]]],
  A: [[[.135, .08], [.4, .9], [.46, .9], [.725, .08]], [[.27, .28], [.59, .28]]],
  P: [[[.125, .08], [.125, .885], [.4, .885], ...bow(.44, .665, .22, 80, -80), [.4, .445], [.2, .445]]],
  Y: [[[.13, .92], [.42, .46], [.71, .92]], [[.42, .36], [.42, .08]]],
  N: [[[.12, .08], [.12, .9], [.66, .1], [.66, .92]]],
  E: [[[.55, .885], [.125, .885], [.125, .115], [.55, .115]], [[.2, .5], [.48, .5]]],
  W: [[[.115, .92], [.315, .12], [.56, .82], [.805, .12], [1.005, .92]]],
  R: [[[.125, .08], [.125, .885], [.38, .885], ...bow(.42, .68, .205, 80, -80), [.38, .475], [.2, .475]], [[.4, .4], [.61, .08]]],
}

/** A stroke with its corners bent, as glass is, instead of broken; no point twice, or a step has no direction. */
function bent(points, compact) {
  const all = points.flatMap(([x, y], i) => {
    const before = points[i - 1], after = points[i + 1]
    if (!before || !after) return [[x, y]]
    // A bow's own points are bent already.
    const turn = Math.abs(Math.atan2(after[1] - y, after[0] - x) - Math.atan2(y - before[1], x - before[0]))
    if (Math.min(turn, 2 * Math.PI - turn) < .6) return [[x, y]]
    const [a, b] = [before, after].map(([px, py]) => {
      const long = Math.hypot(px - x, py - y), k = Math.min(TUBE.corner, long / 2) / long
      return [x + (px - x) * k, y + (py - y) * k]
    })
    return (compact ? [0, .5, 1] : [0, .25, .5, .75, 1]).map(t => [
      (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * x + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * y + t * t * b[1],
    ])
  })
  return all.filter(([x, y], i) => !i || Math.hypot(x - all[i - 1][0], y - all[i - 1][1]) > .004)
}

/** A tube with round ends along `points`, in the letter's plane. */
function glassTube(points, radius, sides) {
  const rings = []
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)], [bx, by] = points[Math.min(points.length - 1, i + 1)]
    const long = Math.hypot(bx - ax, by - ay), tx = (bx - ax) / long, ty = (by - ay) / long
    const end = (side) => ({ r: .66 * radius, x: x + side * .75 * radius * tx, y: y + side * .75 * radius * ty, tx, ty, slope: side })
    if (i === 0) rings.push(end(-1))
    rings.push({ r: radius, x, y, tx, ty, slope: 0 })
    if (i === points.length - 1) rings.push(end(1))
  })
  const position = [], normal = []
  const put = (ring, j) => {
    const a = j / sides * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.hypot(1, ring.slope)
    position.push(ring.x - ring.ty * c * ring.r, ring.y + ring.tx * c * ring.r, s * ring.r)
    normal.push((-ring.ty * c + ring.slope * ring.tx) * k, (ring.tx * c + ring.slope * ring.ty) * k, s * k)
  }
  const tip = (ring) => {
    position.push(ring.x + ring.slope * .25 * radius * ring.tx, ring.y + ring.slope * .25 * radius * ring.ty, 0)
    normal.push(ring.slope * ring.tx, ring.slope * ring.ty, 0)
  }
  for (let j = 0; j < sides; j++) {
    const first = rings[0], last = rings[rings.length - 1]
    tip(first); put(first, j + 1); put(first, j)
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i]
      put(a, j); put(a, j + 1); put(b, j + 1)
      put(a, j); put(b, j + 1); put(b, j)
    }
    tip(last); put(last, j); put(last, j + 1)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  return g
}
const PUFF = .045
const BLACK = new Color(0x0d0b0c), BRONZE = new Color(0x33241a)
function backing(char) {
  const { outline, holes = [] } = GLYPHS[char]
  const shape = new Shape()
  outline.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y))
  for (const hole of holes) {
    const path = new Path()
    hole.forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y))
    shape.holes.push(path)
  }
  const plate = new ExtrudeGeometry(shape, { depth: .06, bevelEnabled: true, bevelThickness: .02, bevelSize: PUFF, bevelOffset: -PUFF, bevelSegments: 1, curveSegments: 1 })

  return solid(plate).translate(0, 0, -.03)
}

// Keep the bar's cut plates. Other characters use the Foundry chalk paths
// as tube centrelines, including marks above the cap line.
function glyph(char, compact) {
  if (char === ' ') return { width: .32 }
  if (GLYPHS[char]) return { width: GLYPHS[char].width, strokes: STROKES[char], plate: backing(char) }
  const { strokes, width } = chalkStrokes(char)
  const paths = strokes[0].map(s => flatten(s, compact ? 2 : 5).map(([x, y]) => [.13 + .14 * x, .08 + .14 * y]))
  return { width: .26 + .14 * width, strokes: paths }
}

/** One letter for a sign that the host merges and lights itself, a unit high with its foot at y 0 and its left edge at
 *  x 0. `plate` is the cut backing of a plain capital, its front toward +Z. Each of `tubes` has its bent `glass`, the
 *  `path` along its middle for `haloMap`, the `holders` at its ends (none when compact) and, on a letter without a plate,
 *  a `channel` behind it. A space has a width alone. */
export function neonGlyph(char, compact = false) {
  const [own, ...more] = char === ' ' ? ' ' : typeof char === 'string' && chalkText(char).match(/[^\p{M}]\p{M}*/gu) || []
  if (!own || more.length) throw RangeError('Expected one letter')
  const { width, strokes = [], plate = null } = glyph(own, compact)
  return { width, plate, tubes: strokes.map(points => {
    const path = bent(points, compact), ends = compact ? [] : [path[0], path.at(-1)].filter(([, y]) => y < .11 || y > .89)
    return {
      path, channel: plate ? null : mergeVertices(glassTube(path, .094, 6)),
      glass: mergeVertices(glassTube(path, TUBE.radius, compact ? 5 : 8)).translate(0, 0, TUBE.z),
      holders: ends.map(([x, y]) => new BoxGeometry(.12, .05, .07).translate(x, y, .055)),
    }
  }) }
}

// The bar's distance falloff on a card above the glass. An empty path
// gives the round version used for sparks. Alpha survives GLB export.
export function haloMap(size, strokes = [], width = 0) {
  const data = new Uint8Array(size * size * 4)
  const lines = strokes.flatMap(points => points.slice(1).map(([x, y], i) => {
    const [ax, ay] = points[i], dx = x - ax, dy = y - ay
    return [ax - width / 2, ay - .5, dx, dy, 1 / (dx * dx + dy * dy)]
  }))
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + .5) / size - .5, v = (j + .5) / size - .5
    let light = Math.max(0, 1 - 4 * (u * u + v * v)) ** 4
    if (lines.length) {
      let near = Infinity
      for (const [ax, ay, dx, dy, scale] of lines) {
        const px = u * 2.3 - ax, py = v * 2.1 - ay
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) * scale))
        near = Math.min(near, (px - dx * t) ** 2 + (py - dy * t) ** 2)
      }
      const edge = Math.min(1, (.5 - Math.max(Math.abs(u), Math.abs(v))) * 6)
      light = (.5 * Math.exp(-near / .0121) + .32 * Math.exp(-Math.sqrt(near) / .16)) * edge * edge
    }
    const at = (j * size + i) * 4
    data[at + 3] = Math.round(255 * light)
  }
  const map = new DataTexture(data, size, size)
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}

export function halo(map, tint, name) {
  return new MeshStandardMaterial({
    name, map, emissive: tint, transparent: true, depthWrite: false,
    blending: AdditiveBlending, emissiveIntensity: 1.4,
  })
}

export function letters(decor, text, palette = null) {
  const { compact } = decor
  const hardware = surface('Bronze channel', .34, .58)
  const glass = [], accents = palette ?? [0xff9a30, 0xff1f64]
  const rows = text.split('\n').map(line => chalkText(line).match(/[^\p{M}]\p{M}*/gu)).filter(Boolean)
  if (!rows.length) throw RangeError('Choose printable lettering')
  let word = 0
  rows.forEach((chars, row) => {
    const shapes = chars.map(c => neonGlyph(c, compact))
    const long = shapes.reduce((sum, { width }) => sum + width + .1, -.1)
    const half = Math.max(.74, .0825 * long + .06)
    const y = -.275 * row, height = .165
    const cordAt = x => y - .03 * (1 - (x / half) ** 2)
    const cord = new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => {
      const x = half * (i / 6 - 1)
      return new Vector3(x, cordAt(x), -.012)
    })), 18, .0026, 3)
    decor.place(cord, hardware, 0x1c1512)
    for (const side of [-1, 1]) decor.place(new SphereGeometry(.009, 8, 6).translate(side * half, y, -.012), hardware, BRONZE)
    decor.piece('Cable', row, new Vector3())
    let at = -long / 2
    for (const { width, plate, tubes } of shapes) {
      const x = (at + width / 2) * height
      at += width + .1
      if (!tubes.length) { word++; continue }
      const index = glass.length
      const tint = accents[word % accents.length]
      const lamp = surface('Glass-' + index, .18, 0, { emissive: tint, emissiveIntensity: 2 })
      const place = (g, mat, color) => decor.place(g.translate(-width / 2, -1, 0), mat, color)
      if (plate) {
        const normals = plate.attributes.normal
        let i = 0
        decor.place(plate.translate(-width / 2, -1, 0), hardware, BLACK, () => normals.getZ(i++) > .95 ? BLACK : BRONZE)
      }
      for (const { glass, channel, holders } of tubes) {
        if (channel) place(channel, hardware, BRONZE)
        place(glass, lamp, tint)
        for (const holder of holders) place(holder, hardware, BRONZE)
      }
      const letter = decor.piece('Letter', index, new Vector3(x, cordAt(x), 0))
      const glow = halo(haloMap(compact ? 32 : 64, tubes.map(tube => tube.path), width), tint, 'Neon-' + index)
      const card = new Mesh(new PlaneGeometry(2.3, 2.1), glow)
      card.name = glow.name
      card.position.set(0, -.5, TUBE.z)
      letter.add(card)
      glass.push({ lamp, glow })
      letter.scale.setScalar(height)
      letter.rotation.z = .025 * Math.sin(2.4 * index + .6 + .3 * decor.random())
    }
    word++
  })
  return time => {
    const lap = (time % 9) / 9 * (glass.length + 7) - 4
    glass.forEach(({ lamp, glow }, i) => {
      const d = (i - lap) / 1.7
      lamp.emissiveIntensity = time === null ? 2 : 2 * (.9 + .16 * Math.exp(-d * d) + .025 * Math.sin(.55 * time))
      glow.emissiveIntensity = .7 * lamp.emissiveIntensity
    })
  }
}
