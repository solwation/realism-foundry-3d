import { BoxGeometry, BufferGeometry, CatmullRomCurve3, DataTexture, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CAP, MARK_ROOM, chalkStrokes, chalkText, flatten } from './chalk-hand.js'
import { lattice, noise } from './finishes.ts'
import { finishes, material } from './materials.js'
import { arc, turn } from './mug.js'

const limits = { width: [.1, 1.2], height: [.1, 1.2], dust: [0, 1], chalk: [.5, 2] }
const choices = { slate: ['black', 'green'], border: ['none', 'painted'], stand: ['none', 'plinth', 'easel', 'hook'], detail: ['full', 'light'] }
const known = new Set([...Object.keys(limits), ...Object.keys(choices), 'frame', 'trim', 'text'])
const HALF = Math.PI / 2, LONGEST = 400
const YELLOW = 0xefca6a, WHITE = 0xe9e6dc
const grounds = { black: [35, 40, 41], green: [24, 52, 45] }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// A recipe holds the words as one text: a line each, # before a heading, --- for a rule.
// An app can give a list instead: { text, size, colour } or { rule: true }.
function wordsOf(words) {
  const list = typeof words === 'string' ? words.split('\n').map(line => line.trim() === '---' ? { rule: true }
    : /^#\s+/.test(line) ? { text: line.replace(/^#\s+/, ''), size: 1.6, colour: YELLOW } : { text: line }) : words
  if (!Array.isArray(list)) throw RangeError('Expected text or a list of lines')
  let count = 0
  const lines = list.map(line => {
    const { text = '', size = 1, colour = WHITE, rule = false } = line ?? {}
    if (typeof text !== 'string' || !Number.isFinite(size) || size < .3 || size > 5 || !Number.isInteger(colour) || colour < 0 || colour > 0xffffff) throw RangeError('Expected lines with text, a size from 0.3 to 5 and a colour number')
    count += text.length
    return { text: chalkText(text), size, colour, rule: !!rule }
  })
  if (count > LONGEST) throw RangeError(`Expected at most ${LONGEST} characters`)
  return lines.filter(line => line.rule || line.text)
}

const wide = text => chalkStrokes(text).width / CAP
// Two rows of about the same length, or the line itself when it is one word.
function halves(line) {
  const words = line.text.split(' ')
  let best
  for (let i = 1; i < words.length; i++) {
    const rows = [words.slice(0, i).join(' '), words.slice(i).join(' ')], widest = Math.max(...rows.map(wide))
    if (!best || widest < best.widest) best = { widest, rows }
  }
  return best ? best.rows.map(text => ({ ...line, text })) : [line]
}

/** Where each row stands, in pixels: its baseline, its capitals' height and how narrow it is written. */
export function chalkLayout(words, width, height, margin = .085 * Math.min(width, height)) {
  const lines = wordsOf(words), room = width - 2 * margin, tall = height - 2 * margin
  if (!lines.length) return []
  // One line of size 1 takes this much of its capitals' height, marks and the gap below included.
  const pitch = 1 + MARK_ROOM / CAP + .3
  // Narrow letters first, then smaller ones.
  const fit = (line, size) => {
    const long = wide(line.text) * size, narrow = Math.min(1, Math.max(.75, room / long))
    return { ...line, size: Math.min(size, room / (wide(line.text) * narrow)), narrow }
  }
  const place = (list, size) => list.map(line => line.rule ? { ...line, size: size * .5 } : fit(line, size * line.size))
  const largest = list => Math.min(.2 * height, tall / list.reduce((sum, line) => sum + (line.rule ? .5 : line.size), 0) / pitch)
  let list = lines, rows = place(list, largest(list))
  // Break the longest lines in two while that makes the smallest writing larger.
  for (let turns = 0; turns < 8; turns++) {
    const share = rows.map((row, i) => row.rule ? Infinity : row.size / list[i].size), least = Math.min(...share)
    const next = list.flatMap((line, i) => share[i] < least * 1.15 ? halves(line) : [line]), placed = place(next, largest(next))
    if (next.length === list.length || Math.min(...placed.map((row, i) => row.rule ? Infinity : row.size / next[i].size)) < least * 1.15) break
    list = next
    rows = placed
  }
  const used = rows.reduce((sum, row) => sum + row.size, 0) * pitch, extra = Math.max(0, tall - used) / (rows.length + 1)
  let y = margin
  return rows.map(row => {
    y += extra + row.size * (1 + MARK_ROOM / CAP)
    const at = { ...row, x: row.rule ? margin + room * .2 : (width - wide(row.text) * row.size * row.narrow) / 2, y }
    y += row.size * (pitch - 1 - MARK_ROOM / CAP)
    return at
  })
}

// Chalk on slate, straight into pixels, so that Node, the studio and a saved GLB get the same board.
function paint(pixels, width, height, words, { slate, border, dust, chalk: stick }) {
  const seed = [...JSON.stringify(words)].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 4820), random = noise(seed), off = by => (random() - .5) * 2 * by
  const still = noise(77), small = lattice(64, still), broad = lattice(9, still), tooth = Float32Array.from({ length: width * height }, still)
  // The slate's tooth: a grain a little wider than a pixel. Chalk stays on its tops.
  const grain = (x, y) => (tooth[y * width + x] * 2 + tooth[y * width + (x + 1) % width] + tooth[(y + 1) % height * width + x]) / 4
  const layer = new Float32Array(width * height), tint = new Uint32Array(width * height), side = Math.min(width, height)
  function stroke(points, radius, press, colour, dry = 1) {
    for (let k = 1; k < points.length; k++) {
      const [ax, ay] = points[k - 1], [bx, by] = points[k], dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1, r = radius + 1
      const left = Math.max(0, Math.floor(Math.min(ax, bx) - r)), right = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + r)), bottom = Math.min(height - 1, Math.ceil(Math.max(ay, by) + r))
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long)), u = x - ax - t * dx, v = y - ay - t * dy
          if (u * u + v * v > r * r) continue
          const away = Math.sqrt(u * u + v * v)
          const i = y * width + x, body = Math.min(1, r - away) * (1 - .4 * dry * (away / r) ** 2)
          const ink = body * (dry ? smooth(-.1, .42, press * body - .8 * grain(x, y) - .22 * small(x * .11, y * .11)) : press)
          if (ink > layer[i]) { layer[i] = ink; tint[i] = colour }
        }
      }
    }
  }
  if (border === 'painted') {
    // Fine painted lines with short inner ones at the corners and a lozenge in the middle.
    const u = side / 600, gold = 0xc49852, line = (ax, ay, bx, by, w = 2) => stroke([[ax * u, ay * u], [bx * u, by * u]], w * u, .92, gold, 0)
    const W = width / u, H = height / u, gap = .07 * W
    for (const y of [16, H - 16]) {
      const inward = y < H / 2 ? 14 : -14
      for (const s of [0, 1]) {
        const at = x => s ? W - x : x
        line(at(16), y, at(W / 2 - gap), y)
        line(at(30), y + inward, at(W * .2), y + inward)
        line(at(30), y + inward, at(30), y + inward + Math.sign(inward) * .07 * H)
      }
      for (let k = 0; k <= 10; k++) line(W / 2 - k, y + Math.sign(inward) * 4 - (16 - 1.6 * k), W / 2 - k, y + Math.sign(inward) * 4 + 16 - 1.6 * k, 1), line(W / 2 + k, y + Math.sign(inward) * 4 - (16 - 1.6 * k), W / 2 + k, y + Math.sign(inward) * 4 + 16 - 1.6 * k, 1)
    }
    for (const x of [16, W - 16]) line(x, 16, x, H - 16)
  }
  const rows = chalkLayout(words, width, height, side * (border === 'painted' ? .11 : .085))
  for (const { text, size, narrow, colour, rule, x, y } of rows) {
    if (rule) {
      // One uneven pull.
      const from = [x, y - size * .5], to = [width - x, y - size * .5 + off(size * .1)], middle = [width / 2 + off(width * .1), from[1] + off(size * .25)]
      stroke(flatten({ round: true, points: [from, middle, to] }, 10), Math.max(1, side * .0035), .95, colour)
      continue
    }
    const unit = size / CAP, slope = off(.012)
    for (const letter of chalkStrokes(text).strokes) {
      const lift = off(size * .025), lean = off(.05), base = letter[0].points[0][0] * unit * narrow
      for (const part of letter) {
        const path = flatten(part).map(([px, py]) => {
          const dx = px * unit * narrow - base, up = py * unit
          return [x + base + dx + lean * up, y + lift + (base + dx) * slope - up]
        })
        // A stick of chalk is flat-ended: a full stroke, and a lighter one beside it.
        stroke(path, stick * size * (.054 + .014 * random()), .92 + .16 * random(), colour)
        stroke(path.map(([px, py]) => [px + stick * size * .05, py + off(size * .03)]), stick * size * .03, .62, colour)
      }
    }
  }
  const smudges = Array.from({ length: 4 }, () => [width * (.12 + .76 * random()), height * (.1 + .8 * random()), side * (.1 + .12 * random()), side * (.04 + .06 * random()), .6 + .4 * random()])
  const sweeps = Array.from({ length: 6 }, () => [height * random(), side * (.05 + .06 * random()), side * off(.16), .5 + .5 * random()])
  // What the cloth left: long pale sweeps, a few rubbed patches and dust along the bottom.
  function haze(x, y) {
    const u = x / side, v = y / side
    let sum = .25 * broad(u * .35, v * .35)
    for (const [cy, h, bow, k] of sweeps) { const d = (y - cy - bow * (2 * x / width - 1) ** 2) / h; if (d * d < 9) sum += .42 * k * Math.exp(-d * d) * (.55 + .45 * small(u * .12, d * .16 + k)) }
    for (const [cx, cy, a, b, k] of smudges) sum += .55 * k * Math.exp(-(((x - cx) / a) ** 2) - ((y - cy) / b) ** 2)
    return sum + 1.3 * smooth(.055, 0, (height - y) / height) * (.6 + .4 * small(u * .2, .3))
  }
  // All of that is soft, so it is worked out at every few pixels and spread between them.
  const STEP = Math.max(1, Math.floor(side / 90)), across = Math.ceil(width / STEP) + 1, soft = new Float32Array(across * (Math.ceil(height / STEP) + 1) * 2)
  for (let i = 0; i < soft.length / 2; i++) {
    const x = i % across * STEP, y = Math.floor(i / across) * STEP
    soft[2 * i] = haze(x, y)
    soft[2 * i + 1] = small(x / side * .7, y / side * .7)
  }
  const spread = (x, y, k) => {
    const a = x / STEP | 0, b = y / STEP | 0, s = x / STEP - a, t = y / STEP - b, i = 2 * (b * across + a) + k, j = i + 2 * across
    return (soft[i] * (1 - s) + soft[i + 2] * s) * (1 - t) + (soft[j] * (1 - s) + soft[j + 2] * s) * t
  }
  const ground = grounds[slate]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, g = grain(x, y), chalk = .3 * dust * spread(x, y, 0) * (.55 + .9 * g), shade = .93 + .1 * spread(x, y, 1) + .06 * (g - .5)
    const ink = layer[i], colour = tint[i]
    for (let c = 0, at = 4 * i, shift = 16; c < 3; c++, shift -= 8) {
      const under = ground[c] * shade, pale = under + ((WHITE >> shift & 255) - under) * chalk
      pixels[at + c] = Math.round(ink ? pale + ((colour >> shift & 255) - pale) * ink : pale)
    }
    pixels[4 * i + 3] = 255
  }
}

