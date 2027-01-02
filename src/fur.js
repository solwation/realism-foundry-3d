import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three'
import { noise, random } from './noise.js'
export { noise, random } from './noise.js'

// The hair of every coat, and the painter that lays its colours. Each kind has its own coats: dog-coat.js and cat-coat.js.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
export const bump = (x, r) => Math.exp(-x*x/(r*r))

const linear = hex => new Color(hex).toArray()
/** A coat is a ground colour with layers on top, each [mask, colour, amount]. A mask gives how much of it lies at a place. */
export function painter(coat, masks) {
  const base = linear(coat.base), layers = coat.layers.map(([mask, colour, amount = 1]) => [masks[mask], linear(colour), amount])
  return p => {
    const out = [...base]
    for (const [mask, colour, amount] of layers) { const k = clamp(mask(p))*amount; for (let i = 0; i < 3; i++) out[i] += (colour[i] - out[i])*k }
    const shade = 1 + .1*p.fine + .07*p.n
    return out.map(v => v*shade)
  }
}

/** One hair over those that already lie there. */
function lay(s, height, tone, n, ticked) {
  for (let j = 0; j < s.l; j++) {
    const t = j/s.l, x = s.x + s.lean*j + s.bow*t*t, w = s.w*(1 - .85*t*t)*Math.min(1, 6*t + .3), row = (Math.floor(s.y + j) % n + n) % n*n, least = s.top*(.72 + .28*t)
    for (let i = Math.floor(x - w - 1); i <= x + w + 1; i++) {
      const d = Math.abs(i - x)/w
      if (d >= 1) continue
      const k = row + (i % n + n) % n, h = least + .16*Math.sqrt(1 - d*d) - .14*t*t
      if (h > height[k]) { height[k] = h; tone[k] = ticked ? (.5 + .42*ease(t, .36, .5) - .78*ease(t, .66, .82)) + .22*s.t + .08*(1 - d) : .56 + .36*(s.t*.5 + .5*t) + .1*(1 - d) }
    }
  }
}

const maps = {}, skin = {}
/** Lying hairs, as a tile that repeats: a shade map and a relief. Hairs run along V.
 * `ticked` hairs are banded, pale below a dark tip, as on a wild coat. */
export function hairMaps(ticked = false) {
  if (maps[ticked]) return maps[ticked]
  const n = 256, next = random(2801), height = new Float32Array(n*n), tone = new Float32Array(n*n).fill(.5)
  const strands = Array.from({ length: 2600 }, (_, i) => ({ x: next()*n, y: next()*n, l: 45 + 60*next(), w: 1.2 + 1.5*next(), lean: (next() - .5)*.34, bow: (next() - .5)*9, top: .25 + .75*i/2600, t: next() }))
  for (const s of strands) lay(s, height, tone, n, ticked)
  return maps[ticked] = tiles(n, height, tone, ticked ? 'Ticked hair' : 'Hair', ticked)
}
// Where each part of a bare body lies on its map, as [u, v, width, height], and how many centimetres it is round and long on a cat.
const sheet = { trunk: [0, 0, .5, .5, 32, 38], head: [.5, 0, .5, .5, 25, 13], neck: [0, .5, .5, .25, 24, 17], plain: [0, .75, .3, .25, 20, 16], hollow: [.3, .75, .2, .25, 6, 7], fore: [.5, .5, .2, .5, 11, 25], hind: [.7, .5, .22, .5, 15, 25], tail: [.92, .5, .08, .5, 5, 32] }
// One turn round a part takes this share of its width. The rest repeats the skin for triangles that cross the seam.
const ROUND = .74
/** From a part, its angle in turns and the share of its length, to a place on the map. */
export function onSkin(part, turn, t) { const [u, v, w, h] = sheet[part]; return [u + w*(.5 + turn*ROUND), v + h*(.04 + .92*clamp(t))] }
/** A fold along every whole step of c, as round skin with a narrow crease. `deep` is how unlike each other they are. */
function folds(c, deep) { const k = Math.round(c), d = c - k, own = .5 + .5*Math.sin(k*12.9898); return .35*Math.cos(2*Math.PI*d) - Math.exp(-d*d/.03)*(1 - deep*own) }
/** How high bare skin stands at an angle and a share of a part's length, in centimetres. Folds lie where the body bends, and
 * the rest is smooth. Each entry is where its folds lie, how high they stand there, and their course. */
