import { never } from './steps.js'

// What every bird is made of: a smooth spine with a closed shell round it, overlapping feathers, and the three pictures they
// are painted in. Plain numbers, so a worker or another engine can use them. Nothing here needs Three.js.
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x
export const ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
export const mix = (a, b, t) => a + (b - a)*t
export const bump = (x, r) => Math.exp(-x*x/(r*r))
export const near = (x, a, b, soft) => ease(x, a - soft, a + soft)*(1 - ease(x, b - soft, b + soft))
const hash = (a, b) => { let h = Math.imul(a + 7919, 0x27d4eb2d) ^ Math.imul(b + 104729, 0x165667b1); h = Math.imul(h ^ h >>> 15, 0x85ebca6b); return ((h ^ h >>> 13) >>> 0)/4294967296 }
export const rgb = hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => v/255)
export const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v)*t)

/** The smooth spine: at(row) gives the centre and section there, on(row, turn, out) a place on the skin and share(row) its length along it. */
export function spineOn(rows) {
  const last = rows.length - 1
  const at = row => {
    const i = Math.min(last - 1, Math.max(0, Math.floor(row))), t = clamp(row - i), [a, b, c, d] = [rows[Math.max(0, i - 1)], rows[i], rows[i + 1], rows[Math.min(last, i + 2)]]
    const [z, y, tilt, w, up, down] = b.map((v, k) => v + t/2*(c[k] - a[k] + t*(2*a[k] - 5*v + 4*c[k] - d[k] + t*(3*(v - c[k]) + d[k] - a[k]))))
    return { z, y, tilt: tilt*Math.PI/180, w, up, down }
  }
  const on = (row, turn, out = 0) => {
    const s = at(row), a = turn*Math.PI, c = Math.cos(a), x = Math.sin(a), h = (c > 0 ? s.up : s.down)
    // A little fuller than an ellipse, like feathers over flesh.
    const k = 1 + .05*Math.sin(2*a)**2, n = h*c*k, across = s.w*x*k, l = Math.hypot(c/h, x/s.w) || 1
    const nn = n + out*c/h/l, xx = across + out*x/s.w/l
    return [xx, s.y + nn*Math.cos(s.tilt), s.z - nn*Math.sin(s.tilt)]
  }
  const fine = 12, lengths = [0]
  for (let i = 1; i <= last*fine; i++) { const a = at((i - 1)/fine), b = at(i/fine); lengths.push(lengths[i - 1] + Math.hypot(b.z - a.z, b.y - a.y)) }
  const share = row => { const x = clamp(row, 0, last)*fine, i = Math.min(lengths.length - 2, Math.floor(x)); return mix(lengths[i], lengths[i + 1], x - i)/lengths.at(-1) }
  const rowAt = part => { let i = 0; while (i < lengths.length - 2 && lengths[i + 1] < part*lengths.at(-1)) i++; const a = lengths[i], b = lengths[i + 1]; return (i + clamp((part*lengths.at(-1) - a)/(b - a)))/fine }
  return { at, on, share, rowAt, last, long: lengths.at(-1) }
}

/** Collects vertices with their bones, so that the whole bird is one mesh. */
export class Shell {
  constructor(names) { this.names = names }
  position = []; uv = []; joints = []; weights = []; index = []; parts = []
  get count() { return this.position.length/3 }
  add([x, y, z], uv, held) {
    this.position.push(x, y, z); this.uv.push(...uv)
    const list = held.filter(h => h[1] > .004).sort((a, b) => b[1] - a[1]).slice(0, 4), total = list.reduce((s, h) => s + h[1], 0)
    for (let k = 0; k < 4; k++) { this.joints.push(list[k] ? this.names.indexOf(list[k][0]) : 0); this.weights.push(list[k] ? list[k][1]/total : 0) }
    return this.count - 1
  }
  /** Turns the triangles from `first` on, all or none. */
  face(first, out) {
    const { position: p, index } = this, middle = [0, 0, 0], count = index.length - first
    for (let i = first; i < index.length; i++) for (let k = 0; k < 3; k++) middle[k] += p[3*index[i] + k]/count
    let much = 0
    for (let i = first; i < index.length; i += 3) {
      const [a, b, c] = [3*index[i], 3*index[i + 1], 3*index[i + 2]], u = [0, 1, 2].map(k => p[b + k] - p[a + k]), v = [0, 1, 2].map(k => p[c + k] - p[a + k]), n = [u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]]
      for (let k = 0; k < 3; k++) much += n[k]*(out ? out[k] : p[a + k] - middle[k])
    }
    if (much < 0) for (let i = first; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
  }
  /** A net of rows × columns. `round` closes each row. Its faces look away from its middle, or toward `out` when that is given. */
  net(rows, columns, vertex, { round = false, out } = {}) {
    const from = this.count, first = this.index.length, wide = round ? columns : columns + 1
    for (let i = 0; i <= rows; i++) for (let j = 0; j < wide; j++) this.add(...vertex(i/rows, j/columns))
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) { const a = from + i*wide + j, b = from + i*wide + (j + 1) % wide; this.index.push(a, b, b + wide, a, b + wide, a + wide) }
    this.face(first, out)
    return from
  }
  part(name, build) { const from = this.index.length; build(); this.parts.push({ name, start: from, count: this.index.length - from }) }
}

