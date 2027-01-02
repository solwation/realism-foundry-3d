import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, clamp, even, lerp, path, skin, sweep, tone, v } from './surface.js'

const { cos, sin, sqrt } = Math
const DILL = { stalk: tone(0x6f8f3a), ray: tone(0x86a044), seeds: [tone(0xb8b04a), tone(0x97a43c), tone(0xa89a3e)] }
/** A crown of dill on its stalk from foot to top: fine rays, each with a tuft of seeds. `lay` moves the points that the stalk, the
 * rays and the tufts go through, so a crown can lie on something. */
export function dillCrown(random, light, foot, top, colours, lay) {
  const parts = [], bow = v(...foot).lerp(v(...top), .55).add(v(0, lay ? -.014 : .006, 0)), up = v(.3, .2, .9)
  const tube = (points, r, rows, sides, colour) => parts.push(sweep({ line: path(lay ? points.map(p => lay(v(...p)).toArray()) : points), up, size: t => [r, r].map(x => x * lerp(1, .75, t)), rows: even(rows), sides, paint: () => colour }))
  // A crown that lies down follows what is under it along its whole stalk.
  const stem = path([foot, bow.toArray(), top]), stalk = lay ? even(light ? 4 : 9).map(t => stem(v(), t).toArray()) : [foot, bow.toArray(), top]
  tube(stalk, .0014, light ? 3 : 14, light ? 3 : 7, DILL.stalk)
  const way = v(...top).sub(bow).normalize(), side = v(0, 1, 0).cross(way).normalize(), out = way.clone().cross(side), rays = light ? 9 : 17
  const place = (at, h, w, d) => at.clone().addScaledVector(way, h).addScaledVector(side, w).addScaledVector(out, d)
  for (let i = 0; i < rays; i++) {
    const a = 2.399963 * i, r = .029 * sqrt((i + .5) / rays), tip = place(v(...top), .023 - 9 * r * r, r * cos(a), r * sin(a))
    tube([top, place(v(...top), .014, r * .45 * cos(a), r * .45 * sin(a)).toArray(), tip.toArray()], .0005, light ? 1 : 5, 3, DILL.ray)
    const tufts = light ? 1 : 10
    for (let k = 0; k < tufts; k++) {
      const held = light ? tip : place(tip, .0014 * (k % 2), .0044 * sqrt(k / tufts) * cos(2.399963 * k), .0044 * sqrt(k / tufts) * sin(2.399963 * k)), q = lay ? lay(held) : held, c = DILL.seeds[Math.floor(3 * random())]
      const s = light ? .0042 : .0012, seed = colours ? tone(colours[i % 2]) : c
      parts.push(skin((p, t, a) => p.set(s * sin(Math.PI * clamp(t)) * cos(a), s * (light ? .6 : 1.1) * cos(Math.PI * clamp(t)), -s * sin(Math.PI * clamp(t)) * sin(a)).add(q), light ? [0, .5, 1] : [0, .3, .7, 1], 5, () => seed))
    }
  }
  return mergeGeometries(parts)
}