const both = (a, b) => a[0] === b[0] && a[1] === b[1]
// Four mitred rails around a rectangle. The line holds [outward, height, normal outward, normal height]
// and climbs from the outside to the inside. Each rail has its own grain, along its length.
function rails(width, height, line) {
  const position = [], normal = [], uv = []
  for (let k = 0; k < 4; k++) {
    const c = [0, -1, 0, 1][k], s = [1, 0, -1, 0][k], reach = (k % 2 ? width : height) / 2, along = (k % 2 ? height : width) / 2
    let run = 0
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], next = run + Math.hypot(b[0] - a[0], b[1] - a[1])
      if (!both(a, b)) {
        // Looking at the rail from the front with its outer edge up, t runs to the right.
        const corner = (p, t, v) => [[c * (reach + p[0]) + s * t * (along + p[0]), s * (reach + p[0]) - c * t * (along + p[0]), p[1]], [c * p[2], s * p[2], p[3]], [t * (along + p[0]) * 2.2 + .37 * k, v * 8 + .21 * k]]
        const [p, q, r, z] = [corner(a, -1, run), corner(a, 1, run), corner(b, 1, next), corner(b, -1, next)]
        for (const [x, n, m] of [p, r, q, p, z, r]) { position.push(...x); normal.push(...n); uv.push(...m) }
      }
      run = next
    }
  }
  return shape(position, normal, uv)
}
function shape(position, normal, uv) {
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(position, 3)).setAttribute('normal', new Float32BufferAttribute(normal, 3)).setAttribute('uv', new Float32BufferAttribute(uv, 2))
}
// A flat rectangle around the middle, looking toward +Z or -Z. V runs down, as the pixels do.
function sheet(width, height, z, toward = 1) {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].map(([x, y]) => [toward * x, y])
  return shape(corners.flatMap(([x, y]) => [x * width / 2, y * height / 2, z]), corners.flatMap(() => [0, 0, toward]), corners.flatMap(([x, y]) => [.5 + x / 2, .5 - y / 2]))
}

