// One sheet for the clipped core, two sprays and a plain patch for stems and snow.
// The density and shadow of Lunden's boxwood tile, with leaf outlines, ribs and
// overlapping pairs. A beech carries alternate leaves on a zigzag stem.
import { Sheet } from './tree-paint.js'
import { random } from './noise.js'
import { never } from './steps.js'
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'

const { PI, cos, sin, abs } = Math
const sheets = new Map()
/** The sheet of a species, in steps. It is painted once. */
export function* hedgeMap(species, spent = never) {
  const size = 512, s = size, next = random(496), beech = species === 'beech', box = species === 'box'
  if (!sheets.has(species)) {
    const sheet = new Sheet(size)
    const grey = v => [v, v, v]
    const tile = [0, 0, s, s]
    const square = [[0, 0], [s, 0], [s, s], [0, s]]
    sheet.fill(square, tile, () => [.22, .19, .14])
    sheet.fill(square.map(([x, y]) => [s + x, s + y]), [s, s, 2*s, 2*s], () => grey(1))

    function leaf(x, y, angle, length, value, clip) {
      const dx = cos(angle)*length, dy = sin(angle)*length
      const width = (beech ? .31 : box ? .28 : .20)*(.8 + .35*next())
      const point = (t, a) => [x + t*dx - a*dy, y + t*dy + a*dx]
      const path = []
      for (let k = 0; k < 32; k++) {
        const a = k*PI/16, t = .5 - .5*cos(a)
        const edge = box ? .75 + .38*t : 1.24 - .68*t
        path.push(point(t, sin(a)*edge*width*(beech ? 1 + .055*sin(t*47) : 1)))
      }
      if (clip === tile) sheet.fill(path.map(([u, v]) => [u - 3, v - 4]), tile, () => grey(.21))
      const face = next() < .5 ? 1 : -1
      sheet.fill(path, clip, (u, v) => {
        const t = ((u - x)*dx + (v - y)*dy)/(length*length)
        const across = ((v - y)*dx - (u - x)*dy)/(length*length*width)
        const rib = beech ? .05*cos(46*(t - abs(across)*.18)) : 0
        const l = value*(.75 + .19*t + rib + .11*face*Math.sign(across))
        return [l*(.88 + .12*t), l, l*(.81 + .19*t)]
      })
      sheet.line(point(0, 0), point(.91, 0), length*.018, .15, clip, [value, value, .75*value])
    }
    const scale = box ? 28 : beech ? 64 : 48
    for (let i = 0; i < 1980000/(scale*scale); i++) {
      if (spent()) yield
      const x = next()*s, y = next()*s, a = next()*2*PI, l = scale*(.68 + .57*next()), v = .48 + .5*next()
      for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) {
        if (x + dx < -l || x + dx > s + l || y + dy < -l || y + dy > s + l) continue
        leaf(x + dx, y + dy, a, l, v, tile)
      }
    }

    for (const [ox, oy] of [[s, 0], [0, s]]) {
      const clip = [ox + 5, oy + 5, ox + s - 5, oy + s - 5]
      function* shoot(x, y, angle, length) {
        const count = beech ? 5 : box ? 6 : 4
        for (let i = 0; i < count; i++) {
          if (spent()) yield
          const a = angle + (next() - .5)*.24 + (beech ? .18*(-1)**i : 0)
          const u = x + length*cos(a)/count, v = y + length*sin(a)/count
          sheet.line([x, y], [u, v], 5 - 3*i/count, 4 - 3*i/count, clip, [.52, .43, .32])
          for (const side of beech ? [(-1)**i] : [-1, 1]) {
            const len = (box ? 63 : beech ? 141 : 102)*(.7 + .45*next())
            leaf(u, v, a + side*(.5 + next()*.95), len, .69 + .22*i/count + .09*next(), clip)
          }
          x = u; y = v
        }
      }
      for (const sign of [-1, 1]) yield* shoot(ox + 10, oy + s*.5, sign*(.45 + .22*next()), 240)
      yield* shoot(ox + 10, oy + s*.5, next()*.32 - .16, 368)
    }
    sheets.set(species, yield* sheet.pixelSteps([.55, .55, .55], spent))
  }
  const map = new DataTexture(sheets.get(species), size, size)
  map.colorSpace = SRGBColorSpace
  map.generateMipmaps = true
  map.anisotropy = 4
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}