/** Along u, and whether the relief's +Y (toward v = 0) is left or right of it. Where the picture is mirrored, a corner is split in two. */
export function tangentsOf(s, n) {
  const sums = [new Float64Array(s.position.length), new Float64Array(s.position.length)], used = [new Uint8Array(s.count), new Uint8Array(s.count)], { position: p, uv, index } = s, hands = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]], du1 = uv[2*b] - uv[2*a], dv1 = uv[2*b + 1] - uv[2*a + 1], du2 = uv[2*c] - uv[2*a], dv2 = uv[2*c + 1] - uv[2*a + 1], area = du1*dv2 - du2*dv1, hand = area > 0 ? 1 : 0
    hands.push(hand)
    for (const v of [a, b, c]) { used[hand][v] = 1; if (Math.abs(area) > 1e-12) for (let k = 0; k < 3; k++) sums[hand][3*v + k] += ((p[3*b + k] - p[3*a + k])*dv2 - (p[3*c + k] - p[3*a + k])*dv1)/area*Math.abs(area)*1e4 }
  }
  const count = s.count, twins = new Map(), out = []
  const along = (v, hand) => {
    const N = [n[3*v], n[3*v + 1], n[3*v + 2]], T = [0, 1, 2].map(k => sums[hand][3*v + k]), d = N[0]*T[0] + N[1]*T[1] + N[2]*T[2]
    let t = T.map((x, k) => x - N[k]*d), l = Math.hypot(...t)
    if (l < 1e-9) { t = Math.abs(N[2]) < .9 ? [N[1], -N[0], 0].map((x, k) => Math.hypot(N[0], N[1]) > .1 ? x : k ? 0 : 1) : [1, 0, 0]; const e = t[0]*N[0] + t[1]*N[1] + t[2]*N[2]; t = t.map((x, k) => x - N[k]*e); l = Math.hypot(...t) }
    return [t[0]/l, t[1]/l, t[2]/l, hand ? -1 : 1]
  }
  for (let v = 0; v < count; v++) {
    out.push(...along(v, used[0][v] && !used[1][v] ? 0 : 1))
    if (!used[0][v] || !used[1][v]) continue
    twins.set(v, s.count)
    for (const [list, wide] of [[p, 3], [n, 3], [uv, 2], [s.joints, 4], [s.weights, 4]]) for (let k = 0; k < wide; k++) list.push(list[wide*v + k])
  }
  for (const v of twins.keys()) out.push(...along(v, 0))
  hands.forEach((hand, i) => { if (!hand) for (let k = 3*i; k < 3*i + 3; k++) index[k] = twins.get(index[k]) ?? index[k] })
  return out
}
export function normalsOf(p, index) {
  const n = new Array(p.length).fill(0)
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [3*index[i], 3*index[i + 1], 3*index[i + 2]], u = [0, 1, 2].map(k => p[b + k] - p[a + k]), v = [0, 1, 2].map(k => p[c + k] - p[a + k])
    const f = [u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]]
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) n[q + k] += f[k]
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]); if (l < 1e-9) { n[i + 1] = 1; continue } n[i] /= l; n[i + 1] /= l; n[i + 2] /= l }
  return n
}