function checked(options) {
  for (const name of Object.keys(options)) if (!known.has(name)) throw RangeError('Unknown option: ' + name)
  const { width = .3, height = .4, dust = .5, chalk = 1, slate = 'black', border = 'none', stand = 'none', detail = 'full', text = '# Welcome\nCome in\nand sit down' } = options
  const sizes = { width, height, dust, chalk }, picks = { slate, border, stand, detail }
  for (const [name, value] of Object.entries(sizes)) {
    const [low, high] = limits[name]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
  for (const [name, value] of Object.entries(picks)) if (!choices[name].includes(value)) throw RangeError(`Expected ${name} to be one of ${choices[name].join(', ')}`)
  if (typeof text !== 'string') throw RangeError('Expected text')
  return { ...sizes, ...picks, text }
}

/** A framed slate with chalk writing. Metres, base centre on the origin, +Y up, writing toward +Z.
 *  lines replaces the recipe's text: a list of { text, size, colour } and { rule: true }. */
export function chalkboard(options = {}, { lines } = {}) {
  const { width, height, dust, chalk, slate, border, stand, detail, text } = checked(options), { frame = 'walnut', trim = 'gilt' } = options
  const light = detail === 'light', least = Math.min(width, height)
  // The light board has the same parts and sizes. It has square edges and half the pixels, and no grain.
  const wood = material(frame, light ? {} : { resolution: 256 }), metal = material(trim)
  // One texture for both, as a saved GLB has it.
  if (wood.roughnessMap) wood.metalnessMap = wood.roughnessMap
  // Plain wood is a little darker, so that it matches the grained one across a room.
  if (light && finishes[frame].detail) wood.color.multiplyScalar(.75)
  const rail = .0075 + .04 * least, bead = .003 + .012 * least, deep = .01 + .02 * least, round = Math.min(.003, rail * .2), steps = light ? 1 : 5
  const root = new Group()
  root.name = 'Chalkboard'
  function add(parent, name, parts, coat) {
    const flat = parts.map(g => g.index ? g.toNonIndexed() : g), mesh = new Mesh(flat.length > 1 ? mergeGeometries(flat) : flat[0], coat)
    // Only a mapped finish reads the grain's coordinates.
    if (!coat.map) mesh.geometry.deleteAttribute('uv')
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  const group = (parent, name) => {
    const part = new Group()
    part.name = name
    parent.add(part)
    return part
  }
  // A plank with its grain along the longest side.
  let count = 0
  function plank(w, h, d, x, y, z) {
    const sizes = [w, h, d], long = sizes.indexOf(Math.max(...sizes)), g = light ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(.0022, .3 * Math.min(w, h, d)))
    const flat = g.index ? g.toNonIndexed() : g, { position, normal, uv } = flat.attributes, own = .43 * ++count
    for (let i = 0; i < position.count; i++) {
      const p = [position.getX(i), position.getY(i), position.getZ(i)], n = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs)
      // Across the grain, measured around the edge.
      const [a, b] = [0, 1, 2].filter(k => k !== long)
      uv.setXY(i, p[long] * 2.2 + own, (n[a] > n[b] ? p[b] + sizes[a] / 2 : p[a]) * 8 + own)
    }
    return flat.translate(x, y, z)
  }

  // The board, drawn around its middle with its back at z = 0, stands on its lower edge.
  const board = group(root, 'Board'), up = g => g.translate(0, height / 2, 0), hollow = -.7 * rail, across = light ? 1 : 8
  const front = Array.from({ length: across + 1 }, (_, i) => {
    const t = i / across, z = deep * (1 - .3 * smooth(0, 1, t)), slope = light ? 0 : .3 * deep * 6 * t * (1 - t) / (.65 * rail), n = Math.hypot(1, slope)
    return [-rail * (.35 + .65 * t), z, -slope / n, 1 / n]
  })
  add(board, 'Frame', [
    up(rails(width, height, [
      ...light ? [[0, 0, 1, 0]] : [[hollow, .002, -1, 0], [hollow, 0, -1, 0], [hollow, 0, 0, -1], [-round, 0, 0, -1], [0, round, 1, 0]],
      ...arc(-round, deep - round, round, 0, HALF, steps), ...front, [-rail, .7 * deep, -1, 0], [-rail, .3 * deep, -1, 0]
    ])),
    up(sheet(light ? width : width + 2 * hollow, light ? height : height + 2 * hollow, light ? 0 : .002, -1))
  ], wood)
  const face = .42 * deep, inner = -rail - bead
  add(board, 'Trim', [up(rails(width, height, [...arc(-rail - bead / 2, .56 * deep, bead / 2, 0, Math.PI, light ? 2 : 10), [inner, .3 * deep, -1, 0]]))], metal)

  const w = width + 2 * inner, h = height + 2 * inner, density = (light ? 512 : 1024) / Math.max(w, h), size = [w, h].map(n => Math.max(16, Math.round(n * density)))
  const pixels = new Uint8Array(4 * size[0] * size[1]), map = new DataTexture(pixels, ...size)
  Object.assign(map, { colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 })
  const surface = add(board, 'Slate', [up(sheet(w, h, face))], new MeshStandardMaterial({ name: 'slate', map, roughness: .92, metalness: 0 }))
  // New words on the same board: a text or a list of lines.
  function write(words) {
    wordsOf(words)
    paint(pixels, ...size, words, { slate, border, dust, chalk })
    map.needsUpdate = true
  }
  write(lines ?? text)

  let strut = null
  if (stand === 'plinth') {
    // A stepped foot with a thin inlay, and a block that holds the board.
    const k = Math.min(2.2, Math.max(1, width / .132)), long = width * 1.1, broad = Math.max(.05, .39 * height), y = .02 * k, tall = .024 * k
    add(root, 'Plinth', [plank(long, .009 * k, broad, 0, .0045 * k, 0), plank(long - .01 * k, .008 * k, broad - .01 * k, 0, .016 * k, 0)], wood)
    add(root, 'Inlay', [plank(long - .006 * k, .0032 * k, broad - .006 * k, 0, .0105 * k, 0), plank(width * .4, tall + .001, deep * 1.7, 0, y + tall / 2, 0)], metal)
    board.position.set(0, y + tall, -deep / 2)
  } else if (stand === 'easel') {
    // Two legs and a ledge lean back. A strut hinged behind them holds them up.
    const lean = -.17, back = .34, leg = .012 + .03 * least, thick = .6 * leg, foot = .2 * height + .01, top = 1.05 * height, x = .3 * width, shelf = .55 * leg, reach = deep + .02
    const easel = group(root, 'Easel'), hinge = [.88 * height, -2 * thick]
    easel.rotation.x = board.rotation.x = lean
    add(easel, 'Legs', [
      ...[-1, 1].map(s => plank(leg, top + foot, thick, s * x, (top - foot) / 2, -thick / 2)),
      plank(Math.min(width * 1.02, 2 * x + 4 * leg), shelf, reach, 0, -shelf / 2, reach / 2),
      plank(2 * x + leg, leg, thick, 0, hinge[0], -1.5 * thick)
    ], wood)
    // Two leaves and the barrel between them carry the strut.
    const pin = .0012 + .1 * thick
    add(easel, 'Hinge', [
      turn([[0, -leg * .4, 0, -1], [pin, -leg * .4, 0, -1], [pin, -leg * .4, 1, 0], [pin, leg * .4, 1, 0], [pin, leg * .4, 0, 1], [0, leg * .4, 0, 1]], light ? 6 : 16, () => [0, 0]).rotateZ(HALF).translate(0, hinge[0] + pin, hinge[1] - pin * .8),
      plank(leg * .8, leg * .42, .0012, 0, hinge[0] + pin + leg * .2, hinge[1] - .0006)
    ], metal)
    // A stick of chalk rolls back against the frame.
    const r = .0045, stick = turn([[0, -.031, 0, -1], ...light ? [[r, -.031, .7, -.7], [r, .031, .7, .7]] : [...arc(r - .0008, -.0302, .0008, -HALF, 0, 2), ...arc(r - .0012, .0298, .0012, 0, HALF, 2)], [0, .031, 0, 1]], light ? 6 : 16, () => [0, 0])
    add(easel, 'Chalk', [stick.rotateZ(HALF - .05).rotateY(.04).translate(.24 * width, r, deep + r + .0014)], new MeshStandardMaterial({ name: 'chalk', color: 0xeeece4, roughness: .95 }))
    const lowest = g => { let low = Infinity; for (let i = 0, { position } = g.attributes; i < position.count; i++) low = Math.min(low, position.getY(i)); return low }
    const high = -lowest(easel.getObjectByName('Legs').geometry.clone().rotateX(lean)), at = (y, z) => [high + y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean)]
    // Cut the strut to the length that meets the table.
    const [hy, hz] = at(...hinge), long = hy / Math.cos(back), arm = plank(leg, long, thick, 0, -long / 2, -thick / 2)
    arm.translate(0, -(hy + lowest(arm.clone().rotateX(back))) / Math.cos(back), 0)
    strut = add(root, 'Strut', [arm], wood)
    strut.rotation.x = back
    // The middle of the feet is the origin.
    const front = at(-foot, 0)[1], rear = hz - long * Math.sin(back), shift = -(front + rear) / 2
    strut.position.set(0, hy, hz + shift)
    easel.position.set(0, high, shift)
    board.position.set(0, high, shift)
    // It folds flat against the legs.
    Object.assign(strut.userData, { open: back, folded: lean })
  } else if (stand === 'hook') {
    // A cord between two screw eyes hangs over a hook on the wall. The board turns about the hook.
    const x = .32 * width, rise = .24 * width + .02, wire = .0009 + .0012 * least, cord = 1.2 * wire, z = deep / 2, eye = 3.6 * wire, hold = 1.5 * wire, y = height + rise
    const parts = [], sides = light ? 5 : 10
    for (const s of [-1, 1]) {
      parts.push(new TorusGeometry(eye, wire, light ? 3 : 8, light ? 8 : 24).translate(s * x, height + eye + 1.5 * wire, z))
      parts.push(turn([[wire, -.001, 1, 0], [wire, 2.2 * wire, 1, 0]], sides, () => [0, 0]).translate(s * x, height, z))
    }
    add(board, 'Screw-eyes', parts, metal)
    // Straight from each eye to the hook, and round over it.
    const from = [x - .5 * eye, height + 2 * eye + 1.5 * wire], tilt = Math.atan2(y - from[1], from[0]), turns = light ? 2 : 6, over = hold + cord
    const right = Array.from({ length: turns + 1 }, (_, i) => { const a = HALF - (HALF - (HALF - tilt)) * i / turns; return new Vector3(over * Math.cos(a), y + over * Math.sin(a) - hold, z) })
    const half = [...right, ...(light ? [] : [.25, .5, .75]).map(t => right.at(-1).clone().lerp(new Vector3(...from, z), t)), new Vector3(...from, z)]
    // The cord is tied to each eye.
    const knots = [-1, 1].map(s => turn(light ? [[0, -2 * cord, 0, -1], [2 * cord, 0, 1, 0], [0, 2.4 * cord, 0, 1]] : [[0, -1.8 * cord, 0, -1], ...arc(0, 0, 2.1 * cord, -1.2, 1.2, 8), [0, 2.4 * cord, 0, 1]], light ? 5 : 12, () => [0, 0]).rotateZ(s * (HALF - tilt)).translate(s * from[0], from[1], z))
    const path = new CatmullRomCurve3([...half.slice(1).reverse().map(p => p.clone().setX(-p.x)), ...half], false, 'centripetal')
    add(board, 'Cord', [new TubeGeometry(path, light ? 8 : 64, cord, light ? 3 : 8), ...knots], new MeshStandardMaterial({ name: 'cord', color: 0x8d7a5c, roughness: .9 }))
    const nail = new CatmullRomCurve3([[0, 0, 0], [0, 0, z - 3 * wire], [0, -1.5 * wire, z], [0, .5 * wire, z + 3.6 * wire], [0, 5 * wire, z + 5 * wire]].map(p => new Vector3(...p)))
    const hook = add(root, 'Hook', [
      new TubeGeometry(nail, light ? 5 : 24, hold, light ? 4 : 10),
      turn([[7 * wire, 0, 1, 0], ...arc(5.6 * wire, .4 * wire, 1.4 * wire, 0, HALF, light ? 1 : 5), [0, 1.8 * wire, 0, 1]], light ? 10 : 32, () => [0, 0]).rotateX(HALF),
      turn([[1.5 * wire, 0, 1, 0], [0, 1.3 * wire, 0, 1]], light ? 4 : 10, () => [0, 0]).rotateX(HALF * .6).translate(0, 5 * wire, z + 5 * wire)
    ], metal)
    // Move the board's parts so that its origin is the hook.
    for (const part of board.children) part.geometry.translate(0, -y, 0)
    board.position.set(0, y, -z)
    // The lowest place of the nail carries the cord.
    hook.position.set(0, y - hold + 1.5 * wire, -z)
  } else board.position.z = -deep / 2

  // The writing surface in metres, for an app that puts its own picture there.
  surface.userData.size = [w, h]
  return { root, board, slate: surface, strut, map, write }
}
