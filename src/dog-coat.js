import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three'

// Colours and hair of the coats. Every edge between two colours is soft and uneven.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const bump = (x, r) => Math.exp(-x*x/(r*r))

function hash(x, y, z) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x1b873593)
  h = Math.imul(h ^ h >>> 15, 0x85ebca6b)
  h = Math.imul(h ^ h >>> 13, 0xc2b2ae35)
  return ((h ^ h >>> 16) >>> 0)/4294967296
}
/** Smooth noise from −1 to 1, one feature per unit. */
export function noise(x, y, z) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), f = t => t*t*(3 - 2*t), u = f(x - a), v = f(y - b), w = f(z - c)
  const m = (p, q, t) => p + (q - p)*t, row = (j, k) => m(hash(a, b + j, c + k), hash(a + 1, b + j, c + k), u)
  return 2*m(m(row(0, 0), row(1, 0), v), m(row(0, 1), row(1, 1), v), w) - 1
}
export function random(seed) {
  let s = seed >>> 0
  return () => { s = s + 0x6d2b79f5 >>> 0; let t = Math.imul(s ^ s >>> 15, s | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0)/4294967296 }
}

const dark = { nose: 0x1b1716, eye: 0x5a3216, claw: 0x2a2320, rim: 0x17110f }
const liver = { nose: 0x4a2a1e, eye: 0x68411b, claw: 0x5a3b28, rim: 0x3a2018 }
/** Each coat is a ground colour with layers on top. */
export const coats = {
  tricolour: { ...dark, base: 0xa26334, layers: [['saddle', 0x1c1716], ['ears', 0x8a4a22], ['belly', 0xf0e6d6], ['chest', 0xf0e6d6], ['socks', 0xf0e6d6], ['muzzle', 0xf0e6d6], ['blaze', 0xf0e6d6], ['tailTip', 0xf0e6d6]], claw: 0x6b5647 },
  'black-and-tan': { ...dark, base: 0x181314, layers: [['tan', 0x8f5026], ['cheeks', 0x8f5026], ['brows', 0x965528], ['shins', 0x8f5026], ['underTail', 0x8f5026]] },
  chocolate: { ...liver, base: 0x5a3b2a, layers: [['belly', 0x6d4a35, .6], ['ears', 0x4a2f21], ['shins', 0x66452f, .5]] },
  yellow: { ...dark, base: 0xd2a868, layers: [['belly', 0xe9d2a6], ['chest', 0xe3c793, .7], ['ears', 0xbd8a49], ['saddle', 0xc4955a, .5], ['muzzle', 0xdcbb84, .7]] },
  black: { ...dark, base: 0x181617, layers: [['belly', 0x231f1f, .7]] },
  cream: { ...dark, eye: 0x3c2110, base: 0xe9d3ae, layers: [['saddle', 0xddb987, .6], ['ears', 0xd3a56c], ['belly', 0xf6eddb], ['chest', 0xf6eddb], ['muzzle', 0xf6eddb], ['shins', 0xf6eddb], ['tailTip', 0xf6eddb]] },
  red: { ...dark, base: 0x9a4a1b, layers: [['saddle', 0x7f3712, .7], ['ears', 0x742f10], ['belly', 0xb9713a], ['chest', 0xb0642f, .7], ['muzzle', 0x9c5426, .7]] },
  blue: { ...dark, base: 0x656a6f, layers: [['saddle', 0x4d5257, .8], ['ears', 0x474b50], ['belly', 0xeee7da], ['chest', 0xeee7da], ['feet', 0xeee7da], ['muzzle', 0xeee7da, .85], ['blaze', 0xeee7da], ['tailTip', 0xeee7da]], eye: 0x6e5233 },
  fawn: { ...dark, base: 0xbf8d58, layers: [['saddle', 0xad7a47, .6], ['belly', 0xe8d7ba], ['chest', 0xe8d7ba, .8], ['ears', 0x7a5636], ['mask', 0x3a2b24, .8]] }
}