/** Overlapping feathers with their tips toward 0. tips: where each row ends; count(row): feathers across 0…1. */
export function shingles(tips, count) {
  const out = { edge: 0, across: 0, id: 0, long: 1 }, from = i => tips[i], search = s => { let a = 0, b = tips.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (tips[m] <= s) a = m; else b = m - 1 } return a }
  const numbers = tips.map((_, i) => count(i))
  return (s, v) => {
    const top = search(s)
    for (let k = top; k >= Math.max(0, top - 3); k--) {
      const n = numbers[k], long = (from(k + 1) ?? from(k) + from(k) - from(k - 1)) - from(k), x = v*n + .5*(k & 1), j = Math.floor(x), r = (x - j - .5)*1.72, wobble = (hash(k, j) - .5)*.35*long
      const behind = s - from(k) + wobble - 1.05*long*(1 - Math.sqrt(Math.max(0, 1 - Math.min(1, r*r))))
      if (behind >= 0 || k === Math.max(0, top - 3)) { out.edge = Math.max(0, behind); out.across = r; out.id = hash(k*3 + 1, j); out.long = long; return out }
    }
    return out
  }
}

/** Colour, height, roughness and metalness of a pixel. */
export class Ink {
  c = [0, 0, 0]; h = 0; rough = .8; metal = 0
  set(colour) { for (let i = 0; i < 3; i++) this.c[i] = colour[i]; this.h = 0; this.rough = .82; this.metal = 0 }
  over(colour, k) { for (let i = 0; i < 3; i++) this.c[i] += (colour[i] - this.c[i])*k }
  times(k) { for (let i = 0; i < 3; i++) this.c[i] *= k }
  /** The relief and the shade of one feather: a raised rim, a shaft and fine barbs. */
  feather(f, strong = 1, shaft = 1) {
    const e = f.edge/f.long
    this.h += strong*(.55*Math.exp(-e*2.6) - .2*Math.exp(-e*22)) + .1*strong*shaft*bump(f.across, .07)
    this.times(1 - .2*strong*Math.exp(-e*13) + .07*strong*(f.id - .5)*2 + .05*strong*Math.sin(f.across*34 + e*9))
  }
}

/** Draws every island with its painter. Gives { size, colour, relief, shine }: RGBA bytes, the first row at v = 0. Colour is sRGB, relief a normal map with +Y toward v = 0 (as glTF has it),
 * and shine holds roughness in green and metalness in blue, as in glTF. */
export function* paintSteps({ paint, islands, size, strength = 1 }, spent = never) {
  const colour = new Uint8Array(size*size*4), relief = new Uint8Array(size*size*4), shine = new Uint8Array(size*size*4), height = new Float32Array(size*size), ink = new Ink()
  const boxes = Object.entries(islands).map(([name, [x, y, w, h]]) => ({ name, draw: paint[name], x0: Math.floor(x*size), x1: Math.ceil((x + w)*size), y0: Math.floor(y*size), y1: Math.ceil((y + h)*size), x, y, w, h }))
  for (let j = 0; j < size; j++) {
    if (spent()) yield
    for (const b of boxes) {
      if (j < b.y0 || j >= b.y1) continue
      const v = clamp(((j + .5)/size - b.y)/b.h)
      for (let i = b.x0; i < Math.min(size, b.x1); i++) {
        b.draw(ink, clamp(((i + .5)/size - b.x)/b.w), v)
        const k = j*size + i, to = 4*k
        for (let c = 0; c < 3; c++) colour[to + c] = Math.round(255*clamp(ink.c[c]))
        shine[to] = 255; shine[to + 1] = Math.round(255*clamp(ink.rough)); shine[to + 2] = Math.round(255*clamp(ink.metal)); colour[to + 3] = shine[to + 3] = 255; height[k] = ink.h
      }
    }
  }
  const strong = 1.7*strength*size/1024
  for (let j = 0; j < size; j++) {
    if (spent()) yield
    for (let i = 0; i < size; i++) {
      const k = j*size + i, dx = (height[j*size + Math.max(0, i - 1)] - height[j*size + Math.min(size - 1, i + 1)])*strong, dy = (height[Math.max(0, j - 1)*size + i] - height[Math.min(size - 1, j + 1)*size + i])*strong, l = Math.hypot(dx, dy, 1)
      relief[4*k] = Math.round(127.5 + 127.5*dx/l); relief[4*k + 1] = Math.round(127.5 - 127.5*dy/l); relief[4*k + 2] = Math.round(127.5 + 127.5/l); relief[4*k + 3] = 255
    }
  }
  return { size, colour, relief, shine }
}