const relief = {
  head: [
    // Up the brow and over the crown, and round the cheek behind the mouth.
    [(a, t) => .1*(1 - ease(Math.abs(a), .6, 1))*ease(t, .12, .2)*(1 - ease(t, .5, .68)), (a, t, n) => folds(a*4.2/.72 + .5 + .9*n(a*3, t*9) + .35*n(a*8, t*18 + 4), .5)],
    [(a, t) => .055*bump(Math.abs(a) - 1.95, .6)*bump(t - .44, .17), (a, t, n) => folds((t*13 + 2.2*Math.abs(a))/.8 + .8*n(a*4, t*9), .4)]
  ],
  neck: [[(a, t) => .1*ease(t, .05, .25)*(1 - ease(t, .66, .92)), (a, t, n) => folds(t*17/1.5 + 1.1*n(a*1.1, t*4) + .25*n(a*2.2, t*8), .7)*(.3 + .7*ease(n(a*1.3 + 5, t*3.2) + .3*ease(Math.abs(a), .4, 1.6), -.15, .4))]],
  trunk: [
    // Behind the shoulder, and in the groin.
    [(a, t) => .085*ease(t, .06, .14)*(1 - ease(t, .24, .42))*ease(2.5 - Math.abs(a), 0, .8), (a, t, n) => folds(t*38/1.25 + n(a*1.6, t*9) - 1.1*bump(a, 1.2), .6)*(.25 + .75*ease(n(a*1.5 + 2, t*6), -.2, .3))],
    [(a, t) => .08*bump(t - .74, .09)*ease(Math.abs(a), 1.2, 1.9), (a, t, n) => folds((t*38 + 3*Math.abs(a))/1.5 + .8*n(a*2, t*8), .7)]
  ],
  // Round the elbow and the wrist, the knee and the hock.
  fore: [[(a, t) => .06*(bump(t - .48, .08) + .6*bump(t - .83, .05)), (a, t, n) => folds(t*25/.9 + n(a*1.5, t*9), .8)]],
  hind: [[(a, t) => .07*(bump(t - .46, .07) + .6*bump(t - .76, .05)), (a, t, n) => folds(t*25/1.1 + n(a*1.5, t*9), .8)]],
  tail: [[() => .02, (a, t, n) => folds(t*32/.55 + .5*n(a, t*20), .3)]],
  // Ridges fan out from the bottom of the ear, and a few veins run up it.
  hollow: [
    [(a, t) => .1*(1 - ease(t, .2, .5))*(1 - ease(Math.abs(a)/Math.PI, .45, .7)), (a, t, n) => folds(a*2.1 + .5*n(a, t*3), .5)],
    [(a, t) => .012*ease(t, .25, .45)*(1 - ease(Math.abs(a)/Math.PI, .45, .7)), (a, t, n) => -bump(Math.sin(a*3 + 2.4*n(a*.6, t*4)), .12)]
  ],
  plain: []
}
/** Bare skin for the whole body on one map of n × n: folds where it bends, creases that hold some shade, and fine pores. */
export function skinMaps(n = 1024) {
  if (skin[n]) return skin[n]
  const next = random(907), height = new Float32Array(n*n), tone = new Float32Array(n*n).fill(.95), pitch = new Float32Array(2*n*n).fill(.05)
  for (const [part, [u, v, w, h, round, long]] of Object.entries(sheet)) for (let j = Math.round(v*n); j < Math.round((v + h)*n); j++) for (let i = Math.round(u*n); i < Math.round((u + w)*n); i++) {
    // Noise round the body closes on itself, so nothing shows where the map meets.
    const a = 2*Math.PI*(((i + .5)/n - u)/w - .5)/ROUND, t = (((j + .5)/n - v)/h - .04)/.92, c = Math.cos(a), s = Math.sin(a), angle = part === 'hollow' ? a : Math.atan2(s, c), k = j*n + i
    const wander = part === 'hollow' ? (p, q) => noise(p, q, 3) : (p, q) => { const r = p/(angle || 1e-3); return noise(r*c + 7, r*s, q) }
    let fold = 0
    for (const [high, course] of relief[part]) { const most = high(angle, t); if (most > .001) fold += most*course(angle, t, wander) }
    // Scattered pores. Even noise over the whole map would make the file twice as large.
    height[k] = fold + (next() < .06 ? -.006 : 0)
    tone[k] = 1 - 3.2*Math.max(0, -fold)
    pitch[2*k] = round/ROUND/w/n; pitch[2*k + 1] = long/.92/h/n
  }
  return skin[n] = tiles(n, height, tone, 'Skin', false, pitch)
}
function tiles(n, height, tone, name, ticked, pitch) {
  const colour = new Uint8Array(n*n*4), relief = new Uint8Array(n*n*4)
  for (let j = 0; j < n; j++) {
    const up = (j + n - 1) % n*n, down = (j + 1) % n*n
    for (let i = 0; i < n; i++) {
      const k = j*n + i, to = 4*k, dx = (height[j*n + (i + n - 1) % n] - height[j*n + (i + 1) % n])*(pitch ? .5/pitch[2*k] : 1.5), dy = (height[up + i] - height[down + i])*(pitch ? .5/pitch[2*k + 1] : .8), l = Math.hypot(dx, dy, 1)
      colour[to] = colour[to + 1] = colour[to + 2] = Math.round(255*(pitch ? clamp(tone[k], .45) : ticked ? .34 + .66*clamp(.25 + .75*tone[k])*clamp(.5 + .6*height[k]) : .62 + .38*clamp(1.15*height[k]*tone[k]*1.5 - .22)))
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
  return { map: texture(colour, name + ' shade', true), normalMap: texture(relief, name + ' relief') }
}