/** How much of each layer lies at a place. `at` is in the dog's own proportions. */
const masks = {
  saddle: p => p.trunk*ease(p.height + .1*p.n, .42, .62)*ease(p.along + .05*p.n, .02, .16)*(1 - .9*ease(p.along + .06*p.n, .72, .86)) + p.tail*(1 - ease(p.tailAt, .1, .75))*.95 + p.thigh*ease(p.height + .1*p.n, .62, .82),
  ears: p => p.ear,
  belly: p => p.trunk*(1 - ease(p.height + .08*p.n, .06, .24)) + p.inner*.9,
  chest: p => (p.trunk + p.neck + .7*p.arm)*ease(p.front + .08*p.n, .6, .84),
  socks: p => p.leg*(1 - ease(p.knee + .12*p.n, .35, .75)),
  shins: p => p.leg*(1 - ease(p.knee + .1*p.n, .55, 1)),
  feet: p => p.leg*(1 - ease(p.knee + .06*p.n, .12, .3)),
  tan: p => Math.min(1, 1.3*p.trunk*ease(p.along, .72, .9)*bump(Math.abs(p.x) - .36, .22)*bump(p.height + .05*p.n - .34, .2)) + p.inner,
  muzzle: p => p.head*ease(p.snout + .08*p.n - .22*(p.up - .4), .04, .3)*(1 - .75*ease(p.up, .75, 1.1)*(1 - p.stripe)),
  cheeks: p => p.head*ease(p.snout + .1*p.n, -.15, .2)*(1 - ease(p.up + .06*p.n, .55, .85)) + p.neck*0 + p.throat,
  blaze: p => p.head*p.stripe*ease(p.snout, -.95, -.55),
  brows: p => p.head*p.brow,
  mask: p => p.head*ease(p.snout + .08*p.n, .1, .5) + .8*p.head*p.socket,
  tailTip: p => p.tail*ease(p.tailAt + .05*p.n, .6, .8),
  underTail: p => p.tail*(1 - ease(p.tailAt, .12, .3))*ease(-p.up, 0, .5)
}
const linear = hex => new Color(hex).toArray()
export function painter(name) {
  const coat = coats[name], base = linear(coat.base), layers = coat.layers.map(([mask, colour, amount = 1]) => [masks[mask], linear(colour), amount])
  return p => {
    const out = [...base]
    for (const [mask, colour, amount] of layers) { const k = clamp(mask(p))*amount; for (let i = 0; i < 3; i++) out[i] += (colour[i] - out[i])*k }
    const shade = 1 + .1*p.fine + .07*p.n
    return out.map(v => v*shade)
  }
}

/** One hair over those that already lie there. */
function lay(s, height, tone, n) {
  for (let j = 0; j < s.l; j++) {
    const t = j/s.l, x = s.x + s.lean*j + s.bow*t*t, w = s.w*(1 - .85*t*t)*Math.min(1, 6*t + .3), row = (Math.floor(s.y + j) % n + n) % n*n, least = s.top*(.72 + .28*t)
    for (let i = Math.floor(x - w - 1); i <= x + w + 1; i++) {
      const d = Math.abs(i - x)/w
      if (d >= 1) continue
      const k = row + (i % n + n) % n, h = least + .16*Math.sqrt(1 - d*d) - .14*t*t
      if (h > height[k]) { height[k] = h; tone[k] = .56 + .36*(s.t*.5 + .5*t) + .1*(1 - d) }
    }
  }
}

let maps
/** Lying hairs, as a tile that repeats: a shade map and a relief. Hairs run along V. */
export function hairMaps() {
  if (maps) return maps
  const n = 256, next = random(2801), height = new Float32Array(n*n), tone = new Float32Array(n*n).fill(.5)
  const strands = Array.from({ length: 2600 }, (_, i) => ({ x: next()*n, y: next()*n, l: 45 + 60*next(), w: 1.2 + 1.5*next(), lean: (next() - .5)*.34, bow: (next() - .5)*9, top: .25 + .75*i/2600, t: next() }))
  for (const s of strands) lay(s, height, tone, n)
  const colour = new Uint8Array(n*n*4), relief = new Uint8Array(n*n*4)
  for (let j = 0; j < n; j++) {
    const up = (j + n - 1) % n*n, down = (j + 1) % n*n
    for (let i = 0; i < n; i++) {
      const k = j*n + i, to = 4*k, dx = (height[j*n + (i + n - 1) % n] - height[j*n + (i + 1) % n])*1.5, dy = (height[up + i] - height[down + i])*.8, l = Math.hypot(dx, dy, 1)
      colour[to] = colour[to + 1] = colour[to + 2] = Math.round(255*(.62 + .38*clamp(1.15*height[k]*tone[k]*1.5 - .22)))
      relief[to] = Math.round(127.5 + 127.5*dx/l); relief[to + 1] = Math.round(127.5 + 127.5*dy/l); relief[to + 2] = Math.round(127.5 + 127.5/l)
      colour[to + 3] = relief[to + 3] = 255
    }
  }
  const texture = (data, name, srgb) => {
    const t = new DataTexture(data, n, n)
    t.name = name
    t.wrapS = t.wrapT = RepeatWrapping
    t.magFilter = LinearFilter
    t.minFilter = LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 8
    if (srgb) t.colorSpace = SRGBColorSpace
    t.needsUpdate = true
    return t
  }
  return maps = { map: texture(colour, 'Hair shade', true), normalMap: texture(relief, 'Hair relief') }
}
